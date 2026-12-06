/**
 * ジャンル＝パラメータの組。リズムはユークリッド・リズム E(k, n, 回転) か、打点の明示（hits）で書く。
 * n が 1 小節のステップ数と違えば、小節をまたいで周期 n で回る（ポリメーター）。
 * すべて JSON にできる形（AI DJ がそのまま読み書きする）。
 */
import type { DrumKind } from "@harmonia/audio";
import type { GeneratorId } from "@harmonia/theory";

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
  description: string;
}

const E = (k: number, n: number, rot = 0, vel?: number): TrackSpec => ({ k, n, rot, vel });
const H = (hits: number[], n: number, vel?: number): TrackSpec => ({ hits, n, vel });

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
    harmony: { weights: { T5: 3, F: 2, T2: 1 }, gravity: 0.5, vlBudget: 5, sevenths: true, barsPerChord: 1, minor: false },
    description: "強進行 T₅（ii–V–I の連鎖）と七の和音。",
  },
];

export function genre(id: string): GenreSpec {
  return GENRES.find((g) => g.id === id) ?? GENRES[0]!;
}
