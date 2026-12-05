# PROGRESS — タスクと進捗（全エージェント共有）

> ルール：タスクを取ったら「担当」と「状態」を更新。完了したら作業ログに追記。詳細は `CLAUDE.md` §5。
> 状態：`todo` / `doing` / `review` / `done` / `blocked`

## 現在のフェーズ

**v0.1 — 全アプリの初版が揃った（review 中）**。統合ブランチ `agent/v0.1` の PR をレビューして main へマージ → GitHub Pages で公開、が次の一歩。

## タスク表

| ID | タスク | 依存 | 担当 | 状態 |
|---|---|---|---|---|
| T01 | モノレポ雛形（pnpm workspace, Cargo workspace, tsconfig, .gitignore, site 組み立て） | – | claude-A | review |
| T02 | CI：ビルド＋GitHub Pages デプロイ（pnpm/cargo/sccache キャッシュ）＋スモークテスト | T01 | claude-A | review（PR #1 で CI 成功。Pages の有効化が必要 → ブロッカー参照） |
| T03 | `packages/theory`：pc・周波数・調律・和音・比、ユニットテスト | T01 | claude-A | review |
| T04 | `packages/ui`：12 色パレット（五度圏順の色相）、再生ボタン、レイアウト、鍵盤、3D 行列 | T01 | claude-A | review |
| T05 | `packages/audio`：AudioContext＋加算合成 Worklet、タイムライン同期、シーケンサ、ChordPlayer | T01 | claude-A | review |
| T06 | `apps/chroma-clock`：多角形・回転・鏡映・×7 モーフィング・声部連結 | T03,T04,T05 | claude-A | review |
| T07 | `apps/spectrum`：倍音列の一致/唸り、実測 FFT、不協和度曲線、音程スイープ | T03,T04,T05 | claude-A | review |
| T08 | 入口ページ（アプリ一覧、4:5:6 の 3D リサージュ） | T02,T04 | claude-A | review |
| T09 | `crates/harmonia-dsp`：合成・不協和度・DFT（C ABI、wasm-bindgen 不使用） | T01 | claude-A | review |
| T10 | `packages/audio` の Worklet で WASM 合成を使う（自己診断＋JS フォールバック） | T05,T09 | claude-A | review（CI の Chrome で全アプリ backend=wasm を確認） |
| T11 | `apps/lissajous`：3D（WebGPU＋Canvas2D フォールバック）、2 音射影 | T03,T10 | claude-A | review |
| T12 | `packages/theory`：DFT 係数・P/L/R・声部連結距離 | T03 | claude-A | review（T03 に同梱） |
| T13 | `apps/tonnetz`：被覆平面＋3D トーラス、P/L/R 操作、経路 | T12 | claude-A | review |
| T14 | `apps/progression`：和音空間、根音の五度圏、DFT、緊張度、ローマ数字入力 | T07,T12,T13 | claude-A | review |
| T15 | 学習モード `apps/learn`（6 ステップ：対数・比・平均律・4:5:6・機能・経路。波形と数直線と緊張度） | T14 | claude-A | review |
| T16 | WASM 合成の実機確認（Safari / Firefox で `harmonia synth backend: wasm` がコンソールに出るか、音質が JS 版と同じか）。Chrome は CI スモークテストで確認済み | T02 | | todo |
| T17 | 不協和度・DFT の計算を WASM 側に寄せる（spectrum の曲線、progression の時系列）。速度比較して効果があれば | T16 | | todo |
| T18 | iOS Safari での動作確認（AudioContext resume、WebGPU 非対応時のフォールバック、タッチ操作） | T02 | | todo |
| T19 | Web MIDI 入力（任意）：弾いた和音をそのまま全ビューに流す | T05 | | todo |
| T20 | 全ビュー同時表示のダッシュボード（同じ和音を 5 つの空間に同時に写す ＝ 設計原則 3） | T14 | | todo |

## ブロッカー

- **GitHub Pages の有効化**：リポジトリの Settings → Pages → Source を「GitHub Actions」にする必要がある（人間の操作が必要）。
- **main へのマージ**：エージェントは自己マージできない設定。PR を人間がレビュー・マージする。
- **作業環境で wasm32 ターゲットを取得できない**（static.rust-lang.org がプロキシで拒否）。WASM のビルドと確認は CI で行う。

## アイデア置き場（未承認）

- 和音の「閉じ具合」を数値化：リサージュ曲線の周期 = 比の分母の最小公倍数。これを協和度の別指標として表示。（lissajous に一部実装済み）
- 調律を連続パラメータ化（純正 ↔ 平均律をスライダーで補間）。
- 声部連結を「最小コストマッチング」として解き、その計算過程を可視化。
- 純正律の 5-limit 格子（3 と 5 の指数による 2D 格子）表示。トネッツとの対応を示す（トネッツは 5-limit 格子を 12 平均律で割ったもの）。
- クロマ時計の重心（= DFT 第 1 係数 / n）の軌跡を、進行ごとにギャラリー化。
- 「あなたの進行」を URL に埋めて共有（例 `?p=I-vi-IV-V&key=0`）。

## 作業ログ（新しいものを上に）

- 2026-12-06 / claude-A：T15 `apps/learn` を追加（入口ページの先頭、全ページのナビにも追加）。スモークテスト対象に含めた。

- 2026-12-06 / claude-A：PR #1 を作成。CI（cargo test → WASM ビルド 42KB → typecheck → test → build → スモークテスト）が成功し、ヘッドレス Chrome で全アプリの合成が WASM で動くことを確認。CI の成果物（site）は artifact でダウンロードできる。
- 2026-12-06 / claude-A：T01〜T14 を統合ブランチ `agent/v0.1` に実装（タスクごとに 1 コミット）。TS テスト 28 件・Rust テスト 10 件が通過。各アプリを Playwright＋Chrome で開き、再生・操作・スクリーンショットとモバイル幅（400px）で確認。WebGPU はヘッドレスのスクリーンショットに写らないため、GPU テクスチャを読み戻して描画を確認（明るいピクセル約 1 万）。申し送り：Pages の有効化と PR のマージ、T16（WASM 実機確認）が最優先。
- 2026-12-06 / claude（設計）：リポジトリ初期化。`CLAUDE.md`, `docs/VISION.md`, `SPEC.md`, `PROGRESS.md`, `DECISIONS.md` を作成。
