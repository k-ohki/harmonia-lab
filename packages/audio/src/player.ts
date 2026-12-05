/**
 * ChordPlayer：アプリ共通の「和音 / 進行」再生状態。
 *  - 和音モード：現在の和音を鳴らし続け、変更時はグライドで滑らかに移る
 *  - 進行モード：プリセットを声部連結しながらループ再生
 * 描画側は current() を毎フレーム呼べば、音と同期した和音情報が得られる。
 */
import {
  type Chord,
  closeVoicing,
  type HarmonicFunction,
  makeChord,
  midiToFreq,
  preset,
  romanProgression,
  smoothVoiceLeading,
  type Tuning,
} from "@harmonia/theory";
import { AudioEngine, Sequencer } from "./engine.ts";
import { onSoundSettings } from "./settings.ts";

/** 打鍵モードの和音モードで打ち直す間隔（秒） */
const RESTRIKE_SECONDS = 2.6;

export interface ChordMeta {
  chord: Chord;
  midis: number[];
  stepIndex: number;
  label: string;
  func: HarmonicFunction | null;
}

export interface CurrentChord extends ChordMeta {
  freqs: number[];
  level: number;
  /** この和音が鳴り始めてからの秒 */
  elapsed: number;
  playing: boolean;
}

export type PlayMode = "chord" | "progression";

const LOW = 52;
const HIGH = 79;

/** 音域内に収めつつ声部連結 */
export function leadVoices(prev: number[] | null, chord: Chord): number[] {
  if (!prev || prev.length !== chord.pcs.length) return closeVoicing(chord, 55);
  const vl = smoothVoiceLeading(prev, chord.pcs);
  let to = vl.to;
  const mean = to.reduce((s, m) => s + m, 0) / to.length;
  if (mean > HIGH - 6) to = to.map((m) => m - 12);
  if (mean < LOW + 6) to = to.map((m) => m + 12);
  return to;
}

export class ChordPlayer {
  readonly engine = new AudioEngine<ChordMeta>();
  readonly seq = new Sequencer<ChordMeta>(this.engine);
  tuning: Tuning = "12-TET";
  keyPc = 0;
  mode: PlayMode = "chord";
  chord: Chord = makeChord(0, "maj");
  midis: number[] = closeVoicing(this.chord, 55);
  presetId = "pop";
  /** presetId === "custom" のときに使うローマ数字列（例 "I vi IV V"） */
  customRoman = "I vi ii V";
  steps: ChordMeta[] = [];
  playing = false;
  private listeners = new Set<() => void>();

  private restrikeTimer: number | null = null;

  constructor() {
    this.rebuildSteps();
    // 音色・鳴らし方が変わったら、鳴っている音に反映する
    onSoundSettings(() => this.refresh());
  }

  private startRestrike() {
    this.stopRestrike();
    this.restrikeTimer = window.setInterval(() => {
      if (this.playing && this.mode === "chord" && this.engine.style === "strike") {
        this.engine.play(this.freqsOf(this.midis, this.chord), {}, this.metaOfCurrent());
      }
    }, RESTRIKE_SECONDS * 1000);
  }

  private stopRestrike() {
    if (this.restrikeTimer !== null) window.clearInterval(this.restrikeTimer);
    this.restrikeTimer = null;
  }

