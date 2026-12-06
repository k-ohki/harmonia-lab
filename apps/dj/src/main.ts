/**
 * 群論ミュージック・クリエイター — 群の作用でコード進行を、モチーフのクラインの四元群による変形で旋律を、
 * ユークリッド・リズムでビートを生成し、切れ目なく流す。ダンス・歌もの・ヒーリング・オルゴール・ファミコン。
 */
import {
  deleteSample,
  type DrumKind,
  importSampleFile,
  INSTRUMENTS,
  sustainLoop,
  loadSamples,
  recordSample,
  type SampleInfo,
  isPitchedSlot,
  renderRecipe,
  sampleTimbre,
  saveSample,
  soundControls,
  type Slot,
} from "@harmonia/audio";
import {
  allTriads,
  applyGenerator,
  chromaticToFifths,
  euclid,
  GENERATOR_IDS,
  GENERATORS,
  type GeneratorId,
  midiName,
  mod12,
  pcName,
  SCALE_LABELS,
  type ScaleId,
  TEMPERAMENTS,
} from "@harmonia/theory";
import { createCanvas, createShell, h, loop, pcColor, playButton, select } from "@harmonia/ui";
import { FAMILY_LABELS, GENRES } from "./genres.ts";
import { LocalDj } from "./localDj.ts";
import { type Decision, SECTION_LABELS, Song } from "./song.ts";
import { DjAgent, SOUND_MODEL } from "./aiDj.ts";
import { cacheSize, clearCache, removeSound, sounds, touchSound, type LibrarySound } from "./sounds.ts";
import { API_MODELS, apiKeySettings, inArtifact, setApiKey } from "../../../artifacts/claude-bridge.ts";

const song = new Song();
const localDj = new LocalDj();
let djMode: "local" | "manual" = "local";
song.decide = (s) => {
  // 手動：いまのセクションを繰り返す（構成は自分で、または AI への指示で）
  if (djMode === "manual") return { section: s.section.kind, bars: s.section.bars, by: "local" };
  return localDj.decide(s);
};

const shell = createShell({
  title: "ミュージック・クリエイター",
  subtitle: "進行 = 群の語、旋律 = モチーフの V₄ 変形、ビート = ユークリッド・リズム。ダンスからオルゴール・ファミコンまで切れ目なく生成する",
  current: "dj",
});

// ------------------------------------------------------------------ toolbar
const play = playButton(async (on) => {
  if (on) {
    await song.init();
    await song.start();
    log({ section: "intro", bars: song.section.bars, message: `開始：${song.g.name} ${song.g.bpm} BPM。${song.g.description}`, by: "local" });
  } else song.stop();
});
const genreSel = select(
  "ジャンル",
  GENRES.map((g) => ({ value: g.id, label: `${FAMILY_LABELS[g.family]}｜${g.name}（${g.bpm}）` })),
  song.g.id,
  (v) => {
    song.setGenre(v, 4);
    renderTracks();
  },
);
const scaleSel = select(
  "旋律の音階",
  [{ value: "", label: "ジャンルの既定" }, ...(Object.keys(SCALE_LABELS) as ScaleId[]).map((id) => ({ value: id, label: SCALE_LABELS[id] }))],
  "",
  (v) => song.setScale(v ? (v as ScaleId) : null),
);
const temperamentSel = select(
  "音律",
  TEMPERAMENTS.map((t) => ({ value: t.id, label: `${t.name}${t.id === "12tet" ? "" : t.cents.length === 12 ? "（進行を付け替え）" : "（ドローン）"}`, group: t.region })),
  "12tet",
  (v) => {
    song.setTemperament(v);
    // ガムランの音律では、旋律とアルペジオを棒の打楽器（非整数倍音 1 : 2.76 : 5.40 : 8.93）に。
    // 楽器と音律が合っていることが、ガムランの響きの説明の 1 つ（Sethares、学ぶ 2 章・4 章）
    if (song.temperament?.region === "インドネシア") {
      const changed: string[] = [];
      for (const slot of ["lead", "arp"] as const) {
        if (instOverride[slot] || assignments[slot]) continue;
        instOverride[slot] = "bell";
        instSels[PITCHED.findIndex((p) => p.slot === slot)]?.set("bell");
        changed.push(slot === "lead" ? "メロディ" : "アルペジオ");
      }
      if (changed.length) {
        applyAssignments();
        log({
          section: song.section.kind,
          bars: song.section.bars,
          message: `音律 ${song.temperament.name}：${changed.join("と")}を棒の打楽器の音（倍音 1 : 2.76 : 5.40 : 8.93）に。ガムランは楽器の音色と音律が合っていると説明できる。`,
          by: "local",
        });
      }
    }
  },
);
const djSel = select(
  "DJ",
  [
    { value: "local", label: "ローカル DJ（自動）" },
    { value: "manual", label: "手動（セクションを繰り返す）" },
  ],
  djMode,
  (v) => (djMode = v as typeof djMode),
);
function slider(label: string, get: () => number, set: (v: number) => void) {
  const inp = h("input", { type: "range", min: "0", max: "1", step: "0.01", value: String(get()) });
  inp.addEventListener("input", () => set(Number(inp.value)));
  return { el: h("label", { class: "hl-field" }, label, inp), sync: () => (inp.value = String(get())) };
}
const energyS = slider("エネルギー", () => song.macro.energy, (v) => song.setMacro({ energy: v }));
const complexS = slider("複雑さ（生成元の多様さ）", () => song.macro.complexity, (v) => song.setMacro({ complexity: v }));
const tensionS = slider("緊張（調の外・七の和音）", () => song.macro.tension, (v) => song.setMacro({ tension: v }));
shell.toolbar.append(play.el, genreSel.el, scaleSel.el, temperamentSel.el, djSel.el, energyS.el, complexS.el, tensionS.el);
shell.toolbar.append(soundControls());

// ------------------------------------------------------------------ 楽器（内蔵のレシピ）
/** スロットごとの楽器の上書き（"" = ジャンルの既定、"-" = 内蔵の合成音） */
const instOverride: Partial<Record<Slot, string>> = {};
const PITCHED: { slot: Slot; label: string }[] = [
  { slot: "lead", label: "メロディ" },
  { slot: "arp", label: "アルペジオ" },
  { slot: "chord", label: "和音" },
  { slot: "bass", label: "ベース" },
];
const instSels = PITCHED.map(({ slot, label }) =>
  select(
    label,
    [
      { value: "", label: "ジャンルの既定" },
      { value: "-", label: slot === "chord" ? "合成器（加算合成）" : slot === "bass" ? "内蔵ベース" : "なし" },
      ...Object.entries(INSTRUMENTS).map(([id, r]) => ({ value: id, label: r.name })),
    ],
    "",
    (v) => {
      if (v) instOverride[slot] = v;
      else delete instOverride[slot];
      applyAssignments();
    },
  ),
);
shell.toolbar.append(...instSels.map((x) => x.el));
song.onGenreChange = () => applyAssignments();

