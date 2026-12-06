/**
 * 音声エンジン。
 *  - AudioWorklet で加算合成（倍音構造は theory と一致）
 *  - 予定した音のタイムラインを保持し、描画側は stateAt(now) で「いま鳴っている音」を得る
 *    → 音と映像が同じ時計（AudioContext.currentTime）で同期する
 */
import workletUrl from "./synth.worklet.ts?worker&url";
import type { PlayStyle, Timbre } from "@harmonia/theory";
import { currentTimbre, onSoundSettings, soundSettings } from "./settings.ts";

// CI（scripts/build-wasm.sh）が置いた WASM があれば使う。無ければ JS 版の合成器で動く。
const wasmUrls = import.meta.glob<string>("./wasm/*.wasm", { query: "?url", import: "default", eager: true });
export const wasmUrl: string | undefined = Object.values(wasmUrls)[0];

/** data: URL（1 ファイル化したアーティファクト）は Blob URL に変換する（Worklet はこちらの方が確実） */
export function toLoadableUrl(url: string, mime = "text/javascript"): string {
  if (!url.startsWith("data:")) return url;
  const comma = url.indexOf(",");
  const meta = url.slice(5, comma);
  const body = url.slice(comma + 1);
  const bytes = meta.endsWith(";base64") ? Uint8Array.from(atob(body), (c) => c.charCodeAt(0)) : new TextEncoder().encode(decodeURIComponent(body));
  return URL.createObjectURL(new Blob([bytes], { type: mime }));
}

/** URL（data: を含む）からバイト列を得る */
export async function fetchBytes(url: string): Promise<ArrayBuffer> {
  if (url.startsWith("data:")) {
    const comma = url.indexOf(",");
    return Uint8Array.from(atob(url.slice(comma + 1)), (c) => c.charCodeAt(0)).buffer;
  }
  return (await fetch(url)).arrayBuffer();
}

export interface EngineOptions {
  /** 既存の AudioContext を共有する（DJ で打楽器と同期させるため） */
  ctx?: AudioContext;
  /** 出力先（既定は ctx.destination） */
  destination?: AudioNode;
}

export type SynthBackend = "js" | "wasm";

export interface ScheduledEvent<M = unknown> {
  time: number;
  /** null = 消音 */
  freqs: number[] | null;
  glide: number;
  attack: number;
  release: number;
  /** 打鍵（包絡を戻す）か */
  strike: boolean;
  /** 減衰モードか（打鍵モード） */
  decay: boolean;
  meta?: M;
}

export interface SoundState<M = unknown> {
  /** 表示用の現在周波数（グライド補間済み）。消音中は最後の値 */
  freqs: number[];
  /** 0..1 の音量エンベロープ（概算） */
  level: number;
  /** 現在のイベント */
  event: ScheduledEvent<M> | null;
  /** 現在のイベント開始からの経過秒 */
  elapsed: number;
  /** 減衰モードか */
  decaying: boolean;
  /** 最後の打鍵からの経過秒（減衰の計算用） */
  sinceStrike: number;
}

export interface PlayOptions {
  /** 開始時刻（AudioContext 時間）。省略時は今すぐ */
  at?: number;
  glide?: number;
  attack?: number;
  release?: number;
  /** 打鍵する（既定：鳴らし方が「打鍵」なら true） */
  strike?: boolean;
  /** 減衰させる（既定：鳴らし方が「打鍵」なら true）。音程スイープなどは false を渡す */
  decay?: boolean;
}

export class AudioEngine<M = unknown> {
  readonly ctx: AudioContext;
  readonly analyser: AnalyserNode;
  private node: AudioWorkletNode | null = null;
  private master: GainNode;
  private timeline: ScheduledEvent<M>[] = [];
  private ready: Promise<void>;
  /** 合成に使っているバックエンド */
  backend: SynthBackend = "js";
  /** 現在の音色（全アプリ共通の設定に追従） */
  timbre: Timbre = currentTimbre();
  /** 現在の鳴らし方 */
  style: PlayStyle = soundSettings().style;

