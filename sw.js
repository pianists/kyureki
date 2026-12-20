// 和時計・旧暦の PWA 用サービスワーカー
// ネットにつながっていれば常に最新のファイルを取り、取れたものを保存しておく。
// つながらないときは保存しておいたファイルで動く。
// ファイルを増やしたら PRECACHE に足し、CACHE の番号を上げてください。
const CACHE = 'kyureki-v1';
const PRECACHE = [
  './clock.html',
  './calendar.html',
  './css/base.css',
  './css/clock.css',
  './css/calendar.css',
  './js/koyomi.js',
  './js/clock.js',
  './js/app.js',
  './img/clock-icon.svg',
  './img/calendar-icon.svg',
  './clock.webmanifest',
  './calendar.webmanifest'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(PRECACHE)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((cache) => cache.put(req, copy));
        }
        return res;
      })
      .catch(() => caches.match(req, { ignoreSearch: true }))
  );
});
