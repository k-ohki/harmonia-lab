/**
 * 純正律の格子（5-limit ＋ 自然七度）と、和音ごとに調律を変える「適応純正律」。
 *
 * 音 = 主音からの比 3^a · 5^b · 7^c （オクターブ 2^k は無視）。
 * 格子点 (a, b) の pc は 7a + 4b (mod 12) で、これはトネッツの座標そのもの。
 * 平均律では (4, −1)（シントニック・コンマ 81/80）と (0, 3)（ディエシス 128/125）が 0 とみなされ、
 * 無限の格子がトーラス（トネッツ）に畳まれる。純正律ではこの 2 つが 0 にならないので、
 * 「元の和音に戻ったつもりで、実は別の格子点にいる」ことが起こる（コンマ・ドリフト）。
 */
import { midiToFreq, mod, mod12 } from "./pitch.ts";
import type { Chord } from "./chord.ts";
import { gcd, type Ratio } from "./ratio.ts";

export interface LatticePt {
  /** 3 の指数（完全五度方向） */
  a: number;
  /** 5 の指数（長三度方向） */
  b: number;
  /** 7 の指数（自然七度。属七の 7 度だけで使う） */
  c?: number;
}

export const SYNTONIC_COMMA_VEC: LatticePt = { a: 4, b: -1 };
export const DIESIS_VEC: LatticePt = { a: 0, b: 3 };

export function add(p: LatticePt, q: LatticePt): LatticePt {
  return { a: p.a + q.a, b: p.b + q.b, c: (p.c ?? 0) + (q.c ?? 0) };
}

export function samePt(p: LatticePt, q: LatticePt): boolean {
  return p.a === q.a && p.b === q.b && (p.c ?? 0) === (q.c ?? 0);
}

export function latticePcOf(p: LatticePt): number {
  return mod12(7 * p.a + 4 * p.b + 10 * (p.c ?? 0));
}

/** 主音からのセント（オクターブで畳まない） */
export function latticeCents(p: LatticePt): number {
  return 1200 * (p.a * Math.log2(3) + p.b * Math.log2(5) + (p.c ?? 0) * Math.log2(7));
}

/** オクターブ内 [1, 2) に正規化した比 p/q */
export function latticeRatio(p: LatticePt): Ratio {
  let num = 1;
  let den = 1;
  const mulPow = (base: number, e: number) => {
    if (e >= 0) num *= base ** e;
    else den *= base ** -e;
  };
  mulPow(3, p.a);
  mulPow(5, p.b);
  mulPow(7, p.c ?? 0);
  while (num / den >= 2) den *= 2;
  while (num / den < 1) num *= 2;
  const g = gcd(num, den);
  return { p: num / g, q: den / g };
}

/** 12 平均律の同じ pc からのずれ（セント、−600 < d ≤ 600） */
export function tetDeviation(p: LatticePt): number {
  const d = mod(latticeCents(p) - 100 * latticePcOf(p), 1200);
  return d > 600 ? d - 1200 : d;
}

/** 長調の固定純正律（主音基準の 5-limit）。index = 主音からの半音数 */
export const FIXED_JUST: readonly LatticePt[] = [
  { a: 0, b: 0 }, // 1
  { a: -1, b: -1 }, // 16/15
  { a: 2, b: 0 }, // 9/8
  { a: 1, b: -1 }, // 6/5
  { a: 0, b: 1 }, // 5/4
  { a: -1, b: 0 }, // 4/3
  { a: 2, b: 1 }, // 45/32
  { a: 1, b: 0 }, // 3/2
  { a: 0, b: -1 }, // 8/5
  { a: -1, b: 1 }, // 5/3
  { a: 2, b: -1 }, // 9/5
  { a: 1, b: 1 }, // 15/8
];

/** 和音の種類ごとの、根音から各構成音へのベクトル（quality.intervals と同じ順） */
export const CHORD_VECTORS: Record<string, readonly LatticePt[]> = {
  maj: [{ a: 0, b: 0 }, { a: 0, b: 1 }, { a: 1, b: 0 }], // 4:5:6
  min: [{ a: 0, b: 0 }, { a: 1, b: -1 }, { a: 1, b: 0 }], // 10:12:15
  dim: [{ a: 0, b: 0 }, { a: 1, b: -1 }, { a: 2, b: -2 }], // 25:30:36
  aug: [{ a: 0, b: 0 }, { a: 0, b: 1 }, { a: 0, b: 2 }], // 16:20:25
  sus4: [{ a: 0, b: 0 }, { a: -1, b: 0 }, { a: 1, b: 0 }], // 6:8:9
  "7": [{ a: 0, b: 0 }, { a: 0, b: 1 }, { a: 1, b: 0 }, { a: 0, b: 0, c: 1 }], // 4:5:6:7（自然七度）
  maj7: [{ a: 0, b: 0 }, { a: 0, b: 1 }, { a: 1, b: 0 }, { a: 1, b: 1 }], // 8:10:12:15
  m7: [{ a: 0, b: 0 }, { a: 1, b: -1 }, { a: 1, b: 0 }, { a: 2, b: -1 }], // 10:12:15:18
  m7b5: [{ a: 0, b: 0 }, { a: 1, b: -1 }, { a: 2, b: -2 }, { a: 2, b: -1 }],
  dim7: [{ a: 0, b: 0 }, { a: 1, b: -1 }, { a: 2, b: -2 }, { a: 3, b: -3 }],
};

