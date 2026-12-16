# 引き継ぎ
- feature/en-mp3-mock で模試（第1回ハーフ模試 リスニング 50 問・28 グループ、約 3.1 MB）の英語固定 MP3（Piper TTS lessac / ryan）と data/mock-audio.json を生成・反映。sw.js は v52。
- このブランチには Part 1（100問）・Part 2（250問）・Part 3・4（134セット）・模試（50問）・日本語選択 UI 削除がすべて含まれているため、これ1本を main にマージすれば一括反映される。
- 今後 mock02 / mock03 や短問を追加した際も、各生成スクリプトの `all` 実行で未生成分のみ差分生成可能。
