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
  { id: "spectrum", name: "① 倍音スペクトル" },
  { id: "lissajous", name: "② リサージュ" },
  { id: "chroma-clock", name: "③ クロマ時計" },
  { id: "tonnetz", name: "④ トネッツ" },
  { id: "progression", name: "⑥ 進行" },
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
  options: readonly { value: T; label: string }[],
  value: T,
  onChange: (v: T) => void,
): { el: HTMLElement; set: (v: T) => void } {
  const s = h("select", {}, ...options.map((o) => h("option", { value: o.value }, o.label)));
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
