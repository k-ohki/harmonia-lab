import { describe, expect, it } from "vitest";
import {
  approximateRatio,
  applyNeoRiemannPath,
  chordDissonance,
  dissonanceCurve,
  freqToPc,
  identifyChord,
  intervalRatio,
  invert,
  latticePc,
  magnitudes,
  makeChord,
  midiToFreq,
  mod12,
  multiply,
  neoRiemann,
  parseRoman,
  pcDft,
  pcToLattice,
  PRESETS,
  PYTHAGOREAN_COMMA,
  simplestRatio,
  smoothVoiceLeading,
  toIntegerRatios,
  transpose,
  triadTriangle,
  voiceLeadingDistance,
} from "../src/index.ts";

describe("pitch", () => {
  it("A4 = 440, C4 ≈ 261.63", () => {
    expect(midiToFreq(69)).toBeCloseTo(440);
    expect(midiToFreq(60)).toBeCloseTo(261.6256, 3);
  });
  it("mod12 handles negatives", () => {
    expect(mod12(-1)).toBe(11);
    expect(mod12(25)).toBe(1);
  });
  it("pitch class of frequency", () => {
    expect(freqToPc(440)).toBeCloseTo(9);
    expect(freqToPc(880)).toBeCloseTo(9);
  });
  it("just intonation gives exact ratios relative to tonic", () => {
    const c = midiToFreq(60, "just", 0);
    expect(midiToFreq(64, "just", 0) / c).toBeCloseTo(5 / 4, 12);
    expect(midiToFreq(67, "just", 0) / c).toBeCloseTo(3 / 2, 12);
    expect(midiToFreq(72, "just", 0) / c).toBeCloseTo(2, 12);
  });
  it("12-TET fifth is close to but not exactly 3/2", () => {
    const r = intervalRatio(7, "12-TET");
    expect(Math.abs(r - 1.5)).toBeGreaterThan(0.001);
    expect(Math.abs(r - 1.5)).toBeLessThan(0.002);
  });
  it("Pythagorean comma ≈ 1.01364", () => {
    expect(PYTHAGOREAN_COMMA).toBeCloseTo(1.013643, 5);
  });
});

describe("ratio", () => {
  it("approximates 12-TET intervals by simple ratios", () => {
    expect(approximateRatio(2 ** (7 / 12), 16)).toEqual({ p: 3, q: 2 });
    expect(approximateRatio(2 ** (4 / 12), 8)).toEqual({ p: 5, q: 4 });
    expect(approximateRatio(2 ** (5 / 12), 8)).toEqual({ p: 4, q: 3 });
  });
  it("simplestRatio prefers simple ratios within tolerance", () => {
    expect(simplestRatio(2 ** (4 / 12))).toEqual({ p: 5, q: 4 });
    expect(simplestRatio(45 / 32, 0.5)).toEqual({ p: 45, q: 32 });
  });
  it("major triad is 4:5:6", () => {
    expect(toIntegerRatios([{ p: 1, q: 1 }, { p: 5, q: 4 }, { p: 3, q: 2 }])).toEqual([4, 5, 6]);
  });
});

describe("chords", () => {
  it("makes and identifies chords", () => {
    expect(makeChord(0, "maj").pcs).toEqual([0, 4, 7]);
    expect(identifyChord([9, 0, 4])?.name).toBe("Am");
    expect(identifyChord([7, 11, 2, 5])?.name).toBe("G7");
  });
  it("parses roman numerals in C", () => {
    expect(parseRoman("vi", 0).name).toBe("Am");
    expect(parseRoman("V7", 0).name).toBe("G7");
    expect(parseRoman("ii7", 0).name).toBe("Dm7");
    expect(parseRoman("IM7", 0).name).toBe("CM7");
    expect(parseRoman("V", 0).func).toBe("D");
  });
  it("just ratios match intervals", () => {
    for (const id of ["maj", "min", "7"]) {
      const c = makeChord(0, id);
      const r = c.quality.justRatio;
      c.quality.intervals.forEach((iv, i) => {
        const tet = 2 ** (iv / 12);
        expect(Math.abs(Math.log2(r[i]! / r[0]!) * 1200 - Math.log2(tet) * 1200)).toBeLessThan(35);
      });
    }
  });
});

