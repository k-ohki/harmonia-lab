/**
 * ④ トネッツ — 三和音は三角形、P/L/R は辺での裏返し、進行は経路。
 * 格子 (x, y) ↦ 7x + 4y (mod 12)。核 ⟨(4,−1), (0,3)⟩ で割るとトーラスになる。
 */
import {
  type Chord,
  identifyChord,
  latticePc,
  latticeToTorus,
  makeChord,
  mod12,
  neoRiemann,
  type NeoRiemann,
  pcName,
  PRESETS,
  toCartesian,
  triadTriangle,
  triangleCentroid,
  voiceLeadingDistance,
} from "@harmonia/theory";
import { ChordPlayer, soundControls } from "@harmonia/audio";
import {
  createCanvas,
  createShell,
  damp,
  dragOrbit,
  h,
  keySelect,
  loop,
  mul4,
  orbitView,
  pcColor,
  perspective,
  playButton,
  segmented,
  select,
  transformPoint,
  tuningControl,
} from "@harmonia/ui";

const player = new ChordPlayer();
const shell = createShell({ title: "④ トネッツ", subtitle: "三和音 = 三角形、P/L/R = 辺で裏返す、進行 = 経路", current: "tonnetz" });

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
    history.length = 0;
    renderControls();
  },
);
type ViewMode = "plane" | "torus";
let viewMode: ViewMode = "plane";
let torusMix = 0;
const viewCtl = segmented(
  [
    { value: "plane", label: "平面" },
    { value: "torus", label: "トーラス" },
  ] as const,
  viewMode,
  (v) => (viewMode = v),
);
shell.toolbar.append(play.el, modeCtl.el, tuningControl(player.tuning, (t) => player.setTuning(t)).el, viewCtl.el);
shell.toolbar.append(soundControls());

// ------------------------------------------------------------------ layout
const panel = h("section", { class: "hl-panel", style: "padding:0;overflow:hidden" });
shell.main.append(panel);
const view = createCanvas(panel, { aspect: 0.62, maxHeight: 620 });
view.canvas.style.cursor = "pointer";
const side = h("section", { class: "hl-panel", style: "display:flex;flex-direction:column;gap:10px" });
const controls = h("div", { style: "display:flex;flex-direction:column;gap:10px" });
const readout = h("div", { class: "hl-readout" });
const note = h("div", { class: "hl-note" });
side.append(controls, readout);
shell.main.append(h("div", { class: "hl-grid2" }, side, h("section", { class: "hl-panel" }, note)));

let lastOp = "";
const stepChips = h("div", { class: "hl-steps" });

function neo(op: NeoRiemann) {
  const c = player.chord;
  if (c.quality.id !== "maj" && c.quality.id !== "min") {
    player.setChord(makeChord(c.root, "maj"));
    return;
  }
  const next = neoRiemann(c, op);
  const shared = c.pcs.filter((p) => next.pcs.includes(p)).map((p) => pcName(p));
  lastOp = `${op}: ${c.name} → ${next.name}  共有音 {${shared.join(", ")}}  声部移動 ${voiceLeadingDistance(c.pcs, next.pcs)} 半音`;
  player.setChord(next);
}

