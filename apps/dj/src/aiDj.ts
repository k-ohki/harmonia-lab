/**
 * AI エージェント：自然言語で指示したときだけ動く（ずっと呼び続けない）。
 *
 * - 音は常にローカルで鳴り続ける。AI は「変更」だけを返す：音のレシピ（create_sound）、既存の音の割り当て、
 *   セクションの予約（plan_sections）、いますぐの変更（apply_now）。
 * - 音の設計には Claude Opus 5.5 を使う。作った音はライブラリに保存し、同じ指示はキャッシュから再生して AI を呼ばない。
 * - 失敗しても音は止まらない（ローカル DJ が続ける）。
 * - アーティファクトとして開いたときはその機能で、それ以外（GitHub Pages）では利用者の API キーで Claude を呼ぶ（artifacts/claude-bridge.ts）。
 */
import { INSTRUMENTS, RECIPE_SLOTS, type RecipeSlot, validateRecipe } from "@harmonia/audio";
import { GENERATOR_IDS, type GeneratorId } from "@harmonia/theory";
import { type BridgeTool, claudeAvailable, getSample } from "../../../artifacts/claude-bridge.ts";
import { GENRES, type TrackSpec } from "./genres.ts";
import { type Decision, SECTION_KINDS, type SectionKind, type Song } from "./song.ts";
import { addSound, cachedRun, hitRun, type LibrarySound, saveRun, sounds } from "./sounds.ts";

const SECTIONS: readonly SectionKind[] = SECTION_KINDS;
const TRACKS = ["kick", "snare", "clap", "hatC", "hatO", "perc", "bass", "chords", "arp"];

export const aiDjAvailable = claudeAvailable;

/** 音の設計に使うモデル（ユーザー指定） */
export const SOUND_MODEL = "claude-opus-5-5";

const RECIPE_HELP = `音のレシピ（JSON）：{"name":"短い名前","slot":"${RECIPE_SLOTS.join("|")}","duration":秒(0.05〜4),"baseHz":基準周波数,"sustain":持続音なら true（後半をループして音符の長さだけ伸ばす）,
"layers":[{"type":"partials","partials":[{"ratio":基音比,"amp":0〜1,"decay":減衰の時定数秒(0=持続)}...最大16],"pitchEnv":{"from":打点の音程倍率,"time":秒},"fm":{"ratio":変調比,"index":深さ,"decay":秒}},
{"type":"wave","shape":"pulse|triangle|saw|sine","duty":矩形波のデューティ比(0.125/0.25/0.5),"ratio":基音比,"amp":0〜1,"decay":秒(0=持続),"steps":振幅の量子化段数(0=無効、16 でファミコンの三角波)},
{"type":"noise","amp":0〜1,"attack":秒,"decay":秒,"filter":{"type":"lowpass|highpass|bandpass","hz":周波数,"q":Q,"toHz":終わりの周波数}}] 最大4層,"attack":秒,"drive":0〜1,"gain":0〜0.95,"description":"一言"}
bass・chord・lead（メロディ）・arp（アルペジオ）は音程つき（baseHz の高さとして鳴り、再生速度で移調される）。整数でない部分音比（例 1, 2.76, 5.40）は金属的、整数比は弦・声的。`;

