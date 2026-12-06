/**
 * 学ぶ — 章ごとのガイド。物理 → 素材 → 文法 の 3 層を下から積む（章立ては packages/ui の CHAPTERS）。
 * 各章は共通テンプレート：問い → 地図（▶ で鳴らす音と同期する可視化） → 触る（選択肢 1 つ） → 答え合わせ → 深掘り。
 */
import {
  cents,
  chordDissonance,
  degreeToMidi,
  FIFTH_CENTS,
  freqToPc,
  midiToFreq,
  mod12,
  parseRoman,
  primeExponents,
  PYTHAGOREAN_COMMA_CENTS,
  scaleSteps,
  simplestRatio,
  stackFifths,
  stackedScaleCents,
  ratioCents,
  REFERENCE_RATIOS,
  TEMPERAMENTS,
  TETRACHORD_INNER,
  WORLD_SCALES,
  type HarmonicFunction,
} from "@harmonia/theory";
import { AudioEngine, leadVoices, Sequencer, soundControls } from "@harmonia/audio";
import {
  CHAPTERS,
  createCanvas,
  createShell,
  FUNC_COLORS,
  h,
  lessonLayout,
  type Quiz,
  loop,
  pcColor,
  pcColorContinuous,
  playButton,
} from "@harmonia/ui";

interface Item {
  freqs: number[];
  label: string;
  beats?: number;
  func?: HarmonicFunction | null;
}
type Draw = "waves" | "ratios" | "tension" | "fifths" | "scale" | "temperament" | "lattice" | "roll";
interface Variant {
  label: string;
  seq: () => Item[];
  secondsPerBeat?: number;
  draw?: Draw;
  /** 波形の表示幅（秒） */
  window?: number;
  /** fifths：何回積むか / scale：WORLD_SCALES の添字 */
  n?: number;
  /** lattice：和音の整数比（最低音から） */
  ratios?: number[];
}
interface Content {
  quiz?: Quiz;
  lead: string;
  touchLabel: string;
  answer: string;
  mapCaption: string;
  draw: Draw;
  window?: number;
  secondsPerBeat: number;
  variants: Variant[];
}

const C4 = midiToFreq(60);
const tet = (m: number) => midiToFreq(m);
const centsUp = (base: number, c: number) => base * 2 ** (c / 1200);

function romanSeq(tokens: string): Item[] {
  let prev: number[] | null = null;
  return tokens.split(" ").map((r) => {
    const c = parseRoman(r, 0);
    const midis = leadVoices(prev, c);
    prev = midis;
    return { freqs: midis.map(tet), label: `${r} = ${c.name}`, func: c.func };
  });
}

function intervalVariant(p: number, q: number, name: string): Variant {
  return { label: `${p}:${q} ${name}`, seq: () => [{ freqs: [C4, (C4 * p) / q], label: `${p}:${q}（${name}）`, beats: 2 }] };
}

/** 五度を n 回積んだ音を下から鳴らし、最後にオクターブ上の主音 */
function fifthsVariant(n: number, label: string): Variant {
  return {
    label,
    n,
    seq: () => {
      if (n === 12) {
        const comma = centsUp(C4, PYTHAGOREAN_COMMA_CENTS);
        return [
          { freqs: [C4], label: "出発点 C" },
          { freqs: [comma], label: `12 回目（+${PYTHAGOREAN_COMMA_CENTS.toFixed(2)}¢）` },
          { freqs: [C4, comma], label: "2 つを同時に：うなりが出る", beats: 4 },
        ];
      }
      const cs = stackedScaleCents(n);
      return [...cs.map((c) => ({ freqs: [centsUp(C4, c)], label: `${Math.round(c)}¢` })), { freqs: [C4 * 2], label: "1200¢（オクターブ）" }];
    },
  };
}

const MOTIF = [0, 1, 2, 4, 3, 2, 1, 0];
function scaleVariant(i: number): Variant {
  const s = WORLD_SCALES[i]!;
  return {
    label: s.name,
    n: i,
    seq: () => {
      const n = s.degrees.length;
      const up = [...Array(n + 1).keys()].map((d) => ({ freqs: [tet(degreeToMidi(d, 0, s.degrees, 60))], label: `${s.name}：音階`, beats: 0.5 }));
      const mel = MOTIF.map((d, k) => ({ freqs: [tet(degreeToMidi(d, 0, s.degrees, 60))], label: `${s.name}：同じ度数の旋律`, beats: k === MOTIF.length - 1 ? 2 : 0.75 }));
      return [...up, ...mel];
    },
  };
}

function chordVariant(label: string, ratios: number[], base: number, name: string): Variant {
  return { label, ratios, draw: "lattice", window: 0.045, seq: () => [{ freqs: ratios.map((r) => (base * r) / ratios[0]!), label: `${name}  ${ratios.join(":")}`, beats: 3 }] };
}

/** 音律の音を下から鳴らし、最後に主音と「5:4 に最も近い音」を同時に */
function temperamentVariant(i: number): Variant {
  const t = TEMPERAMENTS[i]!;
  return {
    label: t.name,
    n: i,
    draw: "temperament",
    secondsPerBeat: t.cents.length > 7 ? 0.32 : 0.45,
    seq: () => {
      const up = [...t.cents, 1200].map((c) => ({ freqs: [centsUp(C4, c)], label: `${t.name}：${Math.round(c)}¢` }));
      const third = t.cents.reduce((b, c) => (Math.abs(c - 386.3) < Math.abs(b - 386.3) ? c : b), t.cents[0]!);
      const tail =
        Math.abs(third - 386.3) < 60
          ? [{ freqs: [C4, centsUp(C4, third)], label: `主音と ${Math.round(third)}¢（純正 5:4 は 386¢）`, beats: 4 }]
          : [{ freqs: [C4, centsUp(C4, t.cents[Math.min(2, t.cents.length - 1)]!)], label: `主音と 3 番目の音（${Math.round(t.cents[Math.min(2, t.cents.length - 1)]!)}¢）`, beats: 4 }];
      return [...up, ...tail];
    },
  };
}

/** 8 章：同じ旋律（五音音階、4 小節 × 4 音）に 3 通りの伴奏を付ける。旋律は各ステップの最後の周波数 */
const TUNE = [64, 67, 69, 67, 69, 67, 64, 62, 60, 62, 64, 67, 62, 64, 62, 60];
function accompanied(kind: "functional" | "parallel" | "drone"): Item[] {
  const bars = ["I", "vi", "IV", "V"];
  let prev: number[] | null = null;
  const chordMidis = bars.map((r) => {
    const m = leadVoices(prev, parseRoman(r, 0)).map((x) => x - 12);
    prev = m.map((x) => x + 12);
    return m;
  });
  const items: Item[] = TUNE.map((m, i) => {
    const bar = Math.floor(i / 4);
    let acc: number[];
    let label: string;
    if (kind === "functional") {
      acc = chordMidis[bar]!;
      label = `${bars[bar]}（${parseRoman(bars[bar]!, 0).name}）`;
    } else if (kind === "parallel") {
      acc = [m - 19, m - 12];
      label = "旋律の 5 度下とオクターブ下を平行に";
    } else {
      acc = [36, 43];
      label = "C と G を鳴らし続ける";
    }
    return { freqs: [...acc.map(tet), tet(m)], label, beats: i === TUNE.length - 1 ? 1 : 0.5 };
  });
  if (kind === "functional") {
    items[items.length - 1] = { ...items[items.length - 1]!, beats: 0.5 };
    items.push({ freqs: [...closeChord("I").map((x) => tet(x - 12)), tet(60)], label: "I（C）で解決", beats: 1.5 });
  }
  return items;
}
function closeChord(r: string): number[] {
  return leadVoices(null, parseRoman(r, 0));
}

