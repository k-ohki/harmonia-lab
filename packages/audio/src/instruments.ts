/**
 * 内蔵の楽器（音のレシピ）。AI が作る音と同じ仕組みで、ページ内で合成する。
 * 物理や歴史に由来するものは、その数学を説明に書く。
 */
import type { SoundRecipe } from "./recipe.ts";

/** 片持ち梁（オルゴールの櫛歯）の固有振動数比 (β_n L)² / (β_1 L)²、β_n L = 1.8751, 4.6941, 7.8548 */
export const CANTILEVER_RATIOS = [1, 6.2669, 17.5475] as const;

const harm = (n: number, roll: number, decay: (k: number) => number) =>
  Array.from({ length: n }, (_, k) => ({ ratio: k + 1, amp: roll ** k, decay: decay(k) }));

export const INSTRUMENTS: Record<string, SoundRecipe> = {
  musicbox: {
    name: "オルゴール",
    slot: "lead",
    duration: 3,
    baseHz: 523.25,
    description: "櫛歯＝片持ち梁。部分音は 1 : 6.27 : 17.55（整数倍ではないので、澄んだ金属の響き）",
    layers: [{ type: "partials", partials: [{ ratio: 1, amp: 1, decay: 1.6 }, { ratio: CANTILEVER_RATIOS[1], amp: 0.35, decay: 0.35 }, { ratio: CANTILEVER_RATIOS[2], amp: 0.12, decay: 0.08 }] }],
    attack: 0.001,
    gain: 0.85,
  },
  piano: {
    name: "ピアノ風",
    slot: "chord",
    duration: 3,
    baseHz: 261.63,
    description: "整数倍音 10 本、高い倍音ほど早く減衰。打鍵のノイズ",
    layers: [
      { type: "partials", partials: harm(10, 0.62, (k) => 2.4 / (1 + 0.55 * k)) },
      { type: "noise", amp: 0.08, decay: 0.012, filter: { type: "bandpass", hz: 2500, q: 1.2 } },
    ],
    attack: 0.002,
    gain: 0.85,
  },
  epiano: {
    name: "エレピ",
    slot: "chord",
    duration: 3,
    baseHz: 261.63,
    description: "FM（変調比 1）でベルのような立ち上がり、ゆっくり減衰",
    layers: [{ type: "partials", partials: [{ ratio: 1, amp: 1, decay: 2 }, { ratio: 2, amp: 0.25, decay: 0.8 }], fm: { ratio: 1, index: 1.6, decay: 0.35 } }],
    attack: 0.002,
    gain: 0.8,
  },
  pad: {
    name: "パッド",
    slot: "chord",
    duration: 2.5,
    baseHz: 261.63,
    description: "整数倍音の持続音。ゆっくり立ち上がり、音符の長さだけ伸びる",
    layers: [{ type: "partials", partials: [{ ratio: 1, amp: 1, decay: 0 }, { ratio: 2, amp: 0.45, decay: 0 }, { ratio: 3, amp: 0.2, decay: 0 }, { ratio: 4, amp: 0.1, decay: 0 }, { ratio: 6, amp: 0.05, decay: 0 }] }],
    attack: 0.45,
    sustain: true,
    gain: 0.6,
  },
  bell: {
    name: "ベル",
    slot: "arp",
    duration: 3,
    baseHz: 523.25,
    description: "鉄琴（両端自由の棒）の部分音 1 : 2.76 : 5.40 : 8.93",
    layers: [{ type: "partials", partials: [{ ratio: 1, amp: 1, decay: 1.8 }, { ratio: 2.7565, amp: 0.45, decay: 0.7 }, { ratio: 5.4039, amp: 0.22, decay: 0.3 }, { ratio: 8.933, amp: 0.1, decay: 0.15 }] }],
    attack: 0.001,
    gain: 0.75,
  },
  pluck: {
    name: "プラック",
    slot: "arp",
    duration: 1.2,
    baseHz: 261.63,
    description: "撥弦：整数倍音が速く減衰する",
    layers: [{ type: "partials", partials: harm(8, 0.7, (k) => 0.5 / (1 + 0.6 * k)) }],
    attack: 0.001,
    gain: 0.8,
  },
  flute: {
    name: "フルート風",
    slot: "lead",
    duration: 2,
    baseHz: 523.25,
    description: "基音が強く倍音が少ない持続音＋息のノイズ",
    layers: [
      { type: "partials", partials: [{ ratio: 1, amp: 1, decay: 0 }, { ratio: 2, amp: 0.12, decay: 0 }, { ratio: 3, amp: 0.05, decay: 0 }] },
      { type: "noise", amp: 0.04, decay: 2, filter: { type: "bandpass", hz: 2000, q: 1 } },
    ],
    attack: 0.06,
    sustain: true,
    gain: 0.7,
  },
  roundBass: {
    name: "丸いベース",
    slot: "bass",
    duration: 2,
    baseHz: 55,
    description: "基音と 2 倍音だけの丸いベース",
    layers: [{ type: "partials", partials: [{ ratio: 1, amp: 1, decay: 1.5 }, { ratio: 2, amp: 0.35, decay: 0.6 }, { ratio: 3, amp: 0.1, decay: 0.3 }] }],
    attack: 0.004,
    gain: 0.9,
  },
  // ---------------------------------------------------------------- ファミコン風（2A03 の矩形波 2・三角波 1・ノイズ 1）
  chipPulse12: {
    name: "矩形波 12.5%",
    slot: "lead",
    duration: 1.5,
    baseHz: 261.63,
    description: "デューティ比 1/8 の矩形波。細く鼻にかかった音（ファミコンの矩形波チャンネル）",
    layers: [{ type: "wave", shape: "pulse", duty: 0.125, amp: 0.8, decay: 0 }],
    attack: 0.001,
    sustain: true,
    gain: 0.55,
  },
  chipPulse25: {
    name: "矩形波 25%",
    slot: "arp",
    duration: 1.5,
    baseHz: 261.63,
    description: "デューティ比 1/4。4 の倍数番目の倍音が消える（フーリエ係数 sin(πnd)/n が 0 になる）",
    layers: [{ type: "wave", shape: "pulse", duty: 0.25, amp: 0.8, decay: 0 }],
    attack: 0.001,
    sustain: true,
    gain: 0.5,
  },
  chipPulse50: {
    name: "矩形波 50%",
    slot: "lead",
    duration: 1.5,
    baseHz: 261.63,
    description: "デューティ比 1/2 の方形波。奇数倍音だけ（偶数倍音は 0）",
    layers: [{ type: "wave", shape: "pulse", duty: 0.5, amp: 0.8, decay: 0 }],
    attack: 0.001,
    sustain: true,
    gain: 0.5,
  },
  chipTriangle: {
    name: "三角波（16 段）",
    slot: "bass",
    duration: 1.5,
    baseHz: 110,
    description: "16 段に量子化した三角波（ファミコンの三角波チャンネル）。奇数倍音が 1/n² で減る",
    layers: [{ type: "wave", shape: "triangle", amp: 1, decay: 0, steps: 16 }],
    attack: 0.001,
    sustain: true,
    gain: 0.85,
  },
  chipKick: {
    name: "ノイズ・キック",
    slot: "kick",
    duration: 0.25,
    baseHz: 120,
    description: "三角波の音程を急降下させたキック",
    layers: [{ type: "partials", partials: [{ ratio: 1, amp: 1, decay: 0.08 }], pitchEnv: { from: 4, time: 0.025 } }],
    attack: 0.001,
    gain: 0.9,
  },
  chipSnare: {
    name: "ノイズ・スネア",
    slot: "snare",
    duration: 0.25,
    baseHz: 200,
    description: "ノイズの短いバースト",
    layers: [{ type: "noise", amp: 1, decay: 0.06, filter: { type: "highpass", hz: 1500 } }],
    attack: 0.001,
    drive: 0.5,
    gain: 0.7,
  },
  chipHat: {
    name: "ノイズ・ハット",
    slot: "hatC",
    duration: 0.08,
    baseHz: 200,
    description: "高域のノイズをごく短く",
    layers: [{ type: "noise", amp: 1, decay: 0.015, filter: { type: "highpass", hz: 7000 } }],
    attack: 0.001,
    drive: 0.6,
    gain: 0.5,
  },
};

export function instrument(id: string): SoundRecipe | null {
  return INSTRUMENTS[id] ?? null;
}