  constructor(opts: EngineOptions = {}) {
    this.ctx = opts.ctx ?? new AudioContext({ latencyHint: "interactive" });
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.9;
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 16384;
    this.analyser.smoothingTimeConstant = 0.6;
    this.master.connect(this.analyser);
    this.analyser.connect(opts.destination ?? this.ctx.destination);
    // デバッグ・テスト用にエンジンを公開（スモークテストで実際の出力スペクトルを調べる）
    ((globalThis as Record<string, unknown>).__harmoniaEngines ??= [] as unknown[]) as unknown[];
    ((globalThis as Record<string, unknown>).__harmoniaEngines as unknown[]).push(this);
    onSoundSettings((st) => {
      this.timbre = this.customTimbre ?? currentTimbre();
      this.style = st.style;
      this.sendTimbre();
    });
    // Blob URL で読めなければ元の URL（data: を含む）で再試行する
    // AudioWorklet が無い環境（セキュアでない枠など）では、start() が失敗を返す（呼び出し側が代わりの経路に切り替える）
    if (!this.ctx.audioWorklet) {
      this.ready = Promise.reject(new Error("AudioWorklet is not available in this context"));
      this.ready.catch(() => {});
      return;
    }
    this.ready = this.ctx.audioWorklet.addModule(toLoadableUrl(workletUrl)).catch(() => this.ctx.audioWorklet.addModule(workletUrl)).then(async () => {
      this.node = new AudioWorkletNode(this.ctx, "harmonia-synth", { outputChannelCount: [2] });
      this.node.connect(this.master);
      this.sendTimbre();
      this.node.port.onmessage = (e: MessageEvent<{ type: string; value: SynthBackend; error?: string }>) => {
        if (e.data.type === "backend") {
          this.backend = e.data.value;
          if (e.data.error) console.warn("WASM synth failed, using JS:", e.data.error);
          else console.info(`harmonia synth backend: ${this.backend}`);
        }
      };
      if (wasmUrl) {
        try {
          const module = await WebAssembly.compile(await fetchBytes(wasmUrl));
          this.node.port.postMessage({ type: "wasm", module });
        } catch (err) {
          console.warn("WASM load failed, using JS synth", err);
        }
      }
    });
  }

  /** 設定の音色の代わりに使う音色（録音した音から作った音色など）。null で設定に戻す */
  customTimbre: Timbre | null = null;
  setCustomTimbre(t: Timbre | null) {
    this.customTimbre = t;
    this.timbre = t ?? currentTimbre();
    this.sendTimbre();
  }

  private sendTimbre() {
    this.node?.port.postMessage({ type: "timbre", partials: this.timbre.partials.map((p) => ({ ...p })), vibrato: { ...this.timbre.vibrato } });
  }

  /** サイドチェイン：time に音量を depth まで下げ、release 秒で戻す */
  duck(time: number, depth = 0.35, release = 0.18, base = 0.9) {
    const g = this.master.gain;
    g.cancelScheduledValues(time);
    g.setValueAtTime(base * depth, time);
    g.setTargetAtTime(base, time + 0.01, release / 3);
  }

  /** ユーザー操作の中で呼ぶ（iOS Safari 対策） */
  async start(): Promise<void> {
    if (this.ctx.state !== "running") await this.ctx.resume();
    await this.ready;
  }

  /** 出力遅延を考慮した「いま聞こえている」時刻 */
  now(): number {
    const lat = (this.ctx.outputLatency || 0) + (this.ctx.baseLatency || 0);
    return Math.max(0, this.ctx.currentTime - lat);
  }

  play(freqs: number[], opts: PlayOptions = {}, meta?: M): ScheduledEvent<M> {
    const ev: ScheduledEvent<M> = {
      time: opts.at ?? this.ctx.currentTime + 0.02,
      freqs: freqs.slice(),
      glide: opts.glide ?? 0.06,
      attack: opts.attack ?? 0.04,
      release: opts.release ?? 0.4,
      strike: opts.strike ?? this.style === "strike",
      decay: opts.decay ?? this.style === "strike",
      meta,
    };
    this.push(ev);
    this.node?.port.postMessage({ type: "set", at: ev.time, freqs: ev.freqs, glide: ev.glide, attack: ev.attack, strike: ev.strike, decay: ev.decay });
    return ev;
  }

  stop(opts: { at?: number; release?: number } = {}): void {
    const ev: ScheduledEvent<M> = {
      time: opts.at ?? this.ctx.currentTime + 0.01,
      freqs: null,
      glide: 0,
      attack: 0,
      release: opts.release ?? 0.4,
      strike: false,
      decay: false,
    };
    this.push(ev);
    this.node?.port.postMessage({ type: "release", at: ev.time, release: ev.release });
  }

  /** 予定済みで未来のイベントを取り消し、即座に止める */
  cancel(release = 0.25): void {
    const t = this.ctx.currentTime;
    this.timeline = this.timeline.filter((e) => e.time <= t);
    // worklet 側の未来のキューも破棄する
    this.node?.port.postMessage({ type: "clear" });
    this.stop({ at: t, release });
  }

  private push(ev: ScheduledEvent<M>) {
    this.timeline.push(ev);
    this.timeline.sort((a, b) => a.time - b.time);
    // 古いイベントを間引く
    const t = this.ctx.currentTime;
    while (this.timeline.length > 2 && this.timeline[1]!.time < t - 30) this.timeline.shift();
  }