// ------------------------------------------------------------------ layout
const cayleyPanel = h("section", { class: "hl-panel", style: "padding:0;overflow:hidden" });
const cayleyView = createCanvas(cayleyPanel, { aspect: 1, maxHeight: 560 });
const rhythmPanel = h("section", { class: "hl-panel" }, h("h2", {}, "リズム ＝ ユークリッド・リズムのネックレス（Z_n の回転）"));
const rhythmView = createCanvas(rhythmPanel, { aspect: 0.62, maxHeight: 380 });
const trackEditor = h("div", { class: "hl-readout", style: "font-size:12px" });
rhythmPanel.append(trackEditor);
shell.main.append(h("div", { class: "hl-grid2" }, cayleyPanel, rhythmPanel));

const melodyPanel = h(
  "section",
  { class: "hl-panel" },
  h("h2", {}, "旋律 ＝ モチーフ m にクラインの四元群 {e, I, R, RI} と音階上の移調 T_k を作用させて並べる"),
);
const melodyView = createCanvas(melodyPanel, { height: 190 });
melodyPanel.append(h("div", { class: "hl-note", style: "font-size:12px" }, "I（反転）= 基準音を軸に上下を鏡映、R（逆行）= 時間を反転、RI = 両方。どの 2 つを続けても 4 つのどれかになり（閉じている）、どれも 2 回で元に戻る。◯ = 強拍で和音の構成音に寄せた音。"));
const timelinePanel = h("section", { class: "hl-panel" }, h("h2", {}, "構成と和音"));
const timelineView = createCanvas(timelinePanel, { height: 140 });
shell.main.append(timelinePanel, melodyPanel);

const djPanel = h("section", { class: "hl-panel" }, h("h2", {}, "DJ のひとこと"));
const djLog = h("div", { class: "hl-note", style: "display:flex;flex-direction:column;gap:6px;max-height:220px;overflow:auto" });
const aiStatus = h("div", { class: "hl-note" });
const keyBox = h("div", { class: "hl-panel", style: "display:none;flex-direction:column;gap:8px;padding:10px" });
djPanel.append(djLog);

// ------------------------------------------------------------------ AI エージェント（指示したときだけ）
const agentPanel = h("section", { class: "hl-panel", style: "display:flex;flex-direction:column;gap:8px" }, h("h2", {}, `AI に指示する（音の設計は ${SOUND_MODEL}）`));
const cmdIn = h("input", {
  type: "text",
  placeholder: "例：ガムランっぽい金属のパーカッションを作って",
  style: "flex:1;min-width:240px;background:var(--bg-2);color:var(--text);border:1px solid var(--line);border-radius:8px;padding:9px;font:inherit;font-size:16px",
});
const sendBtn = h("button", { class: "hl-btn on", type: "button" }, "送る");
const redoBtn = h("button", { class: "hl-btn", type: "button", title: "キャッシュを使わずに AI に作り直してもらう" }, "AI で作り直す");
const usageEl = h("div", { class: "hl-note", style: "font-size:12px" });
const libList = h("div", { style: "display:flex;flex-direction:column;gap:6px" });
const EXAMPLES = [
  "ガムランっぽい金属のパーカッションを作って",
  "太くて暗いアシッドなベースにして",
  "ガラスのような和音の音色を作って",
  "次の 3 セクションでだんだん激しくして、最後にドロップ",
  "テクノにして、周期 ⟨T₄⟩ で 3 つの調を巡って",
];
const exBox = h(
  "div",
  { class: "hl-steps" },
  ...EXAMPLES.map((e) => {
    const b = h("button", { class: "hl-step", type: "button" }, e);
    b.addEventListener("click", () => (cmdIn.value = e));
    return b;
  }),
);
const clearBtn = h("button", { class: "hl-btn", type: "button" }, "指示のキャッシュを消す");
clearBtn.addEventListener("click", () => {
  clearCache();
  renderUsage();
});
agentPanel.append(h("div", { class: "hl-toolbar" }, cmdIn, sendBtn, redoBtn), exBox, aiStatus, keyBox, usageEl, h("h2", {}, "音ライブラリ（AI が設計した音のレシピ）"), libList, h("div", { class: "hl-toolbar" }, clearBtn));
const agent = new DjAgent(song, {
  assign: (slot, snd) => assignLibrary(slot, snd),
  assignInstrument: (slot, id) => {
    if (assignments[slot]) {
      delete assignments[slot];
      saveAssign();
    }
    instOverride[slot] = id;
    instSels[PITCHED.findIndex((p) => p.slot === slot)]?.set(id);
    applyAssignments();
  },
});

function renderUsage() {
  const t = agent.total;
  usageEl.textContent = `この画面で：AI の呼び出し ${t.calls} 回（入力 ${t.input.toLocaleString()} ／ 出力 ${t.output.toLocaleString()} トークン${t.calls && !t.input ? "：アーティファクトでは数を表示できません" : ""}）・キャッシュからの再生 ${t.cacheHits} 回・保存済みの指示 ${cacheSize()} 件・音 ${sounds().length} 個`;
}

async function sendCommand(force: boolean) {
  const text = cmdIn.value.trim();
  if (!text) return;
  sendBtn.setAttribute("disabled", "");
  redoBtn.setAttribute("disabled", "");
  aiStatus.textContent = force ? "🤖 AI に作り直してもらっています…" : "🤖 考えています…（同じ指示が保存されていればすぐ終わります）";
  try {
    const r = await agent.run(text, { force });
    const how = r.fromCache ? "💾 キャッシュから（AI は呼んでいません）" : r.usage ? `🤖 ${SOUND_MODEL}（入力 ${r.usage.input} ／ 出力 ${r.usage.output} トークン）` : `🤖 ${SOUND_MODEL}`;
    aiStatus.textContent = `${how}：${r.reply}`;
    log({ section: song.section.kind, bars: song.section.bars, message: `指示「${text}」→ ${r.reply}`, by: "ai" });
  } catch (e) {
    const err = e as { code?: string; message?: string };
    if (err.code === "unavailable") {
      showKeyBox();
      aiStatus.textContent = "AI を使うには Anthropic の API キーを入力してください（Claude のアーティファクト版ではキー不要）。";
    } else if (err.code === "invalid_key") {
      showKeyBox();
      aiStatus.textContent = `API キーが使えませんでした：${err.message ?? ""}`;
    } else if (err.code === "rate_limited") {
      aiStatus.textContent = "利用の上限に達しました。少し待ってから送ってください（音楽はそのまま続きます）。";
    } else {
      aiStatus.textContent = `うまくいきませんでした：${err.message ?? String(e)}（音楽はそのまま続きます）`;
    }
  } finally {
    sendBtn.removeAttribute("disabled");
    redoBtn.removeAttribute("disabled");
    renderUsage();
    renderLibrary();
  }
}
sendBtn.addEventListener("click", () => void sendCommand(false));
redoBtn.addEventListener("click", () => void sendCommand(true));
cmdIn.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.isComposing) void sendCommand(false);
});

