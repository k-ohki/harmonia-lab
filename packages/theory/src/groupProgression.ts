/**
 * 群による進行の生成。
 *
 * 状態：24 個の長・短三和音。1 歩ごとに「生成元」を 1 つ選んで作用させる。
 *   T_n：根音を n 半音動かす（Z₁₂、質は保つ）。位数 12 / gcd(n, 12)。
 *   P, L, R：ネオ・リーマン変換（どれも位数 2 の反転）。⟨P, L, R⟩ は位数 24 の二面体群。
 *   F：調の中の機能遷移（T → S → D → T のマルコフ連鎖）。群ではないが「調の重力」を表す。
 * 進行 = 生成元の語 g₁g₂g₃…。周期を指定すると、語を繰り返した軌道になる（例 ⟨T₄⟩ は 3 和音で一巡）。
 */
import { type Chord, makeChord } from "./chord.ts";
import { mod12 } from "./pitch.ts";
import { gcd } from "./ratio.ts";
import { neoRiemann } from "./transform.ts";
import { voiceLeadingDistance } from "./voiceLeading.ts";

export type GeneratorId = "T5" | "T7" | "T2" | "T10" | "T3" | "T9" | "T4" | "T8" | "P" | "L" | "R" | "F";

export const GENERATOR_IDS: readonly GeneratorId[] = ["T5", "T7", "T2", "T10", "T3", "T9", "T4", "T8", "P", "L", "R", "F"];

export interface GeneratorInfo {
  id: GeneratorId;
  label: string;
  description: string;
  /** 群の元としての位数（F は群の元ではないので 0） */
  order: number;
}

function tInfo(n: number, desc: string): GeneratorInfo {
  return { id: `T${n}` as GeneratorId, label: `T${n}`, description: desc, order: 12 / gcd(n, 12) };
}

export const GENERATORS: Record<GeneratorId, GeneratorInfo> = {
  T5: tInfo(5, "4 度上（5 度下）へ。強進行（V→I、ii→V）"),
  T7: tInfo(7, "5 度上へ。I→V のような開く動き"),
  T2: tInfo(2, "全音上へ。IV→V のような押し上げ"),
  T10: tInfo(10, "全音下へ。I→♭VII（ミクソリディア）"),
  T3: tInfo(3, "短 3 度上へ。減七で 4 調を巡る"),
  T9: tInfo(9, "短 3 度下へ"),
  T4: tInfo(4, "長 3 度上へ。3 回で一巡（Giant Steps）"),
  T8: tInfo(8, "長 3 度下へ"),
  P: { id: "P", label: "P", description: "平行：長 ↔ 短（3 度が半音動く）", order: 2 },
  L: { id: "L", label: "L", description: "導音交換：C ↔ Em（1 音が半音動く）", order: 2 },
  R: { id: "R", label: "R", description: "相対：C ↔ Am（1 音が全音動く）", order: 2 },
  F: { id: "F", label: "F", description: "機能遷移：調の中で T → S → D → T", order: 0 },
};

// ------------------------------------------------------------------ RNG（再現可能）

export type Rng = () => number;

