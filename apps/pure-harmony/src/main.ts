/**
 * ⑦ 純正の和声 — 電子楽器なら、和音ごとに調律を変えて「完全なハーモニー」を鳴らせる。
 * しかし純正な和音をつなぐと、音高が少しずつ漂流する（コンマ・ポンプ）。
 *
 *  上：純正律の格子 3^a·5^b。和音は三角形。平均律はこの格子を (4,−1) と (0,3) で畳んだもの（＝トネッツ）。
 *  中：各声部の 12 平均律からのずれ（セント）の時系列。金の線は全体の重心（漂流）。
 *  右：戦略ごとの比較（唸りの量、ずれ、跳び）。
 */
import {
  chordDissonance,
  type LatticePt,
  latticeCents,
  latticePcOf,
  latticeRatio,
  mod12,
  parseRoman,
  pcName,
  STRATEGY_LABELS,
  tetDeviation,
  toCartesian,
  type TunedStep,
  tuneProgression,
  type TuningStrategy,
} from "@harmonia/theory";
import { AudioEngine, leadVoices, Sequencer, soundControls } from "@harmonia/audio";
import { createCanvas, createShell, h, keySelect, loop, pcColor, playButton, segmented, select } from "@harmonia/ui";

const LOOPS = 8;
const PRESETS = [
  { id: "pump", name: "I–vi–ii–V（コンマ・ポンプ）", roman: "I vi ii V", note: "1 周ごとに 81/80（約 21.5¢）下がる。純正の和音を共通音でつなぐと、元の I に戻ったつもりで格子上の別の C に着く。" },
  { id: "cadence", name: "I–IV–V–I", roman: "I IV V I", note: "共通音でつないでも漂流しない。格子上で行って戻るだけの経路。" },
  { id: "pop", name: "I–V–vi–IV", roman: "I V vi IV", note: "漂流しない。和音どうしの共通音が経路を閉じる。" },
  { id: "thirds", name: "C–E–A♭（長三度の循環）", roman: "I III bVI", note: "長三度 5:4 を 3 回積むと 125/64。オクターブ 2 に 128/125（約 41¢）足りない＝ディエシス。1 周ごとに 41¢ 下がる。" },
  { id: "ii-V-I", name: "ii7–V7–IM7", roman: "ii7 V7 IM7", note: "V7 は 4:5:6:7（自然七度 7/4 は平均律より 31¢ 低い）。純正の属七は唸りがほぼ消える。" },
] as const;

type Meta = { idx: number };
const engine = new AudioEngine<Meta>();
const seq = new Sequencer<Meta>(engine);
seq.loop = true;
seq.glide = 0.08;
seq.secondsPerBeat = 1.4;

let strategy: TuningStrategy = "adaptive-hold";
let presetId: (typeof PRESETS)[number]["id"] = "pump";
let keyPc = 0;
let tuned: TunedStep[] = [];
const allTuned = new Map<TuningStrategy, TunedStep[]>();

const shell = createShell({ title: "⑦ 純正の和声", subtitle: "電子楽器なら完全なハーモニーを鳴らせる。ただし音高は漂流する", current: "pure-harmony" });

// ------------------------------------------------------------------ toolbar
const play = playButton(async (on) => {
  await engine.start();
  if (on) {
    hist.length = 0;
    seq.start(0);
  } else seq.stop();
});
const stratCtl = segmented(
  (["12-TET", "fixed-just", "adaptive-hold", "adaptive-anchor"] as const).map((v) => ({ value: v, label: STRATEGY_LABELS[v] })),
  strategy,
  (v) => {
    strategy = v;
    applyTuning(true);
    renderCompare();
    lastIdx = -1;
  },
);
const presetSel = select(
  "進行",
  PRESETS.map((p) => ({ value: p.id, label: p.name })),
  presetId,
  (v) => {
    presetId = v;
    rebuild();
  },
);
const keySel = keySelect(keyPc, (pc) => {
  keyPc = pc;
  rebuild();
});
const tempo = h("input", { type: "range", min: "0.6", max: "3", step: "0.1", value: String(seq.secondsPerBeat) });
tempo.addEventListener("input", () => (seq.secondsPerBeat = Number(tempo.value)));
shell.toolbar.append(play.el, presetSel.el, keySel.el, h("label", { class: "hl-field" }, "1 和音の秒数", tempo));
shell.toolbar.append(soundControls());
shell.toolbar.after(h("div", { class: "hl-toolbar" }, stratCtl.el));

