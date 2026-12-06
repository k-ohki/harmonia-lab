# harmonia-lab

音楽理論を **周波数比** と **Z₁₂ の幾何** で可視化し、演奏しながら学ぶ Web アプリ群です。

🌐 **サイト：[k-ohki.github.io/harmonia-lab](https://k-ohki.github.io/harmonia-lab/)**（まずは [学ぶ](https://k-ohki.github.io/harmonia-lab/learn/) から）

> 本プロジェクトは個人的な学習・趣味のプロジェクトです。所属する組織とは関係がなく、内容の正確さや継続的な保守は保証しません。

| ページ | 内容 |
|---|---|
| [学ぶ](https://k-ohki.github.io/harmonia-lab/learn/) | 鍛冶屋のハンマーの伝説から始まる 6 ステップのガイド |
| [① 倍音スペクトル](https://k-ohki.github.io/harmonia-lab/spectrum/) | 倍音の重なりと不協和度、音色で変わる協和 |
| [② リサージュ](https://k-ohki.github.io/harmonia-lab/lissajous/) | 位相空間の閉曲線（WebGPU） |
| [③ クロマ時計](https://k-ohki.github.io/harmonia-lab/chroma-clock/) | 二面体群 D₁₂ と五度圏 |
| [④ トネッツ](https://k-ohki.github.io/harmonia-lab/tonnetz/) | トーラス上の三和音と P / L / R |
| [⑥ 進行](https://k-ohki.github.io/harmonia-lab/progression/) | 和音空間の軌跡と緊張度 |
| [⑦ 純正の和声](https://k-ohki.github.io/harmonia-lab/pure-harmony/) | 適応純正律とコンマ・ポンプ |
| [⑧ 群論ミュージック・クリエイター](https://k-ohki.github.io/harmonia-lab/dj/) | 群の作用（や定番の進行）で和音を、モチーフの変形（クラインの四元群）で旋律を、ユークリッド・リズムでビートを生成して切れ目なく流す。ダンス・J-POP・ヒーリング・オルゴール・ファミコン。録音した音も楽器に。AI DJ は [artifacts/](./artifacts/README.md) 参照 |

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
