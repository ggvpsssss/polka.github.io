/* Полка — офлайн-кеш и автообновление.
   Страница (index.html) всегда берётся из сети, если сеть есть: так после обновления
   приложения человек сразу видит новую версию, а не старую из кэша.
   Остальные файлы — из кэша с тихим обновлением в фоне (stale-while-revalidate). */
const CACHE = 'polka-v10';
const FILES = [
  './',
  './index.html',
  './style.css',
  './app.js',
  './products.js',
  './recipes.js',
  './recipes2.js',
  './manifest.webmanifest',
  './icon-192.png',
  './icon-512.png'
];

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    try {
      const c = await caches.open(CACHE);
      // cache.add возвращает promise — ждём каждый файл отдельно,
      // иначе при ошибке одного файла не кэшируется вообще ничего
      await Promise.all(FILES.map(f => c.add(new Request(f, { cache: 'reload' })).catch(() => null)));
    } catch (err) {}
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function put(req, res) {
  const copy = res.clone();
  caches.open(CACHE).then(c => c.put(req, copy)).catch(() => {});
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;

  const accept = req.headers.get('accept') || '';
  const isPage = req.mode === 'navigate' || accept.indexOf('text/html') !== -1;

  if (isPage) {
    // сеть важнее: обновились — увидим сразу
    e.respondWith(
      fetch(req, { cache: 'no-store' })
        .then(res => { put(req, res); return res; })
        .catch(() => caches.match('./index.html').then(hit => hit || caches.match('./')))
    );
    return;
  }

  e.respondWith(
    caches.match(req).then(hit => {
      const net = fetch(req).then(res => { put(req, res); return res; }).catch(() => hit);
      return hit || net;
    })
  );
});
