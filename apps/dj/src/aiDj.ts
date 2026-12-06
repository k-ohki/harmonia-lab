/**
 * AI DJ：Claude がツールを使って次のセクションを決める。
 *
 * - 音は常にローカルで鳴り続ける。AI は「次のセクションの計画」だけを返し、セクションの頭で適用される。
 * - 現在のセクションが始まった時点で次の計画を頼むので、応答に 10〜20 秒かかっても間に合う。
 * - 間に合わない・拒否・制限のときはローカル DJ が代わりに決める（音は止まらない）。
 * - アーティファクトとして開いたときはその機能で、それ以外（GitHub Pages）では利用者の API キーで Claude を呼ぶ（artifacts/claude-bridge.ts）。
 */
import { GENERATOR_IDS, GENERATORS, type GeneratorId } from "@harmonia/theory";
import { asBridgeError, type BridgeTool, claudeAvailable, getSample } from "../../../artifacts/claude-bridge.ts";
import { GENRES, type TrackSpec } from "./genres.ts";
import type { Decision, SectionKind, Song, SongState } from "./song.ts";

export const aiDjAvailable = claudeAvailable;

const SECTIONS: SectionKind[] = ["intro", "build", "drop", "break", "outro"];
const TRACKS = ["kick", "snare", "clap", "hatC", "hatO", "perc", "bass", "chords"];

const SYSTEM = `あなたは「群論 DJ」のディスクジョッキーです。音楽は数学（群の作用とユークリッド・リズム）で生成されていて、あなたは次のセクションのパラメータだけを決めます。
必ずツール plan_next_section を 1 回だけ呼んで計画を確定してください。必要なら先に get_state と list_options で状態と選択肢を確認できます。

方針：
- 盛り上がりの弧を作る：ビルド（8 小節）の次はドロップ（16 小節）、ドロップの後はブレイクで休ませる、など。
- 数十秒ごとに何か 1 つ変化を入れる（転調 modulate、周期モード cycle、ジャンル genre、ハイハットなどのユークリッド・リズム tracks、マクロ macro）。一度に変えすぎない。
- message には、聴き手向けに「何を・なぜ」を数学の言葉で 1〜2 文（80 字程度）で書く。例：「周期モード ⟨T₄⟩：長三度ずつ 3 和音で 12 を 3 等分し、3 つの調を巡ります」。
- 値の範囲：bars は 4〜32、bpm は 60〜190、macro の各値は 0〜1、weights の各値は 0〜4。`;

export class AiDj {
  private planned: Decision | null = null;
  private inFlight = false;
  private backoffUntil = 0;
  private disabled = false;

  /** API キーを入れ直したときなどに、止めていた AI DJ を再開する */
  reset() {
    this.disabled = false;
    this.backoffUntil = 0;
  }

  constructor(
    private song: Song,
    private status: (msg: string) => void,
  ) {}

  /** ローカル DJ に任せる前に、AI の計画があれば受け取る（1 回限り） */
  take(_s: SongState): Decision | null {
    const p = this.planned;
    this.planned = null;
    return p;
  }

  /** セクションが始まったら、次のセクションの計画を先回りして頼む */
  onSectionStart(state: SongState) {
    if (this.disabled || this.inFlight || Date.now() < this.backoffUntil) return;
    void this.plan(state);
  }

