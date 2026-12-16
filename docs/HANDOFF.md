# 引き継ぎ
- feature/part2-mp3-pilot で Part 2 の 3 問（l001・l002・l003）の事前生成 MP3 試作版と再生・区間リピート・自動フォールバック仕組みを実装。sw.js は v39。
- 生成スクリプト scripts/generate_part2_mp3.py（Piper TTS en_US-lessac-medium・MITライセンス・無料／APIキー不要）で audio/p2/l001〜l003.mp3（64kbpsモノラル、計 197.9 KB）と data/part2-audio.json を生成。
- js/speech.js の playSegments が s.audio を優先再生し、失敗時や未登録 ID は自動で既存の音声合成にフォールバック。速度変更・A/B/C間隔・区間リピート・解答後の「問いだけ」「正解の応答だけ」にも対応。
- Part 2 開始画面に「固定音声の3問を試す（l001〜l003）」ボタンを追加。実機確認後に全体化（Azure無料枠等）やオフラインキャッシュ対象を判断予定。