const CONTENT: Record<string, Content> = {
  prologue: {
    quiz: { q: "4 組のうち、濁るのはどれ？", options: ["12 と 6", "12 と 8", "12 と 9", "9 と 8"], correct: 3, why: "9:8 だけ比の数が大きい。" },
    lead:
      "伝説によれば、ピタゴラスは鍛冶屋の前を通りかかり、4 本のハンマーの音のうち、ある組は美しく響き、ある組は濁ることに気づいた。重さは <b>12・9・8・6</b>。どの組が澄み、どの組が濁るか、予想してから ▶ で聴いてほしい。",
    touchLabel: "ハンマーの組",
    mapCaption: "上段：各ハンマーの波形（色は音名）。下段（白）：重ねた波形。金の縦線は「波形がくり返す周期」。",
    draw: "waves",
    window: 0.03,
    secondsPerBeat: 2,
    variants: [
      { label: "4 組を順に", seq: () => ([[12, 6], [12, 8], [12, 9], [9, 8]] as const).map(([a, b]) => ({ freqs: [(C4 * 12) / a, (C4 * 12) / b], label: `ハンマー ${a} と ${b} → ${a / gcd(a, b)}:${b / gcd(a, b)}` })) },
      ...([[12, 6, "オクターブ"], [12, 8, "完全五度"], [12, 9, "完全四度"], [9, 8, "全音"]] as const).map(([a, b, name]) => ({
        label: `${a} と ${b}`,
        seq: () => [{ freqs: [(C4 * 12) / a, (C4 * 12) / b], label: `${a}:${b} = ${a / gcd(a, b)}:${b / gcd(a, b)}（${name}）`, beats: 2 }],
      })),
    ],
    answer:
      "12:6 = <b>2:1（オクターブ）</b>、12:8 = <b>3:2（完全五度）</b>、12:9 = <b>4:3（完全四度）</b> が澄み、9:8（全音）だけが濁る。比が単純なほど、重ねた波形が短い周期でくり返す。<br>" +
      "ただし伝説は <b>物理的には誤り</b>。ハンマーの音の高さは重さに比例しない。16 世紀末、ヴィンチェンツォ・ガリレイは、弦に吊るす重りで同じ音程を作るには比を 2 乗しなければならないことを示した。それでも「響きの良さは数の比で書ける」という直感は正しかった。",
  },
  c1: {
    quiz: { q: "C4（261.6 Hz）の 1 オクターブ上は何 Hz？", options: ["392.4", "523.3", "784.9"], correct: 1, why: "オクターブは ×2。" },
    lead: "C3 → C4 → C5 と鳴らす。周波数は 130.8 → 261.6 → 523.3 Hz。耳にはどう聞こえるか。",
    touchLabel: "鳴らす音",
    mapCaption: "波形の表示幅は 20 ms。高い音ほど同じ幅に多くの山が入る。",
    draw: "waves",
    window: 0.02,
    secondsPerBeat: 1.2,
    variants: [
      { label: "C3 → C4 → C5", seq: () => [48, 60, 72].map((m, i) => ({ freqs: [tet(m)], label: `${["C3", "C4", "C5"][i]}  ${tet(m).toFixed(1)} Hz` })) },
      { label: "C4 と C5 を同時に", seq: () => [{ freqs: [tet(60), tet(72)], label: "2:1 — ほぼ 1 つの音に溶ける", beats: 3 }] },
    ],
    answer:
      "周波数は <b>2 倍ずつ</b> 増えるのに、耳には <b>等間隔</b> に上がって聞こえる。だから音高は周波数の <b>対数</b> log₂ f で測るのが自然。<br>" +
      "2 倍（オクターブ）違う音は同時に鳴らすとほぼ溶け合い、世界中の多くの音楽で「同じ音名」として扱われる。整数部分がオクターブ、小数部分が音名 —— 音名は <b>円</b> の上に住む。",
  },
  c2: {
    quiz: { q: "オクターブ以外で、いちばん澄むのは？", options: ["3:2", "5:4", "45:32", "16:15"], correct: 0, why: "数がいちばん小さい比。" },
    lead: "C4 に 2 音目を重ねる。どれが澄み、どれが濁るか。比の数字を見て予想してから ▶。",
    touchLabel: "2 音目の比",
    mapCaption: "下段（白）が重ねた波形。比が単純なら金の縦線（くり返しの周期）が短い間隔で並ぶ。",
    draw: "waves",
    window: 0.03,
    secondsPerBeat: 1.8,
    variants: [
      { label: "順に比べる", seq: () => ([[2, 1], [3, 2], [4, 3], [5, 4], [45, 32], [16, 15]] as const).map(([p, q]) => ({ freqs: [C4, (C4 * p) / q], label: `${p}:${q}` })) },
      intervalVariant(3, 2, "完全五度"),
      intervalVariant(4, 3, "完全四度"),
      intervalVariant(5, 4, "長三度"),
      intervalVariant(45, 32, "増四度"),
      intervalVariant(16, 15, "短二度"),
    ],
    answer:
      "2:1・3:2・4:3 がいちばん澄み、5:4 がそれに次ぎ、45:32 と 16:15 は濁る。<b>比が単純なほど協和</b>する。<br>" +
      "理由は 2 つの見方ができる。① 重ねた波形が短い周期でくり返す（3:2 なら C4 の 2 周期）。② 楽器の音は f, 2f, 3f … の <b>倍音</b> を含み、単純な比ほど倍音どうしがぴったり重なって、近すぎてぶつかる（唸る）組が少ない。<br>" +
      "② は音色に依存する。鉄琴やガムランの金属打楽器のように倍音が整数倍でない楽器では、澄む比そのものが動く（深掘り：倍音スペクトルで音色を変える）。",
  },
  c3: {
    quiz: { q: "五度を 4 回積むと、出発点を含めて何音？", options: ["4 音", "5 音", "7 音", "12 音"], correct: 1, why: "出発点 ＋ 4 回 ＝ 5 音（五声）。" },
    lead:
      "いちばん澄む 3:2 だけで音を作る。C に 3/2 を掛け、2 を超えたら半分にする（オクターブ内に折り返す）。古代中国の <b>三分損益法</b>（弦の長さを 1/3 減らす・1/3 増やすを交互に）も、ピタゴラスの音律も、この同じ手続き。何回積むと何が起きるか。",
    touchLabel: "五度を積む回数",
    mapCaption: "円 = 1 オクターブ（1200 セント）。点は積んだ音、線は積んだ順。薄い目盛りは 12 等分の位置。",
    draw: "fifths",
    secondsPerBeat: 0.55,
    variants: [fifthsVariant(4, "4 回 → 5 音"), fifthsVariant(6, "6 回 → 7 音"), fifthsVariant(11, "11 回 → 12 音"), fifthsVariant(12, "12 回目")],
    answer:
      "<b>4 回で 5 音</b>：ド・レ・ミ・ソ・ラ。中国では <b>宮・商・角・徴・羽</b> の五声と呼び、日本のヨナ抜き音階と同じ並び。間隔は全音と短三度だけで、半音が無い。<br>" +
      "<b>6 回で 7 音</b>：全音 5 つと半音 2 つ。西洋の全音階の骨組み。<br>" +
      `<b>11 回で 12 音</b>。そして <b>12 回目は出発点に戻らない</b>。(3/2)¹² ÷ 2⁷ ≈ 1.0136、つまり ${PYTHAGOREAN_COMMA_CENTS.toFixed(2)} セント高い（ピタゴラス・コンマ）。` +
      "5 音・7 音・12 音で区切りが良いのは、そこで隙間の大きさが 2 種類にそろうから。円は閉じない —— どこかで妥協が要る。",
  },
  c4: {
    quiz: { q: "12 平均律で、純正からいちばんずれるのは？", options: ["完全五度 3:2", "長三度 5:4", "オクターブ 2:1"], correct: 1, why: "長三度は約 14¢ 広い。五度は 2¢、オクターブは 0¢。" },
    lead: `12 回積んでも ${PYTHAGOREAN_COMMA_CENTS.toFixed(1)} セントのずれが残る。このずれをどこに押し付けるか、あるいは 12 に切ること自体をやめるか —— その答えが <b>音律</b>。世界の音律を同じ円の上に並べて聴く。`,
    touchLabel: "音律",
    mapCaption:
      "円 = 1 オクターブ（1200 セント）。色の点 = その音律の音、外側の金の点 = 単純な比（5:4、3:2、7:4 …）。12 平均律も、ほかと同じ書式の 1 つとして描く。",
    draw: "ratios",
    secondsPerBeat: 2.2,
    variants: [
      {
        label: "長三度：純正 5:4 と平均律",
        seq: () => [
          { freqs: [C4, C4 * 1.25], label: "純正 5:4" },
          { freqs: [C4, tet(64)], label: "平均律 2^(4/12)" },
          { freqs: [C4, C4 * 1.25], label: "純正 5:4" },
          { freqs: [C4, tet(64)], label: "平均律 2^(4/12)" },
        ],
      },
      ...TEMPERAMENTS.map((_, i) => temperamentVariant(i)),
    ],
    answer:
      "答えは大きく 4 つに分かれる。<br>" +
      "① <b>五度を積んで、ずれを 1 か所に寄せる</b>：三分損益法の十二律、ピタゴラス音律。最後の五度だけが濁る（ウルフ）。<br>" +
      "② <b>ずれを均等に配る</b>：12 平均律。五度は 2¢ 狭いだけだが、長三度が 14¢ 広くうねる。正確な計算は明の <b>朱載堉</b>（『律学新説』1584 年）と、ほぼ同じ頃のヨーロッパで別々に行われた。中全音律は逆に、長三度 5:4 を守るために五度を狭める。<br>" +
      "③ <b>5 の比を入れる</b>：純正律。I・IV・V は 4:5:6 で澄むが、D–A の五度が 40:27 で濁る（深掘り「純正の和声」）。インドの音楽はドローンに対して各音を純正な比で取る。<br>" +
      "④ <b>12 に切らない</b>：ガムランのスレンドロは 5 つのほぼ等しい間隔。アラブ音楽のマカームは半音と全音のあいだの中立音程を使う。どちらも 12 平均律の鍵盤では弾けない。<br>" +
      "どれが正しいかではなく、何を澄ませ、何を諦めるかの選択。※スレンドロ・マカーム・ラーガの数値は理想化した一例で、実際の音高は楽団・地域・奏者で異なる。",
  },
  c5: {
    quiz: { q: "琉球音階で、四度の枠の中の音は下から何半音？", options: ["1", "2", "3", "4"], correct: 3, why: "ド・ミ・ファ：ドから 4 半音のミ。" },
    lead:
      "オクターブを切っても、全部の音を使う歌はほとんどない。<b>どの音を選ぶか</b> が音階。同じ「度数の旋律」を、音階だけ取り替えて鳴らす。どこの土地の歌に聞こえるか。",
    touchLabel: "音階（主音はすべて C）",
    mapCaption: "円：12 角形の上で、選んだ音が多角形になる。帯：隣り合う音の間隔。日本の 4 音階は、完全四度の枠（太線）と中の 1 音で描く。",
    draw: "scale",
    secondsPerBeat: 0.42,
    variants: WORLD_SCALES.map((_, i) => scaleVariant(i)),
    answer:
      "日本の 4 つの音階は、<b>完全四度（4:3）の枠の中に音を 1 つ置いた形（テトラコルド）を 2 つ並べたもの</b> として整理できる（小泉文夫の理論）。中の音が枠の下から 1・2・3・4 半音上で、<b>都節・律・民謡・琉球</b>。枠は共通で、変わるのは 1 か所だけ。<br>" +
      "中国の五声と比べると、民謡音階は五声の羽調と、律音階は徴調と <b>同じ 5 音の並び</b>。違うのはどの音を主音（落ち着く音）にするか。<br>" +
      "どの音階も、2 章の澄んだ比 —— 五度 3:2 と四度 4:3 —— を骨組みに持つ。物理が素材の選び方を縛っている。※音階名は理論上のモデルで、実際の演奏の音高は揺れる。",
  },
  c6: {
    quiz: { q: "格子の上で、4:5:6 と 10:12:15 の形の関係は？", options: ["同じ形・同じ向き", "鏡像（裏返し）", "まったく違う形"], correct: 1, why: "長三和音と短三和音は裏返しの三角形。" },
    lead: "選んだ音を <b>同時に</b> 鳴らす。世界の答えは三和音だけではない。それぞれ、どんな響きか予想してから ▶。",
    touchLabel: "重ね方",
    mapCaption:
      "左：比の格子。右へ ×3/2（五度）、右上へ ×5/4（長三度）、点線の奥へ ×7/4（自然七度）。和音は格子の上の形になる。右：重ねた波形と、くり返しの周期（金の縦線）。",
    draw: "waves",
    window: 0.04,
    secondsPerBeat: 1,
    variants: [
      chordVariant("平行五度 2:3", [2, 3], C4 / 2, "オルガヌム（中世ヨーロッパ）"),
      chordVariant("四度の積み重ね 9:12:16", [9, 12, 16], tet(57), "四度堆積（近代・ジャズ）"),
      chordVariant("長三和音 4:5:6", [4, 5, 6], C4, "長三和音"),
      chordVariant("短三和音 10:12:15", [10, 12, 15], C4, "短三和音"),
      chordVariant("自然七度 4:5:6:7", [4, 5, 6, 7], C4 / 2, "属七の純正形（バーバーショップ）"),
      // 笙の合竹（雅楽）。構成音は Momii (2020) の本文による：行 = A5-B5-D6-E6-F♯6、十（双調）= G5-A5-B5-D6-E6。
      // 比は五度の鎖（ピタゴラス）として書いた理想化。実際の笙の調律とは異なりうる。
      chordVariant("笙の合竹「行」 48:54:64:72:81", [48, 54, 64, 72, 81], 880, "笙の合竹・行"),
      chordVariant("笙の合竹「十」 64:72:81:96:108", [64, 72, 81, 96, 108], 783.99, "笙の合竹・十"),
      {
        label: "ドローン＋旋律",
        window: 0.02,
        draw: "waves",
        seq: () =>
          [0, 2, 4, 7, 9, 7, 4, 2, 0].map((s, i) => ({
            freqs: [tet(48), tet(55), tet(72 + s)],
            label: "C と G を鳴らし続け、その上で歌う（インド、バグパイプ）",
            beats: i === 8 ? 2.5 : 0.6,
          })),
      },
    ],
    answer:
      "<b>2:3</b> はもっとも単純で、空虚なほど澄む。中世ヨーロッパの最初期の多声音楽（オルガヌム）は旋律を 5 度や 4 度で平行に重ねた。<br>" +
      "<b>4:5:6</b> は 3 つの音に共通の「仮想の基音」f/4 があり、短い周期で溶け合う。三和音は「5 の比を使う」と決めた文化の選択で、10:12:15 の短三和音は周期が長い分だけ陰る。<br>" +
      "<b>4:5:6:7</b> の 7 は 12 平均律に無い音（約 31 セント低い）。<b>9:12:16</b> は 4:3 を 2 回重ねた響きで、明暗がはっきりしない。<br>" +
      "<b>格子で見ると</b>：2:3 は右へ 1 歩の線分、4:5:6 は上向きの三角形、10:12:15 はその鏡像の下向きの三角形（長と短は格子の上で裏返し）、9:12:16 は左へ一直線、4:5:6:7 は 3 と 5 の平面を抜けて奥（7 の方向）へ伸びる。<br>" +
      "<b>笙の合竹</b>（雅楽）は 5〜6 音を同時に鳴らす房。「行」も「十」も格子の上では <b>五度の鎖の一直線</b> —— 3 章で五度を 4 回積んで作った五声を、旋律ではなく和音として一度に鳴らしたもの。2 度（A–B、D–E）を含むのに濁りより光の帯のように聞こえるのは、すべての音が 3:2 の連鎖でつながっているから（比は五度の鎖として理想化。構成音は Momii 2020 による。合竹の数は資料により 10〜11 種）。<br>" +
      "<b>ドローン</b> は和音を動かさず、1 つの響きの上で旋律が緊張と解放を作る。中国・日本・アラブ・インドの伝統音楽の多くは、和音の連なりより、旋律の重なり（支声）やドローンを重視する。",
  },
  c7: {
    quiz: { q: "I–IV–V7–I で、不協和度がいちばん高いのは？", options: ["I", "IV", "V7"], correct: 2, why: "4 音で、ぶつかる倍音が多い。" },
    lead:
      "5 章の長音階の各音の上に、音階の音だけで 3 度ずつ重ねると 7 つの三和音ができる。ローマ数字 I〜vii は「主音から何番目か」のあだ名（大文字 = 長、小文字 = 短）。和音を <b>つなぐ</b> と何が起きるか。",
    touchLabel: "聴く進行",
    mapCaption: "棒の高さ = 倍音どうしの唸りから計算した不協和度（倍音列の音色）。色は機能：緑 T（トニック）、青 S（サブドミナント）、赤 D（ドミナント）。",
    draw: "tension",
    secondsPerBeat: 1.6,
    variants: [
      { label: "調の 7 つの和音", seq: () => romanSeq("I ii iii IV V vi vii°"), secondsPerBeat: 1.1 },
      { label: "緊張の山と谷 I–IV–V7–I", seq: () => romanSeq("I IV V7 I") },
      { label: "短い経路 I–vi–IV–V–I", seq: () => romanSeq("I vi IV V I"), draw: "waves", window: 0.03, secondsPerBeat: 1.5 },
    ],
    answer:
      "V7（ドミナント）で不協和度が山になり、I（トニック）で谷に落ちる。「解決した」と感じるのは、この <b>緊張の解放</b>。<br>" +
      "C → Am → F → G → C では、隣り合う和音が 2 音を共有し、残りの音も半音か全音しか動かない（声部連結）。トネッツでは隣の三角形へ、和音空間では短い移動になる。良い進行は、空間を <b>少ない移動</b> で巡る経路。<br>" +
      "ただし、これは西洋の長調・短調の文法。沖縄の唄やブルース、旋法の音楽には、この「機能」だけでは説明できない響きがある（→ 8 章「別の文法」）。",
  },
  c8: {
    quiz: { q: "3 つの伴奏のうち、不協和度の線がいちばん平らなのは？", options: ["動く（機能和声）", "平行", "止まる（ドローン）"], correct: 1, why: "和音が旋律と同じ形のまま動くから。" },
    lead:
      "7 章の「機能」は、和音が動いて緊張と解放を作る文法だった。でも世界には、和音を旋律と一緒に平行に動かす文法も、和音をまったく動かさない文法もある。同じ旋律（五音音階）に 3 通りの伴奏を付けて聴く。",
    touchLabel: "伴奏の文法",
    mapCaption: "横 = 時間、縦 = 音高。明るい棒が旋律、薄い棒が伴奏。下の線は各瞬間の不協和度（倍音の唸り）。",
    draw: "roll",
    secondsPerBeat: 0.75,
    variants: [
      { label: "動く：機能和声 I–vi–IV–V–I", seq: () => accompanied("functional") },
      { label: "平行：旋律に 5 度とオクターブを重ねる", seq: () => accompanied("parallel") },
      { label: "止まる：ドローン", seq: () => accompanied("drone") },
    ],
    answer:
      "<b>動く（機能和声）</b>：和音が小節ごとに入れ替わり、V で緊張が高まって I で解決する。旋律の同じ音でも、下の和音しだいで安定にも不安定にも聞こえる。<br>" +
      "<b>平行</b>：和音は旋律の影のように同じ形のまま動く。不協和度の線はほぼ平らで、「どこへ向かうか」という引力が無い。代わりに響きが太くなる。中世のオルガヌムや、近代の作曲家（ドビュッシーなど）が好んだ書き方。<br>" +
      "<b>止まる（ドローン）</b>：和音は 1 つのまま。緊張と解放は、旋律がドローンに対して澄む音（C・G）と、ずれる音（D・A など）を行き来することで生まれる。インド音楽のタンプーラ、スコットランドのバグパイプ。<br>" +
      "ブルースのように、主和音にまで属七（I7）を使い「解決しない緊張」を色として楽しむ文法もある。和声は物理で決まるのではなく、どの緊張を求めるかという文化の選択 —— 物理（1〜2 章）と素材（3〜5 章）の上に、それぞれの文法が立っている。",
  },
};

