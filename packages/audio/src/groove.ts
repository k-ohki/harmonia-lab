/**
 * グルーヴ・マシン：ドラム・ベース・（サンプルの）和音を、AudioContext の時刻に予約して鳴らす。
 * 音はすべて「サンプル」として扱う：合成したドラム音も、録音した音も、同じ経路（AudioBufferSourceNode）で再生する。
 *
 *  [各ボイス] → groove バス ─┐
 *  [ベース] → ローパス → duck バス ─┼→ マスター・フィルター（ビルドアップ用）→ 出力
 *  [和音（AudioEngine）] → duck ─┘
 */
import { BASS_REF_HZ, DEFAULT_LENGTH, type DrumKind } from "./drums.ts";
import { renderDrum } from "./dsp.ts";
import { type SampleInfo, toAudioBuffer } from "./sampler.ts";

export type Slot = DrumKind | "chord" | "lead" | "arp";
export const DRUM_SLOTS: readonly DrumKind[] = ["kick", "snare", "clap", "hatC", "hatO", "perc", "bass"];

export interface SlotSource {
  buffer: AudioBuffer;
  /** 持続音のループ区間（秒） */
  loop?: { start: number; end: number } | null;
  /** 音符の終わりの減衰（秒） */
  release?: number;
  /** 音程のある音なら基本周波数（ベース・和音で再生速度を決める） */
  f0: number | null;
  /** 録音したサンプルか */
  sample: SampleInfo | null;
}

export class GrooveMachine {
  readonly input: GainNode; // 和音エンジンなどを繋ぐ（ダッキング対象）
  readonly output: GainNode;
  readonly masterFilter: BiquadFilterNode;
  readonly analyser: AnalyserNode;
  private drumBus: GainNode;
  private duckBus: GainNode;
  private bassFilter: BiquadFilterNode;
  private sources = new Map<Slot, SlotSource>();
  private builtin = new Map<DrumKind, SlotSource>();
  private noise: AudioBuffer;
  backend: "wasm" | "js" = "js";
  /** トラックごとの音量 */
  levels: Record<Slot, number> = { kick: 1, snare: 0.7, clap: 0.6, hatC: 0.4, hatO: 0.35, perc: 0.45, bass: 0.8, chord: 0.55, lead: 0.6, arp: 0.4 };

  constructor(readonly ctx: AudioContext, destination: AudioNode = ctx.destination) {
    this.output = ctx.createGain();
    this.output.gain.value = 0.85;
    this.masterFilter = ctx.createBiquadFilter();
    this.masterFilter.type = "lowpass";
    this.masterFilter.frequency.value = 20000;
    this.masterFilter.Q.value = 0.8;
    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 2048;
    // 簡単なマスター・リミッター
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -10;
    comp.ratio.value = 8;
    comp.attack.value = 0.003;
    comp.release.value = 0.15;
    this.drumBus = ctx.createGain();
    this.duckBus = ctx.createGain();
    this.input = ctx.createGain();
    this.bassFilter = ctx.createBiquadFilter();
    this.bassFilter.type = "lowpass";
    this.bassFilter.frequency.value = 1200;
    this.drumBus.connect(this.masterFilter);
    this.bassFilter.connect(this.duckBus);
    this.input.connect(this.duckBus);
    this.duckBus.connect(this.masterFilter);
    this.masterFilter.connect(comp);
    comp.connect(this.output);
    this.output.connect(this.analyser);
    this.analyser.connect(destination);
    // ライザー用ノイズ
    this.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }

  /** 内蔵のドラム・ベース音を合成する（WASM があれば WASM で） */
  async init(): Promise<void> {
    for (const k of ["kick", "snare", "clap", "hatC", "hatO", "perc", "bass"] as DrumKind[]) {
      const { data, backend } = await renderDrum(k, this.ctx.sampleRate, DEFAULT_LENGTH[k]);
      this.backend = backend;
      const buf = this.ctx.createBuffer(1, data.length, this.ctx.sampleRate);
      buf.copyToChannel(data as Float32Array<ArrayBuffer>, 0);
      this.builtin.set(k, { buffer: buf, f0: k === "bass" ? BASS_REF_HZ : null, sample: null });
    }
  }

  /** スロットに録音したサンプルを割り当てる（null で内蔵音に戻す） */
  assign(slot: Slot, s: SampleInfo | null) {
    if (!s) {
      this.sources.delete(slot);
      return;
    }
    this.sources.set(slot, { buffer: toAudioBuffer(this.ctx, s), f0: s.f0, sample: s });
  }

  /** 合成した音（AI のレシピなど）をスロットに割り当てる。f0 は音程つきの場合の基準周波数 */
  assignData(slot: Slot, data: Float32Array, sampleRate: number, f0: number | null, loop: { start: number; end: number } | null = null, release = 0.04) {
    const buf = this.ctx.createBuffer(1, Math.max(1, data.length), sampleRate);
    buf.copyToChannel(data as Float32Array<ArrayBuffer>, 0);
    this.sources.set(slot, { buffer: buf, f0, sample: null, loop, release });
  }

