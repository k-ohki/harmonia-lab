/**
 * Z12 上の変換：二面体群 D12（移調 T_n・反転 I_n）、乗法 M_k、ネオ・リーマン P/L/R。
 */
import { mod12 } from "./pitch.ts";
import { type Chord, identifyChord, type PcSet } from "./chord.ts";

/** 移調 T_n：x ↦ x + n（12 角形の回転） */
export function transpose(pcs: PcSet, n: number): number[] {
  return pcs.map((x) => mod12(x + n));
}

/** 反転 I_n：x ↦ n − x（12 角形の鏡映） */
export function invert(pcs: PcSet, n = 0): number[] {
  return pcs.map((x) => mod12(n - x));
}

/** 乗法 M_k：x ↦ k·x。k = 7 で半音階 ⇄ 五度圏 */
export function multiply(pcs: PcSet, k: number): number[] {
  return pcs.map((x) => mod12(k * x));
}

/** 半音階位置 → 五度圏上の位置（x ↦ 7x mod 12） */
export function chromaticToFifths(pc: number): number {
  return mod12(7 * pc);
}

export type NeoRiemann = "P" | "L" | "R";

/**
 * ネオ・リーマン変換。長・短三和音にのみ定義。いずれも反転（対合）で、2 音を共有する。
 *  P (Parallel):       C ↔ Cm   （3 度が半音動く）
 *  R (Relative):       C ↔ Am   （5 度が全音上 / 根音が全音下）
 *  L (Leading-tone):   C ↔ Em   （根音が半音下 / 5 度が半音上）
 * 反転として：P = I_{r+(r+7)}, R = I_{r+(r+4)}, L = I_{(r+4)+(r+7)}（長三和音の場合）
 */
export function neoRiemann(chord: Chord, op: NeoRiemann): Chord {
  const [a, b, c] = chord.pcs as [number, number, number];
  let axisSum: number;
  if (chord.quality.id === "maj") {
    // a=r, b=r+4, c=r+7
    axisSum = op === "P" ? a + c : op === "R" ? a + b : b + c;
  } else if (chord.quality.id === "min") {
    // a=r, b=r+3, c=r+7
    axisSum = op === "P" ? a + c : op === "R" ? b + c : a + b;
  } else {
    throw new Error(`neo-Riemannian ops are defined only for major/minor triads (got ${chord.name})`);
  }
  const result = identifyChord(invert(chord.pcs, axisSum));
  if (!result) throw new Error("unreachable");
  return result;
}

/** 文字列 "PLR..." を順に適用し、途中経過を返す */
export function applyNeoRiemannPath(start: Chord, path: string): Chord[] {
  const out = [start];
  let cur = start;
  for (const ch of path) {
    if (ch !== "P" && ch !== "L" && ch !== "R") continue;
    cur = neoRiemann(cur, ch);
    out.push(cur);
  }
  return out;
}
