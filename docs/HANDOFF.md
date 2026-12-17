# 引き継ぎメモ（2026-12-17 更新）

- 目的：問題数の増量（計画は `Q Loop English 問題数 目標と増量計画` 参照。依頼文の型・MP3手順もそこ）。作業は Claude Code。コミットは noreply、main直コミット禁止。
- 完了・push済み（PR未マージ。Webで Merge する）: `feature/part6-add-2026-12-17`（Part 6 に s651〜s663、13文書・52問 → 63文書・252問）、`feature/part7-add-2026-12-17`（Part 7 に s758〜s768、11セット・46問 → 68セット・250問）、`feature/part2-add-2026-12-17`（Part 2 応答問題 l251〜l299、49問 → 応答200問。type=talk の99問は据え置き、計299件。Piper MP3 196ファイルを audio/p2/ に生成、data/part2-audio.json 登録済み）。
- 検証済み：新規分すべて、ID重複・選択肢4つ（Part 2 は3つ）・choices_ja・本文と訳の行数・空欄番号・`python scripts/check_part7_evidence.py`（NG 0）を確認。答えを伏せて別AIに解かせた147問中146問が一致（不一致 s764-2 は解答側のミスで正解は C）。Part 2 の解説49件は全部目視で確認。未確認：ブラウザ表示、iPhone実機の再生、Part 2 の音の聞こえ方。
- 追加確認（問題追加はせず検証のみ）：Part 1 既存100問は答えを伏せて別AIに写真を見せて解かせ100/100一致（ph081 の選択肢D「walking」だけ表現がゆるい。未変更）。Part 3・4 既存134セット・402問は401問一致（c316-2 は解答側のミスで正解 C）。解説・和訳の照合で4か所を修正し `fix/part34-review-2026-12-17` に push 済み（t437-2 の選択肢・解説、c359 の『10パーセント』削除と音声作り直し、c354-2 の訳、c365 の訳）。Part 3・4 は増量しないことにした（各201問のまま）。
- 注意：`data/part6.json`・`data/part7.json` は CRLF・インデント2、`data/listening.json` は LF・インデント1（書式が違うと全行差分になる）。Part 6 は1文書=4問、挿入文は `[n]` の空欄が1文。Part 7 は本文1行=1段落で、`evidence` は1行にだけ含まれる語句。`data/*.json` と `audio/` だけの変更は `sw.js` の版上げ不要。
- 次の一手：PRをマージ（`feature/part2-add-2026-12-17`・`feature/part6-add-2026-12-17`・`feature/part7-add-2026-12-17`・`docs/handoff-2026-12-17`・`feature/part34-docs-2026-12-17`〔docs/AUDIO.md〕・`fix/part34-review-2026-12-17`）。マージ後、公開URLで Part 2 の `l251` 以降と Part 3 の `c359` の再生、Part 6・7 の新問題の表示を実機で確認する。広告などで収益化するなら `en_US-ryan-medium`（CC BY-NC-SA）を差し替える（docs/AUDIO.md 参照）。