  private async plan(state: SongState) {
    const sample = await getSample();
    if (!sample) return;
    this.inFlight = true;
    this.status("🤖 AI DJ が次のセクションを考えています…");
    let decided: Decision | null = null;
    const tools: BridgeTool[] = [
      {
        name: "get_state",
        description: "いまの曲の状態（ジャンル、BPM、調、セクション、最近の和音と使った生成元、生成元の重み、リズムのパターン、マクロ）を返す",
        execute: () => this.song.state(),
      },
      {
        name: "list_options",
        description: "選べるジャンル・生成元・セクション・トラックの一覧と意味",
        execute: () => ({
          genres: GENRES.map((g) => ({ id: g.id, name: g.name, bpm: g.bpm, description: g.description })),
          generators: GENERATOR_IDS.map((id) => ({ id, order: GENERATORS[id].order, description: GENERATORS[id].description })),
          sections: SECTIONS,
          tracks: TRACKS,
          trackSpec: "E(k,n,rot)：n ステップに k 個の打点を最も均等に置き rot だけ回転。{k,n,rot} で指定",
        }),
      },
      {
        name: "plan_next_section",
        description: "次のセクションの計画を確定する。必ず 1 回呼ぶ",
        inputSchema: {
          type: "object",
          required: ["section", "bars", "message"],
          properties: {
            section: { type: "string", enum: SECTIONS },
            bars: { type: "integer", minimum: 4, maximum: 32 },
            genre: { type: "string", enum: GENRES.map((g) => g.id) },
            bpm: { type: "number", minimum: 60, maximum: 190 },
            macro: { type: "object", properties: { energy: { type: "number" }, complexity: { type: "number" }, tension: { type: "number" } } },
            weights: { type: "object", description: "生成元 ID → 重み 0..4" },
            cycle: { type: ["array", "null"], items: { type: "string", enum: GENERATOR_IDS } },
            modulate: { type: "string", enum: GENERATOR_IDS.filter((g) => g.startsWith("T")) },
            tracks: { type: "object", description: "トラック名 → {k,n,rot}" },
            message: { type: "string" },
          },
        },
        execute: (input) => {
          decided = validate(input);
          return decided ? { ok: true } : { ok: false, error: "値が範囲外です" };
        },
      },
    ];
    try {
      await sample([{ role: "user", content: `${SYSTEM}\n\nいまの状態：\n${JSON.stringify(state)}` }], { tools, modelTier: "quick", cache: false });
      if (decided) {
        this.planned = { ...(decided as Decision), by: "ai" };
        this.song.queue(this.planned);
        this.planned = null;
        this.status("🤖 AI DJ：次のセクションの計画が届きました（セクションの頭で反映）");
      } else {
        this.status("🤖 AI DJ：計画が届かなかったので、今回はローカル DJ が決めます");
      }
    } catch (e) {
      const err = asBridgeError(e);
      if (err.code === "invalid_key") {
        this.disabled = true;
        this.status(`🤖 API キーが使えませんでした（${err.message}）。キーを確かめて入れ直してください。ローカル DJ で続けます`);
      } else if (err.code === "not_granted") {
        this.disabled = true;
        this.status("🤖 AI DJ の利用が許可されませんでした。ローカル DJ で続けます");
      } else if (err.code === "rate_limited") {
        this.backoffUntil = Date.now() + 90_000;
        this.status("🤖 AI DJ：利用の上限に達したので 90 秒休みます（その間はローカル DJ）");
      } else {
        this.backoffUntil = Date.now() + 20_000;
        this.status(`🤖 AI DJ：エラー（${err.code}）。ローカル DJ で続けます`);
      }
    } finally {
      this.inFlight = false;
    }
  }
}

function num(x: unknown, lo: number, hi: number): number | undefined {
  return typeof x === "number" && Number.isFinite(x) ? Math.max(lo, Math.min(hi, x)) : undefined;
}

/** AI の入力を検証して Decision にする（範囲外は切り詰め、知らない値は捨てる） */
export function validate(input: unknown): Decision | null {
  if (!input || typeof input !== "object") return null;
  const o = input as Record<string, unknown>;
  if (!SECTIONS.includes(o.section as SectionKind)) return null;
  const bars = num(o.bars, 4, 32);
  if (!bars) return null;
  const d: Decision = { section: o.section as SectionKind, bars: Math.round(bars / 2) * 2 };
  if (typeof o.genre === "string" && GENRES.some((g) => g.id === o.genre)) d.genre = o.genre;
  const bpm = num(o.bpm, 60, 190);
  if (bpm) d.bpm = bpm;
  if (o.macro && typeof o.macro === "object") {
    const m = o.macro as Record<string, unknown>;
    d.macro = {};
    for (const k of ["energy", "complexity", "tension"] as const) {
      const v = num(m[k], 0, 1);
      if (v !== undefined) d.macro[k] = v;
    }
  }
  if (o.weights && typeof o.weights === "object") {
    const w: Partial<Record<GeneratorId, number>> = {};
    for (const [k, v] of Object.entries(o.weights as Record<string, unknown>)) {
      const x = num(v, 0, 4);
      if (GENERATOR_IDS.includes(k as GeneratorId) && x !== undefined) w[k as GeneratorId] = x;
    }
    if (Object.keys(w).length) d.weights = w;
  }
  if (o.cycle === null) d.cycle = null;
  else if (Array.isArray(o.cycle)) {
    const c = o.cycle.filter((g): g is GeneratorId => GENERATOR_IDS.includes(g as GeneratorId)).slice(0, 4);
    d.cycle = c.length ? c : null;
  }
  if (typeof o.modulate === "string" && /^T\d+$/.test(o.modulate) && GENERATOR_IDS.includes(o.modulate as GeneratorId)) d.modulate = o.modulate as GeneratorId;
  if (o.tracks && typeof o.tracks === "object") {
    const t: Record<string, TrackSpec> = {};
    for (const [k, v] of Object.entries(o.tracks as Record<string, unknown>)) {
      if (!TRACKS.includes(k) || !v || typeof v !== "object") continue;
      const s = v as Record<string, unknown>;
      const n = num(s.n, 2, 32);
      const kk = num(s.k, 0, 32);
      if (!n || kk === undefined) continue;
      t[k] = { k: Math.round(Math.min(kk, n)), n: Math.round(n), rot: Math.round(num(s.rot, 0, 31) ?? 0), hits: undefined };
    }
    if (Object.keys(t).length) d.tracks = t;
  }
  if (typeof o.message === "string") d.message = o.message.slice(0, 200);
  return d;
}
