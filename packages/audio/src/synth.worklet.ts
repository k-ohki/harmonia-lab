/**
 * 加算合成 AudioWorklet（JS 版）。crates/harmonia-dsp の Synth と同じ挙動。
 *
 *  各声部 = Σ_k a_k · e_k(t) · sin(2π r_k f t)
 *   r_k：部分音の比（任意。鉄琴なら 1, 2.757, 5.404, 8.933）
 *   e_k：打鍵で 1 に戻り、減衰モードでは時定数 τ_k で指数減衰
 *  歪み（tanh）は使わず、正規化とピークリミッターで音量を抑える。
 *
 * メッセージ：
 *  { type: "timbre", partials: [{ratio, amp, decay}], vibrato: {rate, depthCents} }
 *  { type: "set", at, freqs, glide, attack, strike, decay }  … strike で打鍵、decay で減衰モード
 *  { type: "release", at, release }
 *  { type: "clear" }
 *  { type: "wasm", module }   … 以後は WASM（crates/harmonia-dsp）で合成
 * 声部の制御状態は常に TS 側で持ち、WASM 使用時はそれを同期する。
 */

declare const sampleRate: number;
declare const currentTime: number;
declare function registerProcessor(name: string, ctor: unknown): void;
declare class AudioWorkletProcessor {
  readonly port: MessagePort;
}

const MAX_VOICES = 8;
const MAX_PARTIALS = 16;

interface PartialSpec {
  ratio: number;
  amp: number;
  decay: number;
}

interface VoiceState {
  freq: number;
  targetFreq: number;
  gain: number;
  targetGain: number;
  active: boolean;
  phases: Float64Array;
  env: Float64Array;
}

type SetMsg = { type: "set"; at: number; freqs: number[]; glide: number; attack: number; strike?: boolean; decay?: boolean };
type ReleaseMsg = { type: "release"; at: number; release: number };
type Msg =
  | SetMsg
  | ReleaseMsg
  | { type: "timbre"; partials: PartialSpec[]; vibrato?: { rate: number; depthCents: number } }
  | { type: "clear" }
  | { type: "wasm"; module: WebAssembly.Module };

interface DspExports {
  memory: WebAssembly.Memory;
  synth_new(sr: number): number;
  synth_voice(s: number, i: number, freq: number, gain: number, snap: number): void;
  synth_times(s: number, glide: number, gain: number): void;
  synth_partial_count(s: number, n: number): void;
  synth_partial(s: number, i: number, ratio: number, amp: number, decay: number): void;
  synth_vibrato(s: number, rate: number, depth: number): void;
  synth_decaying(s: number, on: number): void;
  synth_strike(s: number, i: number): void;
  synth_process(s: number, n: number): number;
}

const DEFAULT_PARTIALS: PartialSpec[] = Array.from({ length: 8 }, (_, i) => ({ ratio: i + 1, amp: 0.88 ** i, decay: 1.8 / (1 + 0.25 * i) }));

class HarmoniaSynth extends AudioWorkletProcessor {
  private voices: VoiceState[] = Array.from({ length: MAX_VOICES }, () => ({
    freq: 440,
    targetFreq: 440,
    gain: 0,
    targetGain: 0,
    active: false,
    phases: new Float64Array(MAX_PARTIALS),
    env: new Float64Array(MAX_PARTIALS).fill(1),
  }));
  private queue: (SetMsg | ReleaseMsg)[] = [];
  private partials: PartialSpec[] = DEFAULT_PARTIALS;
  private decayCoefs = new Float64Array(MAX_PARTIALS);
  private norm = 1;
  private glideCoef = 0;
  private gainCoef = 0;
  private decaying = false;
  private vibRate = 0;
  private vibDepth = 0;
  private vibPhase = 0;
  private limiter = 1;
  private limiterRelease = Math.exp(-1 / (0.25 * sampleRate));
  private lastTimes: [number, number] = [0.06, 0.04];
  private dsp: DspExports | null = null;
  private dspSynth = 0;

  constructor() {
    super();
    this.setPartials(DEFAULT_PARTIALS);
    this.port.onmessage = (e: MessageEvent<Msg>) => this.onMessage(e.data);
  }

  private onMessage(m: Msg) {
    if (m.type === "wasm") return this.loadWasm(m.module);
    if (m.type === "clear") {
      this.queue = [];
      return;
    }
    if (m.type === "timbre") {
      this.setPartials(m.partials);
      this.vibRate = m.vibrato?.rate ?? 0;
      this.vibDepth = m.vibrato?.depthCents ?? 0;
      this.syncTimbreToDsp();
      return;
    }
    this.queue.push(m);
    this.queue.sort((a, b) => a.at - b.at);
  }

  private loadWasm(module: WebAssembly.Module) {
    try {
      const dsp = new WebAssembly.Instance(module, {}).exports as unknown as DspExports;
      // 自己診断：別インスタンスで 440Hz を鳴らし、有限で無音でないことを確かめる
      const probe = dsp.synth_new(sampleRate);
      dsp.synth_times(probe, 0, 0.001);
      dsp.synth_voice(probe, 0, 440, 1, 1);
      let energy = 0;
      for (let k = 0; k < 8; k++) {
        const p = dsp.synth_process(probe, 128);
        for (const x of new Float32Array(dsp.memory.buffer, p, 128)) {
          if (!Number.isFinite(x)) throw new Error("non-finite output");
          energy += x * x;
        }
      }
      if (energy < 1e-4) throw new Error("silent output");
      this.dsp = dsp;
      this.dspSynth = dsp.synth_new(sampleRate);
      this.syncTimbreToDsp();
      this.syncVoicesToDsp([]);
      this.port.postMessage({ type: "backend", value: "wasm" });
    } catch (err) {
      this.dsp = null;
      this.port.postMessage({ type: "backend", value: "js", error: String(err) });
    }
  }

