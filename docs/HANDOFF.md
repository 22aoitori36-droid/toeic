# 引き継ぎ
- feature/fix-ja-mp3-ios で聞き流し再生開始時に同期で unlockAudio() を呼び、iPhone Safari で await 前に AudioContext を有効化。sw.js は v46。
- data/vocab-audio.json・data/part2-audio.json・MP3 取得に `{ cache: 'no-cache' }` を付与し、GitHub Pages の HTTP キャッシュ残りを解消。
- iPhone 実機で「単語 → 聞き流し」の先頭10語（VOICEVOX:No.7）の再生を確認予定。