/** 音ライブラリの音をスロットに割り当てる（合成して groove へ。割り当ては保存） */
function assignLibrary(slot: Slot, snd: LibrarySound | null) {
  for (const [k, id] of Object.entries(assignments)) if (k === slot) delete assignments[k];
  if (snd) {
    assignments[slot] = snd.id;
    touchSound(snd.id);
  }
  saveAssign();
  applyAssignments();
  renderSamples();
  renderLibrary();
}

function renderLibrary() {
  libList.replaceChildren(
    ...sounds()
      .slice()
      .reverse()
      .map((snd) => {
        const r = snd.recipe;
        const slot = Object.entries(assignments).find(([, id]) => id === snd.id)?.[0];
        const play = h("button", { class: "hl-btn", type: "button" }, "▶");
        play.addEventListener("click", async () => {
          await song.ctx.resume();
          const data = renderRecipe(r, song.ctx.sampleRate);
          const buf = song.ctx.createBuffer(1, data.length, song.ctx.sampleRate);
          buf.copyToChannel(data as Float32Array<ArrayBuffer>, 0);
          const node = song.ctx.createBufferSource();
          node.buffer = buf;
          node.connect(song.groove.output);
          node.start();
        });
        const use = h("button", { class: `hl-btn ${slot ? "on" : ""}`, type: "button" }, slot ? `${TRACK_LABEL[slot === "chord" ? "chords" : slot] ?? slot} で使用中` : `${TRACK_LABEL[r.slot === "chord" ? "chords" : r.slot] ?? r.slot} に使う`);
        use.addEventListener("click", () => assignLibrary(r.slot, slot ? null : snd));
        const copy = h("button", { class: "hl-btn", type: "button" }, "JSON をコピー");
        copy.addEventListener("click", () => void navigator.clipboard?.writeText(JSON.stringify(r)).catch(() => {}));
        const del = h("button", { class: "hl-btn", type: "button" }, "削除");
        del.addEventListener("click", () => {
          if (slot) assignLibrary(r.slot, null);
          removeSound(snd.id);
          renderLibrary();
          renderUsage();
        });
        const layers = r.layers.map((l) => (l.type === "partials" ? `部分音 ${l.partials.map((p) => p.ratio.toFixed(2)).join(":")}${l.fm ? " ＋FM" : ""}` : l.type === "wave" ? `${l.shape}${l.shape === "pulse" ? ` ${Math.round((l.duty ?? 0.5) * 100)}%` : ""}` : `ノイズ${l.filter ? `（${l.filter.type} ${Math.round(l.filter.hz)}Hz）` : ""}`)).join(" ／ ");
        return h(
          "div",
          { class: "hl-panel", style: "display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding:8px" },
          h("div", { style: "flex:1;min-width:200px" }, h("b", {}, r.name), h("div", { class: "hl-note", style: "font-size:12px" }, `${r.description ?? ""} ${layers}`)),
          play,
          use,
          copy,
          del,
        );
      }),
  );
  if (!sounds().length) libList.append(h("div", { class: "hl-note" }, "まだありません。上で「〜な音を作って」と頼むと、ここに保存されます（次からは AI を呼ばずに使えます）。"));
}
const genPanel = h("section", { class: "hl-panel" }, h("h2", {}, "生成元の重み（ケイリーグラフの辺）"));
const genBox = h("div", { style: "display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:6px" });
const cycleSel = select(
  "周期モード（語を繰り返す）",
  [
    { value: "", label: "なし（重みで選ぶ）" },
    { value: "T4", label: "⟨T₄⟩ 長三度×3" },
    { value: "T3", label: "⟨T₃⟩ 短三度×4" },
    { value: "T5", label: "⟨T₅⟩ 五度圏 12" },
    { value: "P,L", label: "P,L 交互（6）" },
    { value: "L,R", label: "L,R 交互（24）" },
    { value: "P,R", label: "P,R 交互（8）" },
  ],
  "",
  (v) => (song.cycle = v ? (v.split(",") as GeneratorId[]) : null),
);
genPanel.append(genBox, cycleSel.el);
shell.main.append(h("div", { class: "hl-grid2" }, djPanel, genPanel));

const samplerPanel = h("section", { class: "hl-panel" }, h("h2", {}, "サンプラー（iPad のマイク・音声ファイル）"));
shell.main.append(agentPanel, samplerPanel);

// ------------------------------------------------------------------ DJ
function log(d: Decision) {
  if (!d.message) return;
  const who = d.by === "ai" ? "🤖 AI" : "🎛 ローカル";
  const row = h("div", {}, h("b", {}, `${who} · ${SECTION_LABELS[d.section]} ${d.bars} 小節：`), d.message);
  djLog.prepend(row);
  while (djLog.children.length > 30) djLog.lastElementChild?.remove();
}
song.onDecision = (d) => {
  log(d);
  genreSel.set(song.g.id);
  energyS.sync();
  complexS.sync();
  tensionS.sync();
  cycleSel.set((song.cycle ? song.cycle.join(",") : "") as Parameters<typeof cycleSel.set>[0]);
  renderWeights();
  renderTracks();
};


