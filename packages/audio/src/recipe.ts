/**
 * 音のレシピ：AI（または人）が書く小さな JSON から音を合成する。
 * AI は音そのもの（波形）を出力しない。部分音・FM・ノイズ・フィルター・エンベロープの「設計図」だけを書き、
 * ここで一度だけ合成してサンプルにする。レシピは数百バイトなので、保存・共有・再利用が安い。
 *
 * {
 *   "name": "ガムランの金属音", "slot": "perc", "duration": 1.2, "baseHz": 330,
 *   "layers": [
 *     { "type": "partials", "partials": [{ "ratio": 1, "amp": 1, "decay": 0.9 }, { "ratio": 2.76, "amp": 0.5, "decay": 0.4 }],
 *       "pitchEnv": { "from": 1.02, "time": 0.02 }, "fm": { "ratio": 1.41, "index": 0.8, "decay": 0.15 } },
 *     { "type": "noise", "amp": 0.2, "decay": 0.03, "filter": { "type": "highpass", "hz": 5000, "q": 0.7 } }
 *   ],
 *   "attack": 0.002, "drive": 0.1, "gain": 0.9
 * }
 */

export type RecipeSlot = "kick" | "snare" | "clap" | "hatC" | "hatO" | "perc" | "bass" | "chord" | "lead" | "arp";
export const RECIPE_SLOTS: readonly RecipeSlot[] = ["kick", "snare", "clap", "hatC", "hatO", "perc", "bass", "chord", "lead", "arp"];

export interface RecipePartial {
  ratio: number;
  amp: number;
  /** 減衰の時定数（秒）。0 以下なら持続 */
  decay: number;
}

export interface PartialsLayer {
  type: "partials";
  partials: RecipePartial[];
  /** 打った瞬間の音程の倍率（from）から 1 へ、time 秒で指数的に戻る（キックの「ドン」） */
  pitchEnv?: { from: number; time: number };
  /** 周波数変調：変調波の比・深さ（index）・深さの減衰 */
  fm?: { ratio: number; index: number; decay: number };
  amp?: number;
}

/** 基本波形（ファミコン風の矩形波・三角波など）。帯域制限はしない（チップチューンらしい荒さ） */
export interface WaveLayer {
  type: "wave";
  shape: "pulse" | "triangle" | "saw" | "sine";
  /** 矩形波のデューティ比（0.125 / 0.25 / 0.5 がファミコンの 3 種） */
  duty?: number;
  /** 基準周波数に対する比 */
  ratio?: number;
  amp: number;
  /** 減衰の時定数（0 = 持続） */
  decay: number;
  /** 4 ビット風に振幅を量子化する段数（0 で無効。ファミコンの三角波は 16 段） */
  steps?: number;
}

export interface NoiseLayer {
  type: "noise";
  amp: number;
  attack?: number;
  decay: number;
  filter?: { type: "lowpass" | "highpass" | "bandpass"; hz: number; q?: number; toHz?: number };
}

export interface SoundRecipe {
  name: string;
  slot: RecipeSlot;
  /** 秒（0.05〜4） */
  duration: number;
  /** 部分音の比の基準周波数。音程つきのスロット（bass・chord）ではこれが「この音の高さ」 */
  baseHz: number;
  layers: (PartialsLayer | NoiseLayer | WaveLayer)[];
  attack?: number;
  /** 持続音（パッドなど）：再生時に後半をループして、音符の長さだけ鳴らし続ける */
  sustain?: boolean;
  /** 0..1：tanh による歪み */
  drive?: number;
  /** 正規化後のピーク（0..0.95） */
  gain?: number;
  description?: string;
}

const clamp = (x: unknown, lo: number, hi: number, dflt: number): number =>
  typeof x === "number" && Number.isFinite(x) ? Math.max(lo, Math.min(hi, x)) : dflt;

