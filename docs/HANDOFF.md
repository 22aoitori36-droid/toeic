# 引き継ぎメモ

- 完了: B1吹き出しQアイコン（favicon 16/32、apple-touch-icon 180、PWA 192/512・maskable 512、SVG）・OGP画像（1200×630）・meta/OGP/Twitter Card説明文を更新し、`manifest.webmanifest` の `theme_color` を `#FAF7F0` へ統一、`sw.js` を `v72` へ更新（`icons/favicon-16.png`・`icons/icon-512-maskable.png`・`img/ogp.png` をオフラインキャッシュ対象に追加）。
- 収録数確認: `data/vocab.json` は 5,000語、`data/mock-index.json` は 3回分（`mock01`〜`mock03`）で説明文と一致。問題数は説明文・OGP・ヘッダーに記載なし。
- 変更ファイル: `icons/favicon-16.png`, `icons/favicon-32.png`, `icons/apple-touch-icon.png`, `icons/icon-192.png`, `icons/icon-512.png`, `icons/icon-512-maskable.png`, `icons/q-loop.svg`, `img/ogp.png`, `index.html`, `manifest.webmanifest`, `sw.js`, `privacy.html`, `terms.html`, `docs/CREDITS.md`, `docs/HANDOFF.md`。
- 未確認（実機・外部）: 公開後の iPhone Safari / Android Chrome でのホーム画面追加アイコン表示、X/LINE等のSNSクローラーによるOGPカード実表示、オフライン時の実機SW更新。