// ------------------------------------------------------------------ API キー（GitHub Pages 版で AI DJ を使う）
function showKeyBox() {
  keyBox.style.display = "flex";
  const cur = apiKeySettings();
  const keyIn = h("input", { type: "password", placeholder: "sk-ant-...", autocomplete: "off", value: cur?.key ?? "", style: "flex:1;min-width:220px;background:var(--bg-2);color:var(--text);border:1px solid var(--line);border-radius:8px;padding:8px;font:inherit;font-size:16px" });
  const model = select(
    "モデル",
    API_MODELS.map((m) => ({ value: m.id, label: m.label })),
    (cur?.model ?? API_MODELS[0].id) as (typeof API_MODELS)[number]["id"],
    () => {},
  );
  const remember = h("input", { type: "checkbox" });
  const save = h("button", { class: "hl-btn on", type: "button" }, "使う");
  const forget = h("button", { class: "hl-btn", type: "button" }, "キーを消す");
  save.addEventListener("click", async () => {
    const key = keyIn.value.trim();
    if (!key) return;
    const modelId = (model.el.querySelector("select") as HTMLSelectElement).value;
    setApiKey({ key, model: modelId }, remember.checked);
    keyBox.style.display = "none";
    aiStatus.textContent = `API キーを設定しました（${modelId}）。指示を送ると AI エージェントが 1 回だけ動きます。`;
  });
  forget.addEventListener("click", () => {
    setApiKey(null);
    keyIn.value = "";
    aiStatus.textContent = "API キーを消しました。";
  });
  keyBox.replaceChildren(
    h("b", {}, "Anthropic API キー"),
    h("div", { class: "hl-toolbar" }, keyIn, model.el),
    h("label", { class: "hl-note", style: "display:flex;gap:6px;align-items:center" }, remember, "このブラウザに保存する（チェックしなければ、タブを閉じると消える）"),
    h("div", { class: "hl-toolbar" }, save, forget),
    h(
      "div",
      { class: "hl-note" },
      "キーはこのブラウザの中にだけ置き、api.anthropic.com へ直接送ります（このサイトのサーバーはありません）。料金はあなたの API アカウントにかかります（指示を送ったときだけ。同じ指示はキャッシュから再生して無料）。" +
        "ブラウザに置いたキーは、この端末を使える人やブラウザ拡張から読めるので、使用上限を設定した専用のキーをおすすめします。キーは console.anthropic.com で作れます。",
    ),
  );
}

// ------------------------------------------------------------------ generator weights UI
function renderWeights() {
  genBox.replaceChildren(
    ...GENERATOR_IDS.map((id) => {
      const info = GENERATORS[id];
      const inp = h("input", { type: "range", min: "0", max: "4", step: "0.1", value: String(song.weights[id] ?? 0) });
      inp.addEventListener("input", () => {
        song.weightsOverride = { ...song.weights, [id]: Number(inp.value) };
        song.weights = { ...song.weightsOverride };
      });
      const order = info.order ? `位数 ${info.order}` : "機能";
      return h("label", { class: "hl-field", title: info.description }, h("span", { style: `color:${GEN_COLORS[id]}` }, `${info.label}（${order}）`), inp);
    }),
  );
}

// ------------------------------------------------------------------ track editor
function renderTracks() {
  trackEditor.replaceChildren();
  for (const [k, t] of Object.entries(song.tracks)) {
    const desc = t.hits ? `打点 {${t.hits.join(",")}} / ${t.n}` : `E(${t.k},${t.n})  回転 ${t.rot ?? 0}`;
    const btn = (label: string, title: string, f: () => void) => {
      const b = h("button", { class: "hl-btn", type: "button", title, style: "padding:2px 8px;font-size:12px" }, label);
      b.addEventListener("click", () => {
        f();
        renderTracks();
      });
      return b;
    };
    trackEditor.append(
      h(
        "div",
        { style: "display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin:2px 0" },
        h("span", { style: "min-width:6em" }, TRACK_LABEL[k] ?? k),
        h("span", { style: "min-width:11em" }, desc),
        btn("k−", "打点を 1 つ減らす（ユークリッド・リズムに戻す）", () => editTrack(k, "k", -1)),
        btn("k＋", "打点を 1 つ増やす（ユークリッド・リズムに戻す）", () => editTrack(k, "k", 1)),
        btn("↻", "Z_n の回転（1 ステップ遅らせる）", () => editTrack(k, "rot", 1)),
      ),
    );
  }
  trackEditor.append(h("div", { class: "hl-note", style: "margin-top:4px" }, "ネックレスの点をタップすると打点を足し引きできる。中心のタップは回転。"));
}

/** トラックの編集：k の増減は最も均等な配置（ユークリッド・リズム）に戻す。回転は Z_n の作用 */
function editTrack(k: string, what: "k" | "rot" | "toggle", arg: number) {
  const t = song.tracks[k];
  if (!t) return;
  const pattern = t.hits ? Array.from({ length: t.n }, (_, j) => t.hits!.includes(j)) : euclid(t.k ?? 0, t.n, t.rot ?? 0);
  let next: typeof t;
  if (what === "k") {
    const kk = Math.max(0, Math.min(t.n, pattern.filter(Boolean).length + arg));
    next = { ...t, k: kk, rot: t.rot ?? 0, hits: undefined };
  } else if (what === "rot") {
    if (t.hits) next = { ...t, hits: t.hits.map((j) => (j + arg) % t.n).sort((a, b) => a - b) };
    else next = { ...t, rot: ((t.rot ?? 0) + arg) % t.n };
  } else {
    pattern[arg] = !pattern[arg];
    next = { ...t, hits: pattern.map((on, j) => (on ? j : -1)).filter((j) => j >= 0) };
  }
  song.tracks[k] = next;
}

rhythmView.canvas.addEventListener("pointerdown", (ev) => {
  const r = rhythmView.canvas.getBoundingClientRect();
  const px = ev.clientX - r.left;
  const py = ev.clientY - r.top;
  for (const c of necklaceLayout()) {
    const d = Math.hypot(px - c.cx, py - c.cy);
    if (d < c.R * 0.45) {
      editTrack(c.k, "rot", 1);
      renderTracks();
      return;
    }
    if (Math.abs(d - c.R) < 16) {
      const a = Math.atan2(py - c.cy, px - c.cx) + Math.PI / 2;
      const j = Math.round((((a / (2 * Math.PI)) % 1) + 1) % 1 * c.n) % c.n;
      editTrack(c.k, "toggle", j);
      renderTracks();
      return;
    }
  }
});

function necklaceLayout() {
  const { width: W, height: H } = rhythmView;
  const keys = Object.keys(song.tracks);
  const cols = Math.min(keys.length, 4) || 1;
  const rows = Math.ceil(keys.length / cols) || 1;
  const cw = W / cols;
  const ch = H / rows;
  return keys.map((k, i) => ({ k, n: song.tracks[k]!.n, cx: (i % cols) * cw + cw / 2, cy: Math.floor(i / cols) * ch + ch / 2 + 6, R: Math.min(cw, ch) * 0.34 }));
}

const TRACK_LABEL: Record<string, string> = { kick: "キック", snare: "スネア", clap: "クラップ", hatC: "ハット", hatO: "オープン", perc: "パーカス", bass: "ベース", chords: "和音", arp: "アルペジオ", lead: "メロディ" };
const GEN_COLORS: Record<GeneratorId, string> = {
  T5: "#f5c46b", T7: "#e8a54b", T2: "#9fd27a", T10: "#6fbf73", T3: "#7fb4ff", T9: "#5c8fe0", T4: "#c49bff", T8: "#9a6be0",
  P: "#ff7a85", L: "#7be0d0", R: "#ffb070", F: "#aab2c5",
};

