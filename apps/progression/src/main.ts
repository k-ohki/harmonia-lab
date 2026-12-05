/**
 * ⑥ 進行 — コード進行を「空間内の軌道」と「緊張の山と谷」として見る。
 *
 *  左：3 声の和音空間（Tymoczko）。断面の三角形 = 隣り合う声部の間隔 (b−a, c−b, 12−(c−a)) の重心座標、
 *      高さ = 3 声の平均音高。増三和音 (4,4,4) が中心、長・短三和音はそのすぐ近く。
 *      滑らかな声部連結 = 空間内の短い移動。
 *  右上：五度圏上の根音の軌跡（ii–V–I は反時計回りに 1 歩ずつ）。
 *  右中：和音の DFT 係数 |f1..f6|（移調で不変な「和音の性格」）。
 *  下：緊張度（不協和度）の時系列。T（緑）/ S（青）/ D（赤）。
 */
import {
  timbreDissonance,
  chromaticToFifths,
  DFT_LABELS,
  freqToMidi,
  magnitudes,
  mod12,
  pcDft,
  pcName,
  PRESETS,
} from "@harmonia/theory";
import { ChordPlayer, type ChordMeta, onSoundSettings, soundControls } from "@harmonia/audio";
import {
  createCanvas,
  createShell,
  damp,
  dragOrbit,
  FUNC_COLORS,
  h,
  keySelect,
  loop,
  mul4,
  orbitView,
  pcColor,
  perspective,
  playButton,
  select,
  transformPoint,
  tuningControl,
} from "@harmonia/ui";

const player = new ChordPlayer();
player.setMode("progression");
player.setPreset("cadence");
const shell = createShell({ title: "⑥ 進行", subtitle: "進行 = 和音空間の軌道、機能 = 緊張の山と谷", current: "progression" });

// ------------------------------------------------------------------ toolbar
const play = playButton((on) => player.toggle(on));
const presetSel = select(
  "進行",
  [...PRESETS.map((p) => ({ value: p.id, label: p.name, group: p.category })), { value: "custom", label: "自分で入力…", group: "自分で" }],
  player.presetId,
  (v) => {
    if (v === "custom") {
      customBox.style.display = "flex";
      applyCustom();
    } else {
      customBox.style.display = "none";
      player.setPreset(v);
    }
    onStepsChanged();
  },
);
const keySel = keySelect(player.keyPc, (pc) => {
  player.setKey(pc);
  onStepsChanged();
});
const tempo = h("input", { type: "range", min: "0.6", max: "3", step: "0.1", value: String(player.seq.secondsPerBeat) });
tempo.addEventListener("input", () => player.setTempo(Number(tempo.value)));
shell.toolbar.append(play.el, presetSel.el, keySel.el, tuningControl(player.tuning, (t) => player.setTuning(t)).el, h("label", { class: "hl-field" }, "1 和音の秒数", tempo));
shell.toolbar.append(soundControls());

const customInput = h("input", { type: "text", value: player.customRoman, style: "flex:1;min-width:200px;background:var(--panel);color:var(--text);border:1px solid var(--line);border-radius:8px;padding:7px 10px;font:inherit" });
const customErr = h("span", { class: "hl-note" });
const customBox = h(
  "div",
  { class: "hl-toolbar", style: "display:none" },
  h("span", { class: "hl-note" }, "ローマ数字："),
  customInput,
  h("button", { class: "hl-btn", type: "button", onclick: () => applyCustom() }, "適用"),
  customErr,
);
customInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") applyCustom();
});
shell.toolbar.after(customBox);

function applyCustom() {
  try {
    player.setCustom(customInput.value);
    customErr.textContent = "例: I vi IV V7 / ii7 V7 IM7 / I bVII IV I";
    onStepsChanged();
  } catch (e) {
    customErr.textContent = `読めません: ${(e as Error).message}`;
  }
}

// ------------------------------------------------------------------ layout
const spacePanel = h("section", { class: "hl-panel", style: "padding:0;overflow:hidden" });
const spaceView = createCanvas(spacePanel, { aspect: 0.8, maxHeight: 560 });
spaceView.canvas.style.cursor = "grab";
const rightCol = h("div", { style: "display:flex;flex-direction:column;gap:14px" });
const circlePanel = h("section", { class: "hl-panel" }, h("h2", {}, "五度圏上の根音"));
const circleView = createCanvas(circlePanel, { aspect: 0.62, maxHeight: 250 });
const dftPanel = h("section", { class: "hl-panel" }, h("h2", {}, "和音の DFT |fₖ|（移調で不変）"));
const dftView = createCanvas(dftPanel, { aspect: 0.5, maxHeight: 220 });
rightCol.append(circlePanel, dftPanel);
shell.main.append(h("div", { class: "hl-grid2" }, spacePanel, rightCol));

