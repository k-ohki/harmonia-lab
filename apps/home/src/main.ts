/**
 * 入口ページ：コンセプトとアプリ一覧。
 * ヒーローは 4:5:6（長三和音）の 3D リサージュ曲線をゆっくり回す。
 */
import { createCanvas, h, loop, pcColor } from "@harmonia/ui";

const APPS = [
  {
    id: "learn",
    no: "◎",
    title: "学ぶ（はじめにここから）",
    math: "log₂ f → p/q → 4:5:6 → T/S/D → Σ|Δ|",
    text: "ピタゴラスの鍛冶屋のハンマーの伝説から始まる 6 ステップのガイド。周波数・比・平均律・三和音・機能・進行を、▶ で鳴らしながら波形で確かめる。",
    pc: 5,
  },
  {
    id: "spectrum",
    no: "①",
    title: "倍音スペクトル",
    math: "f, 2f, 3f, …  /  Plomp–Levelt",
    text: "協和とは倍音が重なること。周波数空間で倍音列を並べ、一致（光る輪）と衝突（唸り）を見る。音程を連続的に動かすと、単純な整数比の所だけ澄む。",
    pc: 0,
  },
  {
    id: "lissajous",
    no: "②",
    title: "リサージュ",
    math: "(sin f₁t, sin f₂t, sin f₃t)",
    text: "和音を位相空間の曲線にする。比が単純なら曲線は閉じ、平均律ではゆっくりずれていく。4:5:6 は美しい結び目になる。",
    pc: 7,
  },
  {
    id: "chroma-clock",
    no: "③",
    title: "クロマ時計",
    math: "D₁₂ ↷ Z₁₂  /  x ↦ 7x",
    text: "和音は 12 角形上の多角形。移調は回転、長短の入れ替えは鏡映。×7 で半音階が五度圏に組み替わる。",
    pc: 2,
  },
  {
    id: "tonnetz",
    no: "④",
    title: "トネッツ",
    math: "Z₁₂ ≅ Z²/⟨(4,−1),(0,3)⟩",
    text: "五度と長三度で張る三角格子はトーラスに巻き付く。三和音は三角形、P/L/R は辺での裏返し、進行は経路になる。",
    pc: 9,
  },
  {
    id: "progression",
    no: "⑥",
    title: "進行",
    math: "T³/S₃  /  Σ|Δ| 最小",
    text: "コード進行を和音空間の軌道として、緊張度（不協和度）の山と谷として見る。I–V–vi–IV から Giant Steps まで。",
    pc: 4,
  },
  {
    id: "pure-harmony",
    no: "⑦",
    title: "純正の和声",
    math: "81/80 = 3⁴/(2⁴·5)  /  128/125",
    text: "電子楽器なら和音ごとに完全な純正で鳴らせる。でも純正な和音をつなぐと音高が漂流する（コンマ・ポンプ）。平均律・固定純正律・適応純正律を聴き比べる。",
    pc: 11,
  },
  {
    id: "dj",
    no: "⑧",
    title: "群論ミュージック・クリエイター",
    math: "⟨T₅, P, L, R⟩ ↷ 24 三和音  /  V₄ = {e, I, R, RI}  /  E(k, n)",
    text: "コード進行を群の作用（や定番の進行）で、旋律をモチーフの変形で、ビートをユークリッド・リズムで生成して切れ目なく流す。ダンス・J-POP・ヒーリング・オルゴール・ファミコン。録った音も楽器に。AI（Claude）対応。",
    pc: 6,
  },
];

document.body.append(
  h(
    "div",
    { class: "hl-app" },
    h(
      "header",
      { class: "hl-header" },
      h("h1", {}, "harmonia-lab"),
      h("span", { class: "sub" }, "音楽理論を、周波数比と Z₁₂ の幾何で見る"),
      h("nav", { class: "nav" }, h("a", { href: "https://github.com/k-ohki/harmonia-lab" }, "GitHub")),
    ),
  ),
);
const app = document.querySelector<HTMLElement>(".hl-app")!;