  onChange(cb: () => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  private emit() {
    this.listeners.forEach((cb) => cb());
  }

  /** 調律に応じた周波数。和音モードでは純正律の基準を根音に置く（4:5:6 が正確に鳴る） */
  freqsOf(midis: readonly number[], chord: Chord): number[] {
    const tonic = this.mode === "chord" ? chord.root : this.keyPc;
    return midis.map((m) => midiToFreq(m, this.tuning, tonic));
  }

  rebuildSteps() {
    const p = this.presetId === "custom" ? romanProgression(this.customRoman, this.keyPc) : preset(this.presetId).build(this.keyPc);
    let prev: number[] | null = null;
    this.steps = p.map((s, i) => {
      const midis = leadVoices(prev, s.chord);
      prev = midis;
      return { chord: s.chord, midis, stepIndex: i, label: s.label, func: s.func };
    });
    if (this.mode === "progression") {
      this.seq.setSteps(this.steps.map((m) => ({ freqs: this.freqsOf(m.midis, m.chord), meta: m })));
    }
  }

  setTuning(t: Tuning) {
    this.tuning = t;
    this.refresh();
  }

  setKey(pc: number) {
    this.keyPc = pc;
    this.rebuildSteps();
    this.refresh();
  }

  setPreset(id: string) {
    this.presetId = id;
    this.rebuildSteps();
    if (this.playing && this.mode === "progression") this.seq.start(0);
    this.emit();
  }

  /** ローマ数字の進行を設定（パースできなければ例外） */
  setCustom(roman: string) {
    romanProgression(roman, this.keyPc); // 検証
    this.customRoman = roman;
    this.setPreset("custom");
  }

  setTempo(secondsPerChord: number) {
    this.seq.secondsPerBeat = secondsPerChord;
  }

  setMode(m: PlayMode) {
    if (m === this.mode) return;
    const wasPlaying = this.playing;
    if (wasPlaying) this.stop();
    this.mode = m;
    this.rebuildSteps();
    if (wasPlaying) void this.start();
    this.emit();
  }

  /** 和音モードで和音を変える（鳴っていればグライド） */
  setChord(chord: Chord, opts: { voiceLead?: boolean; midis?: number[] } = {}) {
    this.chord = chord;
    this.midis = opts.midis ?? (opts.voiceLead === false ? closeVoicing(chord, 55) : leadVoices(this.midis, chord));
    if (this.playing && this.mode === "chord") {
      this.engine.play(this.freqsOf(this.midis, chord), { glide: 0.18 }, this.metaOfCurrent());
    }
    this.emit();
  }

  private metaOfCurrent(): ChordMeta {
    return { chord: this.chord, midis: this.midis, stepIndex: -1, label: this.chord.name, func: null };
  }

  refresh() {
    if (!this.playing) return this.emit();
    if (this.mode === "chord") {
      this.engine.play(this.freqsOf(this.midis, this.chord), { glide: 0.25 }, this.metaOfCurrent());
    } else {
      this.seq.setSteps(this.steps.map((m) => ({ freqs: this.freqsOf(m.midis, m.chord), meta: m })));
    }
    this.emit();
  }

  async start() {
    await this.engine.start();
    this.playing = true;
    if (this.mode === "chord") {
      this.engine.play(this.freqsOf(this.midis, this.chord), { attack: 0.06 }, this.metaOfCurrent());
      this.startRestrike();
    } else {
      this.seq.setSteps(this.steps.map((m) => ({ freqs: this.freqsOf(m.midis, m.chord), meta: m })));
      this.seq.start(0);
    }
    this.emit();
  }

  stop() {
    this.playing = false;
    this.stopRestrike();
    this.seq.stop(false);
    this.engine.cancel(0.5);
    this.emit();
  }

  async toggle(on: boolean) {
    if (on) await this.start();
    else this.stop();
  }

  /** 描画用：いま聞こえている和音 */
  current(): CurrentChord {
    if (!this.playing && this.mode === "chord") {
      const st = this.engine.stateAt();
      return {
        ...this.metaOfCurrent(),
        freqs: this.freqsOf(this.midis, this.chord),
        level: st.level,
        elapsed: 0,
        playing: false,
      };
    }
    const st = this.engine.stateAt();
    const meta = st.event?.meta ?? (this.mode === "progression" ? this.steps[0] : undefined) ?? this.metaOfCurrent();
    const freqs = st.freqs.length ? st.freqs : this.freqsOf(meta.midis, meta.chord);
    return { ...meta, freqs, level: st.level, elapsed: st.elapsed, playing: this.playing };
  }
}
