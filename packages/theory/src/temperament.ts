/**
 * 音律（temperament）：オクターブの切り方。音高を Z₁₂ の整数ではなく **セント（実数）** で持つ。
 *
 * 既存の `Tuning`（12-TET / just / pythagorean、pitch.ts）は 12 音を前提にした調律の切り替え。
 * こちらは音の数も間隔も自由な一般形で、12 平均律はその特殊例の 1 つにすぎない（ADR-019）。
 * 伝統音楽の音高は楽団・流派・演奏ごとに揺れる。ここの数値は理論上のモデルか「一例」で、`source` に根拠を書く。
 */
import { FIFTH_CENTS } from "./scale.ts";

export type TemperamentRegion = "共通" | "西洋" | "中国" | "インドネシア" | "アラブ" | "インド";

export interface Temperament {
  id: string;
  name: string;
  region: TemperamentRegion;
  /** オクターブ内の音（セント、0 始まりの昇順、1200 未満） */
  cents: readonly number[];
  /** 比で書ける場合（cents と同じ順） */
  ratios?: readonly (readonly [number, number])[];
  /** 一言の説明 */
  note: string;
  /** 数値の根拠 */
  source: string;
  /** 理想化・一例であり、実際の演奏とはずれる */
  idealized?: boolean;
}

/** 比 p/q のセント値 */
export const ratioCents = (p: number, q: number) => 1200 * Math.log2(p / q);

/** 五度（fifthCents）を lo〜hi 回積んで（負は下へ）オクターブ内に折り返し、昇順に並べる */
export function fifthChain(lo: number, hi: number, fifthCents = FIFTH_CENTS): number[] {
  const out: number[] = [];
  for (let k = lo; k <= hi; k++) out.push((((k * fifthCents) % 1200) + 1200) % 1200);
  return out.sort((a, b) => a - b);
}

/** 3/2 を lo〜hi 回積んだ比（[1, 2) に折り返す）を、セントの昇順に並べる */
export function fifthChainRatios(lo: number, hi: number): [number, number][] {
  const out: [number, number][] = [];
  for (let k = lo; k <= hi; k++) {
    let p = k >= 0 ? 3 ** k : 2 ** -k;
    let q = k >= 0 ? 2 ** k : 3 ** -k;
    while (p / q >= 2) q *= 2;
    while (p / q < 1) p *= 2;
    const g = gcdInt(p, q);
    out.push([p / g, q / g]);
  }
  return out.sort((a, b) => a[0] / a[1] - b[0] / b[1]);
}

function gcdInt(a: number, b: number): number {
  while (b) [a, b] = [b, a % b];
  return a;
}

/** 1/4 シントニック・コンマ中全音律の五度（長三度 5:4 を純正にする：五度 = 5^(1/4)） */
export const MEANTONE_FIFTH_CENTS = 1200 * Math.log2(5) / 4;

const ratiosToCents = (rs: readonly (readonly [number, number])[]) => rs.map(([p, q]) => ratioCents(p, q));
const JUST_MAJOR: [number, number][] = [[1, 1], [9, 8], [5, 4], [4, 3], [3, 2], [5, 3], [15, 8]];
const YAMAN: [number, number][] = [[1, 1], [9, 8], [5, 4], [45, 32], [3, 2], [5, 3], [15, 8]];