/** 入力を検証し、範囲内に切り詰めたレシピにする（AI の出力をそのまま信用しない） */
export function validateRecipe(input: unknown): SoundRecipe | null {
  if (!input || typeof input !== "object") return null;
  const o = input as Record<string, unknown>;
  const slot = RECIPE_SLOTS.includes(o.slot as RecipeSlot) ? (o.slot as RecipeSlot) : null;
  if (!slot || !Array.isArray(o.layers)) return null;
  const layers: (PartialsLayer | NoiseLayer | WaveLayer)[] = [];
  for (const l of o.layers.slice(0, 4)) {
    if (!l || typeof l !== "object") continue;
    const L = l as Record<string, unknown>;
    if (L.type === "partials" && Array.isArray(L.partials)) {
      const partials = L.partials
        .slice(0, 16)
        .map((p) => p as Record<string, unknown>)
        .map((p) => ({ ratio: clamp(p.ratio, 0.05, 40, 1), amp: clamp(p.amp, 0, 1, 0.5), decay: clamp(p.decay, 0, 8, 0.5) }))
        .filter((p) => p.amp > 0);
      if (!partials.length) continue;
      const layer: PartialsLayer = { type: "partials", partials, amp: clamp(L.amp, 0, 1, 1) };
      const pe = L.pitchEnv as Record<string, unknown> | undefined;
      if (pe && typeof pe === "object") layer.pitchEnv = { from: clamp(pe.from, 0.25, 8, 1), time: clamp(pe.time, 0.001, 1, 0.03) };
      const fm = L.fm as Record<string, unknown> | undefined;
      if (fm && typeof fm === "object") layer.fm = { ratio: clamp(fm.ratio, 0.05, 20, 1), index: clamp(fm.index, 0, 20, 1), decay: clamp(fm.decay, 0, 8, 0.3) };
      layers.push(layer);
    } else if (L.type === "wave" && ["pulse", "triangle", "saw", "sine"].includes(L.shape as string)) {
      layers.push({
        type: "wave",
        shape: L.shape as WaveLayer["shape"],
        duty: clamp(L.duty, 0.05, 0.95, 0.5),
        ratio: clamp(L.ratio, 0.125, 16, 1),
        amp: clamp(L.amp, 0, 1, 0.6),
        decay: clamp(L.decay, 0, 8, 0),
        steps: Math.round(clamp(L.steps, 0, 64, 0)),
      });
    } else if (L.type === "noise") {
      const layer: NoiseLayer = { type: "noise", amp: clamp(L.amp, 0, 1, 0.5), attack: clamp(L.attack, 0, 1, 0.001), decay: clamp(L.decay, 0.001, 8, 0.1) };
      const f = L.filter as Record<string, unknown> | undefined;
      if (f && typeof f === "object" && ["lowpass", "highpass", "bandpass"].includes(f.type as string)) {
        layer.filter = { type: f.type as "lowpass", hz: clamp(f.hz, 20, 18000, 1000), q: clamp(f.q, 0.1, 30, 0.7) };
        if (typeof f.toHz === "number") layer.filter.toHz = clamp(f.toHz, 20, 18000, layer.filter.hz);
      }
      layers.push(layer);
    }
  }
  if (!layers.length) return null;
  return {
    name: typeof o.name === "string" && o.name.trim() ? o.name.trim().slice(0, 40) : "AI の音",
    slot,
    duration: clamp(o.duration, 0.05, 4, slot === "bass" || slot === "chord" ? 1.6 : 0.6),
    baseHz: clamp(o.baseHz, 20, 4000, slot === "bass" ? 55 : slot === "chord" ? 261.63 : 200),
    layers,
    attack: clamp(o.attack, 0, 0.5, 0.002),
    drive: clamp(o.drive, 0, 1, 0),
    gain: clamp(o.gain, 0.05, 0.95, 0.9),
    sustain: o.sustain === true,
    description: typeof o.description === "string" ? o.description.slice(0, 200) : undefined,
  };
}

/** RBJ の双二次フィルター（係数は周波数ごとに作り直せるよう関数で） */
function biquad(type: "lowpass" | "highpass" | "bandpass", f: number, q: number, sr: number) {
  const w = (2 * Math.PI * Math.min(f, sr * 0.45)) / sr;
  const cos = Math.cos(w);
  const alpha = Math.sin(w) / (2 * q);
  let b0: number, b1: number, b2: number;
  if (type === "lowpass") [b0, b1, b2] = [(1 - cos) / 2, 1 - cos, (1 - cos) / 2];
  else if (type === "highpass") [b0, b1, b2] = [(1 + cos) / 2, -(1 + cos), (1 + cos) / 2];
  else [b0, b1, b2] = [alpha, 0, -alpha];
  const a0 = 1 + alpha;
  return { b0: b0 / a0, b1: b1 / a0, b2: b2 / a0, a1: (-2 * cos) / a0, a2: (1 - alpha) / a0 };
}

