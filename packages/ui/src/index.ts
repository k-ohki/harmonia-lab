/**
 * 共通 UI：配色（pc ごとの固定色）、DOM ヘルパ、Canvas ヘルパ、再生ボタン、鍵盤。
 */
import "./style.css";
import { chromaticToFifths, mod12, pcName, type Tuning, TUNINGS } from "@harmonia/theory";

// ---------------------------------------------------------------- color

/**
 * pc の色。色相は五度圏の位置に比例させる（近親調は近い色になる）。
 * C = 暖かい黄、G, D… と時計回りに色相が回る。
 */
export function pcHue(pc: number): number {
  return (70 + chromaticToFifths(mod12(Math.round(pc))) * 30) % 360;
}

export function pcColor(pc: number, alpha = 1, lightness = 0.78, chroma = 0.14): string {
  return `oklch(${lightness} ${chroma} ${pcHue(pc)} / ${alpha})`;
}

/** 連続値 pc（純正律などで半端な値）にも対応した色 */
export function pcColorContinuous(pc: number, alpha = 1): string {
  const lo = Math.floor(pc);
  const t = pc - lo;
  const h0 = pcHue(lo);
  let h1 = pcHue(lo + 1);
  if (h1 - h0 > 180) h1 -= 360;
  if (h0 - h1 > 180) h1 += 360;
  return `oklch(0.78 0.14 ${(h0 + (h1 - h0) * t + 360) % 360} / ${alpha})`;
}

export const FUNC_COLORS = { T: "#7be0b0", S: "#7fb4ff", D: "#ff8f7a" } as const;

// ---------------------------------------------------------------- DOM

type Attrs = Record<string, string | number | boolean | EventListener | undefined>;

export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Attrs = {},
  ...children: (Node | string | null | undefined)[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === false) continue;
    if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2), v);
    else if (k === "class") el.className = String(v);
    else if (k === "html") el.innerHTML = String(v);
    else el.setAttribute(k, v === true ? "" : String(v));
  }
  for (const c of children) if (c != null) el.append(c);
  return el;
}

export interface AppShell {
  root: HTMLElement;
  toolbar: HTMLElement;
  main: HTMLElement;
}

export const APPS = [
  { id: "learn", name: "学ぶ" },
  { id: "spectrum", name: "① 倍音スペクトル" },
  { id: "lissajous", name: "② リサージュ" },
  { id: "chroma-clock", name: "③ クロマ時計" },
  { id: "tonnetz", name: "④ トネッツ" },
  { id: "progression", name: "⑥ 進行" },
  { id: "pure-harmony", name: "⑦ 純正の和声" },
  { id: "dj", name: "⑧ 群論クリエイター" },
] as const;

/** 各アプリ共通の外枠。home へのリンクと他アプリへのナビを持つ */
export function createShell(opts: { title: string; subtitle?: string; current?: string }): AppShell {
  const nav = h(
    "nav",
    { class: "nav" },
    h("a", { href: "../" }, "harmonia-lab"),
    ...APPS.filter((a) => a.id !== opts.current).map((a) => h("a", { href: `../${a.id}/` }, a.name)),
  );
  const header = h("header", { class: "hl-header" }, h("h1", {}, opts.title), opts.subtitle ? h("span", { class: "sub" }, opts.subtitle) : null, nav);
  const toolbar = h("div", { class: "hl-toolbar" });
  const main = h("main", { style: "display:flex;flex-direction:column;gap:14px" });
  const footer = h("footer", { class: "hl-footer" }, "harmonia-lab — 音楽理論を周波数比と Z₁₂ の幾何で見る");
  const root = h("div", { class: "hl-app" }, header, toolbar, main, footer);
  document.body.append(root);
  return { root, toolbar, main };
}

const PLAY_ICON = `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M7 4.5v15l13-7.5z"/></svg>`;
const STOP_ICON = `<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="6" width="12" height="12" rx="2"/></svg>`;

/** ワンボタン：押すと鳴って見える。もう一度押すと止まる */
export function playButton(onToggle: (playing: boolean) => void | Promise<void>): {
  el: HTMLButtonElement;
  set: (playing: boolean) => void;
} {
  let playing = false;
  const el = h("button", { class: "hl-play", "aria-label": "再生", html: PLAY_ICON });
  const set = (p: boolean) => {
    playing = p;
    el.innerHTML = p ? STOP_ICON : PLAY_ICON;
    el.classList.toggle("playing", p);
    el.setAttribute("aria-label", p ? "停止" : "再生");
  };
  el.addEventListener("click", async () => {
    set(!playing);
    await onToggle(playing);
  });
  return { el, set };
}

