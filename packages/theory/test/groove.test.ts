import { describe, expect, it } from "vitest";
import {
  applyGenerator,
  euclid,
  gaps,
  generatePhrase,
  GENERATORS,
  makeChord,
  mulberry32,
  necklace,
  orbit,
  patternString,
  rotate,
  voiceLeadingDistance,
} from "../src/index.ts";

describe("euclidean rhythms", () => {
  it("classic patterns", () => {
    expect(patternString(euclid(3, 8))).toBe("x..x..x.");
    expect(patternString(euclid(4, 16))).toBe("x...x...x...x...");
    expect(necklace(euclid(5, 8))).toBe(necklace([true, false, true, true, false, true, true, false])); // シンキージョ
  });
  it("is maximally even: gaps differ by at most 1", () => {
    for (let n = 1; n <= 24; n++)
      for (let k = 1; k <= n; k++) {
        const p = euclid(k, n);
        expect(p.filter(Boolean).length).toBe(k);
        const g = gaps(p);
        expect(Math.max(...g) - Math.min(...g)).toBeLessThanOrEqual(1);
      }
  });
  it("rotation is a Z_n action and preserves the necklace", () => {
    const p = euclid(5, 16);
    expect(rotate(rotate(p, 3), 13)).toEqual(p);
    expect(necklace(rotate(p, 7))).toBe(necklace(p));
  });
});

describe("group progression", () => {
  const C = makeChord(0, "maj");
  it("generator orders", () => {
    expect(GENERATORS.T5.order).toBe(12);
    expect(GENERATORS.T4.order).toBe(3);
    expect(GENERATORS.T3.order).toBe(4);
    expect(orbit(C, ["T4"]).map((c) => c.name)).toEqual(["C", "E", "A♭"]);
    // 語 PL は位数 3（途中の和音も数えると 6 個＝六音音階サイクル）
    expect(orbit(C, ["P", "L"]).length).toBe(3);
    // 語 LR は位数 12（途中も数えると 24 個すべての三和音を通る）
    expect(orbit(C, ["L", "R"]).length).toBe(12);
    expect(orbit(C, ["T5"]).length).toBe(12);
  });
  it("transposition commutes with P, L, R", () => {
    for (const g of ["P", "L", "R"] as const) {
      const a = applyGenerator(applyGenerator(C, "T7", 0), g, 0);
      const b = applyGenerator(applyGenerator(C, g, 0), "T7", 0);
      expect(a.name).toBe(b.name);
    }
  });
  it("respects the voice-leading budget", () => {
    const rng = mulberry32(42);
    const steps = generatePhrase(C, 64, { weights: { T5: 1, T7: 1, T2: 1, T4: 1, P: 1, L: 1, R: 1 }, keyPc: 0, gravity: 0, vlBudget: 2, sevenths: false }, rng);
    let prev = C;
    for (const s of steps) {
      expect(voiceLeadingDistance(prev.pcs, s.triad.pcs)).toBeLessThanOrEqual(2);
      prev = s.triad;
    }
  });
  it("is reproducible with the same seed", () => {
    const p = { weights: { T5: 2, R: 1, L: 1 }, keyPc: 0, gravity: 0.3, vlBudget: 6, sevenths: true };
    const a = generatePhrase(C, 16, p, mulberry32(7)).map((s) => s.chord.name);
    const b = generatePhrase(C, 16, p, mulberry32(7)).map((s) => s.chord.name);
    expect(a).toEqual(b);
  });
  it("high gravity ends the phrase with V → I", () => {
    const steps = generatePhrase(C, 8, { weights: { F: 1 }, keyPc: 0, gravity: 1, vlBudget: 12, sevenths: false }, mulberry32(1));
    expect(steps.at(-1)!.triad.name).toBe("C");
    expect(steps.at(-2)!.triad.name).toBe("G");
  });
  it("cycle mode follows the word exactly", () => {
    const steps = generatePhrase(C, 6, { weights: {}, keyPc: 0, gravity: 0, vlBudget: 12, cycle: ["T4"], sevenths: false }, mulberry32(1));
    expect(steps.map((s) => s.triad.name)).toEqual(["E", "A♭", "C", "E", "A♭", "C"]);
  });
});