  private setPartials(ps: PartialSpec[]) {
    this.partials = ps.slice(0, MAX_PARTIALS);
    let sum = 0;
    this.partials.forEach((p, k) => {
      sum += Math.abs(p.amp);
      this.decayCoefs[k] = p.decay > 0 ? Math.exp(-1 / (p.decay * sampleRate)) : 1;
    });
    this.norm = sum > 0 ? 1 / sum : 1;
  }

  private syncTimbreToDsp() {
    const d = this.dsp;
    if (!d) return;
    d.synth_partial_count(this.dspSynth, this.partials.length);
    this.partials.forEach((p, k) => d.synth_partial(this.dspSynth, k, p.ratio, p.amp, p.decay));
    d.synth_vibrato(this.dspSynth, this.vibRate, this.vibDepth);
  }

  private syncVoicesToDsp(struck: number[]) {
    const d = this.dsp;
    if (!d) return;
    d.synth_times(this.dspSynth, this.lastTimes[0], this.lastTimes[1]);
    d.synth_decaying(this.dspSynth, this.decaying ? 1 : 0);
    this.voices.forEach((v, i) => d.synth_voice(this.dspSynth, i, v.targetFreq, v.targetGain, 0));
    for (const i of struck) d.synth_strike(this.dspSynth, i);
  }

  private coef(seconds: number): number {
    const tau = Math.max(1e-4, seconds / 4);
    return Math.exp(-1 / (tau * sampleRate));
  }

  private apply(m: SetMsg | ReleaseMsg) {
    const struck: number[] = [];
    if (m.type === "set") {
      this.lastTimes = [m.glide, m.attack];
      this.glideCoef = this.coef(m.glide);
      this.gainCoef = this.coef(m.attack);
      const decaying = !!m.decay;
      if (decaying !== this.decaying) {
        this.decaying = decaying;
        if (!decaying) for (const v of this.voices) v.env.fill(1);
      }
      m.freqs.slice(0, MAX_VOICES).forEach((f, i) => {
        const v = this.voices[i]!;
        if (!v.active || v.gain < 1e-4) v.freq = f;
        v.targetFreq = f;
        v.targetGain = 1;
        v.active = true;
        if (m.strike) {
          v.env.fill(1);
          v.freq = f;
          struck.push(i);
        }
      });
      for (let i = m.freqs.length; i < MAX_VOICES; i++) this.voices[i]!.targetGain = 0;
    } else {
      this.lastTimes = [this.lastTimes[0], m.release];
      this.gainCoef = this.coef(m.release);
      for (const v of this.voices) v.targetGain = 0;
    }
    this.syncVoicesToDsp(struck);
  }

  process(_inputs: Float32Array[][], outputs: Float32Array[][]): boolean {
    while (this.queue.length && this.queue[0]!.at <= currentTime) this.apply(this.queue.shift()!);
    const out = outputs[0]!;
    const L = out[0]!;
    const R = out[1] ?? out[0]!;
    if (this.dsp) {
      const ptr = this.dsp.synth_process(this.dspSynth, L.length);
      const buf = new Float32Array(this.dsp.memory.buffer, ptr, L.length);
      L.set(buf);
      if (R !== L) R.set(buf);
      return true;
    }
    const twoPi = 2 * Math.PI;
    const nyq = sampleRate * 0.45;
    const outGain = this.norm * 0.32;
    const P = this.partials;
    for (let i = 0; i < L.length; i++) {
      let vib = 1;
      if (this.vibRate > 0) {
        this.vibPhase += this.vibRate / sampleRate;
        if (this.vibPhase >= 1) this.vibPhase -= 1;
        vib = 2 ** ((this.vibDepth / 1200) * Math.sin(twoPi * this.vibPhase));
      }
      let s = 0;
      for (const v of this.voices) {
        if (!v.active) continue;
        v.freq = v.targetFreq + (v.freq - v.targetFreq) * this.glideCoef;
        v.gain = v.targetGain + (v.gain - v.targetGain) * this.gainCoef;
        if (v.gain < 1e-5 && v.targetGain === 0) {
          v.active = false;
          v.gain = 0;
          continue;
        }
        const f = v.freq * vib;
        let vs = 0;
        let alive = false;
        for (let k = 0; k < P.length; k++) {
          const p = P[k]!;
          const fk = f * p.ratio;
          if (fk > nyq) continue;
          let ph = v.phases[k]! + (twoPi * fk) / sampleRate;
          if (ph > twoPi) ph -= twoPi;
          v.phases[k] = ph;
          const e = v.env[k]!;
          vs += p.amp * e * Math.sin(ph);
          if (this.decaying) v.env[k] = e * this.decayCoefs[k]!;
          if (v.env[k]! > 1e-4) alive = true;
        }
        if (!alive) {
          v.active = false;
          continue;
        }
        s += vs * v.gain;
      }
      const x = s * outGain;
      if (Math.abs(x) * this.limiter > 0.95) this.limiter = 0.95 / Math.abs(x);
      else this.limiter = 1 + (this.limiter - 1) * this.limiterRelease;
      const y = x * this.limiter;
      L[i] = y;
      R[i] = y;
    }
    return true;
  }
}

registerProcessor("harmonia-synth", HarmoniaSynth);