const SYSTEM = `あなたは「群論ミュージック・クリエイター」の AI エージェントです。音楽はページ内で数学（和音は群の作用か定番の進行、旋律はモチーフのクラインの四元群 {e,I,R,RI} による変形、リズムはユークリッド・リズム）から生成され、止まらずに流れています。
ジャンルには系統があり、セクションの種類が違う：dance（intro, build, drop, break, outro）／song・chip（intro, verse=A メロ, pre=B メロ, chorus=サビ, interlude=間奏）／ambient（intro, drift, interlude）。
内蔵の楽器（${Object.entries(INSTRUMENTS).map(([id, r]) => `inst:${id}=${r.name}`).join(", ")}）は assign_sound の id に "inst:楽器" と書けば使える。内蔵楽器で足りるなら新しく作らない。
ユーザーの指示に従い、ツールで変更します。終わったら、何をしたかを 1〜2 文（日本語、数学の言葉を交えて）で答えてください。
- 新しい音が必要なら create_sound で音のレシピを設計する（波形ではなくレシピ）。ただし「既存の音」で足りるなら assign_sound で再利用し、作らない。
- 構成の指示（例「だんだん激しく」「次は 3 セクション」）は plan_sections（最大 4 セクション）で予約する。いますぐ変えたいものは apply_now。
- 必要なことだけをする。ツール呼び出しは少なく。
${RECIPE_HELP}`;

export interface AgentResult {
  reply: string;
  fromCache: boolean;
  usage: { input: number; output: number } | null;
  actions: string[];
}

export interface AgentHooks {
  /** 音ライブラリの音をスロットに割り当てた（null で内蔵音に戻した） */
  assign(slot: RecipeSlot, sound: LibrarySound | null): void;
  /** 内蔵楽器をスロットに割り当てた */
  assignInstrument(slot: RecipeSlot, id: string): void;
}

/**
 * 自然言語の指示 1 回につき 1 回だけ動くエージェント。
 * 同じ指示はキャッシュから再生し、AI を呼ばない（force で作り直し）。
 */
export class DjAgent {
  total = { input: 0, output: 0, calls: 0, cacheHits: 0 };

  constructor(
    private song: Song,
    private hooks: AgentHooks,
  ) {}

  private exec(name: string, input: unknown, prompt: string, actions: string[]): unknown {
    const o = (input ?? {}) as Record<string, unknown>;
    if (name === "create_sound") {
      const recipe = validateRecipe(o.recipe ?? o);
      if (!recipe) throw new Error("レシピが読めません（slot と layers が必要）");
      const snd = addSound(recipe, prompt);
      if (o.assign !== false) this.hooks.assign(recipe.slot, snd);
      actions.push(`音「${recipe.name}」を作って ${recipe.slot} に`);
      return { id: snd.id, name: recipe.name, slot: recipe.slot };
    }
    if (name === "assign_sound") {
      const slot = o.slot as RecipeSlot;
      if (!RECIPE_SLOTS.includes(slot)) throw new Error("slot が不正です");
      if (typeof o.id === "string" && o.id.startsWith("inst:")) {
        const id = o.id.slice(5);
        if (!INSTRUMENTS[id]) throw new Error("その内蔵楽器はありません");
        this.hooks.assignInstrument(slot, id);
        actions.push(`内蔵楽器「${INSTRUMENTS[id]!.name}」を ${slot} に`);
        return { ok: true };
      }
      const snd = typeof o.id === "string" ? sounds().find((s) => s.id === o.id) ?? null : null;
      if (o.id && !snd) throw new Error("その id の音はありません");
      this.hooks.assign(slot, snd);
      actions.push(snd ? `「${snd.recipe.name}」を ${slot} に` : `${slot} を内蔵音に`);
      return { ok: true };
    }
    if (name === "plan_sections") {
      const list = Array.isArray(o.sections) ? o.sections.slice(0, 4).map(validate).filter((d): d is Decision => !!d) : [];
      if (!list.length) throw new Error("sections が読めません");
      this.song.queue(...list.map((d) => ({ ...d, by: "ai" as const })));
      actions.push(`${list.length} セクションを予約`);
      return { queued: list.length };
    }
    if (name === "apply_now") {
      const d = validate({ ...o, section: "drop", bars: 8 });
      if (!d) throw new Error("変更が読めません");
      const { section: _s, bars: _b, message: _m, ...changes } = d;
      this.song.applyNow(changes);
      actions.push("いますぐ変更");
      return { ok: true };
    }
    throw new Error(`unknown tool ${name}`);
  }