const hero = h("section", { class: "hl-panel", style: "padding:0;overflow:hidden" });
app.append(hero);
const view = createCanvas(hero, { aspect: 0.45, maxHeight: 440 });
const overlay = h(
  "div",
  { style: "position:absolute;left:20px;bottom:16px;max-width:520px;pointer-events:none" },
  h("div", { style: "font-size:28px;font-weight:700;letter-spacing:.01em" }, "ドミソ ＝ 4 : 5 : 6"),
  h(
    "div",
    { class: "hl-note", style: "margin-top:4px" },
    "長三和音の 3 つの周波数を 3 軸にとると、閉じた曲線になる。比が単純だから閉じる。理論用語は、この数学的対象の「あだ名」にすぎない。",
  ),
);
hero.append(overlay);

const grid = h("div", { style: "display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:14px" });
for (const a of APPS) {
  const card = h(
    "a",
    { href: `./${a.id}/`, class: "hl-panel", style: `display:block;color:inherit;text-decoration:none;border-top:3px solid ${pcColor(a.pc)}` },
    h("div", { style: "font-size:18px;font-weight:650" }, `${a.no} ${a.title}`),
    h("div", { class: "hl-math", style: "font-size:12px;margin:4px 0 8px" }, a.math),
    h("div", { class: "hl-note" }, a.text),
  );
  grid.append(card);
}
app.append(grid);
app.append(
  h(
    "section",
    { class: "hl-panel hl-note" },
    h("h2", {}, "学び方"),
    "1. 音 = 周波数、オクターブ = ×2（だから対数で見る） → 2. 音程 = 比、単純な比ほど協和（①②） → 3. 12 平均律は近似（①②の純正律トグル） → 4. 三和音 4:5:6 とトネッツの三角形（③④） → 5. 機能（T/S/D）= 緊張の山と谷 → 6. 進行 = 空間内の短い経路（⑥）",
  ),
  h("footer", { class: "hl-footer" }, "どのページも ▶ ひとつで、鳴ると見えるが同時に起こります。"),
);

// ---- ヒーロー：4:5:6 の 3D リサージュ
const N = 2400;
const ratios = [4, 5, 6];
loop((t) => {
  const { ctx, width: W, height: H } = view;
  ctx.fillStyle = "rgba(11,13,18,1)";
  ctx.fillRect(0, 0, W, H);
  const ay = t * 0.25;
  const ax = 0.5 + Math.sin(t * 0.13) * 0.25;
  const S = Math.min(W, H) * 0.36;
  const cx = W * 0.62;
  const cy = H * 0.48;
  const project = (x: number, y: number, z: number): [number, number, number] => {
    const x1 = x * Math.cos(ay) + z * Math.sin(ay);
    const z1 = -x * Math.sin(ay) + z * Math.cos(ay);
    const y1 = y * Math.cos(ax) - z1 * Math.sin(ax);
    const z2 = y * Math.sin(ax) + z1 * Math.cos(ax);
    const persp = 1 / (1.8 - z2 * 0.35);
    return [cx + x1 * S * persp * 1.6, cy + y1 * S * persp * 1.6, z2];
  };
  ctx.lineWidth = 1.4;
  let prev = project(0, 0, 0);
  const phase = t * 0.4;
  for (let i = 0; i <= N; i++) {
    const s = (i / N) * Math.PI * 2;
    const p = project(Math.sin(ratios[0]! * s + phase), Math.sin(ratios[1]! * s), Math.sin(ratios[2]! * s + phase * 0.5));
    if (i > 0) {
      const depth = (p[2] + 1) / 2;
      const pc = [0, 4, 7][Math.floor((3 * i) / (N + 1))]!;
      ctx.strokeStyle = pcColor(pc, 0.25 + 0.7 * depth);
      ctx.beginPath();
      ctx.moveTo(prev[0], prev[1]);
      ctx.lineTo(p[0], p[1]);
      ctx.stroke();
    }
    prev = p;
  }
});
