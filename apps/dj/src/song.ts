/**
 * 曲のエンジン：トランスポートの各ステップで、ジャンルのパターンと曲の構成（セクション）に従って音を予約する。
 * 和声は 8 小節ごとに「群の語」で生成し、DJ（ローカル or AI）がセクションの切り替わりでパラメータを変える。
 */
import {
  AudioEngine,
  type DrumKind,
  GrooveMachine,
  leadVoices,
  Transport,
} from "@harmonia/audio";
import {
  type Chord,
  euclid,
  generatePhrase,
  type GeneratorId,
  type GroupStep,
  makeChord,
  midiToFreq,
  mod12,
  mulberry32,
  type Rng,
  toTriad,
} from "@harmonia/theory";
import { type GenreSpec, genre, type TrackSpec } from "./genres.ts";

export type SectionKind = "intro" | "build" | "drop" | "break" | "outro";

export const SECTION_LABELS: Record<SectionKind, string> = { intro: "イントロ", build: "ビルド", drop: "ドロップ", break: "ブレイク", outro: "アウトロ" };

/** セクションごとに鳴らすトラック */
const ACTIVE: Record<SectionKind, readonly string[]> = {
  intro: ["kick", "hatC", "perc"],
  build: ["kick", "hatC", "snare", "clap", "chords", "bass"],
  drop: ["kick", "snare", "clap", "hatC", "hatO", "perc", "bass", "chords"],
  break: ["chords", "perc", "hatO"],
  outro: ["kick", "hatC", "chords"],
};

export interface Macro {
  /** 0..1：音数・音量・フィルター */
  energy: number;
  /** 0..1：生成元の多様さ（低い＝機能和声、高い＝ネオ・リーマン・長三度など） */
  complexity: number;
  /** 0..1：調の外へ出る度合い・七の和音・声部移動の大きさ */
  tension: number;
}

export interface Section {
  kind: SectionKind;
  bars: number;
  startBar: number;
}

/** DJ が 1 セクションごとに決めること（JSON にできる） */
export interface Decision {
  section: SectionKind;
  bars: number;
  genre?: string;
  bpm?: number;
  macro?: Partial<Macro>;
  /** 生成元の重みを直接指定（指定しなければマクロから決める） */
  weights?: Partial<Record<GeneratorId, number>>;
  /** 周期モードの語（例 ["T4"]）。null で解除 */
  cycle?: GeneratorId[] | null;
  /** 調を群の元で動かす（例 "T7"）。和音は次のフレーズから */
  modulate?: GeneratorId | null;
  /** トラックのパターンを差し替え */
  tracks?: Partial<Record<string, TrackSpec>>;
  message?: string;
  by?: "local" | "ai";
}

export interface ChordEvent {
  time: number;
  bar: number;
  chord: Chord;
  triad: Chord;
  gen: GeneratorId | null;
}

export interface SongState {
  genre: string;
  bpm: number;
  key: number;
  keyName: string;
  macro: Macro;
  section: Section;
  bar: number;
  chord: string;
  recentChords: { chord: string; gen: string | null }[];
  weights: Partial<Record<GeneratorId, number>>;
  cycle: GeneratorId[] | null;
  tracks: Record<string, TrackSpec>;
}

const PC = ["C", "D♭", "D", "E♭", "E", "F", "F♯", "G", "A♭", "A", "B♭", "B"];

export class Song {
  readonly ctx: AudioContext;
  readonly groove: GrooveMachine;
  readonly synth: AudioEngine;
  readonly transport: Transport;
  g: GenreSpec = genre("house");
  tracks: Record<string, TrackSpec> = {};
  macro: Macro = { energy: 0.7, complexity: 0.35, tension: 0.35 };
  key = 0;
  weights: Partial<Record<GeneratorId, number>> = {};
  weightsOverride: Partial<Record<GeneratorId, number>> | null = null;
  cycle: GeneratorId[] | null = null;
  section: Section = { kind: "intro", bars: 8, startBar: 0 };
  /** 次のセクションを決める関数（DJ）。セクションの最後の小節の頭で呼ばれる */
  decide: (state: SongState) => Decision = () => ({ section: "drop", bars: 8 });
  onDecision: ((d: Decision) => void) | null = null;
  chordEvents: ChordEvent[] = [];
  private phrase: GroupStep[] = [];
  private phraseStartBar = 0;
  private current: Chord = makeChord(0, "maj");
  private voicing: number[] | null = null;
  private rng: Rng;
  private pending: Decision[] = [];