const tensionPanel = h("section", { class: "hl-panel" }, h("h2", {}, "緊張度（不協和度）の時系列"));
const tensionView = createCanvas(tensionPanel, { height: 170 });
const stepChips = h("div", { class: "hl-steps", style: "margin-top:8px" });
const presetDesc = h("div", { class: "hl-note", style: "margin-top:8px" });
tensionPanel.append(stepChips, presetDesc);
shell.main.append(tensionPanel);
const note = h("section", { class: "hl-panel hl-note" });
shell.main.append(note);
note.innerHTML =
  "<b>左の三角柱</b>：各和音の 3 声を低い順に a ≤ b ≤ c とし、間隔 (b−a, c−b, 12−(c−a)) を三角形の重心座標に、平均音高を高さにした点。" +
  "中心は 12 を 3 等分した増三和音。長・短三和音は中心のすぐ近くにあるので、どこへでも少しの移動で行ける ＝ <b>滑らかに連結できる</b>理由。" +
  "角は 3 声が重なる（ユニゾン）点。<br>" +
  "<b>右上</b>：根音が五度圏を 1 歩ずつ反時計回りに進むのが「強進行」（ii→V→I）。<br>" +
  "<b>下</b>：いまの音色の部分音どうしの唸りから計算した不協和度。D（属和音、赤）で山、T（主和音、緑）で谷 ＝ 緊張と解決。";

// ------------------------------------------------------------------ data per step
const trail: { p: [number, number, number]; pc: number }[] = [];
let stepTension: number[] = [];
function onStepsChanged() {
  stepTension = player.steps.map((s) => timbreDissonance(player.freqsOf(s.midis, s.chord), player.engine.timbre));
  stepChips.replaceChildren(
    ...player.steps.map((s, i) => {
      const b = h("span", { class: "hl-step" }, `${s.label} = ${s.chord.name}`);
      if (s.func) b.style.borderBottom = `3px solid ${FUNC_COLORS[s.func]}`;
      b.dataset.i = String(i);
      return b;
    }),
  );
  trail.length = 0;
  const p = PRESETS.find((x) => x.id === player.presetId);
  presetDesc.innerHTML = p ? `<b>${p.name}</b>（${p.category}）：${p.description}` : `<b>自分で入力</b>：${player.customRoman}`;
}
player.onChange(() => play.set(player.playing));
onSoundSettings(() => onStepsChanged());
onStepsChanged();

// ------------------------------------------------------------------ chord-space mapping
const TRI = [
  [0, 1],
  [-Math.sqrt(3) / 2, -0.5],
  [Math.sqrt(3) / 2, -0.5],
] as const;

const XS = 2.6;
/** 3 声（MIDI 実数）→ 三角柱内の点 [x, y(高さ), z] */
function chordPoint(midis: number[]): [number, number, number] {
  const v = [...midis].sort((a, b) => a - b);
  const a = v[0]!;
  const b = v[1] ?? a;
  const c = v[2] ?? b;
  let i1 = b - a;
  let i2 = c - b;
  let i3 = 12 - (c - a);
  if (i3 < 0) {
    // 1 オクターブを超える配置は断面の外になるので縁へ寄せる
    const s = i1 + i2;
    i1 = (i1 / s) * 12;
    i2 = (i2 / s) * 12;
    i3 = 0;
  }
  const x = (i1 * TRI[0][0] + i2 * TRI[1][0] + i3 * TRI[2][0]) / 12;
  const z = (i1 * TRI[0][1] + i2 * TRI[1][1] + i3 * TRI[2][1]) / 12;
  const mean = (a + b + c) / 3;
  return [x * XS, (mean - 64) / 9, z * XS];
}

// ------------------------------------------------------------------ frame
const cam = { yaw: 0.4, pitch: 0.7, dragging: false };
dragOrbit(spaceView.canvas, cam);
let shownTension = 0;
let renderedStep = -2;
const tensionHistory: { t: number; v: number }[] = [];

