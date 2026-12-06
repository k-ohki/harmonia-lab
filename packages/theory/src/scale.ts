/**
 * 音階と「オクターブの切り方」。
 *
 * 1. 五度を積む：3/2 を n 回かけてオクターブ内に折り返すと、n+1 個の音ができる。
 *    5 回で五音音階（中国の三分損益法の五声、ピタゴラス音律の五音）、
 *    6 回で七音音階、11 回で 12 音。12 回目は出発点に 23.46 セント届かない（ピタゴラス・コンマ）。
 * 2. 日本の 4 つの音階（小泉文夫のテトラコルド理論）：
 *    完全四度の枠（0 と 5 半音）の中に音を 1 つ置く。中間音の位置 1・2・3・4 半音で
 *    都節・律・民謡・琉球のテトラコルドになり、それを 2 つ（0〜5 と 7〜12）並べると音階になる。
 *    これは理論上のモデルで、実際の演奏の音高は揺れる。
 */
import { mod12 } from "./pitch.ts";

/** オクターブ = 1200 セント */
export const OCTAVE_CENTS = 1200;
/** 純正の完全五度 3/2 のセント値（≈ 701.955） */
export const FIFTH_CENTS = 1200 * Math.log2(3 / 2);
/** ピタゴラス・コンマ (3/2)^12 / 2^7 のセント値（≈ 23.46） */
export const PYTHAGOREAN_COMMA_CENTS = 12 * FIFTH_CENTS - 7 * OCTAVE_CENTS;

export interface StackedPitch {
  /** 何回目の五度か（0 = 出発点） */
  step: number;
  /** オクターブ内に折り返したセント値 [0, 1200) */
  cents: number;
  /** 周波数比 3^k / 2^m（[1, 2) に折り返したもの） */
  num: number;
  den: number;
}

/** 五度を n 回積む（出発点を含めて n+1 音）。返す順は積んだ順 */
export function stackFifths(n: number): StackedPitch[] {
  const out: StackedPitch[] = [];
  let num = 1;
  let den = 1;
  for (let k = 0; k <= n; k++) {
    const cents = ((k * FIFTH_CENTS) % OCTAVE_CENTS + OCTAVE_CENTS) % OCTAVE_CENTS;
    out.push({ step: k, cents, num, den });
    num *= 3;
    den *= 2;
    while (num / den >= 2) den *= 2;
  }
  return out;
}

/** 五度を積んでできた音を音高順に並べたセント値 */
export function stackedScaleCents(n: number): number[] {
  return stackFifths(n)
    .map((p) => p.cents)
    .sort((a, b) => a - b);
}

/** 隣り合う音の間隔（セント）。最後はオクターブまでの間隔 */
export function scaleSteps(cents: readonly number[]): number[] {
  return cents.map((c, i) => (i + 1 < cents.length ? cents[i + 1]! : OCTAVE_CENTS + cents[0]!) - c);
}

/** 完全四度の枠に中間音を 1 つ置いたテトラコルド（半音単位） */
export type TetrachordId = "miyakobushi" | "ritsu" | "minyo" | "ryukyu";

/** 中間音の位置（枠の下端からの半音数） */
export const TETRACHORD_INNER: Record<TetrachordId, number> = {
  miyakobushi: 1,
  ritsu: 2,
  minyo: 3,
  ryukyu: 4,
};

/** 同じテトラコルドを 2 つ（0〜5 と 7〜12）並べた五音音階 */
export function tetrachordScale(id: TetrachordId): number[] {
  const i = TETRACHORD_INNER[id];
  return [0, i, 5, 7, 7 + i];
}

export interface ScaleInfo {
  id: string;
  name: string;
  /** 主音からの半音数（12 平均律で近似した値） */
  degrees: readonly number[];
  group: "西洋" | "中国" | "日本";
  /** 一言の説明 */
  note: string;
  /** テトラコルドで説明できる場合 */
  tetrachord?: TetrachordId;
}

/** 音階の一覧（5 章「音階」で使う） */
export const WORLD_SCALES: readonly ScaleInfo[] = [
  { id: "major", name: "長音階", degrees: [0, 2, 4, 5, 7, 9, 11], group: "西洋", note: "五度を 6 回積んだ 7 音。ドから始めると明るい。" },
  { id: "minor", name: "自然短音階", degrees: [0, 2, 3, 5, 7, 8, 10], group: "西洋", note: "長音階と同じ 7 音を、ラから始めたもの。" },
  { id: "dorian", name: "ドリア旋法", degrees: [0, 2, 3, 5, 7, 9, 10], group: "西洋", note: "同じ 7 音をレから。短調だが 6 番目の音が明るい。" },
  { id: "gong", name: "五声・宮調", degrees: [0, 2, 4, 7, 9], group: "中国", note: "宮商角徴羽。五度を 4 回積んだ 5 音。半音が無い。" },
  { id: "yu", name: "五声・羽調", degrees: [0, 3, 5, 7, 10], group: "中国", note: "同じ 5 音を羽（ラ）から始めたもの。" },
  { id: "minyo", name: "民謡音階", degrees: tetrachordScale("minyo"), group: "日本", note: "四度の枠の中間音が 3 半音上。わらべうた・民謡。", tetrachord: "minyo" },
  { id: "ritsu", name: "律音階", degrees: tetrachordScale("ritsu"), group: "日本", note: "中間音が 2 半音上。雅楽・声明に由来。", tetrachord: "ritsu" },
  { id: "miyakobushi", name: "都節音階", degrees: tetrachordScale("miyakobushi"), group: "日本", note: "中間音が 1 半音上。箏曲・三味線音楽。半音が陰りを生む。", tetrachord: "miyakobushi" },
  { id: "ryukyu", name: "琉球音階", degrees: tetrachordScale("ryukyu"), group: "日本", note: "中間音が 4 半音上（ド・ミ・ファ・ソ・シ）。沖縄の唄。", tetrachord: "ryukyu" },
];

/** 音階を主音 tonicPc から始まる pc 集合にする */
export function scalePcs(degrees: readonly number[], tonicPc: number): number[] {
  return degrees.map((d) => mod12(d + tonicPc));
}
