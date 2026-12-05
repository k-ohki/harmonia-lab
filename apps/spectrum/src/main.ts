/**
 * ① 倍音スペクトル — 周波数空間で協和を見る。
 * 各音の倍音列 f, 2f, 3f… を対数周波数軸に並べる。
 * 倍音が一致する所は光り（協和）、臨界帯域内で近接する所は唸りの速さで明滅する（不協和）。
 * 下段は Plomp–Levelt / Sethares の不協和度曲線。単純な整数比の位置に谷がある。
 */
import {
  cents,
  freqToPc,
  makeChord,
  midiName,
  midiToFreq,
  mod12,
  partialInteractions,
  pcName,
  PRESETS,
  QUALITIES,
  simplestRatio,
  curveMinima,
  timbreChordPartials,
  timbreDissonance,
  timbreDissonanceCurve,
} from "@harmonia/theory";
import { ChordPlayer, onSoundSettings, soundControls } from "@harmonia/audio";
import {
  createCanvas,
  createShell,
  damp,
  h,
  keyboard,
  keySelect,
  loop,
  pcColor,
  pcColorContinuous,
  playButton,
  segmented,
  select,
  tuningControl,
} from "@harmonia/ui";

const F_MIN = 90;
const F_MAX = 5200;

const player = new ChordPlayer();
const shell = createShell({ title: "① 倍音スペクトル", subtitle: "協和 = 倍音の一致、不協和 = 倍音の衝突（唸り）", current: "spectrum" });

type Mode = "chord" | "progression" | "sweep";
let mode: Mode = "chord";
let sweepRatio = 1.5;
let sweepPlaying = false;
const SWEEP_BASE = 60; // C4

// ------------------------------------------------------------------ toolbar
const play = playButton(async (on) => {
  if (mode === "sweep") {
    await player.engine.start();
    sweepPlaying = on;
    if (on) player.engine.play(sweepFreqs(), { attack: 0.06, strike: true, decay: false });
    else player.engine.cancel(0.4);
  } else {
    await player.toggle(on);
  }
});
const modeCtl = segmented(
  [
    { value: "chord", label: "和音" },
    { value: "progression", label: "進行" },
    { value: "sweep", label: "音程スイープ" },
  ] as const,
  mode,
  (m) => {
    // 再生を止めてからモード切替
    if (player.playing) player.stop();
    if (sweepPlaying) {
      sweepPlaying = false;
      player.engine.cancel(0.2);
    }
    play.set(false);
    mode = m;
    if (m !== "sweep") player.setMode(m);
    renderControls();
  },
);
shell.toolbar.append(play.el, modeCtl.el, tuningControl(player.tuning, (t) => player.setTuning(t)).el);
shell.toolbar.append(soundControls({ lockSustain: () => mode === "sweep" }));

// ------------------------------------------------------------------ layout
const specPanel = h("section", { class: "hl-panel" }, h("h2", {}, "周波数空間（対数軸）— 各音の部分音（倍音）"));
const specView = createCanvas(specPanel, { aspect: 0.42, maxHeight: 420 });
const curvePanel = h("section", { class: "hl-panel" }, h("h2", {}, "不協和度曲線（最低音に対する 2 音目の比）"));
const curveView = createCanvas(curvePanel, { aspect: 0.32, maxHeight: 300 });
const side = h("section", { class: "hl-panel", style: "display:flex;flex-direction:column;gap:10px" });
const controls = h("div", { style: "display:flex;flex-direction:column;gap:10px" });
const readout = h("div", { class: "hl-readout" });
const note = h("div", { class: "hl-note" });
side.append(controls, readout, note);
shell.main.append(specPanel, h("div", { class: "hl-grid2" }, curvePanel, side));

const kbd = keyboard(48, 83, (m) => {
  if (mode !== "chord") return;
  player.setChord(makeChord(m, player.chord.quality.id));
});
shell.main.append(h("section", { class: "hl-panel" }, h("h2", {}, "鍵盤（タップで根音）"), kbd.el));

function sweepFreqs(): number[] {
  const f0 = midiToFreq(SWEEP_BASE);
  return [f0, f0 * sweepRatio];
}

