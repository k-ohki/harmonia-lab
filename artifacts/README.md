# artifacts/ — Claude のアーティファクトとして公開するための準備

harmonia-lab の各アプリは、そのまま **1 ファイルの HTML** にまとめて Claude のアーティファクトとして公開できます。
アーティファクトとして開くと、ページから Claude を呼べる（`sample` 機能）ので、⑧ 群論 DJ の **AI DJ** が動きます。

| ファイル | 役割 |
|---|---|
| `claude-bridge.ts` | `window.claude`（アーティファクトの実行環境）への橋渡し。普通のページ（GitHub Pages）では `null` を返し、呼び出し側はローカル処理に切り替える |
| `../scripts/build-artifact.mjs` | アプリを 1 ファイルに：JS を 1 モジュールに束ねて埋め込み、CSS を `<style>` に、AudioWorklet と WASM を data: URL に |
| `dist/<app>.html` | 生成物（git 管理外） |

## 公開済み

- ⑧ 群論 DJ：https://claude.ai/artifact/PK2Uc2JG6Ahy2ngyg6fFfA （オーナーのみ閲覧可。共有はアーティファクトのページから）

## 作り方

```bash
pnpm install
bash scripts/build-wasm.sh        # 任意：WASM 合成を含めたいとき（Rust と wasm32 ターゲットが必要）
node scripts/build-artifact.mjs dj   # → artifacts/dist/dj.html
```

`dj` の代わりに `spectrum`、`tonnetz` など、`apps/` のどのアプリ名でも同じように作れます。

## 公開の仕方（Claude に頼む場合）

1. 上の手順で `artifacts/dist/dj.html` を作る。
2. Claude に「`artifacts/dist/dj.html` をアーティファクトとして公開して、`sample` 機能を宣言して」と頼む。
   - 公開：アーティファクトの `publish_files`（`as: "index.html"`）
   - 宣言：`declare_capabilities` で `{ "sample": {} }`（新しいページは「公開 → 宣言」の順）
3. 更新するときは、同じアーティファクトに `publish_files` で上書きする（`base_version` が必要）。

## AI エージェントの仕組み（⑧ 群論 DJ）

- **指示したときだけ動く**：画面の「AI に指示する」に自然言語で書くと、エージェントが 1 回だけ動く。ずっと呼び続けることはない。構成はローカル DJ が自動で続ける。
- **音はレシピで**：AI は波形ではなく音のレシピ（JSON、数百バイト）を設計し、ページ内（`packages/audio/src/recipe.ts`）で合成する。設計には **Claude Opus 5.5**（`claude-opus-5-5`）を使う。
- **トークンの節約**：作った音は「音ライブラリ」に保存し（localStorage）、次からは AI を呼ばずに使う。エージェントには既存の音の一覧を渡し、再利用を優先させる。同じ指示は前回の結果をキャッシュから再生する（0 トークン）。「AI で作り直す」で強制的に呼べる。
- 音は常にページの中で鳴り続ける。AI が失敗しても止まらない。

| ツール | 内容 |
|---|---|
| `create_sound` | 音のレシピを設計 → 合成 → ライブラリに保存 → スロット（kick, snare, clap, hatC, hatO, perc, bass, chord）に割り当て |
| `assign_sound` | ライブラリの既存の音を割り当てる（AI は作る前にまずこれを考える） |
| `plan_sections` | 次以降のセクションを最大 4 つ予約（下の形式） |
| `apply_now` | セクションを変えずにいますぐ変える（genre, bpm, macro, weights, cycle, modulate, tracks） |

音のレシピの例：

```json
{ "name": "ガムラン金属", "slot": "perc", "duration": 1.2, "baseHz": 330,
  "layers": [
    { "type": "partials", "partials": [{ "ratio": 1, "amp": 1, "decay": 0.9 }, { "ratio": 2.76, "amp": 0.5, "decay": 0.4 }],
      "fm": { "ratio": 1.41, "index": 0.6, "decay": 0.15 } },
    { "type": "noise", "amp": 0.15, "decay": 0.02, "filter": { "type": "highpass", "hz": 5000 } } ] }
```

セクションの形式：

```jsonc
{
  "section": "drop",            // intro | build | drop | break | outro
  "bars": 16,                   // 4〜32
  "genre": "techno",            // 任意：ジャンル ID
  "bpm": 130,                   // 任意：60〜190（4 小節かけて移る）
  "macro": { "energy": 0.9, "complexity": 0.5, "tension": 0.4 },  // 任意：各 0〜1
  "weights": { "T5": 2, "L": 1 },   // 任意：生成元の重み 0〜4
  "cycle": ["T4"],              // 任意：周期モードの語（null で解除）
  "modulate": "T7",             // 任意：調を T_n で動かす
  "tracks": { "hatC": { "k": 5, "n": 16, "rot": 2 } },  // 任意：ユークリッド・リズム
  "message": "周期 ⟨T₄⟩：長三度ずつ 3 和音で 12 を 3 等分"
}
```

AI の入力（レシピ・セクション）はすべて検証して範囲内に切り詰め、知らない値は捨てる（`packages/audio/test/recipe.test.ts`、`apps/dj/test/validate.test.ts`）。

## GitHub Pages 版で AI エージェントを使う（API キー）

アーティファクトの外では、最初に指示を送ったときに Anthropic の API キーの入力欄が出ます。保存済みの指示（キャッシュ）はキー無しでも再生できます。

- キーはブラウザの中にだけ置き、`api.anthropic.com` の Messages API へ直接送ります（`anthropic-dangerous-direct-browser-access` ヘッダー）。このサイトにサーバーはありません。
- 「このブラウザに保存する」にチェックすると localStorage、しなければ sessionStorage（タブを閉じると消える）。
- ツール呼び出しのループ（tool_use → tool_result）は `claude-bridge.ts` の `makeApiSample` が回します。アーティファクトの `sample` と同じ形なので、AI DJ のコードは共通です。
- 料金は利用者の API アカウントにかかります。ブラウザに置いたキーは端末を使える人や拡張機能から読めるので、使用上限を設定した専用のキーを使ってください。
- モデル：指示の実行には Claude Opus 5.5 を使います（入力欄のモデル選択は、将来の軽い用途のための既定値）。

## 注意

- Claude の呼び出しは、アーティファクトを開いている人の Claude の利用枠を使います。初回は同意の確認が出ます。
- 上限に達したときは、少し待ってから送り直してください（音楽はローカル DJ が続けます）。
- アーティファクトの中ではマイク（録音）が使えません（実行環境の制限）。録音ボタンは自動で無効になり、「ファイルから読み込む」（iPad ならボイスメモ → ファイル）か GitHub Pages 版での録音を案内します。
- 録音したサンプルは、開いているブラウザの中（IndexedDB）にだけ保存されます。
