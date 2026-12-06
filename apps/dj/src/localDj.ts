/**
 * ローカル DJ（規則ベース）。API キー不要で、どこでも動く。AI DJ が使えない・遅いときの代役でもある。
 * 構成：イントロ → ビルド → ドロップ → ブレイク → ビルド → ドロップ → …
 * ドロップを 2 回やるごとに「変化」を 1 つ入れる（転調・周期モード・ジャンル移行・リズムの回転）。
 */
import type { GeneratorId } from "@harmonia/theory";
import { GENRES } from "./genres.ts";
import type { Decision, SectionKind, SongState } from "./song.ts";

const NEXT: Record<SectionKind, SectionKind> = { intro: "build", build: "drop", drop: "break", break: "build", outro: "intro" };
const BARS: Record<SectionKind, number> = { intro: 8, build: 8, drop: 16, break: 8, outro: 8 };

const MODULATIONS: { g: GeneratorId; why: string }[] = [
  { g: "T7", why: "調を T₇（＋7 半音）で動かす。五度上の調は音階の 7 音のうち 6 音を共有する、最も近い調" },
  { g: "T5", why: "調を T₅（＋5）で動かす。五度下の調へ（6 音を共有）" },
  { g: "T2", why: "調を T₂ で全音上げる。ポップスの最後のサビでおなじみの「転調で持ち上げる」" },
  { g: "T3", why: "調を T₃ で短三度上げる。共有音は 4 音に減り、景色が大きく変わる" },
];

const CYCLES: { cycle: GeneratorId[]; why: string }[] = [
  { cycle: ["T4"], why: "周期モード ⟨T₄⟩：位数 3。長三度ずつ 3 和音で一巡（Giant Steps の骨格）" },
  { cycle: ["P", "L"], why: "周期モード ⟨P, L⟩ の交互：6 和音で一巡する六音音階サイクル" },
  { cycle: ["L", "R"], why: "周期モード ⟨L, R⟩ の交互：24 個すべての三和音を通る長い旅" },
  { cycle: ["T5"], why: "周期モード ⟨T₅⟩：位数 12。五度圏を一周する強進行の連鎖" },
];

export class LocalDj {
  private drops = 0;
  private rng = Math.random;

  decide(s: SongState): Decision {
    const next = NEXT[s.section.kind];
    const d: Decision = { section: next, bars: BARS[next], by: "local" };
    const m = s.macro;
    if (next === "build") {
      d.macro = { energy: Math.min(1, m.energy + 0.1) };
      d.message = `ビルド ${BARS.build} 小節：フィルターを開きながらスネアを細かくしていく（4 → 2 → 1 ステップおき）`;
    } else if (next === "drop") {
      this.drops++;
      d.macro = { energy: 0.85 + 0.15 * this.rng() };
      d.message = "ドロップ：全トラック。キックのたびにベースと和音の音量を下げる（サイドチェイン）";
      if (this.drops % 2 === 0) {
        const roll = this.rng();
        if (roll < 0.3) {
          const mod = MODULATIONS[Math.floor(this.rng() * MODULATIONS.length)]!;
          d.modulate = mod.g;
          d.message = `転調：${mod.why}`;
        } else if (roll < 0.55) {
          const c = CYCLES[Math.floor(this.rng() * CYCLES.length)]!;
          d.cycle = s.cycle ? null : c.cycle;
          d.message = s.cycle ? "周期モードを解除し、重み付きの生成元の選択に戻る" : c.why;
        } else if (roll < 0.8) {
          const others = GENRES.filter((g) => g.id !== s.genre);
          const g = others[Math.floor(this.rng() * others.length)]!;
          d.genre = g.id;
          d.message = `ジャンルを ${g.name}（${g.bpm} BPM）へ。BPM は 4 小節かけて移す。${g.description}`;
        } else {
          const hat = s.tracks.hatC;
          const n = hat?.n ?? 16;
          const k = Math.max(3, Math.min(n, Math.round((hat?.k ?? 8) + (this.rng() < 0.5 ? -3 : 3))));
          const rot = Math.floor(this.rng() * 4);
          d.tracks = { hatC: { k, n, rot, hits: undefined } };
          d.message = `ハイハットをユークリッド・リズム E(${k},${n}) を ${rot} 回転したものに。打点を最も均等に配置する`;
        }
      }
      d.macro = { ...d.macro, complexity: clamp(m.complexity + (this.rng() - 0.5) * 0.3), tension: clamp(m.tension + (this.rng() - 0.45) * 0.25) };
    } else if (next === "break") {
      d.macro = { energy: 0.45 };
      d.message = "ブレイク：キックとベースを抜き、和音のパッドだけで和声の動きを聴かせる";
    } else {
      d.message = SECTION_MESSAGES[next];
    }
    return d;
  }
}

const SECTION_MESSAGES: Partial<Record<SectionKind, string>> = { intro: "イントロ：キックとハイハットだけで始める" };

function clamp(x: number) {
  return Math.max(0, Math.min(1, x));
}
