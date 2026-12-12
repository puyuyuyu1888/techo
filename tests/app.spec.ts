import { expect, test } from '@playwright/test';
import { activeTab, open, savedActive, swipe, tabNames } from './helpers';

test.describe('タブ列と起動', () => {
  test('初めての起動：固定タブ4つを初期の順に並べ、カレンダーを開く。右端に ⋮', async ({ page }) => {
    await open(page);
    expect(await tabNames(page)).toEqual(['予定一覧', 'カレンダー', '毎日', '定期']);
    await expect(activeTab(page)).toHaveText('カレンダー');
    await expect(page.getByRole('button', { name: 'メニュー', exact: true })).toBeVisible();
    // カレンダー・予定一覧ではタイトル行を表示しない。毎日・定期では表示する。
    await expect(page.locator('.titlebar')).toHaveCount(0);
    await page.getByRole('tab', { name: '毎日' }).click();
    await expect(page.getByRole('heading', { level: 1, name: '毎日' })).toBeVisible();
    await page.getByRole('tab', { name: '予定一覧' }).click();
    await expect(page.locator('.titlebar')).toHaveCount(0);
  });

  test('タップで切り替え、次に起動したときは前回のタブを開く', async ({ page }) => {
    await open(page);
    await page.getByRole('tab', { name: '定期' }).click();
    await expect(activeTab(page)).toHaveText('定期');
    await expect.poll(() => savedActive(page)).toBe('recurring');
    await page.reload();
    await expect(activeTab(page)).toHaveText('定期');
  });

  test('選んだタブはタブ列の中央に来る（端のタブも）', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 700 });
    await open(page);
    for (const name of ['定期', '予定一覧']) {
      await page.getByRole('tab', { name }).click();
      await page.waitForTimeout(400);
      const center = await page.evaluate(() => {
        const tab = document.querySelector('.tab.active')!.getBoundingClientRect(), bar = document.querySelector('.tabs')!.getBoundingClientRect();
        return Math.abs(tab.left + tab.width / 2 - (bar.left + bar.width / 2));
      });
      expect(center).toBeLessThan(2);
    }
  });
});

test.describe('左右スワイプ', () => {
  test('左スワイプで右隣、右スワイプで左隣のタブへ。その先にタブがなければ動かない', async ({ page }) => {
    await open(page);
    await swipe(page, -200);
    await expect(activeTab(page)).toHaveText('毎日');
    await swipe(page, 200);
    await expect(activeTab(page)).toHaveText('カレンダー');
    await swipe(page, 200);
    await expect(activeTab(page)).toHaveText('予定一覧');
    await swipe(page, 200); // 左端の先にはタブがない
    await expect(activeTab(page)).toHaveText('予定一覧');
    expect(await page.locator('.page').evaluate(el => getComputedStyle(el).transform)).toBe('none'); // ゴムのように戻っている
  });

  test('動きが足りないとき・縦の動きが大きいとき・画面の端から始めたときは切り替えない', async ({ page }) => {
    await open(page);
    const width = page.viewportSize()!.width;
    await swipe(page, -width * 0.2);
    await expect(activeTab(page)).toHaveText('カレンダー');
    await swipe(page, -150, 200);
    await expect(activeTab(page)).toHaveText('カレンダー');
    await swipe(page, -200, 0, { x: width - 10, y: 400 });
    await expect(activeTab(page)).toHaveText('カレンダー');
    await swipe(page, 200, 0, { x: 10, y: 400 });
    await expect(activeTab(page)).toHaveText('カレンダー');
  });

  test('スワイプ中は隣のタブの中身が横から見える', async ({ page }) => {
    await open(page);
    const size = page.viewportSize()!, x = size.width / 2, y = size.height / 2;
    const session = await page.context().newCDPSession(page);
    await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    for (let i = 1; i <= 5; i++) await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x - 30 * i, y }] });
    await expect(page.locator('.peek')).toBeVisible();
    await expect(page.locator('.peek h1')).toHaveText('毎日');
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await session.detach();
    await expect(page.locator('.peek')).toHaveCount(0);
  });

  test('並び順の隣へ移る（初期の並びではカレンダーで右スワイプすると予定一覧）', async ({ page }) => {
    await open(page);
    await swipe(page, 220);
    await expect(activeTab(page)).toHaveText('予定一覧');
  });
});

test.describe('メニューと戻る操作', () => {
  test('⋮ でメニューを開き、戻る操作・外側のタップで閉じる。何も開いていないときの戻る操作ではアプリを閉じない', async ({ page }) => {
    await open(page);
    const menu = page.getByRole('dialog', { name: 'メニュー' });
    await page.getByRole('button', { name: 'メニュー', exact: true }).click();
    await expect(menu).toBeVisible();
    await page.goBack();
    await expect(menu).toHaveCount(0);
    await page.getByRole('button', { name: 'メニュー', exact: true }).click();
    await expect(menu).toBeVisible();
    await page.mouse.click(10, 60); // シートの外側
    await expect(menu).toHaveCount(0);
    // 何も開いていないとき
    await page.goBack();
    await page.waitForTimeout(200);
    await expect(page.getByRole('tablist')).toBeVisible();
    await page.goBack();
    await page.waitForTimeout(200);
    await expect(page.getByRole('tablist')).toBeVisible();
    await expect(activeTab(page)).toHaveText('カレンダー');
  });

  test('メニューを開いている間はスワイプでタブを切り替えない', async ({ page }) => {
    await open(page);
    await page.getByRole('button', { name: 'メニュー', exact: true }).click();
    await expect(page.getByRole('dialog', { name: 'メニュー' })).toBeVisible();
    await swipe(page, -200, 0, { x: 200, y: 150 });
    await page.goBack();
    await expect(activeTab(page)).toHaveText('カレンダー');
  });
});

test.describe('画面幅', () => {
  for (const width of [320, 390, 412]) {
    test(`幅 ${width}px で横スクロールが出ない`, async ({ page }) => {
      await page.setViewportSize({ width, height: 760 });
      await open(page);
      for (const name of ['予定一覧', 'カレンダー', '毎日', '定期']) {
        await page.getByRole('tab', { name }).click();
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      }
      await page.getByRole('button', { name: 'メニュー', exact: true }).click();
      await expect(page.getByRole('dialog', { name: 'メニュー' })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    });
  }
});

test('外部への通信をせず、コンソールにエラーが出ない', async ({ page }) => {
  const errors: string[] = [], requests: string[] = [];
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', e => errors.push(e.message));
  page.on('request', r => requests.push(r.url()));
  await open(page);
  await page.getByRole('tab', { name: '毎日' }).click();
  await swipe(page, -200);
  expect(errors).toEqual([]);
  expect(requests.every(url => url.startsWith('http://127.0.0.1:4173/') || /^(data|blob):/.test(url))).toBe(true);
});