  constructor(seed = Date.now()) {
    this.ctx = new AudioContext({ latencyHint: "interactive" });
    this.groove = new GrooveMachine(this.ctx);
    this.synth = new AudioEngine({ ctx: this.ctx, destination: this.groove.input });
    this.transport = new Transport(this.ctx);
    this.rng = mulberry32(seed);
    this.setGenre("house", 0);
    this.transport.onBar = (bar, time) => this.onBar(bar, time);
    this.transport.onStep = (e) => this.onStep(e.time, e.bar, e.step, e.dur);
  }

  async init() {
    await this.groove.init();
  }

  async start() {
    await this.ctx.resume();
    try {
      await this.synth.start();
    } catch (e) {
      // AudioWorklet が使えない環境：和音は内蔵サンプルで鳴らし、ドラムとベースは続ける
      console.warn("synth unavailable, using sample chords", e);
      this.groove.useBuiltinChordSample();
    }
    this.chordEvents = [];
    this.voicing = null;
    this.section = { kind: "intro", bars: 8, startBar: 0 };
    this.newPhrase(0);
    this.transport.start();
  }

  stop() {
    this.transport.stop();
    this.synth.cancel(0.3);
  }

  get playing() {
    return this.transport.running;
  }

  setGenre(id: string, rampBars = 4) {
    this.g = genre(id);
    this.tracks = { ...this.g.drums, bass: this.g.bass, chords: this.g.chords } as Record<string, TrackSpec>;
    this.transport.swing = this.g.swing;
    this.transport.stepsPerBar = this.g.stepsPerBar;
    if (rampBars > 0 && this.transport.running) this.transport.rampBpm(this.g.bpm, rampBars);
    else this.transport.bpm = this.g.bpm;
    this.groove.setBassCutoff(this.g.bass.cutoff);
    if (this.g.harmony.minor && this.current.quality.id === "maj" && !this.transport.running) this.current = makeChord(this.key + 9, "min");
    this.updateWeights();
  }

  setMacro(m: Partial<Macro>) {
    this.macro = { ...this.macro, ...m };
    this.updateWeights();
  }

  /** マクロ（複雑さ・緊張）とジャンルから生成元の重みを決める */
  private updateWeights() {
    if (this.weightsOverride) {
      this.weights = { ...this.weightsOverride };
      return;
    }
    const base = { ...this.g.harmony.weights };
    const c = this.macro.complexity;
    // 複雑さが上がると、ネオ・リーマン変換と三度の移動（長三度・短三度）が混ざる
    const extra: Partial<Record<GeneratorId, number>> = { P: 1.2 * c, L: 1.5 * c, R: 1.5 * c, T4: 0.8 * c * c, T3: 0.6 * c * c, T8: 0.5 * c * c, T2: 0.6 * c };
    for (const [k, v] of Object.entries(extra)) base[k as GeneratorId] = (base[k as GeneratorId] ?? 0) * (1 - 0.3 * c) + v!;
    // 機能遷移 F は複雑さが低いほど強い
    base.F = (base.F ?? 0) + 2 * (1 - c);
    this.weights = base;
  }

  state(): SongState {
    const now = this.ctx.currentTime;
    const cur = this.chordAt(now);
    return {
      genre: this.g.id,
      bpm: Math.round(this.transport.bpm),
      key: this.key,
      keyName: PC[mod12(this.key)]!,
      macro: { ...this.macro },
      section: { ...this.section },
      bar: this.transport.position(now)?.bar ?? 0,
      chord: cur?.chord.name ?? this.current.name,
      recentChords: this.chordEvents.slice(-8).map((e) => ({ chord: e.chord.name, gen: e.gen })),
      weights: { ...this.weights },
      cycle: this.cycle,
      tracks: structuredClone(this.tracks),
    };
  }

