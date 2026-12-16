# 引き継ぎ
- feature/part2-mp3-smooth で固定 MP3 の区間再生を Web Audio API（AudioContext + AudioBufferSourceNode）へ移行し、iPhone Safari の timeupdate（約0.25秒間隔）由来のぶつ切り・音漏れを解消。sw.js は v40。
- scripts/generate_part2_mp3.py のクリップ間無音を 0.15s → 0.40s・語尾マージン 0.08s に拡大し、audio/p2/l001〜l003.mp3（計 214.2 KB）と data/part2-audio.json を再生成済み。
- デコード済み AudioBuffer をメモリキャッシュするため、区間リピートや「問いだけ」「正解の応答だけ」の再再生も即応。
