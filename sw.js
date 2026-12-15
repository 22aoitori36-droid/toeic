// アプリ本体(js/css/html)を変更して公開したら、VERSION を上げること。
// data/*.json だけ変えた場合は上げなくてよい（開くたびに裏で更新される）。
const VERSION = 'v16';
const SHELL = `toeic-shell-${VERSION}`;
const DATA = 'toeic-data';
const IMG = 'toeic-img';
const FILES = [
  './', 'index.html', 'manifest.webmanifest',
  'css/style.css',
  'js/app.js', 'js/mock.js', 'js/storage.js', 'js/speech.js', 'js/srs.js', 'js/quiz.js',
  'js/segview.js', 'js/setquiz.js', 'js/part6.js', 'js/part7.js', 'js/part34.js', 'js/part1.js', 'js/vocablist.js', 'js/trhtml.js', 'js/reading.js', 'js/listeningtab.js',
  'js/vocab.js', 'js/part5.js', 'js/listening.js', 'js/stats.js',
  'data/vocab.json', 'data/part5.json', 'data/part6.json', 'data/part7.json', 'data/part34.json', 'data/part1.json', 'data/listening.json',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png', 'icons/favicon-32.png', 'icons/q-loop.svg',
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(SHELL).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith('toeic-shell-') && k !== SHELL).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;

  // 模試は開いた時だけ取得。最新版を優先し、オフライン時は前回の内容を使う。
  if (new URL(req.url).pathname.includes('/data/mock')) {
    e.respondWith((async () => {
      const cache = await caches.open(DATA);
      try {
        const res = await fetch(req, { cache: 'no-cache' });
        if (res.ok) {
          await cache.put(req, res.clone()).catch(() => {});
          return res;
        }
      } catch { /* 通信できない場合はキャッシュを確認 */ }
      return (await cache.match(req)) || Response.error();
    })());
    return;
  }
  if (new URL(req.url).pathname.includes('/data/')) {
    // データ: 保存済みを即表示しつつ、裏で最新版を取得（stale-while-revalidate）
    e.respondWith(caches.open(DATA).then(async cache => {
      const hit = await cache.match(req);
      const fresh = fetch(req).then(res => { if (res.ok) cache.put(req, res.clone()); return res; }).catch(() => null);
      return hit || (await fresh) || new Response('[]', { headers: { 'Content-Type': 'application/json' } });
    }));
    return;
  }
  if (new URL(req.url).pathname.includes('/img/')) {
    // 写真: 保存済み優先。なければ取得して保存（バージョンが変わっても残す）
    e.respondWith(caches.open(IMG).then(async cache => {
      const hit = await cache.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok) cache.put(req, res.clone());
      return res;
    }));
    return;
  }
  // 本体: 保存済み優先
  e.respondWith(caches.match(req, { ignoreSearch: true }).then(hit => hit || fetch(req)));
});
