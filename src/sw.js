// Service Worker。scripts/build.mjs が版番号とファイル一覧を埋め込み、dist/sw.js として出力する。
// 起動に必要なファイルをすべてキャッシュし、オフラインでも起動できるようにする。
// 新しい版は起動時にバックグラウンドで取得・有効化し、次回起動時から使われる。
// 古い版のキャッシュを消すときは、手帳のキャッシュ（PREFIX で始まるもの）だけを消す。
// 同じ公開場所にある旧アプリのキャッシュには触らない。
const PREFIX = 'techo-app-';
const CACHE = PREFIX + '__VERSION__';
const FILES = __FILES__;
const VERSION = '__BUILD__';

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE)
    .then(cache => cache.addAll(FILES.map(file => new Request(file, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(key => key.startsWith(PREFIX) && key !== CACHE).map(key => caches.delete(key))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  // この Service Worker の範囲（手帳の公開場所）の外は扱わない。
  if (!request.url.startsWith(self.registration.scope)) return;
  event.respondWith(caches.open(CACHE).then(async cache => {
    // 画面の読み込みは常にキャッシュ済みのアプリ本体を返す（1ページのアプリのため）。
    const cached = await cache.match(request.mode === 'navigate' ? './' : request, { ignoreSearch: true });
    return cached ?? fetch(request);
  }));
});

// メニューの「最新版に更新」から聞かれたら、この Service Worker の版を答える（表示中の画面の版と比べるため）。
self.addEventListener('message', event => { if (event.data === 'version') event.ports[0]?.postMessage(VERSION); });
