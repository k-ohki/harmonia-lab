/**
 * 学ぶ — 6 ステップのガイド付きツアー。
 * 各ステップは「▶ で鳴らす音」と「時間領域の波形（または数直線）」と「短い説明」からなる。
 * 詳しく見るための各アプリへのリンクを置く。
 */
import {
  cents,
  chordDissonance,
  freqToPc,
  midiToFreq,
  parseRoman,
  simplestRatio,
} from "@harmonia/theory";
import { AudioEngine, leadVoices, Sequencer, soundControls } from "@harmonia/audio";
import { createCanvas, createShell, FUNC_COLORS, h, loop, pcColor, pcColorContinuous, playButton } from "@harmonia/ui";

const engine = new AudioEngine<{ label: string; idx: number }>();
const seq = new Sequencer(engine);
const shell = createShell({ title: "学ぶ", subtitle: "6 ステップで、音楽理論を数学として見る", current: "learn" });

type Draw = "waves" | "ratios" | "tension";
interface Step {
  title: string;
  math: string;
  html: string;
  draw: Draw;
  /** 鳴らす列（各要素 = 同時に鳴る周波数） */
  seq: () => { freqs: number[]; label: string; beats?: number }[];
  secondsPerBeat: number;
  /** 波形表示の時間幅（秒） */
  window?: number;
  links: [string, string][];
}

const C4 = midiToFreq(60);
const tet = (m: number) => midiToFreq(m);