  async run(instruction: string, opts: { force?: boolean } = {}): Promise<AgentResult> {
    const text = instruction.trim();
    if (!text) throw { code: "empty", message: "指示が空です" };
    // 1) キャッシュ：同じ指示なら前回のツール呼び出しを再生（AI を呼ばない）
    const hit = opts.force ? null : cachedRun(text);
    if (hit) {
      const actions: string[] = [];
      for (const c of hit.calls) {
        try {
          this.exec(c.name, c.input, text, actions);
        } catch {
          /* 状態が変わって使えない呼び出しは飛ばす */
        }
      }
      hitRun(text);
      this.total.cacheHits++;
      return { reply: hit.reply, fromCache: true, usage: null, actions };
    }
    // 2) AI（Opus 5.5）に 1 回だけ頼む
    const sample = await getSample();
    if (!sample) throw { code: "unavailable", message: "AI が使えません（アーティファクト版で開くか、API キーを入力してください）" };
    const calls: { name: string; input: unknown }[] = [];
    const actions: string[] = [];
    const usage = { input: 0, output: 0 };
    let sawUsage = false;
    const tool = (name: string, description: string, inputSchema: Record<string, unknown>): BridgeTool => ({
      name,
      description,
      inputSchema,
      execute: (input) => {
        const out = this.exec(name, input, text, actions);
        calls.push({ name, input });
        return out;
      },
    });
    const tools: BridgeTool[] = [
      tool("create_sound", "音のレシピを設計して合成し、ライブラリに保存してスロットに割り当てる", {
        type: "object",
        required: ["recipe"],
        properties: { recipe: { type: "object" }, assign: { type: "boolean" } },
      }),
      tool("assign_sound", "ライブラリの既存の音（id）か内蔵楽器（inst:楽器）をスロットに割り当てる。id を省くと既定の音に戻す", {
        type: "object",
        required: ["slot"],
        properties: { slot: { type: "string", enum: RECIPE_SLOTS }, id: { type: "string" } },
      }),
      tool("plan_sections", "次以降のセクションを最大 4 つ予約する（各要素は section, bars と任意の genre, bpm, macro, weights, cycle, modulate, tracks, message）", {
        type: "object",
        required: ["sections"],
        properties: { sections: { type: "array", items: { type: "object" } } },
      }),
      tool("apply_now", "セクションを変えずにいますぐ変える（genre, bpm, macro, weights, cycle, modulate, tracks のどれか）", { type: "object" }),
    ];
    const st = this.song.state();
    const compact = {
      genre: st.genre,
      family: st.family,
      bpm: st.bpm,
      key: st.keyName,
      section: st.section.kind,
      macro: st.macro,
      cycle: st.cycle,
      recentChords: st.recentChords.map((c) => c.chord).join(" "),
      genres: GENRES.map((g) => `${g.id}(${g.family})`).join(","),
      generators: GENERATOR_IDS.join(","),
    };
    const lib = sounds()
      .slice(-20)
      .map((s) => `${s.id} ${s.recipe.slot} 「${s.recipe.name}」${s.recipe.description ? `：${s.recipe.description}` : ""}`)
      .join("\n");
    const prompt = `${SYSTEM}\n\n状態：${JSON.stringify(compact)}\n既存の音：\n${lib || "（まだ無い）"}\n\nユーザーの指示：${text}`;
    const res = await sample([{ role: "user", content: prompt }], {
      tools,
      model: SOUND_MODEL,
      modelTier: "complex",
      maxTokens: 2048,
      cache: false,
      onUsage: (u) => {
        sawUsage = true;
        usage.input += u.input;
        usage.output += u.output;
      },
    });
    this.total.calls++;
    this.total.input += usage.input;
    this.total.output += usage.output;
    const reply = res.text.trim() || (actions.length ? actions.join("、") : "変更はありませんでした");
    if (calls.length) saveRun(text, { calls, reply });
    return { reply, fromCache: false, usage: sawUsage ? usage : null, actions };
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