  /** 時刻 t に鳴っている音（描画用） */
  stateAt(t: number = this.now()): SoundState<M> {
    let idx = -1;
    for (let i = 0; i < this.timeline.length; i++) {
      if (this.timeline[i]!.time <= t) idx = i;
      else break;
    }
    if (idx < 0) return { freqs: [], level: 0, event: null, elapsed: 0, decaying: false, sinceStrike: 0 };
    const ev = this.timeline[idx]!;
    const elapsed = t - ev.time;
    if (ev.freqs === null) {
      // 直前の発音イベントの周波数を保持しつつ減衰
      let prev: ScheduledEvent<M> | undefined;
      for (let i = idx - 1; i >= 0; i--) if (this.timeline[i]!.freqs) { prev = this.timeline[i]; break; }
      const level = Math.exp((-4 * elapsed) / Math.max(ev.release, 1e-3));
      return { freqs: prev?.freqs ?? [], level: level < 0.003 ? 0 : level, event: prev ?? null, elapsed, decaying: false, sinceStrike: elapsed };
    }
    // グライド補間（対数領域、worklet と同じ時定数）
    let prevFreqs: number[] | null = null;
    for (let i = idx - 1; i >= 0; i--) {
      const p = this.timeline[i]!;
      if (p.freqs) { prevFreqs = p.freqs; break; }
      break; // 無音を挟んだら補間しない
    }
    const k = prevFreqs ? Math.exp(-elapsed / Math.max(ev.glide / 4, 1e-4)) : 0;
    const freqs = ev.freqs.map((f, i) => {
      const p = prevFreqs?.[i];
      return p ? f * (p / f) ** k : f;
    });
    let level = 1 - Math.exp((-4 * elapsed) / Math.max(ev.attack, 1e-3));
    let strikeAt = ev.time;
    if (ev.decay) {
      // 打鍵からの減衰（打ち直しのない声部も最後の打鍵から数える）
      for (let i = idx; i >= 0; i--) {
        const p = this.timeline[i]!;
        if (!p.freqs) break;
        if (p.strike) {
          strikeAt = p.time;
          break;
        }
      }
      level *= Math.exp(-(t - strikeAt) / (this.timbre.partials[0]?.decay ?? 1.5));
    }
    return { freqs, level, event: ev, elapsed, decaying: ev.decay, sinceStrike: t - strikeAt };
  }

  /** 実測スペクトル（dB）。AnalyserNode の FFT */
  spectrum(out?: Float32Array<ArrayBuffer>): Float32Array<ArrayBuffer> {
    const buf = out ?? new Float32Array(this.analyser.frequencyBinCount);
    this.analyser.getFloatFrequencyData(buf);
    return buf;
  }
}

/**
 * ループ再生するシーケンサ。先読みスケジューリングで音のタイミングを AudioContext 時計に固定する。
 */
export interface SequenceStep<M> {
  freqs: number[];
  /** 拍数（既定 1） */
  beats?: number;
  meta?: M;
}

export class Sequencer<M = unknown> {
  private timer: number | null = null;
  private nextTime = 0;
  private index = 0;
  private steps: SequenceStep<M>[] = [];
  secondsPerBeat = 1.6;
  loop = true;
  glide = 0.12;

  constructor(private engine: AudioEngine<M>) {}

  get playing(): boolean {
    return this.timer !== null;
  }

  setSteps(steps: SequenceStep<M>[]) {
    this.steps = steps;
    if (this.index >= steps.length) this.index = 0;
  }

  start(fromIndex = 0) {
    this.stop(false);
    this.index = fromIndex;
    this.nextTime = this.engine.ctx.currentTime + 0.06;
    const tick = () => {
      const horizon = this.engine.ctx.currentTime + 0.25;
      while (this.nextTime < horizon && this.steps.length) {
        if (this.index >= this.steps.length) {
          if (!this.loop) {
            this.engine.stop({ at: this.nextTime, release: 0.8 });
            this.stop(false);
            this.onEnd?.();
            return;
          }
          this.index = 0;
        }
        const s = this.steps[this.index]!;
        this.engine.play(s.freqs, { at: this.nextTime, glide: this.glide, attack: 0.05 }, s.meta);
        this.nextTime += (s.beats ?? 1) * this.secondsPerBeat;
        this.index++;
      }
    };
    tick();
    this.timer = window.setInterval(tick, 50);
  }

  stop(silence = true) {
    if (this.timer !== null) window.clearInterval(this.timer);
    this.timer = null;
    if (silence) this.engine.cancel();
  }

  onEnd?: () => void;
}