function renderControls() {
  controls.replaceChildren();
  if (player.mode === "chord") {
    const ops = h("div", { class: "hl-steps" });
    for (const op of ["P", "L", "R"] as const) {
      const b = h("button", { class: "hl-btn", type: "button", style: "min-width:52px;font-size:16px;font-weight:700" }, op);
      b.addEventListener("click", () => neo(op));
      ops.append(b);
    }
    const seqs = h("div", { class: "hl-steps" });
    for (const path of ["PLRPLR", "PLPLPL", "RLRLRLRLRLRLRLRLRLRLRLRL", "PRPRPRPR"]) {
      const b = h("button", { class: "hl-step", type: "button" }, path.length > 10 ? `${path.slice(0, 6)}…（24 歩）` : path);
      b.addEventListener("click", () => walk(path));
      seqs.append(b);
    }
    controls.append(h("h2", {}, "変換（三角形をタップしても選べる）"), ops, h("h2", {}, "変換の連鎖を歩く"), seqs);
  } else {
    const ps = select(
      "進行",
      PRESETS.map((p) => ({ value: p.id, label: p.name, group: p.category })),
      player.presetId,
      (v) => {
        player.setPreset(v);
        history.length = 0;
        renderControls();
      },
    );
    const key = keySelect(player.keyPc, (pc) => {
      player.setKey(pc);
      history.length = 0;
      renderControls();
    });
    const tempo = h("input", { type: "range", min: "0.6", max: "3", step: "0.1", value: String(player.seq.secondsPerBeat) });
    tempo.addEventListener("input", () => player.setTempo(Number(tempo.value)));
    stepChips.replaceChildren(
      ...player.steps.map((s, i) => {
        const b = h("span", { class: "hl-step" }, s.label);
        b.dataset.i = String(i);
        return b;
      }),
    );
    controls.append(h("div", { class: "hl-toolbar" }, ps.el, key.el, h("label", { class: "hl-field" }, "1 和音の秒数", tempo)), stepChips);
  }
  note.innerHTML =
    "<b>横</b> は完全五度 (+7)、<b>右上</b> は長三度 (+4)、<b>右下</b> は短三度 (+3)。<br>" +
    "上向きの三角形が長三和音、下向きが短三和音。隣の三角形とは 2 音を共有する。<br>" +
    "<b>P</b>（平行）・<b>L</b>（導音交換）・<b>R</b>（相対）は共有する辺で三角形を裏返す操作で、動く音は 1 つだけ。<br>" +
    "平面は同じ 12 音が繰り返す <b>被覆空間</b>。同じ音を貼り合わせるとトーラス（ドーナツ）になる。<br>" +
    "<b>PLRPLR</b> は 1 つの音（例 C）を囲む六角形を一周する（C を含む 6 つの三和音）。<br>" +
    "<b>PLPLPL</b> は長三度方向の帯をまっすぐ進み、平面では元に戻らないが、トーラスでは 6 歩で一周して閉じる（六音音階サイクル）。<br>" +
    "<b>RL の繰り返し</b> は五度方向の帯で、24 歩で 24 個すべての長・短三和音を通って戻る。";
}

let walkTimer: number | null = null;
function walk(path: string) {
  if (walkTimer) clearInterval(walkTimer);
  let i = 0;
  if (!player.playing) {
    void player.start().then(() => play.set(true));
  }
  walkTimer = window.setInterval(() => {
    if (i >= path.length || player.mode !== "chord") {
      if (walkTimer) clearInterval(walkTimer);
      walkTimer = null;
      return;
    }
    neo(path[i] as NeoRiemann);
    i++;
  }, 650);
}

player.onChange(() => play.set(player.playing));
renderControls();

// ------------------------------------------------------------------ tap to select triangle
view.canvas.addEventListener("click", (e) => {
  if (viewMode !== "plane" || player.mode !== "chord") return;
  const rect = view.canvas.getBoundingClientRect();
  const [lx, ly] = screenToLattice(e.clientX - rect.left, e.clientY - rect.top);
  const fx = Math.floor(lx);
  const fy = Math.floor(ly);
  const u = lx - fx;
  const v = ly - fy;
  let chord: Chord;
  let tri: [number, number][];
  if (u + v < 1) {
    chord = makeChord(latticePc(fx, fy), "maj");
    tri = [[fx, fy], [fx + 1, fy], [fx, fy + 1]];
  } else {
    chord = makeChord(latticePc(fx, fy + 1), "min");
    tri = [[fx, fy + 1], [fx + 1, fy + 1], [fx + 1, fy]];
  }
  forcedTri = tri;
  lastOp = `タップ: ${chord.name}`;
  player.setChord(chord);
});

// ------------------------------------------------------------------ state
const cam2 = { x: 1.2, y: 0.8, scale: 74 };
const cam3 = { yaw: 0.5, pitch: 0.55, dragging: false };
dragOrbit(view.canvas, cam3);
let forcedTri: [number, number][] | null = null;
let currentKey = "";
let curTri: [number, number][] | null = null;
let fromTri: [number, number][] | null = null;
let animT = 1;
const history: { x: number; y: number; pc: number }[] = [];