function gcd(a: number, b: number): number {
  while (b) [a, b] = [b, a % b];
  return a;
}

// ------------------------------------------------------------------ UI
const engine = new AudioEngine<{ label: string; idx: number; func?: HarmonicFunction | null }>();
const seq = new Sequencer(engine);
const shell = createShell({ title: "学ぶ", subtitle: "物理 → 素材 → 文法。世界の響きを下から積む", current: "learn" });

const READY = CHAPTERS.filter((c) => c.ready && CONTENT[c.id]);
let chapterId = READY[0]!.id;
let variantIdx = 0;

const play = playButton(async (on) => {
  await engine.start();
  if (on) startVariant();
  else seq.stop();
});
seq.onEnd = () => play.set(false);
const chips = h("div", { class: "hl-steps" });
shell.toolbar.append(play.el, chips, soundControls());
READY.forEach((c) => {
  const b = h("button", { class: "hl-step", type: "button", "data-id": c.id }, c.no);
  b.title = c.title;
  b.addEventListener("click", () => go(c.id));
  chips.append(b);
});

const lesson = lessonLayout(shell.main);
lesson.onNavigate = (id) => {
  go(id);
  window.scrollTo({ top: 0, behavior: "smooth" });
};
const NARROW = window.innerWidth < 560;
const view = createCanvas(lesson.map, NARROW ? { aspect: 1.2, maxHeight: 560 } : { aspect: 0.42, maxHeight: 380 });

