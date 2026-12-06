/**
 * 学ぶストーリーの章立て（home の目次と learn の章ページが共有する）。
 *
 * 3 つの層を下から積む：
 *   物理（なぜ響きが澄むか、世界共通） → 素材（オクターブをどう切り、何を選ぶか、文化の選択）
 *   → 文法（どう重ね、どうつなぐか、文化の選択）。
 * 各章は「耳で気づく問い」から始まり、既存アプリを深掘りとして呼ぶ。
 */

export type LayerId = "physics" | "material" | "grammar";

export const LAYERS: readonly { id: LayerId; name: string; question: string; note: string }[] = [
  { id: "physics", name: "物理", question: "なぜ響きが澄むか", note: "世界共通" },
  { id: "material", name: "素材", question: "オクターブをどう切り、何を選ぶか", note: "文化の選択" },
  { id: "grammar", name: "文法", question: "どう重ね、どうつなぐか", note: "文化の選択" },
];

/** 深掘り用の道具（既存アプリ） */
export const TOOLS = [
  { id: "spectrum", name: "倍音スペクトル", text: "倍音の重なりと唸り。音程を動かすと単純な比で澄む。" },
  { id: "lissajous", name: "リサージュ", text: "比が単純なら閉じる曲線。純正と平均律で比べる。" },
  { id: "chroma-clock", name: "クロマ時計", text: "12 角形の上の和音。移調は回転、×7 で五度圏。" },
  { id: "tonnetz", name: "トネッツ", text: "三和音は三角形、P/L/R は辺での裏返し。" },
  { id: "progression", name: "進行", text: "和音空間の軌跡と緊張度。定番からジャズまで。" },
  { id: "pure-harmony", name: "純正の和声", text: "純正な和音をつなぐと音高が漂流する（コンマ・ポンプ）。" },
  { id: "dj", name: "ミュージック・クリエイター", text: "群の作用とモチーフの変形で曲を生成して流す。" },
] as const;

export type ToolId = (typeof TOOLS)[number]["id"];

export interface ChapterMeta {
  id: string;
  /** 表示用の番号（序・1〜8・終） */
  no: string;
  title: string;
  layer: LayerId | "finale";
  /** 耳で気づく問い */
  question: string;
  /** 一言の数学 */
  math: string;
  tools: readonly ToolId[];
  /** false = 準備中（目次にだけ出す） */
  ready: boolean;
}

export const CHAPTERS: readonly ChapterMeta[] = [
  { id: "prologue", no: "序", title: "鍛冶屋のハンマー", layer: "physics", question: "なぜ澄む組と濁る組があるのか", math: "12 : 9 : 8 : 6", tools: ["spectrum"], ready: true },
  { id: "c1", no: "1", title: "高さは対数", layer: "physics", question: "2 倍ずつなのに、等間隔に聞こえるのはなぜ", math: "音高 ∝ log₂ f", tools: ["spectrum"], ready: true },
  { id: "c2", no: "2", title: "比と協和", layer: "physics", question: "どんな 2 音が溶け合うのか", math: "2:1, 3:2, 4:3, 5:4 …", tools: ["spectrum", "lissajous"], ready: true },
  { id: "c3", no: "3", title: "五度を積む", layer: "material", question: "3:2 を重ねていくと、何ができるか", math: "(3/2)ⁿ を円に巻く", tools: ["chroma-clock"], ready: true },
  { id: "c4", no: "4", title: "オクターブの切り方", layer: "material", question: "円が閉じない。どう妥協するか", math: "2^(k/12) ≈ p/q", tools: ["pure-harmony", "lissajous", "dj"], ready: true },
  { id: "c5", no: "5", title: "音階", layer: "material", question: "同じ旋律が、音を選び直すと別の土地の歌になる", math: "四度の枠 ＋ 中間音", tools: ["chroma-clock", "dj"], ready: true },
  { id: "c6", no: "6", title: "縦に重ねる", layer: "grammar", question: "世界の「和音」は三和音だけか", math: "2:3, 4:5:6, 4:5:6:7 …", tools: ["lissajous", "chroma-clock"], ready: true },
  { id: "c7", no: "7", title: "和音をつなぐ", layer: "grammar", question: "なぜ V → I で「解決した」と感じるのか", math: "T → S → D → T,  Σ|Δ| 最小", tools: ["tonnetz", "progression"], ready: true },
  { id: "c8", no: "8", title: "別の文法", layer: "grammar", question: "同じ旋律に、別の伴奏を付けると？", math: "動く・平行・止まる", tools: ["progression"], ready: true },
  { id: "finale", no: "終", title: "作る", layer: "finale", question: "選んだ素材と文法で曲を作る", math: "群の作用 ＋ モチーフの変形", tools: ["dj"], ready: true },
];

export function toolName(id: ToolId): string {
  return TOOLS.find((t) => t.id === id)!.name;
}