/** 音色ごとの補足（不協和度曲線の谷がどう変わるか） */
function timbreNote(): string {
  const t = player.engine.timbre;
  if (t.id === "metal")
    return "<br><br><b>音色＝鉄琴</b>：部分音が 1 : 2.76 : 5.40 : 8.93 と整数倍でないので、倍音がぴったり重なる音程がほとんどない。" +
      "下段の曲線では 3:2 や 2:1 の谷が消え、代わりに <b>1.96</b>（= 5.40 ÷ 2.76）に谷ができる。<b>「協和＝単純な整数比」は、整数倍音を持つ音色だけの性質</b>（Sethares）。";
  if (t.id === "theremin") return "<br><br><b>音色＝テルミン</b>：倍音がほとんど無いので、谷は浅い。唸りは基音どうしが近い時（短二度など）にだけ強く出る。";
  return "<br><br><b>音色＝倍音列</b>：整数倍音 8 本。2:1、3:2、4:3、5:4… に深い谷ができる、教科書どおりの曲線。";
}

function renderControls() {
  controls.replaceChildren();
  if (mode === "chord") {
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
    note.innerHTML =
      "上段の縦線は各音の倍音（1 倍, 2 倍, 3 倍…）。<b>白い輪</b> は倍音がぴったり重なった所、<b>ちらつく弧</b> は近すぎて唸る所。<br>" +
      "純正律にすると輪が増え、ちらつきが消える。平均律では長三度 (5:4) の倍音がわずかにずれて唸る。" + timbreNote();
  } else if (mode === "progression") {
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
    note.innerHTML = "和音が変わるたびに、倍音の重なり方と下段の点（各音程の不協和度）が動く。<br>V7 で唸りが増え、I で静まる ＝ <b>緊張と解決</b>。" + timbreNote();
  } else {
    const slider = h("input", { type: "range", min: "0", max: "1", step: "0.0005", value: String(Math.log(sweepRatio) / Math.log(2.05)), style: "width:100%" });
    const snap = h("div", { class: "hl-steps" });
    const ratios: [string, number][] = [["1:1", 1], ["16:15", 16 / 15], ["6:5", 1.2], ["5:4", 1.25], ["4:3", 4 / 3], ["45:32", 45 / 32], ["3:2", 1.5], ["8:5", 1.6], ["5:3", 5 / 3], ["15:8", 15 / 8], ["2:1", 2]];
    for (const [l, r] of ratios) {
      const b = h("button", { class: "hl-step", type: "button" }, l);
      b.addEventListener("click", () => setSweep(r, slider));
      snap.append(b);
    }
    slider.addEventListener("input", () => setSweep(2.05 ** Number(slider.value), null));
    controls.append(h("h2", {}, "2 音目の比 r（C4 に対して）"), slider, snap);
    note.innerHTML =
      "スライダーで 2 音目を連続的に動かすと、<b>単純な整数比</b> の所でだけ唸りが消えて澄む。<br>" +
      "下段の曲線の谷がそれ。谷の深さは比の単純さ（分母・分子の小ささ）に比例する。音程スイープは常に持続音で鳴らす。" + timbreNote();
  }
}

function setSweep(r: number, slider: HTMLInputElement | null) {
  sweepRatio = r;
  if (slider) slider.value = String(Math.log(r) / Math.log(2.05));
  if (sweepPlaying) player.engine.play(sweepFreqs(), { glide: 0.03, strike: false, decay: false });
}

onSoundSettings(() => renderControls());
player.onChange(() => {
  if (mode !== "sweep") play.set(player.playing);
});
renderControls();

// ------------------------------------------------------------------ drawing helpers
const L2MIN = Math.log2(F_MIN);
const L2MAX = Math.log2(F_MAX);
function fx(f: number, W: number): number {
  return ((Math.log2(f) - L2MIN) / (L2MAX - L2MIN)) * W;
}

let curveCache: { f0: number; timbre: string; pts: { r: number; d: number }[]; max: number } | null = null;
function getCurve(f0: number) {
  const timbre = player.engine.timbre;
  if (!curveCache || Math.abs(curveCache.f0 - f0) > 0.01 || curveCache.timbre !== timbre.id) {
    const pts = timbreDissonanceCurve(f0, timbre, 500, 1, 2.05);
    curveCache = { f0, timbre: timbre.id, pts, max: Math.max(...pts.map((p) => p.d)) };
  }
  return curveCache;
}

