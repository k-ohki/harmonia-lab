/**
 * 声部連結：和音 A（MIDI 列）から pc 集合 B への「最も滑らかな」移動。
 * 各声部の移動量 |Δ| の和（L1 距離）を最小化する。和音空間 T^n/S_n での最短経路に相当。
 */
import { mod12 } from "./pitch.ts";
import type { PcSet } from "./chord.ts";

function permutations<T>(xs: readonly T[]): T[][] {
  if (xs.length <= 1) return [xs.slice()];
  const out: T[][] = [];
  xs.forEach((x, i) => {
    const rest = [...xs.slice(0, i), ...xs.slice(i + 1)];
    for (const p of permutations(rest)) out.push([x, ...p]);
  });
  return out;
}

/** 最短の符号付き半音差（−6 < d ≤ 6） */
export function signedPcDistance(from: number, to: number): number {
  const d = mod12(to - from);
  return d > 6 ? d - 12 : d;
}

export interface VoiceLeading {
  /** 次の和音の MIDI 列（声部順は from と同じ） */
  to: number[];
  /** 各声部の移動量（半音） */
  moves: number[];
  /** Σ|moves| */
  cost: number;
}

/**
 * from（MIDI）の各声部を target の pc に割り当て、総移動量最小の連結を返す。
 * target の要素数が少なければ重複（ダブリング）を許す。
 */
export function smoothVoiceLeading(from: readonly number[], target: PcSet): VoiceLeading {
  const n = from.length;
  // target を声部数に合わせる（足りなければ循環的に重複）
  const pcs: number[] = [];
  for (let i = 0; i < n; i++) pcs.push(target[i % target.length]!);
  let best: VoiceLeading | null = null;
  for (const perm of permutations(pcs)) {
    const moves = from.map((m, i) => signedPcDistance(m, perm[i]!));
    const cost = moves.reduce((s, d) => s + Math.abs(d), 0);
    if (!best || cost < best.cost) best = { to: from.map((m, i) => m + moves[i]!), moves, cost };
  }
  // 全 pc を少なくとも 1 回含むものを優先したいので、target.length === n の場合は上で十分
  return best!;
}

/** pc 集合間の最小声部連結距離（L1）。和音空間上の距離 */
export function voiceLeadingDistance(a: PcSet, b: PcSet): number {
  if (a.length !== b.length) throw new Error("same cardinality required");
  let best = Infinity;
  for (const perm of permutations(b)) {
    const c = a.reduce((s, x, i) => s + Math.abs(signedPcDistance(x, perm[i]!)), 0);
    best = Math.min(best, c);
  }
  return best;
}
