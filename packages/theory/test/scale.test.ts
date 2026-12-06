import { describe, expect, it } from "vitest";
import {
  FIFTH_CENTS,
  PYTHAGOREAN_COMMA_CENTS,
  scaleSteps,
  stackedScaleCents,
  stackFifths,
  tetrachordScale,
  WORLD_SCALES,
} from "../src/index.ts";

describe("五度を積む", () => {
  it("3/2 は 701.955 セント、コンマは 23.46 セント", () => {
    expect(FIFTH_CENTS).toBeCloseTo(701.955, 3);
    expect(PYTHAGOREAN_COMMA_CENTS).toBeCloseTo(23.46, 2);
  });

  it("比は [1, 2) に折り返される", () => {
    const p = stackFifths(4);
    expect(p.map((x) => `${x.num}/${x.den}`)).toEqual(["1/1", "3/2", "9/8", "27/16", "81/64"]);
    for (const x of p) expect(1200 * Math.log2(x.num / x.den)).toBeCloseTo(x.cents, 9);
  });

  it("4 回積むと五音音階（宮商角徴羽 = ド レ ミ ソ ラ）", () => {
    const semis = stackedScaleCents(4).map((c) => Math.round(c / 100));
    expect(semis).toEqual([0, 2, 4, 7, 9]);
  });

  it("6 回で長音階をリディアから見た 7 音、間隔は全音と半音だけ", () => {
    const steps = scaleSteps(stackedScaleCents(6)).map((c) => Math.round(c / 100));
    expect(steps.sort()).toEqual([1, 2, 2, 2, 2, 2, 1].sort());
  });

  it("12 回目は出発点よりコンマぶん高い", () => {
    const last = stackFifths(12).at(-1)!;
    expect(last.cents).toBeCloseTo(PYTHAGOREAN_COMMA_CENTS, 9);
  });
});

describe("日本の 4 音階（テトラコルド）", () => {
  it("中間音の位置 1〜4 で都節・律・民謡・琉球", () => {
    expect(tetrachordScale("miyakobushi")).toEqual([0, 1, 5, 7, 8]);
    expect(tetrachordScale("ritsu")).toEqual([0, 2, 5, 7, 9]);
    expect(tetrachordScale("minyo")).toEqual([0, 3, 5, 7, 10]);
    expect(tetrachordScale("ryukyu")).toEqual([0, 4, 5, 7, 11]);
  });

  it("どの音階も 0 で始まり 12 未満の昇順", () => {
    for (const s of WORLD_SCALES) {
      expect(s.degrees[0]).toBe(0);
      for (let i = 1; i < s.degrees.length; i++) expect(s.degrees[i]!).toBeGreaterThan(s.degrees[i - 1]!);
      expect(s.degrees.at(-1)!).toBeLessThan(12);
    }
  });
});

describe("dj で使う音階（melody.ts）", () => {
  it("日本の 4 音階は scale.ts のテトラコルドと一致", async () => {
    const { SCALES } = await import("../src/index.ts");
    expect(SCALES.ryukyu).toEqual(tetrachordScale("ryukyu"));
    expect(SCALES.ritsu).toEqual(tetrachordScale("ritsu"));
    expect(SCALES.minyo).toEqual(tetrachordScale("minyo"));
    expect(SCALES.miyakobushi).toEqual(tetrachordScale("miyakobushi"));
  });

  it("主音の位置をずらすと、5 音音階は長音階の部分集合になる（和音と食い違わない）", async () => {
    const { SCALES, SCALE_TONIC_OFFSET } = await import("../src/index.ts");
    const major = new Set(SCALES.major);
    for (const id of ["ryukyu", "ritsu", "minyo", "miyakobushi", "pentatonic", "minorPentatonic"] as const) {
      for (const d of SCALES[id]) expect(major.has((d + SCALE_TONIC_OFFSET[id]) % 12)).toBe(true);
    }
  });
});