/** 円（左 or 上）と帯（右 or 下）の配置。狭い画面では縦に積む */
function split(H: number, W: number) {
  if (W < 560) {
    const r = Math.min(H * 0.22, W * 0.32);
    const cy = 56 + r + 24;
    const y = cy + r + 90;
    return { cx: W / 2, cy, r, x0: 16, x1: W - 16, y, top: y - 40 };
  }
  const r = Math.min(H * 0.34, W * 0.28);
  return { cx: W * 0.28, cy: H * 0.56, r, x0: W * 0.56, x1: W - 20, y: H * 0.5, top: H * 0.2 };
}

const content = () => CONTENT[chapterId]!;
const variant = () => content().variants[variantIdx]!;
const drawOf = () => variant().draw ?? content().draw;

function go(id: string) {
  if (!CONTENT[id]) id = READY[0]!.id;
  chapterId = id;
  const meta = CHAPTERS.find((c) => c.id === id)!;
  const c = content();
  lesson.show(meta, { lead: c.lead, touchLabel: c.touchLabel, answer: c.answer, mapCaption: c.mapCaption, quiz: c.quiz });
  chips.querySelectorAll<HTMLElement>(".hl-step").forEach((el) => el.classList.toggle("active", el.dataset.id === id));
  history.replaceState(null, "", `#${id}`);
  selectVariant(0);
}

function selectVariant(i: number) {
  variantIdx = i;
  const c = content();
  lesson.touch.replaceChildren(
    ...c.variants.map((v, k) => {
      const b = h("button", { class: `hl-step${k === i ? " active" : ""}`, type: "button" }, v.label);
      b.addEventListener("click", () => {
        selectVariant(k);
        if (!play.el.classList.contains("playing")) play.el.click();
      });
      return b;
    }),
  );
  if (seq.playing) startVariant();
}

function startVariant() {
  const v = variant();
  seq.loop = false;
  seq.glide = chapterId === "c7" ? 0.1 : 0.03;
  seq.secondsPerBeat = v.secondsPerBeat ?? content().secondsPerBeat;
  seq.setSteps(v.seq().map((x, i) => ({ freqs: x.freqs, beats: x.beats, meta: { label: x.label, idx: i, func: x.func } })));
  seq.start(0);
  play.set(true);
}

