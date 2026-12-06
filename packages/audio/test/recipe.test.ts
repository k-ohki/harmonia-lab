import { describe, expect, it } from "vitest";
import { detectPitch } from "../src/analysis.ts";
import { renderRecipe, validateRecipe } from "../src/recipe.ts";

const SR = 48000;

describe("sound recipes", () => {
  it("validates and clamps AI input", () => {
    const r = validateRecipe({
      name: "x".repeat(100),
      slot: "perc",
      duration: 99,
      baseHz: 5,
      layers: [
        { type: "partials", partials: [{ ratio: 1, amp: 2, decay: 0.3 }, ...Array(30).fill({ ratio: 2, amp: 0.1, decay: 0.1 })], fm: { ratio: 3, index: 99, decay: 0.1 } },
        { type: "noise", amp: 0.3, decay: 0.05, filter: { type: "highpass", hz: 99999 } },
        { type: "laser" },
      ],
    })!;
    expect(r.name.length).toBe(40);
    expect(r.duration).toBe(4);
    expect(r.baseHz).toBe(20);
    expect(r.layers).toHaveLength(2);
    const p = r.layers[0]!;
    expect(p.type === "partials" && p.partials.length).toBe(16);
    expect(p.type === "partials" && p.partials[0]!.amp).toBe(1);
    expect(p.type === "partials" && p.fm!.index).toBe(20);
    expect(validateRecipe({ slot: "guitar", layers: [] })).toBeNull();
  });
  it("renders a bounded, deterministic sound that fades out", () => {
    const r = validateRecipe({ slot: "perc", duration: 0.5, baseHz: 300, layers: [{ type: "partials", partials: [{ ratio: 1, amp: 1, decay: 0.1 }] }, { type: "noise", amp: 0.3, decay: 0.02, filter: { type: "bandpass", hz: 3000, q: 2, toHz: 8000 } }] })!;
    const a = renderRecipe(r, SR);
    const b = renderRecipe(r, SR);
    expect(a).toEqual(b);
    expect(Math.max(...Array.from(a, Math.abs))).toBeCloseTo(0.9, 2);
    expect(Math.abs(a[a.length - 1]!)).toBe(0);
  });
  it("a pitched recipe sounds at its baseHz (so bass/chord slots can transpose it)", () => {
    const r = validateRecipe({ slot: "bass", duration: 1, baseHz: 110, layers: [{ type: "partials", partials: [{ ratio: 1, amp: 1, decay: 0 }, { ratio: 2, amp: 0.4, decay: 0 }, { ratio: 3, amp: 0.2, decay: 0 }] }] })!;
    const p = detectPitch(renderRecipe(r, SR), SR)!;
    expect(Math.abs(1200 * Math.log2(p.f0 / 110))).toBeLessThan(5);
  });
});