// ------------------------------------------------------------------ layout
const latticePanel = h("section", { class: "hl-panel", style: "padding:0;overflow:hidden" });
const latticeView = createCanvas(latticePanel, { aspect: 0.5, maxHeight: 460 });
const timePanel = h("section", { class: "hl-panel" }, h("h2", {}, "12 平均律からのずれ（セント）— 金の線は音高の重心"));
const timeView = createCanvas(timePanel, { height: 200 });
const side = h("section", { class: "hl-panel", style: "display:flex;flex-direction:column;gap:10px" });
const readout = h("div", { class: "hl-readout" });
const compare = h("div", { class: "hl-readout" });
side.append(h("h2", {}, "いまの和音"), readout, h("h2", {}, "戦略の比較（この進行全体）"), compare);
const note = h("section", { class: "hl-panel hl-note" });
shell.main.append(latticePanel, h("div", { class: "hl-grid2" }, timePanel, side), note);

// ------------------------------------------------------------------ data
function rebuild() {
  const p = PRESETS.find((x) => x.id === presetId)!;
  let prev: number[] | null = null;
  const steps = p.roman.split(" ").map((r) => {
    const chord = parseRoman(r, keyPc);
    const midis = leadVoices(prev, chord);
    prev = midis;
    return { chord, midis };
  });
  for (const s of ["12-TET", "fixed-just", "adaptive-hold", "adaptive-anchor"] as const) allTuned.set(s, tuneProgression(steps, s, keyPc, LOOPS));
  applyTuning(false);
  renderCompare();
  note.innerHTML =
    `<b>${p.name}</b>：${p.note}<br><br>` +
    "<b>12 平均律</b>：どの調でも同じだが、和音はどれも少しずつ濁る（長三度は 14¢ 高い）。<br>" +
    "<b>固定純正律</b>：主音の和音は完全に澄むが、ii（D–F–A）の五度は 40/27 で 21.5¢ 狭く、大きく唸る。<br>" +
    "<b>適応純正律（共通音を保つ）</b>：和音ごとに完全に澄み、共通の音は動かない。その代わり音高が漂流する。<br>" +
    "<b>適応純正律（平均律に寄せる）</b>：和音ごとに澄ませつつ、平均律の近くに留める。代わりに共通音が少し跳ぶ（グラフの段差）。" +
    "電子楽器や音楽ソフトには、このように和音ごとに調律を自動で直す仕組みが実際にある。<br><br>" +
    "上の格子は 3（五度）と 5（長三度）の指数。<b>平均律は (4,−1)＝81/80 と (0,3)＝128/125 を 0 とみなして</b> この格子をトーラスに畳む。" +
    "それが ④ トネッツ。畳まなければ、同じ「C」が格子上に無数にあり、それぞれ少しずつ高さが違う（各 C の横の数字）。";
}

function applyTuning(live: boolean) {
  tuned = allTuned.get(strategy)!;
  const wasPlaying = seq.playing;
  seq.setSteps(tuned.map((t, i) => ({ freqs: t.freqs, meta: { idx: i } })));
  if (live && wasPlaying) {
    // 再生中は、いま鳴っている和音を新しい調律で鳴らし直して、そのまま続ける
    const cur = engine.stateAt().event?.meta?.idx ?? 0;
    const t = tuned[cur];
    if (t) engine.play(t.freqs, { glide: 0.25 }, { idx: cur });
  }
}

