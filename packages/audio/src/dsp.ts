/**
 * メインスレッドで使う WASM（crates/harmonia-dsp）。ドラム・ベースの音の合成に使う。
 * 読めなければ null（JS 版にフォールバック）。
 */
import { DRUM_KINDS, type DrumKind, renderDrumJs } from "./drums.ts";
import { fetchBytes, wasmUrl } from "./engine.ts";

interface DspMainExports {
  memory: WebAssembly.Memory;
  alloc_f32(n: number): number;
  free_f32(p: number, n: number): void;
  render_drum(kind: number, sr: number, out: number, n: number, p1: number, p2: number): void;
}

let loading: Promise<DspMainExports | null> | null = null;

export function loadDsp(): Promise<DspMainExports | null> {
  loading ??= (async () => {
    if (!wasmUrl) return null;
    try {
      const { instance } = await WebAssembly.instantiate(await fetchBytes(wasmUrl), {});
      const ex = instance.exports as unknown as DspMainExports;
      return typeof ex.render_drum === "function" ? ex : null;
    } catch (e) {
      console.warn("WASM (main thread) unavailable, using JS drums", e);
      return null;
    }
  })();
  return loading;
}

/** ドラム・ベースの音を合成して Float32Array で返す（WASM があれば WASM で） */
export async function renderDrum(kind: DrumKind, sr: number, seconds: number, p1 = 0, p2 = 0): Promise<{ data: Float32Array; backend: "wasm" | "js" }> {
  const n = Math.floor(seconds * sr);
  const dsp = await loadDsp();
  if (dsp) {
    const ptr = dsp.alloc_f32(n);
    dsp.render_drum(DRUM_KINDS[kind], sr, ptr, n, p1, p2);
    const data = new Float32Array(dsp.memory.buffer, ptr, n).slice();
    dsp.free_f32(ptr, n);
    return { data, backend: "wasm" };
  }
  const data = new Float32Array(n);
  renderDrumJs(kind, sr, data, p1, p2);
  return { data, backend: "js" };
}
