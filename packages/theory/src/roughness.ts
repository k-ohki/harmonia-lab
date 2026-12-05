/**
 * 感覚的不協和度（Plomp–Levelt 曲線の Sethares による近似）。
 *
 *  d(f1, f2, a1, a2) = min(a1, a2) · (e^{−b1·s·Δf} − e^{−b2·s·Δf})
 *  s = d* / (s1·min(f1, f2) + s2)
 *
 * 倍音が臨界帯域内で近接すると唸りが生じて不協和に聞こえる。
 * 単純な整数比では倍音が完全に一致し、ぶつかる倍音が減る → 谷になる。
 */

export interface Partial {
  freq: number;
  amp: number;
  /** どの音（声部）由来か */
  voice: number;
  /** 何倍音か（1 始まり） */
  harmonic: number;
}

const D_STAR = 0.24;
const S1 = 0.0207;
const S2 = 18.96;
const B1 = 3.51;
const B2 = 5.75;

export function pairDissonance(f1: number, f2: number, a1: number, a2: number): number {
  const fmin = Math.min(f1, f2);
  const df = Math.abs(f2 - f1);
  const s = D_STAR / (S1 * fmin + S2);
  return Math.min(a1, a2) * (Math.exp(-B1 * s * df) - Math.exp(-B2 * s * df));
}

/** 倍音列（振幅 rolloff^(n-1)、既定 0.88）。音色は「倍音が見やすい」ことを優先 */
export function harmonicPartials(freq: number, count = 8, rolloff = 0.88, voice = 0): Partial[] {
  const out: Partial[] = [];
  for (let n = 1; n <= count; n++) out.push({ freq: freq * n, amp: rolloff ** (n - 1), voice, harmonic: n });
  return out;
}

export function chordPartials(freqs: readonly number[], count = 8, rolloff = 0.88): Partial[] {
  return freqs.flatMap((f, v) => harmonicPartials(f, count, rolloff, v));
}

/** 全倍音対の不協和度の和（同じ声部内の倍音対は除く） */
export function totalDissonance(partials: readonly Partial[]): number {
  let d = 0;
  for (let i = 0; i < partials.length; i++) {
    for (let j = i + 1; j < partials.length; j++) {
      const a = partials[i]!;
      const b = partials[j]!;
      if (a.voice === b.voice) continue;
      d += pairDissonance(a.freq, b.freq, a.amp, b.amp);
    }
  }
  return d;
}

export function chordDissonance(freqs: readonly number[], count = 8, rolloff = 0.88): number {
  return totalDissonance(chordPartials(freqs, count, rolloff));
}

/**
 * 基準音 f0 に対し、比 r ∈ [rMin, rMax] で 2 音目をスイープした不協和度曲線。
 */
export function dissonanceCurve(
  f0: number,
  samples = 600,
  rMin = 1,
  rMax = 2.05,
  count = 8,
): { r: number; d: number }[] {
  const base = harmonicPartials(f0, count, 0.88, 0);
  const out: { r: number; d: number }[] = [];
  for (let i = 0; i < samples; i++) {
    // 対数等間隔
    const r = rMin * (rMax / rMin) ** (i / (samples - 1));
    const d = totalDissonance([...base, ...harmonicPartials(f0 * r, count, 0.88, 1)]);
    out.push({ r, d });
  }
  return out;
}

/**
 * 倍音同士の「一致」と「衝突」を列挙（可視化用）。
 * coincide: 周波数がほぼ一致（|cents| < tolCents）
 * clash:    臨界帯域内で近接し、不協和度への寄与が大きい
 *           （振幅で正規化した値 d / min(a1, a2) が clashThreshold を超える。最大値は約 0.18）
 */
export interface PartialInteraction {
  a: Partial;
  b: Partial;
  kind: "coincide" | "clash";
  /** 唸り周波数 |f1 − f2| */
  beat: number;
  strength: number;
}

export function partialInteractions(partials: readonly Partial[], tolCents = 8, clashThreshold = 0.11): PartialInteraction[] {
  const out: PartialInteraction[] = [];
  for (let i = 0; i < partials.length; i++) {
    for (let j = i + 1; j < partials.length; j++) {
      const a = partials[i]!;
      const b = partials[j]!;
      if (a.voice === b.voice) continue;
      const c = Math.abs(1200 * Math.log2(b.freq / a.freq));
      const beat = Math.abs(a.freq - b.freq);
      if (c < tolCents) {
        out.push({ a, b, kind: "coincide", beat, strength: Math.min(a.amp, b.amp) });
      } else {
        const d = pairDissonance(a.freq, b.freq, a.amp, b.amp);
        if (d / Math.min(a.amp, b.amp) > clashThreshold) out.push({ a, b, kind: "clash", beat, strength: d });
      }
    }
  }
  return out;
}
