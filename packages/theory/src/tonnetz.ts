/**
 * トネッツ（Tonnetz）座標。
 * 格子点 (x, y) ↦ pc = 7x + 4y (mod 12)。x 方向 = 完全五度、y 方向 = 長三度。
 * 短三度 (+3) は (x, y) → (x+1, y−1)。
 *
 * 核（7x + 4y ≡ 0）は (4, −1) と (0, 3) で生成される → 平面を割ってトーラスになる。
 * 基本領域 x ∈ {0..3}, y ∈ {0..2} に 12 個の pc がちょうど 1 回ずつ現れる。
 */
import { mod, mod12 } from "./pitch.ts";
import type { Chord } from "./chord.ts";

export function latticePc(x: number, y: number): number {
  return mod12(7 * x + 4 * y);
}

/** 基本領域内の座標 */
export function pcToLattice(pc: number): { x: number; y: number } {
  const p = mod12(pc);
  for (let x = 0; x < 4; x++) for (let y = 0; y < 3; y++) if (latticePc(x, y) === p) return { x, y };
  throw new Error("unreachable");
}

/**
 * 三和音の三角形（格子座標 3 点）。
 * 長三和音 r: (x,y), (x+1,y) [+7], (x,y+1) [+4]  ── 上向き
 * 短三和音 r: (x,y), (x+1,y) [+7], (x+1,y−1) [+3] ── 下向き
 * anchor を与えると、その近くのコピーを選ぶ（経路を平面上で連続に描くため）。
 */
export function triadTriangle(chord: Chord, anchor?: { x: number; y: number }): [number, number][] {
  const base = pcToLattice(chord.root);
  let { x, y } = base;
  if (anchor) {
    // 周期 (4,−1), (0,3) の格子平行移動で anchor に最も近い代表を選ぶ
    let best = { x, y, d: Infinity };
    for (let i = -3; i <= 3; i++) {
      for (let j = -3; j <= 3; j++) {
        const cx = base.x + 4 * i;
        const cy = base.y - i + 3 * j;
        const centerX = cx + 0.5;
        const centerY = cy + (chord.quality.id === "maj" ? 0.33 : -0.33);
        const [ax, ay] = toCartesian(anchor.x, anchor.y);
        const [bx, by] = toCartesian(centerX, centerY);
        const d = (ax - bx) ** 2 + (ay - by) ** 2;
        if (d < best.d) best = { x: cx, y: cy, d };
      }
    }
    x = best.x;
    y = best.y;
  }
  if (chord.quality.id === "maj") return [[x, y], [x + 1, y], [x, y + 1]];
  if (chord.quality.id === "min") return [[x, y], [x + 1, y], [x + 1, y - 1]];
  throw new Error("only major/minor triads");
}

export function triangleCentroid(tri: readonly [number, number][]): { x: number; y: number } {
  const x = tri.reduce((s, p) => s + p[0], 0) / tri.length;
  const y = tri.reduce((s, p) => s + p[1], 0) / tri.length;
  return { x, y };
}

/** 格子座標 → 平面（正三角形格子） */
export function toCartesian(x: number, y: number): [number, number] {
  return [x + 0.5 * y, (Math.sqrt(3) / 2) * y];
}

/**
 * 格子座標 → トーラスの角度 (u, v) ∈ [0, 2π)²。
 * (x, y) = a·(4, −1) + b·(0, 3) を解いて a = x/4, b = (y + x/4)/3。
 */
export function toTorusAngles(x: number, y: number): [number, number] {
  const a = x / 4;
  const b = (y + x / 4) / 3;
  return [2 * Math.PI * mod(a, 1), 2 * Math.PI * mod(b, 1)];
}

/** トーラス埋め込み（大半径 R、小半径 r） */
export function torusPoint(u: number, v: number, R = 1, r = 0.42): [number, number, number] {
  return [(R + r * Math.cos(v)) * Math.cos(u), (R + r * Math.cos(v)) * Math.sin(u), r * Math.sin(v)];
}

/** 格子上を連続に（mod を取らずに）トーラスへ写す。経路の補間に使う */
export function latticeToTorus(x: number, y: number, R = 1, r = 0.42): [number, number, number] {
  const a = x / 4;
  const b = (y + x / 4) / 3;
  return torusPoint(2 * Math.PI * a, 2 * Math.PI * b, R, r);
}