function screenToLattice(sx: number, sy: number): [number, number] {
  const { width: W, height: H } = view;
  const [ccx, ccy] = toCartesian(cam2.x, cam2.y);
  const px = (sx - W / 2) / cam2.scale + ccx;
  const py = -(sy - H / 2) / cam2.scale + ccy;
  const y = py / (Math.sqrt(3) / 2);
  const x = px - 0.5 * y;
  return [x, y];
}

function updateTriangle(chord: Chord, key: string) {
  if (key === currentKey) return;
  currentKey = key;
  // 七の和音は土台の三和音の三角形で表す
  const base = { maj: "maj", "7": "maj", maj7: "maj", min: "min", m7: "min" }[chord.quality.id];
  if (!base) {
    curTri = null;
    fromTri = null;
    return;
  }
  chord = makeChord(chord.root, base);
  const anchor = history.length ? history[history.length - 1]! : curTri ? triangleCentroid(curTri) : { x: 1, y: 0.5 };
  const tri = forcedTri ?? triadTriangle(chord, anchor);
  forcedTri = null;
  fromTri = curTri;
  curTri = tri;
  animT = 0;
  const c = triangleCentroid(tri);
  history.push({ x: c.x, y: c.y, pc: chord.root });
  if (history.length > 40) history.shift();
}

/** アニメーション中の三角形の頂点（共有頂点は固定、動く 1 点だけ裏返る） */
function animatedTri(): [number, number][] | null {
  if (!curTri) return null;
  if (!fromTri || animT >= 1) return curTri;
  const e = animT < 0.5 ? 2 * animT * animT : 1 - (-2 * animT + 2) ** 2 / 2;
  const key = (p: [number, number]) => `${p[0]},${p[1]}`;
  const fromSet = new Set(fromTri.map(key));
  const toSet = new Set(curTri.map(key));
  const shared = curTri.filter((p) => fromSet.has(key(p))).length;
  if (shared !== 2) {
    // 隣接していない：全体を移動
    const c0 = triangleCentroid(fromTri);
    const c1 = triangleCentroid(curTri);
    return curTri.map(([x, y]) => [x + (c0.x - c1.x) * (1 - e), y + (c0.y - c1.y) * (1 - e)]);
  }
  const oldOdd = fromTri.find((p) => !toSet.has(key(p)))!;
  return curTri.map((p) => (fromSet.has(key(p)) ? p : [oldOdd[0] + (p[0] - oldOdd[0]) * e, oldOdd[1] + (p[1] - oldOdd[1]) * e]));
}

// ------------------------------------------------------------------ frame
let renderedStep = -2;
loop((_t, dt) => {
  const cur = player.current();
  updateTriangle(cur.chord, `${cur.chord.name}|${cur.stepIndex}|${player.mode}`);
  animT = Math.min(1, animT + dt / 0.45);
  torusMix = damp(torusMix, viewMode === "torus" ? 1 : 0, 6, dt);
  if (!cam3.dragging) cam3.yaw += dt * 0.15;
  const level = cur.playing ? Math.max(0.3, cur.level) : 0.5;

  if (player.mode === "progression" && renderedStep !== cur.stepIndex) {
    renderedStep = cur.stepIndex;
    stepChips.querySelectorAll<HTMLElement>(".hl-step").forEach((el) => el.classList.toggle("active", Number(el.dataset.i) === cur.stepIndex));
  }

  // カメラは現在の三角形を追う
  if (curTri) {
    const c = triangleCentroid(curTri);
    cam2.x = damp(cam2.x, c.x, 2.2, dt);
    cam2.y = damp(cam2.y, c.y, 2.2, dt);
  }
  cam2.scale = Math.max(34, Math.min(90, view.width / 13));

  const { ctx, width: W, height: H } = view;
  ctx.fillStyle = "#0b0d12";
  ctx.fillRect(0, 0, W, H);
  if (torusMix < 0.5) drawPlane(cur.chord, cur.midis.map(mod12), level, 1 - torusMix * 2);
  else drawTorus(cur.chord, cur.midis.map(mod12), level, (torusMix - 0.5) * 2);
  updateReadout(cur.chord);
});