  /** 内蔵音に戻す */
  unassign(slot: Slot) {
    this.sources.delete(slot);
  }

  assigned(slot: Slot): SampleInfo | null {
    return this.sources.get(slot)?.sample ?? null;
  }

  private source(slot: Slot): SlotSource | null {
    return this.sources.get(slot) ?? (slot === "chord" || slot === "lead" || slot === "arp" ? null : this.builtin.get(slot as DrumKind) ?? null);
  }

  /** ドラムを鳴らす */
  hit(slot: DrumKind, time: number, velocity = 1, rate = 1) {
    const src = this.source(slot);
    if (!src) return;
    const node = this.ctx.createBufferSource();
    node.buffer = src.buffer;
    node.playbackRate.value = rate;
    const g = this.ctx.createGain();
    g.gain.value = velocity * this.levels[slot];
    node.connect(g);
    g.connect(slot === "bass" ? this.bassFilter : this.drumBus);
    node.start(time);
    // 録音サンプルは長いことがあるので、1 小節程度で止める
    if (src.sample) {
      g.gain.setValueAtTime(velocity * this.levels[slot], time + 1.2);
      g.gain.linearRampToValueAtTime(0, time + 1.4);
      node.stop(time + 1.45);
    }
  }

  /** 音程つきで鳴らす（ベース・和音・メロディ・アルペジオ） */
  note(slot: "bass" | "chord" | "lead" | "arp", time: number, freq: number, dur: number, velocity = 1) {
    const src = this.source(slot);
    if (!src) return;
    const f0 = src.f0 ?? 261.63;
    const node = this.ctx.createBufferSource();
    node.buffer = src.buffer;
    const rate = freq / f0;
    node.playbackRate.value = rate;
    if (src.loop) {
      node.loop = true;
      node.loopStart = src.loop.start;
      node.loopEnd = src.loop.end;
    }
    const rel = src.release ?? 0.04;
    const g = this.ctx.createGain();
    const v = velocity * this.levels[slot];
    g.gain.setValueAtTime(v, time);
    g.gain.setValueAtTime(v, time + Math.max(0.01, dur - 0.005));
    g.gain.linearRampToValueAtTime(0, time + dur + rel);
    node.connect(g);
    g.connect(slot === "bass" ? this.bassFilter : this.duckBus);
    node.start(time);
    node.stop(time + dur + rel + 0.02);
  }

  /** スロットに音があるか（lead・arp は割り当てたときだけ） */
  has(slot: Slot): boolean {
    return !!this.source(slot);
  }

  hasChordSample(): boolean {
    return this.sources.has("chord");
  }

  /** 合成器（AudioWorklet）が使えない環境のために、和音用の内蔵サンプル（整数倍音 8 本・減衰）を用意する */
  useBuiltinChordSample() {
    if (this.sources.has("chord")) return;
    const sr = this.ctx.sampleRate;
    const f0 = 261.63;
    const n = Math.floor(sr * 1.6);
    const buf = this.ctx.createBuffer(1, n, sr);
    const d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      let v = 0;
      for (let h = 1; h <= 8; h++) v += 0.88 ** (h - 1) * Math.exp(-t / (1.4 / (1 + 0.3 * (h - 1)))) * Math.sin(2 * Math.PI * f0 * h * t);
      d[i] = v * 0.18 * Math.min(1, t / 0.004);
    }
    this.sources.set("chord", { buffer: buf, f0, sample: null });
  }

  /** サイドチェイン：キックに合わせて duck バスを下げる */
  duck(time: number, depth = 0.4, release = 0.16) {
    const g = this.duckBus.gain;
    g.cancelScheduledValues(time);
    g.setValueAtTime(depth, time);
    g.setTargetAtTime(1, time + 0.008, release / 3);
  }

  setBassCutoff(hz: number, time = this.ctx.currentTime) {
    this.bassFilter.frequency.setTargetAtTime(hz, time, 0.05);
  }

  /** ビルドアップ用のフィルター・スイープ */
  sweep(from: number, to: number, time: number, dur: number) {
    const f = this.masterFilter.frequency;
    f.cancelScheduledValues(time);
    f.setValueAtTime(from, time);
    f.exponentialRampToValueAtTime(Math.max(40, to), time + dur);
  }

  openFilter(time: number) {
    const f = this.masterFilter.frequency;
    f.cancelScheduledValues(time);
    f.setValueAtTime(20000, time);
  }

  /** 上昇するノイズ（ビルドアップ） */
  riser(time: number, dur: number, gain = 0.25) {
    const node = this.ctx.createBufferSource();
    node.buffer = this.noise;
    node.loop = true;
    const bp = this.ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.Q.value = 3;
    bp.frequency.setValueAtTime(400, time);
    bp.frequency.exponentialRampToValueAtTime(9000, time + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, time);
    g.gain.exponentialRampToValueAtTime(gain, time + dur * 0.95);
    g.gain.linearRampToValueAtTime(0, time + dur);
    node.connect(bp);
    bp.connect(g);
    g.connect(this.drumBus);
    node.start(time);
    node.stop(time + dur + 0.05);
  }
}