function renderCompare() {
  const lines: string[] = [];
  for (const [s, steps] of allTuned) {
    const one = steps.slice(0, steps.length / LOOPS);
    const rough = one.reduce((acc, t) => acc + chordDissonance(t.freqs), 0) / one.length;
    const dev = Math.max(...steps.map((t) => Math.max(...t.deviations.map(Math.abs))));
    let jump = 0;
    for (let i = 1; i < steps.length; i++) {
      const a = steps[i - 1]!;
      const b = steps[i]!;
      a.midis.forEach((m, k) => {
        const j = b.midis.indexOf(m);
        if (j >= 0 && b.midis[j] === m) jump = Math.max(jump, Math.abs(1200 * Math.log2(b.freqs[j]! / a.freqs[k]!)));
      });
    }
    lines.push(`${s === strategy ? "▶" : "  "} ${STRATEGY_LABELS[s]}`, `    唸り ${rough.toFixed(3)}   ずれ最大 ${dev.toFixed(1)}¢   跳び最大 ${jump.toFixed(1)}¢`);
  }
  lines.push("", "唸り：倍音列の音色（整数倍音 8 本）で計算した不協和度（小さいほど澄む）。純正の利点は整数倍音を持つ音で最も大きい", "ずれ：8 周のあいだの 12 平均律からの最大のずれ", "跳び：同じ鍵盤の音が和音の切り替えで動く最大量");
  compare.textContent = lines.join("\n");
}

seq.onEnd = () => play.set(false);
rebuild();

// ------------------------------------------------------------------ frame
const hist: { t: number; devs: number[]; pcs: number[]; drift: number; label?: string }[] = [];
let lastIdx = -1;
const cam = { a: 0, b: 0 };
const pathHist: { x: number; y: number; pc: number }[] = [];

loop((t, dt) => {
  const st = engine.stateAt();
  const idx = st.event?.meta?.idx ?? 0;
  const step = tuned[idx] ?? tuned[0]!;
  const playing = seq.playing;
  const level = playing ? Math.max(0.3, st.level) : 0.5;
  // グライド中の過渡を描かないよう、ずれは和音ごとの値（段差）で描く
  const devs = step.deviations;
  if (playing) {
    const label = idx !== lastIdx ? step.chord.name : undefined;
    hist.push({ t, devs, pcs: step.midis.map(mod12), drift: devs.reduce((s, d) => s + d, 0) / devs.length, label });
    while (hist.length && hist[0]!.t < t - 24) hist.shift();
  }
  if (idx !== lastIdx) {
    lastIdx = idx;
    const c = centroid(step);
    pathHist.push({ x: c.a, y: c.b, pc: step.chord.root });
    if (pathHist.length > 64) pathHist.shift();
    if (idx === 0) pathHist.splice(0, pathHist.length - 1);
    updateReadout(step);
  }
  const c = centroid(step);
  cam.a += (c.a - cam.a) * (1 - Math.exp(-2.5 * dt));
  cam.b += (c.b - cam.b) * (1 - Math.exp(-2.5 * dt));
  drawLattice(step, level);
  drawTimeline(t);
});

function centroid(s: TunedStep): { a: number; b: number } {
  const pts = s.lattice.filter((p) => !(p.c ?? 0));
  return { a: pts.reduce((x, p) => x + p.a, 0) / pts.length, b: pts.reduce((x, p) => x + p.b, 0) / pts.length };
}

