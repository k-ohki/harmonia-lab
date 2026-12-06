/**
 * 音ライブラリと指示のキャッシュ（このブラウザの localStorage）。
 *  - 音ライブラリ：AI が設計した音のレシピ（数百バイトの JSON）。何度でも再合成でき、AI を呼ばずに再利用できる。
 *  - 指示のキャッシュ：同じ指示（正規化した文字列）なら、前回のツール呼び出しを再生して AI を呼ばない。
 */
import type { SoundRecipe } from "@harmonia/audio";

export interface LibrarySound {
  id: string;
  recipe: SoundRecipe;
  /** どんな指示で作られたか */
  prompt: string;
  createdAt: number;
  uses: number;
}

export interface CachedRun {
  calls: { name: string; input: unknown }[];
  reply: string;
  createdAt: number;
  hits: number;
}

const LIB = "harmonia-lab:dj-sounds";
const CACHE = "harmonia-lab:dj-agent-cache";

function read<T>(key: string, dflt: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : dflt;
  } catch {
    return dflt;
  }
}

function write(key: string, v: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch {
    /* 容量超過や保存不可は無視（メモリ上には残る） */
  }
}

let library: LibrarySound[] = read<LibrarySound[]>(LIB, []);

export function sounds(): LibrarySound[] {
  return library;
}

export function addSound(recipe: SoundRecipe, prompt: string): LibrarySound {
  // 同じ名前・同じスロットの音は置き換える（増え続けないように）
  library = library.filter((s) => !(s.recipe.name === recipe.name && s.recipe.slot === recipe.slot));
  const s: LibrarySound = { id: `snd${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`, recipe, prompt, createdAt: Date.now(), uses: 0 };
  library.push(s);
  if (library.length > 60) library = library.sort((a, b) => b.uses - a.uses || b.createdAt - a.createdAt).slice(0, 60);
  write(LIB, library);
  return s;
}

export function removeSound(id: string) {
  library = library.filter((s) => s.id !== id);
  write(LIB, library);
}

export function touchSound(id: string) {
  const s = library.find((x) => x.id === id);
  if (s) {
    s.uses++;
    write(LIB, library);
  }
}

/** 指示を正規化する（空白・句読点・大文字小文字・全角半角の違いを無視） */
export function normalizeInstruction(s: string): string {
  return s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\s、。,.!?！？「」『』"'`・]+/g, "")
    .trim();
}

let cache: Record<string, CachedRun> = read<Record<string, CachedRun>>(CACHE, {});

export function cachedRun(instruction: string): CachedRun | null {
  return cache[normalizeInstruction(instruction)] ?? null;
}

export function saveRun(instruction: string, run: Omit<CachedRun, "createdAt" | "hits">) {
  cache[normalizeInstruction(instruction)] = { ...run, createdAt: Date.now(), hits: 0 };
  const keys = Object.keys(cache);
  if (keys.length > 80) {
    const old = keys.sort((a, b) => cache[a]!.createdAt - cache[b]!.createdAt).slice(0, keys.length - 80);
    for (const k of old) delete cache[k];
  }
  write(CACHE, cache);
}

export function hitRun(instruction: string) {
  const c = cache[normalizeInstruction(instruction)];
  if (c) {
    c.hits++;
    write(CACHE, cache);
  }
}

export function clearCache() {
  cache = {};
  write(CACHE, cache);
}

export function cacheSize(): number {
  return Object.keys(cache).length;
}
