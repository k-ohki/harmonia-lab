/**
 * ローカル DJ（規則ベース）。API キー不要で、どこでも動く。AI DJ が使えない・遅いときの代役でもある。
 * 系統ごとに構成が違う：
 *   dance：イントロ → ビルド → ドロップ → ブレイク → ビルド → …（ドロップ 2 回ごとに変化を 1 つ）
 *   song／chip：イントロ → A メロ → B メロ → サビ → 間奏 → …（2 回目以降のサビの前に T₂ 転調することがある）
 *   ambient：漂う ↔ 間奏（調を五度だけ動かす・周期モードでゆっくり回る）
 */
import type { GeneratorId } from "@harmonia/theory";
import { type Family, GENRES } from "./genres.ts";
import type { Decision, SectionKind, SongState } from "./song.ts";

const NEXT: Record<Family, Partial<Record<SectionKind, SectionKind>>> = {
  dance: { intro: "build", build: "drop", drop: "break", break: "build", outro: "intro" },
  song: { intro: "verse", verse: "pre", pre: "chorus", chorus: "interlude", interlude: "verse" },
  chip: { intro: "verse", verse: "chorus", chorus: "verse", interlude: "verse" },
  ambient: { intro: "drift", drift: "interlude", interlude: "drift" },
};
const FIRST: Record<Family, SectionKind> = { dance: "build", song: "verse", chip: "verse", ambient: "drift" };
const BARS: Record<SectionKind, number> = { intro: 8, build: 8, drop: 16, break: 8, outro: 8, verse: 8, pre: 8, chorus: 16, interlude: 4, drift: 16 };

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

const SONG_MESSAGES: Partial<Record<SectionKind, string>> = {
  verse: "A メロ：モチーフ m とその逆行 R·m を交互に。強拍は和音の構成音に寄せる",
  pre: "B メロ：モチーフを音階上で T₁, T₂, T₃ と持ち上げていく（反転 I も混ぜる）",
  chorus: "サビ：モチーフを T₄ だけ高く。m, I·m（反転）, R·m（逆行）で 1 組。同じサビは同じモチーフ",
  interlude: "間奏：逆行 R と逆行反転 RI でモチーフを裏返して聴かせる",
  drift: "漂う：和音は 1 音ずつ動く R・L 変換で移ろい、ベルは和音の構成音から無作為に",
};

export class LocalDj {
  private drops = 0;
  private choruses = 0;
  private rng = Math.random;

  decide(s: SongState): Decision {
    const family = (s.family as Family) ?? "dance";
    const next = NEXT[family][s.section.kind] ?? FIRST[family];
    const bars = family === "chip" && next === "chorus" ? 8 : BARS[next];
    const d: Decision = { section: next, bars, by: "local" };
    if (family === "dance") return this.dance(s, d);
    if (family === "ambient") return this.ambient(s, d);
    return this.song(s, d, family);
  }

  private song(s: SongState, d: Decision, family: Family): Decision {
    const m = s.macro;
    d.message = SONG_MESSAGES[d.section];
    if (d.section === "verse") d.macro = { energy: 0.55 };
    if (d.section === "pre") d.macro = { energy: 0.7 };
    if (d.section === "interlude") d.macro = { energy: 0.6 };
    if (d.section === "chorus") {
      this.choruses++;
      d.macro = { energy: 0.95 };
      if (this.choruses % 3 === 0) {
        d.modulate = "T2";
        d.message = `最後のサビ：${MODULATIONS[2]!.why}`;
      } else if (this.choruses % 4 === 2 && this.rng() < 0.5) {
        const others = GENRES.filter((g) => g.family === family && g.id !== s.genre);
        const g = others[Math.floor(this.rng() * others.length)];
        if (g) {
          d.genre = g.id;
          d.message = `ジャンルを ${g.name}（${g.bpm} BPM）へ。${g.description}`;
        }
      }
      d.macro = { ...d.macro, complexity: clamp(m.complexity + (this.rng() - 0.5) * 0.2), tension: clamp(m.tension + (this.rng() - 0.5) * 0.2) };
    }
    return d;
  }

  private ambient(s: SongState, d: Decision): Decision {
    d.message = SONG_MESSAGES[d.section] ?? "間奏：音数を減らして余白を聴かせる";
    d.macro = { energy: d.section === "drift" ? 0.6 : 0.35 };
    if (d.section === "drift") {
      const roll = this.rng();
      if (roll < 0.35) {
        const mod = MODULATIONS[this.rng() < 0.5 ? 0 : 1]!;
        d.modulate = mod.g;
        d.message = `漂う：${mod.why}`;
      } else if (roll < 0.55) {
        d.cycle = s.cycle ? null : ["L", "R"];
        d.message = s.cycle ? "周期モードを解除" : CYCLES[2]!.why;
      }
    }
    return d;
  }

  private dance(s: SongState, d: Decision): Decision {
    const next = d.section;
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
          const others = GENRES.filter((g) => g.family === "dance" && g.id !== s.genre);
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
      d.message = "イントロ：キックとハイハットだけで始める";
    }
    return d;
  }
}

function clamp(x: number) {
  return Math.max(0, Math.min(1, x));
}
