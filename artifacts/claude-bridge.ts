/**
 * Claude アーティファクトの実行環境（window.claude）への小さな橋渡し。
 *
 * - アーティファクトとして開いたときだけ `claude.use("sample")` で Claude に問い合わせられる。
 * - GitHub Pages など普通のページでは window.claude が無いので、すべて null を返す（呼び出し側はローカル処理に切り替える）。
 * - 使うには、アーティファクトの宣言に `capabilities: { sample: {} }` が必要（artifacts/README.md 参照）。
 * - アーティファクトの外（GitHub Pages など）では、利用者が自分の Anthropic API キーを入力すれば、
 *   ブラウザから Messages API を直接呼ぶ（ツール呼び出しのループもここで回す）。キーはこのブラウザの外へは
 *   api.anthropic.com 以外に送らない。
 */

export interface BridgeTool {
  name: string;
  description: string;
  inputSchema?: Record<string, unknown>;
  execute(input: unknown): unknown | Promise<unknown>;
}

export interface SampleOptions {
  tools?: BridgeTool[];
  /** モデルを指定（アーティファクトでは使えなければ modelTier にフォールバックされる） */
  model?: string;
  /** API キーで呼んだときだけ、トークン使用量を知らせる */
  onUsage?: (u: { input: number; output: number }) => void;
  maxTokens?: number;
  modelTier?: "quick" | "default" | "complex";
  signal?: AbortSignal;
  cache?: boolean;
  onText?: (p: { text: string; delta: string }) => void;
}

export type SampleFn = (input: string | { role: "user" | "assistant"; content: string }[], opts?: SampleOptions) => Promise<{ text: string; truncated?: boolean }>;

interface ClaudeRuntime {
  use(name: string): Promise<unknown>;
}

export interface BridgeError {
  code: string;
  message: string;
}

let runtimePromise: Promise<SampleFn | null> | null = null;

/** アーティファクトの実行環境の sample（無ければ null） */
export function getRuntimeSample(): Promise<SampleFn | null> {
  runtimePromise ??= (async () => {
    const rt = (globalThis as { claude?: ClaudeRuntime }).claude;
    if (!rt || typeof rt.use !== "function") return null;
    try {
      const s = (await rt.use("sample")) as SampleFn | null;
      return typeof s === "function" ? s : null;
    } catch {
      return null;
    }
  })();
  return runtimePromise;
}

/** Claude に問い合わせる関数。アーティファクトならその機能、そうでなければ API キーがあれば API。どちらも無ければ null */
export async function getSample(): Promise<SampleFn | null> {
  const rt = await getRuntimeSample();
  if (rt) return rt;
  const k = apiKeySettings();
  return k ? makeApiSample(k) : null;
}

export async function claudeAvailable(): Promise<boolean> {
  return (await getSample()) !== null;
}

/** アーティファクトとして開いているか（API キー入力欄を出すかの判断に使う） */
export async function inArtifact(): Promise<boolean> {
  return (await getRuntimeSample()) !== null;
}

// ------------------------------------------------------------------ API キー（アーティファクトの外）

export const API_MODELS = [
  { id: "claude-opus-5-5", label: "Claude Opus 5.5（音の設計に推奨）" },
  { id: "claude-sonnet-5-5", label: "Claude Sonnet 5.5" },
  { id: "claude-haiku-5-5", label: "Claude Haiku 5.5（速い・安い）" },
] as const;

export interface ApiKeySettings {
  key: string;
  model: string;
}

const KEY_STORE = "harmonia-lab:anthropic-api";
let memoryKey: ApiKeySettings | null = null;

/** 保存済み（または今回だけ入力された）キー */
export function apiKeySettings(): ApiKeySettings | null {
  if (memoryKey) return memoryKey;
  try {
    const raw = localStorage.getItem(KEY_STORE) ?? sessionStorage.getItem(KEY_STORE);
    if (raw) return JSON.parse(raw) as ApiKeySettings;
  } catch {
    /* 保存が使えない環境 */
  }
  return null;
}

