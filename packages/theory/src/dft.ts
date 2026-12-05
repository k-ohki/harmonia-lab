/**
 * ピッチクラス集合の離散フーリエ変換（Lewin / Quinn / Amiot）。
 *   f_k = Σ_{x∈A} e^{-2πi k x / 12},  k = 0..6
 * |f_k| は移調・反転で不変 → 和音の「性格」を表す。
 *   |f1| 半音集中度 / |f2| 四全音性 / |f3| 増三和音性
 *   |f4| 減七性 / |f5| 全音階性（五度性） / |f6| 全音音階性
 */
import type { PcSet } from "./chord.ts";

export interface Complex {
  re: number;
  im: number;
}

export function pcDft(pcs: PcSet, weights?: readonly number[]): Complex[] {
  const out: Complex[] = [];
  for (let k = 0; k <= 6; k++) {
    let re = 0;
    let im = 0;
    pcs.forEach((x, i) => {
      const w = weights?.[i] ?? 1;
      const th = (-2 * Math.PI * k * x) / 12;
      re += w * Math.cos(th);
      im += w * Math.sin(th);
    });
    out.push({ re, im });
  }
  return out;
}

export function magnitudes(coeffs: readonly Complex[]): number[] {
  return coeffs.map((c) => Math.hypot(c.re, c.im));
}

export function phases(coeffs: readonly Complex[]): number[] {
  return coeffs.map((c) => Math.atan2(c.im, c.re));
}

export const DFT_LABELS = ["|f0| 濃度", "|f1| 半音性", "|f2| 四全音性", "|f3| 増三性", "|f4| 減七性", "|f5| 全音階性", "|f6| 全音音階性"];
