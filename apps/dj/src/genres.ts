/**
 * ジャンル＝パラメータの組。系統（family）ごとに曲の構成が違う：
 *   dance（イントロ→ビルド→ドロップ→ブレイク）／song（A メロ→B メロ→サビ→間奏）／ambient（漂う）／chip（ファミコン風）。
 * リズムはユークリッド・リズム E(k, n, 回転) か、打点の明示（hits）で書く。
 * n が 1 小節のステップ数と違えば、小節をまたいで周期 n で回る（ポリメーター）。
 * すべて JSON にできる形（AI DJ がそのまま読み書きする）。
 */
import type { DrumKind, Slot } from "@harmonia/audio";
import type { ArpPattern, GeneratorId, ScaleId } from "@harmonia/theory";

export type Family = "dance" | "song" | "ambient" | "chip";
export const FAMILY_LABELS: Record<Family, string> = { dance: "ダンス", song: "歌もの", ambient: "ヒーリング・オルゴール", chip: "ファミコン" };

export interface TrackSpec {
  k?: number;
  n: number;
  rot?: number;
  /** 明示の打点（指定すると k・rot より優先） */
  hits?: number[];
  vel?: number;
}

export type BassStyle = "root" | "octave" | "arp" | "long";

export interface HarmonySpec {
  weights: Partial<Record<GeneratorId, number>>;
  gravity: number;
  vlBudget: number;
  cycle?: GeneratorId[] | null;
  sevenths: boolean;
  barsPerChord: number;
  /** 短調から始めるか */
  minor: boolean;
  /** 定番の進行（ローマ数字）。複雑さが低いほど、群で生成する代わりにこれを使う */
  progressions?: string[];
}

/** メロディ：モチーフをクラインの四元群で変形して並べる */
export interface MelodySpec {
  scale: ScaleId;
  /** 中心の MIDI */
  center: number;
  /** モチーフの音数 */
  notes: number;
  /** 1 小節あたりのモチーフ数 */
  perBar: number;
  vel?: number;
}

export interface ArpSpec extends TrackSpec {
  pattern: ArpPattern;
  octaves: number;
  /** 和音のボイシングからずらす半音 */
  shift: number;
  /** 1 音の長さ（ステップ） */
  len: number;
}

export interface GenreSpec {
  id: string;
  name: string;
  bpm: number;
  swing: number;
  stepsPerBar: number;
  drums: Partial<Record<Exclude<DrumKind, "bass">, TrackSpec>>;
  bass: TrackSpec & { style: BassStyle; octave: number; cutoff: number };
  chords: TrackSpec & { durSteps: number };
  harmony: HarmonySpec;
  family: Family;
  melody?: MelodySpec;
  arp?: ArpSpec;
  /** 内蔵楽器（@harmonia/audio の INSTRUMENTS の id）。指定の無いスロットは内蔵の合成音 */
  sounds?: Partial<Record<Slot, string>>;
  description: string;
}

const E = (k: number, n: number, rot = 0, vel?: number): TrackSpec => ({ k, n, rot, vel });
const H = (hits: number[], n: number, vel?: number): TrackSpec => ({ hits, n, vel });
const NONE = { k: 0, n: 16, durSteps: 1 };