const STEPS: Step[] = [
  {
    title: "0. プロローグ：鍛冶屋のハンマー",
    math: "12 : 9 : 8 : 6",
    html:
      "伝説によれば、ピタゴラスは鍛冶屋の前を通りかかり、4 本のハンマーが鉄を打つ音のうち、ある組み合わせは美しく響き、ある組み合わせは濁ることに気づいた。" +
      "重さを量ると <b>12・9・8・6</b>。12 と 6 は <b>2:1（オクターブ）</b>、12 と 8 は <b>3:2（完全五度）</b>、12 と 9 は <b>4:3（完全四度）</b>。そして 9 と 8 の <b>9:8（全音）</b> だけが濁った——。" +
      "2 世紀のニコマコスが書き残したこの話が、「協和は単純な整数比」という考えの出発点とされる。<br><br>" +
      "ただし、この話は <b>物理的には誤り</b>。ハンマーの音の高さは重さに比例しない（比例するのは弦の長さ）。" +
      "16 世紀末、ガリレオの父ヴィンチェンツォ・ガリレイは、弦に吊るす重りで同じ音程を作るには比を <b>2 乗</b>（完全五度なら 9:4）しなければならないことを示した。弦の振動数は張力の平方根に比例するからだ。<br>" +
      "伝説は間違っていても、<b>「響きの良さは数の比で書ける」</b> という直感は正しかった。▶ で、伝説どおりの比で 4 つの組を鳴らす（重さに反比例する高さで）。",
    draw: "waves",
    seq: () =>
      ([[12, 6, "オクターブ 2:1"], [12, 8, "完全五度 3:2"], [12, 9, "完全四度 4:3"], [9, 8, "全音 9:8（濁る）"]] as const).map(([a, b, name]) => ({
        freqs: [(C4 * 12) / a, (C4 * 12) / b],
        label: `ハンマー ${a} と ${b} → ${name}`,
      })),
    secondsPerBeat: 2,
    window: 0.03,
    links: [["spectrum", "① 倍音スペクトルで比と協和を見る"]],
  },
  {
    title: "1. 音は周波数、オクターブは ×2",
    math: "音高 ∝ log₂ f",
    html:
      "C3 → C4 → C5 と鳴らす。周波数は 130.8 → 261.6 → 523.3 Hz と <b>2 倍ずつ</b> 増えるが、耳には <b>等間隔</b> に上がって聞こえる。" +
      "だから音高は周波数の <b>対数</b> で測るのが自然。log₂ f の整数部分がオクターブ、小数部分（を 12 倍したもの）がピッチクラス（音名）になる。",
    draw: "waves",
    seq: () => [48, 60, 72, 60].map((m) => ({ freqs: [tet(m)], label: `${["C3", "C4", "C5", "C4"][[48, 60, 72, 60].indexOf(m)]}  ${tet(m).toFixed(1)} Hz` })),
    secondsPerBeat: 1.2,
    window: 0.02,
    links: [["spectrum", "① 倍音スペクトルで対数軸を見る"]],
  },
  {
    title: "2. 音程は比。単純な比ほど澄む",
    math: "2:1, 3:2, 4:3, 5:4 …",
    html:
      "C4 に対して 2 音目を 3:2（完全五度）→ 45:32（増四度）→ 16:15（短二度）と変える。" +
      "合成波形（白）は <b>比が単純なほど短い周期でくり返す</b>。3:2 なら C4 の 2 周期で元に戻る。複雑な比ではなかなか戻らず、うねり（唸り）が出る。",
    draw: "waves",
    seq: () =>
      ([[3, 2], [45, 32], [16, 15], [5, 4], [2, 1]] as const).map(([p, q]) => ({ freqs: [C4, (C4 * p) / q], label: `${p}:${q}` })),
    secondsPerBeat: 1.8,
    window: 0.03,
    links: [["spectrum", "① 音程スイープで谷を探す"], ["lissajous", "② 2 音のリサージュ図形"]],
  },
  {
    title: "3. 12 平均律は近似",
    math: "2^(k/12) ≈ p/q",
    html:
      "1 オクターブを 12 等分した 2^(k/12) は、単純な比に <b>近いが等しくない</b>。完全五度は 2 セントしかずれないが、長三度は 14 セントもずれる。" +
      "下の数直線で、純正の比（金）と平均律（白）を比べてほしい。▶ で <b>純正の長三度 5:4</b> と <b>平均律の長三度</b> を交互に鳴らす。平均律の方がわずかにうねる。",
    draw: "ratios",
    seq: () => [
      { freqs: [C4, C4 * 1.25], label: "純正 5:4" },
      { freqs: [C4, tet(64)], label: "平均律 2^(4/12)" },
      { freqs: [C4, C4 * 1.25], label: "純正 5:4" },
      { freqs: [C4, tet(64)], label: "平均律 2^(4/12)" },
    ],
    secondsPerBeat: 2.2,
    links: [["lissajous", "② 純正律と平均律で曲線が閉じるか比べる"]],
  },
  {
    title: "4. ドミソ = 4 : 5 : 6",
    math: "f, 5/4·f, 3/2·f",
    html:
      "長三和音は 3 つの周波数がちょうど <b>4 : 5 : 6</b>。合成波形は、3 音に共通の「仮想の基音」f/4 の周期でくり返す（波形の上の目盛り）。" +
      "短三和音は 10 : 12 : 15 と比が複雑になり、くり返しの周期が長くなる。これが明るい / 暗いの数学的な違いの 1 つ。",
    draw: "waves",
    seq: () => [
      { freqs: [C4, C4 * 1.25, C4 * 1.5], label: "長三和音 4:5:6" },
      { freqs: [C4, C4 * 1.2, C4 * 1.5], label: "短三和音 10:12:15" },
    ],
    secondsPerBeat: 2.4,
    window: 0.035,
    links: [["chroma-clock", "③ 12 角形上の三角形として見る"], ["tonnetz", "④ トネッツの三角形として見る"]],
  },
  {
    title: "5. 機能 = 緊張の山と谷",
    math: "T → S → D → T",
    html:
      "I – IV – V7 – I を鳴らす。棒の高さは、倍音どうしの唸りから計算した <b>不協和度</b>（倍音列の音色で計算）。" +
      "V7（ドミナント、赤）で山になり、I（トニック、緑）で谷に落ちる。「解決した」と感じるのは、この <b>緊張の解放</b>。",
    draw: "tension",
    seq: () => {
      let prev: number[] | null = null;
      return ["I", "IV", "V7", "I"].map((r) => {
        const c = parseRoman(r, 0);
        const midis = leadVoices(prev, c);
        prev = midis;
        return { freqs: midis.map(tet), label: `${r} = ${c.name}` };
      });
    },
    secondsPerBeat: 1.6,
    links: [["progression", "⑥ 進行の緊張度の時系列"]],
  },
  {
    title: "6. 進行 = 空間の中の短い経路",
    math: "Σ|Δ| 最小",
    html:
      "C → Am → F → G → C。隣り合う和音は 2 音を共有し、残りの音も <b>半音か全音</b> しか動かない（声部連結）。" +
      "トネッツでは隣の三角形へ、和音空間では短い距離の移動になる。良い進行は、空間の中を <b>少ない移動</b> で巡る経路。",
    draw: "waves",
    seq: () => {
      let prev: number[] | null = null;
      return ["I", "vi", "IV", "V", "I"].map((r) => {
        const c = parseRoman(r, 0);
        const midis = leadVoices(prev, c);
        prev = midis;
        return { freqs: midis.map(tet), label: `${r} = ${c.name}` };
      });
    },
    secondsPerBeat: 1.5,
    window: 0.03,
    links: [["tonnetz", "④ トネッツの経路"], ["progression", "⑥ 和音空間の軌跡"]],
  },
];

