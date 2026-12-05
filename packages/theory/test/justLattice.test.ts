import { describe, expect, it } from "vitest";
import {
  closeVoicing,
  latticeCents,
  latticePcOf,
  latticeRatio,
  parseRoman,
  smoothVoiceLeading,
  tetDeviation,
  tuneProgression,
  type Chord,
} from "../src/index.ts";

function voiced(romans: string[], key = 0) {
  let prev: number[] | null = null;
  return romans.map((r) => {
    const chord: Chord = parseRoman(r, key);
    const midis = prev ? smoothVoiceLeading(prev, chord.pcs).to : closeVoicing(chord, 55);
    prev = midis;
    return { chord, midis };
  });
}

describe("just lattice", () => {
  it("ratios and pcs of basic vectors", () => {
    expect(latticeRatio({ a: 1, b: 0 })).toEqual({ p: 3, q: 2 });
    expect(latticeRatio({ a: 0, b: 1 })).toEqual({ p: 5, q: 4 });
    expect(latticeRatio({ a: 1, b: -1 })).toEqual({ p: 6, q: 5 });
    expect(latticeRatio({ a: 0, b: 0, c: 1 })).toEqual({ p: 7, q: 4 });
    expect(latticePcOf({ a: 4, b: -1 })).toBe(0); // コンマは pc 0
    expect(latticePcOf({ a: 0, b: 3 })).toBe(0); // ディエシスも pc 0
  });
  it("syntonic comma is 21.5 cents and diesis 41.1 cents", () => {
    expect(latticeCents({ a: 4, b: -1 }) - 4 * 1200).toBeCloseTo(21.506, 2);
    expect(7 * 1200 - latticeCents({ a: 0, b: 3 })).toBeCloseTo(41.059, 2);
  });
  it("12-TET deviations", () => {
    expect(tetDeviation({ a: 1, b: 0 })).toBeCloseTo(1.955, 2);
    expect(tetDeviation({ a: 0, b: 1 })).toBeCloseTo(-13.686, 2);
  });
});

describe("tuning strategies", () => {
  const pump = voiced(["I", "vi", "ii", "V", "I"]);

  it("adaptive-hold: every chord is pure", () => {
    for (const s of tuneProgression(pump, "adaptive-hold")) {
      const sorted = [...s.freqs].sort((a, b) => a - b);
      const r = sorted.map((f) => f / sorted[0]!);
      // 長・短三和音の転回形のいずれかの純正比に一致
      const ok = [
        [1, 5 / 4, 3 / 2], [1, 6 / 5, 8 / 5], [1, 4 / 3, 5 / 3], // 長
        [1, 6 / 5, 3 / 2], [1, 5 / 4, 5 / 3], [1, 4 / 3, 8 / 5], // 短
      ].some((t) => t.every((x, i) => Math.abs(1200 * Math.log2(r[i]! / x)) < 1e-6));
      expect(ok, `${s.chord.name}: ${r.map((x) => x.toFixed(4))}`).toBe(true);
    }
  });

  it("adaptive-hold: I–vi–ii–V–I drifts down by a syntonic comma (comma pump)", () => {
    const t = tuneProgression(pump, "adaptive-hold");
    expect(t.at(-1)!.drift - t[0]!.drift).toBeCloseTo(-21.506, 2);
    expect([t.at(-1)!.root.a, t.at(-1)!.root.b]).toEqual([-4, 1]);
  });

  it("adaptive-hold drift accumulates over loops", () => {
    const t = tuneProgression(pump, "adaptive-hold", 0, 3);
    expect(t.at(-1)!.drift - t[0]!.drift).toBeCloseTo(-3 * 21.506, 1);
  });

  it("adaptive-anchor: no drift, but stays within ±25 cents", () => {
    const t = tuneProgression(pump, "adaptive-anchor", 0, 4);
    for (const s of t) expect(Math.abs(s.drift)).toBeLessThan(25);
    expect(t.at(-1)!.drift).toBeCloseTo(t[0]!.drift, 6);
  });

  it("fixed-just: ii chord has a narrow fifth (40/27, wolf by a comma)", () => {
    const t = tuneProgression(pump, "fixed-just");
    const ii = t[2]!;
    const d = ii.freqs[ii.midis.findIndex((m) => m % 12 === 2)]!;
    const a = ii.freqs[ii.midis.findIndex((m) => m % 12 === 9)]!;
    let r = a / d;
    while (r < 1) r *= 2;
    while (r >= 2) r /= 2;
    expect(1200 * Math.log2(r / 1.5)).toBeCloseTo(-21.506, 2);
  });

  it("12-TET has zero deviations", () => {
    for (const s of tuneProgression(pump, "12-TET")) for (const d of s.deviations) expect(Math.abs(d)).toBeLessThan(1e-9);
  });

  it("dominant seventh is 4:5:6:7 in adaptive tuning", () => {
    const t = tuneProgression(voiced(["V7"]), "adaptive-hold");
    const s = t[0]!;
    const g = s.freqs[s.midis.findIndex((m) => m % 12 === 7)]!;
    const f = s.freqs[s.midis.findIndex((m) => m % 12 === 5)]!;
    let r = f / g;
    while (r < 1) r *= 2;
    while (r >= 2) r /= 2;
    expect(r).toBeCloseTo(7 / 4, 9);
  });
});