export const GENRES: GenreSpec[] = [
  {
    id: "house",
    name: "ハウス",
    bpm: 124,
    swing: 0.08,
    stepsPerBar: 16,
    drums: { kick: E(4, 16), clap: E(2, 16, 4), hatC: E(8, 16, 1, 0.6), hatO: E(4, 16, 2), perc: E(3, 8, 1) },
    bass: { ...E(4, 16, 2), style: "octave", octave: 2, cutoff: 900 },
    chords: { ...E(3, 16, 3), durSteps: 2 },
    harmony: { weights: { F: 3, T5: 2, R: 1 }, gravity: 0.6, vlBudget: 4, sevenths: true, barsPerChord: 2, minor: false },
    family: "dance",
    description: "四つ打ちのキック E(4,16) と、裏拍のハイハット E(4,16) を 2 だけ回転したもの。和音は七の和音のスタブ。",
  },
  {
    id: "techno",
    name: "テクノ",
    bpm: 130,
    swing: 0,
    stepsPerBar: 16,
    drums: { kick: E(4, 16), clap: E(2, 16, 4, 0.5), hatC: E(4, 16, 2), perc: E(5, 16, 3) },
    bass: { ...E(12, 16, 1), style: "root", octave: 1, cutoff: 600 },
    chords: { ...E(1, 16, 6), durSteps: 6 },
    harmony: { weights: { P: 2, L: 2, T5: 1 }, gravity: 0.2, vlBudget: 2, sevenths: false, barsPerChord: 4, minor: true },
    family: "dance",
    description: "転がる 16 分のベース E(12,16) と、P・L（半音 1 つだけ動く変換）でゆっくり色が変わる短調の和音。",
  },
  {
    id: "ukg",
    name: "UK ガラージ",
    bpm: 132,
    swing: 0.32,
    stepsPerBar: 16,
    drums: { kick: H([0, 10], 16), snare: E(2, 16, 4), hatC: E(8, 16, 1, 0.6), perc: E(3, 8, 2) },
    bass: { ...E(5, 16, 2), style: "octave", octave: 2, cutoff: 1100 },
    chords: { ...E(3, 16, 3), durSteps: 2 },
    harmony: { weights: { F: 2, T5: 2, L: 1 }, gravity: 0.5, vlBudget: 4, sevenths: true, barsPerChord: 2, minor: true },
    family: "dance",
    description: "2 ステップのキックと強いスウィング（裏の 16 分を 32% 遅らせる）。",
  },
  {
    id: "dnb",
    name: "ドラムンベース",
    bpm: 172,
    swing: 0,
    stepsPerBar: 16,
    drums: { kick: H([0, 10], 16), snare: H([4, 12], 16), hatC: E(8, 16), perc: E(3, 8, 1, 0.5) },
    bass: { ...H([0, 6, 10], 16), style: "long", octave: 1, cutoff: 500 },
    chords: { ...E(1, 16), durSteps: 16 },
    harmony: { weights: { L: 2, R: 1, T5: 1 }, gravity: 0.3, vlBudget: 3, sevenths: false, barsPerChord: 2, minor: true },
    family: "dance",
    description: "速いブレイクビーツと長いベース。和音は L と R（トネッツで隣の三角形）を渡るパッド。",
  },
  {
    id: "trap",
    name: "トラップ",
    bpm: 140,
    swing: 0,
    stepsPerBar: 16,
    drums: { kick: H([0, 7, 10], 16), clap: H([8], 16), hatC: E(16, 16, 0, 0.45), perc: E(3, 16, 5, 0.5) },
    bass: { ...H([0, 7, 10], 16), style: "long", octave: 1, cutoff: 400 },
    chords: { ...E(1, 16), durSteps: 16 },
    harmony: { weights: { L: 2, P: 1, F: 1 }, gravity: 0.4, vlBudget: 2, sevenths: false, barsPerChord: 2, minor: true },
    family: "dance",
    description: "ハーフタイム（3 拍目のクラップ）とキックに重なる長い 808 ベース。",
  },
  {
    id: "dembow",
    name: "レゲトン（デンボウ）",
    bpm: 96,
    swing: 0,
    stepsPerBar: 16,
    drums: { kick: E(4, 16), snare: H([3, 6, 11, 14], 16), hatC: E(8, 16), perc: E(3, 8) },
    bass: { ...E(3, 8), style: "root", octave: 2, cutoff: 800 },
    chords: { ...E(3, 8, 1), durSteps: 2 },
    harmony: { weights: { F: 2, T5: 1, R: 1 }, gravity: 0.6, vlBudget: 4, sevenths: false, barsPerChord: 1, minor: true },
    family: "dance",
    description: "トレシーロ E(3,8) を 2 回並べたデンボウのスネア。",
  },
  {
    id: "afro",
    name: "アフロ（12/8）",
    bpm: 112,
    swing: 0,
    stepsPerBar: 12,
    drums: { kick: E(4, 12), snare: E(2, 12, 3, 0.6), hatC: E(12, 12, 0, 0.35), perc: E(7, 12) },
    bass: { ...E(3, 12, 1), style: "arp", octave: 2, cutoff: 900 },
    chords: { ...E(5, 12, 2), durSteps: 2 },
    harmony: { weights: { T10: 2, T2: 1, F: 1 }, gravity: 0.5, vlBudget: 4, sevenths: false, barsPerChord: 2, minor: false },
    family: "dance",
    description: "1 小節 12 ステップ。ベル（パーカッション）は E(7,12)＝アフリカのベル・パターン（全音階と同じ形）。和音は ♭VII ↔ I の往復。",
  },
  {
    id: "citypop",
    name: "シティポップ",
    bpm: 108,
    swing: 0.15,
    stepsPerBar: 16,
    drums: { kick: H([0, 7, 8], 16), snare: E(2, 16, 4), hatC: E(8, 16, 0, 0.5), hatO: H([14], 16, 0.5) },
    bass: { ...E(6, 16, 2), style: "arp", octave: 2, cutoff: 1500 },
    chords: { ...E(4, 16, 3), durSteps: 2 },
    harmony: { weights: { T5: 3, F: 2, T2: 1 }, gravity: 0.5, vlBudget: 5, sevenths: true, barsPerChord: 1, minor: false, progressions: ["IVM7 III7 vi7 v7 I7", "ii7 V7 IM7 vi7", "IVM7 V7 iii7 vi7"] },
    family: "song",
    melody: { scale: "major", center: 74, notes: 5, perBar: 2 },
    sounds: { chord: "epiano", lead: "flute" },
    description: "丸サ進行 IVM7–III7–vi7–v7–I7 と強進行 T₅（ii–V–I の連鎖）。七の和音のエレピ。",
  },
  // ---------------------------------------------------------------- 歌もの
  {
    id: "jpop",
    name: "J-POP",
    bpm: 132,
    swing: 0,
    stepsPerBar: 16,
    drums: { kick: H([0, 7, 8], 16), snare: H([4, 12], 16), hatC: E(8, 16, 0, 0.5), hatO: H([14], 16, 0.4) },
    bass: { ...E(8, 16), style: "octave", octave: 2, cutoff: 1400 },
    chords: { ...E(4, 16), durSteps: 3 },
    harmony: { weights: { F: 3, T5: 2, R: 1 }, gravity: 0.7, vlBudget: 4, sevenths: false, barsPerChord: 1, minor: false, progressions: ["IVM7 V7 iii7 vi", "I V vi iii IV I IV V", "vi IV V I", "I V vi IV"] },
    family: "song",
    melody: { scale: "major", center: 74, notes: 4, perBar: 2 },
    arp: { ...E(4, 16, 2, 0.6), pattern: "up", octaves: 1, shift: 12, len: 2 },
    sounds: { chord: "piano", lead: "flute", arp: "bell" },
    description: "王道進行 IVM7–V7–iii7–vi・カノン進行・小室進行 vi–IV–V–I。8 ビートとピアノ。最後のサビは T₂ で全音上へ転調する。",
  },
  {
    id: "lofi",
    name: "ローファイ",
    bpm: 80,
    swing: 0.3,
    stepsPerBar: 16,
    drums: { kick: H([0, 7, 10], 16, 0.8), snare: H([4, 12], 16, 0.6), hatC: E(8, 16, 0, 0.35) },
    bass: { ...H([0, 10], 16), style: "long", octave: 2, cutoff: 700 },
    chords: { ...E(1, 16), durSteps: 14 },
    harmony: { weights: { T5: 3, L: 1, R: 1 }, gravity: 0.5, vlBudget: 4, sevenths: true, barsPerChord: 1, minor: false, progressions: ["ii7 V7 IM7 vi7", "IVM7 iii7 vi7 ii7", "IM7 vi7 ii7 V7"] },
    family: "song",
    melody: { scale: "pentatonic", center: 76, notes: 3, perBar: 1, vel: 0.6 },
    sounds: { chord: "epiano", lead: "pluck" },
    description: "強いスウィング（30%）と七の和音のエレピ。メロディはヨナ抜き音階（5 音）で 1 小節に 1 モチーフだけ。",
  },
  // ---------------------------------------------------------------- ヒーリング・オルゴール
  {
    id: "healing",
    name: "ヒーリング",
    bpm: 66,
    swing: 0,
    stepsPerBar: 16,
    drums: {},
    bass: { ...E(1, 16), style: "long", octave: 2, cutoff: 600 },
    chords: { ...E(1, 32), durSteps: 32 },
    harmony: { weights: { R: 2, L: 2, T7: 1, T5: 1 }, gravity: 0.8, vlBudget: 3, sevenths: false, barsPerChord: 2, minor: false, progressions: ["IVM7 IM7", "I iii IV I", "vi IV I V"] },
    family: "ambient",
    melody: { scale: "pentatonic", center: 76, notes: 3, perBar: 1, vel: 0.5 },
    arp: { ...E(5, 16, 1, 0.45), pattern: "random", octaves: 2, shift: 12, len: 8 },
    sounds: { chord: "pad", lead: "flute", arp: "bell", bass: "roundBass" },
    description: "ドラムなし。和音は R・L（声部が 1 音だけ動く変換）でゆっくり移ろうパッド。ベルの音は E(5,16) の位置に、和音の構成音から無作為に。",
  },
  {
    id: "musicbox",
    name: "オルゴール",
    bpm: 88,
    swing: 0,
    stepsPerBar: 12,
    drums: {},
    bass: { ...H([0], 12), style: "root", octave: 3, cutoff: 3000 },
    chords: NONE,
    harmony: { weights: { F: 3, T5: 2 }, gravity: 0.9, vlBudget: 4, sevenths: false, barsPerChord: 1, minor: false, progressions: ["I IV V7 I", "I vi IV V7", "I V vi iii IV I IV V"] },
    family: "ambient",
    melody: { scale: "major", center: 79, notes: 3, perBar: 1, vel: 0.8 },
    arp: { ...H([4, 8], 12, 0.5), pattern: "up", octaves: 1, shift: 12, len: 4 },
    sounds: { lead: "musicbox", arp: "musicbox", bass: "musicbox" },
    description: "3 拍子（1 小節 12 ステップ）。櫛歯の部分音 1 : 6.27 : 17.55（片持ち梁）。伴奏は 2・3 拍目の和音の分散。",
  },
  // ---------------------------------------------------------------- ファミコン
  {
    id: "chip",
    name: "ファミコン",
    bpm: 150,
    swing: 0,
    stepsPerBar: 16,
    drums: { kick: H([0, 8], 16), snare: H([4, 12], 16), hatC: E(8, 16, 0, 0.5) },
    bass: { ...E(8, 16), style: "octave", octave: 2, cutoff: 8000 },
    chords: NONE,
    harmony: { weights: { F: 2, T5: 2, R: 1 }, gravity: 0.7, vlBudget: 4, sevenths: false, barsPerChord: 1, minor: false, progressions: ["vi IV V I", "I V vi iii IV I IV V", "I bVII IV I"] },
    family: "chip",
    melody: { scale: "major", center: 76, notes: 4, perBar: 2 },
    arp: { ...E(16, 16, 0, 0.5), pattern: "up", octaves: 1, shift: 0, len: 1 },
    sounds: { lead: "chipPulse12", arp: "chipPulse25", bass: "chipTriangle", kick: "chipKick", snare: "chipSnare", hatC: "chipHat" },
    description: "音源チップ 2A03 の構成：矩形波 2（デューティ 12.5% と 25%）・三角波 1（16 段）・ノイズ 1。和音は 16 分の高速アルペジオで表す（同時に 3 音出せないため）。",
  },
  {
    id: "chipBattle",
    name: "ファミコン（戦闘）",
    bpm: 168,
    swing: 0,
    stepsPerBar: 16,
    drums: { kick: H([0, 6, 8, 14], 16), snare: H([4, 12], 16), hatC: E(16, 16, 0, 0.4) },
    bass: { ...E(16, 16), style: "octave", octave: 2, cutoff: 8000 },
    chords: NONE,
    harmony: { weights: { P: 2, L: 1, T8: 1, F: 1 }, gravity: 0.5, vlBudget: 3, sevenths: false, barsPerChord: 1, minor: true, progressions: ["vi V IV V", "vi IV V III", "vi ii III vi"] },
    family: "chip",
    melody: { scale: "harmonicMinor", center: 76, notes: 4, perBar: 2 },
    arp: { ...E(16, 16, 0, 0.5), pattern: "updown", octaves: 1, shift: 0, len: 1 },
    sounds: { lead: "chipPulse50", arp: "chipPulse25", bass: "chipTriangle", kick: "chipKick", snare: "chipSnare", hatC: "chipHat" },
    description: "和声的短音階（短音階の第 7 音を半音上げ、III を長三和音にして vi へ強く戻る）。16 分のベースと高速アルペジオ。",
  },
];

export function genre(id: string): GenreSpec {
  return GENRES.find((g) => g.id === id) ?? GENRES[0]!;
}
