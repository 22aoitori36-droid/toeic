# 学習データの保存（localStorage）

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

