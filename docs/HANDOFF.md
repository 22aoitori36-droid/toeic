# 引き継ぎ
- feature/vocab-ja-voicevox で VOICEVOX:No.7（アナウンス・speaker=30）による単語聞き流し用の日本語固定 MP3 試作版（v001〜v010、10語計 81.2 KB）を生成・反映。sw.js は v45。
- 利用規約（terms.html）と聞き流し画面（js/vocabaudio.js）に「VOICEVOX:No.7」のクレジット表記を追加済み。
- 生成スクリプト scripts/generate_vocab_ja_voicevox.py はローカル VOICEVOX（127.0.0.1:50021）を使い、未生成IDの差分生成にも対応。
- iPhone 実機で「単語 → 聞き流し」の先頭10語を確認後、全体化（約40 MB見積もり）や Task 5（模試追加）へ進む予定。