export type TuningStrategy = "12-TET" | "fixed-just" | "adaptive-hold" | "adaptive-anchor";

export const STRATEGY_LABELS: Record<TuningStrategy, string> = {
  "12-TET": "12 平均律",
  "fixed-just": "固定純正律",
  "adaptive-hold": "適応純正律（共通音を保つ）",
  "adaptive-anchor": "適応純正律（平均律に寄せる）",
};

export interface TunedStep {
  chord: Chord;
  midis: number[];
  freqs: number[];
  /** 各声部の格子点（12-TET では固定純正律の位置を参考として入れる） */
  lattice: LatticePt[];
  /** 根音の格子点 */
  root: LatticePt;
  /** 各声部の 12 平均律からのずれ（セント） */
  deviations: number[];
  /** 声部の平均のずれ（セント）＝ 音高の重心の漂流 */
  drift: number;
}

function voiceVectors(chord: Chord, root: LatticePt, midis: readonly number[]): LatticePt[] {
  const vecs = CHORD_VECTORS[chord.quality.id] ?? CHORD_VECTORS.maj!;
  return midis.map((m) => {
    const iv = mod12(m - chord.root);
    const k = chord.quality.intervals.findIndex((x) => mod12(x) === iv);
    return add(root, vecs[Math.max(0, k)]!);
  });
}

/** 根音 pc に合う格子点の候補（中心 center の近く） */
function rootCandidates(pcRel: number, center: LatticePt, radiusA = 6, radiusB = 4): LatticePt[] {
  const out: LatticePt[] = [];
  for (let a = center.a - radiusA; a <= center.a + radiusA; a++)
    for (let b = center.b - radiusB; b <= center.b + radiusB; b++) if (mod12(7 * a + 4 * b) === pcRel) out.push({ a, b });
  return out;
}

function latticeDist(p: LatticePt, q: LatticePt): number {
  // トネッツと同じ正三角形格子での距離
  const dx = p.a - q.a + 0.5 * (p.b - q.b);
  const dy = (Math.sqrt(3) / 2) * (p.b - q.b);
  return Math.hypot(dx, dy);
}

/** 主音基準の格子点を、MIDI ノート m に最も近いオクターブの周波数にする */
export function latticeFreq(p: LatticePt, m: number, keyPc: number): number {
  const tonicMidi = 60 + keyPc;
  const rel = latticeCents(p);
  const target = 100 * (m - tonicMidi);
  const k = Math.round((target - rel) / 1200);
  return midiToFreq(tonicMidi) * 2 ** ((rel + 1200 * k) / 1200);
}

/**
 * 進行（各ステップの和音と声部の MIDI）を、戦略に従って調律する。
 * loops > 1 なら同じ進行を続けて調律する（適応純正律ではドリフトが積み重なる）。
 */
export function tuneProgression(
  steps: readonly { chord: Chord; midis: number[] }[],
  strategy: TuningStrategy,
  keyPc = 0,
  loops = 1,
): TunedStep[] {
  const out: TunedStep[] = [];
  let prevRoot: LatticePt | null = null;
  let prevNotes: LatticePt[] = [];
  for (let l = 0; l < loops; l++) {
    for (const { chord, midis } of steps) {
      const rootRel = mod12(chord.root - keyPc);
      let root: LatticePt;
      let lattice: LatticePt[];
      if (strategy === "fixed-just" || strategy === "12-TET") {
        root = FIXED_JUST[rootRel]!;
        lattice = midis.map((m) => FIXED_JUST[mod12(m - keyPc)]!);
      } else {
        const center = prevRoot ?? FIXED_JUST[rootRel]!;
        // 共通音保持：前の根音の近くを探す（格子上をどこまでも漂える）
        // 平均律寄せ：主音のまわりの小さな窓に限る（遠い格子点はスキスマ 32805/32768 の積み重ねで
        //   平均律に偶然近くなるだけで、音楽的に不自然なため）
        const cands =
          strategy === "adaptive-hold"
            ? prevRoot
              ? rootCandidates(rootRel, center)
              : [FIXED_JUST[rootRel]!]
            : rootCandidates(rootRel, { a: 0, b: 0 }, 3, 2);
        let best: { root: LatticePt; score: number } | null = null;
        for (const r of cands) {
          const notes = voiceVectors(chord, r, midis);
          let score: number;
          if (strategy === "adaptive-hold") {
            // 共通音（同じ格子点）を最大化、同点なら前の根音に近い方
            const shared = notes.filter((n) => prevNotes.some((p) => samePt(p, n))).length;
            score = -shared * 1000 + latticeDist(r, center);
          } else {
            // 和音の各音の平均律からのずれの和を最小化、同点なら近い方
            score = notes.reduce((s, n) => s + Math.abs(tetDeviation(n)), 0) * 10 + latticeDist(r, center);
          }
          if (!best || score < best.score - 1e-9) best = { root: r, score };
        }
        root = best!.root;
        lattice = voiceVectors(chord, root, midis);
      }
      const freqs =
        strategy === "12-TET" ? midis.map((m) => midiToFreq(m)) : lattice.map((p, i) => latticeFreq(p, midis[i]!, keyPc));
      const deviations = freqs.map((f, i) => 1200 * Math.log2(f / midiToFreq(midis[i]!)));
      const drift = deviations.reduce((s, d) => s + d, 0) / Math.max(1, deviations.length);
      out.push({ chord, midis: [...midis], freqs, lattice, root, deviations, drift });
      prevRoot = root;
      prevNotes = lattice;
    }
  }
  return out;
}
