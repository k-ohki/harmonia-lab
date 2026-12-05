#!/usr/bin/env bash
# crates/harmonia-dsp を WASM にビルドし、packages/audio/src/wasm/ に置く。
# 置かれていなければ音声は JS 版の合成器で動く（フォールバック）。
set -euo pipefail
cd "$(dirname "$0")/.."
cargo build -p harmonia-dsp --release --target wasm32-unknown-unknown
mkdir -p packages/audio/src/wasm
cp target/wasm32-unknown-unknown/release/harmonia_dsp.wasm packages/audio/src/wasm/
ls -l packages/audio/src/wasm/