export function select<T extends string>(
  label: string,
  options: readonly { value: T; label: string; group?: string }[],
  value: T,
  onChange: (v: T) => void,
): { el: HTMLElement; set: (v: T) => void } {
  // group があれば <optgroup> でまとめる（出現順）
  const s = h("select", {});
  const groups = new Map<string, HTMLElement>();
  for (const o of options) {
    const opt = h("option", { value: o.value }, o.label);
    if (o.group) {
      let g = groups.get(o.group);
      if (!g) {
        g = h("optgroup", { label: o.group });
        groups.set(o.group, g);
        s.append(g);
      }
      g.append(opt);
    } else s.append(opt);
  }
  s.value = value;
  s.addEventListener("change", () => onChange(s.value as T));
  return { el: h("label", { class: "hl-field" }, label, s), set: (v) => (s.value = v) };
}

export function segmented<T extends string>(
  options: readonly { value: T; label: string }[],
  value: T,
  onChange: (v: T) => void,
): { el: HTMLElement; set: (v: T) => void } {
  const btns = options.map((o) => h("button", { type: "button" }, o.label));
  const set = (v: T) => btns.forEach((b, i) => b.classList.toggle("on", options[i]!.value === v));
  btns.forEach((b, i) =>
    b.addEventListener("click", () => {
      set(options[i]!.value);
      onChange(options[i]!.value);
    }),
  );
  set(value);
  return { el: h("div", { class: "hl-seg" }, ...btns), set };
}

export function tuningControl(value: Tuning, onChange: (t: Tuning) => void) {
  const labels: Record<Tuning, string> = { "12-TET": "平均律", just: "純正律", pythagorean: "ピタゴラス" };
  return segmented(
    TUNINGS.map((t) => ({ value: t, label: labels[t] })),
    value,
    onChange,
  );
}

export function keySelect(value: number, onChange: (pc: number) => void) {
  const opts = Array.from({ length: 12 }, (_, i) => ({ value: String(i), label: `${pcName(i, [1, 3, 8, 10].includes(i))} 調` }));
  return select("調", opts, String(value), (v) => onChange(Number(v)));
}

// ---------------------------------------------------------------- canvas

export interface CanvasView {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  /** CSS ピクセル単位の幅・高さ */
  width: number;
  height: number;
  dpr: number;
}

/**
 * HiDPI 対応の Canvas2D。aspect（高さ/幅）か固定高さで自動リサイズ。
 */
export function createCanvas(parent: HTMLElement, opts: { aspect?: number; height?: number; maxHeight?: number } = {}): CanvasView {
  const canvas = h("canvas", { class: "hl-canvas" });
  parent.append(canvas);
  const ctx = canvas.getContext("2d")!;
  const view: CanvasView = { canvas, ctx, width: 1, height: 1, dpr: 1 };
  const resize = () => {
    const w = canvas.parentElement!.clientWidth - 0;
    let hgt = opts.height ?? w * (opts.aspect ?? 0.5);
    if (opts.maxHeight) hgt = Math.min(hgt, opts.maxHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.style.height = `${hgt}px`;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(hgt * dpr);
    view.width = w;
    view.height = hgt;
    view.dpr = dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  new ResizeObserver(resize).observe(parent);
  resize();
  return view;
}

/** 毎フレーム呼ぶ。dt は秒 */
export function loop(cb: (t: number, dt: number) => void): () => void {
  let last = performance.now();
  let id = 0;
  const f = (now: number) => {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    cb(now / 1000, dt);
    id = requestAnimationFrame(f);
  };
  id = requestAnimationFrame(f);
  return () => cancelAnimationFrame(id);
}

/** 指数平滑（フレームレート非依存） */
export function damp(current: number, target: number, rate: number, dt: number): number {
  return target + (current - target) * Math.exp(-rate * dt);
}

/** 角度の指数平滑（最短方向） */
export function dampAngle(current: number, target: number, rate: number, dt: number): number {
  let d = target - current;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return current + d * (1 - Math.exp(-rate * dt));
}

// ---------------------------------------------------------------- keyboard

const BLACK = new Set([1, 3, 6, 8, 10]);

/**
 * 画面鍵盤。active な MIDI ノートを色付けし、タップで onToggle を呼ぶ。
 */
export function keyboard(
  lowMidi: number,
  highMidi: number,
  onToggle: (midi: number) => void,
): { el: HTMLElement; setActive: (midis: readonly number[]) => void } {
  const el = h("div", { class: "hl-kbd" });
  const whites: number[] = [];
  for (let m = lowMidi; m <= highMidi; m++) if (!BLACK.has(mod12(m))) whites.push(m);
  const ww = 100 / whites.length;
  const keys = new Map<number, HTMLElement>();
  for (let m = lowMidi; m <= highMidi; m++) {
    const black = BLACK.has(mod12(m));
    const k = h("div", { class: `k ${black ? "b" : "w"}` });
    k.style.setProperty("--c", pcColor(m));
    if (black) {
      const idx = whites.findIndex((w) => w > m);
      k.style.left = `${idx * ww - ww * 0.32}%`;
      k.style.width = `${ww * 0.64}%`;
    } else {
      const idx = whites.indexOf(m);
      k.style.left = `${idx * ww}%`;
      k.style.width = `${ww}%`;
      if (mod12(m) === 0) k.append(h("span", { class: "lbl" }, `C${Math.floor(m / 12) - 1}`));
    }
    k.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      onToggle(m);
    });
    keys.set(m, k);
    el.append(k);
  }
  return {
    el,
    setActive: (midis) => {
      const s = new Set(midis);
      keys.forEach((k, m) => k.classList.toggle("on", s.has(m)));
    },
  };
}

