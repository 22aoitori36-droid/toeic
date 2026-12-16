# 引き継ぎ
- feature/vocab-ja-4001-5000 で単語聞き流し用の日本語固定 MP3（VOICEVOX:No.7 ノーマル・speaker=29）全 5,000 語（v001〜v5000、合計約 46.0 MB）を完了。
- このブランチは v001〜v5000 をすべて含んでいるため、main へマージすれば全 5,000 語が反映される。
- 今後単語を追加した場合は `python scripts/generate_vocab_ja_voicevox.py all` で未生成分のみ差分生成可能。
