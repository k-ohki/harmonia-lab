import { describe, expect, it } from "vitest";
import { analyzePartials, detectPitch, prepareSamples } from "../src/analysis.ts";
import { DEFAULT_LENGTH, DRUM_KINDS, renderDrumJs, type DrumKind } from "../src/drums.ts";

const SR = 48000;
function tone(partials: [number, number][], f0: number, seconds = 1, noise = 0): Float32Array {
  const x = new Float32Array(SR * seconds);
  let s = 1;
  for (let i = 0; i < x.length; i++) {
    let v = 0;
    for (const [r, a] of partials) v += a * Math.sin((2 * Math.PI * f0 * r * i) / SR);
    s = (s * 16807) % 2147483647;
    x[i] = v * 0.3 + noise * ((s / 2147483647) * 2 - 1);
  }
  return x;
}

describe("sample analysis", () => {
  it("detects the pitch of a harmonic tone", () => {
    for (const f of [82.4, 220, 440, 659.3]) {
      const p = detectPitch(tone([[1, 1], [2, 0.5], [3, 0.3]], f), SR);
      expect(p).not.toBeNull();
      expect(Math.abs(1200 * Math.log2(p!.f0 / f))).toBeLessThan(5);
    }
  });
  it("returns null for noise (unpitched, drum-like)", () => {
    const x = new Float32Array(SR);
    let s = 7;
    for (let i = 0; i < x.length; i++) {
      s = (s * 16807) % 2147483647;
      x[i] = (s / 2147483647) * 2 - 1;
    }
    expect(detectPitch(x, SR)).toBeNull();
  });
  it("measures inharmonic partials (metal bar)", () => {
    const x = tone([[1, 1], [2.7565, 0.5], [5.4039, 0.3]], 300);
    const { partials } = analyzePartials(x, SR, 300, 3);
    expect(partials.map((p) => p.ratio)).toEqual([expect.closeTo(1, 2), expect.closeTo(2.7565, 2), expect.closeTo(5.4039, 2)]);
  });
  it("prepare trims silence and normalizes", () => {
    const x = new Float32Array(SR);
    for (let i = 20000; i < 30000; i++) x[i] = 0.2 * Math.sin(i / 10);
    const y = prepareSamples(x, SR);
    expect(y.length).toBeLessThan(11000);
    expect(Math.max(...Array.from(y, Math.abs))).toBeCloseTo(0.9, 1);
  });
});

describe("drum synthesis (JS)", () => {
  it("every kind is bounded, non-silent and ends at zero", () => {
    for (const k of Object.keys(DRUM_KINDS) as DrumKind[]) {
      const out = new Float32Array(Math.floor(DEFAULT_LENGTH[k] * SR));
      renderDrumJs(k, SR, out);
      let e = 0;
      for (const v of out) {
        expect(Number.isFinite(v) && Math.abs(v) <= 1).toBe(true);
        e += v * v;
      }
      expect(e).toBeGreaterThan(1);
      expect(Math.abs(out[out.length - 1]!)).toBe(0);
    }
  });
  it("hi-hat partials are inharmonic (808 square cluster)", () => {
    const out = new Float32Array(SR * 0.9);
    renderDrumJs("hatO", SR, out);
    const p = detectPitch(out, SR);
    expect(p).toBeNull();
  });
});