// ------------------------------------------------------------------ UI
let stepIdx = 0;
const play = playButton(async (on) => {
  await engine.start();
  if (on) startStep();
  else seq.stop();
});
seq.onEnd = () => play.set(false);
const nav = h("div", { class: "hl-steps" });
const prevBtn = h("button", { class: "hl-btn", type: "button" }, "← 前へ");
const nextBtn = h("button", { class: "hl-btn", type: "button" }, "次へ →");
prevBtn.addEventListener("click", () => go(stepIdx - 1));
nextBtn.addEventListener("click", () => go(stepIdx + 1));
shell.toolbar.append(play.el, prevBtn, nextBtn, nav);
shell.toolbar.append(soundControls());

const titleEl = h("h2", { style: "font-size:20px;color:var(--text);margin:0" });
const mathEl = h("div", { class: "hl-math", style: "font-size:15px;margin:4px 0 10px" });
const bodyEl = h("div", { class: "hl-note", style: "font-size:15px;line-height:1.8" });
const linksEl = h("div", { class: "hl-steps", style: "margin-top:10px" });
const textPanel = h("section", { class: "hl-panel" }, titleEl, mathEl, bodyEl, linksEl);
const vizPanel = h("section", { class: "hl-panel" });
const view = createCanvas(vizPanel, { aspect: 0.42, maxHeight: 380 });
shell.main.append(vizPanel, textPanel);

STEPS.forEach((s, i) => {
  const b = h("button", { class: "hl-step", type: "button" }, String(i));
  b.title = s.title;
  b.addEventListener("click", () => go(i));
  nav.append(b);
});

function go(i: number) {
  stepIdx = Math.max(0, Math.min(STEPS.length - 1, i));
  const s = STEPS[stepIdx]!;
  titleEl.textContent = s.title;
  mathEl.textContent = s.math;
  bodyEl.innerHTML = s.html;
  linksEl.replaceChildren(...s.links.map(([id, label]) => h("a", { class: "hl-btn", href: `../${id}/` }, label)));
  nav.querySelectorAll(".hl-step").forEach((el, k) => el.classList.toggle("active", k === stepIdx));
  history.replaceState(null, "", `#${stepIdx}`);
  if (seq.playing) startStep();
}

function startStep() {
  const s = STEPS[stepIdx]!;
  seq.loop = false;
  seq.glide = stepIdx >= 5 ? 0.1 : 0.03;
  seq.secondsPerBeat = s.secondsPerBeat;
  seq.setSteps(s.seq().map((x, i) => ({ freqs: x.freqs, beats: x.beats, meta: { label: x.label, idx: i } })));
  seq.start(0);
  play.set(true);
}

go(Math.max(0, Number(location.hash.slice(1) || 0)));

// ------------------------------------------------------------------ drawing
loop(() => {
  const s = STEPS[stepIdx]!;
  const st = engine.stateAt();
  const { ctx, width: W, height: H } = view;
  ctx.clearRect(0, 0, W, H);
  const freqs = st.level > 0.01 ? st.freqs : s.seq()[0]!.freqs;
  const label = st.event?.meta?.label ?? s.seq()[0]!.label;
  const level = st.level > 0.01 ? st.level : 0.35;
  if (s.draw === "waves") drawWaves(freqs, s.window ?? 0.02, level);
  else if (s.draw === "ratios") drawRatios(freqs);
  else drawTension(s, st.event?.meta?.idx ?? -1);
  ctx.fillStyle = "rgba(232,235,242,0.95)";
  ctx.font = "700 18px system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.fillText(label, 12, 26);
});

