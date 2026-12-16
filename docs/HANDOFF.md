# 引き継ぎ
- feature/vocab-ja-mp3-pilot で単語の聞き流し用・日本語固定 MP3 試作版（先頭 10 語 v001〜v010、計 331.8 KB）を実装。sw.js は v43。
- scripts/generate_vocab_ja_mp3.py（Kokoro ONNX jf_alpha・Apache 2.0・無料／APIキー不要）で audio/ja/v001〜v010.mp3 と data/vocab-audio.json を生成。
- js/vocabaudio.js が data/vocab-audio.json を読み込み、該当単語は Web Audio API で固定 MP3 を再生（未対応単語は既存の日本語音声合成へ自動フォールバック）。
- iPhone の「単語 → 聞き流し」の先頭10語で日本語の自然さを確認後、範囲拡大や英語側との組み合わせを判断予定。
