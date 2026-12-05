/**
 * 有理数近似（連分数）。
 * 12 平均律の音程がどの単純な整数比に近いかを示すのに使う。
 */

export interface Ratio {
  p: number;
  q: number;
}

export function gcd(a: number, b: number): number {
  a = Math.abs(a);
  b = Math.abs(b);
  while (b) [a, b] = [b, a % b];
  return a;
}

export function lcm(a: number, b: number): number {
  return (a / gcd(a, b)) * b;
}

/** 複数の比 p_i/q_i をまとめて最小の整数列 a:b:c に直す（例 1, 5/4, 3/2 → 4:5:6） */
export function toIntegerRatios(ratios: readonly Ratio[]): number[] {
  const L = ratios.reduce((acc, r) => lcm(acc, r.q), 1);
  const ints = ratios.map((r) => (r.p * L) / r.q);
  const g = ints.reduce((acc, n) => gcd(acc, n), 0) || 1;
  return ints.map((n) => n / g);
}

/**
 * 連分数による最良近似。分母が maxDen 以下で x に最も近い p/q を返す。
 */
export function approximateRatio(x: number, maxDen = 32): Ratio {
  if (!(x > 0) || !Number.isFinite(x)) throw new RangeError(`invalid x: ${x}`);
  let [p0, q0, p1, q1] = [0, 1, 1, 0];
  let v = x;
  let best: Ratio = { p: Math.round(x), q: 1 };
  for (let i = 0; i < 64; i++) {
    const a = Math.floor(v);
    const p2 = a * p1 + p0;
    const q2 = a * q1 + q0;
    if (q2 > maxDen) {
      // 半収束子も候補にする
      const k = Math.floor((maxDen - q0) / q1);
      const ps = k * p1 + p0;
      const qs = k * q1 + q0;
      if (qs > 0 && Math.abs(ps / qs - x) < Math.abs(best.p / best.q - x)) best = { p: ps, q: qs };
      break;
    }
    best = { p: p2, q: q2 };
    [p0, q0, p1, q1] = [p1, q1, p2, q2];
    const frac = v - a;
    if (frac < 1e-12) break;
    v = 1 / frac;
  }
  const g = gcd(best.p, best.q);
  return { p: best.p / g, q: best.q / g };
}

/**
 * 許容誤差 tolCents 以内で「最も単純な」比（分母が最小のもの）。
 * 例：12 平均律の長三度 1.2599 → 5:4（+13.7¢）。見つからなければ連分数近似。
 */
export function simplestRatio(x: number, tolCents = 15, maxDen = 64): Ratio {
  for (let q = 1; q <= maxDen; q++) {
    const p = Math.round(x * q);
    if (p <= 0) continue;
    if (Math.abs(1200 * Math.log2(x / (p / q))) <= tolCents) {
      const g = gcd(p, q);
      return { p: p / g, q: q / g };
    }
  }
  return approximateRatio(x, maxDen);
}

/**
 * Tenney 高さ log2(p·q)：比の「複雑さ」。小さいほど単純（協和的）。
 */
export function tenneyHeight(r: Ratio): number {
  return Math.log2(r.p * r.q);
}

export function ratioString(r: Ratio): string {
  return `${r.p}:${r.q}`;
}
