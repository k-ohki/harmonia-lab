import { describe, expect, it } from "vitest";
import {
  arpeggio,
  buildPhrase,
  composeTransforms,
  degreeToMidi,
  makeChord,
  mod12,
  mulberry32,
  randomMotif,
  SCALES,
  transformMotif,
  type MotifTransform,
} from "../src/index.ts";

describe("motif transforms form the Klein four-group", () => {
  const m = { degrees: [0, 2, 1, 4], durs: [1, 1, 2, 4] };
  const T: MotifTransform[] = ["e", "I", "R", "RI"];
  it("every element is an involution", () => {
    for (const t of T) expect(transformMotif(transformMotif(m, t), t)).toEqual(m);
  });
  it("composition matches applying in sequence, and the group is abelian", () => {
    for (const a of T)
      for (const b of T) {
        expect(transformMotif(transformMotif(m, a), b)).toEqual(transformMotif(m, composeTransforms(a, b)));
        expect(composeTransforms(a, b)).toBe(composeTransforms(b, a));
      }
  });
  it("inversion mirrors around the first note", () => {
    expect(transformMotif(m, "I").degrees).toEqual([0, -2, -1, -4]);
    expect(transformMotif(m, "R").degrees).toEqual([4, 1, 2, 0]);
  });
});

describe("melody", () => {
  it("degree → MIDI in a scale (including negative degrees)", () => {
    expect(degreeToMidi(0, 0, SCALES.major, 60)).toBe(60);
    expect(degreeToMidi(7, 0, SCALES.major, 60)).toBe(72);
    expect(degreeToMidi(-1, 0, SCALES.major, 60)).toBe(59);
    expect(degreeToMidi(2, 9, SCALES.minor, 60)).toBe(72); // A マイナー（A4 = 69 から）の 3 番目は C5
  });
  it("phrase stays in range, uses only scale tones, and lands on chord tones at strong beats", () => {
    const rng = mulberry32(3);
    const motif = randomMotif(rng, 4, 8);
    const chords = [makeChord(0, "maj"), makeChord(9, "min"), makeChord(5, "maj"), makeChord(7, "maj")];
    const notes = buildPhrase(motif, { keyPc: 0, scale: SCALES.major, center: 72, bars: 4, stepsPerBar: 16, chords, motifsPerBar: 2, plan: [["e", 0], ["e", 2], ["I", 0], ["R", -1]] });
    expect(notes.length).toBeGreaterThan(8);
    for (const n of notes) {
      expect(Math.abs(n.midi - 72)).toBeLessThanOrEqual(9);
      const bar = Math.floor(n.step / 16);
      const strong = n.step % 8 === 0;
      if (strong) expect(chords[bar]!.pcs).toContain(mod12(n.midi));
      else expect(SCALES.major.concat(chords[bar]!.pcs)).toContain(mod12(n.midi));
    }
  });
  it("arpeggio patterns", () => {
    expect(arpeggio([60, 64, 67], "up", 6, 2)).toEqual([60, 64, 67, 72, 76, 79]);
    expect(arpeggio([60, 64, 67], "updown", 6, 1)).toEqual([60, 64, 67, 64, 60, 64]);
  });
});
