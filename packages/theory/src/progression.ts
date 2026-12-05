/**
 * コード進行のプリセットとパース。
 */
import { type Chord, makeChord, parseRoman, type HarmonicFunction } from "./chord.ts";
import { applyNeoRiemannPath } from "./transform.ts";

export interface ProgressionStep {
  chord: Chord;
  /** 表示用ラベル（ローマ数字や変換名） */
  label: string;
  func: HarmonicFunction | null;
}

export interface ProgressionPreset {
  id: string;
  name: string;
  description: string;
  build: (keyPc: number) => ProgressionStep[];
}

export function romanProgression(tokens: string, keyPc: number): ProgressionStep[] {
  return tokens
    .split(/[\s\-–—|]+/)
    .filter(Boolean)
    .map((t) => {
      const c = parseRoman(t, keyPc);
      return { chord: c, label: t, func: c.func };
    });
}

export const PRESETS: readonly ProgressionPreset[] = [
  {
    id: "pop",
    name: "I–V–vi–IV",
    description: "ポップスの定番。トネッツ上で隣り合う三角形を渡る。",
    build: (k) => romanProgression("I V vi IV", k),
  },
  {
    id: "cadence",
    name: "I–IV–V7–I",
    description: "終止形。不協和度が V7 で山になり I で谷に落ちる＝「解決」。",
    build: (k) => romanProgression("I IV V7 I", k),
  },
  {
    id: "ii-V-I",
    name: "ii7–V7–IM7",
    description: "ジャズの基本。根音が五度圏を反時計回りに 1 歩ずつ進む。",
    build: (k) => romanProgression("ii7 V7 IM7", k),
  },
  {
    id: "canon",
    name: "カノン進行",
    description: "I–V–vi–iii–IV–I–IV–V。ベースが音階を下降する。",
    build: (k) => romanProgression("I V vi iii IV I IV V", k),
  },
  {
    id: "giant-steps",
    name: "Giant Steps（長三度サイクル）",
    description: "B–G–E♭ の 3 調が 12 を 3 等分（+4 ずつ）。クロマ時計に正三角形が現れる。",
    build: () => {
      // B  D7  G  B♭7  E♭  |  Am7 D7  G  B♭7  E♭  F♯7  B  ...（冒頭を簡略化）
      const seq: [number, string, string][] = [
        [11, "maj", "B"], [2, "7", "D7"], [7, "maj", "G"], [10, "7", "B♭7"],
        [3, "maj", "E♭"], [6, "7", "F♯7"], [11, "maj", "B"],
      ];
      return seq.map(([r, q, l]) => ({ chord: makeChord(r, q), label: l, func: null }));
    },
  },
  {
    id: "hexatonic",
    name: "PLPLPL（六音音階サイクル）",
    description: "P と L を交互に。長三度方向の帯を進み、トーラス上で一周して戻る。6 つの三和音が 6 音（六音音階）だけを使う。",
    build: (k) =>
      applyNeoRiemannPath(makeChord(k, "maj"), "PLPLPL").map((c, i) => ({
        chord: c,
        label: i === 0 ? c.name : `${"PLPLPL"[i - 1]}→${c.name}`,
        func: null,
      })),
  },
  {
    id: "lr-chain",
    name: "LR チェーン（五度圏）",
    description: "L と R を交互に。長三和音が五度ずつ下がり、トネッツ上で直線の帯を進む。",
    build: (k) =>
      applyNeoRiemannPath(makeChord(k, "maj"), "RLRLRLRL").map((c, i) => ({
        chord: c,
        label: i === 0 ? c.name : `${"RLRLRLRL"[i - 1]}→${c.name}`,
        func: null,
      })),
  },
];

export function preset(id: string): ProgressionPreset {
  const p = PRESETS.find((x) => x.id === id);
  if (!p) throw new Error(`unknown preset ${id}`);
  return p;
}