function drawLattice(step: TunedStep, level: number) {
  const { ctx, width: W, height: H } = latticeView;
  ctx.fillStyle = "#0b0d12";
  ctx.fillRect(0, 0, W, H);
  const S = Math.max(36, Math.min(96, W / 12));
  const k = Math.min(1, S / 70);
  const [ccx, ccy] = toCartesian(cam.a, cam.b);
  const P = (a: number, b: number): [number, number] => {
    const [x, y] = toCartesian(a, b);
    return [W / 2 + (x - ccx) * S, H / 2 - (y - ccy) * S];
  };
  const a0 = Math.floor(cam.a) - 9;
  const b0 = Math.floor(cam.b) - 5;
  // 辺
  ctx.lineWidth = 1;
  for (let a = a0; a <= a0 + 18; a++)
    for (let b = b0; b <= b0 + 10; b++) {
      const p = P(a, b);
      for (const [da, db, al] of [[1, 0, 0.14], [0, 1, 0.09], [1, -1, 0.06]] as const) {
        const q = P(a + da, b + db);
        ctx.strokeStyle = `rgba(255,255,255,${al})`;
        ctx.beginPath();
        ctx.moveTo(p[0], p[1]);
        ctx.lineTo(q[0], q[1]);
        ctx.stroke();
      }
    }
  // 経路（和音の重心）
  ctx.lineWidth = 3;
  ctx.lineCap = "round";
  for (let i = 1; i < pathHist.length; i++) {
    const p = P(pathHist[i - 1]!.x, pathHist[i - 1]!.y);
    const q = P(pathHist[i]!.x, pathHist[i]!.y);
    ctx.strokeStyle = pcColor(pathHist[i]!.pc, 0.25 + 0.6 * (i / pathHist.length));
    ctx.beginPath();
    ctx.moveTo(p[0], p[1]);
    ctx.lineTo(q[0], q[1]);
    ctx.stroke();
  }
  // 現在の和音（5-limit の音を結ぶ）
  const pts = step.lattice.filter((p) => !(p.c ?? 0));
  if (pts.length >= 3) {
    const sp = pts.map((p) => P(p.a, p.b));
    const cx = sp.reduce((s, p) => s + p[0], 0) / sp.length;
    const cy = sp.reduce((s, p) => s + p[1], 0) / sp.length;
    sp.sort((p, q) => Math.atan2(p[1] - cy, p[0] - cx) - Math.atan2(q[1] - cy, q[0] - cx));
    ctx.beginPath();
    sp.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
    ctx.closePath();
    ctx.fillStyle = pcColor(step.chord.root, 0.3 + 0.3 * level);
    ctx.shadowColor = pcColor(step.chord.root, 1);
    ctx.shadowBlur = 24 * level;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = "rgba(255,255,255,0.85)";
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  // ノード
  const active = step.lattice;
  const tonic = mod12(keyPc);
  for (let a = a0; a <= a0 + 18; a++)
    for (let b = b0; b <= b0 + 10; b++) {
      const pt: LatticePt = { a: a, b: b };
      const pcRel = latticePcOf(pt);
      const pc = mod12(pcRel + keyPc);
      const [x, y] = P(a, b);
      if (x < -40 || x > W + 40 || y < -40 || y > H + 40) continue;
      const on = active.some((q) => q.a === a && q.b === b && !(q.c ?? 0));
      const r = (on ? 17 + 3 * level : 13) * k;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = on ? pcColor(pc, 1) : "#151925";
      ctx.fill();
      ctx.strokeStyle = on ? "#fff" : pc === tonic ? "rgba(245,196,107,0.9)" : pcColor(pc, 0.5);
      ctx.lineWidth = on || pc === tonic ? 2 : 1;
      ctx.stroke();
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = on ? "#10131a" : "rgba(232,235,242,0.9)";
      ctx.font = "600 12px system-ui, sans-serif";
      ctx.fillText(pcName(pc, [1, 3, 8, 10].includes(pc)), x, S < 50 ? y : y - 3);
      if (S < 50) continue;
      const r0 = latticeRatio(pt);
      ctx.font = "9px monospace";
      ctx.fillStyle = on ? "#10131a" : "rgba(139,147,167,0.85)";
      ctx.fillText(r0.p < 1000 && r0.q < 1000 ? `${r0.p}/${r0.q}` : "…", x, y + 8);
      // 主音のコピーには、平均律の主音からのずれ（オクターブを除いた絶対値）を書く
      if (pc === tonic) {
        const d = latticeCents(pt);
        const dev = d - 1200 * Math.round(d / 1200);
        ctx.fillStyle = Math.abs(dev) < 0.05 ? "rgba(123,224,176,0.95)" : "rgba(245,196,107,0.95)";
        ctx.font = "600 10px monospace";
        ctx.fillText(`${dev >= 0 ? "+" : ""}${dev.toFixed(1)}¢`, x, y - r - 7);
      }
    }
  // 自然七度（格子の外）
  const sept = step.lattice.find((p) => p.c);
  if (sept) {
    ctx.fillStyle = "rgba(255,143,122,0.95)";
    ctx.font = "600 12px system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.fillText(`＋ 自然七度 7/4（${tetDeviation(sept).toFixed(1)}¢）は 7 の方向 ─ この平面の外`, 12, H - 14);
  }
  ctx.textAlign = "left";
  ctx.fillStyle = "rgba(232,235,242,0.95)";
  ctx.font = "700 20px system-ui, sans-serif";
  ctx.fillText(step.chord.name, 14, 28);
  ctx.font = "12px monospace";
  ctx.fillStyle = "rgba(139,147,167,0.9)";
  ctx.fillText(`${STRATEGY_LABELS[strategy]}   → 五度 ×3/2   ↗ 長三度 ×5/4`, 14, 48);
}

function drawTimeline(t: number) {
  const { ctx, width: W, height: H } = timeView;
  ctx.clearRect(0, 0, W, H);
  let lo = -30;
  let hi = 30;
  for (const p of hist) for (const d of p.devs) {
    lo = Math.min(lo, d - 5);
    hi = Math.max(hi, d + 5);
  }
  const y = (c: number) => H - 14 - ((c - lo) / (hi - lo)) * (H - 28);
  const x = (tt: number) => W - ((t - tt) / 24) * W;
  // 目盛り
  ctx.font = "10px monospace";
  ctx.textAlign = "left";
  const stepC = hi - lo > 120 ? 50 : 10;
  for (let c = Math.ceil(lo / stepC) * stepC; c <= hi; c += stepC) {
    ctx.strokeStyle = c === 0 ? "rgba(255,255,255,0.45)" : "rgba(255,255,255,0.07)";
    ctx.beginPath();
    ctx.moveTo(0, y(c));
    ctx.lineTo(W, y(c));
    ctx.stroke();
    ctx.fillStyle = "rgba(139,147,167,0.85)";
    ctx.fillText(`${c > 0 ? "+" : ""}${c}¢`, 4, y(c) - 2);
  }
  // 和音ラベル
  for (const p of hist)
    if (p.label) {
      ctx.strokeStyle = "rgba(255,255,255,0.08)";
      ctx.beginPath();
      ctx.moveTo(x(p.t), 0);
      ctx.lineTo(x(p.t), H);
      ctx.stroke();
      ctx.fillStyle = "rgba(232,235,242,0.7)";
      ctx.fillText(p.label, x(p.t) + 3, 11);
    }
  // 各声部
  const nv = Math.max(0, ...hist.map((p) => p.devs.length));
  for (let v = 0; v < nv; v++) {
    ctx.lineWidth = 1.6;
    for (let i = 1; i < hist.length; i++) {
      const a = hist[i - 1]!;
      const b = hist[i]!;
      if (a.devs[v] === undefined || b.devs[v] === undefined) continue;
      ctx.strokeStyle = pcColor(b.pcs[v] ?? 0, 0.85);
      ctx.beginPath();
      ctx.moveTo(x(a.t), y(a.devs[v]!));
      ctx.lineTo(x(b.t), y(b.devs[v]!));
      ctx.stroke();
    }
  }
  // 重心
  ctx.lineWidth = 3;
  ctx.strokeStyle = "rgba(245,196,107,0.95)";
  ctx.beginPath();
  hist.forEach((p, i) => (i ? ctx.lineTo(x(p.t), y(p.drift)) : ctx.moveTo(x(p.t), y(p.drift))));
  ctx.stroke();
  if (!hist.length) {
    ctx.fillStyle = "rgba(139,147,167,0.9)";
    ctx.font = "13px system-ui, sans-serif";
    ctx.fillText("▶ で再生すると、ずれの時系列がここに流れる", 12, H / 2);
  }
}

function updateReadout(step: TunedStep) {
  const order = step.midis.map((m, i) => i).sort((i, j) => step.midis[i]! - step.midis[j]!);
  const f0 = step.freqs[order[0]!]!;
  const lines = [`${step.chord.name}   唸り ${chordDissonance(step.freqs).toFixed(3)}   重心 ${step.drift >= 0 ? "+" : ""}${step.drift.toFixed(1)}¢`];
  for (const i of order) {
    const p = step.lattice[i]!;
    const r = latticeRatio(p);
    lines.push(
      `${pcName(step.midis[i]!).padEnd(3)} ${step.freqs[i]!.toFixed(2).padStart(8)}Hz  ×${(step.freqs[i]! / f0).toFixed(4)}  主音から ${strategy === "12-TET" ? "2^(k/12)" : `${r.p}/${r.q}`}  ${step.deviations[i]! >= 0 ? "+" : ""}${step.deviations[i]!.toFixed(1)}¢`,
    );
  }
  readout.textContent = lines.join("\n");
  renderCompare();
}
