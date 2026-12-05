/**
 * ③ クロマ時計 — Z12 の幾何。
 * 和音 = 12 角形上の多角形。移調 = 回転、反転 = 鏡映（二面体群 D12）。
 * ×7 で半音階の円が五度圏に組み替わる。進行では各声部が円周上を滑る（声部連結）。
 */
import {
  type Chord,
  chromaticToFifths,
  identifyChord,
  invert,
  makeChord,
  mod12,
  neoRiemann,
  type NeoRiemann,
  pcName,
  PRESETS,
  QUALITIES,
  signedPcDistance,
} from "@harmonia/theory";
import { ChordPlayer, soundControls } from "@harmonia/audio";
import {
  createCanvas,
  createShell,
  damp,
  FUNC_COLORS,
  h,
  keyboard,
  keySelect,
  loop,
  pcColor,
  playButton,
  segmented,
  select,
  tuningControl,
} from "@harmonia/ui";

const player = new ChordPlayer();
const shell = createShell({ title: "③ クロマ時計", subtitle: "和音 = Z₁₂ 上の多角形、移調 = 回転、反転 = 鏡映", current: "chroma-clock" });

// ------------------------------------------------------------------ toolbar
const play = playButton((on) => player.toggle(on));
let layoutTarget = 0; // 0 = 半音階, 1 = 五度圏
const modeCtl = segmented(
  [
    { value: "chord", label: "和音" },
    { value: "progression", label: "進行" },
  ] as const,
  "chord",
  (m) => {
    player.setMode(m);
    trail.length = 0;
    renderControls();
  },
);
const layoutCtl = segmented(
  [
    { value: "chromatic", label: "半音階 (×1)" },
    { value: "fifths", label: "五度圏 (×7)" },
  ] as const,
  "chromatic",
  (v) => {
    layoutTarget = v === "fifths" ? 1 : 0;
    trail.length = 0;
  },
);
shell.toolbar.append(play.el, modeCtl.el, tuningControl(player.tuning, (t) => player.setTuning(t)).el, layoutCtl.el);
shell.toolbar.append(soundControls());

// ------------------------------------------------------------------ layout
const clockPanel = h("section", { class: "hl-panel" });
const sidePanel = h("section", { class: "hl-panel", style: "display:flex;flex-direction:column;gap:12px" });
shell.main.append(h("div", { class: "hl-grid2" }, clockPanel, sidePanel));
const view = createCanvas(clockPanel, { aspect: 1, maxHeight: 620 });

const kbd = keyboard(48, 83, (m) => {
  if (player.mode !== "chord") return;
  lastOp = `根音を ${pcName(m)} に`;
  player.setChord(makeChord(m, player.chord.quality.id));
});
shell.main.append(h("section", { class: "hl-panel" }, h("h2", {}, "鍵盤（タップで根音）"), kbd.el));

const controls = h("div", { style: "display:flex;flex-direction:column;gap:12px" });
const readout = h("div", { class: "hl-readout" });
const note = h("div", { class: "hl-note" });
sidePanel.append(controls, readout, note);

let lastOp = "";
let flip: { n: number; t: number } | null = null;

function opButton(label: string, title: string, fn: () => void, enabled = true) {
  const b = h("button", { class: "hl-btn", title, type: "button" }, label);
  if (!enabled) b.setAttribute("disabled", "");
  b.addEventListener("click", fn);
  return b;
}

function transposeBy(n: number) {
  const c = player.chord;
  const next = makeChord(c.root + n, c.quality.id);
  lastOp = `T${n > 0 ? "₊" : "₋"}${Math.abs(n)}：x ↦ x ${n > 0 ? "+" : "−"} ${Math.abs(n)}（回転 ${n * 30}°）`;
  player.setChord(next, { midis: player.midis.map((m) => m + n) });
}

function reflect() {
  const c = player.chord;
  const pcs = c.quality.intervals.map((i) => mod12(c.root + i));
  const n = mod12(pcs[0]! + pcs[pcs.length - 1]!);
  const inv = invert(c.pcs, n);
  const next = identifyChord(inv);
  if (!next) {
    lastOp = "この反転は名前のある和音になりません";
    return;
  }
  // 各声部 x → n − x（元の音域の近くへ）
  const midis = player.midis.map((m) => {
    const target = mod12(n - m);
    return m + signedPcDistance(m, target);
  });
  flip = { n, t: 0 };
  lastOp = `I${subscript(n)}：x ↦ ${n} − x（鏡映）  ${c.name} → ${next.name}`;
  player.setChord(next, { midis });
}

