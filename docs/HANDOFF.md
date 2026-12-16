# 引き継ぎ
- feature/vocab-ja-azure で Kokoro 生成の日本語 MP3（漢字誤読）を削除し、Azure Speech 無料枠（Free F0・ja-JP-NanamiNeural）用の生成スクリプト scripts/generate_vocab_ja_mp3.py を整備。sw.js は v44。
- API キーは環境変数（AZURE_SPEECH_KEY / AZURE_SPEECH_REGION）からのみ読み込み、リポジトリには一切置かない。未生成IDのみ差分生成＋45万文字安全上限付き。
- キー取得後、まず `python scripts/generate_vocab_ja_mp3.py 10` で先頭10語を試作・確認予定。
