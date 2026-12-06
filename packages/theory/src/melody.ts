/**
 * メロディの生成：モチーフ（短い旋律の型）を群で変形してフレーズを作る。
 *
 * モチーフ = 音階上の度数の列（と付点の位置）。変形はクラインの四元群 V₄ = {e, I, R, RI}：
 *   e：そのまま　I（反転）：基準音を軸に上下を鏡映　R（逆行）：時間を反転　RI：両方
 * さらに音階上の移調 T_k（度数を k ずらす）を組み合わせる（十二音技法・対位法の基本操作）。
 * 強拍では和音の構成音に寄せ（重力）、弱拍では音階の音を通る。
 */
import { type Chord } from "./chord.ts";
import { mod12 } from "./pitch.ts";
import type { Rng } from "./groupProgression.ts";

export type ScaleId =
  | "major"
  | "minor"
  | "pentatonic"
  | "minorPentatonic"
  | "dorian"
  | "mixolydian"
  | "harmonicMinor"
  | "ryukyu"
  | "ritsu"
  | "minyo"
  | "miyakobushi";

export const SCALES: Record<ScaleId, readonly number[]> = {
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
  pentatonic: [0, 2, 4, 7, 9], // ヨナ抜き長音階（4 番目と 7 番目を抜く）
  minorPentatonic: [0, 3, 5, 7, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  mixolydian: [0, 2, 4, 5, 7, 9, 10],
  harmonicMinor: [0, 2, 3, 5, 7, 8, 11],
  // 日本の 4 音階（四度の枠 ＋ 中間音、theory/scale.ts の tetrachordScale と同じ）
  ryukyu: [0, 4, 5, 7, 11],
  ritsu: [0, 2, 5, 7, 9],
  minyo: [0, 3, 5, 7, 10],
  miyakobushi: [0, 1, 5, 7, 8],
};

/**
 * 長調の調（主音 keyPc）の中で、その音階の主音をどこに置くか（半音）。
 * 和音（長調のダイアトニック）と旋律の音が食い違わないよう、長音階の音だけでできる位置を選ぶ。
 * 例：都節音階 E F A B C は C 長調の 3 番目の音から（+4）、民謡音階 A C D E G は 6 番目から（+9）。
 */
export const SCALE_TONIC_OFFSET: Record<ScaleId, number> = {
  major: 0,
  minor: 9,
  pentatonic: 0,
  minorPentatonic: 9,
  dorian: 9,
  mixolydian: 0,
  harmonicMinor: 9,
  ryukyu: 0,
  ritsu: 7,
  minyo: 9,
  miyakobushi: 4,
};

export const SCALE_LABELS: Record<ScaleId, string> = {
  major: "長音階",
  minor: "自然短音階",
  pentatonic: "ヨナ抜き長音階（五声・宮調）",
  minorPentatonic: "ヨナ抜き短音階",
  dorian: "ドリア旋法",
  mixolydian: "ミクソリディア旋法",
  harmonicMinor: "和声的短音階",
  ryukyu: "琉球音階",
  ritsu: "律音階",
  minyo: "民謡音階",
  miyakobushi: "都節音階",
};

export type MotifTransform = "e" | "I" | "R" | "RI";

export interface Motif {
  /** 音階上の度数（0 = 主音からの相対） */
  degrees: number[];
  /** 各音の長さ（ステップ数） */
  durs: number[];
}

/** クラインの四元群の作用 */
export function transformMotif(m: Motif, t: MotifTransform): Motif {
  let degrees = m.degrees.slice();
  let durs = m.durs.slice();
  if (t === "I" || t === "RI") {
    // 度数 0（モチーフの基準音）を軸に鏡映。軸を固定するので R と可換になり、V₄ の作用になる
    degrees = degrees.map((d) => -d || 0);
  }
  if (t === "R" || t === "RI") {
    degrees = degrees.reverse();
    durs = durs.reverse();
  }
  return { degrees, durs };
}

/** 群の積（V₄ は可換で、すべての元が位数 2） */
export function composeTransforms(a: MotifTransform, b: MotifTransform): MotifTransform {
  const inv = (a === "I" || a === "RI") !== (b === "I" || b === "RI");
  const ret = (a === "R" || a === "RI") !== (b === "R" || b === "RI");
  return inv && ret ? "RI" : inv ? "I" : ret ? "R" : "e";
}

/** 音階上の度数 → MIDI（オクターブをまたぐ度数も扱う） */
export function degreeToMidi(degree: number, keyPc: number, scale: readonly number[], baseMidi: number): number {
  const n = scale.length;
  const oct = Math.floor(degree / n);
  const idx = ((degree % n) + n) % n;
  return baseMidi + mod12(keyPc - baseMidi) + 12 * oct + scale[idx]!;
}

/** 長さ len のモチーフを作る：小さな動き（順次進行）を多めに、時々跳躍 */
export function randomMotif(rng: Rng, notes = 4, stepsTotal = 8, leap = 0.25): Motif {
  const degrees = [0];
  for (let i = 1; i < notes; i++) {
    const r = rng();
    const step = r < leap ? (rng() < 0.5 ? -3 : 3) + (rng() < 0.5 ? 0 : rng() < 0.5 ? 1 : -1) : rng() < 0.5 ? 1 : -1;
    degrees.push(degrees[i - 1]! + step);
  }
  // 長さ：合計 stepsTotal を notes 個に分ける（2 か 1 の組み合わせ、最後は長め）
  const durs = Array(notes).fill(1) as number[];
  let rest = stepsTotal - notes;
  let k = notes - 1;
  while (rest > 0) {
    durs[k]! += 1;
    rest--;
    k = k <= 0 ? notes - 1 : k - (rng() < 0.6 ? 1 : 0);
  }
  return { degrees, durs };
}

export interface MelodyNote {
  /** フレーズ先頭からのステップ */
  step: number;
  dur: number;
  midi: number;
}

export interface PhraseOptions {
  keyPc: number;
  scale: readonly number[];
  /** 旋律の中心付近の MIDI（例 72） */
  center: number;
  /** フレーズの長さ（小節）と 1 小節のステップ数 */
  bars: number;
  stepsPerBar: number;
  /** 各小節の和音（強拍で構成音に寄せる） */
  chords: Chord[];
  /** 1 小節あたりモチーフを何回置くか（1 か 2） */
  motifsPerBar: number;
  /** 各モチーフ位置に使う変形と度数の移調（例 [["e",0],["e",2],["I",0],["R",-1]]） */
  plan: [MotifTransform, number][];
}

/**
 * フレーズ：モチーフを plan の順に変形・移調して並べ、強拍は和音の構成音へ最も近い音に寄せる。
 */
export function buildPhrase(m: Motif, o: PhraseOptions): MelodyNote[] {
  const out: MelodyNote[] = [];
  const slot = o.stepsPerBar / o.motifsPerBar;
  const total = o.bars * o.motifsPerBar;
  const centerDeg = Math.round(((o.center - 60 - mod12(o.keyPc)) / 12) * o.scale.length);
  for (let i = 0; i < total; i++) {
    const [t, shift] = o.plan[i % o.plan.length]!;
    const mm = transformMotif(m, t);
    const scaleDur = slot / mm.durs.reduce((a, b) => a + b, 0);
    let s = i * slot;
    const bar = Math.floor((i * slot) / o.stepsPerBar);
    const chord = o.chords[bar % o.chords.length];
    mm.degrees.forEach((d, j) => {
      const dur = Math.max(1, Math.round(mm.durs[j]! * scaleDur));
      let midi = degreeToMidi(centerDeg + d + shift, o.keyPc, o.scale, 60);
      const strong = (s % o.stepsPerBar) % (o.stepsPerBar / 2) === 0;
      if (strong && chord) midi = nearestChordTone(midi, chord.pcs);
      // 音域に収める
      while (midi > o.center + 9) midi -= 12;
      while (midi < o.center - 9) midi += 12;
      out.push({ step: Math.round(s), dur, midi });
      s += mm.durs[j]! * scaleDur;
    });
  }
  return out;
}

export function nearestChordTone(midi: number, pcs: readonly number[]): number {
  let best = midi;
  let bd = Infinity;
  for (let d = -6; d <= 6; d++) {
    if (pcs.includes(mod12(midi + d)) && Math.abs(d) < bd) {
      bd = Math.abs(d);
      best = midi + d;
    }
  }
  return best;
}

/** アルペジオ：和音の構成音を上下に並べる */
export type ArpPattern = "up" | "down" | "updown" | "random";
export function arpeggio(chordMidis: readonly number[], pattern: ArpPattern, steps: number, octaves = 2, rng?: Rng): number[] {
  const base = [...chordMidis].sort((a, b) => a - b);
  const pool: number[] = [];
  for (let o = 0; o < octaves; o++) for (const m of base) pool.push(m + 12 * o);
  const out: number[] = [];
  const cycle = pattern === "down" ? pool.slice().reverse() : pattern === "updown" ? [...pool, ...pool.slice(1, -1).reverse()] : pool;
  for (let i = 0; i < steps; i++) out.push(pattern === "random" && rng ? pool[Math.floor(rng() * pool.length)]! : cycle[i % cycle.length]!);
  return out;
}
