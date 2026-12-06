/**
 * 曲のエンジン：トランスポートの各ステップで、ジャンルのパターンと曲の構成（セクション）に従って音を予約する。
 * 和声は 8 小節ごとに「群の語」で生成し、DJ（ローカル or AI）がセクションの切り替わりでパラメータを変える。
 */
import {
  AudioEngine,
  type DrumKind,
  GrooveMachine,
  leadVoices,
  type Slot,
  Transport,
} from "@harmonia/audio";
import {
  arpeggio,
  buildPhrase,
  type Chord,
  euclid,
  type MelodyNote,
  type Motif,
  type MotifTransform,
  randomMotif,
  romanProgression,
  SCALES,
  SCALE_TONIC_OFFSET,
  type ScaleId,
  TEMPERAMENTS,
  type Temperament,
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

export type SectionKind = "intro" | "build" | "drop" | "break" | "outro" | "verse" | "pre" | "chorus" | "interlude" | "drift";
export const SECTION_KINDS: readonly SectionKind[] = ["intro", "build", "drop", "break", "outro", "verse", "pre", "chorus", "interlude", "drift"];

export const SECTION_LABELS: Record<SectionKind, string> = {
  intro: "イントロ",
  build: "ビルド",
  drop: "ドロップ",
  break: "ブレイク",
  outro: "アウトロ",
  verse: "A メロ",
  pre: "B メロ",
  chorus: "サビ",
  interlude: "間奏",
  drift: "漂う",
};

/** セクションごとに鳴らすトラック */
const ACTIVE: Record<SectionKind, readonly string[]> = {
  intro: ["kick", "hatC", "perc", "arp"],
  build: ["kick", "hatC", "snare", "clap", "chords", "bass", "arp"],
  drop: ["kick", "snare", "clap", "hatC", "hatO", "perc", "bass", "chords", "arp", "lead"],
  break: ["chords", "perc", "hatO", "arp"],
  outro: ["kick", "hatC", "chords", "arp"],
  verse: ["kick", "snare", "hatC", "bass", "chords", "lead"],
  pre: ["kick", "snare", "clap", "hatC", "bass", "chords", "arp", "lead"],
  chorus: ["kick", "snare", "clap", "hatC", "hatO", "perc", "bass", "chords", "arp", "lead"],
  interlude: ["kick", "hatC", "bass", "chords", "arp", "lead"],
  drift: ["bass", "chords", "arp", "lead", "perc"],
};

/**
 * セクションごとのモチーフの並べ方：クラインの四元群 {e, I, R, RI} の元と、音階上の移調（度数）の組。
 * 同じ種類のセクション（2 回目のサビなど）は同じモチーフを使うので、曲として覚えられる。
 */
export const MOTIF_PLANS: Record<SectionKind, [MotifTransform, number][]> = {
  intro: [["e", 0], ["R", 0]],
  verse: [["e", 0], ["R", 0], ["e", 1], ["RI", -1]],
  pre: [["e", 1], ["e", 2], ["I", 3], ["e", 3]],
  chorus: [["e", 4], ["I", 4], ["e", 2], ["R", 3]],
  interlude: [["R", 2], ["RI", 0], ["e", 1], ["I", 0]],
  drift: [["e", 0], ["I", 0], ["R", 2], ["RI", 1]],
  build: [["e", 0], ["e", 1], ["e", 2], ["e", 3]],
  drop: [["e", 4], ["I", 4], ["e", 2], ["R", 3]],
  break: [["RI", 0], ["R", 0]],
  outro: [["R", 0], ["RI", 0]],
};

const PLAN_LABEL = (p: [MotifTransform, number][]) => p.map(([t, k]) => `${k ? `T${k}·` : ""}${t === "e" ? "" : `${t}·`}m`).join(", ");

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
  family: string;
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
  /** 現在のフレーズのメロディ（フレーズ先頭からのステップ → 音） */
  private melody = new Map<number, MelodyNote[]>();
  private motifs = new Map<SectionKind, Motif>();
  /** 旋律の音階の上書き（null = ジャンルの既定）。学ぶ 5 章の音階をここで使える */
  scaleOverride: ScaleId | null = null;
  /**
   * 音律（null = 12 平均律）。学ぶ 4 章の音律をここで使える。
   * 12 音の音律（三分損益・ピタゴラス・中全音）：進行はそのまま、すべての音を調の主音から測ったセントに付け替える。
   * 12 音以外（五声・純正律・スレンドロ・マカーム・ラーガ）：旋律はその音律の音で作り、和音の代わりにドローン（主音と五度）を鳴らす。
   */
  temperament: Temperament | null = null;
  private arpNotes: number[] = [];
  private arpIdx = 0;
  /** 合成器（AudioWorklet）が使えないとき true */
  synthFailed = false;
  /** ジャンルが変わったとき（内蔵楽器の割り当て直しに使う） */
  onGenreChange: ((g: GenreSpec) => void) | null = null;
  /** いまのフレーズの説明（どの進行・どのモチーフ変形か） */
  phraseInfo = "";
  /** 表示用：いまのフレーズの旋律・並べ方・モチーフ・小節ごとの和音 */
  view: { startBar: number; notes: MelodyNote[]; plan: [MotifTransform, number][]; perBar: number; motif: Motif | null; chords: Chord[] } = {
    startBar: 0,
    notes: [],
    plan: [],
    perBar: 1,
    motif: null,
    chords: [],
  };
  /** ジャンルが変わったら、次の小節で進行と旋律を作り直す */
  private rebuild = false;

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
      this.synthFailed = true;
      this.groove.useBuiltinChordSample();
    }
    this.chordEvents = [];
    this.voicing = null;
    this.motifs.clear();
    this.section = { kind: "intro", bars: this.g.family === "dance" ? 8 : 4, startBar: 0 };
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

  /** 音律を変える。次の小節で旋律を作り直す */
  setTemperament(id: string | null) {
    this.temperament = id ? (TEMPERAMENTS.find((t) => t.id === id) ?? null) : null;
    if (this.temperament?.id === "12tet") this.temperament = null;
    this.rebuild = true;
  }

  /** 12 音以外の音律（和音の代わりにドローン） */
  get droneMode(): boolean {
    return !!this.temperament && this.temperament.cents.length !== 12;
  }

  /** MIDI（整数）→ 周波数。12 音の音律なら主音から測ったセントに付け替える */
  freq(m: number): number {
    const t = this.temperament;
    if (!t || t.cents.length !== 12 || !Number.isInteger(m)) return midiToFreq(m);
    const rel = mod12(m - this.key);
    return midiToFreq(m - rel) * 2 ** (t.cents[rel]! / 1200);
  }

  /** ドローン：主音と、その音律で 3:2 に最も近い音（無ければオクターブ） */
  private droneMidis(base: number): number[] {
    const t = this.temperament!;
    const fifth = t.cents.reduce((b, c) => (Math.abs(c - 702) < Math.abs(b - 702) ? c : b), 0);
    const tonic = base + mod12(this.key - base);
    return [tonic, Math.abs(fifth - 702) < 60 ? tonic + fifth / 100 : tonic + 12, tonic + 12];
  }

  /** 旋律の音階を変える。次の小節で旋律を作り直す */
  setScale(id: ScaleId | null) {
    this.scaleOverride = id;
    this.rebuild = true;
  }

  setGenre(id: string, rampBars = 4) {
    const prevFamily = this.g?.family;
    this.g = genre(id);
    this.tracks = { ...this.g.drums, bass: this.g.bass, chords: this.g.chords, ...(this.g.arp ? { arp: this.g.arp } : {}) } as Record<string, TrackSpec>;
    if (prevFamily && prevFamily !== this.g.family) this.motifs.clear();
    if (prevFamily) this.rebuild = true;
    this.transport.swing = this.g.swing;
    this.transport.stepsPerBar = this.g.stepsPerBar;
    if (rampBars > 0 && this.transport.running) this.transport.rampBpm(this.g.bpm, rampBars);
    else this.transport.bpm = this.g.bpm;
    this.groove.setBassCutoff(this.g.bass.cutoff);
    if (this.g.harmony.minor && this.current.quality.id === "maj" && !this.transport.running) this.current = makeChord(this.key + 9, "min");
    this.updateWeights();
    this.onGenreChange?.(this.g);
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
      family: this.g.family,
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
    } else if (this.rebuild || (bar - this.phraseStartBar) % 8 === 0) {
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
      const a = this.g.arp;
      if (a) {
        this.arpNotes = arpeggio(this.voicing.map((m) => m + a.shift), a.pattern, 64, a.octaves, this.rng);
        this.arpIdx = 0;
      }
    }
  }

  /** セクション開始時の演出（ビルドのフィルター・ライザー、ドロップで開く） */
  private sectionStart(time: number) {
    const s = this.section;
    const barDur = this.transport.stepDur() * this.transport.stepsPerBar;
    const e = this.macro.energy;
    if (this.g.family !== "dance") {
      this.groove.openFilter(time);
      return;
    }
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
    this.rebuild = false;
    const t = this.macro.tension;
    const chords = Math.max(1, Math.ceil(8 / this.g.harmony.barsPerChord));
    const progs = this.g.harmony.progressions;
    // 定番の進行：複雑さが低く、周期モード・重みの直接指定が無いとき
    if (progs?.length && !this.cycle && !this.weightsOverride && this.rng() > this.macro.complexity * 1.2) {
      const tokens = progs[Math.floor(this.rng() * progs.length)]!;
      const steps = romanProgression(tokens, this.key);
      this.phrase = Array.from({ length: chords }, (_, i) => {
        const c = steps[i % steps.length]!.chord;
        return { chord: c, triad: toTriad(c), gen: null };
      });
      this.phraseInfo = `進行：${tokens}`;
    } else {
      this.phrase = this.groupPhrase(chords, t);
      this.phraseInfo = `進行：群の語 ${this.phrase.map((p) => p.gen ?? "·").join(" ")}`;
    }
    this.buildMelody();
  }

  /** モチーフを（セクションの種類ごとに 1 つ）作り、変形を並べてメロディにする */
  private buildMelody() {
    this.melody.clear();
    const bpcAll = this.g.harmony.barsPerChord;
    const barChords = Array.from({ length: 8 }, (_, b) => this.phrase[Math.floor(b / bpcAll) % this.phrase.length]!.chord);
    this.view = { startBar: this.phraseStartBar, notes: [], plan: [], perBar: 1, motif: null, chords: barChords };
    const m = this.g.melody;
    if (!m) return;
    const kind = this.section.kind;
    let motif = this.motifs.get(kind);
    if (!motif) {
      motif = randomMotif(this.rng, m.notes, this.g.stepsPerBar / m.perBar, 0.15 + 0.3 * this.macro.tension);
      this.motifs.set(kind, motif);
    }
    const bpc = this.g.harmony.barsPerChord;
    const chords = Array.from({ length: 8 }, (_, b) => this.phrase[Math.floor(b / bpc) % this.phrase.length]!.triad);
    const scaleId = this.scaleOverride ?? m.scale;
    const drone = this.droneMode;
    // 12 音以外の音律では、音階 = その音律の音（半音単位の実数）、主音 = 調の主音、和音への吸着なし
    const scale = drone ? this.temperament!.cents.map((c) => c / 100) : SCALES[scaleId];
    const plan = MOTIF_PLANS[kind];
    const notes = buildPhrase(motif, {
      keyPc: drone ? this.key : this.key + SCALE_TONIC_OFFSET[scaleId],
      scale,
      center: m.center,
      bars: 8,
      stepsPerBar: this.g.stepsPerBar,
      chords: drone ? [] : chords,
      motifsPerBar: m.perBar,
      plan,
    });
    this.view = { startBar: this.phraseStartBar, notes, plan, perBar: m.perBar, motif, chords: barChords };
    for (const n of notes) {
      const list = this.melody.get(n.step) ?? [];
      list.push(n);
      this.melody.set(n.step, list);
    }
    this.phraseInfo += `　旋律：${PLAN_LABEL(plan)}（m = [${motif.degrees.join(", ")}]）`;
    if (this.temperament) this.phraseInfo += `　音律：${this.temperament.name}${drone ? "（和音の代わりにドローン）" : ""}`;
  }

  private groupPhrase(chords: number, t: number) {
    return generatePhrase(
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
      if (kind === "kick" && this.g.family === "dance") {
        this.groove.duck(time, 0.35 + 0.3 * (1 - e));
        this.synth.duck(time, 0.45);
      }
    }
    // メロディ
    if (active.has("lead") && this.groove.has("lead")) {
      const idx = (bar - this.phraseStartBar) * this.transport.stepsPerBar + step;
      for (const n of this.melody.get(idx) ?? []) this.groove.note("lead", time, this.freq(n.midi), n.dur * dur * 0.92, (this.g.melody?.vel ?? 0.8) * (0.7 + 0.3 * e));
    }
    // アルペジオ
    if (active.has("arp") && this.g.arp && this.arpNotes.length && this.groove.has("arp")) {
      const v = this.hitAt(this.tracks.arp, bar, step);
      if (v) {
        let f: number;
        if (this.droneMode) {
          // 音律の音を 2 オクターブ上下する
          const cs = this.temperament!.cents;
          const n = cs.length;
          const i = this.arpIdx++ % (4 * n);
          const k = i < 2 * n ? i : 4 * n - i;
          f = midiToFreq(60 + this.key + 12 * Math.floor(k / n) + cs[k % n]! / 100);
        } else f = this.freq(this.arpNotes[this.arpIdx++ % this.arpNotes.length]!);
        this.groove.note("arp", time, f, this.g.arp.len * dur * 0.9, v * (0.6 + 0.4 * e));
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
        const baseMidi = 12 * (b.octave + 1) + mod12(this.droneMode ? this.key : root);
        let midi = baseMidi;
        if (b.style === "octave" && step % 8 >= 4) midi += 12;
        if (b.style === "arp" && !this.droneMode) {
          const tones = toTriad(this.current).pcs.map((pc) => 12 * (b.octave + 1) + mod12(pc));
          midi = tones[(bar * this.transport.stepsPerBar + step) % tones.length]!;
          if (midi < baseMidi) midi += 12;
        }
        const len = b.style === "long" ? dur * 6 : dur * 1.6;
        this.groove.note("bass", time, this.freq(midi), len, v * (0.7 + 0.3 * e));
      }
    }
    // 和音
    if (active.has("chords") && this.voicing) {
      const v = this.hitAt(this.tracks.chords, bar, step);
      const breakPad = s.kind === "break" && step === 0;
      if (v || breakPad) {
        const freqs = this.droneMode ? this.droneMidis(48).map((m) => midiToFreq(m)) : this.voicing.map((m) => this.freq(m));
        if (this.groove.hasChordSample()) {
          const len = breakPad ? dur * this.transport.stepsPerBar : dur * this.g.chords.durSteps;
          for (const f of freqs) this.groove.note("chord", time, f, len, 0.35 + 0.25 * e);
        } else {
          this.synth.play(freqs, { at: time, strike: true, decay: true, attack: 0.01 });
        }
      }
    }
  }
}
