import { expect, type Page } from '@playwright/test';

export async function open(page: Page) {
  await page.goto('./');
  await expect(page.getByRole('tablist')).toBeVisible();
  await expect(page.getByRole('tab', { selected: true })).toBeVisible();
}

export const tabNames = (page: Page) => page.getByRole('tab').allInnerTexts();
export const activeTab = (page: Page) => page.getByRole('tab', { selected: true });

/** 画面の (x, y) からタッチで指を動かす（dx>0 は右へ）。指を止めてから離す。 */
export async function swipe(page: Page, dx: number, dy = 0, start?: { x: number; y: number }) {
  const size = page.viewportSize()!;
  const x = start?.x ?? size.width / 2, y = start?.y ?? size.height / 2;
  const session = await page.context().newCDPSession(page);
  await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  for (let i = 1; i <= 8; i++) await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + dx * i / 8, y: y + dy * i / 8 }] });
  for (let i = 0; i < 3; i++) { await page.waitForTimeout(30); await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + dx, y: y + dy }] }); }
  await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await session.detach();
  await page.waitForTimeout(350); // スライドが終わるのを待つ
}

/** 保存が終わるのを待つ（IndexedDB の中身に開いているタブが入るまで）。 */
export async function savedActive(page: Page) {
  return page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => { const r = indexedDB.open('techo-v1', 1); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
    try {
      return await new Promise<string | undefined>((resolve, reject) => {
        const tx = db.transaction('app', 'readonly'), req = tx.objectStore('app').get('data');
        tx.oncomplete = () => resolve(req.result?.activeId); tx.onerror = () => reject(tx.error);
      });
    } finally { db.close(); }
  });
}