  chordAt(t: number): ChordEvent | null {
    let cur: ChordEvent | null = null;
    for (const e of this.chordEvents) {
      if (e.time <= t) cur = e;
      else break;
    }
    return cur;
  }

  /** 次以降のセクションの決定を予約する（AI に指示したとき）。先頭から順にセクションの頭で使う */
  queue(...ds: Decision[]) {
    this.pending.push(...ds);
  }

  /** 予約されているセクションの数 */
  get queued(): number {
    return this.pending.length;
  }

  clearQueue() {
    this.pending = [];
  }

  /** セクションを変えずに、いますぐ（次の小節から）パラメータを変える */
  applyNow(d: Omit<Partial<Decision>, "section" | "bars">) {
    this.applyChanges(d);
  }

  private applyChanges(d: Omit<Partial<Decision>, "section" | "bars">) {
    if (d.genre && d.genre !== this.g.id) this.setGenre(d.genre, 4);
    if (d.bpm) this.transport.rampBpm(Math.max(60, Math.min(190, d.bpm)), 4);
    if (d.macro) this.setMacro(d.macro);
    if (d.weights !== undefined) {
      this.weightsOverride = d.weights && Object.keys(d.weights).length ? d.weights : null;
      this.updateWeights();
    }
    if (d.cycle !== undefined) this.cycle = d.cycle && d.cycle.length ? d.cycle : null;
    if (d.modulate) {
      const n = Number(d.modulate.replace(/^T/, ""));
      if (Number.isFinite(n)) this.key = mod12(this.key + n);
    }
    if (d.tracks) for (const [k, v] of Object.entries(d.tracks)) if (v) this.tracks[k] = { ...this.tracks[k], ...v };
  }

  private applyDecision(d: Decision, bar: number) {
    this.applyChanges(d);
    this.section = { kind: d.section, bars: Math.max(2, Math.min(32, Math.round(d.bars))), startBar: bar };
    this.onDecision?.(d);
  }

  private onBar(bar: number, time: number) {
    const s = this.section;
    // セクションの切り替わり
    if (bar >= s.startBar + s.bars) {
      const d = this.pending.shift() ?? this.decide(this.state());
      this.applyDecision(d, bar);
      this.newPhrase(bar);
      this.sectionStart(time);
    } else if (bar === 0) {
      this.sectionStart(time);
    } else if ((bar - this.phraseStartBar) % 8 === 0) {
      this.newPhrase(bar);
    }
    // 和音（barsPerChord ごと）
    const bpc = this.g.harmony.barsPerChord;
    const idx = Math.floor((bar - this.phraseStartBar) / bpc);
    if ((bar - this.phraseStartBar) % bpc === 0 && this.phrase[idx]) {
      const st = this.phrase[idx]!;
      this.current = st.triad;
      this.chordEvents.push({ time, bar, chord: st.chord, triad: st.triad, gen: st.gen });
      if (this.chordEvents.length > 64) this.chordEvents.splice(0, 16);
      this.voicing = leadVoices(this.voicing, st.chord);
      // 中音域に保つ
      const mean = this.voicing.reduce((a, b) => a + b, 0) / this.voicing.length;
      if (mean > 70) this.voicing = this.voicing.map((m) => m - 12);
      if (mean < 54) this.voicing = this.voicing.map((m) => m + 12);
    }
  }

  /** セクション開始時の演出（ビルドのフィルター・ライザー、ドロップで開く） */
  private sectionStart(time: number) {
    const s = this.section;
    const barDur = this.transport.stepDur() * this.transport.stepsPerBar;
    const e = this.macro.energy;
    if (s.kind === "build") {
      this.groove.sweep(500, 14000, time, s.bars * barDur);
      this.groove.riser(time + (s.bars - 2) * barDur, 2 * barDur, 0.12 + 0.15 * e);
    } else if (s.kind === "break") {
      this.groove.sweep(9000, 1400, time, 2 * barDur);
    } else {
      this.groove.openFilter(time);
    }
  }

