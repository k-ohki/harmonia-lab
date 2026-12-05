# DECISIONS — 設計判断の記録（ADR）

> 形式：番号・日付・状態（提案 / 承認 / 却下 / 置換）・決定・理由。新しいものを下に追加。
> 「提案」状態のものは人間の承認まで実装しない。

## ADR-001 モノレポ構成（承認）
- 日付：2026-12-06
- 決定：pnpm workspace（`apps/*`, `packages/*`）＋ Cargo workspace（`crates/*`）の単一リポジトリ。
- 理由：複数アプリが理論・音声・UI を共有し、複数エージェントが並行して作業するため。

## ADR-002 パッケージマネージャは pnpm（承認）
- 日付：2026-12-06
- 理由：ワークスペースへの対応とストアキャッシュの効率。

## ADR-003 SharedArrayBuffer を使わない（承認）
- 日付：2026-12-06
- 決定：音声→描画のデータ転送は MessagePort＋リングバッファで行う。
- 理由：GitHub Pages では COOP/COEP ヘッダーを設定できないため。

## ADR-004 描画は WebGPU 優先・フォールバックあり（承認）
- 日付：2026-12-06
- 理由：3D トーラスやリサージュ曲線の表現力を確保しつつ、非対応のブラウザでも動かすため。

## ADR-005 Rust ビルドは sccache＋共有 target-dir（承認）
- 日付：2026-12-06
- 理由：ビルド時間の短縮。CI でもキャッシュする。

## ADR-006 フロントエンドのフレームワーク（未決）
- 現状：素の TS＋Vite で開始。必要になったら Svelte / Solid などを提案する。

## ADR-007 統合ブランチ方式（承認：v0.1 のみ）
- 日付：2026-12-06
- 決定：v0.1 はエージェントが自己マージできないため、`agent/v0.1` にタスクごとの 1 コミットを積み、PR を 1 本にまとめる。v0.1 マージ後は CLAUDE.md §5 の 1 タスク = 1 PR に戻す。
- 理由：タスクごとの PR はマージ待ちで後続が止まる。

## ADR-008 WASM は wasm-bindgen を使わず C ABI で公開（承認）
- 日付：2026-12-06
- 決定：`crates/harmonia-dsp` は依存ゼロ、`#[no_mangle] extern "C"` で公開。`cargo build --target wasm32-unknown-unknown` だけでビルドし、wasm-pack も使わない。
- 理由：AudioWorklet 内には TextDecoder などが無い環境があり、wasm-bindgen の glue が動かない場合がある。`new WebAssembly.Instance(module, {})` だけで動けば確実。ツールも減る。

## ADR-009 WASM は任意（JS フォールバック）（承認）
- 日付：2026-12-06
- 決定：`packages/audio/src/wasm/*.wasm` があれば Worklet に渡して使い、無い・読めない・自己診断に落ちた場合は JS の合成器で動く。
- 理由：ローカル開発で Rust を必須にしない。CI だけが WASM をビルドする。

## ADR-010 共通の再生状態 ChordPlayer（承認）
- 日付：2026-12-06
- 決定：和音モード / 進行モード、調律、調、声部連結、シーケンサを `packages/audio` の `ChordPlayer` に集約。描画側は毎フレーム `player.current()` を読むだけ（音声の時計 `AudioContext.currentTime` で同期）。
- 理由：設計原則 1（音と映像の同期）を全アプリで同じ仕組みにするため。

## ADR-011 描画は Canvas2D を基本、WebGPU は lissajous のみ（承認）
- 日付：2026-12-06
- 決定：多くのビューは 2D 図形・文字が主体なので Canvas2D。曲線を数千点×残像で描く lissajous だけ WebGPU（頂点シェーダで sin を計算、インスタンスで残像）。
- 理由：コード量と互換性の釣り合い。性能が足りないビューが出たら WebGPU に移す。

## ADR-012 色は五度圏の位置で決める（承認）
- 日付：2026-12-06
- 決定：pc の色相 = 70° + 30° × (7·pc mod 12)。全アプリ共通（`packages/ui` の `pcColor`）。
- 理由：近い調（五度で隣り合う）が近い色になり、どのビューでも同じ音が同じ色になる。

## ADR-013 ツールのバージョン（承認）
- 日付：2026-12-06
- 決定：TypeScript 7.0.2、Vite 8.4.1、Vitest 5.1.2、@webgpu/types 0.1.74（lissajous のみ）。Node 22、pnpm 10.28。
