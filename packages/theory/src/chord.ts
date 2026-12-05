/**
 * 和音 = Z12 の部分集合（ピッチクラス集合）＋ボイシング（実際の MIDI 番号列）。
 */
import { mod12, pcName } from "./pitch.ts";

export type PcSet = readonly number[];

export interface ChordQuality {
  id: string;
  /** 表記サフィックス（C + suffix） */
  suffix: string;
  /** 根音からの半音 */
  intervals: readonly number[];
  /** 純正律での整数比（根音位置・密集配置） */
  justRatio: readonly number[];
  label: string;
}

export const QUALITIES: readonly ChordQuality[] = [
  { id: "maj", suffix: "", intervals: [0, 4, 7], justRatio: [4, 5, 6], label: "長三和音" },
  { id: "min", suffix: "m", intervals: [0, 3, 7], justRatio: [10, 12, 15], label: "短三和音" },
  { id: "dim", suffix: "dim", intervals: [0, 3, 6], justRatio: [25, 30, 36], label: "減三和音" },
  { id: "aug", suffix: "aug", intervals: [0, 4, 8], justRatio: [16, 20, 25], label: "増三和音" },
  { id: "sus4", suffix: "sus4", intervals: [0, 5, 7], justRatio: [6, 8, 9], label: "sus4" },
  { id: "7", suffix: "7", intervals: [0, 4, 7, 10], justRatio: [4, 5, 6, 7], label: "属七" },
  { id: "maj7", suffix: "M7", intervals: [0, 4, 7, 11], justRatio: [8, 10, 12, 15], label: "長七" },
  { id: "m7", suffix: "m7", intervals: [0, 3, 7, 10], justRatio: [10, 12, 15, 18], label: "短七" },
  { id: "m7b5", suffix: "m7♭5", intervals: [0, 3, 6, 10], justRatio: [5, 6, 7, 9], label: "半減七" },
  { id: "dim7", suffix: "dim7", intervals: [0, 3, 6, 9], justRatio: [10, 12, 14, 17], label: "減七" },
];

export function quality(id: string): ChordQuality {
  const q = QUALITIES.find((x) => x.id === id);
  if (!q) throw new Error(`unknown chord quality: ${id}`);
  return q;
}

export interface Chord {
  root: number;
  quality: ChordQuality;
  pcs: PcSet;
  name: string;
}

export function makeChord(root: number, qualityId: string): Chord {
  const q = quality(qualityId);
  const r = mod12(root);
  return {
    root: r,
    quality: q,
    pcs: q.intervals.map((i) => mod12(r + i)),
    name: `${pcName(r, [1, 3, 5, 8, 10].includes(r))}${q.suffix}`,
  };
}

/** 正規化した pc 集合（昇順・重複なし） */
export function normalizePcs(pcs: PcSet): number[] {
  return [...new Set(pcs.map(mod12))].sort((a, b) => a - b);
}

/** pc 集合から和音名を推定（根音と質）。見つからなければ null */
export function identifyChord(pcs: PcSet): Chord | null {
  const set = normalizePcs(pcs);
  for (const q of QUALITIES) {
    if (q.intervals.length !== set.length) continue;
    for (const root of set) {
      const cand = normalizePcs(q.intervals.map((i) => root + i));
      if (cand.every((v, i) => v === set[i])) return makeChord(root, q.id);
    }
  }
  return null;
}

/**
 * 密集配置のボイシング：根音を baseMidi 以上で最も近い位置に置き、上へ積む。
 */
export function closeVoicing(chord: Chord, baseMidi = 60): number[] {
  const rootMidi = baseMidi + mod12(chord.root - baseMidi);
  return chord.quality.intervals.map((i) => rootMidi + i);
}

// ---- 調と度数（ローマ数字） ----

const MAJOR_SCALE = [0, 2, 4, 5, 7, 9, 11];
const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII"];

export type HarmonicFunction = "T" | "S" | "D";

/** 長調の機能（T: トニック, S: サブドミナント, D: ドミナント） */
export const DEGREE_FUNCTION: readonly HarmonicFunction[] = ["T", "S", "T", "S", "D", "T", "D"];

/** 長調の各度数で、音階の音だけで作れる和音の種類 */
const DIATONIC_QUALITIES: readonly (readonly string[])[] = [
  ["maj", "maj7"],
  ["min", "m7"],
  ["min", "m7"],
  ["maj", "maj7"],
  ["maj", "7"],
  ["min", "m7"],
  ["dim", "m7b5"],
];

/**
 * ローマ数字（例 "I", "vi", "V7", "ii7", "bVII", "iii"）を長調 keyPc で和音にする。
 * 大文字 = 長、小文字 = 短、"°" または "dim" = 減、"+" = 増、末尾 "7" / "M7" で七の和音。
 */
export function parseRoman(token: string, keyPc: number): Chord & { degree: number; func: HarmonicFunction | null } {
  const m = /^([b#♭♯]?)(VII|VI|V|IV|III|II|I|vii|vi|v|iv|iii|ii|i)(°|dim|\+|ø)?(M7|7)?$/.exec(token.trim());
  if (!m) throw new Error(`cannot parse roman numeral: ${token}`);
  const [, acc, numeral, mod, seventh] = m as unknown as [string, string, string, string | undefined, string | undefined];
  const degree = ROMAN.indexOf(numeral.toUpperCase());
  const shift = acc === "b" || acc === "♭" ? -1 : acc === "#" || acc === "♯" ? 1 : 0;
  const root = mod12(keyPc + MAJOR_SCALE[degree]! + shift);
  const upper = numeral === numeral.toUpperCase();
  let q: string;
  if (mod === "ø") q = "m7b5";
  else if (mod === "°" || mod === "dim") q = seventh ? "dim7" : "dim";
  else if (mod === "+") q = "aug";
  else if (seventh === "M7") q = "maj7";
  else if (seventh === "7") q = upper ? "7" : "m7";
  else q = upper ? "maj" : "min";
  const c = makeChord(root, q);
  // 機能（T/S/D）は長調のダイアトニック和音のときだけ付ける（III7 や v7 のような借用・二次的な和音には付けない）
  const diatonic = shift === 0 && DIATONIC_QUALITIES[degree]!.includes(q);
  return { ...c, degree, func: diatonic ? DEGREE_FUNCTION[degree]! : null };
}