// ------------------------------------------------------------------ sampler UI
let samples: SampleInfo[] = [];
const SLOTS: { value: string; label: string }[] = [
  { value: "", label: "割り当てなし" },
  { value: "kick", label: "キック" },
  { value: "snare", label: "スネア" },
  { value: "clap", label: "クラップ" },
  { value: "hatC", label: "ハイハット" },
  { value: "hatO", label: "オープンハット" },
  { value: "perc", label: "パーカッション" },
  { value: "bass", label: "ベース（音程つき）" },
  { value: "chord", label: "和音（音程つき）" },
  { value: "lead", label: "メロディ（音程つき）" },
  { value: "arp", label: "アルペジオ（音程つき）" },
];
const recBtn = h("button", { class: "hl-btn", type: "button" }, "● 録音（最大 5 秒）");
const fileIn = h("input", { type: "file", accept: "audio/*", style: "display:none" });
const fileBtn = h("button", { class: "hl-btn", type: "button" }, "ファイルから読み込む");
const meter = h("div", { style: "height:6px;background:var(--line);border-radius:3px;overflow:hidden;width:160px" }, h("div", { style: "height:100%;width:0;background:var(--bad)" }));
const sampleList = h("div", { style: "display:flex;flex-direction:column;gap:8px" });
const PAGES_URL = "https://k-ohki.github.io/harmonia-lab/dj/";
const micHelp = h(
  "div",
  { class: "hl-note", style: "display:none;border:1px solid var(--line);border-radius:10px;padding:10px" },
  h("b", {}, "この画面ではマイクが使えません。"),
  " Claude のアーティファクトは安全のためマイクを使えない枠の中で動いています。録音した音を使うには：",
  h("br"),
  "① iPad の「ボイスメモ」などで録音し、「ファイル」に保存してから「ファイルから読み込む」で取り込む",
  h("br"),
  "② マイクが使える GitHub Pages 版で録音する：",
  h("a", { href: PAGES_URL, target: "_blank", rel: "noopener" }, PAGES_URL),
  "（録音した音はそのブラウザの中に保存されます）",
);
function disableRecording() {
  recBtn.setAttribute("disabled", "");
  recBtn.textContent = "● 録音（この画面では使えません）";
  recBtn.title = "アーティファクトの中ではマイクが使えません";
}
/** マイクが使えない枠（アーティファクトなど）かを、権限ポリシーで判定する（判定できないブラウザでは押したときに判定） */
function micBlockedByPolicy(): boolean {
  const d = document as Document & { permissionsPolicy?: { allowsFeature(f: string): boolean }; featurePolicy?: { allowsFeature(f: string): boolean } };
  const pol = d.permissionsPolicy ?? d.featurePolicy;
  try {
    return pol ? !pol.allowsFeature("microphone") : false;
  } catch {
    return false;
  }
}
samplerPanel.append(
  h("div", { class: "hl-toolbar" }, recBtn, fileBtn, fileIn, meter),
  micHelp,
  h(
    "div",
    { class: "hl-note" },
    "数秒の音を録ると、基本周波数（音の高さ）と部分音を自動で解析する。音程のある音はベースや和音として音階どおりに鳴らせ（再生速度 = 目標周波数 ÷ 基本周波数）、音程の無い音は打楽器に向く。「この音色で和音」を押すと、測った部分音の並びで和音を加算合成する。",
  ),
  sampleList,
);
fileBtn.addEventListener("click", () => fileIn.click());
fileIn.addEventListener("change", async () => {
  const f = fileIn.files?.[0];
  if (!f) return;
  try {
    addSample(await importSampleFile(song.ctx, f));
  } catch (e) {
    alertNote(`読み込めませんでした：${(e as Error).message}`);
  }
  fileIn.value = "";
});
let recording: Awaited<ReturnType<typeof recordSample>> | null = null;
recBtn.addEventListener("click", async () => {
  if (recording) {
    recording.stop();
    return;
  }
  try {
    await song.ctx.resume();
    recording = await recordSample(song.ctx, 5, `録音 ${samples.length + 1}`);
    recBtn.textContent = "■ 停止";
    const bar = meter.firstElementChild as HTMLElement;
    const t = window.setInterval(() => recording && (bar.style.width = `${Math.min(100, recording.level() * 130)}%`), 50);
    const s = await recording.done;
    window.clearInterval(t);
    bar.style.width = "0";
    addSample(s);
  } catch (e) {
    const name = (e as { name?: string }).name;
    if (name === "NotAllowedError" || name === "SecurityError") {
      disableRecording();
      micHelp.style.display = "block";
    } else alertNote(`録音できませんでした：${(e as Error).message}`);
  } finally {
    recording = null;
    recBtn.textContent = "● 録音（最大 5 秒）";
  }
});

function alertNote(msg: string) {
  sampleList.prepend(h("div", { class: "hl-note", style: "color:var(--bad)" }, msg));
}

function addSample(s: SampleInfo) {
  if (!s.data.length) return alertNote("音が小さすぎて切り出せませんでした");
  samples.push(s);
  void saveSample(s);
  renderSamples();
}

const assignments: Record<string, string> = (() => {
  try {
    return JSON.parse(localStorage.getItem("harmonia-lab:dj-assign") ?? "{}") as Record<string, string>;
  } catch {
    return {};
  }
})();
function saveAssign() {
  try {
    localStorage.setItem("harmonia-lab:dj-assign", JSON.stringify(assignments));
  } catch {
    /* 無視 */
  }
}
let timbreSample: string | null = null;

