/**
 * ② リサージュ — 和音を位相空間の曲線として見る。
 *   p(τ) = (sin 2πf₁τ, sin 2πf₂τ, sin 2πf₃τ)
 * 周波数比が単純な整数比なら曲線は閉じる（周期 = 最低音の周期 × LCM(分母)）。
 * 平均律では閉じず、時間とともに形がゆっくり回る（位相のずれ = 唸り）。
 */
import { freqToPc, lcm, makeChord, PRESETS, QUALITIES, simplestRatio } from "@harmonia/theory";
import { ChordPlayer, soundControls } from "@harmonia/audio";
import {
  createCanvas,
  createShell,
  cssToRgb,
  dragOrbit,
  h,
  keyboard,
  keySelect,
  loop,
  mul4,
  orbitView,
  pcColor,
  pcColorContinuous,
  perspective,
  playButton,
  segmented,
  select,
  transformPoint,
  tuningControl,
} from "@harmonia/ui";
import { LissajousGPU } from "./gpu.ts";

const player = new ChordPlayer();
const shell = createShell({ title: "② リサージュ", subtitle: "比が単純なら曲線は閉じる", current: "lissajous" });

// ------------------------------------------------------------------ toolbar
const play = playButton((on) => player.toggle(on));
const modeCtl = segmented(
  [
    { value: "chord", label: "和音" },
    { value: "progression", label: "進行" },
  ] as const,
  "chord",
  (m) => {
    player.setMode(m);
    renderControls();
  },
);
let speed = 0.04;
const speedIn = h("input", { type: "range", min: "-3", max: "0", step: "0.01", value: String(Math.log10(speed)) });
speedIn.addEventListener("input", () => (speed = 10 ** Number(speedIn.value)));
let trails = true;
const trailBtn = h("button", { class: "hl-btn on", type: "button" }, "残像");
trailBtn.addEventListener("click", () => {
  trails = !trails;
  trailBtn.classList.toggle("on", trails);
});
shell.toolbar.append(
  play.el,
  modeCtl.el,
  tuningControl(player.tuning, (t) => player.setTuning(t)).el,
  h("label", { class: "hl-field" }, "時間の速さ（スロー）", speedIn),
  trailBtn,
);
shell.toolbar.append(soundControls());

// ------------------------------------------------------------------ layout
const mainPanel = h("section", { class: "hl-panel", style: "padding:0;overflow:hidden" });
shell.main.append(mainPanel);
const glCanvas = h("canvas", { class: "hl-canvas", style: "cursor:grab" });
const overlay2d = createCanvas(mainPanel, { aspect: 0.6, maxHeight: 560 });
overlay2d.canvas.style.position = "absolute";
overlay2d.canvas.style.inset = "0";
overlay2d.canvas.style.pointerEvents = "none";
mainPanel.prepend(glCanvas);
const badge = h("div", { style: "position:absolute;right:10px;top:8px;font-size:11px;color:var(--muted)" });
mainPanel.append(badge);

const projPanel = h("section", { class: "hl-panel" }, h("h2", {}, "2 音ずつのリサージュ（射影）"));
const projRow = h("div", { style: "display:grid;grid-template-columns:repeat(3,1fr);gap:10px" });
projPanel.append(projRow);
const projViews = [0, 1, 2].map(() => {
  const cell = h("div");
  projRow.append(cell);
  return createCanvas(cell, { aspect: 1, maxHeight: 260 });
});

const side = h("section", { class: "hl-panel", style: "display:flex;flex-direction:column;gap:10px" });
const controls = h("div", { style: "display:flex;flex-direction:column;gap:10px" });
const readout = h("div", { class: "hl-readout" });
const note = h("div", { class: "hl-note" });
side.append(controls, readout, note);
shell.main.append(h("div", { class: "hl-grid2" }, projPanel, side));

const kbd = keyboard(48, 83, (m) => {
  if (player.mode !== "chord") return;
  player.setChord(makeChord(m, player.chord.quality.id));
});
shell.main.append(h("section", { class: "hl-panel" }, h("h2", {}, "鍵盤（タップで根音）"), kbd.el));

