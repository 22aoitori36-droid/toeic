// アプリ本体(js/css/html)を変更して公開したら、VERSION を上げること。
// data/*.json だけ変えた場合は上げなくてよい（開くたびに裏で更新される）。
const VERSION = 'v23';
const SHELL = `toeic-shell-${VERSION}`;
const DATA = 'toeic-data';
const IMG = 'toeic-img';
const FILES = [
  './', 'index.html', 'manifest.webmanifest',
  'css/style.css',
  'js/forms.js', 'js/app.js', 'js/pwa.js', 'js/plan.js', 'js/mock.js', 'js/storage.js', 'js/speech.js', 'js/srs.js', 'js/quiz.js',
  'js/segview.js', 'js/setquiz.js', 'js/part6.js', 'js/part7.js', 'js/part34.js', 'js/part1.js', 'js/vocablist.js', 'js/trhtml.js', 'js/reading.js', 'js/listeningtab.js',
  'js/vocab.js', 'js/vocabaudio.js', 'js/part5.js', 'js/listening.js', 'js/stats.js',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png', 'icons/favicon-32.png', 'icons/q-loop.svg',
];

const materials = ['vocab', 'part1', 'listening', 'part34', 'part5', 'part6', 'part7']
  .map(name => new URL(`data/${name}.json`, self.registration.scope).href);
const requests = new Map();

async function refresh(url) {
  const cache = await caches.open(DATA);
  const old = await cache.match(url);
  const response = await fetch(url, { cache: 'no-cache' });
  if (!response.ok) throw Error(`HTTP ${response.status}`);
  const etag = response.headers.get('ETag');
  if (old && etag && etag === old.headers.get('ETag')) return old;
  const body = await response.clone().text();
  if (old && !etag && body === await old.clone().text()) return old;
  const items = JSON.parse(body);
  if (!Array.isArray(items) || !items.length) throw Error('Empty material');
  await cache.put(url, response.clone());
  if (old) {
    const clients = await self.clients.matchAll();
    clients.forEach(client => client.postMessage({ type: 'material-updated' }));
  }
  return response;
}

function revalidate(url) {
  if (!requests.has(url)) {
    requests.set(url, refresh(url).finally(() => requests.delete(url)));
  }
  return requests.get(url);
}

self.addEventListener('install', event => {
  event.waitUntil(Promise.all([
    caches.open(SHELL).then(cache => cache.addAll(FILES.map(file => new Request(file, { cache: 'reload' })))),
    caches.open(DATA).then(cache => Promise.all(materials.map(async url => {
      if (!await cache.match(url)) await revalidate(url);
    })))
  ]));
});

self.addEventListener('message', event => {
  if (event.data?.type === 'apply-update') event.waitUntil(self.skipWaiting());
  if (event.data?.type === 'check-materials') {
    event.waitUntil(Promise.allSettled(materials.map(revalidate)).then(results => {
      event.ports[0]?.postMessage({ ok: results.every(result => result.status === 'fulfilled') });
    }));
  }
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
  if (materials.includes(req.url)) {
    const fresh = revalidate(req.url);
    e.waitUntil(fresh.then(() => {}, () => {}));
    e.respondWith(caches.open(DATA).then(async cache => (await cache.match(req)) || (await fresh).clone()));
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
  e.respondWith(caches.open(SHELL).then(cache => cache.match(req, { ignoreSearch: true })).then(hit => hit || fetch(req)));
});
