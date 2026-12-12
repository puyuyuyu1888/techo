import { expect, test } from '@playwright/test';
import { activeTab, open, savedActive } from './helpers';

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
  expect(keys.filter(k => k.startsWith('techo-app-'))).toHaveLength(1);
});

test('メニューの一番下に版と「最新版に更新」。新しい版がなければ「最新版です」。押してもメニューは閉じない', async ({ page }) => {
  await open(page);
  await controlled(page);
  await page.getByRole('button', { name: 'メニュー', exact: true }).click();
  const menu = page.getByRole('dialog', { name: 'メニュー' });
  await expect(menu.getByText(/^版 \d{4}\.\d{2}\.\d{2} \d{2}:\d{2}$/)).toBeVisible();
  await menu.getByRole('button', { name: '最新版に更新' }).click();
  await expect(menu.getByRole('status')).toHaveText('最新版です');
  await expect(menu).toBeVisible();
});