function renderControls() {
  controls.replaceChildren();
  if (player.mode === "chord") {
    const qs = h("div", { class: "hl-steps" });
    for (const q of QUALITIES) {
      const b = h("button", { class: `hl-step ${player.chord.quality.id === q.id ? "active" : ""}`, type: "button" }, q.label);
      b.addEventListener("click", () => {
        player.setChord(makeChord(player.chord.root, q.id));
        renderControls();
      });
      qs.append(b);
    }
    controls.append(h("h2", {}, "和音"), qs);
  } else {
    const ps = select(
      "進行",
      PRESETS.map((p) => ({ value: p.id, label: p.name, group: p.category })),
      player.presetId,
      (v) => player.setPreset(v),
    );
    const key = keySelect(player.keyPc, (pc) => player.setKey(pc));
    const tempo = h("input", { type: "range", min: "0.6", max: "3", step: "0.1", value: String(player.seq.secondsPerBeat) });
    tempo.addEventListener("input", () => player.setTempo(Number(tempo.value)));
    controls.append(h("div", { class: "hl-toolbar" }, ps.el, key.el, h("label", { class: "hl-field" }, "1 和音の秒数", tempo)));
  }
  note.innerHTML =
    "3 音の周波数をそれぞれ x, y, z 軸の振動にした曲線。描いているのは <b>最低音の周期 × LCM(分母)</b> の区間。<br>" +
    "<b>純正律</b> では始点と終点がぴったり重なり、曲線は閉じて静止する。<b>平均律</b> では閉じず、形が回り続ける。その回転の速さが唸りの速さ。<br>" +
    "ドラッグで回転できる。";
}
player.onChange(() => {
  play.set(player.playing);
  if (player.mode === "chord") renderControls();
});
renderControls();

// ------------------------------------------------------------------ state
const cam = { yaw: 0.6, pitch: 0.35, dragging: false };
dragOrbit(glCanvas, cam);
const phases = [0, 0, 0, 0];
let gpu: LissajousGPU | null = null;
let gpuTried = false;
// WebGPU が使えないときは 2D 用の別キャンバスに差し替える（同じキャンバスで 2 種のコンテキストは取れない）
let fallback: HTMLCanvasElement | null = null;

function sizeCanvas() {
  const w = mainPanel.clientWidth;
  const hgt = Math.min(560, w * 0.6);
  const dpr = Math.min(devicePixelRatio || 1, 2);
  glCanvas.style.height = `${hgt}px`;
  glCanvas.width = Math.round(w * dpr);
  glCanvas.height = Math.round(hgt * dpr);
  if (fallback) {
    fallback.width = glCanvas.width;
    fallback.height = glCanvas.height;
  }
}
new ResizeObserver(sizeCanvas).observe(mainPanel);
sizeCanvas();

async function initGpu() {
  gpuTried = true;
  gpu = new URLSearchParams(location.search).get("gpu") === "0" ? null : await LissajousGPU.create(glCanvas);
  if (!gpu) {
    // 2D フォールバック：WebGPU 用キャンバスを 2D キャンバスに置き換える
    fallback = h("canvas", { class: "hl-canvas", style: glCanvas.getAttribute("style") ?? "" });
    fallback.width = glCanvas.width;
    fallback.height = glCanvas.height;
    glCanvas.replaceWith(fallback);
    dragOrbit(fallback, cam);
    badge.textContent = "Canvas2D（WebGPU 非対応）";
  } else {
    badge.textContent = "WebGPU";
    (window as unknown as Record<string, unknown>).__gpu = gpu;
  }
}
void initGpu();

/** 最低音を基準にした単純比と、閉じるまでの最低音周期数 */
function closure(freqs: number[]) {
  const sorted = [...freqs].sort((a, b) => a - b);
  const f0 = sorted[0]!;
  const ratios = freqs.map((f) => simplestRatio(f / f0, 20, 64));
  const periods = Math.min(64, ratios.reduce((acc, r) => lcm(acc, r.q), 1));
  return { f0, ratios, periods };
}