let fftBuf: Float32Array<ArrayBuffer> | null = null;
let shownDiss = 0;

// ------------------------------------------------------------------ frame
loop((t, dt) => {
  let freqs: number[];
  let midis: number[] = [];
  let level: number;
  let label: string;
  if (mode === "sweep") {
    freqs = sweepFreqs();
    level = sweepPlaying ? Math.max(0.2, player.engine.stateAt().level) : 0.35;
    const ar = simplestRatio(sweepRatio, 0.5);
    label = `r = ${sweepRatio.toFixed(4)} ≈ ${ar.p}:${ar.q}`;
  } else {
    const cur = player.current();
    freqs = cur.freqs;
    midis = cur.midis;
    level = cur.playing ? Math.max(0.2, cur.level) : 0.35;
    label = cur.chord.name;
  }
  const playing = mode === "sweep" ? sweepPlaying : player.playing;
  drawSpectrum(freqs, level, t, playing, label);
  drawCurve(freqs, dt);
  kbd.setActive(midis);
  updateReadout(freqs, midis);
});

function drawSpectrum(freqs: number[], level: number, t: number, playing: boolean, label: string) {
  const { ctx, width: W, height: H } = specView;
  ctx.clearRect(0, 0, W, H);
  const base = H - 26;
  const top = 18;
  const hgt = base - top;

  // 実測 FFT（再生中のみ）
  if (playing) {
    const an = player.engine.analyser;
    fftBuf ??= new Float32Array(an.frequencyBinCount);
    player.engine.spectrum(fftBuf);
    const sr = player.engine.ctx.sampleRate;
    ctx.beginPath();
    ctx.moveTo(0, base);
    let started = false;
    for (let i = 1; i < fftBuf.length; i++) {
      const f = (i * sr) / an.fftSize;
      if (f < F_MIN) continue;
      if (f > F_MAX) break;
      const db = Math.max(-100, fftBuf[i]!);
      const y = base - ((db + 100) / 90) * hgt * 0.95;
      const x = fx(f, W);
      if (!started) {
        ctx.lineTo(x, base);
        started = true;
      }
      ctx.lineTo(x, y);
    }
    ctx.lineTo(W, base);
    ctx.closePath();
    ctx.fillStyle = "rgba(139,147,167,0.10)";
    ctx.fill();
    ctx.strokeStyle = "rgba(139,147,167,0.35)";
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  // オクターブ目盛り（C）
  ctx.font = "11px monospace";
  ctx.textAlign = "center";
  for (let m = 36; m <= 108; m++) {
    const f = midiToFreq(m);
    if (f < F_MIN || f > F_MAX) continue;
    const x = fx(f, W);
    const isC = mod12(m) === 0;
    ctx.strokeStyle = isC ? "rgba(255,255,255,0.12)" : "rgba(255,255,255,0.035)";
    ctx.beginPath();
    ctx.moveTo(x, top);
    ctx.lineTo(x, base);
    ctx.stroke();
    if (isC) {
      ctx.fillStyle = "rgba(139,147,167,0.9)";
      ctx.fillText(`${midiName(m)}`, x, base + 14);
      ctx.fillText(`${Math.round(f)}Hz`, x, top - 5);
    }
  }
  ctx.strokeStyle = "rgba(255,255,255,0.2)";
  ctx.beginPath();
  ctx.moveTo(0, base);
  ctx.lineTo(W, base);
  ctx.stroke();

  // 音色の部分音（打鍵モードでは打鍵からの経過時間で減衰させる）
  const st = player.engine.stateAt();
  const timbre = player.engine.timbre;
  const decaying = mode !== "sweep" && st.decaying && playing;
  const partials = timbreChordPartials(freqs, timbre, st.sinceStrike, decaying);
  const inter = partialInteractions(partials, 6);

  // 衝突（唸り）：2 本の倍音の間の弧。唸り周波数で明滅
  for (const it of inter) {
    if (it.kind !== "clash") continue;
    const x1 = fx(it.a.freq, W);
    const x2 = fx(it.b.freq, W);
    const y = base - Math.min(it.a.amp, it.b.amp) * hgt * 0.92 - 8;
    const flick = 0.5 + 0.5 * Math.sin(2 * Math.PI * Math.min(it.beat, 14) * t);
    const a = Math.min(1, it.strength * 4) * (0.25 + 0.75 * flick) * level;
    ctx.strokeStyle = `rgba(255,122,133,${a})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x1, y + 6);
    ctx.quadraticCurveTo((x1 + x2) / 2, y - 10, x2, y + 6);
    ctx.stroke();
  }

  // 倍音の線
  const voiceCount = freqs.length;
  for (const p of partials) {
    if (p.freq < F_MIN || p.freq > F_MAX) continue;
    const x = fx(p.freq, W) + (p.voice - (voiceCount - 1) / 2) * 1.2;
    const y = base - p.amp * hgt * 0.92;
    const col = pcColorContinuous(freqToPc(freqs[p.voice]!), 1);
    const grad = ctx.createLinearGradient(0, y, 0, base);
    grad.addColorStop(0, col.replace("/ 1)", `/ ${0.9 * (0.4 + 0.6 * level)})`));
    grad.addColorStop(1, col.replace("/ 1)", "/ 0.05)"));
    ctx.strokeStyle = grad;
    ctx.lineWidth = p.harmonic === 1 ? 3 : 2;
    ctx.beginPath();
    ctx.moveTo(x, base);
    ctx.lineTo(x, y);
    ctx.stroke();
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(x, y, p.harmonic === 1 ? 4 : 2.6, 0, Math.PI * 2);
    ctx.fill();
    if (p.harmonic <= 6) {
      const ratio = timbre.partials[p.harmonic - 1]!.ratio;
      ctx.fillStyle = "rgba(232,235,242,0.55)";
      ctx.font = "10px monospace";
      ctx.fillText(Number.isInteger(ratio) ? String(ratio) : ratio.toFixed(2), x, y - 8);
    }
  }

  // 一致：白い輪
  for (const it of inter) {
    if (it.kind !== "coincide") continue;
    const x = fx((it.a.freq + it.b.freq) / 2, W);
    const y = base - Math.max(it.a.amp, it.b.amp) * hgt * 0.92;
    ctx.strokeStyle = `rgba(255,255,255,${0.35 + 0.6 * level})`;
    ctx.shadowColor = "rgba(255,255,255,0.9)";
    ctx.shadowBlur = 12 * level;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(x, y, 8, 0, Math.PI * 2);
    ctx.stroke();
    ctx.shadowBlur = 0;
  }

  // ラベル
  const nCo = inter.filter((i) => i.kind === "coincide").length;
  const nCl = inter.filter((i) => i.kind === "clash").length;
  ctx.textAlign = "left";
  ctx.font = "700 16px system-ui, sans-serif";
  ctx.fillStyle = "rgba(232,235,242,0.95)";
  ctx.fillText(label, 10, top + 18);
  ctx.font = "12px monospace";
  ctx.fillStyle = "rgba(255,255,255,0.75)";
  ctx.fillText(`○ 一致 ${nCo}`, 10, top + 38);
  ctx.fillStyle = "rgba(255,122,133,0.9)";
  ctx.fillText(`⌒ 唸り ${nCl}`, 10, top + 54);
}

function drawCurve(freqs: number[], dt: number) {
  const { ctx, width: W, height: H } = curveView;
  ctx.clearRect(0, 0, W, H);
  if (!freqs.length) return;
  const sorted = [...freqs].sort((a, b) => a - b);
  const f0 = sorted[0]!;
  const { pts, max } = getCurve(f0);
  const padL = 8;
  const padB = 34;
  const padT = 14;
  const rx = (r: number) => padL + (Math.log(r) / Math.log(2.05)) * (W - padL * 2);
  const dy = (d: number) => H - padB - (d / max) * (H - padB - padT);

  // 12-TET グリッド
  ctx.font = "10px monospace";
  ctx.textAlign = "center";
  for (let k = 0; k <= 12; k++) {
    const x = rx(2 ** (k / 12));
    ctx.strokeStyle = "rgba(255,255,255,0.05)";
    ctx.beginPath();
    ctx.moveTo(x, padT);
    ctx.lineTo(x, H - padB);
    ctx.stroke();
    ctx.fillStyle = "rgba(139,147,167,0.7)";
    ctx.fillText(String(k), x, H - padB + 12);
  }
  // 単純比
  const simple: [string, number][] = [["6:5", 1.2], ["5:4", 1.25], ["4:3", 4 / 3], ["3:2", 1.5], ["5:3", 5 / 3], ["2:1", 2]];
  for (const [l, r] of simple) {
    const x = rx(r);
    ctx.fillStyle = "rgba(245,196,107,0.85)";
    ctx.fillText(l, x, H - padB + 26);
  }

  // 音色ごとの谷（極小）
  const span = max;
  const minima = curveMinima(pts, 6).filter((m) => m.depth > span * 0.02 && m.r > 1.01);
  ctx.font = "10px monospace";
  for (const m of minima) {
    const x = rx(m.r);
    ctx.strokeStyle = "rgba(123,224,176,0.5)";
    ctx.setLineDash([2, 3]);
    ctx.beginPath();
    ctx.moveTo(x, dy(m.d));
    ctx.lineTo(x, H - padB);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = "rgba(123,224,176,0.95)";
    ctx.fillText(m.r.toFixed(3), x, dy(m.d) + 14);
  }

  // 曲線
  ctx.beginPath();
  pts.forEach((p, i) => (i ? ctx.lineTo(rx(p.r), dy(p.d)) : ctx.moveTo(rx(p.r), dy(p.d))));
  const grad = ctx.createLinearGradient(0, padT, 0, H - padB);
  grad.addColorStop(0, "rgba(255,122,133,0.9)");
  grad.addColorStop(1, "rgba(123,224,176,0.9)");
  ctx.strokeStyle = grad;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.lineTo(rx(2.05), H - padB);
  ctx.lineTo(rx(1), H - padB);
  ctx.closePath();
  ctx.fillStyle = "rgba(255,122,133,0.06)";
  ctx.fill();

  // 各音（最低音に対する比をオクターブ内に畳む）
  for (const f of sorted.slice(1)) {
    let r = f / f0;
    while (r > 2.05) r /= 2;
    const d = pts.reduce((best, p) => (Math.abs(p.r - r) < Math.abs(best.r - r) ? p : best)).d;
    const x = rx(r);
    const y = dy(d);
    ctx.fillStyle = pcColorContinuous(freqToPc(f));
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(x, y, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // 和音全体の不協和度バー
  const total = timbreDissonance(freqs, player.engine.timbre);
  shownDiss = damp(shownDiss, total, 8, dt);
  const barW = Math.min(160, W * 0.3);
  ctx.fillStyle = "rgba(255,255,255,0.08)";
  ctx.fillRect(W - barW - 10, 8, barW, 8);
  ctx.fillStyle = "rgba(255,122,133,0.85)";
  ctx.fillRect(W - barW - 10, 8, Math.min(1, shownDiss / 1.6) * barW, 8);
  ctx.textAlign = "right";
  ctx.fillStyle = "rgba(232,235,242,0.8)";
  ctx.font = "11px monospace";
  ctx.fillText(`和音全体の不協和度 ${shownDiss.toFixed(3)}`, W - 10, 30);
}

let lastText = "";
function updateReadout(freqs: number[], midis: number[]) {
  const sorted = freqs.map((f, i) => ({ f, m: midis[i] })).sort((a, b) => a.f - b.f);
  const lines: string[] = [];
  lines.push("<b>音</b>        周波数     比（最低音=1）");
  const f0 = sorted[0]?.f ?? 1;
  for (const { f, m } of sorted) {
    const r = f / f0;
    const ar = simplestRatio(r, 15);
    const err = cents(ar.p / ar.q, r);
    const name = m !== undefined ? midiName(m) : pcName(freqToPc(f));
    lines.push(`${name.padEnd(8)} ${f.toFixed(2).padStart(8)}Hz  ${r.toFixed(4)} ≈ ${ar.p}:${ar.q}  (${err >= 0 ? "+" : ""}${err.toFixed(1)}¢)`);
  }
  lines.push("", "¢ = セント。半音 = 100¢。純正比からのずれ。");
  const text = lines.join("\n");
  if (text !== lastText) {
    readout.innerHTML = text;
    lastText = text;
  }
}
