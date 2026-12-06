# PROGRESS — タスクと進捗（全エージェント共有）

> ルール：タスクを取ったら「担当」と「状態」を更新。完了したら作業ログに追記。詳細は `CLAUDE.md` §5。
> 状態：`todo` / `doing` / `review` / `done` / `blocked`

## 現在のフェーズ

**v0.2 — 学ぶストーリー（ADR-019）フェーズ A 完了**。次はフェーズ B（T50〜）。

## タスク表

| ID | タスク | 依存 | 担当 | 状態 |
|---|---|---|---|---|
| T01 | モノレポ雛形（pnpm workspace, Cargo workspace, tsconfig, .gitignore, site 組み立て） | – | claude-A | done |
| T02 | CI：ビルド＋GitHub Pages デプロイ（pnpm/cargo/sccache キャッシュ）＋スモークテスト | T01 | claude-A | done |
| T03 | `packages/theory`：pc・周波数・調律・和音・比、ユニットテスト | T01 | claude-A | done |
| T04 | `packages/ui`：12 色パレット（五度圏順の色相）、再生ボタン、レイアウト、鍵盤、3D 行列 | T01 | claude-A | done |
| T05 | `packages/audio`：AudioContext＋加算合成 Worklet、タイムライン同期、シーケンサ、ChordPlayer | T01 | claude-A | done |
| T06 | `apps/chroma-clock`：多角形・回転・鏡映・×7 モーフィング・声部連結 | T03,T04,T05 | claude-A | done |
| T07 | `apps/spectrum`：倍音列の一致/唸り、実測 FFT、不協和度曲線、音程スイープ | T03,T04,T05 | claude-A | done |
| T08 | 入口ページ（アプリ一覧、4:5:6 の 3D リサージュ） | T02,T04 | claude-A | done |
| T09 | `crates/harmonia-dsp`：合成・不協和度・DFT（C ABI、wasm-bindgen 不使用） | T01 | claude-A | done |
| T10 | `packages/audio` の Worklet で WASM 合成を使う（自己診断＋JS フォールバック） | T05,T09 | claude-A | done |
| T11 | `apps/lissajous`：3D（WebGPU＋Canvas2D フォールバック）、2 音射影 | T03,T10 | claude-A | done |
| T12 | `packages/theory`：DFT 係数・P/L/R・声部連結距離 | T03 | claude-A | done |
| T13 | `apps/tonnetz`：被覆平面＋3D トーラス、P/L/R 操作、経路 | T12 | claude-A | done |
| T14 | `apps/progression`：和音空間、根音の五度圏、DFT、緊張度、ローマ数字入力 | T07,T12,T13 | claude-A | done |
| T15 | 学習モード `apps/learn`（6 ステップ：対数・比・平均律・4:5:6・機能・経路。波形と数直線と緊張度） | T14 | claude-A | done |
| T16 | WASM 合成の実機確認（Safari / Firefox で `harmonia synth backend: wasm` がコンソールに出るか、音質が JS 版と同じか）。Chrome は CI スモークテストで確認済み | T02 | | todo |
| T17 | 不協和度・DFT の計算を WASM 側に寄せる（spectrum の曲線、progression の時系列）。速度比較して効果があれば | T16 | | todo |
| T18 | iOS Safari での動作確認（AudioContext resume、WebGPU 非対応時のフォールバック、タッチ操作） | T02 | | todo |
| T19 | Web MIDI 入力（任意）：弾いた和音をそのまま全ビューに流す | T05 | | todo |
| T20 | 全ビュー同時表示のダッシュボード（同じ和音を 5 つの空間に同時に写す ＝ 設計原則 3） | T14 | | todo |
| T21 | 学ぶ：プロローグ「鍛冶屋のハンマー」（伝説と物理的な誤り） | T15 | claude-A | done |
| T22 | theory：純正律の格子（3^a·5^b·7^c）と調律戦略 4 種、コンマ・ポンプのテスト | T03 | claude-A | done |
| T23 | `apps/pure-harmony`：⑦ 純正の和声（適応純正律の聴き比べ、格子上の漂流、ずれの時系列） | T22 | claude-A | done |
| T24 | 音色モデル：倍音比・強さ・減衰・エンベロープ・ビブラートを theory に定義（鉄琴＝非整数倍音 1:2.76:5.40:8.93、テルミン、倍音列） | T03 | claude-A | done |
| T25 | 合成器の一般化：非整数倍音・打鍵（トリガーと減衰）・tanh 廃止（Rust と JS） | T24 | claude-A | done |
| T26 | 全アプリ共通の「音色 / 鳴らし方」切り替え（localStorage 保存）、スペクトル表示の減衰 | T25 | claude-A | done |
| T27 | 音色ごとの不協和度曲線（Sethares：鉄琴では谷が 1.652・1.961 に移る）と谷の表示 | T24 | claude-A | done |
| T28 | 進行プリセットを 26 種に拡充（J-POP・ジャズ・クラシック・民謡・数学的）、ジャンル別の選択欄、機能はダイアトニック和音のみ | T14 | claude-A | done |
| T29 | theory：群による進行生成（T_n・P/L/R・機能遷移、周期モード、重力、声部移動の予算、シード付き乱数） | T12 | claude-A | done |
| T30 | theory：ユークリッド・リズム（E(k,n)、回転、ネックレス） | T03 | claude-A | done |
| T31 | ドラム・ベース合成（Rust render_drum と JS） | T25 | claude-A | done |
| T32 | トランスポート（BPM・スウィング・小節コールバック・BPM ランプ）とグルーヴ・マシン（すべてサンプルとして予約再生、サイドチェイン、ビルドの演出） | T31 | claude-A | done |
| T33 | `apps/dj` ⑧ 群論 DJ の画面（ケイリーグラフ、ネックレス、構成、生成元の重み） | T29,T30,T32 | claude-A | done |
| T34 | ローカル DJ（規則ベース、数学の言葉で解説） | T33 | claude-A | done |
| T35 | アーティファクト化：`scripts/build-artifact.mjs`（1 ファイル HTML）と `artifacts/claude-bridge.ts`、Worklet が使えない環境への備え | T33 | claude-A | review |
| T36 | AI DJ（Claude がツールで次のセクションを計画、入力の検証、失敗時はローカル DJ）とアーティファクトの公開 | T35 | claude-A | review（アーティファクト公開済み。AI DJ の実行環境での動作は未確認） |
| T37 | サンプラー：iPad 録音・ファイル取り込み・YIN による音高・部分音の解析・IndexedDB・スロット割り当て・サンプルの音色で和音 | T32 | claude-A | done |
| T38 | AI DJ をアーティファクトの中で実際に動かして確認（同意の流れ、応答時間、ツール呼び出し） | T36 | | todo |
| T40 | AI DJ を GitHub Pages でも：利用者の API キーで Messages API を直接呼ぶ（ツールのループ、キーはブラウザ内のみ） | T36 | claude-A | done |
| T41 | AI エージェント（指示したときだけ）：Opus 5.5 による音のレシピ生成、音ライブラリ、指示のキャッシュ、トークン表示 | T40 | claude-A | done |
| T42 | ⑧ クリエイターの土台：melody.ts（V₄ モチーフ・音階・アルペジオ）、recipe の wave 層と sustain、内蔵楽器、lead/arp スロット | T41 | claude-A | done |
| T43 | ⑧ を音楽クリエイターに：系統（dance/song/ambient/chip）、定番の進行、メロディとアルペジオ、系統ごとのローカル DJ、楽器の選択、AI の対応 | T42 | claude-A | done |
| T44 | ⑧ 旋律のピアノロール（モチーフ変形のラベル付き）、ジャンル切り替えで次の小節から進行・旋律を更新 | T43 | claude-A | done |
| T39 | ⑧ のリズム編集 UI（ネックレスをタップして k・回転を変える） | T33 | claude-A | done |
| T45 | ⑧ 録音サンプルの切り出し位置（開始・長さ）の調整 UI | T32 | | todo |
| T46 | A：章構成を VISION・SPEC・ADR-019 に反映。home を章の目次にし、①〜⑧ の番号を廃止 | – | claude-A | done |
| T47 | A：章ページの共通テンプレート（問い→地図→触る→答え合わせ→深掘り）を `packages/ui/src/lesson.ts` に、章立てを `chapters.ts` に | T46 | claude-A | done |
| T48 | A：learn を章ページに分割（序・1・2・4・6・7 は旧 6 ステップを再構成、旧ハッシュを読み替え） | T47 | claude-A | done |
| T49 | A：3 章「五度を積む」と 5 章「音階」（theory/scale.ts：stackFifths・テトラコルド・WORLD_SCALES） | T47 | claude-A | done |
| T50 | B：theory に音律 `Temperament`（セント列、`Tuning` は既存の 12 音用と名前が衝突するため改名）と音律データ 10 種（12 平均律・三分損益・五声・ピタゴラス・中全音・純正・スレンドロ例・マカーム 2 例・ラーガ例、出典付き） | – | claude-A | done |
| T51 | B：4 章「音律の円」（1200 セントの円に各音律の音、単純な比の金の点、間隔の帯、3:2・5:4 からのずれ） | T50 | claude-A | done |
| T52 | B：比の格子・世界版（justLattice に音階・和音の領域、格子外の点） | T50 | | todo |
| T53 | B：6 章の拡充（笙の合竹など、格子と波形と不協和度で聴き比べ） | T52 | | todo |
| T54 | B：8 章「別の文法」（同じ旋律に機能和声・旋法和声・ドローンの 3 つの伴奏） | T49 | | todo |
| T55 | C：各章に「予想してから聴く」小問を 1〜2 問 | T48 | | todo |
| T56 | C：dj に音律・音階の選択（五声・琉球・スレンドロ）、ガムラン風の音色 | T50 | | todo |