/** レシピを合成する（決定的：同じレシピからは同じ音） */
export function renderRecipe(r: SoundRecipe, sr: number): Float32Array {
  const n = Math.max(1, Math.floor(r.duration * sr));
  const out = new Float64Array(n);
  const tau = 2 * Math.PI;
  let seed = 0x2545f491;
  const rnd = () => {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return ((seed >>> 0) / 4294967295) * 2 - 1;
  };
  for (const L of r.layers) {
    if (L.type === "partials") {
      const la = L.amp ?? 1;
      const phases = new Float64Array(L.partials.length);
      let modPhase = 0;
      for (let i = 0; i < n; i++) {
        const t = i / sr;
        const pf = L.pitchEnv ? 1 + (L.pitchEnv.from - 1) * Math.exp(-t / L.pitchEnv.time) : 1;
        const f0 = r.baseHz * pf;
        let fmv = 0;
        if (L.fm) {
          modPhase += (tau * f0 * L.fm.ratio) / sr;
          fmv = L.fm.index * Math.sin(modPhase) * (L.fm.decay > 0 ? Math.exp(-t / L.fm.decay) : 1);
        }
        let s = 0;
        for (let k = 0; k < L.partials.length; k++) {
          const p = L.partials[k]!;
          const f = f0 * p.ratio;
          if (f > sr * 0.45) continue;
          phases[k] = phases[k]! + (tau * f) / sr;
          const env = p.decay > 0 ? Math.exp(-t / p.decay) : 1;
          s += p.amp * env * Math.sin(phases[k]! + fmv);
        }
        out[i]! += la * s;
      }
    } else if (L.type === "wave") {
      const f = r.baseHz * (L.ratio ?? 1);
      if (f > sr * 0.45) continue;
      let ph = 0;
      for (let i = 0; i < n; i++) {
        const t = i / sr;
        ph = (ph + f / sr) % 1;
        let v: number;
        if (L.shape === "pulse") v = ph < (L.duty ?? 0.5) ? 1 : -1;
        else if (L.shape === "triangle") v = 1 - 4 * Math.abs(ph - 0.5);
        else if (L.shape === "saw") v = 2 * ph - 1;
        else v = Math.sin(tau * ph);
        if (L.steps) v = Math.round(v * (L.steps / 2)) / (L.steps / 2);
        out[i]! += L.amp * (L.decay > 0 ? Math.exp(-t / L.decay) : 1) * v;
      }
    } else {
      const f = L.filter;
      let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
      let c = f ? biquad(f.type, f.hz, f.q ?? 0.7, sr) : null;
      for (let i = 0; i < n; i++) {
        const t = i / sr;
        if (f?.toHz && i % 64 === 0) c = biquad(f.type, f.hz * (f.toHz / f.hz) ** (i / n), f.q ?? 0.7, sr);
        let x = rnd();
        if (c) {
          const y = c.b0 * x + c.b1 * x1 + c.b2 * x2 - c.a1 * y1 - c.a2 * y2;
          [x2, x1, y2, y1] = [x1, x, y1, y];
          x = y;
        }
        const att = L.attack && L.attack > 0 ? Math.min(1, t / L.attack) : 1;
        out[i]! += L.amp * att * Math.exp(-t / L.decay) * x;
      }
    }
  }
  // 立ち上がり・歪み・正規化・終端のフェード
  const atk = Math.max(1, Math.floor((r.attack ?? 0.002) * sr));
  const drive = r.drive ?? 0;
  let peak = 0;
  for (let i = 0; i < n; i++) {
    let v = out[i]! * Math.min(1, i / atk);
    if (drive > 0) v = Math.tanh(v * (1 + 8 * drive)) / Math.tanh(1 + 8 * drive);
    out[i] = v;
    peak = Math.max(peak, Math.abs(v));
  }
  const g = peak > 0 ? (r.gain ?? 0.9) / peak : 0;
  const res = new Float32Array(n);
  const fade = Math.min(n, Math.floor(0.005 * sr));
  for (let i = 0; i < n; i++) res[i] = out[i]! * g * (i >= n - fade ? (n - 1 - i) / fade : 1);
  return res;
}

/** 音程つきのスロット（ベース・和音）か */
export function isPitchedSlot(s: RecipeSlot): boolean {
  return s === "bass" || s === "chord" || s === "lead" || s === "arp";
}

/**
 * 持続音のループ区間（秒）：基準周波数の周期の整数倍に合わせて、継ぎ目でクリックが出にくくする。
 */
export function sustainLoop(r: SoundRecipe): { start: number; end: number } | null {
  if (!r.sustain) return null;
  const period = 1 / r.baseHz;
  const start = Math.min(r.duration * 0.5, Math.max(0.05, (r.attack ?? 0) + 0.05));
  const span = Math.floor((r.duration - start - 0.02) / period) * period;
  return span > 0.05 ? { start, end: start + span } : null;
}