function neo(op: NeoRiemann) {
  const c = player.chord;
  const next = neoRiemann(c, op);
  const names = { P: "平行 (Parallel)", L: "導音交換 (Leading-tone)", R: "相対 (Relative)" };
  lastOp = `${op}：${names[op]}  ${c.name} → ${next.name}（2 音共有、1 音だけ動く）`;
  player.setChord(next);
}

function subscript(n: number): string {
  return String(n).replace(/\d/g, (d) => "₀₁₂₃₄₅₆₇₈₉"[Number(d)]!);
}

function renderControls() {
  controls.replaceChildren();
  if (player.mode === "chord") {
    const qs = h("div", { class: "hl-steps" });
    for (const q of QUALITIES) {
      const b = h("button", { class: `hl-step ${player.chord.quality.id === q.id ? "active" : ""}`, type: "button" }, q.label);
      b.addEventListener("click", () => {
        lastOp = `${q.label}（${q.justRatio.join(":")}）`;
        player.setChord(makeChord(player.chord.root, q.id));
      });
      qs.append(b);
    }
    const isTriad = player.chord.quality.id === "maj" || player.chord.quality.id === "min";
    const ops = h(
      "div",
      { class: "hl-steps" },
      opButton("T₋₁ ↺", "半音下へ移調 = 回転", () => transposeBy(-1)),
      opButton("T₊₁ ↻", "半音上へ移調 = 回転", () => transposeBy(1)),
      opButton("T₊₇", "完全五度上へ", () => transposeBy(7)),
      opButton("I 鏡映", "反転 = 鏡映（長 ↔ 短）", reflect),
      opButton("P", "Parallel", () => neo("P"), isTriad),
      opButton("L", "Leading-tone exchange", () => neo("L"), isTriad),
      opButton("R", "Relative", () => neo("R"), isTriad),
    );
    controls.append(h("h2", {}, "和音の種類"), qs, h("h2", {}, "変換（群の作用）"), ops);
    note.innerHTML =
      "円周上の <b>辺の数字</b> は隣り合う音の間隔（半音）。合計はいつも 12。<br>" +
      "長三和音 (4,3,5) と短三和音 (3,4,5) は <b>同じ形の鏡像</b>。回転では移り合えず、鏡映でだけ移り合う。<br>" +
      "<b>×7</b> にすると、近い調ほど円周上で近くなる（五度圏）。";
  } else {
    const ps = select(
      "進行",
      PRESETS.map((p) => ({ value: p.id, label: p.name, group: p.category })),
      player.presetId,
      (v) => {
        player.setPreset(v);
        renderControls();
      },
    );
    const tempo = h("input", { type: "range", min: "0.6", max: "3", step: "0.1", value: String(player.seq.secondsPerBeat) });
    tempo.addEventListener("input", () => player.setTempo(Number(tempo.value)));
    const key = keySelect(player.keyPc, (pc) => {
      player.setKey(pc);
      renderControls();
    });
    controls.append(
      h("div", { class: "hl-toolbar" }, ps.el, key.el, h("label", { class: "hl-field" }, "1 和音の秒数", tempo)),
      stepChips,
    );
    note.innerHTML =
      `${PRESETS.find((p) => p.id === player.presetId)!.description}<br>` +
      "各声部は <b>最短距離</b> で次の和音へ移る（声部連結）。中心付近の軌跡は多角形の <b>重心</b>（DFT の第 1 係数に比例）。";
    renderSteps();
  }
}

const stepChips = h("div", { class: "hl-steps" });
let renderedStep = -2;
function renderSteps() {
  stepChips.replaceChildren(
    ...player.steps.map((s, i) => {
      const b = h("button", { class: "hl-step", type: "button" }, s.label);
      if (s.func) b.style.borderBottom = `2px solid ${FUNC_COLORS[s.func]}`;
      b.dataset.i = String(i);
      return b;
    }),
  );
  renderedStep = -2;
}

player.onChange(() => {
  play.set(player.playing);
  if (player.mode === "chord") renderControls();
});
renderControls();

// ------------------------------------------------------------------ drawing
let layout = 0;
/** 声部ごとの表示角度（アンラップ済み） */
let voiceAngles: number[] = [];
let voiceFrom: number[] = [];
let voiceKey = "";
const trail: { x: number; y: number; c: string }[] = [];

function pcAngle(pc: number, m: number): number {
  const idx = (1 - m) * pc + m * chromaticToFifths(pc);
  return -Math.PI / 2 + (idx * Math.PI) / 6;
}

