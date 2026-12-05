/**
 * 音色と鳴らし方の設定（全アプリ共通、ブラウザに保存）。
 */
import { type PlayStyle, type Timbre, type TimbreId, TIMBRE_IDS, TIMBRES } from "@harmonia/theory";

export interface SoundSettings {
  timbre: TimbreId;
  style: PlayStyle;
}

const KEY = "harmonia-lab:sound";
const listeners = new Set<(s: SoundSettings) => void>();

function load(): SoundSettings {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const v = JSON.parse(raw) as Partial<SoundSettings>;
      if (v.timbre && TIMBRE_IDS.includes(v.timbre) && (v.style === "strike" || v.style === "sustain")) return { timbre: v.timbre, style: v.style };
    }
  } catch {
    /* 保存が使えない環境では既定値 */
  }
  return { timbre: "metal", style: "strike" };
}

let current = load();

export function soundSettings(): SoundSettings {
  return current;
}

export function currentTimbre(): Timbre {
  return TIMBRES[current.timbre];
}

export function setSoundSettings(next: Partial<SoundSettings>) {
  current = { ...current, ...next };
  try {
    localStorage.setItem(KEY, JSON.stringify(current));
  } catch {
    /* 無視 */
  }
  listeners.forEach((cb) => cb(current));
}

export function onSoundSettings(cb: (s: SoundSettings) => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

/**
 * ツールバー用の切り替え UI（音色 3 種 × 鳴らし方 2 種）。
 * 音色を選ぶと、その音色に合う鳴らし方へ自動で切り替える（あとから変えられる）。
 * ui パッケージに依存しないよう素の DOM で作る（クラス名は ui の CSS を使う）。
 */
export function soundControls(opts: { lockSustain?: () => boolean } = {}): HTMLElement {
  const wrap = document.createElement("div");
  wrap.className = "hl-toolbar";
  const seg = (items: { value: string; label: string; title?: string }[], get: () => string, set: (v: string) => void) => {
    const box = document.createElement("div");
    box.className = "hl-seg";
    const btns = items.map((it) => {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = it.label;
      if (it.title) b.title = it.title;
      b.addEventListener("click", () => set(it.value));
      box.append(b);
      return b;
    });
    const refresh = () => btns.forEach((b, i) => b.classList.toggle("on", items[i]!.value === get()));
    refresh();
    onSoundSettings(refresh);
    return box;
  };
  const timbreSeg = seg(
    TIMBRE_IDS.map((id) => ({ value: id, label: TIMBRES[id].label, title: TIMBRES[id].description })),
    () => current.timbre,
    (v) => setSoundSettings({ timbre: v as TimbreId, style: TIMBRES[v as TimbreId].defaultStyle }),
  );
  const styleSeg = seg(
    [
      { value: "strike", label: "打鍵", title: "打って減衰させる（和音モードでは数秒ごとに打ち直す）" },
      { value: "sustain", label: "持続", title: "鳴らし続ける（唸りやスペクトルを観察しやすい）" },
    ],
    () => (opts.lockSustain?.() ? "sustain" : current.style),
    (v) => setSoundSettings({ style: v as PlayStyle }),
  );
  const label = (t: string) => {
    const l = document.createElement("span");
    l.className = "hl-note";
    l.textContent = t;
    return l;
  };
  wrap.append(label("音色"), timbreSeg, label("鳴らし方"), styleSeg);
  return wrap;
}