// ---------------------------------------------------------------- color conversion

let colorCtx: CanvasRenderingContext2D | null = null;
const rgbCache = new Map<string, [number, number, number]>();
/** CSS 色文字列 → 線形でない sRGB [0..1]（WebGPU 用） */
export function cssToRgb(css: string): [number, number, number] {
  const hit = rgbCache.get(css);
  if (hit) return hit;
  colorCtx ??= document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
  colorCtx.clearRect(0, 0, 1, 1);
  colorCtx.fillStyle = "#000";
  colorCtx.fillStyle = css;
  colorCtx.fillRect(0, 0, 1, 1);
  const d = colorCtx.getImageData(0, 0, 1, 1).data;
  const rgb: [number, number, number] = [d[0]! / 255, d[1]! / 255, d[2]! / 255];
  rgbCache.set(css, rgb);
  return rgb;
}

// ---------------------------------------------------------------- 3D math (column-major mat4)

export type Mat4 = Float32Array<ArrayBuffer>;

export function perspective(fovy: number, aspect: number, near: number, far: number): Mat4 {
  const f = 1 / Math.tan(fovy / 2);
  const m = new Float32Array(16);
  m[0] = f / aspect;
  m[5] = f;
  m[10] = far / (near - far);
  m[11] = -1;
  m[14] = (far * near) / (near - far);
  return m;
}

export function mul4(a: Mat4, b: Mat4): Mat4 {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++) {
      let s = 0;
      for (let k = 0; k < 4; k++) s += a[k * 4 + r]! * b[c * 4 + k]!;
      o[c * 4 + r] = s;
    }
  return o;
}

/** 視点：原点を中心に yaw/pitch で回り、距離 dist から見る */
export function orbitView(yaw: number, pitch: number, dist: number): Mat4 {
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
  // R = Rx(pitch) * Ry(yaw), then translate z by -dist
  const m = new Float32Array([
    cy, sp * sy, -cp * sy, 0,
    0, cp, sp, 0,
    sy, -sp * cy, cp * cy, 0,
    0, 0, -dist, 1,
  ]);
  return m;
}

export function transformPoint(m: Mat4, x: number, y: number, z: number): [number, number, number, number] {
  return [
    m[0]! * x + m[4]! * y + m[8]! * z + m[12]!,
    m[1]! * x + m[5]! * y + m[9]! * z + m[13]!,
    m[2]! * x + m[6]! * y + m[10]! * z + m[14]!,
    m[3]! * x + m[7]! * y + m[11]! * z + m[15]!,
  ];
}

/** ドラッグで yaw/pitch を回すハンドラ */
export function dragOrbit(el: HTMLElement, state: { yaw: number; pitch: number; dragging?: boolean }) {
  let lx = 0, ly = 0, down = false;
  el.addEventListener("pointerdown", (e) => {
    down = true;
    state.dragging = true;
    lx = e.clientX;
    ly = e.clientY;
    el.setPointerCapture(e.pointerId);
  });
  el.addEventListener("pointermove", (e) => {
    if (!down) return;
    state.yaw += (e.clientX - lx) * 0.008;
    state.pitch = Math.max(-1.4, Math.min(1.4, state.pitch + (e.clientY - ly) * 0.008));
    lx = e.clientX;
    ly = e.clientY;
  });
  const up = () => {
    down = false;
    state.dragging = false;
  };
  el.addEventListener("pointerup", up);
  el.addEventListener("pointercancel", up);
}
