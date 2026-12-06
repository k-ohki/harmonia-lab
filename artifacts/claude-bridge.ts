/**
 * Claude アーティファクトの実行環境（window.claude）への小さな橋渡し。
 *
 * - アーティファクトとして開いたときだけ `claude.use("sample")` で Claude に問い合わせられる。
 * - GitHub Pages など普通のページでは window.claude が無いので、すべて null を返す（呼び出し側はローカル処理に切り替える）。
 * - 使うには、アーティファクトの宣言に `capabilities: { sample: {} }` が必要（artifacts/README.md 参照）。
 */

export interface BridgeTool {
  name: string;
  description: string;
  inputSchema?: Record<string, unknown>;
  execute(input: unknown): unknown | Promise<unknown>;
}

export interface SampleOptions {
  tools?: BridgeTool[];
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

let samplePromise: Promise<SampleFn | null> | null = null;

/** Claude に問い合わせる関数。使えない環境では null */
export function getSample(): Promise<SampleFn | null> {
  samplePromise ??= (async () => {
    const rt = (globalThis as { claude?: ClaudeRuntime }).claude;
    if (!rt || typeof rt.use !== "function") return null;
    try {
      const s = (await rt.use("sample")) as SampleFn | null;
      return typeof s === "function" ? s : null;
    } catch {
      return null;
    }
  })();
  return samplePromise;
}

export async function claudeAvailable(): Promise<boolean> {
  return (await getSample()) !== null;
}

/** エラーを {code, message} に正規化（not_granted / rate_limited などで分岐するため） */
export function asBridgeError(e: unknown): BridgeError {
  if (e && typeof e === "object" && "code" in e) {
    const o = e as { code: unknown; message?: unknown };
    return { code: String(o.code), message: String(o.message ?? "") };
  }
  return { code: "unknown", message: String(e) };
}