export function mulberry32(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ------------------------------------------------------------------ 調

const MAJOR_DEGREES = [0, 2, 4, 5, 7, 9, 11];
const DIATONIC_TRIAD: readonly ("maj" | "min" | "dim")[] = ["maj", "min", "min", "maj", "maj", "min", "dim"];

/** 三和音が調 keyPc の長調のダイアトニック和音なら度数（0..6）、そうでなければ -1 */
export function diatonicDegree(chord: Chord, keyPc: number): number {
  const d = MAJOR_DEGREES.indexOf(mod12(chord.root - keyPc));
  if (d < 0) return -1;
  return DIATONIC_TRIAD[d] === chord.quality.id ? d : -1;
}

/** 度数 0..5 のダイアトニック三和音（vii° は長・短三和音の世界の外なので使わない） */
function diatonicTriad(degree: number, keyPc: number): Chord {
  return makeChord(keyPc + MAJOR_DEGREES[degree]!, DIATONIC_TRIAD[degree] as "maj" | "min");
}

/** 機能遷移の行き先（度数）と重み */
const FUNCTIONAL_NEXT: Record<number, [number, number][]> = {
  0: [[3, 3], [4, 3], [5, 2], [1, 2]], // I → IV, V, vi, ii
  1: [[4, 5], [6, 0], [0, 1]], // ii → V
  2: [[5, 3], [3, 2]], // iii → vi, IV
  3: [[4, 4], [0, 2], [1, 2]], // IV → V, I, ii
  4: [[0, 6], [5, 2]], // V → I, vi（偽終止）
  5: [[3, 3], [1, 3], [4, 1]], // vi → IV, ii, V
  6: [[0, 1]],
};

// ------------------------------------------------------------------ 作用

/** 三和音（長・短）に生成元を作用させる */
export function applyGenerator(chord: Chord, g: GeneratorId, keyPc: number, rng: Rng = Math.random): Chord {
  const triad = toTriad(chord);
  if (g === "P" || g === "L" || g === "R") return neoRiemann(triad, g);
  if (g === "F") {
    let d = diatonicDegree(triad, keyPc);
    if (d < 0) {
      // 調の外にいるときは、声部移動が最小のダイアトニック和音へ
      let best = 0;
      let bestD = Infinity;
      for (const k of [0, 1, 2, 3, 4, 5]) {
        const dist = voiceLeadingDistance(triad.pcs, diatonicTriad(k, keyPc).pcs);
        if (dist < bestD) [best, bestD] = [k, dist];
      }
      return diatonicTriad(best, keyPc);
    }
    const choices = FUNCTIONAL_NEXT[d]!.filter(([deg, w]) => w > 0 && deg !== 6);
    const total = choices.reduce((s, [, w]) => s + w, 0);
    let r = rng() * total;
    for (const [deg, w] of choices) {
      r -= w;
      if (r <= 0) {
        d = deg;
        break;
      }
    }
    return diatonicTriad(d, keyPc);
  }
  const n = Number(g.slice(1));
  return makeChord(triad.root + n, triad.quality.id);
}

/** 七の和音などを土台の三和音に落とす */
export function toTriad(chord: Chord): Chord {
  const q = chord.quality.id;
  if (q === "maj" || q === "min") return chord;
  if (q === "7" || q === "maj7") return makeChord(chord.root, "maj");
  if (q === "m7" || q === "m7b5" || q === "dim" || q === "dim7") return makeChord(chord.root, "min");
  return makeChord(chord.root, "maj");
}

/** 三和音を調に合わせて七の和音にする（ジャズ・ハウスの質感用） */
export function addSeventh(triad: Chord, keyPc: number): Chord {
  const d = diatonicDegree(triad, keyPc);
  if (triad.quality.id === "min") return makeChord(triad.root, "m7");
  if (d === 4) return makeChord(triad.root, "7");
  if (d === 0 || d === 3) return makeChord(triad.root, "maj7");
  return makeChord(triad.root, "7"); // 調の外の長三和音は属七（二次ドミナント的）
}

/** g を繰り返して元に戻るまでの軌道 */
export function orbit(start: Chord, word: readonly GeneratorId[], keyPc = 0, maxLen = 48): Chord[] {
  const out = [toTriad(start)];
  let cur = out[0]!;
  for (let i = 0; i < maxLen; i++) {
    for (const g of word) cur = applyGenerator(cur, g, keyPc, () => 0.5);
    if (cur.name === out[0]!.name) return out;
    out.push(cur);
  }
  return out;
}

// ------------------------------------------------------------------ フレーズの生成

export interface GroupParams {
  /** 生成元の重み（0 は使わない） */
  weights: Partial<Record<GeneratorId, number>>;
  keyPc: number;
  /** 0..1：調の重力。高いほど調の外に出たとき戻りやすく、フレーズ末で I に解決する */
  gravity: number;
  /** 1 歩の声部移動 Σ|Δ| の上限（半音） */
  vlBudget: number;
  /** 指定すると、この語を繰り返す（確率は使わない） */
  cycle?: GeneratorId[] | null;
  /** 七の和音にする */
  sevenths: boolean;
}

export interface GroupStep {
  triad: Chord;
  chord: Chord;
  /** この和音に来るのに使った生成元（最初は null） */
  gen: GeneratorId | null;
}

function weightedPick(items: { g: GeneratorId; w: number }[], rng: Rng): GeneratorId | null {
  const total = items.reduce((s, x) => s + x.w, 0);
  if (total <= 0) return null;
  let r = rng() * total;
  for (const x of items) {
    r -= x.w;
    if (r <= 0) return x.g;
  }
  return items[items.length - 1]!.g;
}

/** 現在の和音から bars 個の和音を生成する（最初の和音は start の次から） */
export function generatePhrase(start: Chord, bars: number, p: GroupParams, rng: Rng): GroupStep[] {
  const out: GroupStep[] = [];
  let cur = toTriad(start);
  let cycleIdx = 0;
  for (let i = 0; i < bars; i++) {
    let g: GeneratorId | null;
    let next: Chord;
    const last = i === bars - 1;
    if (p.cycle && p.cycle.length) {
      g = p.cycle[cycleIdx % p.cycle.length]!;
      cycleIdx++;
      next = applyGenerator(cur, g, p.keyPc, rng);
    } else {
      const cands = GENERATOR_IDS.filter((id) => (p.weights[id] ?? 0) > 0).map((id) => {
        const res = applyGenerator(cur, id, p.keyPc, rng);
        return { g: id, w: p.weights[id]!, res, dist: voiceLeadingDistance(cur.pcs, res.pcs) };
      });
      let ok = cands.filter((c) => c.dist <= p.vlBudget && c.res.name !== cur.name);
      if (!ok.length) ok = cands.filter((c) => c.res.name !== cur.name).sort((a, b) => a.dist - b.dist).slice(0, 1);
      // 調の重力：調の外の結果を重力に応じて減らす
      const weighted = ok.map((c) => ({ ...c, w: c.w * (diatonicDegree(c.res, p.keyPc) >= 0 ? 1 : 1 - 0.85 * p.gravity) }));
      g = weightedPick(weighted, rng);
      next = weighted.find((c) => c.g === g)?.res ?? cur;
    }
    // フレーズ末の終止（重力が強いとき）：V → I
    if (!p.cycle && p.gravity >= 0.5) {
      if (last) {
        next = makeChord(p.keyPc, "maj");
        g = "F";
      } else if (i === bars - 2 && rng() < p.gravity) {
        next = makeChord(p.keyPc + 7, "maj");
        g = "F";
      }
    }
    out.push({ triad: next, chord: p.sevenths ? addSeventh(next, p.keyPc) : next, gen: g });
    cur = next;
  }
  return out;
}

/** 24 個の三和音（長 12 + 短 12） */
export function allTriads(): Chord[] {
  const out: Chord[] = [];
  for (let r = 0; r < 12; r++) out.push(makeChord(r, "maj"));
  for (let r = 0; r < 12; r++) out.push(makeChord(r, "min"));
  return out;
}

