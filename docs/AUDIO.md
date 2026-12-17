# 音声の作り方（固定MP3）

2026年12月17日時点。問題を増やしたあとに、未生成のIDだけを差分で生成する。ライセンスと出典の確認は [CREDITS.md](CREDITS.md)。

## 英語（Part 1〜4・模試・単語）

- エンジン：Piper TTS（ローカル実行、無料、APIキー不要）。確認した版は `piper-tts 1.9.2`（`pip show piper-tts`）。モデルは初回に Hugging Face の `rhasspy/piper-voices`（`main`）から取得し、OSの一時フォルダ `piper-models/` に置く。モデルのハッシュは記録していない。
- 変換：ffmpeg（PATH、なければ `imageio-ffmpeg`）で `-ac 1 -ar 22050 -b:a 64k -af apad=pad_dur=0.05`。モノラル、22.05kHz、64kbps、末尾に0.05秒の無音。新しい音声も、必ずこの設定で作る（声・速度・音量をそろえるため）。速度などの調整は行っていない（Piper の既定）。
- 話者：Part 1・2・単語は `en_US-lessac-medium`（女性）。Part 3・4 は、セットの話者を `speakers` の順に割り当てる。女性は lessac → amy、男性は ryan → joe の順で、同じ性別が3人以上なら先頭に戻る。Part 4 は話者が1人で、`gender` が female なら lessac、male なら ryan（現在は女性37件・男性30件）。模試は lessac と ryan。
- 区切り：Part 3・4 は台本の1行（`lines[i]`）ごとに1ファイル。Part 2 は「問い」と選択肢（A〜C）を別ファイルにする（`l001_0` が問い、`_1`〜`_3` が選択肢）。Part 1 は選択肢ごと（`ph001_0`〜`_3`）。再生側が区間の頭から終わりまでをそのまま鳴らし、間隔はアプリが空ける。

## ファイルと対応表

| 範囲 | 置き場所 | 命名 | 対応表 | 生成コマンド |
|---|---|---|---|---|
| Part 1 | `audio/p1/` | `ph001_0.mp3`〜 | `data/part1-audio.json` | `python scripts/generate_part1_mp3.py all` |
| Part 2 | `audio/p2/` | `l001_0.mp3`〜（0=問い、1〜3=選択肢） | `data/part2-audio.json` | `python scripts/generate_part2_mp3.py all` |
| Part 3・4 | `audio/p34/` | `c301_0.mp3`、`t401_0.mp3`（行番号） | `data/part34-audio.json` | `python scripts/generate_part34_mp3.py all` |
| 模試 | `audio/mock/` | `m01-001_0.mp3`（最初の問題ID_行番号） | `data/mock-audio.json` | `python scripts/generate_mock_mp3.py all` |
| 単語（英） | `audio/en/` | `v001.mp3` | `data/vocab-audio.json` | `python scripts/generate_vocab_en_mp3.py all` |

- IDを指定して作ることもできる：`python scripts/generate_part34_mp3.py c368 c369`。作り直すときは `--force`。
- 対応表に無いIDは、アプリが自動でブラウザの音声合成に切り替える（壊れない）。
- `data/*.json` と `audio/` だけの変更なら `sw.js` の `VERSION` は上げない。
- 現在の容量：en 40MB、ja 57MB、mock 12MB、p1 9.7MB、p2 26MB、p34 34MB（Part 2 は l299 まで）。

## 日本語（単語の聞き流し）

- VOICEVOX:No.7 ノーマル（`speaker=29`）。VOICEVOX を起動してから `python scripts/generate_vocab_ja_voicevox.py all`。出力は `audio/ja/`。
- クレジット「VOICEVOX:No.7」は [terms.html](../terms.html) と聞き流し画面に表示している。
- `scripts/generate_vocab_ja_mp3.py` は Azure Speech 用の旧スクリプト。Azure製の収録ファイルは0件（CREDITS.md 参照）。使わない。

## Part 3・4 を増やすとき

1. `data/part34.json` に追記（Part 3 は `c368`〜、Part 4 は `t468`〜。話者の `name` は Woman／Man など、`gender` は female／male）。
2. `python scripts/generate_part34_mp3.py <追加したID>` で音声を作る。
3. 対応表の件数と `audio/p34/` のファイル数が、台本の行数と合うことを確認する。

## 要確認（公開・収益化の前）

- `en_US-ryan-medium`（Part 3・模試）の学習データは CC BY-NC-SA 4.0（非商用）。広告などの収益化をする場合は、使い続けてよいか、別の声に差し替えるかを先に決める。
- `en_US-lessac-medium` は Blizzard 2013 の研究用データ契約、`en_US-amy-medium` は個別ライセンス未確認。詳細は CREDITS.md。
