import { describe, expect, it } from "vitest";
import { fifthChain, fifthChainRatios, MEANTONE_FIFTH_CENTS, nearestReference, primeExponents, ratioCents, TEMPERAMENTS } from "../src/index.ts";

describe("音律データ", () => {
  it("どの音律も 0 始まり・昇順・1200 未満、比があればセントと一致", () => {
    for (const t of TEMPERAMENTS) {
      expect(t.cents[0]).toBeCloseTo(0, 9);
      for (let i = 1; i < t.cents.length; i++) expect(t.cents[i]!).toBeGreaterThan(t.cents[i - 1]!);
      expect(t.cents.at(-1)!).toBeLessThan(1200);
      if (t.ratios) {
        expect(t.ratios.length).toBe(t.cents.length);
        t.ratios.forEach(([p, q], i) => expect(ratioCents(p, q)).toBeCloseTo(t.cents[i]!, 6));
      }
      expect(t.source.length).toBeGreaterThan(0);
    }
  });

  it("五声は 1, 9/8, 81/64, 3/2, 27/16", () => {
    expect(fifthChainRatios(0, 4)).toEqual([[1, 1], [9, 8], [81, 64], [3, 2], [27, 16]]);
  });

  it("下向きの五度は 4/3 など", () => {
    expect(fifthChainRatios(-1, 1)).toEqual([[1, 1], [4, 3], [3, 2]]);
  });

  it("中全音律は五度 4 回で 5:4 の 2 オクターブ上", () => {
    expect(4 * MEANTONE_FIFTH_CENTS - 2400).toBeCloseTo(ratioCents(5, 4), 9);
    const m = fifthChain(-3, 8, MEANTONE_FIFTH_CENTS);
    expect(m.length).toBe(12);
    expect(m.some((c) => Math.abs(c - ratioCents(5, 4)) < 1e-9)).toBe(true);
  });

  it("最も近い参照比", () => {
    expect(nearestReference(400).ratio).toEqual([5, 4]);
    expect(nearestReference(400).diff).toBeCloseTo(13.69, 2);
    expect(nearestReference(1190).ratio).toEqual([1, 1]);
  });

  it("素因数分解", () => {
    expect(primeExponents(7, 4)).toEqual({ two: -2, three: 0, five: 0, seven: 1 });
    expect(primeExponents(15, 8)).toEqual({ two: -3, three: 1, five: 1, seven: 0 });
    expect(primeExponents(11, 8)).toBeNull();
  });
});
