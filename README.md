# harmonia-lab

音楽理論を **周波数比** と **Z₁₂ の幾何** で可視化し、演奏しながら学ぶ Web アプリ群です。

- ① spectrum：倍音の重なりと不協和度
- ② lissajous：位相空間の閉曲線（WebGPU）
- ③ chroma-clock：二面体群 D₁₂ と五度圏
- ④ tonnetz：トーラス上の三和音と P / L / R
- ⑥ progression：和音空間の軌跡と緊張度

技術：TypeScript / Vite / pnpm、Rust → WASM、AudioWorklet、WebGPU。

## 開発

```bash
pnpm install
pnpm --filter @harmonia/chroma-clock dev   # 各アプリを個別に開発
pnpm test                                   # packages/theory のテスト
cargo test --workspace                      # Rust（DSP）のテスト
bash scripts/build-wasm.sh                  # WASM をビルド（任意。無ければ JS 合成で動く）
pnpm build                                  # 全アプリをビルドして site/ にまとめる
```

新しいアプリは `scripts/new-app.sh <id> "<タイトル>"` で雛形を作れます。

開発に参加する人と AI エージェントは、まず [`CLAUDE.md`](./CLAUDE.md) を読んでください。