## ブロッカー

- **作業環境で wasm32 ターゲットを取得できない**（static.rust-lang.org がプロキシで拒否）。WASM のビルドと確認は CI で行う。

## アイデア置き場（未承認）

- 和音の「閉じ具合」を数値化：リサージュ曲線の周期 = 比の分母の最小公倍数。これを協和度の別指標として表示。（lissajous に一部実装済み）
- 調律を連続パラメータ化（純正 ↔ 平均律をスライダーで補間）。
- 声部連結を「最小コストマッチング」として解き、その計算過程を可視化。
- 純正律の 5-limit 格子（3 と 5 の指数による 2D 格子）表示。トネッツとの対応を示す（トネッツは 5-limit 格子を 12 平均律で割ったもの）。
- クロマ時計の重心（= DFT 第 1 係数 / n）の軌跡を、進行ごとにギャラリー化。
- 「あなたの進行」を URL に埋めて共有（例 `?p=I-vi-IV-V&key=0`）。

## 作業ログ（新しいものを上に）

- 2026-12-06 / claude-A：T50・T51。theory/temperament.ts（`Temperament`、`fifthChain`、`TEMPERAMENTS`、`REFERENCE_RATIOS`、`primeExponents`）。4 章を「音律の円」に：世界の 10 音律を同じ書式で聴き比べ。スレンドロ・マカーム・ラーガは理想化した一例と明記。申し送り：T52 は `primeExponents` で比を格子に載せられる。

