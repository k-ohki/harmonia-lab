# CLAUDE.md — harmonia-lab エージェント共通ガイド

このファイルは、本リポジトリで作業する **すべての AI エージェント（および人間）** が最初に読む入口です。
作業前に必ず以下を読み、作業後に進捗を更新してください。

| ファイル | 役割 | 更新頻度 |
|---|---|---|
| `CLAUDE.md`（本書） | 目的・原則・作業ルール | まれ |
| `docs/VISION.md` | 思想と数学的背景（なぜ作るか） | まれ |
| `docs/SPEC.md` | アプリ仕様・アーキテクチャ（何を作るか） | 仕様変更時 |
| `docs/PROGRESS.md` | タスク一覧・担当・状態・作業ログ | **毎作業** |
| `docs/DECISIONS.md` | 設計判断の記録（ADR） | 判断時 |

---

## 1. 目的（1行）

**音楽理論を「周波数比」と「幾何（Z₁₂・格子・円）」に還元し、西洋に限らず世界の響きを同じ地図の上で、演奏しながら美しく可視化して体得できる Web アプリ群を作る。** 入口は章立ての物語（`packages/ui/src/chapters.ts`、ADR-019）。

想定ユーザー：音楽理論は知らないが、数学とプログラミングが好きな人。

## 2. 設計原則（迷ったらここに戻る）

1. **ワンボタン原則**：▶ 1つで「鳴る」と「見える」が同時に起こる。音と映像は常に同期。
2. **数学が先、用語は後**：「長三和音」より先に「4:5:6」を見せる。理論用語は数学的対象の“あだ名”として後から導入。
3. **一つの対象、複数の空間**：同じ和音を周波数空間・位相空間・Z₁₂・トーラス・フーリエ空間に同時に写す。ビュー間で色・ハイライトを共有する。
4. **正しさ**：数式・比・周波数は正確に。近似（12平均律など）は近似であることを明示する。
5. **美しさは機能**：60fps、なめらかな補間、統一された配色。見た目の崩れはバグとして扱う。
6. **小さく動くものを積む**：各アプリは単独で動作・公開できること。
7. **問いが先、道具は後**：新しい可視化は、どの章のどの問いに答えるかを決めてから作る。章ページは「問い → 地図 → 触る → 答え合わせ → 深掘り」。12 平均律や西洋を基準にせず、世界の伝統を同じ書式で並べる。

## 3. リポジトリ構成（目標形）

```
harmonia-lab/
├─ apps/                # 各可視化アプリ（Vite + TS）。単独で動く
│  ├─ home/             # 入口：章の目次（物理 → 素材 → 文法）
│  ├─ learn/            # 章ページ（問い → 地図 → 触る → 答え合わせ → 深掘り）
│  ├─ spectrum/         # 深掘り：倍音スペクトル＋不協和度
│  ├─ lissajous/        # 深掘り：位相空間（WebGPU）
│  ├─ chroma-clock/     # 深掘り：D₁₂・五度圏
│  ├─ tonnetz/          # 深掘り：トーラス＋P/L/R
│  ├─ progression/      # 深掘り：和音空間の軌跡・緊張度
│  ├─ pure-harmony/     # 深掘り：純正の和声
│  └─ dj/               # 終章：ミュージック・クリエイター
├─ crates/
│  └─ harmonia-dsp/     # Rust → WASM（合成・FFT・不協和度・DFT）
├─ packages/
│  ├─ theory/           # 音楽理論の純粋関数と型（TS, 依存ゼロ）
│  ├─ audio/            # AudioWorklet + WASM ローダー
│  └─ ui/               # 共通の配色・レイアウト・再生ボタン・章立て（chapters.ts）・章テンプレート（lesson.ts）
├─ docs/
├─ pnpm-workspace.yaml
├─ Cargo.toml           # Cargo workspace
└─ .github/workflows/   # CI: build → GitHub Pages
```

## 4. 技術スタックと必須ルール

