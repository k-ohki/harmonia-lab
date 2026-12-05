/**
 * 加算合成 AudioWorklet（TS 版）。
 * 各声部 = 倍音列 Σ_{n=1..H} rolloff^{n-1} sin(n·φ)。
 * theory の harmonicPartials と同じ倍音構造なので、スペクトル表示と音が一致する。
 *
 * メッセージ：
 *  { type: "set", at, freqs, glide, attack }   … 指定時刻に声部の周波数を設定（glide 秒でポルタメント）
 *  { type: "release", at, release }           … 指定時刻に全声部を減衰
 *  { type: "config", harmonics, rolloff }
 *  { type: "wasm", module }                   … WASM 合成器（crates/harmonia-dsp）を受け取り、以後はそちらで合成
 *
 * 声部の制御状態（目標周波数・目標音量）は常に TS 側で持ち、WASM 使用時はそれを毎回同期する。
 */

declare const sampleRate: number;
declare const currentTime: number;
declare function registerProcessor(name: string, ctor: unknown): void;
declare class AudioWorkletProcessor {
  readonly port: MessagePort;
}

const MAX_VOICES = 8;

interface VoiceState {
  phase: number;
  freq: number;
  targetFreq: number;
  gain: number;
  targetGain: number;
  active: boolean;
}

type Msg =
  | { type: "set"; at: number; freqs: number[]; glide: number; attack: number }
  | { type: "release"; at: number; release: number }
  | { type: "config"; harmonics?: number; rolloff?: number }
  | { type: "clear" }
  | { type: "wasm"; module: WebAssembly.Module };

interface DspExports {
  memory: WebAssembly.Memory;
  synth_new(sr: number): number;
  synth_voice(s: number, i: number, freq: number, gain: number, snap: number): void;
  synth_times(s: number, glide: number, gain: number): void;
  synth_config(s: number, harmonics: number, rolloff: number): void;
  synth_process(s: number, n: number): number;
}

class HarmoniaSynth extends AudioWorkletProcessor {
  private voices: VoiceState[] = Array.from({ length: MAX_VOICES }, () => ({
    phase: 0,
    freq: 440,
    targetFreq: 440,
    gain: 0,
    targetGain: 0,
    active: false,
  }));
  private queue: Msg[] = [];
  private glideCoef = 0;
  private gainCoef = 0;
  private harmonics = 8;
  private rolloff = 0.88;
  private norm = 1;
  private dsp: DspExports | null = null;
  private dspSynth = 0;
  private lastTimes: [number, number] = [0.06, 0.04];

  constructor() {
    super();
    this.updateNorm();
    this.port.onmessage = (e: MessageEvent<Msg>) => {
      const m = e.data;
      if (m.type === "wasm") {
        try {
          const inst = new WebAssembly.Instance(m.module, {});
          const dsp = inst.exports as unknown as DspExports;
          // 自己診断：別インスタンスで 440Hz を鳴らし、有限で無音でないことを確かめる
          const probe = dsp.synth_new(sampleRate);
          dsp.synth_times(probe, 0, 0.001);
          dsp.synth_voice(probe, 0, 440, 1, 1);
          let energy = 0;
          for (let k = 0; k < 8; k++) {
            const p = dsp.synth_process(probe, 128);
            const b = new Float32Array(dsp.memory.buffer, p, 128);
            for (const x of b) {
              if (!Number.isFinite(x)) throw new Error("non-finite output");
              energy += x * x;
            }
          }
          if (energy < 1e-3) throw new Error("silent output");
          this.dsp = dsp;
          this.dspSynth = this.dsp.synth_new(sampleRate);
          this.dsp.synth_config(this.dspSynth, this.harmonics, this.rolloff);
          this.syncDsp();
          this.port.postMessage({ type: "backend", value: "wasm" });
        } catch (err) {
          this.dsp = null;
          this.port.postMessage({ type: "backend", value: "js", error: String(err) });
        }
        return;
      }
      if (m.type === "clear") {
        this.queue = [];
        return;
      }
      if (m.type === "config") {
        if (m.harmonics) this.harmonics = m.harmonics;
        if (m.rolloff) this.rolloff = m.rolloff;
        this.updateNorm();
        this.dsp?.synth_config(this.dspSynth, this.harmonics, this.rolloff);
        return;
      }
      this.queue.push(m);
      this.queue.sort((a, b) => ("at" in a ? a.at : 0) - ("at" in b ? b.at : 0));
    };
  }

  private updateNorm() {
    let s = 0;
    for (let n = 0; n < this.harmonics; n++) s += this.rolloff ** n;
    this.norm = 1 / s;
  }

  private coef(seconds: number): number {
    // 時定数 seconds/4 の一次ローパス（約 seconds で 98% 到達）
    const tau = Math.max(1e-4, seconds / 4);
    return Math.exp(-1 / (tau * sampleRate));
  }

  private syncDsp() {
    if (!this.dsp) return;
    this.dsp.synth_times(this.dspSynth, this.lastTimes[0], this.lastTimes[1]);
    this.voices.forEach((v, i) => this.dsp!.synth_voice(this.dspSynth, i, v.targetFreq, v.targetGain, 0));
  }

  private apply(m: Msg) {
    this.applyTs(m);
    if (m.type === "set") this.lastTimes = [m.glide, m.attack];
    else if (m.type === "release") this.lastTimes = [this.lastTimes[0], m.release];
    this.syncDsp();
  }

  private applyTs(m: Msg) {
    if (m.type === "set") {
      this.glideCoef = this.coef(m.glide);
      this.gainCoef = this.coef(m.attack);
      m.freqs.slice(0, MAX_VOICES).forEach((f, i) => {
        const v = this.voices[i]!;
        if (!v.active || v.gain < 1e-4) {
          v.freq = f; // 無音から始まる声部は即座にその音高へ
        }
        v.targetFreq = f;
        v.targetGain = 1;
        v.active = true;
      });
      for (let i = m.freqs.length; i < MAX_VOICES; i++) {
        this.voices[i]!.targetGain = 0;
      }
    } else if (m.type === "release") {
      this.gainCoef = this.coef(m.release);
      for (const v of this.voices) v.targetGain = 0;
    }
  }

  process(_inputs: Float32Array[][], outputs: Float32Array[][]): boolean {
    while (this.queue.length) {
      const m = this.queue[0]!;
      if ("at" in m && m.at > currentTime) break;
      this.queue.shift();
      this.apply(m);
    }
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
    const H = this.harmonics;
    const ro = this.rolloff;
    const twoPi = 2 * Math.PI;
    const voiceNorm = this.norm * 0.22;
    for (let i = 0; i < L.length; i++) {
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
        v.phase += (twoPi * v.freq) / sampleRate;
        if (v.phase > twoPi) v.phase -= twoPi;
        let a = 1;
        let vs = 0;
        for (let n = 1; n <= H; n++) {
          if (v.freq * n > sampleRate * 0.45) break;
          vs += a * Math.sin(n * v.phase);
          a *= ro;
        }
        s += vs * v.gain;
      }
      const y = Math.tanh(s * voiceNorm * 1.4) / 1.4;
      L[i] = y;
      R[i] = y;
    }
    return true;
  }
}

registerProcessor("harmonia-synth", HarmoniaSynth);