/**
 * キーを設定する。remember = true ならこのブラウザに保存（localStorage）、false ならタブを閉じるまで（sessionStorage）。
 * null で消す。
 */
export function setApiKey(s: ApiKeySettings | null, remember = false) {
  memoryKey = s;
  try {
    localStorage.removeItem(KEY_STORE);
    sessionStorage.removeItem(KEY_STORE);
    if (s) (remember ? localStorage : sessionStorage).setItem(KEY_STORE, JSON.stringify(s));
  } catch {
    /* 無視：メモリ上には保持する */
  }
}

interface ApiBlock {
  type: string;
  text?: string;
  id?: string;
  name?: string;
  input?: unknown;
}

/** Messages API を直接呼び、ツール呼び出しのループを回す sample 互換の関数 */
function makeApiSample(k: ApiKeySettings): SampleFn {
  return async (input, opts = {}) => {
    const messages: { role: "user" | "assistant"; content: unknown }[] =
      typeof input === "string" ? [{ role: "user", content: input }] : input.map((m) => ({ role: m.role, content: m.content }));
    const tools = (opts.tools ?? []).map((t) => ({
      name: t.name,
      description: t.description,
      input_schema: t.inputSchema ?? { type: "object", properties: {} },
    }));
    let text = "";
    for (let turn = 0; turn < 6; turn++) {
      const res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        signal: opts.signal,
        headers: {
          "content-type": "application/json",
          "x-api-key": k.key,
          "anthropic-version": "2023-06-01",
          "anthropic-dangerous-direct-browser-access": "true",
        },
        body: JSON.stringify({ model: opts.model ?? k.model, max_tokens: opts.maxTokens ?? 1024, messages, ...(tools.length ? { tools } : {}) }),
      });
      if (!res.ok) {
        let message = res.statusText;
        try {
          message = ((await res.json()) as { error?: { message?: string } }).error?.message ?? message;
        } catch {
          /* 本文なし */
        }
        const code = res.status === 401 || res.status === 403 ? "invalid_key" : res.status === 429 || res.status === 529 ? "rate_limited" : `http_${res.status}`;
        throw { code, message } satisfies BridgeError;
      }
      const data = (await res.json()) as { content: ApiBlock[]; stop_reason: string; usage?: { input_tokens?: number; output_tokens?: number } };
      if (data.usage) opts.onUsage?.({ input: data.usage.input_tokens ?? 0, output: data.usage.output_tokens ?? 0 });
      messages.push({ role: "assistant", content: data.content });
      text = data.content.filter((b) => b.type === "text").map((b) => b.text ?? "").join("");
      opts.onText?.({ text, delta: text });
      const uses = data.content.filter((b) => b.type === "tool_use");
      if (data.stop_reason !== "tool_use" || !uses.length) return { text };
      const results = [];
      for (const u of uses) {
        const tool = opts.tools?.find((t) => t.name === u.name);
        try {
          if (!tool) throw new Error(`unknown tool ${u.name}`);
          const out = await tool.execute(u.input);
          results.push({ type: "tool_result", tool_use_id: u.id, content: JSON.stringify(out ?? null) });
        } catch (e) {
          results.push({ type: "tool_result", tool_use_id: u.id, content: String(e), is_error: true });
        }
      }
      messages.push({ role: "user", content: results });
    }
    return { text, truncated: true };
  };
}

/** エラーを {code, message} に正規化（not_granted / rate_limited などで分岐するため） */
export function asBridgeError(e: unknown): BridgeError {
  if (e && typeof e === "object" && "code" in e) {
    const o = e as { code: unknown; message?: unknown };
    return { code: String(o.code), message: String(o.message ?? "") };
  }
  return { code: "unknown", message: String(e) };
}