function nearestAngle(from: number, to: number): number {
  let d = to - from;
  d = ((((d + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) - Math.PI;
  return from + d;
}

loop((_t, dt) => {
  const { ctx, width: W, height: H } = view;
  const cur = player.current();
  const cx = W / 2;
  const cy = H / 2;
  const R = Math.min(W, H) * 0.38;
  layout = damp(layout, layoutTarget, 5, dt);
  const level = cur.playing ? Math.max(0.25, cur.level) : 0.35;

  // step chips
  if (player.mode === "progression" && renderedStep !== cur.stepIndex) {
    renderedStep = cur.stepIndex;
    stepChips.querySelectorAll<HTMLElement>(".hl-step").forEach((el) => el.classList.toggle("active", Number(el.dataset.i) === cur.stepIndex));
  }

  // 声部角度の更新
  const pcsPerVoice = cur.midis.map(mod12);
  const key = `${cur.chord.name}|${cur.midis.join(",")}|${cur.stepIndex}`;
  if (voiceAngles.length !== pcsPerVoice.length) {
    voiceAngles = pcsPerVoice.map((pc) => pcAngle(pc, layout));
    voiceFrom = voiceAngles.slice();
  }
  if (key !== voiceKey) {
    voiceKey = key;
    voiceFrom = voiceAngles.slice();
    if (flip) flip.t = 0;
  }
  const targets = pcsPerVoice.map((pc, i) => nearestAngle(voiceAngles[i]!, pcAngle(pc, layout)));
  let pts: [number, number][];
  if (flip && flip.t < 1) {
    flip.t = Math.min(1, flip.t + dt / 0.55);
    const e = easeInOut(flip.t);
    pts = targets.map((ta, i) => {
      const a0 = voiceFrom[i]!;
      const x = Math.cos(a0) + (Math.cos(ta) - Math.cos(a0)) * e;
      const y = Math.sin(a0) + (Math.sin(ta) - Math.sin(a0)) * e;
      return [cx + R * x, cy + R * y];
    });
    if (flip.t >= 1) {
      voiceAngles = targets.slice();
    }
  } else {
    flip = null;
    voiceAngles = voiceAngles.map((a, i) => damp(a, targets[i]!, 7, dt));
    pts = voiceAngles.map((a) => [cx + R * Math.cos(a), cy + R * Math.sin(a)]);
  }

  // ---- 背景
  ctx.clearRect(0, 0, W, H);
  ctx.save();
  ctx.strokeStyle = "rgba(255,255,255,0.08)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.stroke();
  // 12 角形の全対角線（うっすら）
  ctx.strokeStyle = "rgba(255,255,255,0.025)";
  for (let a = 0; a < 12; a++)
    for (let b = a + 1; b < 12; b++) {
      const pa = pcAngle(a, layout);
      const pb = pcAngle(b, layout);
      ctx.beginPath();
      ctx.moveTo(cx + R * Math.cos(pa), cy + R * Math.sin(pa));
      ctx.lineTo(cx + R * Math.cos(pb), cy + R * Math.sin(pb));
      ctx.stroke();
    }

  // 鏡映軸
  if (flip) {
    const axis = -Math.PI / 2 + ((1 - layout) * (flip.n / 2) + layout * (mod12(7 * flip.n) / 2)) * (Math.PI / 6);
    const alpha = Math.sin(Math.PI * flip.t);
    ctx.strokeStyle = `rgba(245,196,107,${0.7 * alpha})`;
    ctx.setLineDash([6, 6]);
    ctx.beginPath();
    ctx.moveTo(cx - R * 1.15 * Math.cos(axis), cy - R * 1.15 * Math.sin(axis));
    ctx.lineTo(cx + R * 1.15 * Math.cos(axis), cy + R * 1.15 * Math.sin(axis));
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // ---- 多角形（角度順に結ぶ）
  const order = pts
    .map((p, i) => ({ p, i, a: Math.atan2(p[1] - cy, p[0] - cx) }))
    .sort((a, b) => a.a - b.a);
  if (order.length >= 2) {
    const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, R);
    grad.addColorStop(0, pcColor(cur.chord.root, 0.28 * level + 0.05));
    grad.addColorStop(1, pcColor(cur.chord.root, 0.08));
    ctx.fillStyle = grad;
    ctx.strokeStyle = pcColor(cur.chord.root, 0.9);
    ctx.lineWidth = 2.2;
    ctx.shadowColor = pcColor(cur.chord.root, 0.8);
    ctx.shadowBlur = 18 * level;
    ctx.beginPath();
    order.forEach(({ p }, k) => (k ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.shadowBlur = 0;

    // 辺の間隔ラベル（円周上の半音数 or 五度数）
    const uniq = [...new Set(pcsPerVoice)];
    const sortedPcs = uniq
      .map((pc) => ({ pc, a: (pcAngle(pc, layoutTarget) + Math.PI * 2.5) % (Math.PI * 2) }))
      .sort((a, b) => a.a - b.a);
    if (!flip) {
      ctx.font = "600 13px var(--mono, monospace)";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      for (let k = 0; k < sortedPcs.length; k++) {
        const a = sortedPcs[k]!;
        const b = sortedPcs[(k + 1) % sortedPcs.length]!;
        const ia = layoutTarget ? chromaticToFifths(a.pc) : a.pc;
        const ib = layoutTarget ? chromaticToFifths(b.pc) : b.pc;
        const steps = mod12(ib - ia) || 12;
        const pa = pcAngle(a.pc, layout);
        const pb = pcAngle(b.pc, layout);
        const mx = (Math.cos(pa) + Math.cos(pb)) / 2;
        const my = (Math.sin(pa) + Math.sin(pb)) / 2;
        const len = Math.hypot(mx, my) || 1;
        const rr = len * R * 0.82;
        ctx.fillStyle = "rgba(255,255,255,0.75)";
        ctx.fillText(String(steps), cx + (mx / len) * rr, cy + (my / len) * rr);
      }
    }
  }

  // 重心の軌跡
  if (pts.length) {
    const gx = pts.reduce((s, p) => s + p[0], 0) / pts.length;
    const gy = pts.reduce((s, p) => s + p[1], 0) / pts.length;
    if (cur.playing && player.mode === "progression" && Math.abs(layout - layoutTarget) < 0.01) trail.push({ x: gx, y: gy, c: pcColor(cur.chord.root, 1) });
    if (trail.length > 600) trail.shift();
    ctx.lineWidth = 1.5;
    for (let i = 1; i < trail.length; i++) {
      const a = trail[i - 1]!;
      const b = trail[i]!;
      ctx.strokeStyle = b.c.replace("/ 1)", `/ ${(i / trail.length) * 0.7})`);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.arc(gx, gy, 3, 0, Math.PI * 2);
    ctx.fill();
  }

  // ---- 12 個のノード
  const active = new Set(pcsPerVoice);
  for (let pc = 0; pc < 12; pc++) {
    const a = pcAngle(pc, layout);
    const x = cx + R * Math.cos(a);
    const y = cy + R * Math.sin(a);
    const on = active.has(pc);
    const r = on ? 13 + 5 * level : 10;
    if (on) {
      ctx.shadowColor = pcColor(pc, 1);
      ctx.shadowBlur = 24 * level;
    }
    ctx.fillStyle = on ? pcColor(pc, 1) : "rgba(30,34,46,1)";
    ctx.strokeStyle = on ? "rgba(255,255,255,0.8)" : pcColor(pc, 0.5);
    ctx.lineWidth = on ? 2 : 1.2;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.fillStyle = on ? "#10131a" : "rgba(220,225,235,0.8)";
    ctx.font = `${on ? 700 : 500} ${on ? 12 : 11}px system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(pcName(pc, [1, 3, 8, 10].includes(pc)), x, y + 0.5);
    // 外側に数値
    ctx.fillStyle = "rgba(139,147,167,0.8)";
    ctx.font = "11px monospace";
    ctx.fillText(String(pc), cx + (R + 30) * Math.cos(a), cy + (R + 30) * Math.sin(a));
  }

  // 中央に和音名
  ctx.fillStyle = "rgba(232,235,242,0.92)";
  ctx.font = "700 26px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(cur.chord.name, cx, cy - 8);
  ctx.font = "13px monospace";
  ctx.fillStyle = "rgba(245,196,107,0.9)";
  ctx.fillText(cur.chord.quality.justRatio.join(" : "), cx, cy + 16);
  ctx.restore();

  // ---- 読み出し
  kbd.setActive(cur.midis);
  updateReadout(cur.chord, cur.midis, cur.freqs);
});

let lastReadout = "";
function updateReadout(chord: Chord, midis: number[], freqs: number[]) {
  const pcs = [...new Set(midis.map(mod12))].sort((a, b) => a - b);
  const steps = pcs.map((p, i) => mod12((pcs[(i + 1) % pcs.length] ?? p) - p) || 12);
  const text =
    `<b>${chord.name}</b>  ${chord.quality.label}\n` +
    `pc 集合     {${pcs.join(", ")}}\n` +
    `円周の間隔  (${steps.join(", ")})  Σ = 12\n` +
    `純正比      ${chord.quality.justRatio.join(" : ")}\n` +
    `周波数 Hz   ${freqs.map((f) => f.toFixed(1)).join(", ")}\n` +
    (lastOp ? `\n<span class="hl-math">${lastOp}</span>` : "");
  if (text !== lastReadout) {
    readout.innerHTML = text;
    lastReadout = text;
  }
}

function easeInOut(t: number): number {
  return t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
}