  private newPhrase(bar: number) {
    this.phraseStartBar = bar;
    const t = this.macro.tension;
    const chords = Math.max(1, Math.ceil(8 / this.g.harmony.barsPerChord));
    this.phrase = generatePhrase(
      this.current,
      chords,
      {
        weights: this.weights,
        keyPc: this.key,
        gravity: Math.max(0, this.g.harmony.gravity * (1 - 0.8 * t)),
        vlBudget: Math.round(this.g.harmony.vlBudget + 4 * t),
        cycle: this.cycle,
        sevenths: this.g.harmony.sevenths || t > 0.7,
      },
      this.rng,
    );
  }

  private hitAt(spec: TrackSpec | undefined, bar: number, step: number): number {
    if (!spec) return 0;
    const n = spec.n;
    const idx = (bar * this.transport.stepsPerBar + step) % n;
    const on = spec.hits ? spec.hits.includes(idx) : euclid(spec.k ?? 0, n, spec.rot ?? 0)[idx];
    if (!on) return 0;
    return spec.vel ?? 1;
  }

  private onStep(time: number, bar: number, step: number, dur: number) {
    const s = this.section;
    const active = new Set(ACTIVE[s.kind]);
    const e = this.macro.energy;
    const accent = step % 4 === 0 ? 1 : 0.82;
    const inSection = bar - s.startBar;
    // エネルギーが低いと飾りのトラックを減らす
    if (e < 0.35) {
      active.delete("hatO");
      active.delete("perc");
    }
    if (e < 0.2) active.delete("clap");

    for (const kind of ["kick", "snare", "clap", "hatC", "hatO", "perc"] as Exclude<DrumKind, "bass">[]) {
      if (!active.has(kind)) continue;
      const v = this.hitAt(this.tracks[kind], bar, step);
      if (!v) continue;
      this.groove.hit(kind, time, v * accent * (0.6 + 0.4 * e));
      if (kind === "kick") {
        this.groove.duck(time, 0.35 + 0.3 * (1 - e));
        this.synth.duck(time, 0.45);
      }
    }
    // ビルドの最後 4 小節：スネアの連打（だんだん細かく）
    if (s.kind === "build" && inSection >= s.bars - 4) {
      const left = s.bars - inSection;
      const every = left > 2 ? 4 : left > 1 ? 2 : 1;
      if (step % every === 0) this.groove.hit("snare", time, 0.3 + 0.6 * (1 - left / 4) * e);
    }
    // ベース
    if (active.has("bass")) {
      const v = this.hitAt(this.tracks.bass, bar, step);
      if (v && this.voicing) {
        const b = this.g.bass;
        const root = this.current.root;
        const baseMidi = 12 * (b.octave + 1) + mod12(root);
        let midi = baseMidi;
        if (b.style === "octave" && step % 8 >= 4) midi += 12;
        if (b.style === "arp") {
          const tones = toTriad(this.current).pcs.map((pc) => 12 * (b.octave + 1) + mod12(pc));
          midi = tones[(bar * this.transport.stepsPerBar + step) % tones.length]!;
          if (midi < baseMidi) midi += 12;
        }
        const len = b.style === "long" ? dur * 6 : dur * 1.6;
        this.groove.note("bass", time, midiToFreq(midi), len, v * (0.7 + 0.3 * e));
      }
    }
    // 和音
    if (active.has("chords") && this.voicing) {
      const v = this.hitAt(this.tracks.chords, bar, step);
      const breakPad = s.kind === "break" && step === 0;
      if (v || breakPad) {
        const freqs = this.voicing.map((m) => midiToFreq(m));
        if (this.groove.hasChordSample()) {
          const len = breakPad ? dur * this.transport.stepsPerBar : dur * this.g.chords.durSteps;
          for (const f of freqs) this.groove.note("chord", time, f, len, 0.5);
        } else {
          this.synth.play(freqs, { at: time, strike: true, decay: true, attack: 0.01 });
        }
      }
    }
  }
}
