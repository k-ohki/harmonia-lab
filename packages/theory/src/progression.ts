/**
 * コード進行のプリセットとパース。
 */
import { type Chord, makeChord, parseRoman, type HarmonicFunction } from "./chord.ts";
import { applyNeoRiemannPath } from "./transform.ts";

export interface ProgressionStep {
  chord: Chord;
  /** 表示用ラベル（ローマ数字や変換名） */
  label: string;
  func: HarmonicFunction | null;
}

export type PresetCategory = "定番" | "J-POP" | "ジャズ" | "クラシック・民謡" | "数学的な進行";
export const PRESET_CATEGORIES: readonly PresetCategory[] = ["定番", "J-POP", "ジャズ", "クラシック・民謡", "数学的な進行"];

export interface ProgressionPreset {
  id: string;
  name: string;
  category: PresetCategory;
  description: string;
  build: (keyPc: number) => ProgressionStep[];
}

export function romanProgression(tokens: string, keyPc: number): ProgressionStep[] {
  return tokens
    .split(/[\s\-–—|]+/)
    .filter(Boolean)
    .map((t) => {
      const c = parseRoman(t, keyPc);
      return { chord: c, label: t, func: c.func };
    });
}

const PRESETS_MUT: ProgressionPreset[] = [
  {
    id: "pop",
    category: "定番",
    name: "I–V–vi–IV",
    description: "ポップスの定番。トネッツ上で隣り合う三角形を渡る。",
    build: (k) => romanProgression("I V vi IV", k),
  },
  {
    id: "cadence",
    category: "定番",
    name: "I–IV–V7–I",
    description: "終止形。不協和度が V7 で山になり I で谷に落ちる＝「解決」。",
    build: (k) => romanProgression("I IV V7 I", k),
  },
  {
    id: "ii-V-I",
    category: "ジャズ",
    name: "ii7–V7–IM7",
    description: "ジャズの基本。根音が五度圏を反時計回りに 1 歩ずつ進む。",
    build: (k) => romanProgression("ii7 V7 IM7", k),
  },
  {
    id: "canon",
    category: "定番",
    name: "カノン進行",
    description: "I–V–vi–iii–IV–I–IV–V。ベースが音階を下降する。",
    build: (k) => romanProgression("I V vi iii IV I IV V", k),
  },
  {
    id: "giant-steps",
    category: "ジャズ",
    name: "Giant Steps（長三度サイクル）",
    description: "B–G–E♭ の 3 調が 12 を 3 等分（+4 ずつ）。クロマ時計に正三角形が現れる。",
    build: () => {
      // B  D7  G  B♭7  E♭  |  Am7 D7  G  B♭7  E♭  F♯7  B  ...（冒頭を簡略化）
      const seq: [number, string, string][] = [
        [11, "maj", "B"], [2, "7", "D7"], [7, "maj", "G"], [10, "7", "B♭7"],
        [3, "maj", "E♭"], [6, "7", "F♯7"], [11, "maj", "B"],
      ];
      return seq.map(([r, q, l]) => ({ chord: makeChord(r, q), label: l, func: null }));
    },
  },
  {
    id: "hexatonic",
    category: "数学的な進行",
    name: "PLPLPL（六音音階サイクル）",
    description: "P と L を交互に。長三度方向の帯を進み、トーラス上で一周して戻る。6 つの三和音が 6 音（六音音階）だけを使う。",
    build: (k) =>
      applyNeoRiemannPath(makeChord(k, "maj"), "PLPLPL").map((c, i) => ({
        chord: c,
        label: i === 0 ? c.name : `${"PLPLPL"[i - 1]}→${c.name}`,
        func: null,
      })),
  },
  {
    id: "lr-chain",
    category: "数学的な進行",
    name: "LR チェーン（五度圏）",
    description: "L と R を交互に。長三和音が五度ずつ下がり、トネッツ上で直線の帯を進む。",
    build: (k) =>
      applyNeoRiemannPath(makeChord(k, "maj"), "RLRLRLRL").map((c, i) => ({
        chord: c,
        label: i === 0 ? c.name : `${"RLRLRLRL"[i - 1]}→${c.name}`,
        func: null,
      })),
  },
];

/** ローマ数字だけで書けるプリセット */
function roman(id: string, category: PresetCategory, name: string, tokens: string, description: string): ProgressionPreset {
  return { id, category, name, description, build: (k) => romanProgression(tokens, k) };
}