function drawWaves(freqs: number[], win: number, level: number) {
  const { ctx, width: W, height: H } = view;
  const n = Math.max(1, freqs.length);
  const laneH = (H - 50) / (n + 1.6);
  const top = 40;
  const N = Math.min(1600, Math.round(W * 1.5));
  // 各声部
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
    ctx.fillText(`${f.toFixed(1)} Hz`, W - 80, y0 - laneH * 0.42);
  });
  // 合成波形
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
  // くり返しの周期（最低音 × LCM(分母)）
  if (freqs.length >= 2) {
    const f0 = Math.min(...freqs);
    const den = freqs.map((f) => simplestRatio(f / f0, 3, 64).q).reduce((a, b) => lcmInt(a, b), 1);
    const period = den / f0;
    if (period < win * 1.01) {
      ctx.strokeStyle = "rgba(245,196,107,0.8)";
      ctx.fillStyle = "rgba(245,196,107,0.9)";
      ctx.font = "11px monospace";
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
      ctx.font = "11px monospace";
      ctx.fillText(`くり返し周期 ${(period * 1000).toFixed(1)} ms — 表示幅 ${(win * 1000).toFixed(0)} ms では戻らない`, 12, H - 8);
    }
  } else {
    ctx.fillStyle = "rgba(139,147,167,0.9)";
    ctx.font = "11px monospace";
    ctx.fillText(`表示幅 ${(win * 1000).toFixed(0)} ms。周期 = 1/f = ${((1 / freqs[0]!) * 1000).toFixed(2)} ms`, 12, H - 8);
  }
}

function lcmInt(a: number, b: number): number {
  let x = a, y = b;
  while (y) [x, y] = [y, x % y];
  return (a / x) * b;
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
    const xs = xOf(p / q);
    const c = cents(2 ** (k / 12), p / q);
    ctx.fillStyle = "rgba(245,196,107,0.95)";
    ctx.beginPath();
    ctx.arc(xs, y - 26, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillText(`${p}:${q}`, xs, y - 36);
    ctx.fillStyle = Math.abs(c) > 10 ? "rgba(255,122,133,0.9)" : "rgba(139,147,167,0.9)";
    ctx.fillText(`${c >= 0 ? "+" : ""}${c.toFixed(0)}¢`, x, y + 44);
  }
  ctx.fillStyle = "rgba(139,147,167,0.9)";
  ctx.textAlign = "left";
  ctx.fillText("白 = 平均律 2^(k/12)、金 = 純正の比、下の数字 = 純正からのずれ（セント）", 12, H - 8);
  // 現在の 2 音目
  if (freqs.length >= 2) {
    const r = freqs[1]! / freqs[0]!;
    const x = xOf(r);
    ctx.strokeStyle = pcColor(4, 1);
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x, y - 60);
    ctx.lineTo(x, y + 60);
    ctx.stroke();
    ctx.lineWidth = 1;
  }
}

function drawTension(s: Step, active: number) {
  const { ctx, width: W, height: H } = view;
  const items = s.seq();
  const vals = items.map((it) => chordDissonance(it.freqs));
  const max = Math.max(...vals) * 1.2;
  const bw = W / items.length;
  const funcs = ["T", "S", "D", "T"] as const;
  items.forEach((it, i) => {
    const hgt = (vals[i]! / max) * (H - 80);
    ctx.globalAlpha = i === active ? 1 : 0.4;
    ctx.fillStyle = FUNC_COLORS[funcs[i] ?? "T"];
    ctx.fillRect(i * bw + bw * 0.2, H - 30 - hgt, bw * 0.6, hgt);
    ctx.globalAlpha = 1;
    ctx.fillStyle = "rgba(232,235,242,0.9)";
    ctx.font = "13px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(it.label, i * bw + bw / 2, H - 10);
    ctx.fillText(vals[i]!.toFixed(2), i * bw + bw / 2, H - 36 - hgt);
  });
  ctx.textAlign = "left";
}