function renderSamples() {
  sampleList.querySelectorAll(".smp").forEach((e) => e.remove());
  for (const s of samples) {
    const slot = Object.entries(assignments).find(([, id]) => id === s.id)?.[0] ?? "";
    const sel = select("割り当て", SLOTS, slot, (v) => {
      for (const [k, id] of Object.entries(assignments)) if (id === s.id) delete assignments[k];
      for (const k of Object.keys(assignments)) if (k === v) delete assignments[k];
      if (v) assignments[v] = s.id;
      saveAssign();
      applyAssignments();
      renderSamples();
    });
    const pitch = s.f0 ? `${s.f0.toFixed(1)} Hz ≈ ${midiName(Math.round(69 + 12 * Math.log2(s.f0 / 440)))}（明瞭度 ${s.clarity.toFixed(2)}）` : "音程なし（打楽器向き）";
    const partials = s.partials.map((p) => p.ratio.toFixed(2)).join(" : ");
    const preview = h("button", { class: "hl-btn", type: "button" }, "▶ 試聴");
    preview.addEventListener("click", async () => {
      await song.ctx.resume();
      const node = song.ctx.createBufferSource();
      const buf = song.ctx.createBuffer(1, s.data.length, s.sampleRate);
      buf.copyToChannel(s.data as Float32Array<ArrayBuffer>, 0);
      node.buffer = buf;
      node.connect(song.groove.output);
      node.start();
    });
    const tBtn = h("button", { class: `hl-btn ${timbreSample === s.id ? "on" : ""}`, type: "button" }, "この音色で和音");
    tBtn.addEventListener("click", () => {
      timbreSample = timbreSample === s.id ? null : s.id;
      song.synth.setCustomTimbre(timbreSample ? sampleTimbre(s) : null);
      renderSamples();
    });
    const del = h("button", { class: "hl-btn", type: "button" }, "削除");
    del.addEventListener("click", () => {
      samples = samples.filter((x) => x.id !== s.id);
      for (const [k, id] of Object.entries(assignments)) if (id === s.id) delete assignments[k];
      saveAssign();
      applyAssignments();
      void deleteSample(s.id);
      renderSamples();
    });
    const mini = createMiniPartials(s);
    sampleList.append(
      h(
        "div",
        { class: "smp hl-panel", style: "display:flex;gap:12px;align-items:center;flex-wrap:wrap;padding:8px" },
        h("div", { style: "min-width:180px" }, h("b", {}, s.name), h("div", { class: "hl-readout", style: "font-size:12px" }, `${(s.data.length / s.sampleRate).toFixed(2)} 秒  ${pitch}\n部分音 ${partials}`)),
        mini,
        sel.el,
        preview,
        tBtn,
        del,
      ),
    );
  }
}

function createMiniPartials(s: SampleInfo): HTMLCanvasElement {
  const c = h("canvas", { width: "160", height: "40", style: "width:160px;height:40px" });
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#0b0d12";
  ctx.fillRect(0, 0, 160, 40);
  const maxR = Math.max(8, ...s.partials.map((p) => p.ratio));
  for (let r = 1; r <= maxR; r++) {
    ctx.fillStyle = "rgba(255,255,255,0.08)";
    ctx.fillRect((r / maxR) * 150 + 4, 0, 1, 40);
  }
  for (const p of s.partials) {
    ctx.fillStyle = Math.abs(p.ratio - Math.round(p.ratio)) < 0.04 ? "#7be0b0" : "#ff8f7a";
    ctx.fillRect((p.ratio / maxR) * 150 + 3, 40 - p.amp * 36, 3, p.amp * 36);
  }
  c.title = "緑 = 整数倍音、赤 = 整数でない部分音";
  return c;
}

/** 内蔵楽器の波形（楽器 id ごとに 1 回だけ合成） */
const instCache = new Map<string, { data: Float32Array; f0: number | null; loop: { start: number; end: number } | null }>();
function instrumentData(id: string) {
  let c = instCache.get(id);
  if (!c) {
    const r = INSTRUMENTS[id]!;
    c = { data: renderRecipe(r, song.ctx.sampleRate), f0: isPitchedSlot(r.slot) ? r.baseHz : null, loop: sustainLoop(r) };
    instCache.set(id, c);
  }
  return c;
}

/** 優先順：録音・AI の音の割り当て ＞ 楽器の選択 ＞ ジャンルの既定の楽器 ＞ 内蔵の音 */
function applyAssignments() {
  for (const slot of ["kick", "snare", "clap", "hatC", "hatO", "perc", "bass", "chord", "lead", "arp"] as Slot[]) {
    const id = assignments[slot];
    const snd = id ? sounds().find((x) => x.id === id) : undefined;
    const sample = id ? samples.find((x) => x.id === id) : undefined;
    const inst = instOverride[slot] ?? song.g.sounds?.[slot];
    if (snd) {
      // AI のレシピ：ここで合成（数百ミリ秒の計算だけで、AI は呼ばない）
      const data = renderRecipe(snd.recipe, song.ctx.sampleRate);
      song.groove.assignData(slot, data, song.ctx.sampleRate, isPitchedSlot(snd.recipe.slot) ? snd.recipe.baseHz : null, sustainLoop(snd.recipe));
    } else if (sample) song.groove.assign(slot, sample);
    else if (inst && inst !== "-" && INSTRUMENTS[inst]) {
      const c = instrumentData(inst);
      song.groove.assignData(slot, c.data, song.ctx.sampleRate, c.f0, c.loop, INSTRUMENTS[inst]!.sustain ? 0.25 : 0.04);
    } else song.groove.unassign(slot);
  }
  if (song.synthFailed) song.groove.useBuiltinChordSample();
}

if (micBlockedByPolicy() || !navigator.mediaDevices?.getUserMedia) {
  disableRecording();
  micHelp.style.display = "block";
}

void loadSamples().then((s) => {
  samples = s;
  applyAssignments();
  renderSamples();
});

// ------------------------------------------------------------------ drawing
const triads = allTriads();
function cayleyPos(name: string, W: number, H: number): [number, number] {
  const t = triads.find((x) => x.name === name);
  if (!t) return [W / 2, H / 2];
  const isMaj = t.quality.id === "maj";
  const rootForAngle = isMaj ? t.root : mod12(t.root + 3); // 短三和音は平行調（相対長調）の位置へ
  const a = -Math.PI / 2 + (chromaticToFifths(rootForAngle) * Math.PI) / 6 + (isMaj ? 0 : Math.PI / 12);
  const R = Math.min(W, H) * (isMaj ? 0.36 : 0.23);
  return [W / 2 + R * Math.cos(a), H * 0.47 + R * Math.sin(a)];
}

loop((t) => {
  const now = song.ctx.currentTime - (song.ctx.outputLatency || 0);
  const pos = song.transport.position(now);
  const ev = song.chordAt(now);
  drawCayley(ev?.triad.name ?? null);
  drawRhythm(pos?.bar ?? 0, pos?.step ?? -1);
  drawTimeline(pos?.bar ?? 0, pos?.step ?? 0);
  drawMelody(pos?.bar ?? 0, pos?.step ?? 0);
  void t;
});

