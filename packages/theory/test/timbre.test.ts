import { describe, expect, it } from "vitest";
import { curveMinima, FREE_BAR_RATIOS, midiToFreq, TIMBRES, timbreDissonance, timbreDissonanceCurve, timbrePartials } from "../src/index.ts";

describe("timbre", () => {
  it("free bar ratios are (β_n L)² ratios", () => {
    const beta = [4.73004, 7.85320, 10.99561, 14.13717];
    beta.forEach((b, i) => expect((b * b) / beta[0]! ** 2).toBeCloseTo(FREE_BAR_RATIOS[i]!, 3));
  });
  it("partials decay with elapsed time when striking", () => {
    const p0 = timbrePartials(440, TIMBRES.metal, 0, 0, true);
    const p1 = timbrePartials(440, TIMBRES.metal, 0, 1, true);
    expect(p1[0]!.amp).toBeLessThan(p0[0]!.amp);
    expect(p1[3]!.amp / p0[3]!.amp).toBeLessThan(p1[0]!.amp / p0[0]!.amp); // 高い部分音ほど早く減衰
  });
  it("harmonic timbre: deepest dips at 2:1 and 3:2", () => {
    const m = curveMinima(timbreDissonanceCurve(261.63, TIMBRES.harmonic, 1500), 10).sort((a, b) => b.depth - a.depth);
    expect(m[0]!.r).toBeCloseTo(2, 2);
    expect(m[1]!.r).toBeCloseTo(1.5, 2);
  });
  it("metal timbre: the octave dip moves to 5.404/2.757 ≈ 1.960 (not 2)", () => {
    const m = curveMinima(timbreDissonanceCurve(261.63, TIMBRES.metal, 1500), 10).sort((a, b) => b.depth - a.depth);
    expect(m[0]!.r).toBeCloseTo(FREE_BAR_RATIOS[2] / FREE_BAR_RATIOS[1], 2);
  });
  it("dominant seventh is the most tense in every timbre", () => {
    const f = (ms: number[]) => ms.map((m) => midiToFreq(m));
    for (const t of Object.values(TIMBRES)) {
      const C = timbreDissonance(f([60, 64, 67]), t);
      const F = timbreDissonance(f([60, 65, 69]), t);
      const G7 = timbreDissonance(f([59, 62, 65, 67]), t);
      expect(G7).toBeGreaterThan(Math.max(C, F));
    }
  });
});
