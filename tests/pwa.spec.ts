import { expect, type APIRequestContext, type BrowserContext, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { activeTab, open, savedActive, test } from './helpers';

async function controlled(page: import('@playwright/test').Page) {
  await page.evaluate(() => navigator.serviceWorker.ready);
  if (!(await page.evaluate(() => !!navigator.serviceWorker.controller))) await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
}

test('manifest・アイコン・Service Worker がそろい、名前は「手帳」、色は #121212', async ({ page, request }) => {
  await open(page);
  const manifest = await (await request.get('manifest.webmanifest')).json();
  expect(manifest).toMatchObject({ name: '手帳', short_name: '手帳', display: 'standalone', theme_color: '#121212', background_color: '#121212', start_url: './', scope: './' });
  for (const icon of manifest.icons) expect((await request.get(icon.src)).ok()).toBe(true);
  expect(await page.locator('meta[name="theme-color"]').getAttribute('content')).toBe('#121212');
  await controlled(page);
});

test('オフラインで再読み込みしても起動し、保存したタブで開く', async ({ page, context }) => {
  await open(page);
  await controlled(page);
  await page.getByRole('tab', { name: '毎日' }).click();
  await expect.poll(() => savedActive(page)).toBe('daily');
  await context.setOffline(true);
  await page.reload();
  await expect(activeTab(page)).toHaveText('毎日');
  await context.setOffline(false);
});

test('古い版のキャッシュは手帳のものだけ消し、旧アプリのキャッシュは残す', async ({ page }) => {
  await open(page);
  await controlled(page);
  await page.evaluate(async () => {
    await (await caches.open('memo-v6')).put('/memo-test', new Response('memo'));
    await (await caches.open('hibi-yotei-old')).put('/schedule-test', new Response('schedule'));
    await (await caches.open('techo-app-old')).put('/old', new Response('old'));
    for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister();
  });
  await page.reload();
  await controlled(page);
  await expect.poll(() => page.evaluate(() => caches.keys())).not.toContain('techo-app-old');
  const keys = await page.evaluate(() => caches.keys());
  expect(keys).toEqual(expect.arrayContaining(['memo-v6', 'hibi-yotei-old']));
  expect(keys.filter(k => k.startsWith('techo-app-') && k !== 'techo-app-meta')).toHaveLength(1);
});

/* ---------- 更新は「最新版に更新」を押したときだけ（モバイル通信を減らす。spec.md 第17章） ---------- */
const meta = (page: Page) => page.locator('meta[name="app-version"]').getAttribute('content');
const NEW_VERSION = '2099.01.01 00:00:00.000';
/** 公開場所に新しい版があることにする（ネットワークへの読み込みだけを差し替える。控えからの読み込みには効かない）。 */
async function publish(context: BrowserContext, request: APIRequestContext, hits: string[], broken?: string) {
  const html = (await (await request.get('index.html')).text()).replace(/<meta name="app-version" content="[^"]+">/, `<meta name="app-version" content="${NEW_VERSION}">`);
  await context.route('**/*', route => {
    const path = new URL(route.request().url()).pathname;
    hits.push(path);
    if (path === '/version.json') return route.fulfill({ json: { version: NEW_VERSION } });
    if (path === '/' || path === '/index.html') return route.fulfill({ body: html, contentType: 'text/html' });
    if (path === broken) return route.abort();
    return route.continue();
  });
}
const menu = (page: Page) => page.getByRole('dialog', { name: 'メニュー' });
const toast = (page: Page) => page.locator('.toast');
const bg = (page: Page) => toast(page).evaluate(el => getComputedStyle(el).backgroundColor);
const cssVar = (page: Page, name: string) => page.evaluate(n => { const el = document.createElement('span'); el.style.color = `var(${n})`; document.body.append(el); const c = getComputedStyle(el).color; el.remove(); return c; }, name);
const short = (version: string | null) => version!.slice(0, 16);
async function pressUpdate(page: Page) {
  await page.getByRole('button', { name: 'メニュー', exact: true }).click();
  await menu(page).getByRole('button', { name: '最新版に更新' }).click();
}

test('控えがあれば、開いたときにアプリのファイルをネットワークに取りに行かない', async ({ page, context }) => {
  await open(page);
  await controlled(page);
  const hits: string[] = [];
  await context.route('**/*', route => { hits.push(new URL(route.request().url()).pathname); return route.continue(); });
  await page.reload();
  await expect(page.getByRole('tablist')).toBeVisible();
  await page.waitForTimeout(500);
  // Chrome が自分で行う sw.js の確認のほかは、通信がない（版の確認もしない）
  expect(hits.filter(path => path !== '/sw.js')).toEqual([]);
});

test('新しい版を公開しても、ボタンを押すまで今の版のまま。押すと切り替わり、読み込み直した後に「最新版に更新しました」。もう一度押すと「すでに最新版です」', async ({ page, context, request }) => {
  await open(page);
  await controlled(page);
  const old = await meta(page), hits: string[] = [];
  await publish(context, request, hits);
  for (let i = 0; i < 2; i++) { await page.reload(); await expect(page.getByRole('tablist')).toBeVisible(); }
  await page.waitForTimeout(500);
  expect(await meta(page)).toBe(old);
  expect(hits.filter(path => path !== '/sw.js')).toEqual([]);

  await pressUpdate(page);
  await expect.poll(() => meta(page), { timeout: 15_000 }).toBe(NEW_VERSION);
  expect(hits).toContain('/version.json');
  await expect(toast(page)).toHaveText(`最新版に更新しました（版 ${short(NEW_VERSION)}）`);
  expect(await bg(page)).toBe(await cssVar(page, '--accent'));
  expect(await page.evaluate(() => localStorage.getItem('techo-v1:updating'))).toBeNull(); // 目印は消える
  await toast(page).click();
  await expect(toast(page)).toHaveCount(0);
  await pressUpdate(page);
  await expect(menu(page)).toHaveCount(0);
  await expect(toast(page)).toHaveText('すでに最新版です');
  // 新しい版の控えから起動する（ネットワークがなくても）
  await context.unroute('**/*');
  await context.setOffline(true);
  await page.reload();
  expect(await meta(page)).toBe(NEW_VERSION);
  await context.setOffline(false);
});

test('ネットワークがないときは「更新を確認できませんでした」で、今の版のまま使える', async ({ page, context }) => {
  await open(page);
  await controlled(page);
  const old = await meta(page);
  await context.setOffline(true);
  await pressUpdate(page);
  await expect(menu(page)).toHaveCount(0);
  await expect(toast(page)).toHaveText('更新を確認できませんでした');
  expect(await bg(page)).toBe(await cssVar(page, '--s-muted'));
  await page.getByRole('tab', { name: '毎日' }).click();
  await expect(activeTab(page)).toHaveText('毎日');
  await page.reload();
  expect(await meta(page)).toBe(old);
  await context.setOffline(false);
});

test('ダウンロードの途中で失敗しても、今の版の控えは壊れない', async ({ page, context, request }) => {
  await open(page);
  await controlled(page);
  const old = await meta(page), before = await page.evaluate(() => caches.keys());
  await publish(context, request, [], '/icon-512.png');
  await pressUpdate(page);
  await expect(toast(page)).toHaveText('更新を確認できませんでした');
  expect(await bg(page)).toBe(await cssVar(page, '--s-muted'));
  expect((await page.evaluate(() => caches.keys())).sort()).toEqual(before.sort());
  await context.unroute('**/*');
  await context.setOffline(true);
  await page.reload();
  expect(await meta(page)).toBe(old);
  await expect(page.getByRole('tablist')).toBeVisible();
  await context.setOffline(false);
});

test('sw.js の中身は版によって変わらない（版の日時を含まず、src/sw.js にファイル一覧を入れただけ）', async ({ request }) => {
  const sw = await (await request.get('sw.js')).text();
  const version = (await (await request.get('version.json')).json()).version;
  expect(version).toMatch(/^\d{4}\.\d{2}\.\d{2} \d{2}:\d{2}:\d{2}\.\d{3}$/);
  expect(sw).not.toContain(version);
  const source = readFileSync(path.resolve('src/sw.js'), 'utf8');
  expect(sw).toBe(source.replace('__FILES__', JSON.stringify(['./', 'index.html', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png'])));
});

test('メニューの一番下に版と「最新版に更新」。新しい版がなければメニューが閉じ、「すでに最新版です」が緑で3秒出る。帯をタップするとすぐ消える', async ({ page }) => {
  await open(page);
  await controlled(page);
  await page.getByRole('button', { name: 'メニュー', exact: true }).click();
  const menu = page.getByRole('dialog', { name: 'メニュー' });
  await expect(menu.getByText(/^版 \d{4}\.\d{2}\.\d{2} \d{2}:\d{2}$/)).toBeVisible();
  await expect(menu.getByRole('status')).toHaveCount(0);   // メニューの中には結果の文字を出さない
  // 出ていた時間は、テストの混み具合で変わらないように、画面の中で出た瞬間から消えた瞬間までを計る
  await page.evaluate(() => {
    const w = window as unknown as { shownFor?: number }; let from = 0;
    new MutationObserver(() => {
      const on = document.body.innerText.includes('すでに最新版です');
      if (on && !from) from = performance.now(); else if (!on && from && w.shownFor === undefined) w.shownFor = performance.now() - from;
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
  });
  await menu.getByRole('button', { name: '最新版に更新' }).click();
  await expect(toast(page)).toHaveText('すでに最新版です');
  await expect(menu).toHaveCount(0);
  expect(await bg(page)).toBe(await cssVar(page, '--accent'));
  await expect(toast(page)).toHaveCount(0, { timeout: 5000 });
  expect(await page.evaluate(() => (window as unknown as { shownFor?: number }).shownFor)).toBeGreaterThan(2900); // 3秒出ている
  await pressUpdate(page);
  await expect(toast(page)).toHaveText('すでに最新版です');
  await toast(page).click();
  await expect(toast(page)).toHaveCount(0, { timeout: 500 });
});

test('入力内容を保存できないときは「保存できなかったため、更新を中止しました」がグレーで出て、今の版のまま', async ({ page, context, request }) => {
  await open(page);
  await controlled(page);
  const old = await meta(page);
  await publish(context, request, []);
  await page.evaluate(() => { IDBObjectStore.prototype.put = function () { throw new DOMException('いっぱい', 'QuotaExceededError'); }; });
  await page.getByRole('tab', { name: '毎日' }).click();
  await pressUpdate(page);
  await expect(toast(page)).toHaveText('保存できなかったため、更新を中止しました', { timeout: 15_000 });
  expect(await bg(page)).toBe(await cssVar(page, '--s-muted'));
  expect(await meta(page)).toBe(old);
});

test('確認中にメニューを閉じたら、読み込み直さず、お知らせも出さない', async ({ page, context, request }) => {
  await open(page);
  await controlled(page);
  const old = await meta(page);
  const html = (await (await request.get('index.html')).text()).replace(/<meta name="app-version" content="[^"]+">/, `<meta name="app-version" content="${NEW_VERSION}">`);
  await context.route('**/*', async route => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/version.json') { await new Promise(r => setTimeout(r, 1500)); return route.fulfill({ json: { version: NEW_VERSION } }); }
    if (path === '/' || path === '/index.html') return route.fulfill({ body: html, contentType: 'text/html' });
    return route.continue();
  });
  await pressUpdate(page);
  await expect(menu(page).getByRole('button', { name: '確認中…' })).toBeDisabled();
  await page.goBack();
  await expect(menu(page)).toHaveCount(0);
  await page.waitForTimeout(4000);
  await expect(toast(page)).toHaveCount(0);
  expect(await meta(page)).toBe(old);
});

test('ボタンを押さずに版が変わったときは「新しい版になりました」。初めて開いたときと、版が同じときは出さない', async ({ page }) => {
  await open(page);
  await expect(page.getByRole('tablist')).toBeVisible();
  await page.waitForTimeout(500);
  await expect(toast(page)).toHaveCount(0);                     // 初めて開いたとき：記録だけする
  const version = await meta(page);
  expect(await page.evaluate(() => localStorage.getItem('techo-v1:app-version'))).toBe(version);
  await page.reload();
  await expect(page.getByRole('tablist')).toBeVisible();
  await page.waitForTimeout(500);
  await expect(toast(page)).toHaveCount(0);                     // 版が同じ
  await page.evaluate(() => localStorage.setItem('techo-v1:app-version', '2000.01.01 00:00:00.000'));
  await page.reload();
  await expect(toast(page)).toHaveText(`新しい版になりました（版 ${short(version)}）`);
  expect(await bg(page)).toBe(await cssVar(page, '--accent'));
  expect(await page.evaluate(() => localStorage.getItem('techo-v1:app-version'))).toBe(version);
  await page.reload();
  await expect(page.getByRole('tablist')).toBeVisible();
  await page.waitForTimeout(500);
  await expect(toast(page)).toHaveCount(0);
});