// 旧 URL（#0〜#6 = 旧ステップ番号）を章に読み替える
const OLD_STEPS = ["prologue", "c1", "c2", "c4", "c6", "c7", "c7"];
const hash = location.hash.slice(1);
go(/^\d+$/.test(hash) ? (OLD_STEPS[Number(hash)] ?? "prologue") : hash || "prologue");

// ------------------------------------------------------------------ drawing
loop(() => {
  const st = engine.stateAt();
  const { ctx, width: W, height: H } = view;
  ctx.clearRect(0, 0, W, H);
  const items = variant().seq();
  const live = st.level > 0.01;
  const freqs = live ? st.freqs : items[0]!.freqs;
  const label = live ? (st.event?.meta?.label ?? "") : items[0]!.label;
  const active = live ? (st.event?.meta?.idx ?? -1) : -1;
  const d = drawOf();
  if (d === "waves") drawWaves(freqs, variant().window ?? content().window ?? 0.02, live ? st.level : 0.35);
  else if (d === "lattice") {
    const narrow = W < 560;
    drawLattice(variant().ratios ?? [1], narrow ? { x: 0, y: 30, w: W, h: H * 0.52 } : { x: 0, y: 30, w: W * 0.48, h: H - 40 });
    drawWaves(freqs, variant().window ?? content().window ?? 0.02, live ? st.level : 0.35, narrow ? { x: 0, y: H * 0.52, w: W, h: H * 0.48 } : { x: W * 0.5, y: 0, w: W * 0.5, h: H });
  }
  else if (d === "ratios") drawRatios(freqs);
  else if (d === "tension") drawTension(items, active);
  else if (d === "fifths") drawFifths(variant().n ?? 4, live ? freqs : []);
  else if (d === "temperament") drawTemperament(variant().n ?? 0, live ? freqs : []);
  else if (d === "roll") drawRoll(items, active);
  else drawScale(variant().n ?? 0, live ? freqs : []);
  ctx.fillStyle = "rgba(232,235,242,0.95)";
  ctx.font = "700 16px system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.fillText(label, 12, 24);
});

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

function drawWaves(freqs: number[], win: number, level: number, rect?: Rect) {
  const { ctx } = view;
  const R = rect ?? { x: 0, y: 0, w: view.width, h: view.height };
  const W = R.w;
  const H = R.h;
  ctx.save();
  ctx.translate(R.x, R.y);
  const n = Math.max(1, freqs.length);
  const laneH = (H - 50) / (n + 1.6);
  const top = 40;
  const N = Math.min(1600, Math.round(W * 1.5));
  freqs.forEach((f, i) => {
    const y0 = top + laneH * (i + 0.5);
    ctx.strokeStyle = pcColorContinuous(freqToPc(f), 0.9);
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    for (let k = 0; k <= N; k++) {
      const t = (k / N) * win;
      const y = y0 - Math.sin(2 * Math.PI * f * t) * laneH * 0.4;
      const x = (k / N) * W;
      if (k) ctx.lineTo(x, y);
      else ctx.moveTo(x, y);
    }
    ctx.stroke();
    ctx.fillStyle = pcColorContinuous(freqToPc(f), 0.9);
    ctx.font = "11px monospace";
    ctx.textAlign = "right";
    ctx.fillText(`${f.toFixed(1)} Hz`, W - 8, y0 - laneH * 0.42);
    ctx.textAlign = "left";
  });
  const yS = top + laneH * (n + 0.8);
  ctx.strokeStyle = `rgba(255,255,255,${0.5 + 0.5 * level})`;
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let k = 0; k <= N; k++) {
    const t = (k / N) * win;
    let y = 0;
    for (const f of freqs) y += Math.sin(2 * Math.PI * f * t);
    const x = (k / N) * W;
    const py = yS - (y / n) * laneH * 0.75;
    if (k) ctx.lineTo(x, py);
    else ctx.moveTo(x, py);
  }
  ctx.stroke();
  ctx.font = "11px monospace";
  if (freqs.length >= 2) {
    const f0 = Math.min(...freqs);
    const den = freqs.map((f) => simplestRatio(f / f0, 3, 64).q).reduce((a, b) => (a / gcd(a, b)) * b, 1);
    const period = den / f0;
    if (period < win * 1.01) {
      ctx.strokeStyle = "rgba(245,196,107,0.8)";
      ctx.fillStyle = "rgba(245,196,107,0.9)";
      for (let t = 0; t <= win + 1e-9; t += period) {
        const x = (t / win) * W;
        ctx.beginPath();
        ctx.moveTo(x, yS - laneH * 0.9);
        ctx.lineTo(x, yS + laneH * 0.9);
        ctx.stroke();
      }
      ctx.fillText(`くり返し周期 ${(period * 1000).toFixed(2)} ms（仮想基音 ${(1 / period).toFixed(1)} Hz）`, 12, H - 8);
    } else {
      ctx.fillStyle = "rgba(255,122,133,0.9)";
      ctx.fillText(`くり返し周期 ${(period * 1000).toFixed(1)} ms — 表示幅 ${(win * 1000).toFixed(0)} ms では戻らない`, 12, H - 8);
    }
  } else if (freqs[0]) {
    ctx.fillStyle = "rgba(139,147,167,0.9)";
    ctx.fillText(`表示幅 ${(win * 1000).toFixed(0)} ms。周期 = 1/f = ${((1 / freqs[0]) * 1000).toFixed(2)} ms`, 12, H - 8);
  }
  ctx.restore();
}

function drawRatios(freqs: number[]) {
  const { ctx, width: W, height: H } = view;
  const pad = 30;
  const xOf = (r: number) => pad + Math.log2(r) * (W - 2 * pad);
  const y = H * 0.55;
  ctx.strokeStyle = "rgba(255,255,255,0.3)";
  ctx.beginPath();
  ctx.moveTo(pad, y);
  ctx.lineTo(W - pad, y);
  ctx.stroke();
  const simple: [number, number][] = [[1, 1], [16, 15], [9, 8], [6, 5], [5, 4], [4, 3], [45, 32], [3, 2], [8, 5], [5, 3], [9, 5], [15, 8], [2, 1]];
  ctx.font = "11px monospace";
  ctx.textAlign = "center";
  for (let k = 0; k <= 12; k++) {
    const r = 2 ** (k / 12);
    const x = xOf(r);
    ctx.strokeStyle = "rgba(255,255,255,0.85)";
    ctx.beginPath();
    ctx.moveTo(x, y - 14);
    ctx.lineTo(x, y + 14);
    ctx.stroke();
    ctx.fillStyle = "rgba(232,235,242,0.85)";
    ctx.fillText(String(k), x, y + 28);
    const [p, q] = simple[k]!;
    const c = cents(2 ** (k / 12), p / q);
    ctx.fillStyle = "rgba(245,196,107,0.95)";
    ctx.beginPath();
    ctx.arc(xOf(p / q), y - 26, 4, 0, Math.PI * 2);
    ctx.fill();
    if (W > 600 || k % 2 === 0 || k === 7) ctx.fillText(`${p}:${q}`, xOf(p / q), y - 36);
    ctx.fillStyle = Math.abs(c) > 10 ? "rgba(255,122,133,0.9)" : "rgba(139,147,167,0.9)";
    ctx.fillText(`${c >= 0 ? "+" : ""}${c.toFixed(0)}¢`, x, y + 44);
  }
  ctx.textAlign = "left";
  if (freqs.length >= 2) {
    const x = xOf(freqs[1]! / freqs[0]!);
    ctx.strokeStyle = pcColor(4, 1);
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x, y - 60);
    ctx.lineTo(x, y + 60);
    ctx.stroke();
    ctx.lineWidth = 1;
  }
}

