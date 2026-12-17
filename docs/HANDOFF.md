# 引き継ぎメモ

- 完了: iOS Safari / Android Chrome / SNS のアイコン・OGPキャッシュ対策として、`index.html`・`privacy.html`・`terms.html`・`manifest.webmanifest` のアイコン・マニフェスト・OGP参照URLに `?v=b1` を付与し、`sw.js` を `v73` へ更新（`sw.js` の `cache.match(req, { ignoreSearch: true })` によりオフライン動作も維持）。
- 変更ファイル: `index.html`, `manifest.webmanifest`, `privacy.html`, `terms.html`, `sw.js`, `docs/HANDOFF.md`。
- 未確認（実機）: マージ・公開後の iPhone Safari / Android Chrome で「ホーム画面に追加」時の新B1アイコン即時表示。
