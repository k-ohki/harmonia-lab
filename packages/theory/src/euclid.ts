/**
 * ユークリッド・リズム E(k, n)：n 拍に k 個の打点を「できるだけ均等に」置く。
 * Bjorklund のアルゴリズムと同値な形 p[i] = (i·k mod n) < k を使う（回転を除いて一意）。
 * 回転 r は巡回群 Z_n の作用。回転で移り合うパターンは同じ「ネックレス」。
 *
 * 例：E(4,16) 四つ打ち、E(3,8) トレシーロ、E(5,8) シンキージョ、E(5,16) ボサノバ系、E(7,12) アフロ 12/8。
 */

export type Pattern = boolean[];

export function euclid(k: number, n: number, rotation = 0): Pattern {
  if (n <= 0) return [];
  const kk = Math.max(0, Math.min(n, Math.round(k)));
  const p = Array.from({ length: n }, (_, i) => (i * kk) % n < kk);
  return rotate(p, rotation);
}

/** 右回転（r ステップ遅らせる） */
export function rotate<T>(p: readonly T[], r: number): T[] {
  const n = p.length;
  if (!n) return [];
  const s = ((r % n) + n) % n;
  return p.map((_, i) => p[(i - s + n) % n]!);
}

/** 打点の間隔（巡回的） */
export function gaps(p: Pattern): number[] {
  const on = p.map((x, i) => (x ? i : -1)).filter((i) => i >= 0);
  return on.map((i, j) => {
    const next = on[(j + 1) % on.length]!;
    return ((next - i + p.length - 1) % p.length) + 1;
  });
}

/** ネックレスの代表元（辞書順最小の回転）。回転で同値なパターンは同じ文字列になる */
export function necklace(p: Pattern): string {
  const s = p.map((x) => (x ? "x" : ".")).join("");
  let best = s;
  for (let r = 1; r < s.length; r++) {
    const t = s.slice(r) + s.slice(0, r);
    if (t < best) best = t;
  }
  return best;
}

export function patternString(p: Pattern): string {
  return p.map((x) => (x ? "x" : ".")).join("");
}

/** 長さの違うパターンを、1 小節 = steps に引き伸ばしたときの打点（ポリメーター用） */
export function stretch(p: Pattern, steps: number): Pattern {
  const out: Pattern = Array(steps).fill(false);
  p.forEach((x, i) => {
    if (x) out[Math.round((i * steps) / p.length) % steps] = true;
  });
  return out;
}