// ------------------------------------------------------------------ frame
loop((_t, dt) => {
  const cur = player.current();
  const freqs = cur.freqs.slice(0, 3);
  const level = cur.playing ? Math.max(0.25, cur.level) : 0.6;
  if (!cam.dragging) cam.yaw += dt * 0.12;

  // 位相を積分（グライド中も連続）
  const tauStep = speed * dt;
  for (let i = 0; i < freqs.length; i++) phases[i] = (phases[i]! + freqs[i]! * tauStep) % 1;

  const { f0, ratios, periods } = closure(freqs);
  const win = periods / f0;
  const W = glCanvas.width || fallback?.width || 1;
  const H = glCanvas.height || fallback?.height || 1;
  const aspect = W / H;
  const proj = perspective(0.75, aspect, 0.1, 50);
  const mvp = mul4(proj, orbitView(cam.yaw, cam.pitch, 5));
  const colors = freqs.map((f) => cssToRgb(pcColorContinuous(freqToPc(f))));
  const nseg = Math.min(6000, Math.max(600, Math.round(periods * 160)));
  const ntrail = trails ? 40 : 1;
  const tdt = Math.max(speed / 60, 1e-6);

  if (gpu) {
    gpu.render({ mvp, freqs, phases, colors, win, dt: tdt, nseg, width: 0.0035 * Math.min(2, devicePixelRatio || 1), ntrail, level, nvoices: freqs.length });
  } else if (fallback && gpuTried) {
    draw2dFallback(fallback, mvp, freqs, colors, win, nseg, level);
  }

  drawOverlay(freqs, ratios, periods, f0, win, mvp, level, cur.chord.name);
  drawProjections(freqs, win, level);
  kbd.setActive(cur.midis);
  updateReadout(freqs, ratios, periods, f0);
});

function curvePoint(freqs: number[], t: number): [number, number, number] {
  return [
    Math.sin(2 * Math.PI * ((phases[0] ?? 0) + (freqs[0] ?? 0) * t)),
    Math.sin(2 * Math.PI * ((phases[1] ?? 0) + (freqs[1] ?? 0) * t)),
    freqs.length > 2 ? Math.sin(2 * Math.PI * ((phases[2] ?? 0) + freqs[2]! * t)) : 0,
  ];
}

function draw2dFallback(c: HTMLCanvasElement, mvp: Float32Array<ArrayBuffer>, freqs: number[], colors: [number, number, number][], win: number, nseg: number, level: number) {
  const ctx = c.getContext("2d")!;
  ctx.globalCompositeOperation = "source-over";
  ctx.fillStyle = trails ? "rgba(9,10,14,0.18)" : "rgb(9,10,14)";
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.globalCompositeOperation = "lighter";
  ctx.lineWidth = 1.6 * (devicePixelRatio || 1);
  const n = Math.min(nseg, 2400);
  let prev: [number, number] | null = null;
  for (let i = 0; i <= n; i++) {
    const s = i / n;
    const p = curvePoint(freqs, s * win);
    const q = transformPoint(mvp, p[0], p[1], p[2]);
    const x = ((q[0] / q[3]) * 0.5 + 0.5) * c.width;
    const y = (0.5 - (q[1] / q[3]) * 0.5) * c.height;
    if (prev) {
      const k = Math.min(colors.length - 1, Math.floor(s * colors.length));
      const col = colors[k] ?? [1, 1, 1];
      ctx.strokeStyle = `rgba(${col[0] * 255},${col[1] * 255},${col[2] * 255},${0.5 * (0.3 + 0.7 * level)})`;
      ctx.beginPath();
      ctx.moveTo(prev[0], prev[1]);
      ctx.lineTo(x, y);
      ctx.stroke();
    }
    prev = [x, y];
  }
  ctx.globalCompositeOperation = "source-over";
}