- **パッケージマネージャは pnpm**（npm/yarn は使わない）。
- フロントエンド：Vite + TypeScript（strict）。フレームワークは必要になるまで入れない（決めたら `DECISIONS.md` へ）。
- DSP：Rust → WASM（`cargo build --target wasm32-unknown-unknown`、C ABI）。重い計算・音声合成はここ。
- 音声：AudioWorklet 内で WASM を実行。
- 描画：WebGPU を第一、WebGL2 / Canvas2D をフォールバック。
- **SharedArrayBuffer は使わない**（GitHub Pages で COOP/COEP を設定できないため）。音声→描画のデータは `MessagePort` + リングバッファで渡す。
- WASM：`scripts/build-wasm.sh` が `packages/audio/src/wasm/` に置く（git 管理外）。無ければ JS 合成で動く（ADR-009）。wasm-bindgen は使わない（ADR-008）。
- 再生状態は `ChordPlayer`（`packages/audio`）に集約。描画は毎フレーム `player.current()` を読む（ADR-010）。新しいアプリは `scripts/new-app.sh` で作る。
- Rust ビルドは **sccache** を使い、`target-dir` をワークスペースで共有。CI でも pnpm store / cargo / sccache をキャッシュする。
- 依存の追加・バージョン変更・ビルド方式の変更は勝手にしない。必要なら `DECISIONS.md` に提案を書き、人間の承認を得る。ビルドや取得が失敗したら、回避策に勝手に切り替えず原因を報告する。

## 5. マルチエージェント作業プロトコル

1. **タスクを取る**：`docs/PROGRESS.md` のタスク表で `状態=todo` かつ依存が解決済みのものを選ぶ。担当欄に自分の識別子（例 `claude-A`）を書き、状態を `doing` にする。
2. **ブランチ**：`agent/<タスクID>-<短い説明>`（例 `agent/T03-chroma-clock`）。`main` へ直接 push しない。
3. **担当範囲を守る**：原則として自タスクのディレクトリだけを触る。共有パッケージ（`packages/*`, `crates/*`）の公開 API を変える場合は PR 説明に明記し、影響するタスクを `PROGRESS.md` に書く。
4. **1タスク = 1 PR**：小さく。PR 説明に「何を・なぜ・どう確認したか」を書く。
5. **自己マージしてよい**（ADR-014）：CI（テスト・ビルド・スモークテスト）が成功し、コンフリクトが無ければ、エージェントは自分の PR を squash マージしてよい。ただし次の場合は人間のレビューを待つ：依存の追加・バージョン変更、CI / デプロイ設定の変更、`CLAUDE.md` や ADR の原則の変更、既存アプリの削除。マージは REST API（`gh api -X PUT repos/k-ohki/harmonia-lab/pulls/<n>/merge -f merge_method=squash`）で行う。
6. **完了時**：`PROGRESS.md` の状態を `review` → マージ後 `done` にし、**作業ログ** に 1〜3 行追記する（日付・担当・要点・次の人への申し送り）。
7. **新しいアイデア・気づき**：`PROGRESS.md` の「アイデア置き場」に追記。仕様に昇格させるかは人間が決める。
8. **詰まったら**：`PROGRESS.md` の「ブロッカー」に書き、状態を `blocked` にする。

## 6. 品質基準（Definition of Done）

- `pnpm -r build` と `pnpm -r test`（あれば `cargo test`）が通る。
- `packages/theory` の数学関数にはユニットテストがある（周波数比・mod 12 演算・DFT など）。
- 画面を実際に開いて、再生と可視化が同期していることを確認した。
- スマホ幅（〜400px）でも崩れない。
- コメント・ドキュメントは日本語可。識別子は英語。

## 7. 用語の統一

| 用語 | 定義 |
|---|---|
| ピッチクラス (pc) | `frac(log2(f / f_C))` を 12 倍した値。12平均律では 0..11 の整数 |
| 和音 (chord) | pc の多重集合 + 実際の周波数列（ボイシング） |
| 調律 (tuning) | `12-TET` / `just` / `pythagorean` |
| 不協和度 (roughness) | Plomp–Levelt / Sethares モデルによる値 |
| P / L / R | ネオ・リーマン変換（平行・導音交換・相対） |
