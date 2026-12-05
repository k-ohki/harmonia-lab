# PROGRESS — タスクと進捗（全エージェント共有）

> ルール：タスクを取ったら「担当」と「状態」を更新。完了したら作業ログに追記。詳細は `CLAUDE.md` §5。
> 状態：`todo` / `doing` / `review` / `done` / `blocked`

## 現在のフェーズ

**v0.1 — 土台づくり**：モノレポの雛形と CI、理論パッケージ、最初の 2 ビュー（③ chroma-clock, ① spectrum の理論表示）。

## タスク表

| ID | タスク | 依存 | 担当 | 状態 |
|---|---|---|---|---|
| T01 | モノレポ雛形（pnpm workspace, Cargo workspace, tsconfig, lint, .gitignore） | – | | todo |
| T02 | CI：ビルド＋GitHub Pages デプロイ（pnpm/cargo/sccache キャッシュ） | T01 | | todo |
| T03 | `packages/theory`：pc・周波数・調律・和音・比、ユニットテスト | T01 | | todo |
| T04 | `packages/ui`：12 色パレット、再生ボタン、レイアウト | T01 | | todo |
| T05 | `packages/audio`（TS 版）：AudioContext＋加算合成 Worklet（WASM 前の暫定版） | T01 | | todo |
| T06 | `apps/chroma-clock`：多角形・回転・鏡映・×7 モーフィング | T03,T04,T05 | | todo |
| T07 | `apps/spectrum`：倍音列表示＋不協和度曲線（理論値） | T03,T04,T05 | | todo |
| T08 | 入口ページ（アプリ一覧） | T02,T04 | | todo |
| T09 | `crates/harmonia-dsp`：合成・FFT・不協和度・DFT＋wasm-bindgen | T01 | | todo |
| T10 | `packages/audio` を WASM Worklet に置換、リングバッファ | T05,T09 | | todo |
| T11 | `apps/lissajous`：2D→3D（WebGPU＋フォールバック） | T03,T10 | | todo |
| T12 | `packages/theory`：DFT 係数・P/L/R・声部連結距離 | T03 | | todo |
| T13 | `apps/tonnetz`：2D 格子→3D トーラス、P/L/R 操作 | T12 | | todo |
| T14 | `apps/progression`：和音空間 T³/S₃、緊張度曲線、統合同期再生 | T07,T12,T13 | | todo |
| T15 | 学習モード（6 ステップ） | T14 | | todo |

## ブロッカー

（なし）

## アイデア置き場（未承認）

- 和音の「閉じ具合」を数値化：リサージュ曲線の周期 = 比の分母の最小公倍数。これを協和度の別指標として表示。
- 調律を連続パラメータ化（純正 ↔ 平均律をスライダーで補間）。
- 声部連結を「最小コストマッチング」として解き、その計算過程を可視化。
- 純正律の 5-limit 格子（3 と 5 の指数による 2D 格子）表示。トネッツとの対応を示す。

## 作業ログ（新しいものを上に）

- 2026-12-06 / claude（設計）：リポジトリ初期化。`CLAUDE.md`, `docs/VISION.md`, `SPEC.md`, `PROGRESS.md`, `DECISIONS.md` を作成。次は T01 から。