function drawOverlay(freqs: number[], ratios: { p: number; q: number }[], periods: number, f0: number, win: number, mvp: Float32Array<ArrayBuffer>, level: number, name: string) {
  const { ctx, width: W, height: H } = overlay2d;
  ctx.clearRect(0, 0, W, H);
  // 始点と終点（閉じない隙間）
  const toScreen = (p: [number, number, number]): [number, number] => {
    const q = transformPoint(mvp, p[0], p[1], p[2]);
    return [((q[0] / q[3]) * 0.5 + 0.5) * W, (0.5 - (q[1] / q[3]) * 0.5) * H];
  };
  const a = toScreen(curvePoint(freqs, 0));
  const b = toScreen(curvePoint(freqs, win));
  const gap = Math.hypot(a[0] - b[0], a[1] - b[1]);
  ctx.fillStyle = "rgba(255,255,255,0.9)";
  ctx.beginPath();
  ctx.arc(a[0], a[1], 4, 0, Math.PI * 2);
  ctx.fill();
  if (gap > 1.5) {
    ctx.strokeStyle = "rgba(255,122,133,0.95)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(b[0], b[1], 5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(a[0], a[1]);
    ctx.lineTo(b[0], b[1]);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  // 軸ラベル
  const axes: [number, number, number][] = [[1.25, 0, 0], [0, 1.25, 0], [0, 0, 1.25]];
  ctx.font = "600 12px system-ui, sans-serif";
  ctx.textAlign = "center";
  axes.slice(0, freqs.length).forEach((ax, i) => {
    const p = toScreen(ax);
    const o = toScreen([0, 0, 0]);
    ctx.strokeStyle = "rgba(255,255,255,0.12)";
    ctx.beginPath();
    ctx.moveTo(o[0], o[1]);
    ctx.lineTo(p[0], p[1]);
    ctx.stroke();
    ctx.fillStyle = pcColorContinuous(freqToPc(freqs[i]!));
    ctx.fillText(`${["x", "y", "z"][i]}: ${freqs[i]!.toFixed(1)}Hz`, p[0], p[1]);
  });
  ctx.textAlign = "left";
  ctx.font = "700 22px system-ui, sans-serif";
  ctx.fillStyle = `rgba(232,235,242,${0.6 + 0.4 * level})`;
  ctx.fillText(name, 14, 30);
  ctx.font = "13px monospace";
  ctx.fillStyle = "rgba(245,196,107,0.95)";
  const sorted = [...ratios].map((r, i) => ({ r, f: freqs[i]! })).sort((x, y) => x.f - y.f);
  const L = sorted.reduce((acc, x) => lcm(acc, x.r.q), 1);
  ctx.fillText(`比 ≈ ${sorted.map((x) => (x.r.p * L) / x.r.q).join(" : ")}`, 14, 50);
  ctx.fillStyle = gap > 1.5 ? "rgba(255,122,133,0.95)" : "rgba(123,224,176,0.95)";
  ctx.fillText(gap > 1.5 ? `閉じない（隙間 ${gap.toFixed(1)}px）` : `閉じる（最低音 ${periods} 周期 = ${(win * 1000).toFixed(2)} ms）`, 14, 68);
  void f0;
}

function drawProjections(freqs: number[], win: number, level: number) {
  const pairs: [number, number][] = [[0, 1], [1, 2], [0, 2]];
  pairs.forEach(([i, j], k) => {
    const v = projViews[k]!;
    const { ctx, width: W, height: H } = v;
    ctx.fillStyle = "rgba(11,13,18,1)";
    ctx.fillRect(0, 0, W, H);
    if (freqs.length <= Math.max(i, j)) return;
    const fi = freqs[i]!;
    const fj = freqs[j]!;
    const r = simplestRatio(Math.max(fi, fj) / Math.min(fi, fj), 20, 32);
    const span = Math.max(win, r.q / Math.min(fi, fj));
    const n = 1200;
    ctx.lineWidth = 1.3;
    ctx.strokeStyle = pcColor(Math.round(freqToPc(fi)), 0.4 + 0.5 * level);
    ctx.beginPath();
    for (let s = 0; s <= n; s++) {
      const t = (s / n) * span;
      const x = Math.sin(2 * Math.PI * ((phases[i] ?? 0) + fi * t));
      const y = Math.sin(2 * Math.PI * ((phases[j] ?? 0) + fj * t));
      const px = W / 2 + x * W * 0.4;
      const py = H / 2 - y * H * 0.4;
      if (s) ctx.lineTo(px, py);
      else ctx.moveTo(px, py);
    }
    ctx.stroke();
    ctx.fillStyle = "rgba(232,235,242,0.85)";
    ctx.font = "12px monospace";
    ctx.textAlign = "left";
    const lo = fi < fj ? r.q : r.p;
    const hi = fi < fj ? r.p : r.q;
    ctx.fillText(`${["x", "y", "z"][i]}:${["x", "y", "z"][j]} ≈ ${lo}:${hi}`, 8, 16);
  });
}

let lastText = "";
function updateReadout(freqs: number[], ratios: { p: number; q: number }[], periods: number, f0: number) {
  const lines = freqs.map((f, i) => {
    const r = ratios[i]!;
    const err = 1200 * Math.log2(f / f0 / (r.p / r.q));
    return `${["x", "y", "z"][i]}  ${f.toFixed(2).padStart(8)} Hz   f/f₀ = ${(f / f0).toFixed(4)} ≈ ${r.p}/${r.q}  (${err >= 0 ? "+" : ""}${err.toFixed(1)}¢)`;
  });
  lines.push("", `閉じる周期  最低音 × LCM(分母) = ${periods} 周期`, `仮想基音    f₀ / ${periods} = ${(f0 / periods).toFixed(2)} Hz`);
  const text = lines.join("\n");
  if (text !== lastText) {
    readout.textContent = text;
    lastText = text;
  }
}