function L2S(x: number, y: number): [number, number] {
  const { width: W, height: H } = view;
  const [cx, cy] = toCartesian(x, y);
  const [ccx, ccy] = toCartesian(cam2.x, cam2.y);
  return [W / 2 + (cx - ccx) * cam2.scale, H / 2 - (cy - ccy) * cam2.scale];
}

function drawPlane(chord: Chord, activePcs: number[], level: number, alpha: number) {
  const { ctx } = view;
  ctx.save();
  ctx.globalAlpha = alpha;
  const active = new Set(activePcs);
  const x0 = Math.floor(cam2.x) - 9;
  const x1 = Math.floor(cam2.x) + 9;
  const y0 = Math.floor(cam2.y) - 6;
  const y1 = Math.floor(cam2.y) + 6;

  // 三角形（長 = 上向き、短 = 下向き）
  for (let x = x0; x <= x1; x++)
    for (let y = y0; y <= y1; y++) {
      const up: [number, number][] = [[x, y], [x + 1, y], [x, y + 1]];
      const down: [number, number][] = [[x + 1, y], [x, y + 1], [x + 1, y + 1]];
      for (const [tri, isMaj] of [[up, true], [down, false]] as const) {
        const root = isMaj ? latticePc(x, y) : latticePc(x, y + 1);
        const same = chord.root === root && chord.quality.id === (isMaj ? "maj" : "min");
        ctx.beginPath();
        tri.forEach(([a, b], i) => {
          const [sx, sy] = L2S(a, b);
          if (i) ctx.lineTo(sx, sy);
          else ctx.moveTo(sx, sy);
        });
        ctx.closePath();
        ctx.fillStyle = same ? pcColor(root, 0.14) : pcColor(root, isMaj ? 0.045 : 0.025);
        ctx.fill();
        // 和音名（小さく）
        const c = triangleCentroid(tri);
        const [sx, sy] = L2S(c.x, c.y);
        ctx.fillStyle = "rgba(139,147,167,0.45)";
        if (cam2.scale > 50) {
          ctx.font = "10px system-ui, sans-serif";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(makeChord(root, isMaj ? "maj" : "min").name, sx, sy);
        }
      }
    }

  // 辺
  ctx.lineWidth = 1;
  for (let x = x0; x <= x1; x++)
    for (let y = y0; y <= y1; y++) {
      const p = L2S(x, y);
      for (const [dx, dy, col] of [
        [1, 0, "rgba(255,255,255,0.13)"],
        [0, 1, "rgba(255,255,255,0.09)"],
        [1, -1, "rgba(255,255,255,0.06)"],
      ] as const) {
        const q = L2S(x + dx, y + dy);
        ctx.strokeStyle = col;
        ctx.beginPath();
        ctx.moveTo(p[0], p[1]);
        ctx.lineTo(q[0], q[1]);
        ctx.stroke();
      }
    }

  // 経路（重心を結ぶ）
  if (history.length > 1) {
    ctx.lineWidth = 3;
    ctx.lineCap = "round";
    for (let i = 1; i < history.length; i++) {
      const a = history[i - 1]!;
      const b = history[i]!;
      const pa = L2S(a.x, a.y);
      const pb = L2S(b.x, b.y);
      ctx.strokeStyle = pcColor(b.pc, 0.25 + 0.6 * (i / history.length));
      ctx.beginPath();
      ctx.moveTo(pa[0], pa[1]);
      ctx.lineTo(pb[0], pb[1]);
      ctx.stroke();
    }
  }

  // 現在の三角形
  const tri = animatedTri();
  if (tri) {
    ctx.beginPath();
    tri.forEach(([a, b], i) => {
      const [sx, sy] = L2S(a, b);
      if (i) ctx.lineTo(sx, sy);
      else ctx.moveTo(sx, sy);
    });
    ctx.closePath();
    ctx.fillStyle = pcColor(chord.root, 0.35 + 0.3 * level);
    ctx.shadowColor = pcColor(chord.root, 1);
    ctx.shadowBlur = 28 * level;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = "rgba(255,255,255,0.9)";
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  // ノード
  for (let x = x0; x <= x1 + 1; x++)
    for (let y = y0; y <= y1 + 1; y++) {
      const pc = latticePc(x, y);
      const [sx, sy] = L2S(x, y);
      const on = active.has(pc);
      const k = Math.min(1, cam2.scale / 74);
      const r = (on ? 15 + 4 * level : 12) * k;
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, Math.PI * 2);
      ctx.fillStyle = on ? pcColor(pc, 1) : "#151925";
      ctx.fill();
      ctx.strokeStyle = on ? "rgba(255,255,255,0.85)" : pcColor(pc, 0.55);
      ctx.lineWidth = on ? 2 : 1.2;
      ctx.stroke();
      ctx.fillStyle = on ? "#10131a" : "rgba(232,235,242,0.85)";
      ctx.font = `${on ? 700 : 500} ${Math.round(12 * k)}px system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(pcName(pc, [1, 3, 8, 10].includes(pc)), sx, sy + 0.5);
    }

  // 軸の凡例
  ctx.font = "12px monospace";
  ctx.textAlign = "left";
  ctx.fillStyle = "rgba(232,235,242,0.7)";
  ctx.fillText("→ +7 (完全五度)   ↗ +4 (長三度)   ↘ +3 (短三度)", 12, view.height - 12);
  ctx.restore();
}

function drawTorus(chord: Chord, activePcs: number[], level: number, alpha: number) {
  const { ctx, width: W, height: H } = view;
  ctx.save();
  ctx.globalAlpha = alpha;
  const mvp = mul4(perspective(0.8, W / H, 0.1, 50), orbitView(cam3.yaw, cam3.pitch, 4.3));
  const P = (x: number, y: number): [number, number, number] => {
    const [a, b, c] = latticeToTorus(x, y, 1, 0.45);
    // トーラスの軸を縦（y 軸）に向ける
    const q = transformPoint(mvp, a, c, b);
    return [(q[0] / q[3] * 0.5 + 0.5) * W, (0.5 - (q[1] / q[3]) * 0.5) * H, q[3]];
  };
  const depthAlpha = (w: number) => Math.max(0.08, Math.min(1, 1 - (w - 4.3) * 0.9));

  // トーラスの面（経線・緯線）
  const S = (u: number, v: number): [number, number, number] => {
    const R = 1, r = 0.45;
    const a = (R + r * Math.cos(v)) * Math.cos(u), b = (R + r * Math.cos(v)) * Math.sin(u), c = r * Math.sin(v);
    const q = transformPoint(mvp, a, c, b);
    return [(q[0] / q[3] * 0.5 + 0.5) * W, (0.5 - (q[1] / q[3]) * 0.5) * H, q[3]];
  };
  ctx.lineWidth = 0.8;
  for (let i = 0; i < 36; i++) {
    for (const ring of [0, 1]) {
      let prev: [number, number, number] | null = null;
      for (let k = 0; k <= 48; k++) {
        const p = ring ? S((i / 36) * 2 * Math.PI, (k / 48) * 2 * Math.PI) : S((k / 48) * 2 * Math.PI, (i / 36) * 2 * Math.PI);
        if (prev && (ring || i % 3 === 0)) {
          ctx.strokeStyle = `rgba(120,140,190,${0.07 * depthAlpha((prev[2] + p[2]) / 2)})`;
          ctx.beginPath();
          ctx.moveTo(prev[0], prev[1]);
          ctx.lineTo(p[0], p[1]);
          ctx.stroke();
        }
        prev = p;
      }
    }
  }

  // 格子線（基本領域の辺を曲線で）
  const seg = 12;
  for (let x = 0; x < 4; x++)
    for (let y = 0; y < 3; y++)
      for (const [dx, dy] of [[1, 0], [0, 1], [1, -1]] as const) {
        let prev = P(x, y);
        for (let k = 1; k <= seg; k++) {
          const t = k / seg;
          const p = P(x + dx * t, y + dy * t);
          ctx.strokeStyle = `rgba(255,255,255,${0.16 * depthAlpha((prev[2] + p[2]) / 2)})`;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(prev[0], prev[1]);
          ctx.lineTo(p[0], p[1]);
          ctx.stroke();
          prev = p;
        }
      }

  // 現在の三角形（細分割して塗る）
  const tri = animatedTri();
  if (tri) {
    const n = 8;
    const [A, B, C] = tri as [[number, number], [number, number], [number, number]];
    const at = (i: number, j: number): [number, number] => {
      const u = i / n;
      const v = j / n;
      return [A[0] + (B[0] - A[0]) * u + (C[0] - A[0]) * v, A[1] + (B[1] - A[1]) * u + (C[1] - A[1]) * v];
    };
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n - i; j++) {
        const quads: [number, number][][] = [[at(i, j), at(i + 1, j), at(i, j + 1)]];
        if (i + j < n - 1) quads.push([at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)]);
        for (const q of quads) {
          const ps = q.map(([x, y]) => P(x, y));
          const w = (ps[0]![2] + ps[1]![2] + ps[2]![2]) / 3;
          ctx.fillStyle = pcColor(chord.root, (0.25 + 0.45 * level) * depthAlpha(w));
          ctx.beginPath();
          ps.forEach((p, k) => (k ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
          ctx.closePath();
          ctx.fill();
        }
      }
  }

  // 経路
  if (history.length > 1) {
    ctx.lineWidth = 2.5;
    for (let i = 1; i < history.length; i++) {
      const a = history[i - 1]!;
      const b = history[i]!;
      let prev = P(a.x, a.y);
      for (let k = 1; k <= 10; k++) {
        const t = k / 10;
        const p = P(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t);
        ctx.strokeStyle = pcColor(b.pc, (0.3 + 0.6 * (i / history.length)) * depthAlpha(p[2]));
        ctx.beginPath();
        ctx.moveTo(prev[0], prev[1]);
        ctx.lineTo(p[0], p[1]);
        ctx.stroke();
        prev = p;
      }
    }
  }

  // ノード（奥から順に）
  const active = new Set(activePcs);
  const nodes: { pc: number; p: [number, number, number] }[] = [];
  for (let x = 0; x < 4; x++) for (let y = 0; y < 3; y++) nodes.push({ pc: latticePc(x, y), p: P(x, y) });
  nodes.sort((a, b) => b.p[2] - a.p[2]);
  for (const { pc, p } of nodes) {
    const on = active.has(pc);
    const da = depthAlpha(p[2]);
    const r = (on ? 14 + 4 * level : 10) * Math.min(1.3, 4.5 / p[2]);
    ctx.globalAlpha = alpha * (0.35 + 0.65 * da);
    ctx.beginPath();
    ctx.arc(p[0], p[1], r, 0, Math.PI * 2);
    ctx.fillStyle = on ? pcColor(pc, 1) : "#151925";
    ctx.fill();
    ctx.strokeStyle = on ? "#fff" : pcColor(pc, 0.6);
    ctx.lineWidth = on ? 2 : 1;
    ctx.stroke();
    ctx.fillStyle = on ? "#10131a" : "rgba(232,235,242,0.9)";
    ctx.font = "600 11px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(pcName(pc, [1, 3, 8, 10].includes(pc)), p[0], p[1] + 0.5);
  }
  ctx.globalAlpha = alpha;
  ctx.font = "12px monospace";
  ctx.textAlign = "left";
  ctx.fillStyle = "rgba(232,235,242,0.7)";
  ctx.fillText("12 音 × 24 三和音がトーラスにちょうど 1 回ずつ。ドラッグで回転", 12, H - 12);
  ctx.restore();
}

let lastText = "";
function updateReadout(chord: Chord) {
  const tri = curTri;
  const coords = tri ? tri.map(([x, y]) => `(${x},${y})`).join(" ") : "—";
  const id = identifyChord(chord.pcs);
  const text =
    `<b>${chord.name}</b>  ${chord.quality.label}  pc {${chord.pcs.join(", ")}}\n` +
    `格子座標   ${coords}\n` +
    `pc = 7x + 4y (mod 12)\n` +
    (lastOp ? `\n<span class="hl-math">${lastOp}</span>` : "") +
    (id && id.quality.id !== "maj" && id.quality.id !== "min" ? "\n（三和音以外は三角形にならない）" : "");
  if (text !== lastText) {
    readout.innerHTML = text;
    lastText = text;
  }
}
