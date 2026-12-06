# harmonia-lab

音楽理論を **周波数比** と **幾何** で可視化し、西洋に限らず世界の響き（中国・日本・沖縄…）を同じ地図の上で、演奏しながら学ぶ Web アプリ群です。

🌐 **サイト：[k-ohki.github.io/harmonia-lab](https://k-ohki.github.io/harmonia-lab/)**（まずは [学ぶ](https://k-ohki.github.io/harmonia-lab/learn/) から）

> 本プロジェクトは個人的な学習・趣味のプロジェクトです。所属する組織とは関係がなく、内容の正確さや継続的な保守は保証しません。

[学ぶ](https://k-ohki.github.io/harmonia-lab/learn/) は「物理 → 素材 → 文法」の 3 層を、序章から順に積み上げる構成です。

| 層 | 章 |
|---|---|
| 物理（なぜ響きが澄むか、世界共通） | 序 鍛冶屋のハンマー／1 高さは対数／2 比と協和 |
| 素材（オクターブをどう切り、何を選ぶか） | 3 五度を積む（三分損益法・ピタゴラス）／4 オクターブの切り方（12 平均律・三分損益・中全音・純正・スレンドロ・マカーム・ラーガ）／5 音階（西洋・中国の五声・日本の 4 音階・琉球音階） |
| 文法（どう重ね、どうつなぐか） | 6 縦に重ねる（オルガヌム・三和音・自然七度・笙の合竹・ドローン）／7 和音をつなぐ／8 別の文法（動く・平行・止まる） |
| 作る | 終 [ミュージック・クリエイター](https://k-ohki.github.io/harmonia-lab/dj/) |

深掘りの道具（各章から呼ぶ）：[倍音スペクトル](https://k-ohki.github.io/harmonia-lab/spectrum/)・[リサージュ](https://k-ohki.github.io/harmonia-lab/lissajous/)・[クロマ時計](https://k-ohki.github.io/harmonia-lab/chroma-clock/)・[トネッツ](https://k-ohki.github.io/harmonia-lab/tonnetz/)・[進行](https://k-ohki.github.io/harmonia-lab/progression/)・[純正の和声](https://k-ohki.github.io/harmonia-lab/pure-harmony/)・[ミュージック・クリエイター](https://k-ohki.github.io/harmonia-lab/dj/)（AI DJ は [artifacts/](./artifacts/README.md) 参照）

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