function drawTension(items: Item[], active: number) {
  const { ctx, width: W, height: H } = view;
  const vals = items.map((it) => chordDissonance(it.freqs));
  const max = Math.max(...vals) * 1.2;
  const bw = W / items.length;
  const fs = items.length > 5 ? 11 : 13;
  items.forEach((it, i) => {
    const hgt = (vals[i]! / max) * (H - 90);
    ctx.globalAlpha = i === active || active < 0 ? 1 : 0.4;
    ctx.fillStyle = it.func ? FUNC_COLORS[it.func] : "rgba(139,147,167,0.8)";
    ctx.fillRect(i * bw + bw * 0.2, H - 30 - hgt, bw * 0.6, hgt);
    ctx.globalAlpha = 1;
    ctx.fillStyle = "rgba(232,235,242,0.9)";
    ctx.font = `${fs}px system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.fillText(it.label.split(" = ")[0]!, i * bw + bw / 2, H - 12);
    ctx.fillText(vals[i]!.toFixed(2), i * bw + bw / 2, H - 36 - hgt);
  });
  ctx.textAlign = "left";
}

/** 1200 セントの円。角度 0 = 上、時計回り */
function circleGeom(cx: number, cy: number, r: number) {
  return (c: number, rr = r): [number, number] => {
    const a = (c / 1200) * Math.PI * 2 - Math.PI / 2;
    return [cx + Math.cos(a) * rr, cy + Math.sin(a) * rr];
  };
}

function drawCircleFrame(cx: number, cy: number, r: number) {
  const { ctx } = view;
  const at = circleGeom(cx, cy, r);
  ctx.strokeStyle = "rgba(255,255,255,0.18)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();
  for (let k = 0; k < 12; k++) {
    const [x0, y0] = at(k * 100, r - 5);
    const [x1, y1] = at(k * 100, r + 5);
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
  }
}

/** 3 章：五度を積んだ点と、積んだ順の線（星形） */
function drawFifths(n: number, live: number[]) {
  const { ctx, width: W, height: H } = view;
  const L = split(H, W);
  const { cx, cy, r } = L;
  const at = circleGeom(cx, cy, r);
  drawCircleFrame(cx, cy, r);
  const pts = stackFifths(n);
  ctx.strokeStyle = "rgba(245,196,107,0.55)";
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  pts.forEach((p, i) => {
    const [x, y] = at(p.cents);
    if (i) ctx.lineTo(x, y);
    else ctx.moveTo(x, y);
  });
  ctx.stroke();
  const livePc = live.map((f) => mod12(freqToPc(f)) * 100);
  pts.forEach((p) => {
    const [x, y] = at(p.cents);
    const on = livePc.some((c) => Math.abs(c - p.cents) < 2 || Math.abs(c - p.cents) > 1198);
    ctx.fillStyle = pcColorContinuous(p.cents / 100, 1);
    ctx.beginPath();
    ctx.arc(x, y, on ? 9 : 6, 0, Math.PI * 2);
    ctx.fill();
    const [tx, ty] = at(p.cents, r + 20);
    ctx.fillStyle = "rgba(232,235,242,0.85)";
    ctx.font = "11px monospace";
    ctx.textAlign = "center";
    ctx.fillText(p.step === 0 ? "0" : String(p.step), tx, ty + 4);
  });
  if (n === 12) {
    // 出発点と 12 回目のすき間を拡大して示す
    ctx.strokeStyle = "rgba(255,122,133,0.95)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy, r + 34, -Math.PI / 2, -Math.PI / 2 + (PYTHAGOREAN_COMMA_CENTS / 1200) * Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 1;
    ctx.fillStyle = "rgba(255,122,133,0.95)";
    ctx.textAlign = "left";
    const [lx, ly] = at(60, r + 40);
    ctx.fillText(`すき間 ${PYTHAGOREAN_COMMA_CENTS.toFixed(2)}¢`, lx, ly);
  }
  // 右側：音高順の間隔
  {
    const cs = stackedScaleCents(Math.min(n, 11));
    const steps = scaleSteps(cs);
    const { x0, x1, y } = L;
    ctx.textAlign = "left";
    ctx.fillStyle = "rgba(139,147,167,0.95)";
    ctx.font = "12px system-ui, sans-serif";
    ctx.fillText("隣り合う音の間隔（セント）", x0, y - 40);
    let acc = 0;
    steps.forEach((s) => {
      const a = x0 + (acc / 1200) * (x1 - x0);
      const b = x0 + ((acc + s) / 1200) * (x1 - x0);
      const big = s > 150;
      ctx.fillStyle = big ? "rgba(127,180,255,0.7)" : "rgba(245,196,107,0.8)";
      ctx.fillRect(a + 1, y - 12, b - a - 2, 24);
      ctx.fillStyle = "rgba(232,235,242,0.9)";
      ctx.font = "10px monospace";
      ctx.textAlign = "center";
      if (b - a > 22) ctx.fillText(String(Math.round(s)), (a + b) / 2, y + 30);
      acc += s;
    });
    const kinds = [...new Set(steps.map((s) => Math.round(s)))].length;
    ctx.textAlign = "left";
    ctx.font = "12px system-ui, sans-serif";
    ctx.fillStyle = "rgba(232,235,242,0.9)";
    ctx.fillText(`${cs.length} 音、間隔は ${kinds} 種類`, x0, y + 56);
  }
  ctx.textAlign = "left";
  ctx.fillStyle = "rgba(139,147,167,0.9)";
  ctx.font = "11px monospace";
  ctx.fillText(`1 回 = ×3/2（${FIFTH_CENTS.toFixed(1)}¢）。数字は何回目か`, 12, H - 8);
}

/** 5 章：12 角形の上の音階と、四度の枠 */
function drawScale(i: number, live: number[]) {
  const { ctx, width: W, height: H } = view;
  const s = WORLD_SCALES[i]!;
  const L = split(H, W);
  const { cx, cy, r } = L;
  const at = circleGeom(cx, cy, r);
  drawCircleFrame(cx, cy, r);
  const livePcs = live.map((f) => Math.round(mod12(freqToPc(f))) % 12);
  ctx.fillStyle = "rgba(245,196,107,0.12)";
  ctx.strokeStyle = "rgba(245,196,107,0.8)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  s.degrees.forEach((d, k) => {
    const [x, y] = at(d * 100);
    if (k) ctx.lineTo(x, y);
    else ctx.moveTo(x, y);
  });
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  const NAMES = ["C", "D♭", "D", "E♭", "E", "F", "G♭", "G", "A♭", "A", "B♭", "B"];
  for (let k = 0; k < 12; k++) {
    const inScale = s.degrees.includes(k);
    const [x, y] = at(k * 100);
    const on = livePcs.includes(k);
    ctx.fillStyle = inScale ? pcColor(k, 1) : "rgba(255,255,255,0.15)";
    ctx.beginPath();
    ctx.arc(x, y, on ? 10 : inScale ? 6 : 3, 0, Math.PI * 2);
    ctx.fill();
    const [tx, ty] = at(k * 100, r + 18);
    ctx.fillStyle = inScale ? "rgba(232,235,242,0.95)" : "rgba(139,147,167,0.5)";
    ctx.font = "11px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(NAMES[k]!, tx, ty + 4);
  }
  // 右（狭い画面では下）：間隔の帯（0〜12 半音）
  const { x0, x1, y } = L;
  const X = (semi: number) => x0 + (semi / 12) * (x1 - x0);
  ctx.textAlign = "left";
  ctx.font = "12px system-ui, sans-serif";
  ctx.fillStyle = "rgba(139,147,167,0.95)";
  ctx.fillText(W < 560 ? s.group : `${s.group}｜${s.note}`, x0, L.top);
  const ds = [...s.degrees, 12];
  for (let k = 0; k + 1 < ds.length; k++) {
    const a = X(ds[k]!);
    const b = X(ds[k + 1]!);
    const step = ds[k + 1]! - ds[k]!;
    ctx.fillStyle = step === 1 ? "rgba(255,122,133,0.75)" : step >= 3 ? "rgba(127,180,255,0.7)" : "rgba(245,196,107,0.75)";
    ctx.fillRect(a + 1, y - 12, b - a - 2, 24);
    ctx.fillStyle = "rgba(11,13,18,0.9)";
    ctx.font = "11px monospace";
    ctx.textAlign = "center";
    ctx.fillText(String(step), (a + b) / 2, y + 4);
  }
  if (s.tetrachord) {
    // 四度の枠 [0,5] と [7,12]、中の音
    ctx.strokeStyle = "rgba(232,235,242,0.95)";
    ctx.lineWidth = 3;
    for (const base of [0, 7]) {
      ctx.beginPath();
      ctx.moveTo(X(base), y + 30);
      ctx.lineTo(X(base), y + 40);
      ctx.lineTo(X(base + 5), y + 40);
      ctx.lineTo(X(base + 5), y + 30);
      ctx.stroke();
      const inner = base + TETRACHORD_INNER[s.tetrachord];
      ctx.fillStyle = "rgba(245,196,107,1)";
      ctx.beginPath();
      ctx.arc(X(inner), y + 40, 5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.lineWidth = 1;
    ctx.fillStyle = "rgba(232,235,242,0.9)";
    ctx.font = "12px system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.fillText(W < 560 ? `四度の枠 ×2、中の音 +${TETRACHORD_INNER[s.tetrachord]}` : `四度の枠（4:3）×2、中の音は枠の下から ${TETRACHORD_INNER[s.tetrachord]} 半音`, x0, y + 64);
  } else {
    ctx.fillStyle = "rgba(139,147,167,0.9)";
    ctx.font = "11px system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.fillText("数字 = 隣の音までの半音数（赤 = 半音、青 = 3 半音以上）", x0, y + 40);
  }
  ctx.textAlign = "left";
}

const REGION_HUE: Record<string, number> = { 共通: 300, 西洋: 240, 中国: 25, インドネシア: 150, アラブ: 195, インド: 340 };

/** 4 章：音律の円。音律の音（色）と単純な比（金）を同じ円に */
function drawTemperament(i: number, live: number[]) {
  const { ctx, width: W, height: H } = view;
  const t = TEMPERAMENTS[i]!;
  const L = split(H, W);
  const { cx, cy, r } = L;
  const at = circleGeom(cx, cy, r);
  ctx.strokeStyle = "rgba(255,255,255,0.18)";
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();
  // 単純な比（外側の金の点）
  ctx.font = "10px monospace";
  ctx.textAlign = "center";
  for (const [p, q] of REFERENCE_RATIOS) {
    const c = ratioCents(p, q);
    const [x, y] = at(c, r + 12);
    ctx.fillStyle = "rgba(245,196,107,0.9)";
    ctx.beginPath();
    ctx.arc(x, y, 2.5, 0, Math.PI * 2);
    ctx.fill();
    const [tx, ty] = at(c, r + 28);
    ctx.fillStyle = "rgba(245,196,107,0.75)";
    ctx.fillText(`${p}:${q}`, tx, ty + 3);
  }
  // 音律の音
  const hue = REGION_HUE[t.region] ?? 200;
  const liveC = live.map((f) => ((1200 * Math.log2(f / C4)) % 1200 + 1200) % 1200);
  ctx.strokeStyle = `oklch(0.78 0.12 ${hue} / 0.6)`;
  ctx.fillStyle = `oklch(0.78 0.12 ${hue} / 0.1)`;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  t.cents.forEach((c, k) => {
    const [x, y] = at(c);
    if (k) ctx.lineTo(x, y);
    else ctx.moveTo(x, y);
  });
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  t.cents.forEach((c) => {
    const [x, y] = at(c);
    const on = liveC.some((l) => Math.abs(l - c) < 1.5 || Math.abs(l - c) > 1198.5);
    ctx.fillStyle = `oklch(0.8 0.15 ${hue} / 1)`;
    ctx.beginPath();
    ctx.arc(x, y, on ? 9 : 5, 0, Math.PI * 2);
    ctx.fill();
    const [tx, ty] = at(c, r - 18);
    ctx.fillStyle = "rgba(232,235,242,0.85)";
    ctx.font = "10px monospace";
    ctx.fillText(String(Math.round(c)), tx, ty + 3);
  });
  ctx.lineWidth = 1;
  // 右（狭い画面では下）：説明と間隔の帯
  const { x0, x1, y } = L;
  ctx.textAlign = "left";
  ctx.fillStyle = `oklch(0.8 0.15 ${hue} / 1)`;
  ctx.font = "600 13px system-ui, sans-serif";
  ctx.fillText(`${t.region}${t.idealized ? "（理想化・一例）" : ""}`, x0, L.top);
  if (W >= 560) {
    ctx.fillStyle = "rgba(139,147,167,0.95)";
    ctx.font = "12px system-ui, sans-serif";
    wrapText(t.note, x0, L.top + 20, x1 - x0, 17, 3);
  }
  const X = (c: number) => x0 + (c / 1200) * (x1 - x0);
  const all = [...t.cents, 1200];
  for (let k = 0; k + 1 < all.length; k++) {
    const step = all[k + 1]! - all[k]!;
    const a = X(all[k]!);
    const b = X(all[k + 1]!);
    ctx.fillStyle = step < 80 ? "rgba(255,122,133,0.75)" : step < 130 ? "rgba(245,196,107,0.75)" : step < 230 ? "rgba(127,180,255,0.7)" : "rgba(123,224,176,0.7)";
    ctx.fillRect(a + 1, y - 12, b - a - 2, 24);
    if (b - a > 24) {
      ctx.fillStyle = "rgba(11,13,18,0.9)";
      ctx.font = "10px monospace";
      ctx.textAlign = "center";
      ctx.fillText(String(Math.round(step)), (a + b) / 2, y + 4);
    }
  }
  // 純正 5:4 と 3:2 に最も近い音のずれ
  ctx.textAlign = "left";
  ctx.font = "12px system-ui, sans-serif";
  const near = (target: number) => t.cents.reduce((b, c) => (Math.abs(c - target) < Math.abs(b - target) ? c : b), t.cents[0]!);
  const lines: string[] = [];
  for (const [p, q] of [[3, 2], [5, 4]] as const) {
    const c = near(ratioCents(p, q));
    const d = c - ratioCents(p, q);
    const dd = Math.abs(d) < 0.05 ? "±0" : `${d > 0 ? "+" : "−"}${Math.abs(d).toFixed(1)}`;
    lines.push(Math.abs(d) < 25 ? `${p}:${q} に最も近い音 ${Math.round(c)}¢（${dd}¢）` : `${p}:${q} に近い音は無い（最も近い ${Math.round(c)}¢、${dd}¢）`);
  }
  lines.forEach((ln, k) => {
    ctx.fillStyle = "rgba(232,235,242,0.9)";
    ctx.fillText(ln, x0, y + (W < 560 ? 30 : 34) + k * (W < 560 ? 16 : 18));
  });
  ctx.fillStyle = "rgba(139,147,167,0.9)";
  ctx.font = "11px monospace";
  ctx.fillText(`${t.cents.length} 音。帯の数字 = 隣の音までのセント`, 12, H - 8);
}

function wrapText(text: string, x: number, y: number, maxW: number, lineH: number, maxLines: number) {
  const { ctx } = view;
  let line = "";
  let n = 0;
  for (const ch of text) {
    if (ctx.measureText(line + ch).width > maxW && line) {
      ctx.fillText(line, x, y + n * lineH);
      line = ch;
      if (++n >= maxLines) return;
    } else line += ch;
  }
  if (line) ctx.fillText(line, x, y + n * lineH);
}

/** 6 章：比の格子（3 = 右、5 = 右上、7 = 奥）。和音の各音を最低音からの比で置く */
function drawLattice(ratios: number[], R: Rect) {
  const { ctx } = view;
  const base = ratios[0]!;
  const pts = ratios.map((r) => {
    const g = gcd(r, base);
    return primeExponents(r / g, base / g)!;
  });
  const s = Math.min(R.w / 6.2, R.h / 3.6);
  // 和音の重心が枠の中央に来るように置く
  const mx = pts.reduce((t, e) => t + e.three + e.five * 0.5 + e.seven * 0.42, 0) / pts.length;
  const my = pts.reduce((t, e) => t - e.five * 0.87 + e.seven * 0.5, 0) / pts.length;
  const cx = R.x + R.w / 2 - mx * s;
  const cy = R.y + R.h * 0.5 - my * s;
  const inside = (x: number, y: number) => x > R.x + 14 && x < R.x + R.w - 14 && y > R.y + 18 && y < R.y + R.h - 26;
  const pos = (a: number, b: number, c: number): [number, number] => [cx + (a + b * 0.5) * s + c * s * 0.42, cy - b * s * 0.87 + c * s * 0.5];
  const name = (a: number, b: number) => {
    let p = 1;
    let q = 1;
    if (a >= 0) p *= 3 ** a;
    else q *= 3 ** -a;
    if (b >= 0) p *= 5 ** b;
    else q *= 5 ** -b;
    while (p / q >= 2) q *= 2;
    while (p / q < 1) p *= 2;
    const g = gcd(p, q);
    return `${p / g}/${q / g}`;
  };
  // 格子
  ctx.font = "10px monospace";
  ctx.textAlign = "center";
  for (let b = -3; b <= 3; b++)
    for (let a = -6; a <= 6; a++) {
      const [x, y] = pos(a, b, 0);
      if (!inside(x, y)) continue;
      ctx.strokeStyle = "rgba(255,255,255,0.08)";
      for (const [da, db] of [[1, 0], [0, 1], [-1, 1]] as const) {
        const [x2, y2] = pos(a + da, b + db, 0);
        if (!inside(x2, y2)) continue;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      }
      ctx.fillStyle = "rgba(255,255,255,0.18)";
      ctx.beginPath();
      ctx.arc(x, y, 2.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(139,147,167,0.6)";
      ctx.fillText(name(a, b), x, y + 15);
    }
  // 軸の説明
  ctx.textAlign = "left";
  ctx.fillStyle = "rgba(139,147,167,0.9)";
  ctx.fillText("→ ×3/2　↗ ×5/4", R.x + R.w - 120, R.y + 12);
  // 和音の形
  const P = pts.map((e) => pos(e.three, e.five, e.seven));
  const adj = (i: number, j: number) => {
    const da = pts[j]!.three - pts[i]!.three;
    const db = pts[j]!.five - pts[i]!.five;
    const dc = pts[j]!.seven - pts[i]!.seven;
    const d = Math.abs(da) + Math.abs(db) + Math.abs(dc);
    return d === 1 || (dc === 0 && ((da === 1 && db === -1) || (da === -1 && db === 1)));
  };
  const n = pts.length;
  if (n >= 3 && adj(0, 1) && adj(1, 2) && adj(0, 2)) {
    ctx.fillStyle = "rgba(245,196,107,0.18)";
    ctx.beginPath();
    ctx.moveTo(P[0]![0], P[0]![1]);
    ctx.lineTo(P[1]![0], P[1]![1]);
    ctx.lineTo(P[2]![0], P[2]![1]);
    ctx.closePath();
    ctx.fill();
  }
  ctx.strokeStyle = "rgba(245,196,107,0.9)";
  ctx.lineWidth = 2;
  for (let i = 0; i < n; i++)
    for (let j = i + 1; j < n; j++) {
      if (!adj(i, j)) continue;
      if (pts[i]!.seven !== pts[j]!.seven) ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(P[i]![0], P[i]![1]);
      ctx.lineTo(P[j]![0], P[j]![1]);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  ctx.lineWidth = 1;
  pts.forEach((e, i) => {
    const [x, y] = P[i]!;
    const f = C4 * (ratios[i]! / base);
    ctx.fillStyle = pcColorContinuous(freqToPc(f), 1);
    ctx.beginPath();
    ctx.arc(x, y, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(232,235,242,0.95)";
    ctx.font = "600 11px monospace";
    ctx.textAlign = "center";
    const g = gcd(ratios[i]!, base);
    ctx.fillText(e.seven ? "7/4" : `${ratios[i]! / g}/${base / g}`, x, y - 13);
  });
  ctx.textAlign = "left";
  ctx.font = "11px system-ui, sans-serif";
  ctx.fillStyle = "rgba(232,235,242,0.9)";
  const onFifthLine = pts.every((e) => e.five === 0 && e.seven === 0);
  const span = Math.max(...pts.map((e) => e.three)) - Math.min(...pts.map((e) => e.three));
  const kind =
    n === 2
      ? "線分（1 歩）"
      : n === 3 && adj(0, 1) && adj(1, 2) && adj(0, 2)
        ? pts[1]!.five > 0
          ? "上向きの三角形"
          : "下向きの三角形"
        : pts.some((e) => e.seven)
          ? "三角形 ＋ 奥の 7"
          : onFifthLine
            ? `一直線（五度の鎖、${span} 歩${n > 3 ? "：5 つの音を同時に" : ""}）`
            : "その他";
  ctx.fillText(`形：${kind}`, R.x + 12, R.y + R.h - 6);
}

let rollMax: number | undefined;

/** 8 章：ピアノロール（旋律 = 各ステップの最後の音）と不協和度の線 */
function drawRoll(items: Item[], active: number) {
  const { ctx, width: W, height: H } = view;
  const toMidi = (f: number) => 69 + 12 * Math.log2(f / 440);
  const all = items.flatMap((it) => it.freqs.map(toMidi));
  const lo = Math.floor(Math.min(...all)) - 1;
  const hi = Math.ceil(Math.max(...all)) + 1;
  const left = 12;
  const right = W - 12;
  const top = 40;
  const rollH = (H - top) * 0.68;
  const beats = items.map((it) => it.beats ?? 1);
  const total = beats.reduce((a, b) => a + b, 0);
  const Y = (m: number) => top + rollH - ((m - lo) / (hi - lo)) * rollH;
  const rowH = Math.max(3, rollH / (hi - lo) - 1);
  let t = 0;
  const xs: number[] = [];
  items.forEach((it, i) => {
    const x0 = left + (t / total) * (right - left);
    const x1 = left + ((t + beats[i]!) / total) * (right - left);
    xs.push((x0 + x1) / 2);
    const on = i === active;
    if (on) {
      ctx.fillStyle = "rgba(255,255,255,0.05)";
      ctx.fillRect(x0, top, x1 - x0, rollH);
    }
    it.freqs.forEach((f, k) => {
      const m = toMidi(f);
      const melody = k === it.freqs.length - 1;
      ctx.fillStyle = pcColorContinuous(freqToPc(f), melody ? (on ? 1 : 0.85) : on ? 0.55 : 0.28);
      ctx.fillRect(x0 + 1, Y(m) - rowH / 2, x1 - x0 - 2, rowH);
    });
    t += beats[i]!;
  });
  // 不協和度の線
  const vals = items.map((it) => chordDissonance(it.freqs));
  // 3 つの伴奏で共通の目盛り（比べられるように）
  rollMax ??= Math.max(...(["functional", "parallel", "drone"] as const).flatMap((k) => accompanied(k).map((it) => chordDissonance(it.freqs))));
  const max = rollMax;
  const base = H - 22;
  const amp = (H - top) * 0.2;
  ctx.strokeStyle = "rgba(255,143,122,0.9)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  vals.forEach((v, i) => {
    const x = xs[i]!;
    const y = base - (v / max) * amp;
    if (i) ctx.lineTo(x, y);
    else ctx.moveTo(x, y);
  });
  ctx.stroke();
  ctx.lineWidth = 1;
  if (active >= 0 && active < vals.length) {
    ctx.fillStyle = "rgba(255,143,122,1)";
    ctx.beginPath();
    ctx.arc(xs[active]!, base - (vals[active]! / max) * amp, 4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = "rgba(139,147,167,0.9)";
  ctx.font = "11px monospace";
  ctx.textAlign = "left";
  ctx.fillText("不協和度（3 つの伴奏で共通の目盛り）", 12, H - 6);
}
