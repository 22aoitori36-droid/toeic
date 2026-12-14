# Q Loop English（TOEIC学習PWA）

**作業前に `docs/TASKS.md` を読むこと。自分の担当以外は変更しないこと。**

> このファイルと `AGENTS.md` は同じ内容に保つ。どちらかを変えたら、もう一方も同じように変えること。
> （Claude Code は `CLAUDE.md`、Codex と Antigravity は `AGENTS.md` を読む）

## 概要

- 個人用の無料TOEIC学習アプリ。サーバー・ログイン・課金なし。iPhoneのホーム画面に追加して使うPWA。
- 公開URL：https://studycraft-jp.github.io/qloop-english/ （GitHub Pages、`main` の直下を公開）
- ビルド不要。素のHTML／CSS／JavaScript（ES Modules）。外部ライブラリは使わない。
- 画面はすべて日本語。文言を変えるときは、既存の言い回し（です・ます調、短い案内文）に合わせる。

## ファイル構成

```
index.html / manifest.webmanifest / sw.js
css/style.css            共通CSS（方眼ノート風、ダークモード対応）
js/app.js                タブ切替、data/*.json の読み込み
js/storage.js            localStorage の読み書き（load / save / getSettings）
js/srs.js                間隔反復（箱0〜5）
js/speech.js             読み上げ（Web Speech API）
js/vocab.js, vocablist.js   単語帳（フラッシュカード）、単語一覧
js/quiz.js, setquiz.js      4択の共通部品（単問／セット問題）
js/segview.js, trhtml.js     パート切替ボタン付きの画面、訳の表示部品
js/reading.js, part5.js, part6.js, part7.js          リーディング
js/listeningtab.js, listening.js, part1.js, part34.js リスニング
js/stats.js              記録タブ、設定、バックアップ
data/*.json              単語・問題（vocab / part1 / part5 / part6 / part7 / part34 / listening）
img/p1/                  Part 1 の写真（出典は data/part1.json に記載）
```

## 守ること

- **localStorage のキーは `toeic.` で始まる。** 主なキー：`srs`、`wrong`、`log`、`genre`、`flag`、`settings`、`ui.reading`、`ui.listening`。バックアップの書き出し・読み込みは `toeic.*` を丸ごと扱う。キーを増やすときは、共通の保存の仕組みを使う。
- **既存の学習履歴を消さない。** キー名や形を変えるときは、古いデータの移行を必ず付ける。
- **`sw.js` の `VERSION`：** `js/`、`css/`、`index.html`、アイコンを変えたら、`'v10'` → `'v11'` のように必ず上げる。上げないと、iPhone に古いアプリが残る。`data/*.json` だけの変更なら上げなくてよい。新しい JS ファイルは `sw.js` の `FILES` にも追加する。
- **データの `id` は変えない。** 学習記録と結びついている（単語は `v001`〜、Part 5 は `p001`〜など）。追加するときは、続きの番号を使う。
- 単語・問題は、オリジナルの例文・例題にする。市販の問題集や公式問題の文を写さない。
- 公開リポジトリなので、APIキー、トークン、個人のメールアドレス、本名、学校名をコード・データ・コミットメッセージに入れない。コミットのメールは、GitHub の noreply アドレスを使う。
- `main` に直接コミットしない。`docs/TASKS.md` のブランチ名で作業する。

## 学習データの保存

`js/storage.js` の共通関数を使う。関数へのキー指定は `toeic.` を除いた名前（例：`settings`）にする。独自の保存形式を増やさず、学習データを画面から直接 `localStorage` に書き込まない。

| キー | 内容 |
|---|---|
| `toeic.srs` | 単語の間隔反復の記録 |
| `toeic.flag` | わからない単語のチェック |
| `toeic.log` | 日別の学習記録。Part 2 は `ls` |
| `toeic.wrong` | 問題ごとの間違い回数 |
| `toeic.genre` | ジャンル別の正解数・解答数 |
| `toeic.settings` | アプリの設定 |
| `toeic.ui.reading` | 最後に開いたリーディングのパート |
| `toeic.ui.listening` | 最後に開いたリスニングのパート |
| `toeic.solved` | 解いた問題のIDを `1` で記録 |
| `toeic.qflag` | わからなかった問題のIDを `1` で記録。手動で外すまで保持 |
| `toeic.known` | 覚えた単語のIDを `1` で記録。間隔反復の「定着」とは別 |
| `toeic.ui.installGuide` | ホーム画面への案内を閉じたか。`{ dismissed: true }` または `{ dismissed: false }` |
| `toeic.schema` | データの版。未設定は版1、移行後は版2 |

- `load('known', {})` は保存値を読み、未保存・壊れたJSON・想定外の型なら第2引数を返す。
- `save('ui.installGuide', { dismissed: true })` は値をJSONで保存し、成功なら `true`、失敗なら `false` を返す。
- 現在の値を変更する場合は `update('settings', {}, current => ({ ...current, rate: 0.9 }))` のように最新の値を読み、その場で同期的に更新する。コールバックは保存する値を返し、`update` の戻り値は `save` と同じ。
- 新機能では `getSolved` / `markSolved`、`getQuestionFlags` / `setQuestionFlag`、`getKnownWords` / `setKnownWord`、`getInstallGuide` / `setInstallGuideDismissed` を使う。チェックを外したIDは保存しない。

アプリ起動時に `toeic.schema` を確認する。版がないデータは版1として扱い、`toeic.wrong` の問題IDを `toeic.solved` に追加する。元の記録を保ち、書き込みが成功したら版2にする。再実行しても同じ結果になる。旧バックアップの復元後にも同じ移行を行う。過去に正解した問題は、間違い記録が残っているものを除き「新規」扱いになる。

## 動作確認

```
python -m http.server 8000
```

ブラウザで `http://localhost:8000` を開く（`file://` では JSON を読めない）。Service Worker が古い版を返すことがあるので、確認前に Ctrl+Shift+R か、別のポート番号を使う。確認が終わったら、サーバーは自分で止める。
