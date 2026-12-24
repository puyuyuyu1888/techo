import { expect, test as base, type Page, type Route } from '@playwright/test';

/* ---------- 天気予報：テストでは本物のサービス（Open-Meteo）を呼ばず、作り物の応答を返す ---------- */
export const WEATHER_API = 'https://api.open-meteo.com/**';
export type Forecast = { hourly: { time: string[]; weather_code: (number | null)[]; precipitation_probability: (number | null)[] } };
/** 日付・天気コード・降水確率（1日中同じ）。夜だけ変えるときは、4・5番目に12時からの天気コード・降水確率を書く。 */
export type ForecastDay = [string, number | null, number | null, (number | null)?, (number | null)?];
export const forecast = (days: ForecastDay[]): Forecast => {
  const hours = days.flatMap(([date, code, rain, code2 = code, rain2 = rain]) => Array.from({ length: 24 }, (_, h) => ({ time: `${date}T${String(h).padStart(2, '0')}:00`, code: h < 12 ? code : code2, rain: h < 12 ? rain : rain2 })));
  return { hourly: { time: hours.map(h => h.time), weather_code: hours.map(h => h.code), precipitation_probability: hours.map(h => h.rain) } };
};
export const fulfillForecast = (route: Route, body: Forecast) =>
  route.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(body) });
/** すべてのテストで、天気予報の通信には空の予報を返す（各テストで page.route を足すと、そちらが優先される）。 */
export const test = base.extend<{ backupNotices: boolean }>({
  // バックアップのお知らせ（日曜日の帯・新しく始めたときのカード）は、確かめるテスト以外では出ないよう、済んだ記録を入れておく
  backupNotices: [false, { option: true }],
  context: async ({ context, backupNotices }, use) => {
    if (!backupNotices) await context.addInitScript(() => { try { localStorage.getItem('techo-v1:backup-notice') ?? localStorage.setItem('techo-v1:backup-notice', JSON.stringify({ started: true, exportedAt: 4102444800000 })); } catch { /* about:blank など */ } });
    await context.route(WEATHER_API, route => fulfillForecast(route, forecast([])));
    await use(context);
  },
  page: async ({ page }, use) => { await page.route(WEATHER_API, route => fulfillForecast(route, forecast([]))); await use(page); },
});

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

/** 要素の中央をタッチで長押しする（指を離すまで ms ミリ秒）。 */
export async function longPress(page: Page, selector: string, ms = 700) {
  const box = (await page.locator(selector).first().boundingBox())!;
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  const session = await page.context().newCDPSession(page);
  await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  await page.waitForTimeout(ms);
  await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await session.detach();
}

/** メニューを開いて項目を押す。 */
export async function menuItem(page: Page, name: string) {
  await page.getByRole('button', { name: 'メニュー', exact: true }).click();
  await page.getByRole('dialog', { name: 'メニュー' }).getByRole('button', { name, exact: true }).click();
}

/** 保存されたデータ全体を読む。 */
export async function savedData(page: Page) {
  return page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => { const r = indexedDB.open('techo-v1', 1); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
    try {
      return await new Promise<any>((resolve, reject) => {
        const tx = db.transaction('app', 'readonly'), req = tx.objectStore('app').get('data');
        tx.oncomplete = () => resolve(req.result); tx.onerror = () => reject(tx.error);
      });
    } finally { db.close(); }
  });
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

/** n 番目の経過時間の行をタップし、入力カードでタイトル（自由入力・選択）を決める。select が '' なら選択を外す。 */
export async function setElapsed(page: Page, free: string, select?: string, n = 0) {
  await page.locator('.page .elapsed-row .elapsed-content, .screen .elapsed-row .elapsed-content').nth(n).click();
  const card = page.getByRole('dialog', { name: '経過時間タイトル' });
  await card.getByLabel('自由入力タイトル').fill(free);
  if (select !== undefined) await card.getByRole('combobox', { name: 'タイトル選択' }).selectOption(select ? { label: select } : '');
  await card.getByRole('button', { name: '決定' }).click();
  await expect(card).toHaveCount(0);
}