PRESETS_MUT.push(
  // ---------------------------------------------------------------- J-POP
  roman("oudou", "J-POP", "王道進行 IVM7–V7–iii7–vi", "IVM7 V7 iii7 vi",
    "J-POP で特に多い進行。IV から始まり、I ではなく短三和音の vi に着地するので、終わりきらない切なさが残る。四和音どうしは 2〜3 音を共有し、声部はほとんど動かない。"),
  roman("marusa", "J-POP", "丸サ進行 IVM7–III7–vi7–v7–I7", "IVM7 III7 vi7 v7 I7",
    "IVM7–III7–vi7 に、次の IV へ戻るための v7–I7 をつないでループする。III7 は vi の属七（セカンダリー・ドミナント）で、調の外の音（C 調なら G♯）が一瞬だけ現れる。"),
  roman("komuro", "J-POP", "小室進行 vi–IV–V–I", "vi IV V I",
    "短三和音 vi から始まり I に解決する。I–V–vi–IV と同じ 4 つの和音の並べ替えで、始まりの和音が変わるだけで明暗の印象が変わる。"),
  roman("1625", "J-POP", "イチロクニーゴー I–vi–ii–V", "I vi ii V",
    "根音が 1 → 6 → 2 → 5 と五度ずつ下がって I に戻る循環。純正律で共通音を保って鳴らすと、1 周で 81/80（約 21.5¢）下がる（深掘り「純正の和声」）。"),
  roman("fifties", "J-POP", "50 年代進行 I–vi–IV–V", "I vi IV V",
    "ドゥーワップから続く定番。vi → IV は共通音 2 つ（トネッツで隣の三角形）、IV → V は共通音 0（離れた三角形）で、ここで動きが生まれる。"),
  roman("ascend", "J-POP", "上昇する IV–V–vi（サビ前）", "IV V vi vi IV V I",
    "サビ前の盛り上げに多い形。ベースが 4 → 5 → 6 と音階を上り、二度目は I まで届いて解決する。"),

  // ---------------------------------------------------------------- ジャズ
  roman("minor-251", "ジャズ", "マイナー ii–V–i（iiø7–V7–i）", "iiø7 V7 i",
    "短調の ii–V–i。ii は半減七（m7♭5）、V7 は和声的短音階の導音を含み、短三和音の i へ強く解決する。"),
  roman("tritone-sub", "ジャズ", "裏コード ii7–♭II7–IM7", "ii7 bII7 IM7",
    "V7（G7）を三全音離れた D♭7 に置き換える。G7 と D♭7 は 3 度と 7 度（B と F）を共有する。Z₁₂ で 6 回転しても動かない部分 {5, 11} が、和音の機能を運ぶ。"),
  roman("backdoor", "ジャズ", "バックドア iv7–♭VII7–IM7", "iv7 bVII7 IM7",
    "V7 を通らずに、全音下の ♭VII7 から I へ戻るもう一つの終止。ii–V–I とは五度圏の反対側から近づく。"),
  roman("autumn", "ジャズ", "五度圏を下る（枯葉型）", "ii7 V7 IM7 IVM7 viiø7 III7 vi",
    "根音が D → G → C → F → B → E → A と五度ずつ 6 歩下る（長調の音だけで作る五度圏）。前半は長調の ii–V–I、後半は相対短調 vi への ii–V–i。"),
  roman("blues", "ジャズ", "12 小節ブルース", "I7 IV7 I7 I7 IV7 IV7 I7 I7 V7 IV7 I7 V7",
    "すべてが属七の和音。機能和声の規則では解決すべき属七が、解決しないまま主和音として響く。自然七度 7/4 で純正に合わせると唸りがほぼ消える。"),
  roman("rhythm-bridge", "ジャズ", "リズム・チェンジのブリッジ III7–VI7–II7–V7", "III7 VI7 II7 V7",
    "属七が五度ずつ連鎖する（E7 → A7 → D7 → G7）。どの和音も次の和音の V7 になっていて、最後の V7 が I へ渡す。"),

  // ---------------------------------------------------------------- クラシック・民謡
  roman("minor-basic", "クラシック・民謡", "短調の基本 i–iv–V7–i", "i iv V7 i",
    "演歌などでもおなじみの短調の終止。V7 は和声的短音階の導音（C 調なら B）を含み、半音上の i の根音へ引き寄せられる。"),
  roman("picardy", "クラシック・民謡", "ピカルディの三度 i–iv–V7–I", "i iv V7 I",
    "短調の曲を長三和音で終える、ルネサンス以来の技法。最後の和音で 3 度だけが半音上がる（ネオ・リーマン変換 P）。"),
  roman("andalusian", "クラシック・民謡", "アンダルシア終止 i–♭VII–♭VI–V", "i bVII bVI V",
    "フラメンコでおなじみ。根音が 4 度ぶん全音・全音・半音と下り、最後だけ長三和音の V（和声的短音階）で止まって、i へ戻りたくなる。"),
  roman("mixolydian", "クラシック・民謡", "ミクソリディア I–♭VII–IV–I", "I bVII IV I",
    "ケルト民謡やロックで多い響き。♭VII は長調の外の音（C 調なら B♭）を使う＝ミクソリディア旋法。導音が無いので、V–I より穏やかに戻る。"),
  roman("dorian", "クラシック・民謡", "ドリア旋法の揺れ i–IV", "i IV i IV",
    "短三和音 i と長三和音 IV の往復。IV の 3 度（ドリア旋法の第 6 音）が、短調に明るさを差す。英国民謡などに多い響き。"),
  roman("neapolitan", "クラシック・民謡", "ナポリの六 iv–♭II–V7–i", "iv bII V7 i",
    "短調で V の前に、半音上の長三和音 ♭II（ナポリの和音）を置く。♭II → V は根音が三全音動く大きな跳躍。"),

  // ---------------------------------------------------------------- 数学的な進行
  roman("dominant-cycle", "数学的な進行", "属七で五度圏を一周（12 和音）", "I7 IV7 bVII7 bIII7 bVI7 bII7 bV7 VII7 III7 VI7 II7 V7",
    "根音が 4 度ずつ（＝ 5 半音）進み、12 個の根音すべてを 1 回ずつ通って戻る。5 と 12 は互いに素なので、x ↦ x + 5 は Z₁₂ を一巡する。"),
);

/** カテゴリ順（定番 → J-POP → ジャズ → クラシック・民謡 → 数学的な進行）に並べる */
export const PRESETS: readonly ProgressionPreset[] = [...PRESETS_MUT].sort((a, b) => PRESET_CATEGORIES.indexOf(a.category) - PRESET_CATEGORIES.indexOf(b.category));

export function preset(id: string): ProgressionPreset {
  const p = PRESETS.find((x) => x.id === id);
  if (!p) throw new Error(`unknown preset ${id}`);
  return p;
}
