// Service Worker。scripts/build.mjs がファイル一覧だけを埋め込み、dist/sw.js として出力する。
// モバイル通信を減らすため、更新は「最新版に更新」を押したときだけ行う（spec.md 第17章）。
// - この中身は版によって変わらない（版の日時などを入れない）。Chrome が約24時間に1回 sw.js を確認しても、
//   中身が同じなので入れ替わらず、アプリのファイル一式のダウンロードも起きない。
// - アプリのファイルは、すべて「今の版」の控え（キャッシュ）から返し、控えがあるときはネットワークに取りに行かない。
// - 「最新版に更新」で聞かれたときだけ、同じ公開場所の version.json を見て、新しい版があればファイル一式を
//   新しい控えにそろえる。画面が入力を保存できたら、今の版をその控えに切り替える。途中で失敗したら今の控えを残す。
// - 古い控えを消すときは、手帳の控え（PREFIX で始まるもの）だけを消す。同じ公開場所にある旧アプリの控えには触らない。
const PREFIX = 'techo-app-';
const META = PREFIX + 'meta';   // 今の版の控えの名前と版を覚えておく場所
const FILES = __FILES__;       // 控えに入れるアプリのファイル（'./' はアプリ本体）

let current = null; // { cache, version }（読み込んだら覚えておく）
async function readCurrent() {
  if (current && await caches.has(current.cache)) return current;
  const saved = await (await caches.open(META)).match('current');
  const value = saved ? await saved.json() : null;
  current = value && await caches.has(value.cache) ? value : null;
  return current;
}
async function setCurrent(value) {
  await (await caches.open(META)).put('current', new Response(JSON.stringify(value), { headers: { 'Content-Type': 'application/json' } }));
  current = value;
}
/** 手帳の控えのうち、今の版と keep 以外を消す（旧アプリの控えには触らない）。 */
async function removeOthers(keep) {
  const keys = await caches.keys();
  await Promise.all(keys.filter(key => key.startsWith(PREFIX) && key !== META && key !== current?.cache && key !== keep).map(key => caches.delete(key)));
}
/** 公開場所の新しい版の情報（ブラウザーの控えは使わない）。 */
async function remoteVersion() {
  const response = await fetch(new Request('version.json', { cache: 'no-store' }));
  if (!response.ok) throw new Error('版の情報を読めませんでした。');
  const { version } = await response.json();
  if (typeof version !== 'string' || !version) throw new Error('版の情報が正しくありません。');
  return version;
}
/** 版 version のファイル一式を新しい控えにそろえる。すべてそろわなければ、その控えを消して失敗にする。 */
async function download(version) {
  const name = PREFIX + 'v' + version.replace(/[^0-9]/g, '');
  await removeOthers();
  try {
    const responses = await Promise.all(FILES.map(async file => {
      const response = await fetch(new Request(file, { cache: 'no-store' }));
      if (!response.ok) throw new Error('ファイルを読めませんでした。');
      return response;
    }));
    // 公開の途中で、版の情報とアプリ本体の版が食い違っていないか確かめる。
    const html = await responses[FILES.indexOf('./')].clone().text();
    if (!html.includes(`<meta name="app-version" content="${version}">`)) throw new Error('版がそろっていません。');
    if (current?.cache === name) return name; // 同じ版の控えがすでに今の版
    await caches.delete(name);
    const cache = await caches.open(name);
    await Promise.all(FILES.map((file, i) => cache.put(file, responses[i])));
    return name;
  } catch (error) {
    if (current?.cache !== name) await caches.delete(name);
    throw error;
  }
}

// 初めて入れるとき（今の版の控えがないとき）だけ、ネットワークから読み込んで控えを作る。
self.addEventListener('install', event => {
  event.waitUntil((async () => {
    if (!await readCurrent()) {
      const version = await remoteVersion();
      await setCurrent({ cache: await download(version), version });
    }
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil(readCurrent().then(() => removeOthers()).then(() => self.clients.claim()));
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  // この Service Worker の範囲（手帳の公開場所）の外は扱わない。
  if (!request.url.startsWith(self.registration.scope)) return;
  event.respondWith((async () => {
    const now = await readCurrent();
    if (now) {
      // 画面の読み込みは常に控えのアプリ本体を返す（1ページのアプリのため）。
      const cached = await (await caches.open(now.cache)).match(request.mode === 'navigate' ? './' : request, { ignoreSearch: true });
      if (cached) return cached;
    }
    return fetch(request);
  })());
});

// 画面からの問い合わせ（MessageChannel で答える）。
// - { type: 'check', version }：新しい版を確かめ、あればファイル一式をそろえる。
//   答え：{ status: 'latest' } / { status: 'ready', cache, version } / { status: 'error' }
// - { type: 'switch', cache, version }：今の版を切り替え、古い控えを消す。答え：{ status: 'switched' } / { status: 'error' }
// - 'version'：今の版を答える（以前の版の画面の「最新版に更新」が使う）。
let checking = null;
self.addEventListener('message', event => {
  const port = event.ports[0], data = event.data;
  if (!port) return;
  const job = (async () => {
    if (data === 'version') return (await readCurrent())?.version ?? '';
    if (data?.type === 'check') {
      // 同時に押されても、確認とダウンロードは1回だけ行う。
      checking ??= (async () => {
        const now = await readCurrent(), latest = await remoteVersion();
        if (latest === now?.version) return now;
        return { cache: await download(latest), version: latest };
      })().finally(() => { checking = null; });
      const target = await checking;
      return target.version === data.version ? { status: 'latest' } : { status: 'ready', ...target };
    }
    if (data?.type === 'switch' && typeof data.cache === 'string' && data.cache.startsWith(PREFIX) && data.cache !== META && await caches.has(data.cache)) {
      await setCurrent({ cache: data.cache, version: data.version });
      await removeOthers();
      return { status: 'switched' };
    }
    throw new Error('対応していない問い合わせです。');
  })();
  event.waitUntil(job.then(answer => port.postMessage(answer), () => port.postMessage({ status: 'error' })));
});