describe("transforms (D12, M7, P/L/R)", () => {
  it("transposition and inversion", () => {
    expect(transpose([0, 4, 7], 2)).toEqual([2, 6, 9]);
    // 長三和音の反転は短三和音
    expect(identifyChord(invert([0, 4, 7], 7))?.name).toBe("Cm");
  });
  it("M7 maps chromatic scale to circle of fifths", () => {
    expect(multiply([0, 1, 2, 3], 7)).toEqual([0, 7, 2, 9]);
  });
  it("P, L, R on C major", () => {
    const C = makeChord(0, "maj");
    expect(neoRiemann(C, "P").name).toBe("Cm");
    expect(neoRiemann(C, "R").name).toBe("Am");
    expect(neoRiemann(C, "L").name).toBe("Em");
  });
  it("P, L, R are involutions", () => {
    for (let r = 0; r < 12; r++) {
      for (const q of ["maj", "min"]) {
        const c = makeChord(r, q);
        for (const op of ["P", "L", "R"] as const) {
          expect(neoRiemann(neoRiemann(c, op), op).name).toBe(c.name);
        }
      }
    }
  });
  it("PLPLPL returns to start (hexatonic cycle)", () => {
    const path = applyNeoRiemannPath(makeChord(0, "maj"), "PLPLPL");
    expect(path.at(-1)!.name).toBe("C");
    const allPcs = new Set(path.flatMap((c) => c.pcs));
    expect(allPcs.size).toBe(6);
  });
});

describe("DFT", () => {
  it("magnitudes are transposition invariant", () => {
    const a = magnitudes(pcDft([0, 4, 7]));
    const b = magnitudes(pcDft([5, 9, 0]));
    a.forEach((v, i) => expect(v).toBeCloseTo(b[i]!, 10));
  });
  it("augmented triad maximizes |f3|", () => {
    expect(magnitudes(pcDft([0, 4, 8]))[3]).toBeCloseTo(3);
  });
  it("diatonic scale has large |f5|", () => {
    const m = magnitudes(pcDft([0, 2, 4, 5, 7, 9, 11]));
    expect(m[5]).toBeGreaterThan(Math.max(m[1]!, m[2]!, m[3]!, m[4]!, m[6]!));
  });
});

describe("roughness", () => {
  it("fifth is less dissonant than tritone and semitone", () => {
    const f = 261.63;
    const fifth = chordDissonance([f, f * 1.5]);
    const tritone = chordDissonance([f, f * Math.SQRT2]);
    const semitone = chordDissonance([f, f * 2 ** (1 / 12)]);
    expect(fifth).toBeLessThan(tritone);
    expect(tritone).toBeLessThan(semitone);
  });
  it("dissonance curve has local minimum near 3/2", () => {
    const curve = dissonanceCurve(261.63, 2000);
    const near = curve.filter((p) => p.r > 1.42 && p.r < 1.58);
    const min = near.reduce((a, b) => (b.d < a.d ? b : a));
    expect(min.r).toBeCloseTo(1.5, 2);
  });
  it("major triad (just) is smoother than 12-TET version", () => {
    const f = 261.63;
    expect(chordDissonance([f, f * 1.25, f * 1.5])).toBeLessThan(
      chordDissonance([f, f * 2 ** (4 / 12), f * 2 ** (7 / 12)]),
    );
  });
});

describe("voice leading", () => {
  it("C → G7 minimal", () => {
    const vl = smoothVoiceLeading([60, 64, 67], [7, 11, 2]);
    expect(vl.cost).toBe(3); // C→B(-1), E→D(-2), G→G(0)
  });
  it("P/L/R move a single voice by 1 or 2 semitones", () => {
    const C = makeChord(0, "maj");
    expect(voiceLeadingDistance(C.pcs, neoRiemann(C, "P").pcs)).toBe(1);
    expect(voiceLeadingDistance(C.pcs, neoRiemann(C, "L").pcs)).toBe(1);
    expect(voiceLeadingDistance(C.pcs, neoRiemann(C, "R").pcs)).toBe(2);
  });
});

describe("tonnetz", () => {
  it("fundamental domain covers Z12 exactly once", () => {
    const seen = new Set<number>();
    for (let x = 0; x < 4; x++) for (let y = 0; y < 3; y++) seen.add(latticePc(x, y));
    expect(seen.size).toBe(12);
  });
  it("triangles contain the triad pcs", () => {
    for (let r = 0; r < 12; r++) {
      for (const q of ["maj", "min"]) {
        const c = makeChord(r, q);
        const tri = triadTriangle(c, { x: 1, y: 1 });
        expect(new Set(tri.map(([x, y]) => latticePc(x, y)))).toEqual(new Set(c.pcs));
      }
    }
    expect(pcToLattice(7)).toEqual({ x: 1, y: 0 });
  });
});

describe("presets", () => {
  it("all presets build in C", () => {
    for (const p of PRESETS) expect(p.build(0).length).toBeGreaterThan(2);
  });
});