- 2026-12-06 / claude-A：T46〜T49（ADR-019）。サイトを「物理 → 素材 → 文法」の章立てに組み替え。home は章の目次、learn は共通テンプレートの章ページ（序〜7 章）。新規 3 章「五度を積む」（円に五度の星形、12 回目のコンマ）、5 章「音階」（西洋 3・五声 2・日本 4。日本の 4 音階は四度の枠＋中間音 1〜4 半音）、6 章に平行五度・四度堆積・自然七度・ドローン。ブラウザ（1200px・400px）で全章の再生と描画を確認。申し送り：フェーズ B は T50（Tuning 型）から。

- 2026-12-06 / claude-A：T44・T39。旋律のピアノロール（各モチーフの位置に e/I/R/RI と移調を表示、強拍の和音構成音に◯）。ネックレスのタップで打点を足し引き・中心で回転、k±・回転ボタン。ジャンル切り替えは次の小節で反映。サンプルの切り出し位置の調整は未着手（T45 に分離）。

- 2026-12-06 / claude-A：T42・T43。⑧ を「群論ミュージック・クリエイター」に（ADR-018）。J-POP・シティポップ・ローファイ・ヒーリング・オルゴール・ファミコン 2 種を追加。旋律はモチーフの V₄ 変形。ブラウザで全系統の再生・切り替えを確認。申し送り：旋律のピアノロール表示、ジャンル切り替え時のフレーズ即時更新は未実装（8 小節の区切りで反映）。