export const TEMPERAMENTS: readonly Temperament[] = [
  {
    id: "12tet",
    name: "12 平均律",
    region: "共通",
    cents: [...Array(12).keys()].map((k) => k * 100),
    note: "コンマを 12 の五度に均等に配る。五度は 2¢ 狭く、長三度は 14¢ 広い。どの調にも転調できる。",
    source: "定義 2^(k/12)。明の朱載堉『律学新説』（1584）とほぼ同時期のヨーロッパで計算された。",
  },
  {
    id: "sanfen",
    name: "三分損益法の十二律",
    region: "中国",
    cents: fifthChain(0, 11),
    ratios: fifthChainRatios(0, 11),
    note: "黄鐘から五度（弦長 ×2/3）と四度下（×4/3）を交互に 11 回。最後の律から黄鐘へは戻れない（コンマ）。",
    source: "三分損益法の手続き（『管子』『呂氏春秋』に記述）を比で計算したもの。",
  },
  {
    id: "wusheng",
    name: "五声（宮商角徴羽）",
    region: "中国",
    cents: fifthChain(0, 4),
    ratios: fifthChainRatios(0, 4),
    note: "三分損益法で最初にできる 5 音。半音が無い。",
    source: "三分損益法の最初の 4 回の生成。",
  },
  {
    id: "pythagorean",
    name: "ピタゴラス音律",
    region: "西洋",
    cents: fifthChain(-5, 6),
    ratios: fifthChainRatios(-5, 6),
    note: "E♭ から G♯ まで純正五度を積む。G♯–E♭ の五度だけがコンマぶん狭い（ウルフ）。",
    source: "純正五度 3:2 の連鎖（中世ヨーロッパの標準的な理論）。",
  },
  {
    id: "meantone",
    name: "中全音律（1/4 コンマ）",
    region: "西洋",
    cents: fifthChain(-3, 8, MEANTONE_FIFTH_CENTS),
    note: "長三度 5:4 を純正にするため五度を約 5.4¢ 狭める。ルネサンス〜バロックの鍵盤楽器。遠い調は使えない。",
    source: "五度 = 5^(1/4)（4 回積むと 5:4 の 2 オクターブ上）。E♭〜G♯ の 12 音。",
  },
  {
    id: "just",
    name: "純正律の長音階",
    region: "西洋",
    cents: ratiosToCents(JUST_MAJOR),
    ratios: JUST_MAJOR,
    note: "I・IV・V の三和音がすべて 4:5:6 になるよう、3 と 5 の比で音を決める。D–A の五度は 40:27 で濁る。",
    source: "5-limit の純正長音階（Ptolemy の intense diatonic と同じ比）。",
  },
  {
    id: "slendro",
    name: "スレンドロ（理想化）",
    region: "インドネシア",
    cents: [0, 240, 480, 720, 960],
    note: "ジャワのガムランの 5 音音律。ほぼ等しい 5 つの間隔。実際は楽団ごとに調律が違い、等分からずれ、オクターブも 2:1 から少し広げることがある。",
    source: "5 等分による理想化。実測は Surjodiningrat ほか（中部ジャワの 76 楽団の測定）など。",
    idealized: true,
  },
  {
    id: "rast",
    name: "マカーム・ラスト",
    region: "アラブ",
    cents: [0, 200, 350, 500, 700, 900, 1050],
    note: "3 番目と 7 番目が半音と全音のあいだの中立音程（約 3/4 音）。12 平均律の鍵盤には無い音。",
    source: "アラブ音楽理論の 24 等分（4 分音）表記による一例。実際の中立音程は地域・奏者で異なる。",
    idealized: true,
  },
  {
    id: "bayati",
    name: "マカーム・バヤーティ",
    region: "アラブ",
    cents: [0, 150, 300, 500, 700, 800, 1000],
    note: "2 番目が中立音程。主音のすぐ上の約 3/4 音が独特の陰りを作る。",
    source: "アラブ音楽理論の 24 等分（4 分音）表記による一例。",
    idealized: true,
  },
  {
    id: "yaman",
    name: "ラーガ・ヤマン（純正比の一例）",
    region: "インド",
    cents: ratiosToCents(YAMAN),
    ratios: YAMAN,
    note: "タンプーラのドローン（Sa と Pa）に対して、各音を純正な比で取る。4 番目が増四度 45:32。",
    source: "ドローン基準の純正比による一例。実際の音高はラーガと流派で異なる（22 シュルティの理論）。",
    idealized: true,
  },
];

/** 比較用の単純な比（音律の円に金の点で常に描く） */
export const REFERENCE_RATIOS: readonly (readonly [number, number])[] = [
  [1, 1], [16, 15], [9, 8], [7, 6], [6, 5], [5, 4], [4, 3], [7, 5], [3, 2], [8, 5], [5, 3], [7, 4], [15, 8],
];

/** セント値に最も近い参照比と、そのずれ（セント） */
export function nearestReference(c: number): { ratio: readonly [number, number]; diff: number } {
  let best = REFERENCE_RATIOS[0]!;
  let diff = Infinity;
  for (const r of [...REFERENCE_RATIOS, [2, 1] as const]) {
    const d = c - ratioCents(r[0], r[1]);
    if (Math.abs(d) < Math.abs(diff)) {
      diff = d;
      best = r[0] === 2 ? REFERENCE_RATIOS[0]! : r;
    }
  }
  return { ratio: best, diff };
}

/** 比 p/q を素因数 2・3・5・7 の指数に分解する（他の素因数を含むなら null） */
export function primeExponents(p: number, q: number): { two: number; three: number; five: number; seven: number } | null {
  const e = { two: 0, three: 0, five: 0, seven: 0 };
  const keys = [[2, "two"], [3, "three"], [5, "five"], [7, "seven"]] as const;
  for (const [prime, k] of keys) {
    while (p % prime === 0) {
      p /= prime;
      e[k]++;
    }
    while (q % prime === 0) {
      q /= prime;
      e[k]--;
    }
  }
  return p === 1 && q === 1 ? e : null;
}