loop((t, dt) => {
  const cur = player.current();
  const level = cur.playing ? Math.max(0.3, cur.level) : 0.5;
  const contMidis = cur.freqs.map(freqToMidi);
  if (!cam.dragging) cam.yaw += dt * 0.1;

  if (renderedStep !== cur.stepIndex) {
    renderedStep = cur.stepIndex;
    stepChips.querySelectorAll<HTMLElement>(".hl-step").forEach((el) => el.classList.toggle("active", Number(el.dataset.i) === cur.stepIndex));
  }

  const tension = cur.freqs.length ? timbreDissonance(cur.freqs, player.engine.timbre) : 0;
  shownTension = damp(shownTension, tension, 10, dt);
  if (cur.playing) {
    tensionHistory.push({ t, v: shownTension });
    while (tensionHistory.length && tensionHistory[0]!.t < t - 12) tensionHistory.shift();
  }

  // 4 声の和音は上 3 声で表す
  drawSpace([...contMidis].sort((a, b) => a - b).slice(-3), cur, level);
  drawCircle(cur);
  drawDft(cur);
  drawTension(cur, t);
});

function drawSpace(midis: number[], cur: ChordMeta & { playing: boolean }, level: number) {
  const { ctx, width: W, height: H } = spaceView;
  ctx.fillStyle = "#0b0d12";
  ctx.fillRect(0, 0, W, H);
  const mvp = mul4(perspective(0.8, W / H, 0.1, 50), orbitView(cam.yaw, cam.pitch, 7.6));
  const S = (p: [number, number, number]): [number, number, number] => {
    const q = transformPoint(mvp, p[0], p[1], p[2]);
    return [(q[0] / q[3] * 0.5 + 0.5) * W, (0.5 - (q[1] / q[3]) * 0.5) * H, q[3]];
  };
  // 三角柱
  const y0 = -1.2;
  const y1 = 1.2;
  const corners = TRI.map(([x, z]) => [x * XS, z * XS] as const);
  ctx.lineWidth = 1;
  for (let k = 0; k < 3; k++) {
    const [xa, za] = corners[k]!;
    const [xb, zb] = corners[(k + 1) % 3]!;
    for (const y of [y0, 0, y1]) {
      const p = S([xa, y, za]);
      const q = S([xb, y, zb]);
      ctx.strokeStyle = y === 0 ? "rgba(255,255,255,0.06)" : "rgba(255,255,255,0.16)";
      ctx.beginPath();
      ctx.moveTo(p[0], p[1]);
      ctx.lineTo(q[0], q[1]);
      ctx.stroke();
    }
    const p = S([xa, y0, za]);
    const q = S([xa, y1, za]);
    ctx.strokeStyle = "rgba(255,255,255,0.16)";
    ctx.beginPath();
    ctx.moveTo(p[0], p[1]);
    ctx.lineTo(q[0], q[1]);
    ctx.stroke();
  }
  // 床の三角形
  {
    const ps = corners.map(([x, z]) => S([x * 1, y0, z * 1]));
    ctx.fillStyle = "rgba(127,180,255,0.05)";
    ctx.beginPath();
    ps.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
    ctx.closePath();
    ctx.fill();
  }
  // 中心軸（増三和音）
  {
    const p = S([0, y0, 0]);
    const q = S([0, y1, 0]);
    ctx.setLineDash([4, 5]);
    ctx.strokeStyle = "rgba(245,196,107,0.35)";
    ctx.beginPath();
    ctx.moveTo(p[0], p[1]);
    ctx.lineTo(q[0], q[1]);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = "rgba(245,196,107,0.8)";
    ctx.font = "11px system-ui, sans-serif";
    ctx.fillText("増三和音 (4,4,4)", p[0] + 6, p[1] + 12);
  }
  // 角のラベル
  ctx.fillStyle = "rgba(139,147,167,0.8)";
  ctx.font = "11px system-ui, sans-serif";
  // 角：(12,0,0) は b=c、(0,12,0) は a=b、(0,0,12) は 3 声ユニゾン
  corners.forEach(([x, z], k) => {
    const p = S([x, y1, z]);
    ctx.fillText(["b = c", "a = b", "a = b = c"][k]!, p[0] + 4, p[1] - 4);
  });

  // 長・短三和音の基準点（断面上の位置）
  // 床に、長・短三和音のすべての転回形の位置を示す
  for (const [ivs, label, col] of [
    [[[60, 64, 67], [64, 67, 72], [67, 72, 76]], "長", "rgba(123,224,176,0.8)"],
    [[[60, 63, 67], [63, 67, 72], [67, 72, 75]], "短", "rgba(127,180,255,0.8)"],
  ] as const) {
    for (const iv of ivs) {
      const base = chordPoint([...iv]);
      const p = S([base[0], y0, base[2]]);
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(p[0], p[1], 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillText(label, p[0] + 5, p[1] + 4);
    }
  }

  // 全ステップの点
  player.steps.forEach((s) => {
    const p = S(chordPoint([...s.midis].sort((a, b) => a - b).slice(-3)));
    ctx.fillStyle = pcColor(s.chord.root, 0.5);
    ctx.beginPath();
    ctx.arc(p[0], p[1], 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(232,235,242,0.7)";
    ctx.font = "11px system-ui, sans-serif";
    ctx.fillText(s.chord.name, p[0] + 6, p[1] - 6);
  });

  // 現在点と軌跡
  if (midis.length >= 2) {
    const cp = chordPoint(midis);
    if (cur.playing) {
      trail.push({ p: cp, pc: cur.chord.root });
      if (trail.length > 900) trail.shift();
    }
    ctx.lineWidth = 2;
    for (let i = 1; i < trail.length; i++) {
      const a = S(trail[i - 1]!.p);
      const b = S(trail[i]!.p);
      ctx.strokeStyle = pcColor(trail[i]!.pc, (i / trail.length) * 0.85);
      ctx.beginPath();
      ctx.moveTo(a[0], a[1]);
      ctx.lineTo(b[0], b[1]);
      ctx.stroke();
    }
    // 床への影
    const sp = S(cp);
    const fp = S([cp[0], y0, cp[2]]);
    ctx.strokeStyle = "rgba(255,255,255,0.15)";
    ctx.setLineDash([2, 4]);
    ctx.beginPath();
    ctx.moveTo(sp[0], sp[1]);
    ctx.lineTo(fp[0], fp[1]);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = pcColor(cur.chord.root, 1);
    ctx.shadowColor = pcColor(cur.chord.root, 1);
    ctx.shadowBlur = 20 * level;
    ctx.beginPath();
    ctx.arc(sp[0], sp[1], 6 + 2 * level, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
  }
  ctx.fillStyle = "rgba(232,235,242,0.95)";
  ctx.font = "700 22px system-ui, sans-serif";
  ctx.fillText(cur.chord.name, 14, 30);
  ctx.font = "12px monospace";
  ctx.fillStyle = "rgba(139,147,167,0.9)";
  const v = [...cur.midis].sort((a, b) => a - b);
  ctx.fillText(`声部 ${v.map((m) => pcName(m)).join(" ")}   間隔 (${v[1]! - v[0]!}, ${(v[2] ?? v[1]!) - v[1]!}, ${12 - ((v[2] ?? v[1]!) - v[0]!)})`, 14, 50);
  ctx.fillText("和音空間の断面 × 平均音高（4 声は上 3 声。ドラッグで回転）", 14, H - 12);
}

function drawCircle(cur: ChordMeta) {
  const { ctx, width: W, height: H } = circleView;
  ctx.clearRect(0, 0, W, H);
  const cx = W / 2;
  const cy = H / 2 + 4;
  const R = Math.min(W, H) * 0.38;
  const ang = (pc: number) => -Math.PI / 2 + (chromaticToFifths(pc) * Math.PI) / 6;
  ctx.strokeStyle = "rgba(255,255,255,0.1)";
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.stroke();
  // 調の主音
  const key = player.keyPc;
  // 進行の根音の経路
  const roots = player.steps.map((s) => s.chord.root);
  ctx.lineWidth = 2;
  for (let i = 0; i < roots.length - 1; i++) {
    const a = ang(roots[i]!);
    const b = ang(roots[i + 1]!);
    const ax = cx + R * 0.82 * Math.cos(a);
    const ay = cy + R * 0.82 * Math.sin(a);
    const bx = cx + R * 0.82 * Math.cos(b);
    const by = cy + R * 0.82 * Math.sin(b);
    ctx.strokeStyle = i === cur.stepIndex - 1 ? pcColor(roots[i + 1]!, 0.95) : "rgba(255,255,255,0.18)";
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.quadraticCurveTo(cx + (ax + bx - 2 * cx) * 0.25, cy + (ay + by - 2 * cy) * 0.25, bx, by);
    ctx.stroke();
  }
  for (let pc = 0; pc < 12; pc++) {
    const a = ang(pc);
    const x = cx + R * Math.cos(a);
    const y = cy + R * Math.sin(a);
    const isRoot = pc === cur.chord.root;
    const inChord = cur.chord.pcs.includes(pc);
    ctx.beginPath();
    ctx.arc(x, y, isRoot ? 13 : 10, 0, Math.PI * 2);
    ctx.fillStyle = isRoot ? pcColor(pc, 1) : inChord ? pcColor(pc, 0.45) : "#151925";
    ctx.fill();
    ctx.strokeStyle = pc === key ? "rgba(245,196,107,0.95)" : pcColor(pc, 0.5);
    ctx.lineWidth = pc === key ? 2 : 1;
    ctx.stroke();
    ctx.fillStyle = isRoot ? "#10131a" : "rgba(232,235,242,0.85)";
    ctx.font = "600 11px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(pcName(pc, [1, 3, 8, 10].includes(pc)), x, y + 0.5);
  }
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  // 機能
  if (cur.func) {
    ctx.fillStyle = FUNC_COLORS[cur.func];
    ctx.font = "700 20px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(cur.func, cx, cy + 7);
    ctx.textAlign = "left";
  }
}

function drawDft(cur: ChordMeta) {
  const { ctx, width: W, height: H } = dftView;
  ctx.clearRect(0, 0, W, H);
  const pcs = [...new Set(cur.chord.pcs.map(mod12))];
  const mags = magnitudes(pcDft(pcs)).slice(1);
  const n = pcs.length;
  const bw = W / 6;
  for (let k = 0; k < 6; k++) {
    const v = mags[k]! / n;
    const hgt = v * (H - 40);
    const x = k * bw + bw * 0.18;
    ctx.fillStyle = k === 4 ? pcColor(cur.chord.root, 0.9) : "rgba(127,180,255,0.6)";
    ctx.fillRect(x, H - 22 - hgt, bw * 0.64, hgt);
    ctx.fillStyle = "rgba(232,235,242,0.85)";
    ctx.font = "11px monospace";
    ctx.textAlign = "center";
    ctx.fillText(v.toFixed(2), x + bw * 0.32, H - 26 - hgt);
    ctx.fillStyle = "rgba(139,147,167,0.9)";
    ctx.font = "10px system-ui, sans-serif";
    ctx.fillText(DFT_LABELS[k + 1]!.replace(/^\|f\d\| /, `f${k + 1} `), x + bw * 0.32, H - 6);
  }
  ctx.textAlign = "left";
}

function drawTension(cur: ChordMeta & { playing: boolean }, t: number) {
  const { ctx, width: W, height: H } = tensionView;
  ctx.clearRect(0, 0, W, H);
  const steps = player.steps;
  if (!steps.length) return;
  const maxT = Math.max(...stepTension, 0.5) * 1.15;
  const bw = W / steps.length;
  // ステップごとの棒
  steps.forEach((s, i) => {
    const v = stepTension[i] ?? 0;
    const hgt = (v / maxT) * (H - 30);
    const col = s.func ? FUNC_COLORS[s.func] : pcColor(s.chord.root, 1);
    ctx.globalAlpha = i === cur.stepIndex ? 0.9 : 0.35;
    ctx.fillStyle = col;
    ctx.fillRect(i * bw + bw * 0.15, H - 18 - hgt, bw * 0.7, hgt);
    ctx.globalAlpha = 1;
    ctx.fillStyle = "rgba(232,235,242,0.85)";
    ctx.font = "11px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(s.chord.name, i * bw + bw / 2, H - 4);
  });
  // 実時間の緊張度（右から左へ流れる線）
  if (tensionHistory.length > 1) {
    ctx.strokeStyle = "rgba(245,196,107,0.9)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    tensionHistory.forEach((p, i) => {
      const x = W - ((t - p.t) / 12) * W;
      const y = H - 18 - (p.v / maxT) * (H - 30);
      if (i) ctx.lineTo(x, y);
      else ctx.moveTo(x, y);
    });
    ctx.stroke();
  }
  ctx.textAlign = "left";
  ctx.fillStyle = "rgba(245,196,107,0.9)";
  ctx.font = "11px monospace";
  ctx.fillText(`いまの不協和度 ${shownTension.toFixed(3)}（黄線：直近 12 秒）`, 8, 14);
}
