import { describe, expect, it } from "vitest";
import { validate } from "../src/aiDj.ts";

describe("AI DJ input validation", () => {
  it("accepts a well-formed plan", () => {
    const d = validate({ section: "drop", bars: 16, genre: "techno", bpm: 130, macro: { energy: 0.9 }, cycle: ["T4"], modulate: "T7", tracks: { hatC: { k: 5, n: 16, rot: 2 } }, message: "周期 ⟨T₄⟩" });
    expect(d).toMatchObject({ section: "drop", bars: 16, genre: "techno", bpm: 130, cycle: ["T4"], modulate: "T7" });
    expect(d!.tracks!.hatC).toMatchObject({ k: 5, n: 16, rot: 2 });
  });
  it("clamps out-of-range values and drops unknown ones", () => {
    const d = validate({ section: "build", bars: 99, bpm: 999, genre: "polka", macro: { energy: 3, tension: -1 }, weights: { T5: 9, X: 1 }, modulate: "P", tracks: { kick: { k: 40, n: 16 }, laser: { k: 1, n: 4 } } });
    expect(d!.bars).toBe(32);
    expect(d!.bpm).toBe(190);
    expect(d!.genre).toBeUndefined();
    expect(d!.macro).toEqual({ energy: 1, tension: 0 });
    expect(d!.weights).toEqual({ T5: 4 });
    expect(d!.modulate).toBeUndefined();
    expect(d!.tracks!.kick!.k).toBe(16);
    expect(d!.tracks!.laser).toBeUndefined();
  });
  it("accepts song-family sections", () => {
    expect(validate({ section: "chorus", bars: 8, genre: "jpop", modulate: "T2" })).toMatchObject({ section: "chorus", genre: "jpop", modulate: "T2" });
    expect(validate({ section: "drift", bars: 16, tracks: { arp: { k: 5, n: 16 } } })!.tracks!.arp).toMatchObject({ k: 5, n: 16 });
  });
  it("rejects plans without a valid section", () => {
    expect(validate({ section: "solo", bars: 8 })).toBeNull();
    expect(validate(null)).toBeNull();
  });
});
