# 引き継ぎ
- feature/fix-ios-interrupted で iOS Safari の speechSynthesis 後に AudioContext が 'interrupted' 状態になる問題に対応（state !== 'running' で再開）。sw.js は v47。
- js/vocabaudio.js で vocab-audio.json 読込完了時に表示を更新し、「日本語固定音声」タグを即表示。
- iPhone 実機で「単語 → 聞き流し」の先頭10語（VOICEVOX:No.7）の再生を確認予定。
