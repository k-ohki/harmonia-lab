/**
 * ドラム・ベースの音を 1 回だけ合成する（JS 版）。crates/harmonia-dsp/src/drums.rs と同じ式。
 * WASM が読めればそちらを使う（dsp.ts）。
 */

export const DRUM_KINDS = { kick: 0, snare: 1, clap: 2, hatC: 3, hatO: 4, perc: 5, bass: 6 } as const;
export type DrumKind = keyof typeof DRUM_KINDS;

export const HAT_FREQS = [205.3, 304.4, 369.6, 522.7, 540.0, 800.0];
export const BASS_REF_HZ = 55;

export const DEFAULT_LENGTH: Record<DrumKind, number> = { kick: 0.9, snare: 0.45, clap: 0.5, hatC: 0.15, hatO: 0.9, perc: 0.35, bass: 2.0 };

class Noise {
  constructor(private s: number) {}
  next(): number {
    let x = this.s >>> 0;
    x ^= x << 13;
    x >>>= 0;
    x ^= x >>> 17;
    x ^= x << 5;
    x >>>= 0;
    this.s = x;
    return (x / 4294967295) * 2 - 1;
  }
}

class OnePole {
  private y = 0;
  private a: number;
  constructor(cut: number, sr: number) {
    this.a = Math.exp((-2 * Math.PI * cut) / sr);
  }
  lp(x: number): number {
    this.y = x + (this.y - x) * this.a;
    return this.y;
  }
  hp(x: number): number {
    return x - this.lp(x);
  }
}

const clamp = (x: number) => Math.max(-1, Math.min(1, x));

export function renderDrumJs(kind: DrumKind, sr: number, out: Float32Array, p1 = 0, p2 = 0): void {
  const tau = 2 * Math.PI;
  const k = DRUM_KINDS[kind];
  const noise = new Noise((0x9e3779b9 ^ Math.imul(k + 1, 2654435761)) >>> 0);
  const n = out.length;
  if (kind === "kick") {
    const base = p1 > 0 ? p1 : 48;
    const decay = p2 > 0 ? p2 : 0.45;
    let ph = 0;
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      const f = base + (base * 3.2 - base) * Math.exp(-t / 0.035);
      ph += (tau * f) / sr;
      const click = t < 0.002 ? noise.next() * (1 - t / 0.002) * 0.4 : 0;
      out[i] = (Math.sin(ph) * Math.exp(-t / decay) + click) * 0.95;
    }
  } else if (kind === "snare") {
    const hp = new OnePole(1800, sr);
    let p1h = 0;
    let p2h = 0;
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      p1h += (tau * 185) / sr;
      p2h += (tau * 330) / sr;
      const body = (Math.sin(p1h) * 0.6 + Math.sin(p2h) * 0.4) * Math.exp(-t / 0.07);
      const nz = hp.hp(noise.next()) * Math.exp(-t / 0.16);
      out[i] = clamp((body * 0.55 + nz * 0.8) * 0.9);
    }
  } else if (kind === "clap") {
    const hp = new OnePole(900, sr);
    const lp = new OnePole(5000, sr);
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      let env = 0;
      for (let j = 0; j < 3; j++) {
        const tk = t - j * 0.011;
        if (tk >= 0) env += Math.exp(-tk / 0.006) * (j === 2 ? 1 : 0.7);
      }
      if (t > 0.022) env += 0.5 * Math.exp(-(t - 0.022) / 0.13);
      out[i] = clamp(lp.lp(hp.hp(noise.next())) * env * 1.4);
    }
  } else if (kind === "hatC" || kind === "hatO") {
    const decay = kind === "hatC" ? 0.045 : 0.32;
    const hp1 = new OnePole(6000, sr);
    const hp2 = new OnePole(6000, sr);
    const phases = new Float64Array(6);
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      let s = 0;
      for (let j = 0; j < 6; j++) {
        phases[j] = (phases[j]! + (HAT_FREQS[j]! * 4) / sr) % 1;
        s += phases[j]! < 0.5 ? 1 : -1;
      }
      out[i] = clamp(hp2.hp(hp1.hp(s / 6)) * Math.exp(-t / decay) * 1.6);
    }
  } else if (kind === "perc") {
    const f0 = p1 > 0 ? p1 : 420;
    let ph = 0;
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      ph += (tau * f0 * (1 + 0.5 * Math.exp(-t / 0.01))) / sr;
      out[i] = Math.sin(ph) * Math.exp(-t / 0.09) * 0.8;
    }
  } else {
    const cut = p1 > 0 ? p1 : 900;
    const lp1 = new OnePole(cut, sr);
    const lp2 = new OnePole(cut, sr);
    let ph = 0;
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      ph = (ph + BASS_REF_HZ / sr) % 1;
      const saw = 2 * ph - 1;
      const sub = Math.sin(tau * ph);
      const y = lp2.lp(lp1.lp(saw * 0.6 + sub * 0.7));
      out[i] = clamp(y * Math.min(1, t / 0.004) * Math.exp(-t / 1.6) * 1.1);
    }
  }
  const fade = Math.min(n, Math.floor(0.003 * sr));
  for (let j = 0; j < fade; j++) out[n - 1 - j]! *= j / fade;
}
