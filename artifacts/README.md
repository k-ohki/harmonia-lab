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

## AI DJ の仕組み（⑧ 群論 DJ）

- 音はすべてページの中（Web Audio と WASM）で生成され、**AI は「次のセクションの計画」だけを決める**。
  そのため AI の応答が遅れても、拒否されても、音は止まらない（ローカル DJ が代わりに決める）。
- セクションが始まった時点で、次のセクションの計画を Claude に頼む（1 セクション ≈ 15〜30 秒に 1 回）。
- Claude に渡すツール（`apps/dj/src/aiDj.ts`）：

| ツール | 内容 |
|---|---|
| `get_state` | いまの状態：ジャンル、BPM、調、セクション、最近の和音と使った生成元、生成元の重み、リズム、マクロ |
| `list_options` | ジャンル・生成元（位数と意味）・セクション・トラックの一覧 |
| `plan_next_section` | 次のセクションの計画を確定する（必ず 1 回）。下の形式 |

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

入力は `validate()` で範囲内に切り詰め、知らない値は捨てる（`apps/dj/test/validate.test.ts`）。

## GitHub Pages 版で AI DJ を使う（API キー）

アーティファクトの外では、「DJ」で AI DJ を選ぶと Anthropic の API キーの入力欄が出ます。

- キーはブラウザの中にだけ置き、`api.anthropic.com` の Messages API へ直接送ります（`anthropic-dangerous-direct-browser-access` ヘッダー）。このサイトにサーバーはありません。
- 「このブラウザに保存する」にチェックすると localStorage、しなければ sessionStorage（タブを閉じると消える）。
- ツール呼び出しのループ（tool_use → tool_result）は `claude-bridge.ts` の `makeApiSample` が回します。アーティファクトの `sample` と同じ形なので、AI DJ のコードは共通です。
- 料金は利用者の API アカウントにかかります。ブラウザに置いたキーは端末を使える人や拡張機能から読めるので、使用上限を設定した専用のキーを使ってください。
- モデル：Claude Haiku 5.5（既定、速い）／Claude Sonnet 5.5。

## 注意

- Claude の呼び出しは、アーティファクトを開いている人の Claude の利用枠を使います。初回は同意の確認が出ます。
- 上限に達したときは 90 秒休み、その間はローカル DJ が続けます。
- アーティファクトの中ではマイク（録音）が使えません（実行環境の制限）。録音ボタンは自動で無効になり、「ファイルから読み込む」（iPad ならボイスメモ → ファイル）か GitHub Pages 版での録音を案内します。
- 録音したサンプルは、開いているブラウザの中（IndexedDB）にだけ保存されます。
