/**
 * 音高・ピッチクラス・調律。
 *
 * 数学的には：音高 = log2(f)、ピッチクラス = 12·frac(log2(f / f_C))。
 * 12 平均律は円周 R/Z を 12 等分した近似。
 */

export const A4 = 440;
export const A4_MIDI = 69;

/** 0..11 の剰余（負数も正しく扱う） */
export function mod12(n: number): number {
  return ((n % 12) + 12) % 12;
}

/** 一般の正の剰余 */
export function mod(n: number, m: number): number {
  return ((n % m) + m) % m;
}

export type Tuning = "12-TET" | "just" | "pythagorean";

export const TUNINGS: readonly Tuning[] = ["12-TET", "just", "pythagorean"];

/** 5-limit 純正律（主音からの比）。index = 半音数 */
export const JUST_RATIOS: readonly (readonly [number, number])[] = [
  [1, 1], [16, 15], [9, 8], [6, 5], [5, 4], [4, 3],
  [45, 32], [3, 2], [8, 5], [5, 3], [9, 5], [15, 8],
];

/** ピタゴラス音律（完全五度 3:2 の積み重ね）。index = 半音数 */
export const PYTHAGOREAN_RATIOS: readonly (readonly [number, number])[] = [
  [1, 1], [256, 243], [9, 8], [32, 27], [81, 64], [4, 3],
  [729, 512], [3, 2], [128, 81], [27, 16], [16, 9], [243, 128],
];

/** 12 平均律での MIDI ノート番号 → 周波数 */
export function midiToFreqTET(midi: number): number {
  return A4 * 2 ** ((midi - A4_MIDI) / 12);
}

/** 周波数 → 実数 MIDI 番号（12 平均律基準） */
export function freqToMidi(f: number): number {
  return A4_MIDI + 12 * Math.log2(f / A4);
}

/** 周波数 → 連続ピッチクラス [0, 12) （C = 0） */
export function freqToPc(f: number): number {
  return mod(freqToMidi(f), 12);
}

/** 調律における半音 n の主音からの比（実数） */
export function intervalRatio(semitones: number, tuning: Tuning): number {
  const oct = Math.floor(semitones / 12);
  const k = mod12(semitones);
  if (tuning === "12-TET") return 2 ** (semitones / 12);
  const table = tuning === "just" ? JUST_RATIOS : PYTHAGOREAN_RATIOS;
  const [p, q] = table[k]!;
  return (p / q) * 2 ** oct;
}

/**
 * 調律を考慮した MIDI → 周波数。
 * 純正律・ピタゴラスは主音（tonicPc）を 12 平均律の位置に固定し、そこからの比で決める。
 */
export function midiToFreq(midi: number, tuning: Tuning = "12-TET", tonicPc = 0): number {
  if (tuning === "12-TET") return midiToFreqTET(midi);
  // midi 以下で最も近い主音
  const tonicMidi = midi - mod12(midi - tonicPc);
  return midiToFreqTET(tonicMidi) * intervalRatio(midi - tonicMidi, tuning);
}

/** セント差（1200·log2(f2/f1)） */
export function cents(f1: number, f2: number): number {
  return 1200 * Math.log2(f2 / f1);
}

export const PC_NAMES_SHARP = ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"] as const;
export const PC_NAMES_FLAT = ["C", "D♭", "D", "E♭", "E", "F", "G♭", "G", "A♭", "A", "B♭", "B"] as const;

export function pcName(pc: number, preferFlat = false): string {
  const t = preferFlat ? PC_NAMES_FLAT : PC_NAMES_SHARP;
  return t[mod12(Math.round(pc))]!;
}

export function midiName(midi: number): string {
  return `${pcName(midi)}${Math.floor(midi / 12) - 1}`;
}

/** ピタゴラス・コンマ (3/2)^12 / 2^7 */
export const PYTHAGOREAN_COMMA = 3 ** 12 / 2 ** 19;
/** シントニック・コンマ 81/80 */
export const SYNTONIC_COMMA = 81 / 80;
