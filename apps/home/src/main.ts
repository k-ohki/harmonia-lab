/**
 * 入口ページ：学ぶストーリーの目次（物理 → 素材 → 文法の 3 層）と、深掘りの道具。
 * ヒーローは 4:5:6（長三和音）の 3D リサージュ曲線をゆっくり回す。
 */
import { CHAPTERS, createCanvas, h, LAYERS, loop, pcColor, toolName, TOOLS, type ChapterMeta } from "@harmonia/ui";

document.body.append(
  h(
    "div",
    { class: "hl-app" },
    h(
      "header",
      { class: "hl-header" },
      h("h1", {}, "harmonia-lab"),
      h("span", { class: "sub" }, "世界の響きを、周波数比と幾何で見る"),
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

// ---- 目次：3 つの層を下から積む（上から読めるよう、上に終章・下に物理を置く）
const chapterCard = (c: ChapterMeta) =>
  h(
    c.ready ? "a" : "div",
    {
      href: c.ready ? (c.layer === "finale" ? "./dj/" : `./learn/#${c.id}`) : undefined,
      class: `hl-panel hl-toc-card${c.ready ? "" : " soon"}`,
    },
    h("div", { class: "hl-toc-no" }, c.no === "序" ? "序章" : c.no === "終" ? "終章" : `${c.no} 章`),
    h("div", { class: "hl-toc-title" }, c.title, c.ready ? null : h("small", {}, "準備中")),
    h("div", { class: "hl-toc-q" }, c.question),
    h("div", { class: "hl-math hl-toc-math" }, c.math),
  );

const toc = h(
  "section",
  { class: "hl-toc" },
  h("h2", { class: "hl-toc-head" }, "学ぶ：問いを追って、下の層から順に"),
  h(
    "p",
    { class: "hl-note" },
    "物理（なぜ響きが澄むか）は世界共通。その上で、オクターブをどう切り何を選ぶか（素材）、どう重ねどうつなぐか（文法）は文化ごとの選択。西洋の和声も、中国の五声も、沖縄の琉球音階も、同じ地図の上で比べる。",
  ),
);
const finale = CHAPTERS.filter((c) => c.layer === "finale");
toc.append(h("div", { class: "hl-toc-layer finale" }, h("div", { class: "hl-toc-layer-name" }, "作る"), h("div", { class: "hl-toc-row" }, ...finale.map(chapterCard))));
for (const layer of [...LAYERS].reverse()) {
  toc.append(
    h(
      "div",
      { class: `hl-toc-layer ${layer.id}` },
      h("div", { class: "hl-toc-layer-name" }, `${layer.name}`, h("small", {}, `${layer.question}（${layer.note}）`)),
      h("div", { class: "hl-toc-row" }, ...CHAPTERS.filter((c) => c.layer === layer.id).map(chapterCard)),
    ),
  );
}
toc.append(h("div", { class: "hl-note", style: "text-align:center" }, "↑ 下の層から積み上げる ↑"));
app.append(toc);

const tools = h(
  "section",
  { class: "hl-panel" },
  h("h2", {}, "深掘りの道具"),
  h("p", { class: "hl-note", style: "margin:0 0 10px" }, "各章から呼ぶ、自由に触れる可視化アプリ。"),
  h(
    "div",
    { class: "hl-toc-tools" },
    ...TOOLS.map((t, i) =>
      h(
        "a",
        { href: `./${t.id}/`, class: "hl-toc-tool", style: `border-left:3px solid ${pcColor((i * 7) % 12)}` },
        h("b", {}, toolName(t.id)),
        h("span", { class: "hl-note" }, t.text),
        h(
          "span",
          { class: "hl-toc-used" },
          `使う章：${CHAPTERS.filter((c) => c.tools.includes(t.id))
            .map((c) => c.no)
            .join("・")}`,
        ),
      ),
    ),
  ),
);
app.append(tools, h("footer", { class: "hl-footer" }, "どのページも ▶ ひとつで、鳴ると見えるが同時に起こります。"));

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
