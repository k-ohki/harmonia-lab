/**
 * 音色 = 部分音（倍音）の並び。合成・倍音表示・不協和度の計算がすべてこの定義を使う。
 *
 *  - 鉄琴：両端が自由な棒のたわみ振動。部分音は基音の 1 : 2.756 : 5.404 : 8.933 倍で、整数倍ではない。
 *          打撃で鳴り、高い部分音ほど早く減衰する。
 *  - テルミン：ほぼ純音（弱い第 2・第 3 倍音）に軽いビブラート。
 *  - 倍音列：整数倍音 8 本（f, 2f, 3f, …）。弦や管、声に近い構造で、協和＝整数比の説明に最適。
 *
 * 不協和度は部分音の並びで決まるので、音色を変えると「澄む音程」が変わる（Sethares）。
 */
import { type Partial, totalDissonance } from "./roughness.ts";

export interface PartialSpec {
  /** 基音に対する周波数比 */
  ratio: number;
  /** 打鍵直後の振幅（基音 = 1） */
  amp: number;
  /** 減衰の時定数（秒）。打鍵モードで e^{−t/decay} で減衰する */
  decay: number;
}

export type TimbreId = "metal" | "theremin" | "harmonic";
export type PlayStyle = "strike" | "sustain";

export interface Timbre {
  id: TimbreId | "sample";
  label: string;
  description: string;
  partials: readonly PartialSpec[];
  vibrato: { rate: number; depthCents: number };
  /** この音色に合う既定の鳴らし方 */
  defaultStyle: PlayStyle;
}

/** 両端自由の棒の固有振動数比：(β_n L)² の比。β_1 L = 4.7300, β_2 L = 7.8532, … */
export const FREE_BAR_RATIOS = [1, 2.7565, 5.4039, 8.9330] as const;

export const TIMBRES: Record<TimbreId, Timbre> = {
  metal: {
    id: "metal",
    label: "鉄琴",
    description: "打って減衰する。部分音は 1 : 2.76 : 5.40 : 8.93（整数倍ではない）",
    partials: [
      { ratio: FREE_BAR_RATIOS[0], amp: 1, decay: 2.2 },
      { ratio: FREE_BAR_RATIOS[1], amp: 0.5, decay: 0.9 },
      { ratio: FREE_BAR_RATIOS[2], amp: 0.28, decay: 0.45 },
      { ratio: FREE_BAR_RATIOS[3], amp: 0.14, decay: 0.25 },
    ],
    vibrato: { rate: 0, depthCents: 0 },
    defaultStyle: "strike",
  },
  theremin: {
    id: "theremin",
    label: "テルミン",
    description: "ほぼ純音にゆるいビブラート。唸りが最も聞き取りやすい",
    partials: [
      { ratio: 1, amp: 1, decay: 2.5 },
      { ratio: 2, amp: 0.18, decay: 1.6 },
      { ratio: 3, amp: 0.06, decay: 1.0 },
    ],
    vibrato: { rate: 5.5, depthCents: 10 },
    defaultStyle: "sustain",
  },
  harmonic: {
    id: "harmonic",
    label: "倍音列",
    description: "整数倍音 8 本（f, 2f, …, 8f）。協和＝整数比を見るための分析用",
    partials: Array.from({ length: 8 }, (_, i) => ({ ratio: i + 1, amp: 0.88 ** i, decay: 1.8 / (1 + 0.25 * i) })),
    vibrato: { rate: 0, depthCents: 0 },
    defaultStyle: "sustain",
  },
};

export const TIMBRE_IDS: readonly TimbreId[] = ["metal", "theremin", "harmonic"];

/**
 * 音色の部分音（可視化・不協和度用）。
 * elapsed を与え decaying なら、打鍵からの経過時間に応じて振幅を減衰させる。
 */
export function timbrePartials(freq: number, timbre: Timbre, voice = 0, elapsed = 0, decaying = false): Partial[] {
  return timbre.partials.map((p, k) => ({
    freq: freq * p.ratio,
    amp: p.amp * (decaying ? Math.exp(-elapsed / p.decay) : 1),
    voice,
    harmonic: k + 1,
  }));
}

export function timbreChordPartials(freqs: readonly number[], timbre: Timbre, elapsed = 0, decaying = false): Partial[] {
  return freqs.flatMap((f, v) => timbrePartials(f, timbre, v, elapsed, decaying));
}

/** 音色を考慮した和音の不協和度（打鍵直後の振幅で） */
export function timbreDissonance(freqs: readonly number[], timbre: Timbre): number {
  return totalDissonance(timbreChordPartials(freqs, timbre));
}

/** 音色を考慮した 2 音の不協和度曲線（比 r は対数等間隔） */
export function timbreDissonanceCurve(f0: number, timbre: Timbre, samples = 600, rMin = 1, rMax = 2.05): { r: number; d: number }[] {
  const base = timbrePartials(f0, timbre, 0);
  const out: { r: number; d: number }[] = [];
  for (let i = 0; i < samples; i++) {
    const r = rMin * (rMax / rMin) ** (i / (samples - 1));
    out.push({ r, d: totalDissonance([...base, ...timbrePartials(f0 * r, timbre, 1)]) });
  }
  return out;
}

/** 曲線の極小（谷）を列挙。depth は両側の最大値との差 */
export function curveMinima(curve: readonly { r: number; d: number }[], window = 8): { r: number; d: number; depth: number }[] {
  const out: { r: number; d: number; depth: number }[] = [];
  for (let i = 1; i < curve.length - 1; i++) {
    const c = curve[i]!;
    let isMin = true;
    let leftMax = c.d;
    let rightMax = c.d;
    for (let k = 1; k <= window; k++) {
      const l = curve[i - k];
      const r = curve[i + k];
      if (l) {
        if (l.d < c.d) isMin = false;
        leftMax = Math.max(leftMax, l.d);
      }
      if (r) {
        if (r.d < c.d) isMin = false;
        rightMax = Math.max(rightMax, r.d);
      }
    }
    if (isMin) out.push({ r: c.r, d: c.d, depth: Math.min(leftMax, rightMax) - c.d });
  }
  return out;
}
