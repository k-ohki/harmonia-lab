/**
 * 章ページの共通テンプレート：問い → 地図 → 触る → 答え合わせ → 深掘り。
 * 操作は 1 章 1 つ（「触る」の選択肢）に絞り、多機能な画面は深掘りのアプリに回す。
 */
import { CHAPTERS, type ChapterMeta, LAYERS, toolName } from "./chapters.ts";
import { h } from "./index.ts";

/** 予想問題：▶ で聴く前に選ばせる */
export interface Quiz {
  q: string;
  options: string[];
  correct: number;
  /** 選んだ後に出す一言 */
  why: string;
}

export interface LessonView {
  root: HTMLElement;
  /** 地図（可視化）を置くパネル */
  map: HTMLElement;
  /** 選択肢（触る）を置く場所 */
  touch: HTMLElement;
  /** 章の内容を差し替える */
  show(meta: ChapterMeta, body: { lead: string; touchLabel: string; answer: string; mapCaption: string; quiz?: Quiz }): void;
  /** 前後の章へ移動するときに呼ばれる */
  onNavigate?: (id: string) => void;
}

export function layerLabel(meta: ChapterMeta): string {
  if (meta.layer === "finale") return "終章";
  const l = LAYERS.find((x) => x.id === meta.layer)!;
  return `${l.name}の層 — ${l.question}`;
}

export function lessonLayout(parent: HTMLElement): LessonView {
  const kicker = h("div", { class: "hl-lesson-kicker" });
  const title = h("h2", { class: "hl-lesson-title" });
  const math = h("div", { class: "hl-math hl-lesson-math" });
  const qText = h("div", { class: "hl-lesson-q" });
  const lead = h("div", { class: "hl-note hl-lesson-lead" });
  const quizBox = h("div", { class: "hl-quiz" });
  const question = h("section", { class: "hl-panel hl-lesson-question" }, h("div", { class: "hl-lesson-label" }, "問い"), qText, lead, quizBox);

  const map = h("section", { class: "hl-panel" });
  const mapCaption = h("div", { class: "hl-note hl-lesson-caption" });

  const touchLabel = h("div", { class: "hl-lesson-label" });
  const touch = h("div", { class: "hl-steps" });
  const touchPanel = h("section", { class: "hl-panel" }, touchLabel, touch);

  const answerBody = h("div", { class: "hl-note hl-lesson-answer" });
  const answer = h("details", { class: "hl-panel hl-lesson-details" }, h("summary", {}, "答え合わせ（予想してから開く）"), answerBody);

  const deep = h("div", { class: "hl-steps" });
  const deepPanel = h("section", { class: "hl-panel" }, h("div", { class: "hl-lesson-label" }, "深掘り"), deep);

  const prev = h("button", { class: "hl-btn", type: "button" });
  const next = h("button", { class: "hl-btn hl-lesson-next", type: "button" });
  const pager = h("nav", { class: "hl-lesson-pager" }, prev, next);

  const head = h("div", {}, kicker, title, math);
  const root = h("div", { class: "hl-lesson" }, head, question, map, mapCaption, touchPanel, answer, deepPanel, pager);
  parent.append(root);

  const ready = CHAPTERS.filter((c) => c.ready && c.layer !== "finale");
  const view: LessonView = {
    root,
    map,
    touch,
    show(meta, body) {
      kicker.textContent = `${meta.no === "序" ? "序章" : `第 ${meta.no} 章`}　${layerLabel(meta)}`;
      title.textContent = meta.title;
      math.textContent = meta.math;
      qText.textContent = meta.question;
      lead.innerHTML = body.lead;
      mapCaption.innerHTML = body.mapCaption;
      touchLabel.textContent = body.touchLabel;
      answerBody.innerHTML = body.answer;
      renderQuiz(quizBox, body.quiz);
      answer.open = false;
      deep.replaceChildren(...meta.tools.map((id) => h("a", { class: "hl-btn", href: `../${id}/` }, toolName(id))));
      const i = ready.findIndex((c) => c.id === meta.id);
      const p = ready[i - 1];
      const n = ready[i + 1];
      prev.hidden = !p;
      if (p) {
        prev.textContent = `← ${p.no === "序" ? "序章" : `${p.no} 章`} ${p.title}`;
        prev.onclick = () => view.onNavigate?.(p.id);
      }
      if (n) {
        next.innerHTML = "";
        next.append(h("span", { class: "hl-lesson-next-q" }, `次の問い：${n.question}`), h("span", {}, `${n.no} 章 ${n.title} →`));
        next.onclick = () => view.onNavigate?.(n.id);
      } else {
        next.innerHTML = "";
        next.append(h("span", { class: "hl-lesson-next-q" }, "最後に：選んだ素材と文法で曲を作る"), h("span", {}, "終章 作る →"));
        next.onclick = () => (location.href = "../dj/");
      }
    },
  };
  return view;
}

function renderQuiz(box: HTMLElement, quiz: Quiz | undefined) {
  box.replaceChildren();
  if (!quiz) return;
  const result = h("div", { class: "hl-quiz-result", "aria-live": "polite" });
  const opts = quiz.options.map((o, i) => {
    const b = h("button", { class: "hl-step", type: "button" }, o);
    b.addEventListener("click", () => {
      opts.forEach((x, k) => {
        x.classList.toggle("right", k === quiz.correct);
        x.classList.toggle("wrong", k === i && i !== quiz.correct);
        x.disabled = true;
      });
      result.innerHTML = `${i === quiz.correct ? "<b>正解。</b>" : "<b>惜しい。</b>"}${quiz.why} ▶ で確かめよう。`;
    });
    return b;
  });
  box.append(h("div", { class: "hl-lesson-label", style: "margin-top:10px" }, `予想してから聴く：${quiz.q}`), h("div", { class: "hl-steps" }, ...opts), result);
}