- 2026-12-06 / claude-A：T41。AI は指示 1 回につき 1 回だけ（自動呼び出しは廃止）。音はレシピ（JSON）を Opus 5.5 が設計しページ内で合成、ライブラリとキャッシュで再利用。模擬 API で 1 回目 Opus 呼び出し → 2 回目キャッシュ（0 トークン）を確認。

- 2026-12-06 / claude-A：アーティファクトでは録音が拒否される（マイク禁止の枠）→ 権限ポリシーで判定して録音ボタンを無効化し、ファイル読み込みと Pages 版を案内。AudioWorklet が無い枠でもエンジンが落ちないよう修正。T40：Pages 版で API キーによる AI DJ（模擬 API でツールのループと計画の反映を確認）。

- 2026-12-06 / claude-A：⑧ 群論 DJ を実装（T29〜T37）。ドラムは Rust/JS で合成してサンプルとして再生、録音サンプルも同じ経路。CI の Chrome で DJ も WASM で動作。アーティファクト（1 ファイル 70 KB）を公開し `sample` を宣言。申し送り：AI DJ の実環境での確認（T38）。アーティファクトの枠ではマイクが使えないので録音はファイル読み込みで代替。

- 2026-12-06 / claude-A：T28 進行プリセットを追加（王道・丸サ・小室・裏コード・バックドア・ブルース・アンダルシア終止・ナポリ・属七で五度圏一周 など 19 種）。parseRoman の機能（T/S/D）を長調のダイアトニック和音に限定（III7 や v7 に誤って機能が付いていた）。

- 2026-12-06 / claude-A：ユーザー承認により音色を実装。T24（音色モデル）・T25（合成器の一般化、Rust/JS、C ABI 変更）をマージ。T26/T27 を PR に。既定は鉄琴＋打鍵。実ブラウザの出力スペクトルで鉄琴の部分音（×2.757, ×5.404）を確認。申し送り：⑦純正の和声と「学ぶ」の不協和度は倍音列の音色で計算している（純正の利点は整数倍音で最大のため）。

- 2026-12-06 / claude-A：T21（プロローグ）・T22（純正律の格子）をマージ。T23 ⑦ 純正の和声を PR #6 に。ユーザーから「音が気持ち悪い（持続する倍音の強い音）」との指摘 → 音色の切り替え（T24〜T27）を提案中。

- 2026-12-06 / claude-A：PR #1 マージ、Pages デプロイ成功。T01〜T15 を done に。人間の指示で自己マージを許可（ADR-014、CLAUDE.md §5）。

- 2026-12-06 / claude-A：T15 `apps/learn` を追加（入口ページの先頭、全ページのナビにも追加）。スモークテスト対象に含めた。

- 2026-12-06 / claude-A：PR #1 を作成。CI（cargo test → WASM ビルド 42KB → typecheck → test → build → スモークテスト）が成功し、ヘッドレス Chrome で全アプリの合成が WASM で動くことを確認。CI の成果物（site）は artifact でダウンロードできる。
- 2026-12-06 / claude-A：T01〜T14 を統合ブランチ `agent/v0.1` に実装（タスクごとに 1 コミット）。TS テスト 28 件・Rust テスト 10 件が通過。各アプリを Playwright＋Chrome で開き、再生・操作・スクリーンショットとモバイル幅（400px）で確認。WebGPU はヘッドレスのスクリーンショットに写らないため、GPU テクスチャを読み戻して描画を確認（明るいピクセル約 1 万）。申し送り：Pages の有効化と PR のマージ、T16（WASM 実機確認）が最優先。
- 2026-12-06 / claude（設計）：リポジトリ初期化。`CLAUDE.md`, `docs/VISION.md`, `SPEC.md`, `PROGRESS.md`, `DECISIONS.md` を作成。