function drawCayley(current: string | null) {
  const { ctx, width: W, height: H } = cayleyView;
  ctx.fillStyle = "#0b0d12";
  ctx.fillRect(0, 0, W, H);
  // 辺：重みのある生成元だけ
  const gens = GENERATOR_IDS.filter((g) => g !== "F" && (song.weights[g] ?? 0) > 0.05);
  for (const g of gens) {
    const w = song.weights[g] ?? 0;
    ctx.strokeStyle = GEN_COLORS[g];
    ctx.globalAlpha = Math.min(0.35, 0.06 + 0.06 * w);
    ctx.lineWidth = 1;
    for (const tr of triads) {
      const to = applyGenerator(tr, g, song.key);
      const [x1, y1] = cayleyPos(tr.name, W, H);
      const [x2, y2] = cayleyPos(to.name, W, H);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.quadraticCurveTo(W / 2 + (x1 + x2 - W) * 0.3, H / 2 + (y1 + y2 - H) * 0.3, x2, y2);
      ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;
  // 経路
  const evs = song.chordEvents.slice(-10);
  for (let i = 1; i < evs.length; i++) {
    const a = evs[i - 1]!;
    const b = evs[i]!;
    const [x1, y1] = cayleyPos(a.triad.name, W, H);
    const [x2, y2] = cayleyPos(b.triad.name, W, H);
    ctx.strokeStyle = b.gen ? GEN_COLORS[b.gen] : "#fff";
    ctx.globalAlpha = 0.25 + 0.75 * (i / evs.length);
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    if (b.gen) {
      ctx.fillStyle = GEN_COLORS[b.gen];
      ctx.font = "600 11px monospace";
      ctx.fillText(b.gen, (x1 + x2) / 2 + 4, (y1 + y2) / 2 - 4);
    }
  }
  ctx.globalAlpha = 1;
  // 節点
  for (const tr of triads) {
    const [x, y] = cayleyPos(tr.name, W, H);
    const on = tr.name === current;
    const inKey = isDiatonic(tr.root, tr.quality.id);
    ctx.beginPath();
    ctx.arc(x, y, on ? 17 : 12, 0, Math.PI * 2);
    ctx.fillStyle = on ? pcColor(tr.root, 1) : inKey ? pcColor(tr.root, 0.28) : "#151925";
    ctx.fill();
    ctx.strokeStyle = on ? "#fff" : pcColor(tr.root, 0.6);
    ctx.lineWidth = on ? 2 : 1;
    ctx.stroke();
    ctx.fillStyle = on ? "#10131a" : "rgba(232,235,242,0.9)";
    ctx.font = `${on ? 700 : 500} ${tr.quality.id === "maj" ? 12 : 10}px system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(tr.name, x, y + 0.5);
  }
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "rgba(232,235,242,0.95)";
  ctx.font = "700 16px system-ui, sans-serif";
  ctx.fillText(`ケイリーグラフ（調 ${pcName(song.key, true)}）`, 12, 22);
  ctx.font = "11px monospace";
  ctx.fillStyle = "rgba(139,147,167,0.9)";
  ctx.fillText(song.cycle ? `周期モード：⟨${song.cycle.join(",")}⟩` : "外周 = 長三和音（五度圏順）、内周 = 短三和音", 12, 40);
  // 凡例（重みの大きい順に 4 つまで）
  const top = gens.slice().sort((a, b) => (song.weights[b] ?? 0) - (song.weights[a] ?? 0)).slice(0, 4);
  let y = H - 10;
  for (const g of top.reverse()) {
    ctx.fillStyle = GEN_COLORS[g];
    ctx.fillText(`${g}  ${GENERATORS[g].description}`, 12, y);
    y -= 14;
  }
}

function isDiatonic(root: number, q: string): boolean {
  const deg = [0, 2, 4, 5, 7, 9, 11].indexOf(mod12(root - song.key));
  return deg >= 0 && ["maj", "min", "min", "maj", "maj", "min", "dim"][deg] === q;
}

function drawRhythm(bar: number, step: number) {
  const { ctx, width: W, height: H } = rhythmView;
  ctx.clearRect(0, 0, W, H);
  void W;
  void H;
  const spb = song.transport.stepsPerBar;
  necklaceLayout().forEach(({ k, cx, cy, R }) => {
    const t = song.tracks[k]!;
    const p = t.hits ? Array.from({ length: t.n }, (_, j) => t.hits!.includes(j)) : euclid(t.k ?? 0, t.n, t.rot ?? 0);
    const idx = step >= 0 ? (bar * spb + step) % t.n : -1;
    ctx.strokeStyle = "rgba(255,255,255,0.12)";
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.stroke();
    // 打点を結ぶ多角形
    const pts = p.map((on, j) => (on ? j : -1)).filter((j) => j >= 0);
    if (pts.length > 1) {
      ctx.beginPath();
      pts.forEach((j, m) => {
        const a = -Math.PI / 2 + (2 * Math.PI * j) / t.n;
        const x = cx + R * Math.cos(a);
        const y = cy + R * Math.sin(a);
        if (m) ctx.lineTo(x, y);
        else ctx.moveTo(x, y);
      });
      ctx.closePath();
      ctx.fillStyle = "rgba(245,196,107,0.08)";
      ctx.fill();
      ctx.strokeStyle = "rgba(245,196,107,0.4)";
      ctx.stroke();
    }
    p.forEach((on, j) => {
      const a = -Math.PI / 2 + (2 * Math.PI * j) / t.n;
      const x = cx + R * Math.cos(a);
      const y = cy + R * Math.sin(a);
      const cur = j === idx;
      ctx.beginPath();
      ctx.arc(x, y, on ? (cur ? 6 : 4) : 2, 0, Math.PI * 2);
      ctx.fillStyle = on ? (cur ? "#fff" : "rgba(245,196,107,0.95)") : cur ? "rgba(255,255,255,0.6)" : "rgba(255,255,255,0.2)";
      ctx.fill();
    });
    ctx.fillStyle = "rgba(232,235,242,0.85)";
    ctx.font = "11px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(TRACK_LABEL[k] ?? k, cx, cy - R - 8);
    ctx.font = "10px monospace";
    ctx.fillStyle = "rgba(139,147,167,0.9)";
    ctx.fillText(t.hits ? `{${t.hits.join(",")}}/${t.n}` : `E(${t.k},${t.n})+${t.rot ?? 0}`, cx, cy + 3);
  });
  ctx.textAlign = "left";
}

function drawTimeline(bar: number, step: number) {
  const { ctx, width: W, height: H } = timelineView;
  ctx.clearRect(0, 0, W, H);
  const s = song.section;
  const spb = song.transport.stepsPerBar;
  const barsShown = Math.max(16, s.bars);
  const x0 = 10;
  const bw = (W - 20) / barsShown;
  const COLORS: Record<string, string> = { intro: "#7fb4ff", build: "#f5c46b", drop: "#ff7a85", break: "#7be0b0", outro: "#aab2c5", verse: "#7fb4ff", pre: "#f5c46b", chorus: "#ff7a85", interlude: "#7be0b0", drift: "#b89cff" };
  ctx.fillStyle = COLORS[s.kind] + "33";
  ctx.fillRect(x0, 8, s.bars * bw, 26);
  ctx.fillStyle = COLORS[s.kind]!;
  ctx.font = "700 13px system-ui, sans-serif";
  ctx.fillText(`${SECTION_LABELS[s.kind]}（${s.bars} 小節）  ${song.g.name}  ${Math.round(song.transport.bpm)} BPM  調 ${pcName(song.key, true)}`, x0 + 6, 26);
  const rel = bar - s.startBar + Math.max(0, step) / spb;
  ctx.fillStyle = "#fff";
  ctx.fillRect(x0 + Math.min(rel, s.bars) * bw, 6, 2, 30);
  for (let b = 0; b <= barsShown; b++) {
    ctx.fillStyle = b % 4 === 0 ? "rgba(255,255,255,0.25)" : "rgba(255,255,255,0.08)";
    ctx.fillRect(x0 + b * bw, 38, 1, 6);
  }
  // 最近の和音（12 音以外の音律ではドローン）
  const evs = song.droneMode ? [] : song.chordEvents.slice(-12);
  const cw = (W - 20) / 12;
  if (song.droneMode) {
    ctx.fillStyle = pcColor(song.key, 0.5);
    ctx.fillRect(x0, 54, W - 20, 30);
    ctx.fillStyle = "#10131a";
    ctx.font = "700 12px system-ui, sans-serif";
    ctx.fillText(`ドローン：${pcName(song.key, true)} と 3:2 に最も近い音（${song.temperament!.name}）。和音の進行は鳴らさない`, x0 + 6, 74);
  }
  evs.forEach((e, i) => {
    const x = x0 + i * cw;
    ctx.fillStyle = pcColor(e.chord.root, i === evs.length - 1 ? 0.9 : 0.35);
    ctx.fillRect(x, 54, cw - 4, 30);
    ctx.fillStyle = "#10131a";
    ctx.font = "700 12px system-ui, sans-serif";
    ctx.fillText(e.chord.name, x + 5, 74);
    if (e.gen) {
      ctx.fillStyle = GEN_COLORS[e.gen];
      ctx.font = "10px monospace";
      ctx.fillText(`←${e.gen}`, x + 2, 98);
    }
  });
  ctx.fillStyle = "rgba(139,147,167,0.9)";
  ctx.font = "11px system-ui, sans-serif";
  ctx.fillText("和音の下の記号 = その和音に来るのに使った生成元（定番の進行のときは無し）", x0, H - 4);
  ctx.fillStyle = "rgba(232,235,242,0.85)";
  ctx.font = "11px system-ui, sans-serif";
  ctx.fillText(song.phraseInfo, x0, H - 22, W - 20);
}

renderWeights();
renderTracks();
void song.init();
void (async () => {
  if (await inArtifact()) aiStatus.textContent = "AI エージェント（Claude）が使えます。指示を送ったときだけ動き、あとはローカル DJ が続けます。";
  else if (apiKeySettings()) aiStatus.textContent = "保存済みの API キーで AI エージェントを使えます。指示を送ったときだけ動きます。";
  else aiStatus.textContent = "指示を送ると AI エージェントが 1 回だけ動きます（GitHub Pages 版では Anthropic の API キーが必要。保存済みの指示はキー無しでも再生できます）。";
  renderUsage();
  renderLibrary();
})();
(globalThis as Record<string, unknown>).__harmoniaDj = song;

function drawMelody(bar: number, step: number) {
  const { ctx, width: W, height: H } = melodyView;
  ctx.clearRect(0, 0, W, H);
  const v = song.view;
  const spb = song.transport.stepsPerBar;
  const total = 8 * spb;
  const x0 = 10;
  const top = 22;
  const bottom = H - 28;
  const sx = (W - 20) / total;
  ctx.font = "11px system-ui, sans-serif";
  // 小節と和音
  v.chords.forEach((c, b) => {
    ctx.fillStyle = pcColor(c.root, 0.12);
    ctx.fillRect(x0 + b * spb * sx, top, spb * sx - 2, bottom - top);
    ctx.fillStyle = pcColor(c.root, 0.9);
    ctx.fillText(c.name, x0 + b * spb * sx + 3, H - 12);
  });
  if (!v.notes.length) {
    ctx.fillStyle = "rgba(139,147,167,0.9)";
    ctx.fillText(song.g.melody ? "このセクションでは旋律を休む" : "このジャンルには旋律がない（歌もの・ヒーリング・オルゴール・ファミコンで鳴る）", x0 + 6, top + 20);
  } else {
    const lo = Math.min(...v.notes.map((n) => n.midi)) - 2;
    const hi = Math.max(...v.notes.map((n) => n.midi)) + 2;
    const y = (m: number) => bottom - ((m - lo) / (hi - lo)) * (bottom - top);
    const rowH = Math.max(3, (bottom - top) / (hi - lo) - 1);
    // モチーフの区切りと変形のラベル
    const slot = spb / v.perBar;
    for (let i = 0; i < 8 * v.perBar; i++) {
      const [t, k] = v.plan[i % v.plan.length] ?? ["e", 0];
      const x = x0 + i * slot * sx;
      ctx.fillStyle = "rgba(255,255,255,0.15)";
      ctx.fillRect(x, top - 4, 1, bottom - top + 4);
      ctx.fillStyle = t === "e" ? "#aab2c5" : t === "I" ? "#7be0d0" : t === "R" ? "#ffb070" : "#ff7a85";
      ctx.fillText(`${k ? `T${k}·` : ""}${t === "e" ? "" : `${t}·`}m`, x + 3, top - 8);
    }
    for (const n of v.notes) {
      const x = x0 + n.step * sx;
      const pc = mod12(n.midi);
      ctx.fillStyle = pcColor(pc, 0.85);
      ctx.fillRect(x, y(n.midi) - rowH / 2, Math.max(2, n.dur * sx - 2), rowH);
      const strong = (n.step % spb) % (spb / 2) === 0;
      const chord = v.chords[Math.floor(n.step / spb)];
      if (strong && chord?.pcs.includes(pc)) {
        ctx.strokeStyle = "#fff";
        ctx.beginPath();
        ctx.arc(x + 3, y(n.midi), rowH / 2 + 3, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  }
  const rel = (bar - v.startBar) * spb + Math.max(0, step);
  if (song.playing && rel >= 0 && rel < total) {
    ctx.fillStyle = "#fff";
    ctx.fillRect(x0 + rel * sx, top, 2, bottom - top);
  }
  if (v.motif) {
    ctx.fillStyle = "rgba(232,235,242,0.85)";
    ctx.textAlign = "right";
    ctx.fillText(`m = [${v.motif.degrees.join(", ")}]（音階上の度数）`, W - 10, H - 12);
    ctx.textAlign = "left";
  }
}
