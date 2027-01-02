import { expect, type Locator, type Page } from '@playwright/test';
import { activeTab, forecast, type ForecastDay, fulfillForecast, longPress, menuItem, open, savedActive, savedData, setElapsed, swipe, tabNames, test, WEATHER_API } from './helpers';
import { WEATHER_URL } from '../src/weather';

test.describe('タブ列と起動', () => {
  test('初めての起動：固定タブ6つを初期の順に並べ、カレンダーを開く。右端に ⋮', async ({ page }) => {
    await open(page);
    expect(await tabNames(page)).toEqual(['予定一覧', 'カレンダー', '毎日', '定期', '現金管理', '残高確認', '交通IC', '残量']);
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
    await page.mouse.click(10, 60); // カードの外側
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

test.describe('メモタブ', () => {
  test('新規作成でメモを末尾に作り、タイトルを全選択して入力できる。本文は自動保存する', async ({ page }) => {
    await open(page);
    await menuItem(page, '新規メモを作成');
    const title = page.getByRole('textbox', { name: 'タイトル' });
    await expect(title).toBeFocused();
    expect(await title.evaluate((ta: HTMLTextAreaElement) => ta.value.slice(ta.selectionStart, ta.selectionEnd))).toBe('新しいメモ');
    await page.keyboard.type('買い物');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { level: 1, name: '買い物' })).toBeVisible();
    expect(await tabNames(page)).toEqual(['予定一覧', 'カレンダー', '毎日', '定期', '現金管理', '残高確認', '交通IC', '残量', '買い物']);
    await page.getByRole('textbox', { name: 'メモ' }).fill('牛乳\nパン');
    await expect.poll(async () => (await savedData(page))?.tabs.at(-1)?.text).toBe('牛乳\nパン');
    await page.reload();
    await expect(activeTab(page)).toHaveText('買い物');
    await expect(page.getByRole('textbox', { name: 'メモ' })).toHaveValue('牛乳\nパン');
  });

  test('タイトルをタップすると変更でき、空にすると初期タイトルに戻る', async ({ page }) => {
    await open(page);
    await menuItem(page, '新規メモを作成');
    await page.keyboard.press('Enter');
    await page.getByRole('heading', { level: 1, name: '新しいメモ' }).tap();
    await page.getByRole('textbox', { name: 'タイトル' }).fill('');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { level: 1, name: '新しいメモ' })).toBeVisible();
  });

  const area = (page: Page) => page.locator('.page .memo-text'), view = (page: Page) => page.locator('.page .memo-view'), bold = (page: Page) => page.getByRole('button', { name: '太字' });
  const text = async (page: Page) => (await savedData(page)).tabs.at(-1).text;
  const selection = (page: Page) => area(page).evaluate((ta: HTMLTextAreaElement) => [ta.selectionStart, ta.selectionEnd]);
  /** 本文を入れたメモを作る（入力中のまま）。 */
  async function memo(page: Page, body: string) {
    await open(page);
    await menuItem(page, '新規メモを作成');
    await page.keyboard.press('Enter');
    await area(page).fill(body);
    await expect.poll(() => text(page)).toBe(body);
  }
  /** 表示中の n 文字目（「# 」は数えない）の画面上の位置。 */
  const pointAt = (page: Page, n: number) => view(page).evaluate((el, n) => {
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let node = walk.nextNode() as Text | null; node; node = walk.nextNode() as Text | null) {
      if (n < node.length) { const r = document.createRange(); r.setStart(node, n); r.setEnd(node, n + 1); const b = r.getBoundingClientRect(); return { x: b.left + 2, y: b.top + b.height / 2 }; }
      n -= node.length;
    }
    throw new Error('範囲の外');
  }, n);
  const outside = (page: Page) => page.locator('.page .titlebar').tap({ position: { x: 8, y: 30 } });

  test('先頭が「# 」の行は、表示中だけ「# 」を隠して太字になる。似た書き方はそのまま。タップした位置から入力に戻る', async ({ page }) => {
    const BODY = '# 買い物リスト\n牛乳とパン\n#買い物\n＃ 買い物\n#　買い物\n # 買い物\n# \n\n# 終わり';
    await memo(page, BODY);
    await expect(area(page)).toBeFocused();
    await expect(view(page)).toHaveCount(0);                       // 入力中はそのまま
    await expect(area(page)).toHaveValue(BODY);
    await expect(area(page)).toHaveCSS('font-weight', '400');
    await outside(page);
    await expect(area(page)).not.toBeFocused();
    await expect(area(page)).toHaveCSS('opacity', '0');
    expect(await view(page).evaluate(e => e.textContent)).toBe('買い物リスト\n牛乳とパン\n#買い物\n＃ 買い物\n#　買い物\n # 買い物\n\n\n終わり');
    expect(await view(page).locator('b').allTextContents()).toEqual(['買い物リスト', '', '終わり']);
    const style = (l: Locator) => l.evaluate(e => { const s = getComputedStyle(e); return [s.fontSize, s.lineHeight, s.color, s.fontFamily, s.letterSpacing]; });
    expect(await style(view(page).locator('b').first())).toEqual(await style(area(page)));
    await expect(view(page).locator('b').first()).toHaveCSS('font-weight', '700');
    // タップした文字の位置にカーソルが入る（隠れていた「# 」の分も数える）
    for (const [shown, raw] of [[2, 4], [8, 10], [40, 46]]) {
      const p = await pointAt(page, shown);
      await page.touchscreen.tap(p.x, p.y);
      await expect(area(page)).toBeFocused();
      await expect(view(page)).toHaveCount(0);
      expect([shown, ...await selection(page)]).toEqual([shown, raw, raw]);
      await outside(page);
      await expect(view(page)).toBeVisible();
    }
    // 下の空いている部分は、本文の終わり
    const card = (await page.locator('.page .memo-card').boundingBox())!;
    await page.touchscreen.tap(card.x + 60, Math.min(card.y + card.height, 780) - 10);
    await expect(area(page)).toBeFocused();
    expect(await selection(page)).toEqual([BODY.length, BODY.length]);
    // 入力中に空いている部分をタップすると、入力を終える
    await page.touchscreen.tap(card.x + 60, Math.min(card.y + card.height, 780) - 10);
    await expect(view(page)).toBeVisible();
    // タブを移って戻る・開き直す
    await page.getByRole('tab', { name: '交通IC' }).click();
    await page.getByRole('tab', { name: '新しいメモ' }).click();
    await expect(view(page)).toBeVisible();
    await expect.poll(() => savedActive(page)).not.toBe('ic');
    await page.reload();
    await expect(view(page)).toBeVisible();
    await expect(bold(page)).toHaveCount(0);
    expect(await text(page)).toBe(BODY);
    // 「# 」の行がなくなると、今までどおりの入力欄。空のときも同じ
    await area(page).fill('# なし'); await area(page).fill('ふつう'); await outside(page);
    await expect(view(page)).toHaveCount(0);
    await expect(area(page)).toHaveCSS('opacity', '1');
    await area(page).fill(''); await outside(page);
    await expect(view(page)).toHaveCount(0);
    await area(page).tap();
    await expect(area(page)).toBeFocused();
  });

  test('表示中の文字は選択でき、長押しや、選んでいる間のタップでは入力に変わらない。スワイプはタブの移動', async ({ page }) => {
    await memo(page, '# groceries today\nmilk bread');
    await outside(page);
    await longPress(page, '.page .memo-view b');
    // 長押しで文字が選ばれる動きはスマホだけのもの（テスト用のブラウザーでは起きない）。選べる設定になっていることを確かめる
    await expect(view(page)).toHaveCSS('user-select', 'text');
    await expect(area(page)).not.toBeFocused();
    await expect(view(page)).toBeVisible();
    await page.evaluate(() => getSelection()!.selectAllChildren(document.querySelector('.memo-view')!));
    expect(await page.evaluate(() => String(getSelection()))).toBe('groceries today\nmilk bread');
    const p = await pointAt(page, 3);
    await page.touchscreen.tap(p.x, p.y);
    await expect(area(page)).not.toBeFocused();
    await page.evaluate(() => getSelection()!.removeAllRanges());
    await swipe(page, 250, 0, { x: 100, y: p.y });
    await expect(activeTab(page)).toHaveText('残量');
  });

  test('「B」ボタン：入力中だけ出る。カーソルの行・選んだ行をまとめて付け外しし、カーソルは同じ文字に残り、保存される', async ({ page }) => {
    await memo(page, 'あいう\n# かきく\nさしす\n');
    const select = (a: number, b = a) => area(page).evaluate((ta: HTMLTextAreaElement, [a, b]) => ta.setSelectionRange(a, b), [a, b]);
    const press = async (value: string, range: number[], on: boolean) => {
      await bold(page).tap();
      await expect(area(page)).toHaveValue(value);
      expect(await selection(page)).toEqual(range);
      await expect(area(page)).toBeFocused();
      await expect(bold(page)).toHaveAttribute('aria-pressed', String(on));
    };
    await select(1);
    await expect(bold(page)).toHaveAttribute('aria-pressed', 'false');
    const css = (name: string) => page.evaluate(n => { const e = document.createElement('i'); e.style.color = `var(${n})`; document.body.append(e); const c = getComputedStyle(e).color; e.remove(); return c; }, name);
    await expect(bold(page)).toHaveCSS('color', await css('--s-text-soft'));
    await press('# あいう\n# かきく\nさしす\n', [3, 3], true);
    await expect(bold(page)).toHaveCSS('color', await css('--accent-text'));
    await press('あいう\n# かきく\nさしす\n', [1, 1], false);
    await select(6);                                                // カーソルを動かすだけで、選択中の見た目が変わる
    await expect(bold(page)).toHaveAttribute('aria-pressed', 'true');
    await select(1, 12);                                            // 一部だけ付いている → 全部に付く
    await expect(bold(page)).toHaveAttribute('aria-pressed', 'false');
    await press('# あいう\n# かきく\n# さしす\n', [3, 16], true);
    await press('あいう\nかきく\nさしす\n', [1, 10], false);
    await select(12);                                               // 最後の空の行
    await press('あいう\nかきく\nさしす\n# ', [14, 14], true);
    await page.keyboard.type('end');
    await expect.poll(() => text(page)).toBe('あいう\nかきく\nさしす\n# end');
    await outside(page);
    await expect(bold(page)).toHaveCount(0);
    await page.reload();
    await expect(view(page).locator('b')).toHaveText(['end']);
    // ほかの画面には出ない
    await menuItem(page, '新規リストを作成');
    await page.keyboard.press('Enter');
    await page.getByRole('button', { name: '項目を追加' }).tap();
    await page.keyboard.type('# 卵');
    await expect(bold(page)).toHaveCount(0);
    await page.keyboard.press('Enter'); await page.keyboard.press('Enter');
    await expect(page.locator('.todo-card .row .text').first()).toHaveText('# 卵');
  });

  test('キーボードを閉じたとき・アプリを離れたときは、表示に戻る', async ({ page }) => {
    await page.addInitScript(() => {
      const viewport = Object.assign(new EventTarget(), { height: innerHeight, scale: 1, offsetTop: 0, offsetLeft: 0, width: innerWidth });
      Object.defineProperty(window, 'visualViewport', { value: viewport });
    });
    const keyboard = (height: number) => page.evaluate(h => { const v = window.visualViewport as unknown as { height: number } & EventTarget; v.height = innerHeight - h; v.dispatchEvent(new Event('resize')); }, height);
    await memo(page, '# 見出し\n本文');
    await keyboard(300); await keyboard(350);
    await page.waitForTimeout(300);
    await expect(area(page)).toBeFocused();
    await keyboard(0);
    await expect(view(page)).toBeVisible();
    await expect(area(page)).not.toBeFocused();
    await view(page).tap();
    await expect(area(page)).toBeFocused();
    await page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
    await expect(view(page)).toBeVisible();
  });

  for (const width of [320, 390, 412]) test(`幅${width}px：表示中と入力中で折り返し・行の位置が同じ。「B」は本文に重ならず、下へスクロールしても見える`, async ({ page }) => {
    const errors: string[] = [];
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await page.setViewportSize({ width, height: 740 });
    const LONG = '長い行の折り返しを確かめるための文章です。English words and long-long-words を混ぜて、'.repeat(3), URL = 'https://example.com/' + 'abcdefghij'.repeat(9);
    const lines = ['# 見出し', LONG, '', '# ', '  字下げ  と   空白', URL, '# 二つめ', '終わり', ''];
    await memo(page, lines.join('\n'));
    // 入力欄と同じ文字の置き方を測るため、入力欄の見た目をそのまま写した箱で、各行の始まりの高さを比べる
    const tops = (root: string) => page.evaluate(root => {
      const el = document.querySelector<HTMLElement>(root)!, base = el.getBoundingClientRect(), walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), out: number[][] = [];
      for (let n = walk.nextNode() as Text | null; n; n = walk.nextNode() as Text | null) for (let i = 0; i < n.length; i++) {
        if (n.data[i] === '\n') continue;
        const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + 1);
        const b = r.getBoundingClientRect(); if (!n.parentElement!.closest('b')) out.push([b.left - base.left, b.top - base.top]);
      }
      return out;
    }, root);
    const before = await area(page).evaluate((ta: HTMLTextAreaElement) => { const b = ta.getBoundingClientRect(); return [b.left, b.top + scrollY, b.width, ta.scrollHeight]; });
    const bb = (await bold(page).boundingBox())!;
    expect([bb.width, bb.height]).toEqual([44, 44]);
    expect(bb.x).toBeGreaterThanOrEqual(before[0] + before[2]);
    expect(bb.x + bb.width).toBeLessThanOrEqual(width);
    await outside(page);
    await expect(view(page)).toBeVisible();
    const after = await view(page).evaluate(e => { const b = e.getBoundingClientRect(); return [b.left, b.top + scrollY, b.width]; });
    expect(after).toEqual(before.slice(0, 3));
    expect(await area(page).evaluate(ta => ta.scrollHeight)).toBe(before[3]);
    await page.evaluate(lines => {
      const ta = document.querySelector('.page .memo-text')!, s = getComputedStyle(ta), box = document.createElement('div');
      box.id = 'mirror'; box.style.position = 'absolute'; box.style.left = '0'; box.style.top = '0';
      for (const p of ['width', 'font', 'letterSpacing', 'wordSpacing', 'whiteSpace', 'overflowWrap', 'wordBreak', 'lineBreak', 'textIndent', 'tabSize', 'textRendering'] as const) box.style[p] = s[p];
      box.append(...lines.map((l): Node => { const t = document.createTextNode(`${l}\n`); if (!l.startsWith('# ')) return t; const b = document.createElement('b'); b.style.fontWeight = '400'; b.append(t); return b; }));
      document.body.append(box);
    }, lines);
    const shown = await tops('.page .memo-view');
    expect(shown.length).toBeGreaterThan(200);
    const typed = await tops('#mirror');
    expect(shown.length).toBe(typed.length);
    expect(Math.max(...shown.flatMap((p, i) => [Math.abs(p[0] - typed[i][0]), Math.abs(p[1] - typed[i][1])]))).toBeLessThan(1); // ずれは1px未満
    // 写した箱が、本物の入力欄と同じ高さになっている（最後の改行の後の空の行の分だけ、入力欄が高い）
    const lineHeight = 16 * 1.65;
    const mirror = await page.evaluate(() => { const h = document.querySelector('#mirror')!.getBoundingClientRect().height; document.querySelector('#mirror')!.remove(); return h; });
    expect(Math.abs(mirror - before[3])).toBeLessThan(lineHeight / 2);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    // 長いメモを下へスクロールしても、「B」はタブ列のすぐ下に留まる
    await area(page).fill(Array.from({ length: 80 }, (_, i) => `${i}行目`).join('\n'));
    await page.evaluate(() => window.scrollTo(0, 900));
    const bar = (await page.locator('.tabbar-wrap').boundingBox())!, far = (await bold(page).boundingBox())!;
    expect(far.y).toBeGreaterThanOrEqual(bar.y + bar.height);
    expect(far.y).toBeLessThan(bar.y + bar.height + 12);
    await bold(page).tap();
    await expect(area(page)).toBeFocused();
    expect(await area(page).inputValue()).toContain('# 79行目');
    expect(errors).toEqual([]);
  });
});

test.describe('リストタブ', () => {
  async function newList(page: Page) {
    await open(page);
    await menuItem(page, '新規リストを作成');
    await page.keyboard.press('Enter');
  }
  const texts = (page: Page) => page.locator('.todo-card .row .text').allInnerTexts();

  test('＋で項目を追加し、改行で次の項目を作る。空で確定すると削除。件数バッジは未完了の数', async ({ page }) => {
    await newList(page);
    await page.getByRole('button', { name: '項目を追加' }).tap();
    await page.keyboard.type('卵');
    await page.keyboard.press('Enter');
    await page.keyboard.type('牛乳');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('textbox', { name: '項目' })).toBeFocused();
    await page.keyboard.press('Enter'); // 空のまま改行：確定して削除
    await expect(page.getByRole('textbox', { name: '項目' })).toHaveCount(0);
    expect(await texts(page)).toEqual(['卵', '牛乳']);
    await expect(activeTab(page).locator('.badge')).toHaveText('2');
    await page.reload();
    await expect.poll(() => texts(page)).toEqual(['卵', '牛乳']); // 読み込みが終わるまで待つ
  });

  test('入力中に別の項目をタップすると、キーボードを閉じずにその項目の入力に移る', async ({ page }) => {
    await newList(page);
    await page.getByRole('button', { name: '項目を追加' }).tap();
    await page.keyboard.type('卵');
    await page.keyboard.press('Enter');
    await page.keyboard.type('牛乳');
    await page.locator('.row .text', { hasText: '卵' }).tap();
    const box = page.getByRole('textbox', { name: '項目' });
    await expect(box).toBeFocused();
    await expect(box).toHaveValue('卵');
    expect(await texts(page)).toEqual(['', '牛乳']); // 入力欄の中の文字は数えない
    // 空いているところをタップすると入力を終えるだけ（項目は増えない）
    await page.locator('.blank').tap();
    await expect(box).toHaveCount(0);
    expect(await texts(page)).toEqual(['卵', '牛乳']);
  });

  test('○ でリストの下のチェック済みへ移り、もう一度押すと未完了に戻る。「実行済み」の見出しはない', async ({ page }) => {
    await newList(page);
    await page.getByRole('button', { name: '項目を追加' }).tap();
    await page.keyboard.type('卵');
    await page.keyboard.press('Enter');
    await page.keyboard.type('牛乳');
    await page.locator('.blank').tap();
    await page.getByRole('checkbox', { name: '卵' }).tap();
    await expect(page.locator('.done-card .row .text')).toHaveText(['卵']);
    expect(await texts(page)).toEqual(['牛乳']);
    await expect(page.locator('.page')).not.toContainText('実行済み');
    await expect(activeTab(page).locator('.badge')).toHaveText('1');
    await page.getByRole('checkbox', { name: '卵', checked: true }).tap();
    expect(await texts(page)).toEqual(['牛乳', '卵']);
    await expect(page.locator('.done-card')).toHaveCount(0);
  });

  test('文字の長押しでメニュー：インデント・インデント解除・削除', async ({ page }) => {
    await newList(page);
    await page.getByRole('button', { name: '項目を追加' }).tap();
    await page.keyboard.type('親');
    await page.keyboard.press('Enter');
    await page.keyboard.type('子');
    await page.locator('.blank').tap();
    await longPress(page, '.row:nth-child(1) .text');
    await expect(page.getByRole('menuitem', { name: 'インデント' })).toBeDisabled(); // 一番上の親はできない
    await page.goBack();
    await expect(page.getByRole('menu')).toHaveCount(0);
    await longPress(page, '.row:nth-child(2) .text');
    await page.getByRole('menuitem', { name: 'インデント' }).tap();
    await expect(page.locator('.row.child .text')).toHaveText('子');
    await longPress(page, '.row.child .text');
    await page.getByRole('menuitem', { name: 'インデント解除' }).tap();
    await expect(page.locator('.row.child')).toHaveCount(0);
    await longPress(page, '.row:nth-child(1) .text');
    await page.getByRole('menuitem', { name: '削除' }).tap();
    expect(await texts(page)).toEqual(['子']);
  });

  test('つまみの長押しで並べ替える（親は子と一緒に動く）', async ({ page }) => {
    await newList(page);
    await page.getByRole('button', { name: '項目を追加' }).tap();
    for (const t of ['A', 'B']) { await page.keyboard.type(t); await page.keyboard.press('Enter'); }
    await page.keyboard.type('C');
    await page.locator('.blank').tap();
    await longPress(page, '.row:nth-child(2) .text');
    await page.getByRole('menuitem', { name: 'インデント' }).tap(); // A の子に B
    const handle = (await page.locator('.row:nth-child(1) .handle').boundingBox())!;
    const target = (await page.locator('.row:nth-child(3)').boundingBox())!;
    const x = handle.x + handle.width / 2, y = handle.y + handle.height / 2;
    const session = await page.context().newCDPSession(page);
    await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    await page.waitForTimeout(600);
    for (let i = 1; i <= 10; i++) await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y + (target.y + target.height - y) * i / 10 }] });
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await session.detach();
    expect(await texts(page)).toEqual(['C', 'A', 'B']);
    await expect(activeTab(page).locator('.tab-label')).toHaveText('新しいリスト'); // タブは切り替わらない
  });
});

test.describe('毎日タブ', () => {
  test.beforeEach(async ({ page }) => { await page.clock.setFixedTime(new Date('2026-12-13T10:00:00+09:00')); });

  test('編集画面で項目を追加し、メイン画面の行を押してオン・オフ。件数バッジと履歴', async ({ page }) => {
    await open(page);
    await page.getByRole('tab', { name: '毎日' }).click();
    await expect(page.getByText('⋮ の「毎日の編集」から項目を追加')).toBeVisible();
    await expect(page.locator('.daily-today')).toHaveText('12/13(日)');
    await menuItem(page, '毎日の編集');
    const screen = page.getByRole('dialog', { name: '毎日の編集' });
    await expect(screen).toBeVisible();
    expect(await page.locator('.tabs').evaluate(el => getComputedStyle(el).pointerEvents)).toBe('none'); // タブは押せない
    await screen.getByRole('button', { name: '項目を追加' }).tap();
    await page.keyboard.type('体操');
    await page.keyboard.press('Enter');
    await page.keyboard.type('日記');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter'); // 空のまま改行：確定して削除
    expect(await screen.locator('.daily-item .text').allInnerTexts()).toEqual(['体操', '日記']);
    // 全画面の画面では、項目を出さず、カードの一番下だけを出す
    await page.getByRole('button', { name: 'メニュー', exact: true }).click();
    await expect(page.getByRole('dialog', { name: 'メニュー' }).getByRole('button')).toHaveText(['更新履歴', '最新版に更新']);
    await page.goBack();
    await page.goBack(); // 編集画面を閉じる
    await expect(screen).toHaveCount(0);
    await expect(activeTab(page).locator('.badge')).toHaveText('2');
    await page.getByRole('switch', { name: '体操' }).tap();
    await expect(page.getByRole('switch', { name: '体操' })).toHaveAttribute('aria-checked', 'true');
    await expect(activeTab(page).locator('.badge')).toHaveText('1');
    await menuItem(page, '毎日の編集');
    await screen.getByRole('tab', { name: '履歴' }).tap();
    await expect(screen.locator('.daily-day').first()).toContainText('12/13(日)1/2');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.goBack();
    await page.reload();
    await expect(page.getByRole('switch', { name: '体操' })).toHaveAttribute('aria-checked', 'true');
  });

  test('項目の長押しで削除。今日追加した項目は完全に消える', async ({ page }) => {
    await open(page);
    await page.getByRole('tab', { name: '毎日' }).click();
    await menuItem(page, '毎日の編集');
    const screen = page.getByRole('dialog', { name: '毎日の編集' });
    await screen.getByRole('button', { name: '項目を追加' }).tap();
    await page.keyboard.type('体操');
    await screen.locator('.screen-body').tap({ position: { x: 100, y: 300 } });
    await longPress(page, '.daily-item .text');
    await page.getByRole('menuitem', { name: '削除' }).tap();
    await expect(screen.getByText('右下の＋ボタンで、毎日やることを追加します')).toBeVisible();
    await expect.poll(async () => (await savedData(page))?.daily.items).toEqual([]);
  });
});

test.describe('定期タブ', () => {
  test.beforeEach(async ({ page }) => { await page.clock.setFixedTime(new Date('2026-12-13T10:00:00+09:00')); });

  test('詳細画面で登録し、メイン画面の ○ でチェック。件数は今日以前の未チェックの数', async ({ page }) => {
    await open(page);
    await page.getByRole('tab', { name: '定期' }).click();
    await expect(page.getByText('⋮ の「定期の編集」から、定期的な予定を登録できます')).toBeVisible();
    await menuItem(page, '定期の編集');
    await page.getByRole('dialog', { name: '定期の編集' }).getByRole('button', { name: '予定を追加' }).tap();
    const detail = page.getByRole('dialog', { name: '予定の登録' });
    await expect(detail.getByRole('textbox', { name: '項目名' })).toBeFocused();
    await page.keyboard.type('槽洗浄');
    await detail.getByRole('button', { name: '第2' }).tap();
    await detail.getByRole('button', { name: '日', exact: true }).tap();
    await expect(detail.locator('.rule-summary')).toHaveText('毎月 第2日曜');
    await expect(detail.locator('.occ-card .text')).toHaveText(['12/13(日)']);
    await page.goBack();
    const editor = page.getByRole('dialog', { name: '定期の編集' });
    await expect(editor.locator('.rule-name')).toHaveText('槽洗浄');
    await expect(editor.locator('.rule-desc')).toHaveText('毎月 第2日曜');
    await page.goBack();
    await expect(page.locator('.rec-date.today')).toHaveText('12/13(日)');
    await expect(activeTab(page).locator('.badge')).toHaveText('1');
    await page.getByRole('checkbox', { name: '槽洗浄（12/13(日)）' }).tap();
    await expect(page.getByRole('checkbox', { name: '槽洗浄（12/13(日)）' })).toHaveAttribute('aria-checked', 'true');
    await expect(activeTab(page).locator('.badge')).toHaveCount(0);
  });

  test('名前を入れずに戻ると登録しない。長押しで削除', async ({ page }) => {
    await open(page);
    await page.getByRole('tab', { name: '定期' }).click();
    await menuItem(page, '定期の編集');
    const editor = page.getByRole('dialog', { name: '定期の編集' });
    await editor.getByRole('button', { name: '予定を追加' }).tap();
    await page.goBack();
    await expect(editor.getByText('右下の＋ボタンで、定期的な予定を登録します')).toBeVisible();
    await editor.getByRole('button', { name: '予定を追加' }).tap();
    await page.keyboard.type('電池交換');
    await page.goBack();
    await longPress(page, '.rule-text');
    await page.getByRole('menuitem', { name: '削除' }).tap();
    await expect(editor.getByText('右下の＋ボタンで、定期的な予定を登録します')).toBeVisible();
    await page.goBack();
    await expect(page.getByText('⋮ の「定期の編集」から、定期的な予定を登録できます')).toBeVisible();
  });
});

test.describe('予定（カレンダー・予定一覧・日別画面）', () => {
  test.beforeEach(async ({ page }) => { await page.clock.setFixedTime(new Date('2026-12-13T10:00:00+09:00')); });
  const month = (page: Page) => page.locator('.month-navigation h2');
  const dayHeading = (page: Page) => page.locator('.day-head h1');

  test('カレンダー：上スワイプで翌月、下スワイプで前月。スワイプでは日付を開かない。今月ボタン', async ({ page }) => {
    await open(page);
    await expect(month(page)).toHaveText('12月');
    await expect(page.getByRole('button', { name: '今月に戻る' })).toHaveCount(0);
    await swipe(page, 0, -200);
    await expect(month(page)).toHaveText('1月');
    await expect(page.locator('.year-label')).toHaveText('2027');
    await expect(page.locator('.day-detail')).toHaveCount(0);
    await swipe(page, 0, 200);
    await expect(page.locator('.calendar-day')).toHaveCount(35); // その月に必要な行数（12月は5週、11月は6週）
    await swipe(page, 0, 200);
    await expect(month(page)).toHaveText('11月');
    await expect(page.locator('.calendar-day')).toHaveCount(42);
    await swipe(page, 0, 30); // 動きが足りない
    await expect(month(page)).toHaveText('11月');
    await page.getByRole('button', { name: '今月に戻る' }).click();
    await expect(month(page)).toHaveText('12月');
    await expect(page.getByRole('button', { name: '今月に戻る' })).toHaveCount(0);
    await swipe(page, -200); // 左右スワイプは今までどおりタブの切り替え
    await expect(activeTab(page)).toHaveText('毎日');
  });

  test('日付をタップすると日別画面。左右スワイプで日付を移り、戻ると最後に表示していた日の月。タブをもう一度タップしても戻る', async ({ page }) => {
    await open(page);
    await page.getByRole('button', { name: '2026-12-13 今日' }).click();
    await expect(dayHeading(page)).toHaveText('12月13日');
    await expect(page.locator('.date-weekday')).toHaveText('日曜日 ・ 今日');
    await expect(activeTab(page)).toHaveText('カレンダー');
    await swipe(page, -200);
    await expect(dayHeading(page)).toHaveText('12月14日');
    await expect(activeTab(page)).toHaveText('カレンダー'); // タブは切り替わらない
    await swipe(page, 200);
    await swipe(page, 200);
    await expect(dayHeading(page)).toHaveText('12月12日');
    // 別のタブへ移って戻ると、日別画面のまま
    await page.getByRole('tab', { name: '毎日' }).click();
    await page.getByRole('tab', { name: 'カレンダー' }).click();
    await expect(dayHeading(page)).toHaveText('12月12日');
    await page.getByRole('tab', { name: 'カレンダー' }).click(); // もう一度タップすると戻る
    await expect(month(page)).toHaveText('12月');
    await page.getByRole('button', { name: '2026-12-31' }).click();
    await swipe(page, -200);
    await expect(dayHeading(page)).toHaveText('1月1日');
    await page.goBack();
    await expect(month(page)).toHaveText('1月');
    await page.getByRole('button', { name: '2027-01-05' }).click();
    await page.getByRole('button', { name: 'カレンダーに戻る' }).click();
    await expect(month(page)).toHaveText('1月');
    // 別のタブから切り替えたときは今月
    await page.getByRole('tab', { name: '毎日' }).click();
    await page.getByRole('tab', { name: 'カレンダー' }).click();
    await expect(month(page)).toHaveText('12月');
  });

  test('時刻の追加・修正・削除。経過時間行とそのタイトル、▶、新しいタイトルの追加、同じ時刻は登録できない', async ({ page }) => {
    await open(page);
    await page.getByRole('button', { name: '2026-12-13 今日' }).click();
    const add = async (time: string, free: string, select?: string) => {
      await page.getByRole('button', { name: '時刻を追加' }).click();
      const card = page.getByRole('dialog', { name: '新規時刻入力' });
      await card.getByLabel('時刻', { exact: true }).fill(time);
      if (free) await card.getByLabel('自由入力タイトル').fill(free);
      if (select) await card.getByRole('combobox', { name: 'タイトル選択' }).selectOption({ label: select });
      return card;
    };
    let card = await add('08:00', '', '起床');
    await card.getByRole('button', { name: '決定' }).click();
    await expect(card).toHaveCount(0);
    card = await add('11:00', '朝の', '＋ 新しいタイトルを追加');
    await card.getByLabel('新しいタイトル選択名').fill('散歩');
    await card.getByRole('button', { name: '追加', exact: true }).click();
    await expect(card.getByRole('combobox', { name: 'タイトル選択' })).toHaveValue(/.+/);
    await card.getByRole('button', { name: '決定' }).click();
    await expect(card).toHaveCount(0);
    await expect(page.locator('.entry-content')).toHaveText(['08:00起床', '11:00朝の散歩']);
    // 経過時間行（今は10:00なので、▶ は経過時間行）
    const elapsed = page.locator('.elapsed-row .elapsed-content');
    await expect(elapsed).toHaveText('（3時間）');
    await expect(page.locator('.elapsed-row').getByLabel('現在の予定')).toHaveText('▶');
    await expect(page.locator('.current-icon')).toHaveCount(1);
    await setElapsed(page, '準備');
    await expect(elapsed).toHaveText('準備（3時間）');
    // 同じ時刻は登録できない
    card = await add('08:00', '二度寝');
    await card.getByRole('button', { name: '決定' }).click();
    await expect(card.getByRole('alert')).toHaveText('同じ時刻が登録されています。');
    await card.getByRole('button', { name: 'キャンセル' }).click();
    await expect(card).toHaveCount(0);
    // 修正：時刻を変えると並べ直す
    await page.getByRole('button', { name: /^08:00.*を修正$/ }).click();
    card = page.getByRole('dialog', { name: '時刻の修正' });
    await card.getByLabel('時刻', { exact: true }).fill('12:30');
    await card.getByRole('button', { name: '決定' }).click();
    await expect(page.locator('.entry-content')).toHaveText(['11:00朝の散歩', '12:30起床']);
    await expect(elapsed).toHaveText('（1時間30分）');
    // 削除（経過時間タイトルは区間の開始側の予定に結びつき、最後の時刻になっても残る。消えるときは確認画面に出す）
    await page.getByRole('button', { name: /^12:30.*を修正$/ }).click();
    await page.getByRole('dialog', { name: '時刻の修正' }).getByRole('button', { name: '削除' }).click();
    const confirm = page.getByRole('dialog', { name: '時刻を削除' });
    await expect(confirm).toContainText('経過時間タイトル「準備」も削除されます。');
    await confirm.getByRole('button', { name: '削除' }).click();
    await expect(page.locator('.entry-content')).toHaveText(['11:00朝の散歩']);
    await expect.poll(async () => (await savedData(page))?.days['2026-12-13'].entries.map((e: { time: string }) => e.time)).toEqual(['11:00']);
    expect((await savedData(page)).titles.map((t: { name: string }) => t.name)).toContain('散歩');
    // カレンダーに点が付く。戻る操作でカードを閉じ、次に日別画面を閉じる
    await page.getByRole('button', { name: '時刻を追加' }).click();
    await page.goBack();
    await expect(page.getByRole('dialog', { name: '新規時刻入力' })).toHaveCount(0);
    await expect(dayHeading(page)).toHaveText('12月13日');
    await page.goBack();
    await expect(page.getByRole('button', { name: '2026-12-13 今日 予定あり' })).toBeVisible();
  });

  test('予定一覧：今日の行を強調し、一番上が3日前・上から4段目が今日の位置から表示する（タブの切り替え・起動）。タップで日別画面、戻ると元の位置。日付タイトルを表示する', async ({ page }) => {
    await open(page);
    await page.getByRole('tab', { name: '予定一覧' }).click();
    const today = page.locator('.ten-day-row.is-today');
    await expect(today).toHaveText('12月13日（日）');
    await expect(today).toBeInViewport();
    /** 一覧の上端から見えている行の日付（上から順に4つ）。 */
    const topRows = () => page.locator('.date-scroll').evaluate(el => {
      const top = el.getBoundingClientRect().top;
      return [...el.querySelectorAll<HTMLElement>('.ten-day-row')].filter(r => r.getBoundingClientRect().bottom > top + 1).slice(0, 4).map(r => [r.dataset.date, Math.round(r.getBoundingClientRect().top - top)]);
    });
    const expectTodayFourth = async () => {
      const rows = await topRows();
      expect(rows.map(r => r[0])).toEqual(['2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13']);
      expect(Math.abs(rows[0][1] as number)).toBeLessThanOrEqual(1);   // 3日前の行が一番上にぴったり
    };
    await expectTodayFourth();
    // ほかのタブから戻ったときも同じ位置から
    await page.locator('.date-scroll').evaluate(el => { el.scrollTop += 900; });
    await page.getByRole('tab', { name: '毎日' }).click();
    await page.getByRole('tab', { name: '予定一覧' }).click();
    await expectTodayFourth();
    // 起動したとき（前回のタブが予定一覧）
    await expect.poll(() => savedActive(page)).toBe('agenda');
    await page.reload();
    await expect(today).toBeVisible();
    await expectTodayFourth();
    const todayTop = await today.evaluate(el => el.getBoundingClientRect().top);
    // 画面の位置でタップする（locator の click は一覧を少しスクロールしてから押すため）
    const box = (await page.locator('.ten-day-row[data-date="2026-12-15"] button').boundingBox())!;
    await page.mouse.click(box.x + 40, box.y + box.height / 2);
    await expect(dayHeading(page)).toHaveText('12月15日');
    await expect(page.locator('.date-weekday')).toHaveText('火曜日');
    await page.getByLabel('日付タイトル').fill('旅行');
    await page.getByRole('button', { name: '予定一覧に戻る' }).click();
    await expect(page.locator('.ten-day-row[data-date="2026-12-15"]')).toHaveText('12月15日（火）旅行');
    expect(Math.abs(await today.evaluate(el => el.getBoundingClientRect().top) - todayTop)).toBeLessThanOrEqual(1); // タップしたときと同じ位置（4段目に合わせ直さない）
    await expect.poll(async () => (await savedData(page))?.days['2026-12-15']?.title).toBe('旅行');
    await page.getByRole('tab', { name: 'カレンダー' }).click();
    await expect(page.getByRole('button', { name: '2026-12-15 予定あり' })).toBeVisible();
  });
});

test.describe('予定の追加機能（予定タイトル一覧・プリセット・画像・AI確認用コピー・全削除）', () => {
  test.beforeEach(async ({ page }) => { await page.clock.setFixedTime(new Date('2026-12-13T10:00:00+09:00')); });
  const sheet = (page: Page) => page.getByRole('dialog', { name: 'メニュー' });
  const openToday = async (page: Page) => { await open(page); await page.getByRole('button', { name: '2026-12-13 今日' }).click(); };
  const addTime = async (page: Page, time: string, select: string) => {
    await page.getByRole('button', { name: '時刻を追加' }).click();
    const card = page.getByRole('dialog', { name: '新規時刻入力' });
    await card.getByLabel('時刻', { exact: true }).fill(time);
    await card.getByRole('combobox', { name: 'タイトル選択' }).selectOption({ label: select });
    await card.getByRole('button', { name: '決定' }).click();
    await expect(card).toHaveCount(0);
  };

  test('予定タイトル一覧：追加・名前の変更・削除・並べ替え。開いている間はタブを押せない', async ({ page }) => {
    await open(page);
    await menuItem(page, '予定タイトル一覧');
    const screen = page.getByRole('dialog', { name: '予定タイトル一覧' });
    await expect(screen.locator('.option-row')).toHaveText(['起床', '準備', '作業', '休憩', '食事', '移動', '就寝']);
    await expect(page.locator('.screen-open')).toHaveCount(1);
    // メニュー：全画面の画面では、関係のない項目は出さない
    await page.getByRole('button', { name: 'メニュー', exact: true }).click();
    await expect(sheet(page).getByRole('button')).toHaveText(['更新履歴', '最新版に更新']);
    await page.goBack();
    await screen.getByRole('button', { name: '＋ 追加' }).click();
    let card = page.getByRole('dialog', { name: '新規追加' });
    await card.getByLabel('名前').fill('作業');
    await card.getByRole('button', { name: '保存' }).click();
    await expect(card.getByRole('alert')).toHaveText('同じ名前が登録されています。');
    await card.getByLabel('名前').fill('散歩');
    await card.getByRole('button', { name: '保存' }).click();
    await expect(card).toHaveCount(0);
    await screen.getByRole('button', { name: '起床', exact: true }).click();
    card = page.getByRole('dialog', { name: '名前を編集' });
    await card.getByLabel('名前').fill('目覚め');
    await card.getByRole('button', { name: '保存' }).click();
    await screen.getByRole('button', { name: '就寝を削除' }).click();
    await page.getByRole('dialog', { name: '候補を削除' }).getByRole('button', { name: '削除' }).click();
    await expect(screen.locator('.option-row')).toHaveText(['目覚め', '準備', '作業', '休憩', '食事', '移動', '散歩']);
    // つまみのドラッグで並べ替え（目覚めを作業の位置へ）
    const from = (await screen.getByRole('button', { name: '目覚めを並べ替え' }).boundingBox())!;
    const to = (await screen.locator('.sort-row').nth(2).boundingBox())!;
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(from.x + from.width / 2, to.y + to.height / 2, { steps: 8 });
    await page.mouse.up();
    await expect(screen.locator('.option-row')).toHaveText(['準備', '作業', '目覚め', '休憩', '食事', '移動', '散歩']);
    await expect.poll(async () => (await savedData(page))?.titles.filter((t: { deleted?: boolean }) => !t.deleted).map((t: { name: string }) => t.name))
      .toEqual(['準備', '作業', '目覚め', '休憩', '食事', '移動', '散歩']);
    expect((await savedData(page)).titles.find((t: { name: string }) => t.name === '就寝').deleted).toBe(true);
    await page.goBack();
    await expect(screen).toHaveCount(0);
    await expect(page.locator('.screen-open')).toHaveCount(0);
    // 削除した候補は選択肢に出ない
    await page.getByRole('button', { name: '2026-12-13 今日' }).click();
    await page.getByRole('button', { name: '時刻を追加' }).click();
    const options = await page.getByRole('combobox', { name: 'タイトル選択' }).locator('option').allInnerTexts();
    expect(options).toContain('散歩');
    expect(options).not.toContain('就寝');
  });

  test('プリセット：作成・読み込み（追加と上書き）・編集画面・名前の変更・削除', async ({ page }) => {
    await openToday(page);
    await page.getByLabel('日付タイトル').fill('仕事');
    await addTime(page, '08:00', '起床');
    await addTime(page, '09:00', '作業');
    await setElapsed(page, '', '準備'); // 経過時間タイトルの選択
    await menuItem(page, 'プリセット管理');
    let choose = page.getByRole('dialog', { name: 'プリセット管理' });
    await choose.getByRole('button', { name: 'プリセット作成' }).click();
    const create = page.getByRole('dialog', { name: 'プリセット作成' });
    await create.getByLabel('プリセット名').fill('平日');
    await create.getByRole('button', { name: '保存' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'プリセット「平日」を保存しました' })).toBeVisible();
    // 翌日に読み込む（時刻がない日はすぐ反映）
    await swipe(page, -200);
    await expect(page.locator('.day-head h1')).toHaveText('12月14日');
    await menuItem(page, 'プリセット管理');
    choose = page.getByRole('dialog', { name: 'プリセット管理' });
    await expect(choose.getByRole('button', { name: 'プリセット作成' })).toBeDisabled(); // 時刻がない日
    await choose.getByRole('button', { name: 'プリセット読み込み' }).click();
    await page.getByRole('dialog', { name: 'プリセット読み込み' }).getByRole('button', { name: '平日を読み込む' }).click();
    await expect(page.locator('.entry-content')).toHaveText(['08:00起床', '09:00作業']);
    await expect(page.locator('.elapsed-row .elapsed-content')).toHaveText('準備（1時間）');
    await expect(page.getByLabel('日付タイトル')).toHaveValue(''); // 日付タイトルは含めない
    // もう一度読み込むと、追加か上書きかを聞く。追加は同じ時刻を飛ばす
    await menuItem(page, 'プリセット管理');
    await page.getByRole('dialog', { name: 'プリセット管理' }).getByRole('button', { name: 'プリセット読み込み' }).click();
    const load = page.getByRole('dialog', { name: 'プリセット読み込み' });
    await load.getByRole('button', { name: '平日を読み込む' }).click();
    await load.getByRole('button', { name: '追加' }).click();
    await expect(page.getByRole('status').filter({ hasText: '0件追加しました。2件は同じ時刻があるため飛ばしました' })).toBeVisible();
    // プリセットの編集画面
    await menuItem(page, 'プリセット管理');
    await page.getByRole('dialog', { name: 'プリセット管理' }).getByRole('button', { name: 'プリセットの編集' }).click();
    const manager = page.getByRole('dialog', { name: 'プリセット管理' });
    await manager.getByRole('button', { name: '平日を編集' }).click();
    const edit = page.getByRole('dialog', { name: '平日' });
    await expect(edit.locator('.entry-content')).toHaveText(['08:00起床', '09:00作業']);
    await edit.getByRole('button', { name: '時刻を追加' }).click();
    let card = page.getByRole('dialog', { name: '新規時刻入力' });
    await expect(card.getByRole('button', { name: '画像追加' })).toHaveCount(0);
    await card.getByLabel('時刻', { exact: true }).fill('12:00');
    await card.getByRole('combobox', { name: 'タイトル選択' }).selectOption({ label: '食事' });
    await card.getByRole('button', { name: '決定' }).click();
    await expect(edit.locator('.entry-content')).toHaveText(['08:00起床', '09:00作業', '12:00食事']);
    await expect.poll(async () => (await savedData(page))?.presets[0].entries.map((e: { time: string }) => e.time)).toEqual(['08:00', '09:00', '12:00']);
    expect(Object.keys((await savedData(page)).presets[0].entries[0])).not.toContain('id'); // ID は保存しない
    // メニュー：名前の変更・このプリセットを削除
    await menuItem(page, '名前の変更');
    const rename = page.getByRole('dialog', { name: 'プリセット名の変更' });
    await rename.getByLabel('プリセット名').fill('休日');
    await rename.getByRole('button', { name: '保存' }).click();
    await expect(page.getByRole('dialog', { name: '休日' })).toBeVisible();
    await page.goBack();
    await expect(manager.locator('.option-row')).toHaveText(['休日']);
    // 読み込んだ日の予定は変わらない
    await page.goBack();
    await expect(page.locator('.entry-content')).toHaveText(['08:00起床', '09:00作業']);
    await menuItem(page, 'プリセット管理');
    await page.getByRole('dialog', { name: 'プリセット管理' }).getByRole('button', { name: 'プリセットの編集' }).click();
    await manager.getByRole('button', { name: '休日を削除' }).click();
    await page.getByRole('dialog', { name: 'プリセットを削除' }).getByRole('button', { name: '削除' }).click();
    await expect(manager.getByText('プリセットがありません')).toBeVisible();
    await expect.poll(async () => (await savedData(page))?.presets).toEqual([]);
  });

  test('プリセット編集画面では最後の時刻を削除できない', async ({ page }) => {
    await openToday(page);
    await addTime(page, '08:00', '起床');
    await menuItem(page, 'プリセット管理');
    await page.getByRole('dialog', { name: 'プリセット管理' }).getByRole('button', { name: 'プリセット作成' }).click();
    await page.getByLabel('プリセット名').fill('朝');
    await page.getByRole('dialog', { name: 'プリセット作成' }).getByRole('button', { name: '保存' }).click();
    await menuItem(page, 'プリセット管理');
    await page.getByRole('dialog', { name: 'プリセット管理' }).getByRole('button', { name: 'プリセットの編集' }).click();
    await page.getByRole('button', { name: '朝を編集' }).click();
    await page.getByRole('dialog', { name: '朝' }).getByRole('button', { name: /^08:00.*を修正$/ }).click();
    const card = page.getByRole('dialog', { name: '時刻の修正' });
    await card.getByRole('button', { name: '削除' }).click();
    await expect(card.getByRole('alert')).toHaveText('最後の時刻は削除できません。プリセットごと削除してください。');
  });

  test('AI確認用コピーと、この日の予定を全削除', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await openToday(page);
    await menuItem(page, 'AI確認用コピー');
    await expect(page.getByRole('status').filter({ hasText: '予定がありません' })).toBeVisible();
    await page.getByLabel('日付タイトル').fill('旅行');
    await addTime(page, '08:00', '起床');
    await addTime(page, '01:00', '就寝');
    await page.getByRole('button', { name: /^01:00.*を修正$/ }).click();
    await page.getByRole('dialog', { name: '時刻の修正' }).getByRole('checkbox', { name: '翌日' }).check();
    await page.getByRole('dialog', { name: '時刻の修正' }).getByRole('button', { name: '決定' }).click();
    await setElapsed(page, '活動');
    await menuItem(page, 'AI確認用コピー');
    await expect(page.getByRole('status').filter({ hasText: 'コピーしました' })).toBeVisible();
    const text = (await page.evaluate(() => navigator.clipboard.readText())).replace(/\r\n/g, '\n');
    expect(text.split('\n\n---\n\n')[0]).toBe('2026年12月13日（日）\n\n08:00　起床\n活動（17時間）\n翌01:00［12月14日（月）］　就寝');
    expect(text.split('\n\n---\n\n')[1].startsWith('【AIへの最終確認依頼】')).toBe(true);
    expect(text).not.toContain('旅行'); // 日付タイトルは含めない
    // 全削除：確認画面の本文。日付タイトルは残る
    await menuItem(page, 'この日の予定を全削除');
    const confirm = page.getByRole('dialog', { name: '予定を全削除' });
    await expect(confirm.locator('.confirm-text')).toHaveText('12月13日（日）の時刻2件と、経過時間タイトル1件を削除します。日付タイトルは残ります。');
    await confirm.getByRole('button', { name: '削除' }).click();
    await expect(confirm).toHaveCount(0);
    await expect(page.locator('.timeline-row')).toHaveCount(0);
    await expect(page.getByLabel('日付タイトル')).toHaveValue('旅行');
    await expect.poll(async () => (await savedData(page))?.days['2026-12-13']).toEqual({ title: '旅行', entries: [] });
    await menuItem(page, 'この日の予定を全削除');
    await expect(page.getByRole('status').filter({ hasText: '削除する予定がありません' })).toBeVisible();
    // 日別画面以外のメニューには出さない
    await page.goBack();
    await page.getByRole('button', { name: 'メニュー', exact: true }).click();
    await expect(sheet(page).getByRole('button', { name: 'AI確認用コピー' })).toHaveCount(0);
    await expect(sheet(page).getByRole('button', { name: 'この日の予定を全削除' })).toHaveCount(0);
  });

  test('画像：画像追加で保存し、長押しメニューでタイトル変更・並び替え・削除', async ({ page }) => {
    await openToday(page);
    const png = async (color: string) => Buffer.from(await page.evaluate(c => {
      const canvas = document.createElement('canvas'); canvas.width = 200; canvas.height = 120;
      const g = canvas.getContext('2d')!; g.fillStyle = c; g.fillRect(0, 0, 200, 120);
      return canvas.toDataURL('image/png').split(',')[1];
    }, color), 'base64');
    await page.getByRole('button', { name: '時刻を追加' }).click();
    const card = page.getByRole('dialog', { name: '新規時刻入力' });
    await card.getByLabel('自由入力タイトル').fill('入力途中');
    await card.getByLabel('画像を選択').setInputFiles([
      { name: 'a.png', mimeType: 'image/png', buffer: await png('#c33') },
      { name: 'b.png', mimeType: 'image/png', buffer: await png('#33c') },
    ]);
    await expect(page.locator('.day-image')).toHaveCount(2);
    await expect(card.getByLabel('自由入力タイトル')).toHaveValue('入力途中'); // カードは開いたまま
    await card.getByRole('button', { name: 'キャンセル' }).click();
    await expect(card).toHaveCount(0);
    // 長押しでメニュー → タイトル変更
    await longPress(page, '.day-image');
    const menu = page.getByRole('dialog', { name: '画像' });
    await expect(menu.locator('.menu-items button')).toHaveText(['タイトル変更', '並び替え', '削除']);
    await menu.getByRole('button', { name: 'タイトル変更' }).click();
    const title = page.getByRole('dialog', { name: 'タイトル変更' });
    await title.getByLabel('タイトル', { exact: true }).fill('  地図  ');
    await title.getByRole('button', { name: '決定' }).click();
    await expect(page.locator('.image-title')).toHaveText('地図');
    // 並び替え（決定で保存）
    await longPress(page, '.day-image-item:nth-child(2) .day-image');
    await page.getByRole('dialog', { name: '画像' }).getByRole('button', { name: '並び替え' }).click();
    const order = page.getByRole('dialog', { name: '並び替え' });
    await order.getByRole('button', { name: '画像2を並べ替え' }).focus();
    await page.keyboard.press('ArrowUp');
    await expect(order.locator('.image-order-title')).toHaveText(['画像2', '地図']);
    await order.getByRole('button', { name: '決定' }).click();
    await expect(page.locator('.day-image').first()).toHaveAttribute('alt', '画像1'); // 先頭がタイトルなしの画像になった
    await expect(page.locator('.day-image').nth(1)).toHaveAttribute('alt', '地図');
    // 削除（確認あり）。開き直しても残っている
    await longPress(page, '.day-image-item:first-child .day-image');
    await page.getByRole('dialog', { name: '画像' }).getByRole('button', { name: '削除' }).click();
    await page.getByRole('dialog', { name: '画像を削除' }).getByRole('button', { name: '削除' }).click();
    await expect(page.locator('.day-image')).toHaveCount(1);
    await page.reload();
    await page.getByRole('button', { name: '2026-12-13 今日' }).click();
    await expect(page.locator('.day-image')).toHaveCount(1);
    await expect(page.locator('.image-title')).toHaveText('地図');
  });
});

test.describe('メニューの並び・バックアップ・更新履歴', () => {
  test.beforeEach(async ({ page }) => { await page.clock.setFixedTime(new Date('2026-12-13T10:00:00+09:00')); });
  const sheet = (page: Page) => page.getByRole('dialog', { name: 'メニュー' });
  const items = (page: Page) => sheet(page).locator('.sheet-scroll .sheet-item').allInnerTexts();

  test('メニューの項目と並び順。画面に関係する項目は、その画面のときだけ出す', async ({ page }) => {
    await open(page);
    await page.getByRole('button', { name: 'メニュー', exact: true }).click();
    expect(await items(page)).toEqual(['予定タイトル一覧', '経過時間タイトル一覧', 'プリセット管理', 'カウントダウン', '新規メモを作成', '新規リストを作成', 'タブの並び替え', '初めに開くタブを選ぶ', 'ゴミ箱', 'バックアップ']);
    await page.goBack();
    await page.getByRole('button', { name: '2026-12-13 今日' }).click();
    await page.getByRole('button', { name: 'メニュー', exact: true }).click();
    expect(await items(page)).toEqual(['予定タイトル一覧', '経過時間タイトル一覧', 'プリセット管理', 'AI確認用コピー', 'この日の予定を全削除', '新規メモを作成', '新規リストを作成', 'タブの並び替え', '初めに開くタブを選ぶ', 'ゴミ箱', 'バックアップ']);
    // 更新履歴：全画面の画面
    await sheet(page).getByRole('button', { name: '更新履歴' }).click();
    const history = page.getByRole('dialog', { name: '更新履歴' });
    // 統合前の2つのアプリの履歴（古い順）と、最後に統合の記録。開いたときは一番下（最新）が見える
    await expect(history.locator('.changelog-day h2')).toHaveText(['2026.11.22', '2026.11.25', '2026.11.29', '2026.11.30', '2026.12.03', '2026.12.09', '2026.12.10', '2026.12.12', '2026.12.13', '2026.12.14', '2026.12.15', '2026.12.16', '2026.12.18', '2026.12.19', '2026.12.20', '2026.12.25', '2026.12.26', '2026.12.27', '2026.12.28', '2026.12.30', '2027.01.02']);
    const days = await history.locator('.changelog-day h2').allInnerTexts();
    expect(days).toEqual([...days].sort());
    const entriesOn = (date: string) => history.locator('.changelog-day').filter({ has: page.getByRole('heading', { name: date, exact: true }) }).locator('li');
    await expect(entriesOn('2026.12.13').last()).toHaveText('予定アプリのバックアップを読み込んで、予定を手帳に移せるようにしました（移行用の一時的な機能）');
    await expect(entriesOn('2026.12.18')).toHaveText(['移行が終わったため、予定アプリのバックアップを読み込む機能をなくしました']);
    await expect(entriesOn('2026.12.20')).toHaveText([
      '今日の日付の画面に、次の予定までの残り時間を表示するようにしました',
      'ほかの日から今日の画面に戻ったとき、今の時刻を示す「▶」が古い位置のままになることがある不具合を直しました',
      '別のアプリ「残高確認」を統合し、口座の残高が今後の引き落とし予定に足りているかを確認できる「残高確認」タブを追加しました',
      '日曜日に、その週のバックアップがまだのときはお知らせを出し、すぐに書き出せるようにしました',
      '新しく始めたときに、バックアップのファイルから元に戻せるようにしました',
    ]);
    await expect(history.locator('.changelog-day li')).toHaveCount(123);
    await expect(entriesOn('2026.12.26')).toHaveText([
      '「亀崎駅出発」を入れると10分前に「出発」を、「出発」を入れると90分前に「起床」を、自動で追加するようにしました',
      '「起床」と「出発」の間の経過時間に、「準備」が自動で入るようにしました',
      'カウントダウンの星を、予定の印の場所に表示するようにしました',
      'カウントダウンを5つまで作れるようにし、近い順に表示するようにしました',
      'カウントダウンの表示を、名前と日付を左、残りの日数を右に置いて見やすくしました',
      'カウントダウンの表示をタップして、日付や名前を直せるようにしました',
      '日付の画面に、持ち物などをメモできるチェックリストを付けました（時刻を入力するカードの下の「リスト追加」から作れます）',
      'チェックリストは、その日の2日後以降にアプリを開いたとき、自動で削除されます',
      'プリセットにチェックリストも保存できるようにしました',
      '「今日の予定」で、過ぎた予定を直前のもの以外隠し、「過去」ボタンで表示できるようにしました',
    ]);
    await expect(entriesOn('2026.12.27')).toHaveText([
      'PASMO と Suica の残高を管理する「交通IC」タブを追加しました',
      '残高確認を、口座ごとに入出金を記録して口座ごとの残高も見られるようにし、口座の間の移動も記録できるようにしました',
      '残高確認で、同じ月の同じ名前の入出金を1行にまとめ、押すと内訳が見られるようにしました',
      'この更新で、残高確認のこれまでのデータを消して、空から始めるようにしました',
    ]);
    await expect(entriesOn('2026.12.28')).toHaveText([
      'メモで、行の先頭に「# 」（半角）を付けると、その行を太字で表示するようにしました。入力中に出る「B」ボタンでも付け外しできます',
      '交通ICに、PASMO と Suica を合わせた「すべて」の表示を追加し、開いたときは「すべて」を表示するようにしました',
      '交通ICで、月ごとのチャージと利用の合計を表示するようにしました',
    ]);
    await expect(entriesOn('2026.12.30')).toHaveText(['交通ICの画面で、残高とその月のチャージ・利用の合計を上にまとめ、その下に明細を新しい順で表示するようにしました',
      '交通ICで、内容を空にした利用を「交通費」として記録するようにしました（これまでの記録も「交通費」にしました）',
      '交通ICの明細の「利用」「チャージ」の文字をなくし、内容の色（利用は赤、チャージは青）で見分けられるようにして、金額を右で揃えました',
      'リストで、チェックした項目を「実行済み」へ移すのをやめ、リストの下へ移すようにしました',
      'リストで、子を持つ項目の長押しから、チェック済みの子項目をまとめて削除できるようにしました',
      'リストの ⋮ メニューに「チェック済みを削除」を追加し、チェック済みの項目をまとめて削除できるようにしました',
      '交通ICの ⋮ メニューに「新家計簿用CSVを書き出す」を追加し、PASMO と Suica の利用の記録を、パソコンの「新家計簿」で読み込めるファイルに書き出せるようにしました',
    ]);
    await expect(entriesOn('2027.01.02')).toHaveText(['モバイル回線や AI の残りを入力して、更新日までの残り時間と1日あたりの目安を見られる「残量」タブを追加しました',
      '残量タブで、残りの代わりに使用量を入力するようにし、入力の細かさ（0.01・0.1・1）を項目ごとに選べるようにしました（入力済みの残りは、使用量に置き換わります）',
      '残量タブのカードに、使用量と期間の経過を見比べられる円グラフを付けました',
      '残量タブのカードに、入力した日時と更新までの残り時間を出さないようにしました',
      '残量タブの「1日あたり」の目安を、更新まで1日を切ったときも表示するようにしました',
    ]);
    await expect(history.locator('.changelog-day li').nth(53)).toHaveText('メモアプリと予定アプリを統合し、「手帳」として公開しました');
    await expect(history.locator('.changelog-day').nth(4).locator('li').first()).toHaveText('メモ：選んだタブが、タブ列の真ん中に来るようにしました');
    await expect(history.locator('.changelog-day').nth(4).locator('li').last()).toHaveText(/^予定：/);
    await expect(history.locator('.changelog-day li').nth(54)).toHaveText('通信を減らすため、アプリを開いたときの更新の確認をやめ、更新は「最新版に更新」を押したときだけにしました');
    await expect(history.locator('.changelog-day li').last()).toBeInViewport();
    await page.getByRole('button', { name: 'メニュー', exact: true }).click();
    await expect(sheet(page).getByRole('button')).toHaveText(['最新版に更新']); // 更新履歴を開いている間は「更新履歴」も出さない
    await page.goBack();
    await page.goBack();
    await expect(history).toHaveCount(0);
    await expect(page.locator('.day-head h1')).toHaveText('12月13日'); // 元の画面に戻る
  });

  test('バックアップ：エクスポートしたファイルをインポートすると同じ状態に戻る。読めないファイルは断る', async ({ page }) => {
    await open(page);
    await menuItem(page, '新規メモを作成');
    await page.keyboard.type('日記');
    await page.keyboard.press('Enter');
    await page.locator('.memo-text').fill('今日のこと');
    await page.getByRole('tab', { name: 'カレンダー' }).click();
    await page.getByRole('button', { name: '2026-12-13 今日' }).click();
    await page.getByLabel('日付タイトル').fill('旅行');
    await page.getByRole('button', { name: '時刻を追加' }).click();
    await page.getByLabel('時刻', { exact: true }).fill('08:00');
    await page.getByRole('combobox', { name: 'タイトル選択' }).selectOption({ label: '起床' });
    await page.getByRole('button', { name: '決定' }).click();
    await menuItem(page, 'バックアップ');
    await expect(sheet(page).getByText('画像は含まれません')).toBeVisible();
    await expect(sheet(page).locator('.sheet-item')).toHaveText(['エクスポート', 'インポート']); // 「予定アプリから読み込む（移行用）」は削除した（2026-12-18）
    const [download] = await Promise.all([page.waitForEvent('download'), sheet(page).getByRole('button', { name: 'エクスポート' }).click()]);
    expect(download.suggestedFilename()).toMatch(/^techo-backup-20261213-\d{4}\.json$/);
    const json = await new Promise<string>((resolve, reject) => {
      download.createReadStream().then(stream => { let s = ''; stream.setEncoding('utf8'); stream.on('data', c => s += c); stream.on('end', () => resolve(s)); stream.on('error', reject); }, reject);
    });
    const saved = JSON.parse(json);
    expect(saved.format).toBe('techo-backup');
    expect(saved.data.days['2026-12-13'].title).toBe('旅行');
    expect(saved.data.tabs.map((t: { title?: string }) => t.title)).toContain('日記');
    // データを変えてから、インポートで元に戻す
    await page.getByRole('tab', { name: '日記' }).click();
    await menuItem(page, 'このタブを削除');
    await page.getByRole('tab', { name: 'カレンダー' }).click();
    await page.getByLabel('日付タイトル').fill('変更');
    const pick = async (buffer: Buffer) => {
      await menuItem(page, 'バックアップ');
      const [chooser] = await Promise.all([page.waitForEvent('filechooser'), sheet(page).getByRole('button', { name: 'インポート' }).click()]);
      await chooser.setFiles({ name: 'backup.json', mimeType: 'application/json', buffer });
    };
    await pick(Buffer.from('{"app":"memo"}'));
    const info = page.getByRole('dialog', { name: 'インポートできません' });
    await expect(info).toContainText('手帳のバックアップではありません。今のデータは変更していません。');
    await info.getByRole('button', { name: 'OK' }).click();
    await expect(page.getByLabel('日付タイトル')).toHaveValue('変更');
    await pick(Buffer.from(json));
    const confirm = page.getByRole('dialog', { name: 'データを置き換えますか？' });
    await expect(confirm).toContainText('画像はそのまま残ります。');
    await confirm.getByRole('button', { name: 'キャンセル' }).click();
    await expect(page.getByLabel('日付タイトル')).toHaveValue('変更');
    await pick(Buffer.from(json));
    await confirm.getByRole('button', { name: '置き換える' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'インポートしました' })).toBeVisible();
    expect(await tabNames(page)).toEqual(['予定一覧', 'カレンダー', '毎日', '定期', '現金管理', '今日の予定', '残高確認', '交通IC', '残量', '日記']); // 今日に予定があるので「今日の予定」も出る
    await expect(page.locator('.month-navigation h2')).toHaveText('12月'); // 開いていた日別画面は閉じる
    await page.getByRole('button', { name: '2026-12-13 今日 予定あり' }).click();
    await expect(page.getByLabel('日付タイトル')).toHaveValue('旅行');
    await expect.poll(async () => (await savedData(page))?.days['2026-12-13'].title).toBe('旅行');
    await page.reload();
    await expect.poll(() => tabNames(page)).toEqual(['予定一覧', 'カレンダー', '毎日', '定期', '現金管理', '今日の予定', '残高確認', '交通IC', '残量', '日記']);
    await page.getByRole('tab', { name: '日記' }).click();
    await expect(page.locator('.memo-text')).toHaveValue('今日のこと');
  });
});

test.describe('タブの削除・ゴミ箱・並び替え', () => {
  test('固定タブは削除できない。ユーザータブは削除するとゴミ箱へ入り、元に戻すと末尾に戻る', async ({ page }) => {
    await open(page);
    await page.getByRole('button', { name: 'メニュー', exact: true }).click();
    await expect(page.getByRole('dialog', { name: 'メニュー' })).toBeVisible();
    await expect(page.getByRole('dialog', { name: 'メニュー' }).getByRole('button', { name: 'このタブを削除' })).toHaveCount(0);
    await page.goBack();
    await menuItem(page, '新規リストを作成');
    await page.keyboard.type('買い物');
    await page.keyboard.press('Enter');
    await menuItem(page, 'このタブを削除');
    expect(await tabNames(page)).toEqual(['予定一覧', 'カレンダー', '毎日', '定期', '現金管理', '残高確認', '交通IC', '残量']);
    await expect(activeTab(page)).toHaveText('残量');
    await menuItem(page, 'ゴミ箱');
    const sheet = page.getByRole('dialog', { name: 'メニュー' });
    await expect(sheet.locator('.trash-name')).toHaveText('買い物');
    await expect(sheet.locator('.trash-meta')).toHaveText(/^リスト・あと23時間59分で完全に削除$/);
    await sheet.getByRole('button', { name: '元に戻す' }).click();
    await expect(sheet.getByText('ゴミ箱は空です')).toBeVisible();
    expect(await tabNames(page)).toEqual(['予定一覧', 'カレンダー', '毎日', '定期', '現金管理', '残高確認', '交通IC', '残量', '買い物']);
  });

  test('タブの並び替えで固定タブも動かせる。スワイプは新しい並び順の隣へ', async ({ page }) => {
    await open(page);
    await menuItem(page, 'タブの並び替え');
    const sheet = page.getByRole('dialog', { name: 'メニュー' });
    const from = (await sheet.locator('.reorder-row').nth(0).locator('.handle').boundingBox())!;
    const to = (await sheet.locator('.reorder-row').nth(2).boundingBox())!;
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(from.x + from.width / 2, to.y + to.height - 2, { steps: 10 });
    await page.mouse.up();
    // 並び替えの画面には、非表示の「今日の予定」も出る（タブ列には出ない）
    expect(await sheet.locator('.reorder-row .name').allInnerTexts()).toEqual(['カレンダー', '毎日', '予定一覧', '定期', '現金管理', '今日の予定', '残高確認', '交通IC', '残量']);
    expect(await tabNames(page)).toEqual(['カレンダー', '毎日', '予定一覧', '定期', '現金管理', '残高確認', '交通IC', '残量']);
    await page.goBack();
    await swipe(page, 200); // カレンダーは左端になった
    await expect(activeTab(page)).toHaveText('カレンダー');
    await swipe(page, -200);
    await swipe(page, -200);
    await expect(activeTab(page)).toHaveText('予定一覧');
    await page.reload();
    await expect.poll(() => tabNames(page)).toEqual(['カレンダー', '毎日', '予定一覧', '定期', '現金管理', '残高確認', '交通IC', '残量']);
  });
});

test.describe('画面幅', () => {
  for (const width of [320, 390, 412]) {
    test(`幅 ${width}px で横スクロールが出ない`, async ({ page }) => {
      await page.setViewportSize({ width, height: 760 });
      await open(page);
      for (const type of ['メモ', 'リスト']) {
        await menuItem(page, `新規${type}を作成`);
        await page.keyboard.type('とても長いタイトルのタブとても長いタイトルのタブ');
        await page.keyboard.press('Enter');
      }
      await page.getByRole('button', { name: '項目を追加' }).tap();
      await page.keyboard.type('とても長い項目の文字列とても長い項目の文字列とても長い項目の文字列');
      await page.locator('.blank').tap();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      for (const name of ['予定一覧', 'カレンダー', '毎日', '現金管理', '定期']) {
        await page.getByRole('tab', { name }).click();
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      }
      // 定期の詳細画面（ボタンがいちばん多い画面）
      await menuItem(page, '定期の編集');
      await page.getByRole('button', { name: '予定を追加' }).tap();
      const detail = page.getByRole('dialog', { name: '予定の登録' });
      await expect(detail).toBeVisible();
      await page.waitForTimeout(400); // 横から出てくる動きが終わるのを待つ
      expect(await detail.evaluate(el => el.scrollWidth <= el.clientWidth && [...el.querySelectorAll('.chip')].every(c => c.getBoundingClientRect().right <= window.innerWidth))).toBe(true);
      await page.goBack();
      await page.goBack();
      // カレンダー・日別画面・時刻の入力カード
      await page.getByRole('tab', { name: 'カレンダー' }).click();
      const noScroll = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
      expect(await noScroll()).toBe(true);
      await page.locator('.calendar-day').nth(10).click();
      await page.getByLabel('日付タイトル').fill('とても長い日付タイトルとても長い日付タイトルとても長い日付タイトル');
      await page.getByRole('button', { name: '時刻を追加' }).click();
      const card = page.getByRole('dialog', { name: '新規時刻入力' });
      await card.getByLabel('時刻', { exact: true }).fill('08:00');
      await card.getByLabel('自由入力タイトル').fill('とても長い予定のタイトルとても長い予定のタイトル');
      await card.getByRole('combobox', { name: 'タイトル選択' }).selectOption({ label: '＋ 新しいタイトルを追加' });
      expect(await card.evaluate(el => [...el.querySelectorAll('input, select, button')].every(c => c.getBoundingClientRect().right <= window.innerWidth))).toBe(true);
      await card.getByRole('button', { name: 'キャンセル' }).first().click();
      await card.getByRole('button', { name: '決定' }).click();
      await page.getByRole('button', { name: '時刻を追加' }).click();
      await card.getByLabel('時刻', { exact: true }).fill('09:00');
      await card.getByRole('combobox', { name: 'タイトル選択' }).selectOption({ label: '作業' });
      await card.getByRole('button', { name: '決定' }).click();
      await expect(card).toHaveCount(0);
      expect(await noScroll()).toBe(true);
      // プリセットの作成・編集画面、予定タイトル一覧
      await menuItem(page, 'プリセット管理');
      await page.getByRole('dialog', { name: 'プリセット管理' }).getByRole('button', { name: 'プリセット作成' }).click();
      await page.getByLabel('プリセット名').fill('とても長いプリセットの名前とても長いプリセットの名前');
      await page.getByRole('dialog', { name: 'プリセット作成' }).getByRole('button', { name: '保存' }).click();
      await menuItem(page, 'プリセット管理');
      await page.getByRole('dialog', { name: 'プリセット管理' }).getByRole('button', { name: 'プリセットの編集' }).click();
      await page.waitForTimeout(400);
      expect(await noScroll()).toBe(true);
      await page.locator('.preset-manage-row .option-row').click();
      await page.waitForTimeout(400);
      expect(await page.locator('.screen').last().evaluate(el => el.scrollWidth <= el.clientWidth && [...el.querySelectorAll('button')].every(b => b.getBoundingClientRect().right <= window.innerWidth))).toBe(true);
      await page.goBack();
      await page.goBack();
      await menuItem(page, '予定タイトル一覧');
      await page.waitForTimeout(400);
      expect(await page.locator('.screen').evaluate(el => el.scrollWidth <= el.clientWidth && [...el.querySelectorAll('button')].every(b => b.getBoundingClientRect().right <= window.innerWidth))).toBe(true);
      await page.goBack();
      await page.goBack();
      await page.getByRole('tab', { name: '予定一覧' }).click();
      expect(await noScroll()).toBe(true);
      await page.getByRole('button', { name: 'メニュー', exact: true }).click();
      await expect(page.getByRole('dialog', { name: 'メニュー' })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      await page.getByRole('dialog', { name: 'メニュー' }).getByRole('button', { name: 'バックアップ' }).click();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      await page.goBack();
      await menuItem(page, '更新履歴');
      await page.waitForTimeout(400);
      // 長い文は折り返し、横にはみ出さない
      expect(await page.locator('.screen').evaluate(el => el.scrollWidth <= el.clientWidth &&
        [...el.querySelectorAll('.screen-body, li')].every(x => x.scrollWidth <= x.clientWidth && x.getBoundingClientRect().right <= window.innerWidth))).toBe(true);
    });
  }
});

test('外部への通信をせず、コンソールにエラーが出ない', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-01-03T10:00:00+09:00'));
  const errors: string[] = [], requests: string[] = [];
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', e => errors.push(e.message));
  page.on('request', r => requests.push(r.url()));
  await open(page);
  await page.getByRole('tab', { name: '毎日' }).click();
  await swipe(page, -200);
  await menuItem(page, '新規リストを作成');
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: '項目を追加' }).tap();
  await page.keyboard.type('卵');
  await page.locator('.blank').tap();
  await page.getByRole('checkbox', { name: '卵' }).tap();
  await swipe(page, 200);
  await menuItem(page, 'ゴミ箱');
  await page.goBack();
  await page.getByRole('tab', { name: '毎日' }).click();
  await menuItem(page, '毎日の編集');
  await page.getByRole('button', { name: '項目を追加' }).tap();
  await page.keyboard.type('体操');
  await page.getByRole('tab', { name: '履歴' }).tap();
  await page.goBack();
  await page.getByRole('tab', { name: '定期' }).click();
  await menuItem(page, '定期の編集');
  await page.getByRole('button', { name: '予定を追加' }).tap();
  await page.keyboard.type('槽洗浄');
  await page.goBack();
  await page.goBack();
  await expect(page.locator('.rec-row').first()).toBeVisible(); // 1/3 に登録したので、今年の予定がある
  await page.getByRole('tab', { name: 'カレンダー' }).click();
  await swipe(page, 0, -200);
  await page.locator('.calendar-day').nth(10).click();
  await page.getByRole('button', { name: '時刻を追加' }).click();
  await page.getByLabel('時刻', { exact: true }).fill('07:00');
  await page.getByRole('combobox', { name: 'タイトル選択' }).selectOption({ label: '起床' });
  await page.getByRole('button', { name: '決定' }).click();
  await menuItem(page, 'プリセット管理');
  await page.getByRole('dialog', { name: 'プリセット管理' }).getByRole('button', { name: 'プリセット作成' }).click();
  await page.getByLabel('プリセット名').fill('朝');
  await page.getByRole('dialog', { name: 'プリセット作成' }).getByRole('button', { name: '保存' }).click();
  await swipe(page, -200);
  await menuItem(page, 'プリセット管理');
  await page.getByRole('dialog', { name: 'プリセット管理' }).getByRole('button', { name: 'プリセット読み込み' }).click();
  await page.getByRole('button', { name: '朝を読み込む' }).click();
  await menuItem(page, 'AI確認用コピー');
  await page.getByRole('dialog', { name: 'AI確認用コピー' }).or(page.getByRole('status').filter({ hasText: 'コピーしました' })).first().waitFor();
  if (await page.getByRole('dialog', { name: 'AI確認用コピー' }).count()) await page.goBack();
  await menuItem(page, '予定タイトル一覧');
  await page.goBack();
  await menuItem(page, '更新履歴');
  await page.goBack();
  await page.goBack();
  await page.getByRole('tab', { name: '予定一覧' }).click();
  await page.locator('.ten-day-row.is-today button').click();
  await page.goBack();
  expect(errors).toEqual([]);
  // 外部への通信は天気予報（Open-Meteo）だけ。送るのは固定の場所の緯度・経度と、取得する項目の指定だけ
  const outside = requests.filter(url => !url.startsWith('http://127.0.0.1:4173/') && !/^(data|blob):/.test(url));
  expect(outside.length).toBeGreaterThan(0);
  expect(outside.every(url => url === WEATHER_URL)).toBe(true);
  expect(Object.fromEntries(new URL(WEATHER_URL).searchParams)).toEqual({ latitude: '34.89', longitude: '136.94', hourly: 'weather_code,precipitation_probability', models: 'best_match', timezone: 'Asia/Tokyo', forecast_days: '4' });
});

/* ---------- 古い画像の自動削除（前々日以前の画像を、アプリを開いたときに1日1回消す） ---------- */
test.describe('古い画像の自動削除', () => {
  const at = (date: string) => new Date(`${date}T10:00:00+09:00`);
  /** 保存場所を直接さわる（テスト用。ページの CSP で文字列からの関数作成は使えないので、操作の種類で分ける）。 */
  type Op = { kind: 'put'; key: string; value: unknown } | { kind: 'images'; dates: string[] } | { kind: 'many'; n: number } | { kind: 'keys' } | { kind: 'get'; key: string } | { kind: 'delete'; key: string };
  const idb = (page: Page, op: Op) => page.evaluate(async op => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => { const r = indexedDB.open('techo-v1', 1); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
    try {
      return await new Promise<unknown>((resolve, reject) => {
        const tx = db.transaction('app', 'readwrite'), store = tx.objectStore('app');
        let req: IDBRequest | undefined;
        if (op.kind === 'put') store.put(op.value, op.key);
        if (op.kind === 'images') for (const date of op.dates) for (const id of ['a', 'b']) store.put({ id, date, blob: new Blob(['x'], { type: 'image/png' }), createdAt: id === 'a' ? 1 : 2 }, `image:${date}:${id}`);
        if (op.kind === 'many') {
          const big = new Blob([new Uint8Array(100 * 1024)], { type: 'image/png' });
          for (let i = 0; i < op.n; i++) { const date = `2026-11-${String(1 + i % 28).padStart(2, '0')}`; store.put({ id: `p${i}`, date, blob: big, createdAt: i }, `image:${date}:p${i}`); }
        }
        if (op.kind === 'keys') req = store.getAllKeys();
        if (op.kind === 'get') req = store.get(op.key);
        if (op.kind === 'delete') store.delete(op.key);
        tx.oncomplete = () => resolve(req?.result); tx.onerror = () => reject(tx.error);
      });
    } finally { db.close(); }
  }, op);
  const putImages = (page: Page, dates: string[]) => idb(page, { kind: 'images', dates });
  /** 画像のある日付（キーだけを読む）。 */
  const imageDates = async (page: Page) => [...new Set((await idb(page, { kind: 'keys' }) as string[]).filter(k => k.startsWith('image:')).map(k => k.split(':')[1]))].sort();
  const lastCleanup = (page: Page) => idb(page, { kind: 'get', key: 'cleanup:images' });
  const forgetCleanup = (page: Page) => idb(page, { kind: 'delete', key: 'cleanup:images' });
  /** 開いたときの処理が終わるのを待つ（裏で行うので、画面の表示とは別に少し待つ）。 */
  const settle = (page: Page) => page.waitForTimeout(1500);

  test('前々日以前の画像を消し、前日・今日・未来の日の画像と、その日の予定は残す。同じ日は1回だけ、日が変わるとまた行う', async ({ page }) => {
    await page.clock.setFixedTime(at('2026-12-14'));
    await open(page);
    await expect.poll(() => lastCleanup(page)).toBe('2026-12-14'); // 初めて開いたとき
    // 予定と画像を用意する（前々日以前の日にも予定がある）
    await page.getByRole('tab', { name: '毎日' }).click();
    await expect.poll(() => savedActive(page)).toBe('daily');
    const data = await savedData(page);
    const entry = (id: string, time: string) => ({ id, time, nextDay: false, freeTitle: '古い予定', titleId: null, elapsedTitle: '' });
    data.days['2026-12-10'] = { title: '昔の日', entries: [entry('e1', '08:00')] };
    data.days['2026-12-12'] = { title: '前々日', entries: [entry('e2', '09:00'), entry('e3', '10:00')] };
    await idb(page, { kind: 'put', key: 'data', value: data });
    await putImages(page, ['2026-12-10', '2026-12-12', '2026-12-13', '2026-12-14', '2026-12-15', '2026-12-20']);
    await forgetCleanup(page); // まだ今日は削除していないことにする
    await page.reload();
    await expect(page.getByRole('tablist')).toBeVisible();
    await expect.poll(() => imageDates(page)).toEqual(['2026-12-13', '2026-12-14', '2026-12-15', '2026-12-20']);
    expect(await lastCleanup(page)).toBe('2026-12-14');
    // 予定は残る
    const after = await savedData(page);
    expect(after.days['2026-12-10']).toEqual(data.days['2026-12-10']);
    expect(after.days['2026-12-12']).toEqual(data.days['2026-12-12']);
    await page.getByRole('tab', { name: 'カレンダー' }).click();
    await page.getByRole('button', { name: /^2026-12-12/ }).click();
    await expect(page.getByLabel('日付タイトル')).toHaveValue('前々日');
    await expect(page.locator('.day-detail .entry-content')).toHaveText(['09:00古い予定', '10:00古い予定']);
    await expect(page.locator('.day-image')).toHaveCount(0);

    // 同じ日にもう一度開いても、削除は行わない
    await putImages(page, ['2026-12-11']);
    await page.reload();
    await settle(page);
    expect(await imageDates(page)).toEqual(['2026-12-11', '2026-12-13', '2026-12-14', '2026-12-15', '2026-12-20']);
    // 日付が変わって開くと、また行う（12月15日には、12月13日以前を消す）
    await page.clock.setFixedTime(at('2026-12-15'));
    await page.reload();
    await expect.poll(() => imageDates(page)).toEqual(['2026-12-14', '2026-12-15', '2026-12-20']);
    expect(await lastCleanup(page)).toBe('2026-12-15');
  });

  test('削除に失敗しても何も表示せず、次に開いたときにもう一度試す', async ({ page }) => {
    await page.clock.setFixedTime(at('2026-12-14'));
    // テスト用：印があるとき、削除と記録の書き込みを途中で取り消す（失敗のまね）
    await page.addInitScript(() => {
      const put = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function (this: IDBObjectStore, value: unknown, key?: IDBValidKey) {
        if (key === 'cleanup:images' && localStorage.getItem('test-fail-cleanup') === '1') { this.transaction.abort(); return {} as IDBRequest<IDBValidKey>; }
        return put.call(this, value, key);
      };
    });
    const errors: string[] = [];
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('pageerror', e => errors.push(e.message));
    await open(page);
    await expect.poll(() => lastCleanup(page)).toBe('2026-12-14');
    await putImages(page, ['2026-12-01', '2026-12-14']);
    await forgetCleanup(page);
    await page.evaluate(() => localStorage.setItem('test-fail-cleanup', '1'));
    await page.reload();
    await settle(page);
    expect(await imageDates(page)).toEqual(['2026-12-01', '2026-12-14']); // 消えていない（取り消された）
    expect(await lastCleanup(page)).toBeUndefined();                       // 記録も残らない
    await expect(page.getByRole('alert')).toHaveCount(0);
    await expect(page.getByRole('status')).toHaveCount(0);
    await page.getByRole('tab', { name: '毎日' }).click();                 // そのまま使える
    await expect(activeTab(page)).toHaveText('毎日');
    expect(errors).toEqual([]);
    // 次に開いたときにもう一度試す
    await page.evaluate(() => localStorage.removeItem('test-fail-cleanup'));
    await page.reload();
    await expect.poll(() => imageDates(page)).toEqual(['2026-12-14']);
    expect(await lastCleanup(page)).toBe('2026-12-14');
  });

  test('画像がたくさんあっても、起動と操作を待たせない（削除は画面の表示の後に裏で行う）', async ({ page }) => {
    await page.clock.setFixedTime(at('2026-12-14'));
    await open(page);
    await expect.poll(() => lastCleanup(page)).toBe('2026-12-14');
    // 古い日の画像 300枚（1枚 100KB）
    await idb(page, { kind: 'many', n: 300 });
    await forgetCleanup(page);
    const start = Date.now();
    await page.reload();
    await expect(page.getByRole('tablist')).toBeVisible();
    await page.getByRole('tab', { name: '毎日' }).click();
    await expect(activeTab(page)).toHaveText('毎日');
    const ready = Date.now() - start;
    await expect.poll(() => imageDates(page)).toEqual([]);
    expect(ready).toBeLessThan(5000);
  });

  test('前々日以前の日別画面には「画像追加」を出さない。前日・今日・未来の日には出す', async ({ page }) => {
    await page.clock.setFixedTime(at('2026-12-14'));
    await open(page);
    await page.getByRole('tab', { name: 'カレンダー' }).click();
    for (const [date, shown] of [['2026-12-12', false], ['2026-12-01', false], ['2026-12-13', true], ['2026-12-14', true], ['2026-12-20', true]] as const) {
      await page.getByRole('button', { name: new RegExp(`^${date}`) }).click();
      await page.getByRole('button', { name: '時刻を追加' }).click();
      const card = page.getByRole('dialog', { name: '新規時刻入力' });
      await expect(card).toBeVisible();
      await expect(card.getByRole('button', { name: '画像追加' })).toHaveCount(shown ? 1 : 0);
      await card.getByRole('button', { name: 'キャンセル' }).click();
      await page.goBack();
    }
  });
});

/* ---------- リストの子項目の折りたたみ（初めは折りたたみ。開閉の状態は保存しない） ---------- */
test.describe('リストの折りたたみ', () => {
  const C = (id: string, text: string, done = false) => ({ id, text, done });
  const P = (id: string, text: string, children: ReturnType<typeof C>[] = [], done = false) => ({ id, text, done, children });
  const seedTab = (todoFirst = '野菜') => ({
    id: 'L', type: 'list', title: '買い物',
    todo: [P('p1', todoFirst, [C('c1', '人参'), C('c2', '玉ねぎ'), C('c3', '芋')]), P('p2', '肉', [C('c4', '豚')]), P('p3', '卵')],
    done: [P('d1', '済んだ', [C('d2', '済んだ子', true)], true)],
  });
  /** 作り物のリストを1つ入れて開き直す。 */
  async function seed(page: Page, tab: object = seedTab()) {
    await open(page);
    await page.getByRole('tab', { name: '毎日' }).click();
    await expect.poll(() => savedActive(page)).toBe('daily');
    const data = await savedData(page);
    data.tabs.push(tab); data.activeId = 'L';
    await page.evaluate(async value => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => { const r = indexedDB.open('techo-v1', 1); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
      await new Promise<void>((resolve, reject) => { const tx = db.transaction('app', 'readwrite'); tx.objectStore('app').put(value, 'data'); tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); });
      db.close();
    }, data);
    await page.reload();
    await expect(activeTab(page)).toHaveText(/買い物/);
  }
  const texts = (page: Page) => page.locator('.todo-card .row .text').allInnerTexts();
  const fold = (page: Page, text: string) => page.locator('.row', { has: page.locator('.text', { hasText: new RegExp(`^${text}$`) }) }).locator('.fold');
  const savedTab = async (page: Page) => (await savedData(page)).tabs.find((t: { id: string }) => t.id === 'L');
  const rotation = (page: Page, text: string) => fold(page, text).locator('.fold-mark').evaluate(el => getComputedStyle(el).transform);

  test('起動したときは、子項目がある親がすべて折りたたまれ、件数が出る。押すと開閉し、向きが変わる。タブを移っても覚えていて、開き直すと折りたたみに戻る。保存はしない', async ({ page }) => {
    await seed(page);
    expect(await texts(page)).toEqual(['野菜', '肉', '卵']);
    await expect(page.locator('.todo-card .fold')).toHaveCount(2);            // 子項目がない「卵」にはない
    await expect(fold(page, '野菜')).toHaveText('3');
    await expect(fold(page, '肉')).toHaveText('1');
    await expect(fold(page, '野菜')).toHaveAttribute('aria-expanded', 'false');
    await expect.poll(() => rotation(page, '野菜')).toBe('none');               // 右向き「›」
    await expect(activeTab(page).locator('.badge')).toHaveText('7');          // 隠れている子項目も数える

    await fold(page, '野菜').tap();
    expect(await texts(page)).toEqual(['野菜', '人参', '玉ねぎ', '芋', '肉', '卵']);
    await expect(fold(page, '野菜')).toHaveAttribute('aria-expanded', 'true');
    await expect(fold(page, '野菜')).toHaveText('');                          // 開いているときは件数を出さない
    await expect.poll(() => rotation(page, '野菜')).toMatch(/^matrix\(0, 1, -1, 0/); // 90度回って下向き「∨」
    await expect(activeTab(page).locator('.badge')).toHaveText('7');
    await fold(page, '野菜').tap();
    expect(await texts(page)).toEqual(['野菜', '肉', '卵']);
    await fold(page, '肉').tap();

    // タブを移って戻っても、開いた親は開いたまま
    await page.getByRole('tab', { name: '毎日' }).click();
    await page.getByRole('tab', { name: /買い物/ }).click();
    expect(await texts(page)).toEqual(['野菜', '肉', '豚', '卵']);
    // 開閉の状態は保存データ（＝バックアップの中身）に入らない
    expect(await savedTab(page)).toEqual(seedTab());
    expect(JSON.stringify(await savedData(page))).not.toMatch(/open|fold|collapse|expand/i);
    // 開き直すと、すべて折りたたみに戻る
    await page.reload();
    expect(await texts(page)).toEqual(['野菜', '肉', '卵']);
    // チェック済みの項目でも使える
    await expect(page.locator('.done-card .row .text')).toHaveText(['済んだ']);
    await page.locator('.done-card .fold').tap();
    await expect(page.locator('.done-card .row .text')).toHaveText(['済んだ', '済んだ子']);
  });

  test('マークを押しても、チェック・編集・長押しメニュー・並べ替えは起きない。入力中に押すと、入力を確定してから開閉する', async ({ page }) => {
    await seed(page);
    await fold(page, '野菜').tap();
    await expect(page.getByRole('checkbox', { name: '野菜' })).toHaveAttribute('aria-checked', 'false');
    await expect(page.locator('textarea.text')).toHaveCount(0);
    // 長押ししても、メニューも並べ替えも始まらない（指を離したところで、押したのと同じく開閉する）
    await longPress(page, '.row[data-id="p2"] .fold', 800);
    await expect(page.getByRole('menu')).toHaveCount(0);
    await expect(page.locator('.row.lifted')).toHaveCount(0);
    expect(await texts(page)).toEqual(['野菜', '人参', '玉ねぎ', '芋', '肉', '豚', '卵']);
    expect(await savedTab(page)).toEqual(seedTab());
    // 入力中に押す
    await page.locator('.row[data-id="p1"] .text').tap();
    await expect(page.locator('textarea.text')).toBeFocused();
    await page.keyboard.press('End');
    await page.keyboard.type('と果物');
    await fold(page, '野菜と果物').tap();
    await expect(page.locator('textarea.text')).toHaveCount(0);
    expect(await texts(page)).toEqual(['野菜と果物', '肉', '豚', '卵']);
    await expect.poll(async () => (await savedTab(page)).todo[0].text).toBe('野菜と果物');
  });

  test('改行・インデント・並べ替え・実行済み。子項目がなくなるとマークが消える', async ({ page }) => {
    await seed(page);
    // 折りたたんだ親の入力中に改行すると、子項目の後ろに親と同じ階層で作る
    await page.locator('.row[data-id="p1"] .text').tap();
    await page.keyboard.press('End');
    await page.keyboard.press('Enter');
    await page.keyboard.type('果物');
    await page.locator('.blank').tap();
    expect(await texts(page)).toEqual(['野菜', '果物', '肉', '卵']);
    let tab = await savedTab(page);
    expect(tab.todo.map((p: { text: string }) => p.text)).toEqual(['野菜', '果物', '肉', '卵']);
    expect(tab.todo[0].children).toHaveLength(3);
    // 折りたたんでいる「肉」の子にすると、「肉」を開く
    await longPress(page, '.row[data-id="p3"] .text');
    await page.getByRole('menuitem', { name: 'インデント' }).tap();
    expect(await texts(page)).toEqual(['野菜', '果物', '肉', '豚', '卵']);
    await expect(fold(page, '肉')).toHaveAttribute('aria-expanded', 'true');
    // 折りたたんだ親を並べ替えると、子項目も一緒に動く
    const handle = (await page.locator('.row[data-id="p1"] .handle').boundingBox())!;
    const last = (await page.locator('.todo-card .row').last().boundingBox())!;
    const x = handle.x + handle.width / 2, y = handle.y + handle.height / 2;
    const session = await page.context().newCDPSession(page);
    await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    await page.waitForTimeout(600);
    for (let i = 1; i <= 10; i++) await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y + (last.y + last.height - y) * i / 10 }] });
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await session.detach();
    expect(await texts(page)).toEqual(['果物', '肉', '豚', '卵', '野菜']);
    tab = await savedTab(page);
    expect(tab.todo.at(-1)).toMatchObject({ text: '野菜', children: [{ text: '人参' }, { text: '玉ねぎ' }, { text: '芋' }] });
    // 折りたたんだ親を実行済みにすると、子項目も一緒に実行済みになる
    await page.getByRole('checkbox', { name: '野菜' }).tap();
    await expect.poll(async () => (await savedTab(page)).done.map((p: { text: string }) => p.text)).toContain('野菜');
    tab = await savedTab(page);
    expect(tab.done.find((p: { text: string }) => p.text === '野菜').children.every((c: { done: boolean }) => c.done)).toBe(true);
    // 子項目をすべて消すと、マークが消える
    for (const text of ['卵', '豚']) {
      await longPress(page, `.row.child:has(.text:text-is("${text}")) .text`);
      await page.getByRole('menuitem', { name: '削除' }).tap();
    }
    await expect(fold(page, '肉')).toHaveCount(0);
    await expect(activeTab(page).locator('.badge')).toHaveText('2');
  });

  for (const width of [320, 390, 412]) test(`幅 ${width}px：マークと件数を足しても崩れない。つまみは右端にそろう`, async ({ page }) => {
    await page.setViewportSize({ width, height: 780 });
    const tab = seedTab('とても長い親の項目の名前とても長い親の項目の名前とても長い親の項目の名前');
    tab.todo[0].children = Array.from({ length: 128 }, (_, i) => C(`m${i}`, `子${i}`));
    await seed(page, tab);
    await expect(fold(page, tab.todo[0].text)).toHaveText('128');
    const check = () => page.evaluate(() => {
      const handles = [...document.querySelectorAll('.todo-card .row .handle')].map(h => Math.round(h.getBoundingClientRect().right));
      const folds = [...document.querySelectorAll('.todo-card .fold')].map(f => f.getBoundingClientRect());
      return {
        scroll: document.documentElement.scrollWidth <= window.innerWidth,
        aligned: new Set(handles).size === 1,
        inside: folds.every(r => r.right <= window.innerWidth && r.width >= 44 && r.height >= 44),
      };
    });
    expect(await check()).toEqual({ scroll: true, aligned: true, inside: true });
    await fold(page, '肉').tap();
    expect(await check()).toEqual({ scroll: true, aligned: true, inside: true });
  });
});

/* ---------- 現金管理タブ ---------- */
test.describe('現金管理', () => {
  const at = (date: string) => new Date(`${date}T10:00:00+09:00`);
  const cashTab = (page: Page) => page.getByRole('tab', { name: '現金管理' });
  const rows = (page: Page, root = page.locator('.page')) => root.locator('.cash-row').evaluateAll(els => els.map(e => e.getAttribute('aria-label')));
  const now = (page: Page) => page.locator('.page .cash-last-value');
  const editor = (page: Page) => page.getByRole('dialog', { name: /出金・入金の記録|記録の修正|記録を削除/ });
  async function record(page: Page, amount: string, memo = '', opts: { kind?: '出金' | '入金'; date?: string } = {}) {
    await page.getByRole('button', { name: '出金・入金を記録' }).tap();
    const card = editor(page);
    await expect(card.getByLabel('金額', { exact: true })).toBeFocused();
    if (opts.kind) await card.getByRole('radio', { name: opts.kind }).click();
    if (opts.date) await card.getByLabel('日付').fill(opts.date);
    await card.getByLabel('金額', { exact: true }).fill(amount);
    if (memo) await card.getByLabel('内容').fill(memo);
    await card.getByRole('button', { name: '決定' }).click();
    await expect(card).toHaveCount(0);
  }
  async function start(page: Page, amount: string) {
    await page.getByRole('textbox', { name: '最初の残高' }).fill(amount);
    await page.getByRole('button', { name: '決定' }).click();
    await expect(page.getByRole('button', { name: '出金・入金を記録' })).toBeVisible();
  }
  const savedCash = async (page: Page) => (await savedData(page))?.cash;
  const color = (page: Page, selector: string) => page.locator(selector).first().evaluate(el => getComputedStyle(el).color);
  const cssVar = (page: Page, name: string) => page.evaluate(n => { const el = document.createElement('span'); el.style.color = `var(${n})`; document.body.append(el); const c = getComputedStyle(el).color; el.remove(); return c; }, name);

  test('最初の残高を入れると記録できる。出金・入金・修正・削除で残高を計算し直す。色', async ({ page }) => {
    await page.clock.setFixedTime(at('2026-12-14'));
    await open(page);
    await cashTab(page).click();
    await expect(page.locator('.titlebar h1')).toHaveText('現金管理');
    await expect(activeTab(page).locator('.badge')).toHaveCount(0);
    await expect(page.getByText('最初の残高を入力してください')).toBeVisible();
    await expect(page.getByRole('button', { name: '出金・入金を記録' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: '決定' })).toBeDisabled();
    await start(page, '10000');
    await expect(page.locator('.page .cash-opening')).toHaveText('12月の月初の残高10,000円');
    await expect(page.locator('.page .cash-last-label')).toHaveText('現在の残高');
    await expect(now(page)).toHaveText('10,000円');
    expect(await savedCash(page)).toEqual({ start: 10000, records: [] });

    // 入力カード：日付は今日、種類は出金。0円・空欄・未来の日は決定できない。前の月の日は選べる
    await page.getByRole('button', { name: '出金・入金を記録' }).tap();
    const card = editor(page);
    await expect(card).toHaveAccessibleName('出金・入金の記録');
    const date = card.getByLabel('日付'), amount = card.getByLabel('金額', { exact: true }), ok = card.getByRole('button', { name: '決定' });
    await expect(date).toHaveValue('2026-12-14');
    await expect(date).not.toHaveAttribute('min');
    await expect(date).toHaveAttribute('max', '2026-12-14');
    await expect(amount).toHaveAttribute('inputmode', 'numeric');
    await expect(card.getByRole('radio', { name: '出金' })).toHaveAttribute('aria-checked', 'true');
    await expect(ok).toBeDisabled();
    await amount.fill('0');
    await expect(ok).toBeDisabled();
    await amount.fill('2354');
    await expect(ok).toBeEnabled();
    await date.fill('2026-12-15');
    await expect(ok).toBeDisabled();
    await date.fill('2025-11-30');
    await expect(ok).toBeEnabled();
    await date.fill('2026-12-14');
    await card.getByLabel('内容').fill('自販機');
    await ok.click();
    await expect(card).toHaveCount(0);
    await expect(now(page)).toHaveText('7,646円');
    await record(page, '500', '拾った', { kind: '入金', date: '2026-12-10' });
    await record(page, '100'); // 金額だけでも記録できる
    expect(await rows(page)).toEqual(['12/10　拾った　500円　入金', '12/14　自販機　2,354円　出金', '12/14　100円　出金']); // 古い順
    await expect(now(page)).toHaveText('8,046円');

    // 色：金額はほかの文字と同じ白。「出金」「入金」だけカレンダーの日曜・土曜の色
    expect(await color(page, '.cash-kind.out')).toBe(await cssVar(page, '--red'));
    expect(await color(page, '.cash-kind.in')).toBe(await cssVar(page, '--s-saturday'));
    expect(await color(page, '.cash-row .cash-yen')).toBe(await color(page, '.cash-memo'));
    expect(await color(page, '.cash-row .cash-yen')).toBe(await cssVar(page, '--text'));
    expect(await color(page, '.cash-last-value')).toBe(await cssVar(page, '--text'));

    // 修正・削除
    await page.locator('.cash-row').nth(1).tap();
    await expect(editor(page)).toHaveAccessibleName('記録の修正');
    await editor(page).getByLabel('金額', { exact: true }).fill('3,000');
    await editor(page).getByRole('button', { name: '決定' }).click();
    await expect(now(page)).toHaveText('7,400円');
    await page.locator('.cash-row').nth(2).tap();
    await editor(page).getByRole('button', { name: '削除' }).click();
    await expect(editor(page)).toContainText('この記録を削除しますか？');
    await editor(page).getByRole('button', { name: '削除' }).click();
    await expect(editor(page)).toHaveCount(0);
    expect(await rows(page)).toEqual(['12/10　拾った　500円　入金', '12/14　自販機　3,000円　出金']);
    await expect(now(page)).toHaveText('7,500円');

    // 最初の残高を変えると計算し直す。マイナスの残高は日曜の色
    await menuItem(page, '最初の残高を変更');
    const startCard = page.getByRole('dialog', { name: '最初の残高' });
    await expect(startCard.getByRole('textbox', { name: '最初の残高' })).toHaveValue('10000');
    await startCard.getByRole('textbox', { name: '最初の残高' }).fill('-1000');
    await startCard.getByRole('button', { name: '決定' }).click();
    await expect(startCard).toHaveCount(0);
    await expect(page.locator('.page .cash-opening')).toHaveText('12月の月初の残高−1,000円');
    await expect(now(page)).toHaveText('−3,500円');
    expect(await color(page, '.cash-last-value')).toBe(await cssVar(page, '--red'));
    expect(await color(page, '.cash-opening .cash-yen')).toBe(await cssVar(page, '--red'));
    const cash = await savedCash(page);
    expect(cash.start).toBe(-1000);
    expect(cash.records.map((r: { kind: string; amount: number; memo: string; date: string }) => [r.date, r.kind, r.amount, r.memo]))
      .toEqual([['2026-12-14', 'out', 3000, '自販機'], ['2026-12-10', 'in', 500, '拾った']]);
    await page.reload();
    await expect(now(page)).toHaveText('−3,500円');
  });

  test('前の月の日付でも記録でき、前月以前のその月に出る。前の月の記録の追加・修正・削除で今月の残高を計算し直す。過去のデータを削除しても今の残高は変わらない', async ({ page }) => {
    await page.clock.setFixedTime(at('2026-12-14'));
    await open(page);
    await cashTab(page).click();
    await start(page, '10000');
    await expect(page.locator('.page .cash-empty')).toHaveText('12月の記録はありません');
    await record(page, '3000', '駐車場', { date: '2026-11-20' });
    await expect(page.locator('.page .cash-opening')).toHaveText('12月の月初の残高7,000円');
    await expect(now(page)).toHaveText('7,000円');
    await expect(page.locator('.page .cash-empty')).toHaveText('12月の記録はありません'); // 前の月の記録は今月には出ない
    await record(page, '1000', '', { kind: '入金', date: '2026-09-05' });
    await record(page, '500', '', { kind: '入金', date: '2026-08-10' });
    await record(page, '100');
    await expect(page.locator('.page .cash-opening')).toHaveText('12月の月初の残高8,500円');
    expect(await rows(page)).toEqual(['12/14　100円　出金']);
    await expect(now(page)).toHaveText('8,400円');

    // 前月以前：記録がある月だけ、新しい月から（10月は出ない）
    await menuItem(page, '前月以前の記録');
    const past = page.getByRole('dialog', { name: '前月以前' });
    await expect(past.locator('.cash-month-name')).toHaveText(['2026年11月', '2026年9月', '2026年8月']);
    await expect(past.locator('.cash-month-row').first()).toContainText('月末の残高 8,500円');
    await expect(past.locator('.cash-month-row').first()).toContainText('出金の合計 3,000円');
    await expect(past.locator('.cash-month-row').nth(1)).toContainText('月末の残高 11,500円');
    await expect(past.locator('.cash-month-row').nth(2)).toContainText('月末の残高 10,500円');
    await past.locator('.cash-month-row').first().click();
    const month = page.getByRole('dialog', { name: '2026年11月' });
    await expect(month.locator('.cash-opening')).toHaveText('11月の月初の残高11,500円');
    expect(await rows(page, month)).toEqual(['11/20　駐車場　3,000円　出金']);
    await expect(month.locator('.cash-last-label')).toHaveText('11月の月末の残高');
    await expect(month.locator('.cash-last-value')).toHaveText('8,500円');
    // 前の月の記録を直す
    await month.locator('.cash-row').tap();
    await expect(editor(page).getByLabel('日付')).not.toHaveAttribute('min');
    await expect(editor(page).getByLabel('日付')).toHaveAttribute('max', '2026-12-14');
    await editor(page).getByLabel('金額', { exact: true }).fill('4000');
    await editor(page).getByRole('button', { name: '決定' }).click();
    await expect(month.locator('.cash-last-value')).toHaveText('7,500円');
    await page.goBack();
    await expect(month).toHaveCount(0);
    await expect(past.locator('.cash-month-row').first()).toContainText('月末の残高 7,500円');
    // 前の月の記録を削除する
    await past.locator('.cash-month-row').nth(1).click();
    const sep = page.getByRole('dialog', { name: '2026年9月' });
    await sep.locator('.cash-row').tap();
    await editor(page).getByRole('button', { name: '削除' }).click();
    await editor(page).getByRole('button', { name: '削除' }).click();
    await expect(editor(page)).toHaveCount(0);
    expect(await rows(page, sep)).toEqual([]);
    await page.goBack();
    await expect(past.locator('.cash-month-name')).toHaveText(['2026年11月', '2026年8月']);
    await expect(past.locator('.cash-month-row').first()).toContainText('月末の残高 6,500円');
    await page.goBack();
    await expect(page.locator('.page .cash-opening')).toHaveText('12月の月初の残高6,500円');
    await expect(now(page)).toHaveText('6,400円');

    // 過去のデータを削除（キャンセルでは何も変わらない）
    await menuItem(page, '前月以前の記録');
    await past.getByRole('button', { name: '過去のデータを削除' }).click();
    const confirm = page.getByRole('dialog', { name: '過去のデータを削除' });
    await expect(confirm).toContainText('8月〜11月の記録（2件）を削除します。今の残高は変わりません。元に戻せません。');
    await confirm.getByRole('button', { name: 'キャンセル' }).click();
    await expect(past.locator('.cash-month-row')).toHaveCount(2);
    await past.getByRole('button', { name: '過去のデータを削除' }).click();
    await confirm.getByRole('button', { name: '削除' }).click();
    await expect(confirm).toHaveCount(0);
    await expect(past.getByText('前月以前の記録はありません')).toBeVisible();
    await expect(past.getByRole('button', { name: '過去のデータを削除' })).toBeDisabled();
    await page.goBack();
    await expect(page.locator('.page .cash-opening')).toHaveText('12月の月初の残高6,500円');
    await expect(now(page)).toHaveText('6,400円');
    const cash = await savedCash(page);
    expect(cash.start).toBe(6500);
    expect(cash).not.toHaveProperty('startMonth');
    expect(cash.records.map((r: { date: string }) => r.date)).toEqual(['2026-12-14']);
  });

  test('月が変わると、前月の最後の残高が今月の月初の残高になる（今月に記録がなくても表示する）', async ({ page }) => {
    await page.clock.setFixedTime(at('2026-11-20'));
    await open(page);
    await cashTab(page).click();
    await start(page, '10000');
    await record(page, '3000', '駐車場');
    await page.clock.setFixedTime(at('2026-12-14'));
    await page.reload();
    await expect(page.locator('.page .cash-opening')).toHaveText('12月の月初の残高7,000円');
    await expect(page.locator('.page .cash-empty')).toHaveText('12月の記録はありません');
    await expect(now(page)).toHaveText('7,000円');
  });

  test('今までの保存データ（始まりの月あり）は、残高を変えずにそのまま使える', async ({ page }) => {
    await page.clock.setFixedTime(at('2026-12-14'));
    await open(page);
    await page.getByRole('tab', { name: '毎日' }).click();
    await expect.poll(() => savedActive(page)).toBe('daily');
    const data = await savedData(page);
    data.cash = { start: 10000, startMonth: '2026-11', records: [
      { id: 'a', date: '2026-11-03', kind: 'out', amount: 3000, memo: '駐車場' }, { id: 'b', date: '2026-12-01', kind: 'in', amount: 500, memo: '' }] };
    await page.evaluate(async value => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => { const r = indexedDB.open('techo-v1', 1); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
      await new Promise<void>((resolve, reject) => { const tx = db.transaction('app', 'readwrite'); tx.objectStore('app').put(value, 'data'); tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); });
      db.close();
    }, data);
    await page.reload();
    await cashTab(page).click();
    await expect(page.locator('.page .cash-opening')).toHaveText('12月の月初の残高7,000円');
    await expect(now(page)).toHaveText('7,500円');
    await record(page, '200');
    await expect(now(page)).toHaveText('7,300円');
    const cash = await savedCash(page);
    expect(cash).not.toHaveProperty('startMonth');
    expect(cash.start).toBe(10000);
    expect(cash.records).toHaveLength(3);
  });

  const checkOff = (page: Page) => page.locator('.page').getByRole('button', { name: '残高を照合済みにする' });
  const checkOn = (page: Page) => page.locator('.page').getByRole('button', { name: '残高の照合を取り消す' });
  const checkDate = (page: Page) => page.locator('.page .cash-check-date');

  test('残高チェック：押すと紫のチェックと日付が出て、もう一度押すと外れる。残高が変わったときだけ自動で外れる。開き直しても残る', async ({ page }) => {
    await page.clock.setFixedTime(at('2026-12-19'));
    await open(page);
    await cashTab(page).click();
    await expect(checkOff(page)).toHaveCount(0);                 // 最初の残高がないうちは出さない
    await start(page, '10000');
    await record(page, '1000', '先月', { date: '2026-11-20' });
    await record(page, '500', '自販機');
    await expect(checkDate(page)).toHaveText('');
    const ring = () => page.locator('.page .cash-check-ring').evaluate(el => { const c = getComputedStyle(el); return { bg: c.backgroundColor, border: c.borderTopColor, color: c.color, svg: el.querySelectorAll('svg').length }; });
    expect(await ring()).toMatchObject({ bg: 'rgba(0, 0, 0, 0)', border: 'rgb(154, 160, 166)', svg: 0 });
    const check = async () => { await checkOff(page).tap(); await expect(checkDate(page)).toHaveText('12/19 照合済み'); };
    await check();
    await expect(page.getByRole('dialog')).toHaveCount(0);       // 確認の画面は出さない
    const accent = await cssVar(page, '--accent');
    expect(await ring()).toEqual({ bg: accent, border: accent, color: 'rgb(255, 255, 255)', svg: 1 });
    expect(await color(page, '.cash-check-date')).toBe(await cssVar(page, '--text-sub'));
    await checkOn(page).tap();
    await expect(checkOff(page)).toBeVisible();
    await expect(checkDate(page)).toHaveText('');

    // 残高が変わらない変更では外れない：内容だけ、日付だけ、過去のデータを削除
    await check();
    const edit = async (n: number, fn: (card: ReturnType<typeof editor>) => Promise<void>) => { await page.locator('.page .cash-row').nth(n).tap(); await fn(editor(page)); await editor(page).getByRole('button', { name: '決定' }).click(); await expect(editor(page)).toHaveCount(0); };
    await edit(0, card => card.getByLabel('内容').fill('駐車場'));
    await expect(checkOn(page)).toBeVisible();
    await edit(0, card => card.getByLabel('日付').fill('2026-12-01'));
    await expect(page.locator('.page .cash-row')).toContainText('12/1');
    await expect(checkOn(page)).toBeVisible();
    await menuItem(page, '前月以前の記録');
    const past = page.getByRole('dialog', { name: '前月以前' });
    await expect(past.locator('.cash-month-row')).toHaveCount(1);
    await expect(past.locator('.cash-check')).toHaveCount(0);    // 前月以前の画面には出さない
    await past.locator('.cash-month-row').click();
    await expect(page.getByText('11月の月末の残高')).toBeVisible();
    await expect(page.locator('.screen .cash-check')).toHaveCount(0);
    await page.goBack();
    await past.getByRole('button', { name: '過去のデータを削除' }).click();
    await page.getByRole('dialog', { name: '過去のデータを削除' }).getByRole('button', { name: '削除' }).click();
    await expect(past.getByText('前月以前の記録はありません')).toBeVisible();
    await page.goBack();
    await expect(past).toHaveCount(0);
    await expect(now(page)).toHaveText('8,500円');
    await expect(checkDate(page)).toHaveText('12/19 照合済み');

    // 開き直しても、次の日になっても残る（日付は照合した日のまま）
    await expect.poll(async () => (await savedCash(page)).checkedAt).toBe(at('2026-12-19').getTime());
    await page.clock.setFixedTime(at('2026-12-20'));
    await page.reload();
    await expect(checkOn(page)).toBeVisible();
    await expect(checkDate(page)).toHaveText('12/19 照合済み');
    await page.clock.setFixedTime(at('2026-12-19'));
    await page.reload();

    // 残高が変わると外れる：追加、金額の変更、種類の変更、削除、最初の残高の変更
    const changes: (() => Promise<void>)[] = [
      () => record(page, '100'),
      () => edit(1, card => card.getByLabel('金額', { exact: true }).fill('200')),
      () => edit(1, card => card.getByRole('radio', { name: '入金' }).click()),
      async () => { await page.locator('.page .cash-row').nth(1).tap(); await editor(page).getByRole('button', { name: '削除' }).click(); await editor(page).getByRole('button', { name: '削除' }).click(); await expect(editor(page)).toHaveCount(0); },
      async () => { await menuItem(page, '最初の残高を変更'); const card = page.getByRole('dialog', { name: '最初の残高' }); await card.getByRole('textbox', { name: '最初の残高' }).fill('1'); await card.getByRole('button', { name: '決定' }).click(); await expect(card).toHaveCount(0); },
    ];
    await expect(checkOn(page)).toBeVisible();
    for (const [i, change] of changes.entries()) {
      if (i) await check();
      await change();
      await expect(checkOff(page)).toBeVisible();
      await expect(checkDate(page)).toHaveText('');
    }
    // 年が変わったら、照合した日付に年を付ける
    await check();
    await expect.poll(async () => (await savedCash(page)).checkedAt).toBe(at('2026-12-19').getTime());
    await page.clock.setFixedTime(at('2027-01-05'));
    await page.reload();
    await expect(checkDate(page)).toHaveText('2026/12/19 照合済み');
  });

  for (const width of [320, 390, 412]) test(`幅 ${width}px：残高チェックが、大きな金額・マイナスの残高でも重ならない`, async ({ page }) => {
    await page.setViewportSize({ width, height: 700 });
    await page.clock.setFixedTime(at('2026-12-19'));
    await open(page);
    await cashTab(page).click();
    await start(page, '8500');
    for (const amount of ['8500', '-1234567', '-999999999999']) {
      await menuItem(page, '最初の残高を変更');
      const card = page.getByRole('dialog', { name: '最初の残高' });
      await card.getByRole('textbox', { name: '最初の残高' }).fill(amount);
      await card.getByRole('button', { name: '決定' }).click();
      await expect(card).toHaveCount(0);
      const before = await checkButtonBox(page);
      if (await checkOff(page).count()) await checkOff(page).tap();
      await expect(checkDate(page)).toHaveText('12/19 照合済み');
      expect(await checkButtonBox(page)).toEqual(before);        // 押しても位置が動かない
      const layout = await page.evaluate(() => {
        const text = (s: string) => { const range = document.createRange(); range.selectNodeContents(document.querySelector(`.page ${s}`)!); const r = range.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom }; };
        const b = document.querySelector('.page .cash-check')!.getBoundingClientRect();
        return { yen: text('.cash-last-value'), date: text('.cash-check-date'), button: { l: b.left, r: b.right, t: b.top, b: b.bottom }, scroll: document.documentElement.scrollWidth };
      });
      expect(layout.yen.r).toBeLessThanOrEqual(Math.min(layout.button.l, layout.date.l));
      expect(layout.button.t).toBeGreaterThanOrEqual(layout.yen.t - 10);
      expect(layout.button.b).toBeLessThanOrEqual(layout.yen.b + 10);
      expect(layout.date.t).toBeGreaterThanOrEqual(layout.button.b - 1);
      expect(layout.date.r).toBeLessThanOrEqual(width);
      expect(layout.button.r - layout.button.l).toBeGreaterThanOrEqual(44);
      expect(layout.button.b - layout.button.t).toBeGreaterThanOrEqual(44);
      expect(layout.scroll).toBeLessThanOrEqual(width);
    }
  });
  const checkButtonBox = (page: Page) => page.locator('.page .cash-check').boundingBox();

  test('バックアップに含まれる。現金管理のない古いバックアップは、空の現金管理として読み込む', async ({ page }) => {
    await page.clock.setFixedTime(at('2026-12-14'));
    await open(page);
    await cashTab(page).click();
    await start(page, '5000');
    await record(page, '1200', 'ランチ');
    await checkOff(page).tap();
    await expect(checkOn(page)).toBeVisible();
    await menuItem(page, 'バックアップ');
    const sheet = page.getByRole('dialog', { name: 'メニュー' });
    const [download] = await Promise.all([page.waitForEvent('download'), sheet.getByRole('button', { name: 'エクスポート' }).click()]);
    const json = await new Promise<string>((resolve, reject) => {
      download.createReadStream().then(stream => { let s = ''; stream.setEncoding('utf8'); stream.on('data', c => s += c); stream.on('end', () => resolve(s)); stream.on('error', reject); }, reject);
    });
    const saved = JSON.parse(json);
    expect(saved.data.cash).toMatchObject({ start: 5000, records: [{ date: '2026-12-14', kind: 'out', amount: 1200, memo: 'ランチ' }] });
    expect(saved.data.cash).not.toHaveProperty('startMonth');
    expect(saved.data.cash.checkedAt).toBe(at('2026-12-14').getTime());
    const pick = async (data: unknown) => {
      await menuItem(page, 'バックアップ');
      const [chooser] = await Promise.all([page.waitForEvent('filechooser'), sheet.getByRole('button', { name: 'インポート' }).click()]);
      await chooser.setFiles({ name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(data)) });
      await page.getByRole('dialog', { name: 'データを置き換えますか？' }).getByRole('button', { name: '置き換える' }).click();
      await expect(page.getByRole('status').filter({ hasText: 'インポートしました' })).toBeVisible();
    };
    // 古いバックアップ（現金管理のタブもデータもない）
    const { cash: _cash, ...old } = saved.data;
    await pick({ ...saved, data: { ...old, tabs: old.tabs.filter((t: { id: string }) => t.id !== 'cash'), activeId: 'daily' } });
    expect(await tabNames(page)).toContain('現金管理');
    await cashTab(page).click();
    await expect(page.getByText('最初の残高を入力してください')).toBeVisible();
    expect(await savedCash(page)).toEqual({ start: null, records: [] });
    await pick(saved);
    await cashTab(page).click();
    await expect(now(page)).toHaveText('3,800円');
    await expect(checkDate(page)).toHaveText('12/14 照合済み');
    // 照合の記録がない古いバックアップは、照合していない状態
    const { checkedAt: _checked, ...oldCash } = saved.data.cash;
    await pick({ ...saved, data: { ...saved.data, cash: oldCash } });
    await cashTab(page).click();
    await expect(now(page)).toHaveText('3,800円');
    await expect(checkOff(page)).toBeVisible();
    // 「始まりの月」がある以前の形のバックアップも、残高を変えずに読み込む（始まりの月は捨てる）
    await pick({ ...saved, data: { ...saved.data, cash: { ...saved.data.cash, startMonth: '2026-12' } } });
    await cashTab(page).click();
    await expect(now(page)).toHaveText('3,800円');
    expect(await savedCash(page)).not.toHaveProperty('startMonth');
  });

  for (const width of [320, 390, 412]) test(`幅 ${width}px：開いたときは一番下が見え、＋ボタンと重ならない。長い内容や大きな金額でも崩れない`, async ({ page }) => {
    await page.setViewportSize({ width, height: 700 });
    await page.clock.setFixedTime(at('2026-12-14'));
    await open(page);
    await page.getByRole('tab', { name: '毎日' }).click();
    await expect.poll(() => savedActive(page)).toBe('daily');
    const data = await savedData(page);
    data.cash = {
      start: -999999999999,
      records: [...Array.from({ length: 30 }, (_, i) => ({ id: `r${i}`, date: `2026-12-${String(1 + (i % 14)).padStart(2, '0')}`, kind: i % 3 ? 'out' : 'in',
        amount: i === 0 ? 999999999999 : 1000 + i, memo: i % 2 ? 'とても長い内容の文字列とても長い内容の文字列とても長い内容の文字列' : 'Averyveryverylongwordwithoutanyspaces' })),
      { id: 'old', date: '2026-11-30', kind: 'out', amount: 999999999999, memo: '先月' }],
    };
    data.activeId = 'cash';
    await page.evaluate(async value => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => { const r = indexedDB.open('techo-v1', 1); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
      await new Promise<void>((resolve, reject) => { const tx = db.transaction('app', 'readwrite'); tx.objectStore('app').put(value, 'data'); tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); });
      db.close();
    }, data);
    await page.reload();
    await page.getByRole('tab', { name: '毎日' }).click();
    await cashTab(page).click();
    await expect(now(page)).toBeVisible();
    await page.waitForFunction(() => document.getAnimations().length === 0); // タブ切り替えの動きが終わるまで待つ
    const check = () => page.evaluate(() => {
      const r = (s: string) => document.querySelector(s)!.getBoundingClientRect();
      const fab = r('.fab'), last = r('.page .cash-last');
      const hit = (a: DOMRect, b: DOMRect) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
      return {
        scroll: document.documentElement.scrollWidth <= window.innerWidth && window.innerWidth === window.visualViewport!.width,
        bottom: Math.abs(window.scrollY + window.innerHeight - document.documentElement.scrollHeight) <= 2 && window.scrollY > 0,
        visible: last.top >= 0 && last.bottom <= window.innerHeight,
        overlap: hit(fab, last),
        gap: fab.top - last.bottom >= 0 && fab.top - last.bottom <= 16, // 余白は ＋ ボタンの分だけ
        noButton: ![...document.querySelectorAll('.page button')].some(e => e.textContent!.includes('前月以前')),
        rows: [...document.querySelectorAll('.cash-row')].every(e => e.getBoundingClientRect().right <= window.innerWidth),
      };
    });
    expect(await check()).toEqual({ scroll: true, bottom: true, visible: true, overlap: false, gap: true, noButton: true, rows: true });
    await expect(page.locator('.page .cash-row').first()).toHaveAttribute('aria-label', /999,999,999,999円/);
    // 前月以前の画面・入力カードも崩れない
    await menuItem(page, '前月以前の記録');
    const past = page.getByRole('dialog', { name: '前月以前' });
    await expect(past.locator('.cash-month-row')).toHaveCount(1);
    await expect(page.locator('.screen.show')).toHaveCount(1);
    await page.waitForTimeout(400); // 横から出てくる動きが終わるのを待つ
    expect(await page.evaluate(() => [...document.querySelectorAll('.screen *')].every(e => e.getBoundingClientRect().right <= window.innerWidth + 0.5))).toBe(true);
    await page.goBack();
    expect(await check()).toEqual({ scroll: true, bottom: true, visible: true, overlap: false, gap: true, noButton: true, rows: true });
    await page.getByRole('button', { name: '出金・入金を記録' }).tap();
    expect(await page.evaluate(() => [...document.querySelectorAll('dialog *')].every(e => e.getBoundingClientRect().right <= window.innerWidth + 0.5))).toBe(true);
  });
});

test.describe('貼り付けて追加', () => {
  const C = (id: string, text: string, done = false) => ({ id, text, done });
  const P = (id: string, text: string, children: ReturnType<typeof C>[] = [], done = false) => ({ id, text, done, children });
  const EXAMPLE = '• 豚こま肉（または牛こま）250g\n• じゃがいも 4〜5個\n• 玉ねぎ 1〜2個\n• にんじん 1本\n• しらたき 1袋\n• 絹さや、またはいんげん（お好みで）\n• 醤油、砂糖、みりん、酒、だし、サラダ油（家にない場合だけ）\n';
  const EXAMPLE_ITEMS = ['豚こま肉（または牛こま）250g', 'じゃがいも 4〜5個', '玉ねぎ 1〜2個', 'にんじん 1本', 'しらたき 1袋', '絹さや、またはいんげん（お好みで）', '醤油、砂糖、みりん、酒、だし、サラダ油（家にない場合だけ）'];
  /** 作り物のリストを1つ入れて開き直す。 */
  async function seed(page: Page, title = '買い物') {
    await open(page);
    await page.getByRole('tab', { name: '毎日' }).click();
    await expect.poll(() => savedActive(page)).toBe('daily');
    const data = await savedData(page);
    data.tabs.push({ id: 'L', type: 'list', title, todo: [P('p1', '既存', [C('c1', '既存の子')])], done: [P('d1', '済んだ', [], true)] });
    data.activeId = 'L';
    await page.evaluate(async value => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => { const r = indexedDB.open('techo-v1', 1); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
      await new Promise<void>((resolve, reject) => { const tx = db.transaction('app', 'readwrite'); tx.objectStore('app').put(value, 'data'); tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); });
      db.close();
    }, data);
    await page.reload();
    await expect(page.locator('.titlebar h1')).toHaveText(title);
  }
  const copy = (page: Page, text: string) => page.evaluate(t => navigator.clipboard.writeText(t), text);
  const texts = (page: Page) => page.locator('.todo-card .row .text').allInnerTexts();
  const savedTab = async (page: Page) => (await savedData(page)).tabs.find((t: { id: string }) => t.id === 'L');
  const confirmCard = (page: Page) => page.getByRole('dialog', { name: '貼り付けて追加' });
  async function pasteAdd(page: Page) {
    await menuItem(page, '貼り付けて追加');
  }

  test('例を貼り付けると、記号と前後の空白を取った7項目が、未完了の一番下に未完了で追加される', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await seed(page);
    await copy(page, EXAMPLE);
    await pasteAdd(page);
    await expect(page.getByRole('dialog', { name: 'メニュー' })).toHaveCount(0);
    const card = confirmCard(page);
    await expect(card.locator('.confirm-text')).toHaveText('7件を追加します');
    await expect(card.getByRole('list', { name: '追加する項目' }).locator('li')).toHaveText(EXAMPLE_ITEMS);
    await card.getByRole('button', { name: '追加' }).click();
    await expect(card).toHaveCount(0);
    expect(await texts(page)).toEqual(['既存', ...EXAMPLE_ITEMS]);
    const tab = await savedTab(page);
    expect(tab.todo.map((p: { text: string }) => p.text)).toEqual(['既存', ...EXAMPLE_ITEMS]);
    expect(tab.todo.every((p: { done: boolean }) => !p.done)).toBe(true);
    expect(tab.done.map((p: { text: string }) => p.text)).toEqual(['済んだ']);
  });

  test('字下げした行は子項目（3段目以下も）。途中の記号や括弧は残り、空の行は無視。キャンセルでは何も追加しない。追加した親は開いている。文字がなければ知らせる', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await seed(page);
    await copy(page, '## 野菜\n  - [ ] 人参\n      - [x] **皮**むき用\n\n   \n- 肉 (国産) - 2パック\n');
    await pasteAdd(page);
    const card = confirmCard(page);
    await expect(card.locator('.confirm-text')).toHaveText('4件を追加します（うち子項目2件）');
    await expect(card.locator('.paste-preview > li > span')).toHaveText(['野菜', '肉 (国産) - 2パック']);
    await expect(card.locator('.paste-preview li li')).toHaveText(['人参', '皮むき用']);
    await card.getByRole('button', { name: 'キャンセル' }).click();
    await expect(card).toHaveCount(0);
    expect(await texts(page)).toEqual(['既存']);
    expect((await savedTab(page)).todo).toHaveLength(1);

    await pasteAdd(page);
    await card.getByRole('button', { name: '追加' }).click();
    await expect(card).toHaveCount(0);
    expect(await texts(page)).toEqual(['既存', '野菜', '人参', '皮むき用', '肉 (国産) - 2パック']); // 追加した親は開いている（既存の親は折りたたみのまま）
    const tab = await savedTab(page);
    expect(tab.todo[1]).toMatchObject({ text: '野菜', done: false, children: [{ text: '人参', done: false }, { text: '皮むき用', done: false }] });

    await copy(page, '  \n\n- \n');
    await pasteAdd(page);
    await expect(page.getByRole('status').filter({ hasText: '追加できる文字がありません' })).toBeVisible();
    await expect(confirmCard(page)).toHaveCount(0);
    expect((await savedTab(page)).todo).toHaveLength(3);
  });

  test('クリップボードを読み取れないときは、貼り付け用の入力欄から追加できる', async ({ page }) => {
    await seed(page);
    await page.evaluate(() => Object.defineProperty(navigator.clipboard, 'readText', { configurable: true, value: () => Promise.reject(new Error('denied')) }));
    await pasteAdd(page);
    const card = confirmCard(page);
    await expect(card).toContainText('クリップボードを読み取れませんでした');
    const field = card.getByRole('textbox', { name: '貼り付ける文字' }), next = card.getByRole('button', { name: '次へ' });
    await expect(next).toBeDisabled();
    await field.fill('---\n');
    await next.click();
    await expect(card.getByRole('alert')).toHaveText('追加できる文字がありません');
    await field.fill('1. 牛乳\n2. パン\n');
    await next.click();
    await expect(card.locator('.confirm-text')).toHaveText('2件を追加します');
    await card.getByRole('button', { name: '追加' }).click();
    await expect(card).toHaveCount(0);
    expect(await texts(page)).toEqual(['既存', '牛乳', 'パン']);
  });

  test('リスト・メモのタイトルの右にボタンはない。リストのタイトルは今までどおりタップで変えられる', async ({ page }) => {
    await seed(page);
    await expect(page.locator('.titlebar button')).toHaveCount(0);
    await page.locator('.titlebar h1').click();
    await expect(page.getByRole('textbox', { name: 'タイトル' })).toBeFocused();
    await page.keyboard.press('Enter');
    await menuItem(page, '新規メモを作成');
    await page.keyboard.press('Enter');
    await expect(page.locator('.titlebar h1')).toHaveText('新しいメモ');
    await expect(page.locator('.titlebar button')).toHaveCount(0);
  });

  for (const width of [320, 390, 412]) test(`幅 ${width}px：メニュー・確認画面・入力欄が崩れない`, async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.setViewportSize({ width, height: 700 });
    await seed(page, 'とても長いリストのタイトルとても長いリストのタイトル');
    const inside = (selector: string) => page.evaluate(s => document.documentElement.scrollWidth <= window.innerWidth &&
      [...document.querySelectorAll(s)].every(e => e.getBoundingClientRect().right <= window.innerWidth + 0.5 && e.getBoundingClientRect().left >= -0.5), selector);
    const btn = page.getByRole('button', { name: 'メニュー', exact: true });
    expect(await inside('.titlebar, .titlebar *')).toBe(true);
    await copy(page, EXAMPLE + '- Averyveryverylongwordwithoutanyspacesatallforthewidthtest\n  - とても長い子項目の文字列とても長い子項目の文字列とても長い子項目の文字列\n');
    await btn.click();
    await expect(page.locator('.menu-layer.show')).toHaveCount(1);
    await page.waitForTimeout(300);
    expect(await inside('.menu-card, .menu-card *')).toBe(true);
    await page.getByRole('dialog', { name: 'メニュー' }).getByRole('button', { name: '貼り付けて追加' }).click();
    await expect(confirmCard(page).locator('.confirm-text')).toHaveText('9件を追加します（うち子項目1件）');
    await page.waitForTimeout(300);
    expect(await inside('dialog *')).toBe(true);
    await confirmCard(page).getByRole('button', { name: 'キャンセル' }).click();
    await page.evaluate(() => Object.defineProperty(navigator.clipboard, 'readText', { configurable: true, value: () => Promise.reject(new Error('denied')) }));
    await btn.click();
    await page.getByRole('dialog', { name: 'メニュー' }).getByRole('button', { name: '貼り付けて追加' }).click();
    await expect(confirmCard(page).getByRole('textbox', { name: '貼り付ける文字' })).toBeVisible();
    await page.waitForTimeout(300);
    expect(await inside('dialog *')).toBe(true);
  });
});

test.describe('今日の予定', () => {
  const at = (date: string, time = '10:00') => new Date(`${date}T${time}:00+09:00`);
  const E = (id: string, time: string, freeTitle: string) => ({ id, time, nextDay: false, freeTitle, titleId: null, elapsedTitle: '' });
  const todayTab = (page: Page) => page.getByRole('tab', { name: '今日の予定' });
  const header = (page: Page) => page.locator('.page .day-head h1');
  const dayTitle = (page: Page) => page.locator('.page').getByLabel('日付タイトル');
  /** 今日を 2026-12-14 にして開き、保存データを書きかえて開き直す。 */
  async function seed(page: Page, change: (data: any) => void = () => {}) {
    await page.clock.setFixedTime(at('2026-12-14'));
    await open(page);
    await page.getByRole('tab', { name: '毎日' }).click();
    await expect.poll(() => savedActive(page)).toBe('daily');
    const data = await savedData(page);
    change(data);
    await page.evaluate(async value => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => { const r = indexedDB.open('techo-v1', 1); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
      await new Promise<void>((resolve, reject) => { const tx = db.transaction('app', 'readwrite'); tx.objectStore('app').put(value, 'data'); tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); });
      db.close();
    }, data);
    await page.reload();
    await expect(page.getByRole('tablist')).toBeVisible();
  }
  /** 並び順で「今日の予定」を「毎日」のすぐ右に置く。 */
  const afterDaily = (data: any) => {
    const today = data.tabs.find((t: { id: string }) => t.id === 'today');
    data.tabs = data.tabs.filter((t: { id: string }) => t.id !== 'today');
    data.tabs.splice(data.tabs.findIndex((t: { id: string }) => t.id === 'daily') + 1, 0, today);
  };
  const png = async (page: Page) => Buffer.from(await page.evaluate(() => {
    const canvas = document.createElement('canvas'); canvas.width = 40; canvas.height = 30;
    const g = canvas.getContext('2d')!; g.fillStyle = '#3a6'; g.fillRect(0, 0, 40, 30);
    return canvas.toDataURL('image/png').split(',')[1];
  }), 'base64');

  test('今日に日付タイトル・時刻・画像のどれかがあるときだけ出る。非表示の間も並び順の位置を覚えていて、並び替えの画面には出る。非表示のときはスワイプで飛ばす', async ({ page }) => {
    await seed(page, afterDaily);
    expect(await tabNames(page)).toEqual(['予定一覧', 'カレンダー', '毎日', '定期', '現金管理', '残高確認', '交通IC', '残量']);
    await menuItem(page, 'タブの並び替え');
    expect(await page.getByRole('dialog', { name: 'メニュー' }).locator('.reorder-row .name').allInnerTexts()).toEqual(['予定一覧', 'カレンダー', '毎日', '今日の予定', '定期', '現金管理', '残高確認', '交通IC', '残量']);
    await page.goBack();
    // 非表示のときはスワイプで飛ばす
    await expect(activeTab(page)).toHaveText('毎日');
    await swipe(page, -200);
    await expect(activeTab(page)).toHaveText('定期');
    await swipe(page, 200);
    await expect(activeTab(page)).toHaveText('毎日');

    // 日付タイトル
    await page.getByRole('tab', { name: 'カレンダー' }).click();
    await page.getByRole('button', { name: /^2026-12-14 今日/ }).click();
    await dayTitle(page).fill('出張');
    expect(await tabNames(page)).toEqual(['予定一覧', 'カレンダー', '毎日', '今日の予定', '定期', '現金管理', '残高確認', '交通IC', '残量']); // 覚えていた位置に出る
    await dayTitle(page).fill('   ');
    await expect(todayTab(page)).toHaveCount(0);                // 空白だけのタイトルは数えない
    // 時刻
    await page.getByRole('button', { name: '時刻を追加' }).click();
    const card = page.getByRole('dialog', { name: '新規時刻入力' });
    await card.getByLabel('時刻', { exact: true }).fill('09:00');
    await card.getByLabel('自由入力タイトル').fill('会議');
    await card.getByRole('button', { name: '決定' }).click();
    await expect(card).toHaveCount(0);
    await expect(todayTab(page)).toBeVisible();
    await page.getByRole('button', { name: /^09:00.*を修正$/ }).click();
    await page.getByRole('dialog', { name: '時刻の修正' }).getByRole('button', { name: '削除' }).click();
    await page.getByRole('dialog', { name: '時刻を削除' }).getByRole('button', { name: '削除' }).click();
    await expect(page.locator('.day-detail .entry-content')).toHaveCount(0);
    await expect(todayTab(page)).toHaveCount(0);
    // 画像
    await page.getByRole('button', { name: '時刻を追加' }).click();
    await card.getByLabel('画像を選択').setInputFiles([{ name: 'a.png', mimeType: 'image/png', buffer: await png(page) }]);
    await expect(page.locator('.day-image')).toHaveCount(1);
    await card.getByRole('button', { name: 'キャンセル' }).click();
    await expect(todayTab(page)).toBeVisible();
    await page.reload();
    await expect(todayTab(page)).toBeVisible();                 // 開き直しても、画像があれば出る
    await page.getByRole('tab', { name: 'カレンダー' }).click();
    await page.getByRole('button', { name: /^2026-12-14 今日/ }).click();
    await longPress(page, '.day-image');
    await page.getByRole('dialog', { name: '画像' }).getByRole('button', { name: '削除' }).click();
    await page.getByRole('dialog', { name: '画像を削除' }).getByRole('button', { name: '削除' }).click();
    await expect(page.locator('.day-image')).toHaveCount(0);
    await expect(todayTab(page)).toHaveCount(0);
  });

  test('中身は今日の日別画面。← は出ず、左右スワイプはタブの移動。カレンダーから開いた日別画面と同じデータを表示・編集する', async ({ page }) => {
    await seed(page, data => { data.days['2026-12-14'] = { title: '出張', entries: [E('a', '09:00', '会議'), E('b', '13:00', '昼')] }; });
    await todayTab(page).click();
    await expect(header(page)).toHaveText('12月14日');
    await expect(page.locator('.page .date-weekday')).toHaveText('月曜日 ・ 今日');
    await expect(page.locator('.page .titlebar')).toHaveCount(0);
    await expect(page.getByRole('button', { name: /に戻る$/ })).toHaveCount(0);
    await expect(page.locator('.page .day-detail .entry-content')).toHaveText(['09:00会議', '13:00昼']);
    await expect(page.locator('.page .day-detail .current-icon')).toHaveCount(1); // 今の時刻の「▶」
    await expect(activeTab(page).locator('.badge')).toHaveCount(0);
    // メニューの「AI確認用コピー」「この日の予定を全削除」が使える
    await page.getByRole('button', { name: 'メニュー', exact: true }).click();
    const menu = page.getByRole('dialog', { name: 'メニュー' });
    await expect(menu.getByRole('button', { name: 'AI確認用コピー' })).toBeVisible();
    await expect(menu.getByRole('button', { name: 'この日の予定を全削除' })).toBeVisible();
    await page.goBack();
    await expect(menu).toHaveCount(0);
    // 戻る操作では何もしない（日別画面を閉じない・アプリを閉じない）
    await page.goBack();
    await page.waitForTimeout(200);
    await expect(activeTab(page)).toHaveText('今日の予定');
    await expect(header(page)).toHaveText('12月14日');
    // 左右スワイプはタブの移動（日付は移らない）
    await swipe(page, 200);
    await expect(activeTab(page)).toHaveText('現金管理');
    await swipe(page, -200);
    await expect(activeTab(page)).toHaveText('今日の予定');
    await expect(header(page)).toHaveText('12月14日');
    await swipe(page, -200);
    await expect(activeTab(page)).toHaveText('残高確認');
    await swipe(page, -200);
    await expect(activeTab(page)).toHaveText('交通IC');
    await swipe(page, -200);
    await expect(activeTab(page)).toHaveText('残量');
    await swipe(page, -200);                                       // 右端なので動かない
    await expect(activeTab(page)).toHaveText('残量');
    await swipe(page, 200);
    await expect(activeTab(page)).toHaveText('交通IC');
    await swipe(page, 200);
    await expect(activeTab(page)).toHaveText('残高確認');
    await swipe(page, 200);
    await expect(activeTab(page)).toHaveText('今日の予定');
    await expect(header(page)).toHaveText('12月14日');

    // 「今日の予定」で直すと、カレンダーから開いた日別画面に出る
    await dayTitle(page).fill('出張2');
    await page.getByRole('button', { name: '時刻を追加' }).click();
    const card = page.getByRole('dialog', { name: '新規時刻入力' });
    await card.getByLabel('時刻', { exact: true }).fill('18:00');
    await card.getByLabel('自由入力タイトル').fill('帰宅');
    await card.getByRole('button', { name: '決定' }).click();
    await expect(card).toHaveCount(0);
    await page.getByRole('tab', { name: 'カレンダー' }).click();
    await page.getByRole('button', { name: /^2026-12-14 今日/ }).click();
    await expect(dayTitle(page)).toHaveValue('出張2');
    await expect(page.locator('.page .day-detail .entry-content')).toHaveText(['09:00会議', '13:00昼', '18:00帰宅']);
    // 逆も。カレンダーの日別画面の左右スワイプは今までどおり前日・翌日
    await dayTitle(page).fill('出張3');
    await swipe(page, -200);
    await expect(header(page)).toHaveText('12月15日');
    await expect(activeTab(page)).toHaveText('カレンダー');
    await swipe(page, 200);
    await expect(header(page)).toHaveText('12月14日');
    await expect(page.getByRole('button', { name: 'カレンダーに戻る' })).toBeVisible();
    await todayTab(page).click();
    await expect(dayTitle(page)).toHaveValue('出張3');
  });

  test('見ている間に今日の情報を全部消しても、ほかのタブへ移るまでは出ている', async ({ page }) => {
    await seed(page, data => { data.days['2026-12-14'] = { title: '', entries: [E('a', '09:00', '会議')] }; });
    await todayTab(page).click();
    await page.getByRole('button', { name: 'メニュー', exact: true }).click();
    await page.getByRole('dialog', { name: 'メニュー' }).getByRole('button', { name: 'この日の予定を全削除' }).click();
    await page.getByRole('dialog', { name: '予定を全削除' }).getByRole('button', { name: '削除' }).click();
    await expect(page.locator('.page .day-detail .entry-content')).toHaveCount(0);
    await expect(todayTab(page)).toBeVisible();
    await expect(activeTab(page)).toHaveText('今日の予定');
    await page.getByRole('tab', { name: '現金管理' }).click();
    await expect(todayTab(page)).toHaveCount(0);
    expect(await tabNames(page)).toEqual(['予定一覧', 'カレンダー', '毎日', '定期', '現金管理', '残高確認', '交通IC', '残量']);
  });

  test('開いたまま0時を過ぎたら新しい今日になり、何もなければほかのタブへ移ったときに消える', async ({ page }) => {
    await page.clock.install({ time: at('2026-12-14', '23:59') });
    await page.goto('./');
    await expect(page.getByRole('tablist')).toBeVisible();
    await page.getByRole('tab', { name: 'カレンダー' }).click();
    await page.getByRole('button', { name: /^2026-12-14 今日/ }).click();
    await dayTitle(page).fill('出張');
    await page.goBack();
    await todayTab(page).click();
    await expect(header(page)).toHaveText('12月14日');
    await page.clock.runFor(2 * 60_000);
    await expect(header(page)).toHaveText('12月15日');
    await expect(page.locator('.page .date-weekday')).toHaveText('火曜日 ・ 今日');
    await expect(todayTab(page)).toBeVisible();
    await page.getByRole('tab', { name: '毎日' }).click();
    await expect(todayTab(page)).toHaveCount(0);
  });

  test('前回のタブが「今日の予定」で、今日に何もないときはカレンダーから開く。あればそのまま開く', async ({ page }) => {
    await seed(page, data => { data.activeId = 'today'; data.days['2026-12-13'] = { title: '昨日', entries: [] }; });
    await expect(activeTab(page)).toHaveText('カレンダー');
    await expect(todayTab(page)).toHaveCount(0);
    await seed(page, data => { data.activeId = 'today'; data.days['2026-12-14'] = { title: '今日', entries: [] }; });
    await expect(activeTab(page)).toHaveText('今日の予定');
    await expect(header(page)).toHaveText('12月14日');
  });

  const nextDay = (page: Page) => page.locator('.page').getByRole('button', { name: '翌日', exact: true });
  const toToday = (page: Page) => page.locator('.page').getByRole('button', { name: '今日に戻る', exact: true });
  const weekday = (page: Page) => page.locator('.page .date-weekday');
  /** 要素の左右の位置。 */
  const box = (page: Page, selector: string) => page.locator(selector).evaluate(el => { const r = el.getBoundingClientRect(); return { left: r.left, right: r.right }; });

  test('「翌日 ›」で1日ずつ進み、表示している日の中身を表示・編集できる。「今日」で今日に戻る。天気は日付のすぐ右で、4日先からは出ない', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.route(WEATHER_API, route => fulfillForecast(route, forecast([['2026-12-14', 61, 60], ['2026-12-15', 0, 10], ['2026-12-16', 3, 20], ['2026-12-17', 0, 0], ['2026-12-18', 61, 90]])));
    await seed(page, data => {
      data.days['2026-12-14'] = { title: '出張', entries: [E('a', '09:00', '会議')] };
      data.days['2026-12-15'] = { title: '移動', entries: [E('b', '08:00', '出発'), E('c', '12:00', '昼')] };
    });
    await todayTab(page).click();
    await expect(header(page)).toHaveText('12月14日');
    await expect(toToday(page)).toHaveCount(0);                   // 今日を表示しているときは「今日」を出さない
    await expect(nextDay(page)).toHaveText('翌日 ›');
    await expect(page.locator('.page').getByRole('img', { name: '朝 雨 降水確率60%、夜 雨 降水確率60%', exact: true })).toBeVisible();
    // 天気は日付と曜日のすぐ右。ボタンは右端（タブの切り替えの動きが終わってから測る）
    await page.waitForFunction(() => document.getAnimations().length === 0);
    const title = await box(page, '.page .header-title'), weather = await box(page, '.page .day-weather'), jumps = await box(page, '.page .day-jumps');
    expect(weather.left).toBeGreaterThanOrEqual(title.right);
    expect(weather.left - title.right).toBeLessThanOrEqual(13);
    expect(jumps.left).toBeGreaterThan(weather.right + 20);

    // 翌日
    await nextDay(page).click();
    await expect(header(page)).toHaveText('12月15日');
    await expect(weekday(page)).toHaveText('火曜日');            // 「・ 今日」は付けない
    await expect(activeTab(page)).toHaveText('今日の予定');       // タブの名前はそのまま
    await expect(toToday(page)).toBeVisible();
    await expect(dayTitle(page)).toHaveValue('移動');
    await expect(page.locator('.page .day-detail .entry-content')).toHaveText(['08:00出発', '12:00昼']);
    await expect(page.locator('.page').getByRole('img', { name: '朝 晴れ 降水確率10%、夜 晴れ 降水確率10%', exact: true })).toBeVisible();
    // 編集できる（表示している日のデータが変わる）
    await dayTitle(page).fill('移動日');
    await page.getByRole('button', { name: '時刻を追加' }).click();
    const card = page.getByRole('dialog', { name: '新規時刻入力' });
    await card.getByLabel('時刻', { exact: true }).fill('18:00');
    await card.getByLabel('自由入力タイトル').fill('到着');
    await card.getByRole('button', { name: '決定' }).click();
    await expect(card).toHaveCount(0);
    await expect.poll(async () => (await savedData(page)).days['2026-12-15']).toMatchObject({ title: '移動日', entries: [{ time: '08:00' }, { time: '12:00' }, { time: '18:00', freeTitle: '到着' }] });
    expect((await savedData(page)).days['2026-12-14'].title).toBe('出張');
    // メニューの「AI確認用コピー」は表示している日が対象
    await menuItem(page, 'AI確認用コピー');
    await expect(page.getByRole('status').filter({ hasText: 'コピーしました' })).toBeVisible();
    expect((await page.evaluate(() => navigator.clipboard.readText())).startsWith('2026年12月15日（火）')).toBe(true);
    // 「この日の予定を全削除」も表示している日が対象
    await menuItem(page, 'この日の予定を全削除');
    await page.getByRole('dialog', { name: '予定を全削除' }).getByRole('button', { name: '削除' }).click();
    await expect(page.locator('.page .day-detail .entry-content')).toHaveCount(0);
    await expect.poll(async () => (await savedData(page)).days['2026-12-15']?.entries.length ?? 0).toBe(0);
    expect((await savedData(page)).days['2026-12-14'].entries).toHaveLength(1);

    // 押すたびに1日ずつ進む。天気は3日先まで
    await nextDay(page).click();
    await expect(header(page)).toHaveText('12月16日');
    await nextDay(page).click();
    await expect(header(page)).toHaveText('12月17日');
    await expect(page.locator('.page').getByRole('img', { name: '朝 晴れ 降水確率0%、夜 晴れ 降水確率0%', exact: true })).toBeVisible();
    await nextDay(page).click();
    await expect(header(page)).toHaveText('12月18日');
    await expect(page.locator('.page .day-weather')).toHaveCount(0);
    for (let i = 0; i < 20; i++) await nextDay(page).click();    // 何日先まででも進める
    await expect(header(page)).toHaveText('1月7日');
    // 今日
    await toToday(page).click();
    await expect(header(page)).toHaveText('12月14日');
    await expect(weekday(page)).toHaveText('月曜日 ・ 今日');
    await expect(toToday(page)).toHaveCount(0);
    await expect(dayTitle(page)).toHaveValue('出張');
  });

  test('「今日の予定」タブは、ほかのタブから戻ったとき・タブをもう一度タップしたとき・戻る操作・開き直したときに今日の表示に戻る。左右スワイプはタブの移動のまま', async ({ page }) => {
    await seed(page, data => { data.days['2026-12-14'] = { title: '出張', entries: [] }; });
    await todayTab(page).click();
    // ほかのタブから戻ったとき
    await nextDay(page).click();
    await expect(header(page)).toHaveText('12月15日');
    await page.getByRole('tab', { name: '毎日' }).click();
    await todayTab(page).click();
    await expect(header(page)).toHaveText('12月14日');
    // 左右スワイプはタブの移動（日付は移らない）。戻ってきたら今日
    await nextDay(page).click();
    await expect(header(page)).toHaveText('12月15日');
    await swipe(page, 200);
    await expect(activeTab(page)).toHaveText('現金管理');
    await swipe(page, -200);
    await expect(activeTab(page)).toHaveText('今日の予定');
    await expect(header(page)).toHaveText('12月14日');
    // タブをもう一度タップしたとき
    await nextDay(page).click(); await nextDay(page).click();
    await expect(header(page)).toHaveText('12月16日');
    await todayTab(page).click();
    await expect(header(page)).toHaveText('12月14日');
    await expect(activeTab(page)).toHaveText('今日の予定');
    // 戻る操作：メニューが開いていれば先に閉じる。次の戻る操作で今日に戻る。今日のときは何もしない
    await nextDay(page).click();
    await page.getByRole('button', { name: 'メニュー', exact: true }).click();
    const menu = page.getByRole('dialog', { name: 'メニュー' });
    await expect(menu).toBeVisible();
    await page.goBack();
    await expect(menu).toHaveCount(0);
    await expect(header(page)).toHaveText('12月15日');
    await page.goBack();
    await expect(header(page)).toHaveText('12月14日');
    await page.goBack();
    await page.waitForTimeout(200);
    await expect(activeTab(page)).toHaveText('今日の予定');
    await expect(header(page)).toHaveText('12月14日');
    // 時刻の入力カードが開いていれば先に閉じる
    await nextDay(page).click();
    await page.getByRole('button', { name: '時刻を追加' }).click();
    await page.goBack();
    await expect(page.getByRole('dialog', { name: '新規時刻入力' })).toHaveCount(0);
    await expect(header(page)).toHaveText('12月15日');
    // 開き直したとき
    await expect.poll(() => savedActive(page)).toBe('today');
    await page.reload();
    await expect(activeTab(page)).toHaveText('今日の予定');
    await expect(header(page)).toHaveText('12月14日');
  });

  test('タブを表示するかどうかは今日の情報だけで決める（翌日以降の情報は関係しない）', async ({ page }) => {
    await seed(page, data => { data.days['2026-12-15'] = { title: '明日', entries: [E('a', '09:00', '会議')] }; });
    await expect(todayTab(page)).toHaveCount(0);
    await seed(page, data => { data.days['2026-12-14'] = { title: '今日', entries: [] }; data.days['2026-12-15'] = { title: '明日', entries: [] }; });
    await todayTab(page).click();
    await nextDay(page).click();
    await expect(dayTitle(page)).toHaveValue('明日');
    await page.getByRole('tab', { name: 'カレンダー' }).click();
    await page.getByRole('button', { name: /^2026-12-14 今日/ }).click();
    await dayTitle(page).fill('');
    await page.goBack();
    await expect(todayTab(page)).toHaveCount(0);
  });

  test('カレンダー・予定一覧から開いた日別画面：今日以外のときだけ「今日」が出て、押すと今日に切り替わる。「翌日 ›」は出ない。← で戻ると、カレンダーは今月', async ({ page }) => {
    await seed(page);
    await page.getByRole('tab', { name: 'カレンダー' }).click();
    await page.getByRole('button', { name: /^2026-12-31/ }).click();
    await expect(header(page)).toHaveText('12月31日');
    await expect(nextDay(page)).toHaveCount(0);
    await expect(toToday(page)).toBeVisible();
    await swipe(page, -200);
    await expect(header(page)).toHaveText('1月1日');
    await toToday(page).click();
    await expect(header(page)).toHaveText('12月14日');
    await expect(weekday(page)).toHaveText('月曜日 ・ 今日');
    await expect(toToday(page)).toHaveCount(0);
    await expect(nextDay(page)).toHaveCount(0);
    await expect(page.locator('.page .day-jumps')).toHaveCount(0);
    await page.getByRole('button', { name: 'カレンダーに戻る' }).click();
    await expect(page.locator('.month-navigation h2')).toHaveText('12月');
    // 予定一覧から開いた日別画面
    await page.getByRole('tab', { name: '予定一覧' }).click();
    const row = (await page.locator('.ten-day-row[data-date="2026-12-16"] button').boundingBox())!;
    await page.mouse.click(row.x + 40, row.y + row.height / 2);
    await expect(header(page)).toHaveText('12月16日');
    await expect(nextDay(page)).toHaveCount(0);
    await toToday(page).click();
    await expect(header(page)).toHaveText('12月14日');
    await page.getByRole('button', { name: '予定一覧に戻る' }).click();
    await expect(page.locator('.page .day-detail')).toHaveCount(0);
    await expect(activeTab(page)).toHaveText('予定一覧');
    expect(Math.abs((await page.locator('.ten-day-row[data-date="2026-12-16"] button').boundingBox())!.y - row.y)).toBeLessThanOrEqual(2); // 元のスクロール位置
  });

  for (const width of [320, 390, 412]) test(`幅 ${width}px：タブが増えても、「今日の予定」の画面が崩れない`, async ({ page }) => {
    await page.setViewportSize({ width, height: 700 });
    await seed(page, data => {
      data.days['2026-12-14'] = { title: 'とても長い日付タイトルとても長い日付タイトルとても長い日付タイトル', entries: [E('a', '09:00', 'とても長い予定のタイトルとても長い予定のタイトル'), E('b', '13:00', 'Averyveryverylongwordwithoutanyspaces')] };
      for (let i = 0; i < 4; i++) data.tabs.push({ id: `m${i}`, type: 'memo', title: `メモ${i}`, text: '' });
    });
    await todayTab(page).click();
    await expect(header(page)).toHaveText('12月14日');
    await page.waitForFunction(() => document.getAnimations().length === 0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth &&
      [...document.querySelectorAll('.page *')].every(e => e.getBoundingClientRect().right <= window.innerWidth + 0.5))).toBe(true);
    const tab = (await todayTab(page).boundingBox())!;
    expect(tab.x).toBeGreaterThanOrEqual(-0.5);
    expect(tab.x + tab.width).toBeLessThanOrEqual(width + 0.5);  // 選んだタブはタブ列の中に見える
  });
});

/* ---------- 天気予報（日別画面のヘッダーの日付のすぐ右） ---------- */
test.describe('天気予報', () => {
  const at = (date: string, time = '10:00') => new Date(`${date}T${time}:00+09:00`);
  const HOUR = 60 * 60 * 1000;
  const weatherBox = (page: Page) => page.locator('.page .day-weather');
  const heading = (page: Page) => page.locator('.page .day-head h1');
  const cssVar = (page: Page, name: string) => page.evaluate(n => { const el = document.createElement('span'); el.style.color = `var(${n})`; document.body.append(el); const c = getComputedStyle(el).color; el.remove(); return c; }, name);
  const markColor = (page: Page) => weatherBox(page).locator('svg').first().evaluate(el => getComputedStyle(el).color);
  /** 天気予報の通信の回数を数え、days の予報（失敗させるときは null）を返す。 */
  async function stub(page: Page, days: ForecastDay[] | null) {
    const calls = { count: 0 };
    await page.route(WEATHER_API, route => { calls.count++; return days ? fulfillForecast(route, forecast(days)) : route.abort(); });
    return calls;
  }
  /** 保存してある天気予報の記録を書きかえる（value が undefined なら読むだけ）。 */
  const weatherRecord = (page: Page, value?: unknown) => page.evaluate(async value => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => { const r = indexedDB.open('techo-v1', 1); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
    const result = await new Promise<unknown>((resolve, reject) => {
      const tx = db.transaction('app', value === undefined ? 'readonly' : 'readwrite'), store = tx.objectStore('app');
      const req = value === undefined ? store.get('weather') : store.put(value, 'weather');
      tx.oncomplete = () => resolve(req.result); tx.onerror = () => reject(tx.error);
    });
    db.close();
    return value === undefined ? result : null;
  }, value);
  const comeBack = (page: Page) => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  const openDay = async (page: Page, date: string) => {
    await page.getByRole('tab', { name: 'カレンダー' }).click();
    await page.getByRole('button', { name: new RegExp(`^${date}`) }).click();
    await expect(page.locator('.page .day-detail')).toBeVisible();
  };

  test('今日〜3日先の日別画面にマークと降水確率を出す。過去の日と4日先以降には出さない。天気ごとのマークと色。降水確率がないときはマークだけ。「今日の予定」タブにも出る', async ({ page }) => {
    await page.clock.setFixedTime(at('2026-12-14'));
    const calls = await stub(page, [['2026-12-13', 0, 10], ['2026-12-14', 61, 60], ['2026-12-15', 1, null], ['2026-12-16', 73, 30], ['2026-12-17', 96, 70], ['2026-12-18', 2, 40]]);
    await open(page);
    await expect.poll(() => calls.count).toBe(1);
    await openDay(page, '2026-12-14');
    const steps: [string, string | null, string, string | null][] = [
      ['12月14日', '雨 降水確率60%', '--s-saturday', '60%'],
      ['12月15日', '晴れ', '--weather-sun', null],
      ['12月16日', '雪 降水確率30%', '--s-muted', '30%'],
      ['12月17日', '雷 降水確率70%', '--s-muted', '70%'],
      ['12月18日', null, '', null], // 4日先：予報があっても出さない
    ];
    for (const [i, [title, label, color, rain]] of steps.entries()) {
      if (i > 0) await swipe(page, -200);
      await expect(heading(page)).toHaveText(title);
      if (!label) { await expect(weatherBox(page)).toHaveCount(0); continue; }
      await expect(page.locator('.page').getByRole('img', { name: `朝 ${label}、夜 ${label}`, exact: true })).toBeVisible();
      expect(await markColor(page)).toBe(await cssVar(page, color));
      if (rain) {
        await expect(weatherBox(page).locator('.weather-pop')).toHaveText([rain, rain]);
        expect(await weatherBox(page).locator('.weather-pop').first().evaluate(el => getComputedStyle(el).color)).toBe(await cssVar(page, '--s-text'));
      } else await expect(weatherBox(page).locator('.weather-pop')).toHaveCount(0);
    }
    // 過去の日：予報があっても出さない
    for (let i = 0; i < 5; i++) await swipe(page, 200);
    await expect(heading(page)).toHaveText('12月13日');
    await expect(weatherBox(page)).toHaveCount(0);
    // タップしても何も起きない
    await swipe(page, -200);
    await weatherBox(page).click();
    await expect(heading(page)).toHaveText('12月14日');
    await expect(page.locator('dialog[open]')).toHaveCount(0);
    // 「今日の予定」タブにも出る
    await page.locator('.page').getByLabel('日付タイトル').fill('雨の日');
    await page.locator('.page .day-head').click();
    await page.getByRole('tab', { name: '今日の予定' }).click();
    await expect(page.locator('.page').getByRole('img', { name: '朝 雨 降水確率60%、夜 雨 降水確率60%', exact: true })).toBeVisible();
    expect(calls.count).toBe(1);
  });

  test('前回の取得から3時間たっていなければ取得せず、保存してある予報を出す。3時間以上たってから戻ってくると取得する', async ({ page }) => {
    await page.clock.setFixedTime(at('2026-12-14'));
    await open(page);
    await expect.poll(async () => typeof (await weatherRecord(page) as { fetchedAt?: number } | undefined)?.fetchedAt).toBe('number'); // 最初の取得の保存が終わってから書きかえる
    await weatherRecord(page, { fetchedAt: at('2026-12-14').getTime() - 2 * HOUR, days: { '2026-12-14': { morning: { kind: 'cloudy', rain: 20 }, night: { kind: 'cloudy', rain: 20 } } } });
    const calls = await stub(page, [['2026-12-14', 0, 5]]);
    await page.reload();
    await openDay(page, '2026-12-14');
    await expect(page.locator('.page').getByRole('img', { name: '朝 くもり 降水確率20%、夜 くもり 降水確率20%', exact: true })).toBeVisible();
    expect(await markColor(page)).toBe(await cssVar(page, '--s-muted'));
    await page.waitForTimeout(1500);
    await comeBack(page);
    await page.waitForTimeout(500);
    expect(calls.count).toBe(0);
    // 2時間59分後（前回の取得から2時間59分）：まだ取得しない
    await page.clock.setFixedTime(at('2026-12-14', '10:59'));
    await comeBack(page);
    await page.waitForTimeout(500);
    expect(calls.count).toBe(0);
    // 前回の取得から3時間：取得して、表示と記録を新しくする
    await page.clock.setFixedTime(at('2026-12-14', '11:00'));
    await comeBack(page);
    await expect.poll(() => calls.count).toBe(1);
    await expect(page.locator('.page').getByRole('img', { name: '朝 晴れ 降水確率5%、夜 晴れ 降水確率5%', exact: true })).toBeVisible();
    await expect.poll(async () => (await weatherRecord(page) as { fetchedAt: number } | null)?.fetchedAt).toBe(at('2026-12-14', '11:00').getTime());
    // 取得したばかりなので、もう一度戻ってきても取得しない
    await comeBack(page);
    await page.waitForTimeout(500);
    expect(calls.count).toBe(1);
  });

  test('取得に失敗しても何も表示せず、前回の予報を出す。その場では繰り返さず、戻ってきたときにもう一度試す', async ({ page }) => {
    await page.clock.setFixedTime(at('2026-12-14'));
    await open(page);
    await expect.poll(async () => typeof (await weatherRecord(page) as { fetchedAt?: number } | undefined)?.fetchedAt).toBe('number'); // 最初の取得の保存が終わってから書きかえる
    await weatherRecord(page, { fetchedAt: at('2026-12-14').getTime() - 4 * HOUR, days: { '2026-12-14': { morning: { kind: 'sunny', rain: 0 }, night: { kind: 'sunny', rain: 0 } } } });
    const calls = await stub(page, null);
    await page.reload();
    await expect.poll(() => calls.count).toBe(1);
    await openDay(page, '2026-12-14');
    await expect(page.locator('.page').getByRole('img', { name: '朝 晴れ 降水確率0%、夜 晴れ 降水確率0%', exact: true })).toBeVisible();
    await page.waitForTimeout(1500);
    expect(calls.count).toBe(1);
    await expect(page.locator('.toast')).toHaveCount(0);
    await expect(page.getByRole('alert')).toHaveCount(0);
    expect((await weatherRecord(page) as { fetchedAt: number }).fetchedAt).toBe(at('2026-12-14').getTime() - 4 * HOUR);
    await comeBack(page);
    await expect.poll(() => calls.count).toBe(2);
    await expect(page.locator('.page').getByRole('img', { name: '朝 晴れ 降水確率0%、夜 晴れ 降水確率0%', exact: true })).toBeVisible();
  });

  test('天気予報はバックアップに含めない。メニューの一番下に出どころを表示する（リンクではない）', async ({ page }) => {
    await page.clock.setFixedTime(at('2026-12-14'));
    const calls = await stub(page, [['2026-12-14', 61, 60]]);
    await open(page);
    await expect.poll(async () => (await weatherRecord(page) as { days?: object } | null)?.days).toEqual({ '2026-12-14': { morning: { kind: 'rain', rain: 60 }, night: { kind: 'rain', rain: 60 } } });
    expect(calls.count).toBe(1);
    await menuItem(page, 'バックアップ');
    const sheet = page.getByRole('dialog', { name: 'メニュー' });
    const [download] = await Promise.all([page.waitForEvent('download'), sheet.getByRole('button', { name: 'エクスポート' }).click()]);
    const json = await new Promise<string>((resolve, reject) => {
      download.createReadStream().then(stream => { let s = ''; stream.setEncoding('utf8'); stream.on('data', c => s += c); stream.on('end', () => resolve(s)); stream.on('error', reject); }, reject);
    });
    expect(JSON.parse(json).format).toBe('techo-backup');
    expect(json).not.toMatch(/weather|fetchedAt|weather_code|open-meteo/i);
    await page.goBack();
    await page.getByRole('button', { name: 'メニュー', exact: true }).click();
    const credit = page.getByText('天気データ：Open-Meteo.com（CC BY 4.0）', { exact: true });
    await expect(credit).toBeVisible();
    await expect(credit).toHaveJSProperty('tagName', 'SPAN');
    await expect(page.getByRole('dialog', { name: 'メニュー' }).getByRole('link')).toHaveCount(0);
  });

  test('朝と夜を別々に出す。マークの左に「朝」「夜」、すぐ下に降水確率。今日の朝を過ぎても朝を出し続け、そろわない時間帯は出さない', async ({ page }) => {
    await page.clock.setFixedTime(at('2026-12-14', '22:00'));
    await stub(page, [['2026-12-14', 61, 60, 0, 10], ['2026-12-15', 3, 20, 73, null], ['2026-12-16', null, null, 0, 0], ['2026-12-17', null, 50]]);
    await open(page);
    await openDay(page, '2026-12-14');
    const img = (name: string) => page.locator('.page').getByRole('img', { name, exact: true });
    await expect(img('朝 雨 降水確率60%、夜 晴れ 降水確率10%')).toBeVisible();
    await expect(weatherBox(page).locator('.weather-label')).toHaveText(['朝', '夜']);
    await expect(weatherBox(page).locator('.weather-pop')).toHaveText(['60%', '10%']);
    await page.waitForFunction(() => document.getAnimations().length === 0);
    const parts = await weatherBox(page).locator('.weather-part').evaluateAll(els => els.map(e => { const [l, m, p] = ['.weather-label', 'svg', '.weather-pop'].map(s => e.querySelector(s)!.getBoundingClientRect()); return { labelLeft: l.right <= m.left, middle: Math.abs((l.top + l.bottom) - (m.top + m.bottom)) / 2, below: p.top - m.bottom, side: Math.abs((p.left + p.right) - (m.left + m.right)) / 2 }; }));
    for (const p of parts) {
      expect(p.labelLeft).toBe(true);
      expect(p.middle).toBeLessThanOrEqual(1);
      expect(p.below).toBeGreaterThanOrEqual(0);
      expect(p.below).toBeLessThanOrEqual(8);
      expect(p.side).toBeLessThanOrEqual(7);
    }
    await swipe(page, -200);
    await expect(img('朝 くもり 降水確率20%、夜 雪')).toBeVisible();
    await expect(weatherBox(page).locator('.weather-pop')).toHaveText(['20%']);
    await swipe(page, -200);
    await expect(img('夜 晴れ 降水確率0%')).toBeVisible();
    await expect(weatherBox(page).locator('.weather-label')).toHaveText(['夜']);
    await swipe(page, -200);
    await expect(heading(page)).toHaveText('12月17日');
    await expect(weatherBox(page)).toHaveCount(0);
  });

  test('以前の形（1日ごと）で保存された予報は捨てて、取得し直す', async ({ page }) => {
    await page.clock.setFixedTime(at('2026-12-14'));
    await open(page);
    await expect.poll(async () => typeof (await weatherRecord(page) as { fetchedAt?: number } | undefined)?.fetchedAt).toBe('number');
    await weatherRecord(page, { fetchedAt: at('2026-12-14').getTime() - HOUR, days: { '2026-12-14': { code: 3, rain: 20 } } });
    const calls = await stub(page, [['2026-12-14', 0, 5]]);
    await page.reload();
    await openDay(page, '2026-12-14');
    await expect(page.locator('.page').getByRole('img', { name: '朝 晴れ 降水確率5%、夜 晴れ 降水確率5%', exact: true })).toBeVisible();
    expect(calls.count).toBe(1);
  });

  test('CSP で許可している通信先は、同じ公開場所と https://api.open-meteo.com だけ', async ({ page }) => {
    await open(page);
    const csp = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content');
    const directives = Object.fromEntries(csp!.split(';').map(d => d.trim().split(/\s+/)).filter(d => d[0]).map(([name, ...values]) => [name, values]));
    expect(directives['connect-src']).toEqual(['https://api.open-meteo.com']);
    const sources = new Set(Object.values(directives).flat());
    expect([...sources].sort()).toEqual(["'none'", "'self'", "'unsafe-inline'", 'blob:', 'data:', 'https://api.open-meteo.com'].sort());
  });

  for (const width of [320, 390, 412]) {
    test(`幅 ${width}px で、ヘッダーの日付・天気・ボタンが重ならず、日付が切れない（カレンダーの日別画面・今日の予定タブ）`, async ({ page }) => {
      await page.setViewportSize({ width, height: 760 });
      await page.clock.setFixedTime(at('2026-12-14'));
      await stub(page, [['2026-12-14', 95, 100], ['2026-12-17', 61, 100]]);
      await open(page);
      const check = async () => {
        await expect(weatherBox(page)).toBeVisible();
        await page.waitForFunction(() => document.getAnimations().length === 0); // タブ・日付の切り替えの動きが終わってから測る
        // 左から ←・日付と曜日・天気・ボタン（今日・翌日 ›）の順で、重ならない
        const parts = (await Promise.all(['.page .back-button', '.page .header-title', '.page .day-weather', '.page .day-jump:nth-child(1)', '.page .day-jump:nth-child(2)'].map(s =>
          page.locator(s).count().then(n => n ? page.locator(s).evaluate(el => { const r = el.getBoundingClientRect(); return { left: r.left, right: r.right, height: r.height }; }) : null)))).filter(p => p) as { left: number; right: number; height: number }[];
        for (let i = 1; i < parts.length; i++) expect(parts[i - 1].right).toBeLessThanOrEqual(parts[i].left + 0.5);
        expect(parts[parts.length - 1].right).toBeLessThanOrEqual(width);
        // 日付と曜日は切れない
        const fits = await page.locator('.page .header-title').evaluate(el => [el, ...el.children].every(e => e.scrollWidth <= e.clientWidth + 0.5) &&
          [...el.children].every(e => { const r = document.createRange(); r.selectNodeContents(e); return r.getBoundingClientRect().right <= el.getBoundingClientRect().right + 0.5; }));
        expect(fits).toBe(true);
        for (const b of await page.locator('.page .day-jump').all()) expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(44); // 押しやすい大きさ
        // 降水確率は、ほかの部品・ヘッダーの下の線・となりの降水確率と重ならない
        const pops = await page.locator('.page .day-head').evaluate(el => {
          const box = (e: Element) => e.getBoundingClientRect(), pops = [...el.querySelectorAll('.weather-pop')].map(box);
          const title = document.createRange(); title.selectNodeContents(el.querySelector('.date-weekday')!);
          return { count: pops.length, inside: pops.every(p => p.bottom <= box(el).bottom), apart: pops[1].left - pops[0].right, title: pops[0].left - title.getBoundingClientRect().right, weekdayInside: title.getBoundingClientRect().bottom <= box(el).bottom };
        });
        expect(pops).toMatchObject({ count: 2, inside: true, weekdayInside: true });
        expect(pops.apart).toBeGreaterThanOrEqual(3);
        expect(pops.title).toBeGreaterThanOrEqual(3);
        // 1行に収まる（すべての部品の上下の中央がそろう）
        const middles = await page.locator('.page .day-head > *').evaluateAll(els => els.map(e => { const r = e.getBoundingClientRect(); return (r.top + r.bottom) / 2; }));
        expect(Math.max(...middles) - Math.min(...middles)).toBeLessThanOrEqual(2);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      };
      await openDay(page, '2026-12-17');
      await expect(heading(page)).toHaveText('12月17日');
      await check();
      await swipe(page, 200); await swipe(page, 200); await swipe(page, 200);
      await expect(heading(page)).toHaveText('12月14日');
      await check();
      await page.locator('.page').getByLabel('日付タイトル').fill('雷');
      await page.locator('.page .day-head').click();
      await page.getByRole('tab', { name: '今日の予定' }).click();
      await check();
      // 「今日の予定」タブで3日先（「今日」「翌日 ›」の両方が出る）
      for (let i = 0; i < 3; i++) await page.locator('.page').getByRole('button', { name: '翌日', exact: true }).click();
      await expect(heading(page)).toHaveText('12月17日');
      await expect(page.locator('.page .day-jump')).toHaveCount(2);
      await check();
    });
  }
});

/* ---------- 経過時間タイトル（自由入力・選択・自動入力。2026-12-16） ---------- */
test.describe('経過時間タイトル', () => {
  test.beforeEach(async ({ page }) => { await page.clock.setFixedTime(new Date('2026-12-13T10:00:00+09:00')); });
  const sheet = (page: Page) => page.getByRole('dialog', { name: 'メニュー' });
  const rows = (page: Page) => page.locator('.page .elapsed-row .elapsed-content');
  const card = (page: Page) => page.getByRole('dialog', { name: '経過時間タイトル' });
  const openDay = async (page: Page, date = '2026-12-13') => { await page.getByRole('tab', { name: 'カレンダー' }).click(); await page.getByRole('button', { name: new RegExp(`^${date}`) }).click(); };
  /** 時刻を追加する（自由入力と選択。select は選択肢の名前）。 */
  const add = async (page: Page, time: string, free: string, select?: string) => {
    await page.getByRole('button', { name: '時刻を追加' }).click();
    const c = page.getByRole('dialog', { name: '新規時刻入力' });
    await c.getByLabel('時刻', { exact: true }).fill(time);
    if (free) await c.getByLabel('自由入力タイトル').fill(free);
    if (select) await c.getByRole('combobox', { name: 'タイトル選択' }).selectOption({ label: select });
    await c.getByRole('button', { name: '決定' }).click();
    await expect(c).toHaveCount(0);
  };
  const editTime = async (page: Page, time: string, values: { time?: string; free?: string }) => {
    await page.getByRole('button', { name: new RegExp(`^${time}.*を修正$`) }).click();
    const c = page.getByRole('dialog', { name: '時刻の修正' });
    if (values.time) await c.getByLabel('時刻', { exact: true }).fill(values.time);
    if (values.free !== undefined) await c.getByLabel('自由入力タイトル').fill(values.free);
    await c.getByRole('button', { name: '決定' }).click();
    await expect(c).toHaveCount(0);
  };
  /** 予定タイトル一覧に「到着」を足す（「東刈谷駅」＋「到着」の組み合わせのため）。 */
  const addArrival = async (page: Page) => {
    await menuItem(page, '予定タイトル一覧');
    const screen = page.getByRole('dialog', { name: '予定タイトル一覧' });
    await screen.getByRole('button', { name: '＋ 追加' }).click();
    const m = page.getByRole('dialog', { name: '新規追加' });
    await m.getByLabel('名前').fill('到着');
    await m.getByRole('button', { name: '保存' }).click();
    await page.goBack();
    await expect(screen).toHaveCount(0);
  };
  const putData = (page: Page, value: unknown) => page.evaluate(async value => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => { const r = indexedDB.open('techo-v1', 1); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
    await new Promise<void>((resolve, reject) => { const tx = db.transaction('app', 'readwrite'); tx.objectStore('app').put(value, 'data'); tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); });
    db.close();
  }, value);

  test('入力カード：自由入力だけ・選択だけ・組み合わせ。「タイトル（30分）」と表示し、両方空で決定すると消える。キャンセル・Esc・カードの外では変えない', async ({ page }) => {
    await open(page);
    await openDay(page);
    await add(page, '08:00', '', '起床');
    await add(page, '08:30', '', '作業');
    await expect(rows(page)).toHaveText('（30分）');
    await rows(page).click();
    // 1行目：自由入力と選択、2行目：決定とキャンセル。選択肢は経過時間タイトル一覧（予定タイトル一覧とは別）
    await expect(card(page).getByRole('combobox', { name: 'タイトル選択' }).locator('option')).toHaveText(['選択', '徒歩移動', '電車移動', '予備', '移動', '車移動', '待機', '準備', '＋ 新しいタイトルを追加']);
    await expect(card(page).locator('.editor-control-row button')).toHaveText(['決定', 'キャンセル']);
    await card(page).getByRole('button', { name: 'キャンセル' }).click();
    await setElapsed(page, '朝の');
    await expect(rows(page)).toHaveText('朝の（30分）');
    await setElapsed(page, '', '移動');
    await expect(rows(page)).toHaveText('移動（30分）');
    await setElapsed(page, '電車で', '待機');
    await expect(rows(page)).toHaveText('電車で待機（30分）');
    await expect.poll(async () => (await savedData(page)).days['2026-12-13'].entries.find((e: { time: string }) => e.time === '08:00'))
      .toMatchObject({ elapsedTitle: '電車で', elapsedTitleId: 'elapsed-wait' });
    // 保存しないで閉じる：キャンセル・Esc・カードの外
    for (const close of ['cancel', 'esc', 'outside'] as const) {
      await rows(page).click();
      await card(page).getByLabel('自由入力タイトル').fill('変更');
      await card(page).getByRole('combobox', { name: 'タイトル選択' }).selectOption({ label: '予備' });
      if (close === 'cancel') await card(page).getByRole('button', { name: 'キャンセル' }).click();
      else if (close === 'esc') await page.keyboard.press('Escape');
      else await page.mouse.click(5, 5);
      await expect(card(page)).toHaveCount(0);
      await expect(rows(page)).toHaveText('電車で待機（30分）');
    }
    // 戻る操作でも閉じる
    await rows(page).click();
    await page.goBack();
    await expect(card(page)).toHaveCount(0);
    await expect(page.locator('.page .day-detail')).toBeVisible();
    // 新しい選択肢を追加して選ぶ（経過時間タイトル一覧に入る）
    await rows(page).click();
    await card(page).getByLabel('自由入力タイトル').fill('');
    await card(page).getByRole('combobox', { name: 'タイトル選択' }).selectOption({ label: '＋ 新しいタイトルを追加' });
    await card(page).getByLabel('新しいタイトル選択名').fill('乗り換え');
    await card(page).getByRole('button', { name: '追加', exact: true }).click();
    await card(page).getByRole('button', { name: '決定' }).click();
    await expect(rows(page)).toHaveText('乗り換え（30分）');
    const saved = await savedData(page);
    expect(saved.elapsedTitles.map((t: { name: string }) => t.name)).toContain('乗り換え');
    expect(saved.titles.map((t: { name: string }) => t.name)).not.toContain('乗り換え');
    // 両方空で決定すると消える
    await setElapsed(page, '', '');
    await expect(rows(page)).toHaveText('（30分）');
    await expect.poll(async () => (await savedData(page)).days['2026-12-13'].entries.find((e: { time: string }) => e.time === '08:00'))
      .toMatchObject({ elapsedTitle: '', elapsedTitleId: null });
    // 時刻を消すときの確認と、全削除の件数（自由入力か選択のどちらかがあるもの）
    await setElapsed(page, '', '準備');
    await page.getByRole('button', { name: /^08:00.*を修正$/ }).click();
    await page.getByRole('dialog', { name: '時刻の修正' }).getByRole('button', { name: '削除' }).click();
    await expect(page.getByRole('dialog', { name: '時刻を削除' })).toContainText('経過時間タイトル「準備」も削除されます。');
    await page.getByRole('dialog', { name: '時刻を削除' }).getByRole('button', { name: 'キャンセル' }).click();
    await page.goBack();
    await add(page, '09:00', '', '休憩');
    await setElapsed(page, '休み', undefined, 1);
    await add(page, '09:30', '', '食事');
    await menuItem(page, 'この日の予定を全削除');
    await expect(page.getByRole('dialog', { name: '予定を全削除' }).locator('.confirm-text')).toHaveText('12月13日（日）の時刻4件と、経過時間タイトル2件を削除します。日付タイトルは残ります。');
  });

  test('経過時間タイトル一覧：最初の7つ。追加・名前の変更・削除・並べ替え。同じ名前は登録できない。削除しても使っている予定には名前を残す', async ({ page }) => {
    await open(page);
    await openDay(page);
    await add(page, '08:00', '', '起床');
    await add(page, '08:30', '', '作業');
    await setElapsed(page, '', '車移動');
    await menuItem(page, '経過時間タイトル一覧');
    const screen = page.getByRole('dialog', { name: '経過時間タイトル一覧' });
    await expect(screen.locator('.option-row')).toHaveText(['徒歩移動', '電車移動', '予備', '移動', '車移動', '待機', '準備']);
    // 追加・同じ名前
    await screen.getByRole('button', { name: '＋ 追加' }).click();
    let m = page.getByRole('dialog', { name: '新規追加' });
    await m.getByLabel('名前').fill('予備');
    await m.getByRole('button', { name: '保存' }).click();
    await expect(m.getByRole('alert')).toHaveText('同じ名前が登録されています。');
    await m.getByLabel('名前').fill('散歩');
    await m.getByRole('button', { name: '保存' }).click();
    await expect(screen.locator('.option-row')).toHaveText(['徒歩移動', '電車移動', '予備', '移動', '車移動', '待機', '準備', '散歩']);
    // 名前の変更
    await screen.getByRole('button', { name: '待機', exact: true }).click();
    m = page.getByRole('dialog', { name: '名前を編集' });
    await m.getByLabel('名前').fill('待ち');
    await m.getByRole('button', { name: '保存' }).click();
    // 並べ替え（つまみ）
    await screen.getByRole('button', { name: '散歩を並べ替え' }).press('ArrowUp');
    await expect(screen.locator('.option-row')).toHaveText(['徒歩移動', '電車移動', '予備', '移動', '車移動', '待ち', '散歩', '準備']);
    // 削除
    await screen.getByRole('button', { name: '車移動を削除', exact: true }).click();
    await page.getByRole('dialog', { name: '候補を削除' }).getByRole('button', { name: '削除' }).click();
    await expect(screen.locator('.option-row')).toHaveText(['徒歩移動', '電車移動', '予備', '移動', '待ち', '散歩', '準備']);
    await page.goBack();
    await expect(rows(page)).toHaveText('車移動（30分）'); // 使っている予定には名前を残す
    await rows(page).click();
    await expect(card(page).getByRole('combobox', { name: 'タイトル選択' }).locator('option')).toHaveText(['選択', '徒歩移動', '電車移動', '予備', '移動', '車移動', '待ち', '散歩', '準備', '＋ 新しいタイトルを追加']); // 選んでいる削除済みの候補は、元の位置に出す（予定タイトルと同じ）
    await page.keyboard.press('Escape');
    // 予定タイトル一覧は変わらない
    const saved = await savedData(page);
    expect(saved.titles.map((t: { name: string }) => t.name)).toEqual(['起床', '準備', '作業', '休憩', '食事', '移動', '就寝']);
    expect(saved.elapsedTitles.find((t: { name: string }) => t.name === '車移動').deleted).toBe(true);
  });

  test('自動入力：出発→亀崎駅出発は徒歩移動、〇〇駅出発→〇〇駅到着は電車移動（組み合わせのタイトルでも）、〇〇到着→〇〇集合は予備。駅がなければ入らない。自分で入れたタイトルは変えない', async ({ page }) => {
    await open(page);
    await addArrival(page);
    await openDay(page);
    await add(page, '08:00', '出発');                              // 90分前に「起床」も追加される
    await add(page, '08:20', '亀崎駅出発');
    await expect(rows(page)).toHaveText(['準備（1時間30分）', '徒歩移動（20分）']);
    await add(page, '08:50', '東刈谷駅', '到着');                // 自由入力＋選択で「東刈谷駅到着」
    await expect(rows(page)).toHaveText(['準備（1時間30分）', '徒歩移動（20分）', '電車移動（30分）']);
    await add(page, '09:00', '会社集合');
    await expect(rows(page)).toHaveText(['準備（1時間30分）', '徒歩移動（20分）', '電車移動（30分）', '予備（10分）']);
    const saved = await savedData(page);
    expect(saved.days['2026-12-13'].entries.map((e: { elapsedTitle: string; elapsedTitleId: string | null }) => [e.elapsedTitle, e.elapsedTitleId]))
      .toEqual([['', 'elapsed-walk'], ['', 'elapsed-prep'], ['', 'elapsed-train'], ['', 'elapsed-spare'], ['', null]]);
    // 一度入ったタイトルは、前後のタイトルが変わってもそのまま。自分で変えたものも変えない
    await editTime(page, '08:20', { free: '家' });
    await expect(rows(page)).toHaveText(['準備（1時間30分）', '徒歩移動（20分）', '電車移動（30分）', '予備（10分）']);
    await setElapsed(page, '自分で', '', 2);
    await editTime(page, '08:20', { free: '亀崎駅出発' });
    await expect(rows(page)).toHaveText(['準備（1時間30分）', '徒歩移動（20分）', '自分で（30分）', '予備（10分）']);
    // 取り消すと空のまま（次に時刻を変えたときにまた入る）
    await setElapsed(page, '', '', 2);
    await expect(rows(page).nth(2)).toHaveText('（30分）');
    await editTime(page, '09:00', { time: '09:05' });
    await expect(rows(page).nth(2)).toHaveText('電車移動（30分）');
    // 駅がない「東刈谷到着」には入らない。間に時刻を足すと、前半に残り、後半は空欄（ルールに当たれば入る）
    await openDay(page, '2026-12-14');
    await add(page, '10:00', '亀崎駅出発');
    await add(page, '10:30', '東刈谷到着');
    await expect(rows(page)).toHaveText(['準備（1時間30分）', '徒歩移動（10分）', '（30分）']);
    await editTime(page, '10:30', { free: '刈谷駅到着' });
    await expect(rows(page)).toHaveText(['準備（1時間30分）', '徒歩移動（10分）', '電車移動（30分）']);
    await add(page, '10:10', '大府駅到着');
    await expect(rows(page)).toHaveText(['準備（1時間30分）', '徒歩移動（10分）', '電車移動（10分）', '（20分）']);
    // 時刻を削除したときも調べる
    await openDay(page, '2026-12-15');
    await add(page, '07:00', '出発');
    await add(page, '07:05', 'コンビニ');
    await add(page, '07:20', '亀崎駅出発');
    await expect(rows(page)).toHaveText(['準備（1時間30分）', '（5分）', '（15分）']);
    await page.getByRole('button', { name: /^07:05.*を修正$/ }).click();
    await page.getByRole('dialog', { name: '時刻の修正' }).getByRole('button', { name: '削除' }).click();
    await page.getByRole('dialog', { name: '時刻を削除' }).getByRole('button', { name: '削除' }).click();
    await expect(rows(page)).toHaveText(['準備（1時間30分）', '徒歩移動（20分）']);
  });

  test('自動入力しないとき：今日より前の日、プリセットの読み込み・編集画面、バックアップのインポート', async ({ page }) => {
    await open(page);
    // 今日より前の日
    await openDay(page, '2026-12-12');
    await add(page, '08:00', '出発');
    await add(page, '08:20', '亀崎駅出発');
    await expect(rows(page)).toHaveText(['（20分）']);
    await editTime(page, '08:20', { time: '08:25' });
    await expect(rows(page)).toHaveText(['（25分）']);
    // プリセット（タイトルが空のまま保存し、今日に読み込んでも入らない）。編集画面で時刻を足しても入らない
    await menuItem(page, 'プリセット管理');
    await page.getByRole('dialog', { name: 'プリセット管理' }).getByRole('button', { name: 'プリセット作成' }).click();
    const create = page.getByRole('dialog', { name: 'プリセット作成' });
    await create.getByLabel('プリセット名').fill('通勤');
    await create.getByRole('button', { name: '保存' }).click();
    await expect(create).toHaveCount(0);
    await openDay(page, '2026-12-13');
    await menuItem(page, 'プリセット管理');
    await page.getByRole('dialog', { name: 'プリセット管理' }).getByRole('button', { name: 'プリセット読み込み' }).click();
    await page.getByRole('dialog', { name: 'プリセット読み込み' }).getByRole('button', { name: '通勤を読み込む' }).click();
    await expect(page.locator('.page .entry-content')).toHaveText(['08:00出発', '08:25亀崎駅出発']);
    await expect(rows(page)).toHaveText(['（25分）']);
    await menuItem(page, 'プリセット管理');
    await page.getByRole('dialog', { name: 'プリセット管理' }).getByRole('button', { name: 'プリセットの編集' }).click();
    await page.getByRole('dialog', { name: 'プリセット管理' }).getByRole('button', { name: '通勤を編集' }).click();
    const edit = page.getByRole('dialog', { name: '通勤' });
    await edit.getByRole('button', { name: '時刻を追加' }).click();
    const c = page.getByRole('dialog', { name: '新規時刻入力' });
    await c.getByLabel('時刻', { exact: true }).fill('09:00');
    await c.getByLabel('自由入力タイトル').fill('刈谷駅到着');
    await c.getByRole('button', { name: '決定' }).click();
    await expect(edit.locator('.elapsed-row .elapsed-content')).toHaveText(['（25分）', '（35分）']);
    // プリセット編集画面でも、経過時間タイトルを自由入力と選択で付けられる（保存される）
    await edit.locator('.elapsed-row .elapsed-content').nth(1).click();
    await card(page).getByLabel('自由入力タイトル').fill('各停で');
    await card(page).getByRole('combobox', { name: 'タイトル選択' }).selectOption({ label: '電車移動' });
    await card(page).getByRole('button', { name: '決定' }).click();
    await expect(edit.locator('.elapsed-row .elapsed-content')).toHaveText(['（25分）', '各停で電車移動（35分）']);
    await expect.poll(async () => (await savedData(page)).presets[0].entries.map((e: { elapsedTitle: string; elapsedTitleId: string | null }) => [e.elapsedTitle, e.elapsedTitleId]))
      .toEqual([['', null], ['各停で', 'elapsed-train'], ['', null]]);
    await page.goBack(); await page.goBack();
    // 古い形のバックアップ（経過時間のタイトルが1つの文字）：自由入力として読み込み、自動入力はしない
    const data = await savedData(page);
    const { elapsedTitles: _e, ...old } = data;
    old.days = { '2026-12-13': { title: '', entries: [
      { id: 'o1', time: '08:00', nextDay: false, freeTitle: '出発', titleId: null, elapsedTitle: '' },
      { id: 'o2', time: '08:20', nextDay: false, freeTitle: '亀崎駅出発', titleId: null, elapsedTitle: '歩き' },
      { id: 'o3', time: '09:00', nextDay: false, freeTitle: '刈谷駅到着', titleId: null, elapsedTitle: '' },
    ] } };
    old.presets = [{ id: 'op', name: '古い型', entries: [{ time: '08:00', nextDay: false, freeTitle: '起床', titleId: null, elapsedTitle: '支度' }, { time: '09:00', nextDay: false, freeTitle: '出発', titleId: null, elapsedTitle: '' }] }];
    await menuItem(page, 'バックアップ');
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), sheet(page).getByRole('button', { name: 'インポート' }).click()]);
    await chooser.setFiles({ name: 'old.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ format: 'techo-backup', schemaVersion: 1, exportedAt: '', data: old })) });
    await page.getByRole('dialog', { name: 'データを置き換えますか？' }).getByRole('button', { name: '置き換える' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'インポートしました' })).toBeVisible();
    await openDay(page);
    await expect(rows(page)).toHaveText(['（20分）', '歩き（40分）']);
    await expect.poll(async () => (await savedData(page)).elapsedTitles?.length).toBe(7); // 経過時間タイトル一覧は最初の7つ
    const imported = await savedData(page);
    expect(imported.days['2026-12-13'].entries.map((e: { elapsedTitle: string; elapsedTitleId: string | null }) => [e.elapsedTitle, e.elapsedTitleId])).toEqual([['', null], ['歩き', null], ['', null]]);
    expect(imported.presets[0].entries.map((e: { elapsedTitle: string; elapsedTitleId: string | null }) => [e.elapsedTitle, e.elapsedTitleId])).toEqual([['支度', null], ['', null]]);
  });

  test('自動入力の選択肢の名前を変えると変えた名前で入り、削除するとそのルールでは入らない', async ({ page }) => {
    await open(page);
    await menuItem(page, '経過時間タイトル一覧');
    const screen = page.getByRole('dialog', { name: '経過時間タイトル一覧' });
    await screen.getByRole('button', { name: '電車移動', exact: true }).click();
    const m = page.getByRole('dialog', { name: '名前を編集' });
    await m.getByLabel('名前').fill('JR');
    await m.getByRole('button', { name: '保存' }).click();
    await screen.getByRole('button', { name: '徒歩移動を削除' }).click();
    await page.getByRole('dialog', { name: '候補を削除' }).getByRole('button', { name: '削除' }).click();
    await page.goBack();
    await openDay(page);
    await add(page, '08:00', '出発');
    await add(page, '08:20', '亀崎駅出発');
    await add(page, '08:50', '刈谷駅到着');
    await expect(rows(page)).toHaveText(['準備（1時間30分）', '（20分）', 'JR（30分）']);
  });

  test('今までのデータ：経過時間のタイトルは自由入力として引き継ぎ、表示は変わらない。経過時間タイトル一覧に最初の7つが加わる', async ({ page }) => {
    await open(page);
    await page.getByRole('tab', { name: '毎日' }).click();
    await expect.poll(() => savedActive(page)).toBe('daily');
    const { elapsedTitles: _e, ...old } = await savedData(page);
    old.days = { '2026-12-13': { title: '', entries: [
      { id: 'a', time: '08:00', nextDay: false, freeTitle: '出発', titleId: null, elapsedTitle: '準備' },
      { id: 'b', time: '09:00', nextDay: false, freeTitle: '亀崎駅出発', titleId: null, elapsedTitle: '' },
    ] } };
    await putData(page, old);
    await page.reload();
    await openDay(page);
    await expect(rows(page)).toHaveText(['準備（1時間）']);
    await rows(page).click();
    await expect(card(page).getByLabel('自由入力タイトル')).toHaveValue('準備');
    await expect(card(page).getByRole('combobox', { name: 'タイトル選択' })).toHaveValue('');
    await page.keyboard.press('Escape');
    await page.getByLabel('日付タイトル').fill('引き継ぎ');
    await page.locator('.page .day-head').click();
    await expect.poll(async () => (await savedData(page)).elapsedTitles?.map((t: { name: string }) => t.name)).toEqual(['徒歩移動', '電車移動', '予備', '移動', '車移動', '待機', '準備']);
    expect((await savedData(page)).days['2026-12-13'].entries[0]).toMatchObject({ elapsedTitle: '準備', elapsedTitleId: null });
  });

  /* 時刻の自動追加（2026-12-26） */
  const times = (page: Page) => page.locator('.page .entry-content');
  const renameOrRemove = async (page: Page, list: string, name: string, to?: string) => {
    await menuItem(page, list);
    const screen = page.getByRole('dialog', { name: list });
    if (to) {
      await screen.getByRole('button', { name, exact: true }).click();
      const m = page.getByRole('dialog', { name: '名前を編集' });
      await m.getByLabel('名前').fill(to);
      await m.getByRole('button', { name: '保存' }).click();
      await expect(m).toHaveCount(0);
    } else {
      await screen.getByRole('button', { name: `${name}を削除` }).click();
      await page.getByRole('dialog', { name: '候補を削除' }).getByRole('button', { name: '削除' }).click();
    }
    await expect(screen.getByRole('button', { name, exact: true })).toHaveCount(0);
    await page.goBack();
    await expect(screen).toHaveCount(0);
  };

  test('時刻の自動追加：「亀崎駅出発」で10分前に「出発」、その90分前に「起床」。間に「準備」「徒歩移動」が入る。お知らせは出ず、修正・削除もできる', async ({ page }) => {
    await open(page);
    await openDay(page);
    await page.evaluate(() => {
      (window as unknown as { notices: string[] }).notices = [];
      new MutationObserver(() => document.querySelectorAll('[role=status], [role=alert]').forEach(e => { if (e.textContent) (window as unknown as { notices: string[] }).notices.push(e.textContent); }))
        .observe(document.body, { childList: true, subtree: true, characterData: true });
    });
    await add(page, '07:00', '亀崎駅出発');
    await expect(times(page)).toHaveText(['05:20起床', '06:50出発', '07:00亀崎駅出発']);
    await expect(rows(page)).toHaveText(['準備（1時間30分）', '徒歩移動（10分）']);
    expect(await page.evaluate(() => (window as unknown as { notices: string[] }).notices)).toEqual([]);
    // 今ある時刻をずらしても、自動で追加した時刻は動かず、増えない
    await editTime(page, '07:00', { time: '07:30' });
    await expect(times(page)).toHaveText(['05:20起床', '06:50出発', '07:30亀崎駅出発']);
    // 自動で追加した時刻の修正・削除
    await editTime(page, '06:50', { time: '07:10' });
    await expect(times(page)).toHaveText(['05:20起床', '07:10出発', '07:30亀崎駅出発']);
    await page.getByRole('button', { name: /^05:20.*を修正$/ }).click();
    await page.getByRole('dialog', { name: '時刻の修正' }).getByRole('button', { name: '削除' }).click();
    await page.getByRole('dialog', { name: '時刻を削除' }).getByRole('button', { name: '削除' }).click();
    await expect(times(page)).toHaveText(['07:10出発', '07:30亀崎駅出発']);
    // 開き直しても残っている。未来の日でも動く
    await page.reload();
    await openDay(page);
    await expect(times(page)).toHaveText(['07:10出発', '07:30亀崎駅出発']);
    await openDay(page, '2026-12-20');
    await add(page, '08:00', '出発');
    await expect(times(page)).toHaveText(['06:30起床', '08:00出発']);
    await expect(rows(page)).toHaveText(['準備（1時間30分）']);
  });

  test('時刻の自動追加：選択肢との組み合わせでも動き、翌日の印も正しい。選択肢を削除していれば自由入力で入る', async ({ page }) => {
    await open(page);
    await renameOrRemove(page, '予定タイトル一覧', '就寝', '出発');
    await openDay(page);
    await page.getByRole('button', { name: '時刻を追加' }).click();
    const c = page.getByRole('dialog', { name: '新規時刻入力' });
    await c.getByLabel('時刻', { exact: true }).fill('01:00');
    await c.getByLabel('翌日').check();
    await c.getByLabel('自由入力タイトル').fill('亀崎駅');
    await c.getByRole('combobox', { name: 'タイトル選択' }).selectOption({ label: '出発' });
    await c.getByRole('button', { name: '決定' }).click();
    await expect(c).toHaveCount(0);
    await expect(times(page)).toHaveCount(3);
    const list = async (date: string) => (await savedData(page)).days[date].entries.map((e: { time: string; nextDay: boolean; freeTitle: string; titleId: string | null }) => [e.time, e.nextDay, e.freeTitle, e.titleId]);
    expect(await list('2026-12-13')).toEqual([['01:00', true, '亀崎駅', 'title-6'], ['00:50', true, '', 'title-6'], ['23:20', false, '', 'title-0']]);
    await renameOrRemove(page, '予定タイトル一覧', '出発');
    await renameOrRemove(page, '予定タイトル一覧', '起床');
    await openDay(page, '2026-12-14');
    await add(page, '07:00', '亀崎駅出発');
    await expect(times(page)).toHaveText(['05:20起床', '06:50出発', '07:00亀崎駅出発']);
    expect(await list('2026-12-14')).toEqual([['07:00', false, '亀崎駅出発', null], ['06:50', false, '出発', null], ['05:20', false, '起床', null]]);
  });

  test('時刻の自動追加をしないとき：今ある時刻の変更、今日より前の日、同じタイトルや時刻があるとき、前の日になるとき', async ({ page }) => {
    await open(page);
    await openDay(page);
    await add(page, '07:00', '家');
    await editTime(page, '07:00', { free: '亀崎駅出発' });
    await expect(times(page)).toHaveText(['07:00亀崎駅出発']);
    await editTime(page, '07:00', { free: '出発', time: '07:05' });
    await expect(times(page)).toHaveText(['07:05出発']);
    await openDay(page, '2026-12-12');
    await add(page, '07:00', '亀崎駅出発');
    await expect(times(page)).toHaveText(['07:00亀崎駅出発']);
    await openDay(page, '2026-12-14');
    await add(page, '01:00', '出発');                            // 90分前は前の日
    await expect(times(page)).toHaveText(['01:00出発']);
    await add(page, '07:00', '亀崎駅出発');                      // 「出発」がすでにある
    await expect(times(page)).toHaveText(['01:00出発', '07:00亀崎駅出発']);
    await openDay(page, '2026-12-15');
    await add(page, '06:50', '朝食');                            // 追加する時刻が埋まっている
    await add(page, '07:00', '亀崎駅出発');
    await expect(times(page)).toHaveText(['06:50朝食', '07:00亀崎駅出発']);
  });

  test('時刻の自動追加をしないとき：プリセットの編集画面・読み込み、インポート（経過時間の「準備」も入らない）', async ({ page }) => {
    await open(page);
    const E = (id: string, time: string, freeTitle: string) => ({ id, time, nextDay: false, freeTitle, titleId: null, elapsedTitle: '', elapsedTitleId: null });
    await page.getByRole('tab', { name: '毎日' }).click();
    await expect.poll(() => savedActive(page)).toBe('daily');
    const { id: _i, ...wake } = E('', '06:00', '起床');
    const data = { ...await savedData(page), days: { '2026-12-13': { title: '', entries: [E('a', '06:00', '起床'), E('b', '08:00', '出発'), E('c', '09:00', '亀崎駅出発')] } }, presets: [{ id: 'p', name: '通勤', entries: [wake] }] };
    await menuItem(page, 'バックアップ');
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), sheet(page).getByRole('button', { name: 'インポート' }).click()]);
    await chooser.setFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ format: 'techo-backup', schemaVersion: 1, exportedAt: '', data })) });
    await page.getByRole('dialog', { name: 'データを置き換えますか？' }).getByRole('button', { name: '置き換える' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'インポートしました' })).toBeVisible();
    await openDay(page);
    await expect(times(page)).toHaveText(['06:00起床', '08:00出発', '09:00亀崎駅出発']);
    await expect(rows(page)).toHaveText(['（2時間）', '（1時間）']);
    // プリセット編集画面で「出発」「亀崎駅出発」を入れても、時刻も「準備」も増えない
    await openDay(page, '2026-12-14');
    const manager = page.getByRole('dialog', { name: 'プリセット管理' }), edit = page.getByRole('dialog', { name: '通勤' });
    await menuItem(page, 'プリセット管理');
    await manager.getByRole('button', { name: 'プリセットの編集' }).click();
    await manager.getByRole('button', { name: '通勤を編集' }).click();
    for (const [time, free] of [['08:00', '出発'], ['12:00', '亀崎駅出発']]) {
      await edit.getByRole('button', { name: '時刻を追加' }).click();
      const c = page.getByRole('dialog', { name: '新規時刻入力' });
      await c.getByLabel('時刻', { exact: true }).fill(time);
      await c.getByLabel('自由入力タイトル').fill(free);
      await c.getByRole('button', { name: '決定' }).click();
      await expect(c).toHaveCount(0);
    }
    await expect(edit.locator('.entry-content')).toHaveText(['06:00起床', '08:00出発', '12:00亀崎駅出発']);
    await expect(edit.locator('.elapsed-row .elapsed-content')).toHaveText(['（2時間）', '（4時間）']);
    await expect.poll(async () => (await savedData(page)).presets[0].entries.length).toBe(3);
    await page.goBack(); await page.goBack();
    await expect(edit).toHaveCount(0);
    await openDay(page, '2026-12-14');
    await page.getByRole('button', { name: 'プリセットを読み込む' }).click();
    await page.getByRole('dialog', { name: 'プリセット読み込み' }).getByRole('button', { name: '通勤を読み込む' }).click();
    await expect(times(page)).toHaveText(['06:00起床', '08:00出発', '12:00亀崎駅出発']);
    await expect(rows(page)).toHaveText(['（2時間）', '（4時間）']);
  });

  test('「起床」→「出発」の自動入力：自分で入れたタイトルは変えない。「準備」の名前を変えると変えた名前で入り、削除すると入らない', async ({ page }) => {
    await open(page);
    await openDay(page);
    await add(page, '06:00', '', '起床');
    await add(page, '06:30', '朝食');
    await setElapsed(page, 'ゆっくり', '', 0);
    await add(page, '06:20', '出発');                            // 起床がすでにあるので増えない
    await expect(rows(page)).toHaveText(['ゆっくり（20分）', '（10分）']);
    await renameOrRemove(page, '経過時間タイトル一覧', '準備', '身支度');
    await openDay(page, '2026-12-14');
    await add(page, '08:00', '出発');
    await expect(rows(page)).toHaveText(['身支度（1時間30分）']);
    await renameOrRemove(page, '経過時間タイトル一覧', '身支度');
    await openDay(page, '2026-12-15');
    await add(page, '08:00', '出発');
    await expect(times(page)).toHaveText(['06:30起床', '08:00出発']);
    await expect(rows(page)).toHaveText(['（1時間30分）']);
  });

  test('保存に失敗したら、入力した時刻も自動で追加する時刻も追加せず、カードにエラーを出す', async ({ page }) => {
    await open(page);
    await openDay(page);
    await add(page, '12:00', '昼食');
    await page.evaluate(() => {
      const put = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = () => { throw new DOMException('full', 'QuotaExceededError'); };
      (window as unknown as { restorePut: () => void }).restorePut = () => { IDBObjectStore.prototype.put = put; };
    });
    await page.getByRole('button', { name: '時刻を追加' }).click();
    const c = page.getByRole('dialog', { name: '新規時刻入力' });
    await c.getByLabel('時刻', { exact: true }).fill('07:00');
    await c.getByLabel('自由入力タイトル').fill('亀崎駅出発');
    await c.getByRole('button', { name: '決定' }).click();
    await expect(c.getByRole('alert')).toBeVisible();
    await expect(times(page)).toHaveText(['12:00昼食']);
    expect((await savedData(page)).days['2026-12-13'].entries).toHaveLength(1);
    // もう一度決定すると、重ならずに1回分だけ入る
    await page.evaluate(() => (window as unknown as { restorePut: () => void }).restorePut());
    await c.getByRole('button', { name: '決定' }).click();
    await expect(c).toHaveCount(0);
    await expect(times(page)).toHaveText(['05:20起床', '06:50出発', '07:00亀崎駅出発', '12:00昼食']);
  });

  for (const width of [320, 390, 412]) test(`幅 ${width}px：入力カードと経過時間の行が崩れない`, async ({ page }) => {
    await page.setViewportSize({ width, height: 700 });
    await open(page);
    await openDay(page);
    await add(page, '08:00', '出発');
    await add(page, '08:20', '亀崎駅出発');
    await add(page, '23:30', '就寝');
    await setElapsed(page, 'とても長い経過時間のタイトルとても長い経過時間のタイトル', '電車移動', 2);
    await page.waitForFunction(() => document.getAnimations().length === 0);
    const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth &&
      [...document.querySelectorAll('.page .elapsed-row, .page .elapsed-row *, dialog[open] *')].every(e => { const r = e.getBoundingClientRect(); return r.width === 0 || (r.left >= -0.5 && r.right <= window.innerWidth + 0.5); }));
    expect(await fits()).toBe(true);
    await expect(rows(page)).toHaveText(['準備（1時間30分）', '徒歩移動（20分）', /^とても長い.*（15時間10分）$/]);
    await expect(rows(page).nth(2).locator('.entry-duration')).toBeInViewport(); // 時間の部分は見える
    await rows(page).nth(2).click();
    await expect(card(page)).toBeVisible();
    await page.waitForFunction(() => document.getAnimations().length === 0);
    expect(await fits()).toBe(true);
    const [free, select] = await Promise.all([card(page).getByLabel('自由入力タイトル').boundingBox(), card(page).getByRole('combobox', { name: 'タイトル選択' }).boundingBox()]);
    expect(free!.x + free!.width).toBeLessThanOrEqual(select!.x);  // 1行目に横並び
    expect(Math.abs(free!.y - select!.y)).toBeLessThan(2);
    await card(page).getByRole('combobox', { name: 'タイトル選択' }).selectOption({ label: '＋ 新しいタイトルを追加' });
    await expect(card(page).getByLabel('新しいタイトル選択名')).toBeVisible();
    expect(await fits()).toBe(true);
  });
});

/* ---------- 「今月に戻る」「今日に戻る」のボタン（2026-12-16） ---------- */
test.describe('今月に戻る・今日に戻る', () => {
  test.beforeEach(async ({ page }) => { await page.clock.setFixedTime(new Date('2026-12-13T10:00:00+09:00')); });
  const colors = (page: Page, selector: string) => page.locator(selector).evaluate(el => {
    const box = el.matches('.day-jump') ? el.firstElementChild! : el;
    return { color: getComputedStyle(el).color, border: getComputedStyle(box).borderTopColor };
  });
  for (const width of [320, 390, 412]) test(`幅 ${width}px：「今月に戻る」は今月以外のときだけ出て、年・月と重ならない。「今日に戻る」は「今月に戻る」と同じ文字と枠の色（両方の日別画面）`, async ({ page }) => {
    await page.setViewportSize({ width, height: 700 });
    await open(page);
    const back = page.getByRole('button', { name: '今月に戻る' });
    await expect(back).toHaveCount(0);
    await swipe(page, 0, -200);
    await expect(page.locator('.month-navigation h2')).toHaveText('1月');
    await expect(back).toBeVisible();
    await page.waitForFunction(() => document.getAnimations().length === 0);
    const [label, button] = await Promise.all([page.locator('.month-navigation > div').first().boundingBox(), back.boundingBox()]);
    expect(label!.x + label!.width).toBeLessThanOrEqual(button!.x);
    expect(button!.x + button!.width).toBeLessThanOrEqual(width);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await expect(back).toHaveText('今月に戻る');
    const month = await colors(page, '.today-button');
    expect(month.color).toBe(await page.evaluate(() => { const el = document.createElement('span'); el.style.color = 'var(--s-text)'; document.querySelector('.sch')!.append(el); const c = getComputedStyle(el).color; el.remove(); return c; }));
    // 日別画面（カレンダーから開いた画面）
    await page.getByRole('button', { name: /^2027-01-05/ }).click();
    const toToday = page.locator('.page').getByRole('button', { name: '今日に戻る', exact: true });
    await expect(toToday).toHaveText('今日に戻る');
    expect(await colors(page, '.page .day-jump-today')).toEqual(month);
    // 「翌日 ›」の色は変えない（控えめな灰色）
    await page.getByRole('button', { name: 'カレンダーに戻る' }).click();
    await page.getByRole('button', { name: '今月に戻る' }).click();
    await expect(back).toHaveCount(0);
    await page.getByRole('button', { name: /^2026-12-13/ }).click();
    await page.locator('.page').getByLabel('日付タイトル').fill('予定');
    await page.locator('.page .day-head').click();
    await page.getByRole('tab', { name: '今日の予定' }).click();
    await page.locator('.page').getByRole('button', { name: '翌日', exact: true }).click();
    await expect(toToday).toBeVisible();
    expect(await colors(page, '.page .day-jump-today')).toEqual(month);
    const next = await page.locator('.page').getByRole('button', { name: '翌日', exact: true }).evaluate(el => getComputedStyle(el).color);
    expect(next).toBe(await page.evaluate(() => { const el = document.createElement('span'); el.style.color = 'var(--s-muted)'; document.body.append(el); const c = getComputedStyle(el).color; el.remove(); return c; }));
    await toToday.click();
    await expect(page.locator('.page .day-head h1')).toHaveText('12月13日');
  });
});

/* ---------- リストの削除済みの項目（24時間残して元に戻せる。2026-12-16） ---------- */
test.describe('リストの削除済み', () => {
  const C = (id: string, text: string, done = false) => ({ id, text, done });
  const P = (id: string, text: string, children: ReturnType<typeof C>[] = [], done = false) => ({ id, text, done, children });
  const T = (h: number, m = 0) => new Date(Date.UTC(2026, 11, 16, h - 9, m));  // 2026-12-16 の日本時間 h 時（24以上は翌日）
  const seedTab = () => ({
    id: 'L', type: 'list', title: '買い物',
    todo: [P('p1', '牛乳', [C('c1', '低脂肪'), C('c2', '小', true)]), P('p2', '卵'), P('p3', 'パン')],
    done: [P('d1', '米', [C('d1c', '5kg', true)], true), P('d2', '塩', [], true)],
  });
  async function seed(page: Page, tab: object = seedTab()) {
    await open(page);
    await page.getByRole('tab', { name: '毎日' }).click();
    await expect.poll(() => savedActive(page)).toBe('daily');
    const data = await savedData(page);
    data.tabs.push(tab); data.activeId = 'L';
    await page.evaluate(async value => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => { const r = indexedDB.open('techo-v1', 1); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
      await new Promise<void>((resolve, reject) => { const tx = db.transaction('app', 'readwrite'); tx.objectStore('app').put(value, 'data'); tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); });
      db.close();
    }, data);
    await page.reload();
    await expect(activeTab(page)).toHaveText(/買い物/);
  }
  const savedTab = async (page: Page) => (await savedData(page)).tabs.find((t: { id: string }) => t.id === 'L');
  const ids = (items: { id: string; children: { id: string; done: boolean }[] }[]) => items.map(p => [p.id, ...p.children.map(c => `${c.id}${c.done ? '✓' : ''}`)].join(' '));
  const fold = (page: Page, text: string) => page.locator('.row', { has: page.locator('.text', { hasText: new RegExp(`^${text}$`) }) }).locator('.fold');
  async function remove(page: Page, text: string) {
    await longPress(page, `:is(.todo-card, .done-card) .text:text-is("${text}")`);
    await page.getByRole('menuitem', { name: '削除', exact: true }).tap();
  }
  const view = (page: Page) => page.getByRole('dialog', { name: '削除済み' });
  async function openRemoved(page: Page) {
    await menuItem(page, '削除済みを表示');
    await expect(view(page)).toBeVisible();
  }
  const entries = (page: Page) => view(page).locator('.removed-entry').evaluateAll(els => els.map(e => (e as HTMLElement).innerText.replace(/\s*\n\s*/g, '｜')));
  const restore = (page: Page, text: string) => view(page).getByRole('button', { name: `${text}を元に戻す` }).click();

  test('長押しの「削除」と⋮ の「チェック済みを削除」で削除済みになり、一覧にチェックの状態と残り時間が出る。空で消えた項目は出ない。件数に数えない。元に戻すと元の状態の位置へ戻る', async ({ page }) => {
    await page.clock.setFixedTime(T(10));
    await seed(page);
    await expect(activeTab(page).locator('.badge')).toHaveText('4');
    await remove(page, '卵');
    await expect(page.locator(':is(.todo-card, .done-card) .text', { hasText: /^卵$/ })).toHaveCount(0);
    await expect(activeTab(page).locator('.badge')).toHaveText('3');
    // 子（低脂肪）を削除：折りたたみの件数が減る
    await expect(fold(page, '牛乳')).toHaveText('2');
    await fold(page, '牛乳').tap();
    await remove(page, '低脂肪');
    await fold(page, '牛乳').tap();
    await expect(fold(page, '牛乳')).toHaveText('1');
    await expect(activeTab(page).locator('.badge')).toHaveText('2');
    // チェック済みをまとめて削除（11時）
    await page.clock.setFixedTime(T(11));
    await menuItem(page, 'チェック済みを削除');
    await expect(page.locator('.done-card')).toHaveCount(0);
    // 文字を空のまま確定して消えた項目は、削除済みにならない
    await page.getByRole('button', { name: '項目を追加' }).tap();
    await page.keyboard.type('一時');
    await page.keyboard.press('Control+A'); await page.keyboard.press('Backspace');
    await page.locator('.blank').tap();
    await expect(page.getByRole('textbox', { name: '項目' })).toHaveCount(0);
    await expect.poll(async () => ((await savedTab(page)).removed ?? []).map((r: { item: { id: string } }) => r.item.id)).toEqual(['d1', 'd2', 'c1', 'p2']);
    const saved = await savedTab(page);
    expect(saved.removed[2]).toEqual({ item: { ...C('c1', '低脂肪'), children: [] }, deletedAt: T(10).getTime(), parentId: 'p1' });
    expect(saved.removed[0]).toEqual({ item: P('d1', '米', [C('d1c', '5kg', true)], true), deletedAt: T(11).getTime(), parentId: null });

    // 4時間後に一覧を開く：削除した日時の新しい順、チェックの状態と残り時間
    await page.clock.setFixedTime(T(14));
    await openRemoved(page);
    expect(await entries(page)).toEqual([
      '米｜実行済み・あと21時間0分で完全に削除｜元に戻す｜5kg｜実行済み',
      '塩｜実行済み・あと21時間0分で完全に削除｜元に戻す',
      '低脂肪｜未完了・あと20時間0分で完全に削除｜元に戻す',
      '卵｜未完了・あと20時間0分で完全に削除｜元に戻す',
    ]);
    // 子（5kg）は字下げして親の下に出し、「元に戻す」はない
    await page.waitForFunction(() => document.getAnimations().length === 0); // 画面がすべり込む動きが終わってから測る
    const [parentLeft, childLeft] = await Promise.all([view(page).getByText('米', { exact: true }).boundingBox(), view(page).getByText('5kg', { exact: true }).boundingBox()]);
    expect(childLeft!.x).toBeGreaterThan(parentLeft!.x + 16);
    await expect(view(page).getByRole('button', { name: '5kgを元に戻す' })).toHaveCount(0);
    // 一覧ではチェック・編集はできない
    await expect(view(page).getByRole('checkbox')).toHaveCount(0);
    await expect(view(page).getByRole('textbox')).toHaveCount(0);

    await restore(page, '卵');
    await expect(page.getByRole('status').filter({ hasText: '元に戻しました' })).toBeVisible();
    await restore(page, '塩');
    await restore(page, '米');
    await restore(page, '低脂肪');
    await expect(view(page).getByText('削除済みの項目はありません')).toBeVisible();
    await view(page).getByRole('button', { name: '戻る' }).click();
    await expect(view(page)).toHaveCount(0);
    await expect.poll(async () => { const t = await savedTab(page); return [ids(t.todo), ids(t.done), t.removed.length]; })
      .toEqual([['p1 c1 c2✓', 'p3', 'p2'], ['d1 d1c✓', 'd2'], 0]);           // 未完了は一番下、実行済みは一番上（米を後に戻したので米が上）
    await expect(activeTab(page).locator('.badge')).toHaveText('4');
    await expect(page.locator('.done-card .row .text')).toHaveText(['米', '塩']);
  });

  test('親を戻すと子も戻る。子だけを戻すと元の親の子の一番下へ。親が削除済みなら親の項目として戻す', async ({ page }) => {
    await page.clock.setFixedTime(T(10));
    await seed(page, { ...seedTab(), todo: [P('p1', '牛乳', [C('c1', '低脂肪'), C('c3', '高脂肪'), C('c2', '小', true)]), P('p3', 'パン')] });
    await fold(page, '牛乳').tap();
    await remove(page, '低脂肪');
    await openRemoved(page);
    await restore(page, '低脂肪');
    await view(page).getByRole('button', { name: '戻る' }).click();
    await expect.poll(async () => ids((await savedTab(page)).todo)).toEqual(['p1 c3 c1 c2✓', 'p3']);   // 未完了の子の一番下
    // 実行済みの子（小）を削除してから親（牛乳）を削除：小は親の項目として、実行済みのまま戻る
    await remove(page, '小');
    await remove(page, '牛乳');
    await openRemoved(page);
    expect(await entries(page)).toEqual([
      '牛乳｜未完了・あと24時間0分で完全に削除｜元に戻す｜高脂肪｜未完了｜低脂肪｜未完了',
      '小｜実行済み・あと24時間0分で完全に削除｜元に戻す',
    ]);
    await restore(page, '小');
    await expect.poll(async () => { const t = await savedTab(page); return [ids(t.todo), ids(t.done)]; }).toEqual([['p3'], ['c2', 'd1 d1c✓', 'd2']]);
    expect(await entries(page)).toEqual(['牛乳｜未完了・あと24時間0分で完全に削除｜元に戻す｜高脂肪｜未完了｜低脂肪｜未完了']);
    // 親を戻すと子も一緒に戻る
    await restore(page, '牛乳');
    await expect.poll(async () => ids((await savedTab(page)).todo)).toEqual(['p3', 'p1 c3 c1']);
  });

  test('24時間たった項目は、アプリを開いたとき・削除済みの一覧を開いたときに完全に消える', async ({ page }) => {
    await page.clock.setFixedTime(T(10));
    await seed(page);
    await remove(page, '卵');
    await page.clock.setFixedTime(T(11));
    await remove(page, 'パン');
    await expect.poll(async () => (await savedTab(page)).removed.length).toBe(2);
    await page.clock.setFixedTime(T(34));           // 卵から24時間
    await page.reload();
    await expect(activeTab(page)).toHaveText(/買い物/);
    await expect.poll(async () => (await savedTab(page)).removed.map((r: { item: { id: string } }) => r.item.id)).toEqual(['p3']);
    await page.clock.setFixedTime(T(35));           // パンから24時間
    await openRemoved(page);
    await expect(view(page).getByText('削除済みの項目はありません')).toBeVisible();
    await expect.poll(async () => (await savedTab(page)).removed).toEqual([]);
  });

  test('タブをゴミ箱から戻すと削除済みも戻る。バックアップに含まれ、削除済みのない古いバックアップも読み込める', async ({ page }) => {
    await page.clock.setFixedTime(T(10));
    await seed(page);
    await remove(page, '卵');
    await expect.poll(async () => (await savedTab(page)).removed.length).toBe(1);
    await menuItem(page, 'このタブを削除');
    await expect(page.getByRole('tab', { name: /買い物/ })).toHaveCount(0);
    await menuItem(page, 'ゴミ箱');
    await page.getByRole('dialog', { name: 'メニュー' }).getByRole('button', { name: '元に戻す' }).click();
    await page.goBack();
    await expect(page.getByRole('dialog', { name: 'メニュー' })).toHaveCount(0);
    await page.getByRole('tab', { name: /買い物/ }).click();
    await openRemoved(page);
    expect(await entries(page)).toEqual(['卵｜未完了・あと24時間0分で完全に削除｜元に戻す']);
    await view(page).getByRole('button', { name: '戻る' }).click();

    await menuItem(page, 'バックアップ');
    const sheet = page.getByRole('dialog', { name: 'メニュー' });
    const [download] = await Promise.all([page.waitForEvent('download'), sheet.getByRole('button', { name: 'エクスポート' }).click()]);
    const json = await new Promise<string>((resolve, reject) => {
      download.createReadStream().then(stream => { let s = ''; stream.setEncoding('utf8'); stream.on('data', c => s += c); stream.on('end', () => resolve(s)); stream.on('error', reject); }, reject);
    });
    const saved = JSON.parse(json);
    const list = saved.data.tabs.find((t: { id: string }) => t.id === 'L');
    expect(list.removed).toEqual([{ item: P('p2', '卵'), deletedAt: T(10).getTime(), parentId: null }]);
    const pick = async (data: unknown) => {
      await menuItem(page, 'バックアップ');
      const [chooser] = await Promise.all([page.waitForEvent('filechooser'), sheet.getByRole('button', { name: 'インポート' }).click()]);
      await chooser.setFiles({ name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(data)) });
      await page.getByRole('dialog', { name: 'データを置き換えますか？' }).getByRole('button', { name: '置き換える' }).click();
      await expect(page.getByRole('status').filter({ hasText: 'インポートしました' })).toBeVisible();
    };
    // 削除済みの情報がない古いバックアップ
    const { removed: _removed, ...oldList } = list;
    await pick({ ...saved, data: { ...saved.data, activeId: 'L', tabs: saved.data.tabs.map((t: { id: string }) => t.id === 'L' ? oldList : t) } });
    await expect(activeTab(page)).toHaveText(/買い物/);
    await expect(page.locator(':is(.todo-card, .done-card) .text', { hasText: /^パン$/ })).toBeVisible();
    await openRemoved(page);
    await expect(view(page).getByText('削除済みの項目はありません')).toBeVisible();
    await view(page).getByRole('button', { name: '戻る' }).click();
    await pick({ ...saved, data: { ...saved.data, activeId: 'L' } });
    await openRemoved(page);
    expect(await entries(page)).toEqual(['卵｜未完了・あと24時間0分で完全に削除｜元に戻す']);
  });

  const shown = (page: Page) => page.locator('.page .card .row .text').allInnerTexts();
  const state = async (page: Page) => { const t = await savedTab(page); return [ids(t.todo), ids(t.done)]; };
  const check = (page: Page, name: string) => page.locator('.page').getByRole('checkbox', { name, exact: true }).tap();

  test('チェック済みのまとまり：今の順で一番下に出す。親をチェックすると子と一緒に一番下へ、外すとチェックしていない項目の一番下へ。＋・貼り付けはその上に追加', async ({ page }) => {
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    await seed(page);
    expect(await shown(page)).toEqual(['牛乳', '卵', 'パン', '米', '塩']);
    await expect(page.locator('.page')).not.toContainText('実行済み');
    // 子：チェックすると親の中の一番下、外すとチェックしていない子の一番下（今までどおり）
    await fold(page, '牛乳').tap();
    await check(page, '低脂肪');
    await expect.poll(() => state(page)).toEqual([['p1 c2✓ c1✓', 'p2', 'p3'], ['d1 d1c✓', 'd2']]);
    await check(page, '小');
    await expect.poll(() => state(page)).toEqual([['p1 c2 c1✓', 'p2', 'p3'], ['d1 d1c✓', 'd2']]);
    // 親：チェックを一瞬見せてから、子と一緒にチェック済みの一番下へ
    await check(page, '牛乳');
    await expect(page.locator('.todo-card .row.checking').first()).toBeVisible();
    await expect.poll(() => state(page)).toEqual([['p2', 'p3'], ['d1 d1c✓', 'd2', 'p1 c2✓ c1✓']]);
    expect(await shown(page)).toEqual(['卵', 'パン', '米', '塩', '牛乳', '小', '低脂肪']);
    // 外す：チェック済みの子を押すと、親ごとチェックしていない項目の一番下へ。親でも同じ
    await check(page, '低脂肪');
    await expect.poll(() => state(page)).toEqual([['p2', 'p3', 'p1 c2 c1'], ['d1 d1c✓', 'd2']]);
    await check(page, '米');
    await expect.poll(() => state(page)).toEqual([['p2', 'p3', 'p1 c2 c1', 'd1 d1c'], ['d2']]);
    // ＋ と貼り付け
    await page.getByRole('button', { name: '項目を追加' }).tap();
    await expect(page.getByRole('textbox', { name: '項目' })).toBeFocused();
    await page.keyboard.type('新しい');
    await page.locator('.blank').tap();
    await page.evaluate(() => navigator.clipboard.writeText('・貼り付け'));
    await menuItem(page, '貼り付けて追加');
    await page.getByRole('button', { name: '追加', exact: true }).tap();
    await expect(page.locator('.todo-card .row .text').last()).toHaveText('貼り付け');
    expect((await shown(page)).slice(-4)).toEqual(['米', '新しい', '貼り付け', '塩']);
    await page.reload();
    await expect.poll(async () => (await shown(page)).slice(-4)).toEqual(['米', '新しい', '貼り付け', '塩']);
  });

  test('チェック済みがたくさんあっても、一番下までスクロールして ＋ を押すと、追加した項目が見える位置に出る', async ({ page }) => {
    await seed(page, { ...seedTab(), done: Array.from({ length: 40 }, (_, i) => P(`x${i}`, `済み${i}`, [], true)) });
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await page.getByRole('button', { name: '項目を追加' }).tap();
    const box = page.getByRole('textbox', { name: '項目' });
    await expect(box).toBeFocused();
    await expect(box).toBeInViewport({ ratio: 1 });
    const top = (await box.boundingBox())!.y, bar = (await page.locator('.tabbar-wrap').boundingBox())!;
    expect(top).toBeGreaterThanOrEqual(bar.y + bar.height);
  });

  test('ドラッグ：チェックしていない項目どうし・チェック済みどうしで並べ替え、まとまりはまたがない', async ({ page }) => {
    await seed(page, { ...seedTab(), done: [...seedTab().done, P('d3', '酢', [], true)] });
    const drag = async (id: string, to: number) => {
      const h = (await page.locator(`.row[data-id="${id}"] .handle`).boundingBox())!, x = h.x + h.width / 2, y = h.y + h.height / 2;
      const session = await page.context().newCDPSession(page);
      await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
      await page.waitForTimeout(600);
      for (let i = 1; i <= 10; i++) await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y + (to - y) * i / 10 }] });
      await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await session.detach();
    };
    const bottom = async () => { const b = (await page.locator('.done-card').boundingBox())!; return b.y + b.height - 4; };
    await drag('p1', await bottom()); // 一番下まで動かしても、チェックしていない項目の一番下で止まる
    await expect.poll(() => state(page)).toEqual([['p2', 'p3', 'p1 c1 c2✓'], ['d1 d1c✓', 'd2', 'd3']]);
    await drag('d3', (await page.locator('.todo-card').boundingBox())!.y + 4);
    await expect.poll(() => state(page)).toEqual([['p2', 'p3', 'p1 c1 c2✓'], ['d3', 'd1 d1c✓', 'd2']]);
    await drag('d1', await bottom());
    await expect.poll(() => state(page)).toEqual([['p2', 'p3', 'p1 c1 c2✓'], ['d3', 'd2', 'd1 d1c✓']]);
  });

  test('「チェック済みの子項目を削除」は、チェック済みの子があるチェックしていない親だけ。⋮ の「チェック済みを削除」は、チェック済みの親と子だけを消す。どちらも元に戻せる', async ({ page }) => {
    await seed(page, { ...seedTab(), todo: [P('p1', '牛乳', [C('c1', '低脂肪'), C('c2', '小', true), C('c3', '大', true)]), P('p2', '卵', [C('e1', '赤玉', true)]), P('p3', 'パン', [C('b1', '食パン')]), P('p4', '茶')] });
    const items = page.getByRole('menuitem');
    const menu = async (text: string) => { await longPress(page, `.page .card .text:text-is("${text}")`); await expect(items.first()).toBeVisible(); return items.allInnerTexts(); };
    const close = async () => { await page.goBack(); await expect(items).toHaveCount(0); };
    expect(await menu('パン')).toEqual(['インデント', '削除']); await close();
    expect(await menu('茶')).toEqual(['インデント', '削除']); await close();
    expect(await menu('米')).toEqual(['削除']); await close();
    await fold(page, '牛乳').tap();
    expect(await menu('小')).toEqual(['インデント解除', '削除']); await close();
    expect(await menu('牛乳')).toEqual(['インデント', 'チェック済みの子項目を削除', '削除']);
    const color = (name: string) => page.getByRole('menuitem', { name, exact: true }).evaluate(e => getComputedStyle(e).color);
    expect(await color('チェック済みの子項目を削除')).toBe(await color('削除'));
    await page.getByRole('menuitem', { name: 'チェック済みの子項目を削除' }).tap();
    await expect.poll(() => state(page)).toEqual([['p1 c1', 'p2 e1✓', 'p3 b1', 'p4'], ['d1 d1c✓', 'd2']]);
    // ⋮ メニュー：並びと、消えるもの
    await page.getByRole('button', { name: 'メニュー', exact: true }).click();
    const sheet = page.getByRole('dialog', { name: 'メニュー' }), names = async () => (await sheet.getByRole('button').allInnerTexts()).filter(t => /貼り付けて|削除/.test(t)).map(t => t.trim());
    expect(await names()).toEqual(['貼り付けて追加', '削除済みを表示', 'チェック済みを削除', 'このタブを削除']);
    await sheet.getByRole('button', { name: 'チェック済みを削除' }).click();
    await expect.poll(() => state(page)).toEqual([['p1 c1', 'p2 e1✓', 'p3 b1', 'p4'], []]);
    await expect(page.locator('.done-card')).toHaveCount(0);
    await page.getByRole('button', { name: 'メニュー', exact: true }).click();
    expect(await names()).toEqual(['貼り付けて追加', '削除済みを表示', 'このタブを削除']);
    await page.goBack();
    await openRemoved(page);
    expect((await entries(page)).map(t => t.split('｜')[0])).toEqual(['米', '塩', '小', '大']);
    for (const t of ['小', '大', '塩', '米']) await restore(page, t);
    await expect.poll(() => state(page)).toEqual([['p1 c1 c2✓ c3✓', 'p2 e1✓', 'p3 b1', 'p4'], ['d1 d1c✓', 'd2']]);
  });

  for (const width of [320, 390, 412]) test(`幅 ${width}px：チェック済みのまとまりと長押しメニューが崩れない`, async ({ page }) => {
    await page.setViewportSize({ width, height: 700 });
    const long = 'とても長い名前の項目をここに書いて折り返しを確かめるためのテキストです';
    await seed(page, { ...seedTab(), todo: [P('p1', long, [C('c1', '低脂肪'), C('c2', long, true)]), P('p2', '卵')], done: [P('d1', long, [C('d1c', '5kg', true)], true), P('d2', '塩', [], true)] });
    await fold(page, long).first().tap();
    const cards = await page.locator('.page .card').evaluateAll(els => els.map(e => { const r = e.getBoundingClientRect(); return [r.left, r.right, r.top, r.bottom]; }));
    expect(cards).toHaveLength(2);
    expect(cards[1].slice(0, 2)).toEqual(cards[0].slice(0, 2));
    expect(cards[1][2]).toBeGreaterThan(cards[0][3]);
    const rights = await page.locator('.page .card .handle').evaluateAll(els => els.map(e => Math.round(e.getBoundingClientRect().right)));
    expect(new Set(rights).size).toBe(1);
    if (process.env.TECHO_SHOT) await page.screenshot({ path: `.cache/shots/list-${width}.png` });
    await longPress(page, '.page .row[data-id="p1"] .text');
    await expect(page.getByRole('menuitem')).toHaveCount(3);
    await page.waitForFunction(() => document.getAnimations().length === 0);
    for (const b of await page.getByRole('menuitem').all()) {
      const r = (await b.boundingBox())!;
      expect(r.x).toBeGreaterThanOrEqual(0);
      expect(r.x + r.width).toBeLessThanOrEqual(width);
      expect(r.height).toBeLessThan(60); // 1行に収まる
      expect(await b.evaluate(e => e.scrollWidth <= e.clientWidth)).toBe(true);
    }
    if (process.env.TECHO_SHOT) await page.screenshot({ path: `.cache/shots/menu-${width}.png` });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  });

  test('メモタブのメニューに「削除済みを表示」はない', async ({ page }) => {
    await open(page);
    await menuItem(page, '新規メモを作成');
    await page.keyboard.press('Enter');
    await page.getByRole('button', { name: 'メニュー', exact: true }).click();
    await expect(page.getByRole('dialog', { name: 'メニュー' })).toBeVisible();
    await expect(page.getByText('削除済みを表示')).toHaveCount(0);
  });

  for (const width of [320, 390, 412]) test(`幅 ${width}px で、削除済みの一覧が崩れず、横スクロールが出ない`, async ({ page }) => {
    await page.setViewportSize({ width, height: 700 });
    await page.clock.setFixedTime(T(10));
    await seed(page, { ...seedTab(), todo: [P('p1', 'とても長い名前の項目をここに書いて折り返しを確かめるためのテキストです', [C('c1', '子の項目もそれなりに長い文字にして折り返しを確かめます')]), P('p2', '卵')] });
    await remove(page, 'とても長い名前の項目をここに書いて折り返しを確かめるためのテキストです');
    await menuItem(page, 'チェック済みを削除');
    await openRemoved(page);
    await expect(view(page).locator('.removed-entry')).toHaveCount(3);
    await page.waitForFunction(() => document.getAnimations().length === 0);
    for (const b of await view(page).getByRole('button', { name: /を元に戻す$/ }).all()) {
      const box = (await b.boundingBox())!;
      expect(box.x + box.width).toBeLessThanOrEqual(width);
      expect(box.height).toBeGreaterThanOrEqual(32);
    }
    // 長い文字は省略せずに折り返し、ボタンと重ならない
    const [text, button] = await Promise.all([view(page).locator('.removed-entry').last().locator('.removed-text').first().boundingBox(), view(page).getByRole('button', { name: /を元に戻す$/ }).last().boundingBox()]);
    expect(text!.height).toBeGreaterThan(30);
    expect(await view(page).locator('.removed-entry').last().locator('.removed-text').first().evaluate(el => el.scrollWidth <= el.clientWidth + 0.5)).toBe(true);
    expect(button).not.toBeNull();
    const overlap = await view(page).locator('.removed-row').evaluateAll(rows => rows.every(r => {
      const t = r.querySelector('.trash-info')!.getBoundingClientRect(), b = r.querySelector('button')!.getBoundingClientRect();
      return t.right <= b.left + 0.5;
    }));
    expect(overlap).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
});

/* ---------- メニューのカード（⋮ のすぐ下。2026-12-19） ---------- */
test.describe('メニューのカード', () => {
  test.beforeEach(async ({ page }) => { await page.clock.setFixedTime(new Date('2026-12-13T10:00:00+09:00')); });
  const menuButton = (page: Page) => page.getByRole('button', { name: 'メニュー', exact: true });
  const card = (page: Page) => page.getByRole('dialog', { name: 'メニュー' });
  const COMMON = ['新規メモを作成', '新規リストを作成', 'タブの並び替え', '初めに開くタブを選ぶ', 'ゴミ箱', 'バックアップ'];
  const SCHED = ['予定タイトル一覧', '経過時間タイトル一覧', 'プリセット管理'];
  const FOOTER = ['更新履歴', '最新版に更新'];
  const settle = (page: Page) => page.waitForFunction(() => !!document.querySelector('.menu-layer.show') && document.getAnimations().length === 0);
  const openCard = async (page: Page) => { await menuButton(page).click(); await settle(page); };
  const closeCard = async (page: Page) => { await page.goBack(); await expect(card(page)).toHaveCount(0); };
  /** カードの項目（境界線は「—」）。灰色で押せない項目がないことも確かめる。 */
  const parts = async (page: Page) => {
    await expect(card(page).locator('button:disabled')).toHaveCount(0);
    return card(page).locator('.sheet-item, .menu-line, .update-button').evaluateAll(els => els.map(e => e.tagName === 'HR' ? '—' : e.textContent));
  };
  const check = async (page: Page, own: string[], danger: string[] = []) => {
    await openCard(page);
    expect(await parts(page)).toEqual([...own, '—', ...COMMON, ...FOOTER]);
    await expect(card(page).locator('.sheet-item.danger')).toHaveText(danger);
    await closeCard(page);
  };

  test('⋮ のすぐ下に右端をそろえて出る。外のタップ・戻る操作で閉じる', async ({ page }) => {
    await open(page);
    await openCard(page);
    const button = (await menuButton(page).boundingBox())!, box = (await card(page).boundingBox())!, width = page.viewportSize()!.width;
    expect(box.y).toBeGreaterThanOrEqual(button.y + button.height - 1);
    expect(box.y - (button.y + button.height)).toBeLessThanOrEqual(12);
    expect(width - (box.x + box.width)).toBeLessThanOrEqual(12);
    expect(box.width).toBeLessThanOrEqual(300);
    await page.mouse.click(20, box.y + 200);
    await expect(card(page)).toHaveCount(0);
    await openCard(page);
    await closeCard(page);
    await expect(activeTab(page)).toHaveText('カレンダー');
    // 動きを減らす設定では動かさない
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await menuButton(page).click();
    expect(await page.locator('.menu-card').evaluate(el => getComputedStyle(el).transitionDuration)).toBe('0s');
  });

  test('タブ・画面ごとの項目が一番上に出て、境界線の下にアプリ全体の項目が出る。使えない項目は出さない', async ({ page }) => {
    await open(page);
    await check(page, [...SCHED, 'カウントダウン']);
    await page.getByRole('tab', { name: '予定一覧' }).click();
    await check(page, SCHED);
    await page.locator('.ten-day-row.is-today button').click();
    const day = [...SCHED, 'AI確認用コピー', 'この日の予定を全削除'];
    await check(page, day, ['この日の予定を全削除']);
    await page.getByLabel('日付タイトル').fill('旅行');
    await page.locator('.page .day-head').click();
    await page.getByRole('tab', { name: '今日の予定' }).click();
    await check(page, day, ['この日の予定を全削除']);
    await page.getByRole('tab', { name: '毎日' }).click();
    await check(page, ['毎日の編集']);
    await page.getByRole('tab', { name: '定期' }).click();
    await check(page, ['定期の編集']);
    await page.getByRole('tab', { name: '現金管理' }).click();
    await check(page, ['前月以前の記録', '最初の残高を変更']);
    await page.getByRole('tab', { name: '残高確認' }).click();
    await check(page, ['前月以前の記録', '口座と最初の残高', '定期引き落とし']);
    // 過去の月がなくても押せて、「ありません」と出る
    for (const name of ['現金管理', '残高確認']) {
      await page.getByRole('tab', { name }).click();
      await menuItem(page, '前月以前の記録');
      await expect(page.getByRole('dialog', { name: '前月以前' }).getByText('前月以前の記録はありません')).toBeVisible();
      await expect(card(page)).toHaveCount(0);
      await page.goBack();
      await expect(page.getByRole('dialog', { name: '前月以前' })).toHaveCount(0);
    }
    await expect(page.locator('.titlebar button')).toHaveCount(0); // ペンのボタンはない
    await menuItem(page, '新規メモを作成');
    await expect(page.getByRole('textbox', { name: 'タイトル' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('.titlebar h1')).toHaveText('新しいメモ');
    await expect(page.locator('.memo-text')).toBeVisible();
    await check(page, ['このタブを削除'], ['このタブを削除']);
    await menuItem(page, '新規リストを作成');
    await page.keyboard.press('Enter');
    await expect(page.locator('.titlebar h1')).toHaveText('新しいリスト');
    await check(page, ['貼り付けて追加', '削除済みを表示', 'このタブを削除'], ['このタブを削除']);
    await menuItem(page, 'このタブを削除');
    expect(await tabNames(page)).not.toContain('新しいリスト');
  });

  test('全画面の画面では、その画面の項目とカードの一番下だけを出す（境界線も出さない）', async ({ page }) => {
    await open(page);
    const only = async (expected: string[]) => { await openCard(page); expect(await parts(page)).toEqual(expected); await closeCard(page); };
    for (const [tab, item, title] of [['毎日', '毎日の編集', '毎日の編集'], ['定期', '定期の編集', '定期の編集'], ['カレンダー', '予定タイトル一覧', '予定タイトル一覧'], ['カレンダー', '経過時間タイトル一覧', '経過時間タイトル一覧'], ['カレンダー', 'プリセット管理', 'プリセット管理']]) {
      await page.getByRole('tab', { name: tab }).click();
      await menuItem(page, item);
      await expect(page.getByRole('dialog', { name: title })).toBeVisible();
      await only(FOOTER);
      await page.goBack();
      await expect(page.getByRole('dialog', { name: title })).toHaveCount(0);
    }
    await menuItem(page, '新規リストを作成');
    await page.keyboard.press('Enter');
    await menuItem(page, '削除済みを表示');
    await expect(page.getByRole('dialog', { name: '削除済み' })).toBeVisible();
    await only(FOOTER);
    await page.goBack();
    // プリセット編集画面
    await page.getByRole('tab', { name: 'カレンダー' }).click();
    await page.getByRole('button', { name: '2026-12-13 今日' }).click();
    await page.getByRole('button', { name: '時刻を追加' }).click();
    await page.getByLabel('時刻', { exact: true }).fill('08:00');
    await page.getByRole('combobox', { name: 'タイトル選択' }).selectOption({ label: '起床' });
    await page.getByRole('button', { name: '決定' }).click();
    await menuItem(page, 'プリセット管理');
    await page.getByRole('dialog', { name: 'プリセット管理' }).getByRole('button', { name: 'プリセット作成' }).click();
    await page.getByLabel('プリセット名').fill('朝');
    await page.getByRole('dialog', { name: 'プリセット作成' }).getByRole('button', { name: '保存' }).click();
    await menuItem(page, 'プリセット管理');
    await page.getByRole('dialog', { name: 'プリセット管理' }).getByRole('button', { name: 'プリセットの編集' }).click();
    await page.locator('.preset-manage-row .option-row').click();
    await only(['名前の変更', 'このプリセットを削除', ...FOOTER]);
  });

  test('「更新履歴」は「最新版に更新」の左に同じ形で並び、押すとメニューが閉じて更新履歴が開く', async ({ page }) => {
    await open(page);
    await openCard(page);
    const history = card(page).getByRole('button', { name: '更新履歴' }), update = card(page).getByRole('button', { name: '最新版に更新' });
    const [a, b, version, credit] = await Promise.all([history, update, card(page).locator('.update-version'), card(page).locator('.weather-credit')].map(async l => (await l.boundingBox())!));
    expect(a.x + a.width).toBeLessThanOrEqual(b.x);
    expect([a.y, a.height]).toEqual([b.y, b.height]);
    expect(Math.abs(a.width - b.width)).toBeLessThanOrEqual(1);
    expect(version.y).toBeGreaterThanOrEqual(a.y + a.height);
    expect(credit.y).toBeGreaterThanOrEqual(version.y + version.height);
    await history.click();
    await expect(card(page)).toHaveCount(0);
    await expect(page.getByRole('dialog', { name: '更新履歴' })).toBeVisible();
  });

  test('「タブの並び替え」「ゴミ箱」「バックアップ」はカードの中で切り替わり、‹ でメニューに戻る', async ({ page }) => {
    await open(page);
    await openCard(page);
    const box = (await card(page).boundingBox())!;
    for (const [name, content] of [['タブの並び替え', '.reorder-row'], ['初めに開くタブを選ぶ', '.start-tab'], ['ゴミ箱', '.sheet-empty'], ['バックアップ', '.sheet-note']]) {
      await card(page).getByRole('button', { name }).click();
      await expect(card(page).locator('.sheet-title')).toHaveText(name);
      await expect(card(page).locator(content).first()).toBeVisible();
      const now = (await card(page).boundingBox())!;
      expect([now.x, now.y, now.width]).toEqual([box.x, box.y, box.width]);
      await card(page).getByRole('button', { name: 'メニューに戻る' }).click();
      await expect(card(page).getByRole('button', { name: '新規メモを作成' })).toBeVisible();
    }
    await closeCard(page);
  });

  for (const width of [320, 390, 412]) test(`幅 ${width}px：はみ出さず崩れない。高さが足りないときは項目だけがスクロールし、一番下は常に見える。スクロールしながら並び替えできる`, async ({ page }) => {
    await page.setViewportSize({ width, height: 700 });
    await open(page);
    await page.getByRole('button', { name: '2026-12-13 今日' }).click();
    const inside = () => card(page).evaluate(el => {
      const r = el.getBoundingClientRect();
      return document.documentElement.scrollWidth <= innerWidth && r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight &&
        [...el.querySelectorAll<HTMLElement>('*')].every(e => { const b = e.getBoundingClientRect(); return b.left >= r.left - 0.5 && b.right <= r.right + 0.5; }) &&
        [...el.querySelectorAll<HTMLElement>('button, .sheet-scroll')].every(e => e.scrollWidth <= e.clientWidth);
    });
    await openCard(page);
    expect((await card(page).boundingBox())!.width).toBeCloseTo(Math.min(width * 0.8, 300), 0);
    expect(await inside()).toBe(true);
    await closeCard(page);
    // 高さが足りないとき
    await page.setViewportSize({ width, height: 400 });
    await openCard(page);
    const scroll = card(page).locator('.sheet-scroll');
    expect(await scroll.evaluate(el => el.scrollHeight > el.clientHeight)).toBe(true);
    const footer = card(page).locator('.update-footer'), before = await footer.boundingBox();
    await expect(footer).toBeInViewport({ ratio: 1 });
    await scroll.evaluate(el => { el.scrollTop = el.scrollHeight; });
    await expect(card(page).getByRole('button', { name: 'バックアップ' })).toBeInViewport({ ratio: 1 });
    expect(await footer.boundingBox()).toEqual(before);
    await expect(footer).toBeInViewport({ ratio: 1 });
    expect(await inside()).toBe(true);
    // 並び替え：一番上のタブを下の端まで動かすと、スクロールして一番下まで動かせる
    await card(page).getByRole('button', { name: 'タブの並び替え' }).click();
    await page.setViewportSize({ width, height: 320 });
    expect(await scroll.evaluate(el => el.scrollHeight > el.clientHeight)).toBe(true);
    const names = await card(page).locator('.reorder-row .name').allInnerTexts();
    const handle = (await card(page).locator('.handle').first().boundingBox())!, area = (await scroll.boundingBox())!;
    const x = handle.x + handle.width / 2;
    await page.mouse.move(x, handle.y + handle.height / 2);
    await page.mouse.down();
    await page.mouse.move(x, area.y + area.height - 4, { steps: 8 });
    await expect.poll(() => scroll.evaluate(el => el.scrollTop + el.clientHeight >= el.scrollHeight - 1)).toBe(true);
    await page.mouse.up();
    await expect(card(page).locator('.reorder-row .name')).toHaveText([...names.slice(1), names[0]]);
    expect(await inside()).toBe(true);
    await card(page).getByRole('button', { name: 'メニューに戻る' }).click();
    await card(page).getByRole('button', { name: 'バックアップ' }).click();
    expect(await inside()).toBe(true);
  });
});

/* ---------- 時刻の行全体をタップして修正（2026-12-19） ---------- */
test.describe('時刻の行のタップ', () => {
  const E = (id: string, time: string, freeTitle: string, elapsedTitle = '') => ({ id, time, nextDay: false, freeTitle, titleId: null, elapsedTitle, elapsedTitleId: null });
  const HOURS = Array.from({ length: 16 }, (_, i) => E(`h${i}`, `${String(i + 6).padStart(2, '0')}:00`, i === 1 ? '' : i ? `予定${i}` : '起床', i ? '' : '準備'));
  /** 今日（2026-12-19 06:00）に時刻を16件入れて、「今日の予定」タブを開く。 */
  async function seed(page: Page) {
    await page.clock.setFixedTime(new Date('2026-12-19T06:00:00+09:00'));
    await open(page);
    await page.getByRole('tab', { name: '毎日' }).click();
    await expect.poll(() => savedActive(page)).toBe('daily');
    const data = await savedData(page);
    data.days['2026-12-19'] = { title: '', entries: HOURS };
    data.presets = [{ id: 'p', name: '朝', entries: HOURS.slice(0, 2).map(({ id: _id, ...e }) => e) }];
    data.activeId = 'today';
    await page.evaluate(async value => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => { const r = indexedDB.open('techo-v1', 1); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
      await new Promise<void>((resolve, reject) => { const tx = db.transaction('app', 'readwrite'); tx.objectStore('app').put(value, 'data'); tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); });
      db.close();
    }, data);
    await page.reload();
    await expect(page.locator('.page .time-row')).toHaveCount(16);
  }
  const card = (page: Page) => page.getByRole('dialog', { name: '時刻の修正' });
  const settle = (page: Page) => page.waitForFunction(() => document.getAnimations().length === 0);
  /** 1行目（06:00 起床）の、数字・タイトル・右端の空いているところ・「▶」の列の位置。 */
  async function points(page: Page, root: string) {
    await settle(page);
    const row = page.locator(`${root} .time-row`).first();
    await row.scrollIntoViewIfNeeded();
    const [r, time, title, slot] = (await Promise.all([row, row.locator('.entry-time'), row.locator('.entry-title'), row.locator('.current-slot')].map(l => l.boundingBox()))).map(b => b!);
    const y = r.y + r.height / 2;
    return { on: [[time.x + 15, y], [title.x + 10, y], [r.x + r.width - 3, y], [r.x + r.width - 3, r.y + 3], [time.x + 2, r.y + r.height - 4]], slot: [slot.x + 8, y] };
  }
  async function checkRow(page: Page, root: string) {
    const { on, slot } = await points(page, root);
    for (const [x, y] of on) {
      await page.touchscreen.tap(x, y);
      await expect(card(page)).toBeVisible();
      await expect(card(page).getByLabel('時刻', { exact: true })).toHaveValue('06:00');
      await card(page).getByRole('button', { name: 'キャンセル' }).click();
      await expect(card(page)).toHaveCount(0);
    }
    await page.touchscreen.tap(slot[0], slot[1]);
    await page.waitForTimeout(300);
    await expect(page.locator('dialog[open]')).toHaveCount(0);
  }

  for (const width of [320, 390, 412]) test(`幅 ${width}px：数字・タイトル・右端のどこを押しても修正カードが開き、「▶」の列では開かない（今日の予定・カレンダー・予定一覧・プリセット編集画面）`, async ({ page }) => {
    await page.setViewportSize({ width, height: 700 });
    await seed(page);
    await expect(page.locator('.page .time-row').first().locator('.current-icon')).toHaveText('▶');
    await checkRow(page, '.page');
    // 読み上げ用の名前にタイトルも入る（タイトルがなければ時刻だけ）
    await expect(page.locator('.page').getByRole('button', { name: '06:00 起床を修正', exact: true })).toBeVisible();
    await expect(page.locator('.page').getByRole('button', { name: '07:00を修正', exact: true })).toBeVisible();
    // 見た目：行の高さ・文字の位置は、以前のまま
    const look = await page.locator('.page .time-row').first().evaluate(el => {
      const r = el.getBoundingClientRect(), b = el.querySelector('.entry-content')!.getBoundingClientRect(), t = el.querySelector('.entry-title')!.getBoundingClientRect(), s = getComputedStyle(el.querySelector('.entry-title')!);
      return { height: r.height, title: t.left - r.left, right: r.right - b.right, size: s.fontSize, weight: s.fontWeight };
    });
    expect(look).toEqual({ height: 57, title: 22 + 14 * 6.5 + 10, right: 0, size: '14px', weight: '600' });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    // 経過時間の行は、今までどおり経過時間タイトルのカード
    await page.locator('.page .elapsed-content').first().tap();
    await expect(page.getByRole('dialog', { name: '経過時間タイトル' })).toBeVisible();
    await page.goBack();
    await expect(page.locator('dialog[open]')).toHaveCount(0);
    await page.getByRole('tab', { name: 'カレンダー' }).click();
    await page.getByRole('button', { name: /^2026-12-19/ }).click();
    await checkRow(page, '.page');
    await page.getByRole('tab', { name: '予定一覧' }).click();
    await page.locator('.ten-day-row.is-today button').click();
    await checkRow(page, '.page');
    await menuItem(page, 'プリセット管理');
    await page.getByRole('dialog', { name: 'プリセット管理' }).getByRole('button', { name: 'プリセットの編集' }).click();
    await page.getByRole('button', { name: '朝を編集' }).click();
    const preset = page.getByRole('dialog', { name: '朝' });
    await expect(preset.locator('.time-row')).toHaveCount(2);
    await checkRow(page, '.screen[aria-label="朝"]');
    await preset.locator('.entry-title').first().tap();
    await expect(card(page)).toBeVisible();
    await expect(card(page).getByRole('button', { name: /画像追加/ })).toHaveCount(0);
  });

  test('横スワイプ・縦のスクロールでは修正カードが開かない。押している間は、時刻と経過時間の行が同じ見た目になる', async ({ page }) => {
    await seed(page);
    const at = async (n: number) => { await settle(page); const b = (await page.locator('.page .time-row').nth(n).locator('.entry-title').boundingBox())!; return { x: b.x + 60, y: b.y + b.height / 2 }; };
    const none = async () => { await page.waitForTimeout(300); await expect(page.locator('dialog[open]')).toHaveCount(0); };
    // 縦のスクロール（今日の予定タブ）
    await swipe(page, 0, -200, await at(4));
    await none();
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(50);
    await page.evaluate(() => window.scrollTo(0, 0));
    // タブを移るほどではない短い横スワイプ、タブを移る横スワイプ
    await swipe(page, 40, 0, await at(2));
    await none();
    await expect(activeTab(page)).toHaveText(/今日の予定/);
    await swipe(page, 200, 0, await at(2));
    await none();
    await expect(activeTab(page)).toHaveText(/現金管理/);
    // カレンダーから開いた日別画面：縦のスクロール、短い横スワイプ、日付を移る横スワイプ
    await page.getByRole('tab', { name: 'カレンダー' }).click();
    await page.getByRole('button', { name: /^2026-12-19/ }).click();
    await swipe(page, 0, -200, await at(4));
    await none();
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(50);
    await page.evaluate(() => window.scrollTo(0, 0));
    await swipe(page, -30, 0, await at(2));
    await none();
    await expect(page.locator('.page .day-head h1')).toHaveText('12月19日');
    await swipe(page, -200, 0, { ...(await at(2)), x: 300 });
    await none();
    await expect(page.locator('.page .day-head h1')).toHaveText('12月20日');
    await swipe(page, 200);
    await expect(page.locator('.page .day-head h1')).toHaveText('12月19日');
    // 移った後は、ふつうにタップできる
    await page.locator('.page .time-row .entry-title').first().tap();
    await expect(card(page)).toBeVisible();
    await card(page).getByRole('button', { name: 'キャンセル' }).click();
    await expect(card(page)).toHaveCount(0);
    // 押している間の見た目
    const pressed = async (selector: string) => {
      const el = page.locator(selector).first(), b = (await el.boundingBox())!;
      await page.mouse.move(b.x + b.width - 5, b.y + b.height / 2);
      await page.mouse.down();
      const color = await el.evaluate(e => getComputedStyle(e).backgroundColor);
      await page.mouse.move(5, 5);
      await page.mouse.up();
      return color;
    };
    const color = await pressed('.page .entry-content');
    expect(color).not.toBe('rgba(0, 0, 0, 0)');
    expect(await pressed('.page .elapsed-content')).toBe(color);
  });
});

/* ---------- 起動したときに開くタブ（2026-12-19） ---------- */
test.describe('起動したときに開くタブ', () => {
  const E = (time: string, nextDay = false) => ({ id: `${time}${nextDay}`, time, nextDay, freeTitle: '予定', titleId: null, elapsedTitle: '', elapsedTitleId: null });
  const D = '2026-12-19';
  const clock = (page: Page, time: string, date = D) => page.clock.setFixedTime(new Date(`${date}T${time}+09:00`));
  const put = (page: Page, data: unknown) => page.evaluate(async value => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => { const r = indexedDB.open('techo-v1', 1); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
    await new Promise<void>((resolve, reject) => { const tx = db.transaction('app', 'readwrite'); tx.objectStore('app').put(value, 'data'); tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); });
    db.close();
  }, data);
  /** 保存データを書きかえる（開き直すのは launch）。前回のタブは現金管理、自分のメモ「買い物」がある。 */
  async function seed(page: Page, change: (data: any) => void = () => {}) {
    await clock(page, '00:00:00');
    await open(page);
    await page.getByRole('tab', { name: '現金管理' }).click();
    await expect.poll(() => savedActive(page)).toBe('cash');
    const data = await savedData(page);
    data.tabs.push({ id: 'M', type: 'memo', title: '買い物', text: '' });
    change(data);
    await put(page, data);
    return data;
  }
  /** その時刻に起動して、開いたタブの名前を返す。data を渡すと、その保存データから始める。 */
  async function launch(page: Page, time: string, data?: unknown, date = D) {
    if (data) await put(page, data);
    await clock(page, time, date);
    await page.reload();
    await expect(activeTab(page)).toBeVisible();
    return page.evaluate(() => document.querySelector('[role=tab][aria-selected=true] .tab-label')!.textContent);
  }
  const card = (page: Page) => page.getByRole('dialog', { name: 'メニュー' });
  const choices = (page: Page) => card(page).getByRole('radio');
  const checked = (page: Page) => card(page).getByRole('radio', { checked: true });
  const NONE = '選ばない（前回開いていたタブ）';
  const saveStart = (page: Page) => savedData(page).then(d => d.startTab);
  const close = async (page: Page) => { await page.goBack(); await expect(card(page)).toHaveCount(0); };

  test('最初の時刻の90分前から最後の時刻までは、選んだタブに関係なく「今日の予定」から開く。それ以外は選んだタブ、選んでいなければ前回のタブ', async ({ page }) => {
    const data = await seed(page, d => { d.days[D] = { title: '', entries: [E('18:00'), E('09:00')] }; });
    const chosen = { ...data, startTab: 'M' };
    for (const [time, today] of [['07:29:59', false], ['07:30:00', true], ['12:00:00', true], ['18:00:00', true], ['18:01:00', false]] as const) {
      expect([time, await launch(page, time, data)]).toEqual([time, today ? '今日の予定' : '現金管理']);
      expect([time, await launch(page, time, chosen)]).toEqual([time, today ? '今日の予定' : '買い物']);
    }
    // 起動したあとは、自由にほかのタブへ移れる
    await launch(page, '12:00:00', chosen);
    await expect(page.locator('.page .day-head h1')).toHaveText('12月19日');
    await page.getByRole('tab', { name: '毎日' }).click();
    await clock(page, '12:05:00');
    await expect(activeTab(page)).toHaveText(/毎日/);
  });

  test('翌日の印の時刻が最後なら、その日の終わりまで。日付が変わったら新しい今日だけで判断する。時刻がない日は「今日の予定」を開かない', async ({ page }) => {
    const late = await seed(page, d => { d.days[D] = { title: '', entries: [E('22:00'), E('01:00', true)] }; });
    expect(await launch(page, '20:29:00', late)).toBe('現金管理');
    expect(await launch(page, '20:30:00', late)).toBe('今日の予定');
    expect(await launch(page, '23:59:00', late)).toBe('今日の予定');
    expect(await launch(page, '00:30:00', late, '2026-12-20')).toBe('現金管理'); // 前日の予定は見ない
    const titleOnly = { ...late, days: { [D]: { title: '旅行', entries: [] } } };
    expect(await launch(page, '12:00:00', titleOnly)).toBe('現金管理');
    expect(await launch(page, '12:00:00', { ...titleOnly, startTab: 'agenda' })).toBe('予定一覧');
    expect(await launch(page, '12:00:00', { ...titleOnly, days: {} })).toBe('現金管理');
  });

  test('「初めに開くタブを選ぶ」で選んだタブから開く。「選ばない」に戻すと前回のタブ。削除すると「選ばない」扱い、元に戻すとまた選んだタブ', async ({ page }) => {
    await launch(page, '10:00:00', await seed(page, d => { d.days[D] = { title: '旅行', entries: [] }; }));
    await expect(page.getByRole('tab', { name: '今日の予定' })).toBeVisible();
    await menuItem(page, '初めに開くタブを選ぶ');
    await expect(choices(page)).toHaveText([NONE, '予定一覧', 'カレンダー', '毎日', '定期', '現金管理', '残高確認', '交通IC', '残量', '買い物']); // 「今日の予定」は出ない
    await expect(checked(page)).toHaveText([NONE]);
    await choices(page).filter({ hasText: '毎日' }).tap();
    await expect(checked(page)).toHaveText(['毎日']);
    await choices(page).filter({ hasText: '買い物' }).tap();
    await expect(checked(page)).toHaveText(['買い物']);
    await expect(choices(page).locator('span + svg')).toHaveCount(1);
    await expect.poll(() => saveStart(page)).toBe('M');
    await card(page).getByRole('button', { name: 'メニューに戻る' }).click();
    await expect(card(page).getByRole('button', { name: '新規メモを作成' })).toBeVisible();
    await close(page);
    await expect(activeTab(page)).toHaveText('現金管理');        // 選んでも、今開いているタブは変わらない
    expect(await launch(page, '10:00:00')).toBe('買い物');

    // 裏から戻ってきたときは変わらない（予定の時間帯になっていても）
    await page.getByRole('tab', { name: 'カレンダー' }).click();
    await expect.poll(() => savedActive(page)).toBe('calendar');
    await page.getByRole('tab', { name: '今日の予定' }).click();
    await page.locator('.page').getByRole('button', { name: '時刻を追加' }).click();
    const editor = page.locator('dialog[open]');
    await editor.getByLabel('時刻', { exact: true }).fill('15:00');
    await editor.getByLabel('自由入力タイトル').fill('会議');
    await editor.getByRole('button', { name: '決定' }).click();
    await expect(editor).toHaveCount(0);
    await page.getByRole('tab', { name: 'カレンダー' }).click();
    await expect.poll(() => savedActive(page)).toBe('calendar');
    await clock(page, '14:00:00');
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await page.waitForTimeout(300);
    await expect(activeTab(page)).toHaveText('カレンダー');

    // 選んだタブを削除：前回のタブから開き、一覧では「選ばない」にチェック
    await page.getByRole('tab', { name: '買い物' }).click();
    await menuItem(page, 'このタブを削除');
    await expect(page.getByRole('tab', { name: '買い物' })).toHaveCount(0);
    await page.getByRole('tab', { name: '毎日' }).click();
    await expect.poll(() => savedActive(page)).toBe('daily');
    expect(await launch(page, '10:00:00')).toBe('毎日');
    await menuItem(page, '初めに開くタブを選ぶ');
    await expect(checked(page)).toHaveText([NONE]);
    await expect(choices(page).filter({ hasText: '買い物' })).toHaveCount(0);
    await close(page);
    // ゴミ箱から戻す
    await menuItem(page, 'ゴミ箱');
    await card(page).getByRole('button', { name: /元に戻す/ }).click();
    await close(page);
    await expect.poll(async () => (await savedData(page)).trash).toEqual([]);
    expect(await launch(page, '10:00:00')).toBe('買い物');
    // 「選ばない」に戻す
    await menuItem(page, '初めに開くタブを選ぶ');
    await expect(checked(page)).toHaveText(['買い物']);
    await choices(page).filter({ hasText: NONE }).tap();
    await expect(checked(page)).toHaveText([NONE]);
    await close(page);
    await page.getByRole('tab', { name: '定期' }).click();
    await expect.poll(() => savedActive(page)).toBe('recurring');
    expect(await saveStart(page)).toBeUndefined();
    expect(await launch(page, '10:00:00')).toBe('定期');
  });

  test('設定はバックアップに含まれ、設定がない古いバックアップは「選ばない」として読み込む', async ({ page }) => {
    await launch(page, '10:00:00', await seed(page, d => { d.startTab = 'M'; }));
    await menuItem(page, 'バックアップ');
    const download = page.waitForEvent('download');
    await card(page).getByRole('button', { name: 'エクスポート' }).click();
    const chunks: Buffer[] = [];
    for await (const c of await (await download).createReadStream()) chunks.push(c as Buffer);
    const saved = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    expect(saved.data.startTab).toBe('M');
    const load = async (value: unknown) => {
      await page.getByLabel('バックアップのファイル').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(value)) });
      await page.locator('dialog[open]').getByRole('button', { name: '置き換える' }).click();
      await expect(page.locator('dialog[open]')).toHaveCount(0);
    };
    const { startTab: _s, ...old } = saved.data;
    await load({ ...saved, data: { ...old, activeId: 'daily' } });
    await expect.poll(() => saveStart(page)).toBeUndefined();
    expect(await launch(page, '10:00:00')).toBe('毎日');
    await load(saved);
    await expect.poll(() => saveStart(page)).toBe('M');
    expect(await launch(page, '10:00:00')).toBe('買い物');
  });

  for (const width of [320, 390, 412]) test(`幅 ${width}px：「初めに開くタブを選ぶ」の一覧が崩れない`, async ({ page }) => {
    await page.setViewportSize({ width, height: 700 });
    await launch(page, '10:00:00', await seed(page, d => {
      d.tabs.push({ id: 'X', type: 'list', title: 'とても長い名前のリスト'.repeat(4), todo: [], done: [] });
      for (let i = 0; i < 8; i++) d.tabs.push({ id: `n${i}`, type: 'memo', title: `メモ${i}`, text: '' });
      d.startTab = 'X';
    }));
    await menuItem(page, '初めに開くタブを選ぶ');
    await page.waitForFunction(() => !!document.querySelector('.menu-layer.show') && document.getAnimations().length === 0);
    await expect(checked(page)).toHaveCount(1);
    const scroll = card(page).locator('.sheet-scroll');
    const ok = () => card(page).evaluate(el => {
      const r = el.getBoundingClientRect(), rows = [...el.querySelectorAll<HTMLElement>('.start-tab')].map(e => e.getBoundingClientRect());
      return document.documentElement.scrollWidth <= innerWidth && r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight &&
        [...el.querySelectorAll<HTMLElement>('*')].every(e => { const b = e.getBoundingClientRect(); return b.left >= r.left - 0.5 && b.right <= r.right + 0.5; }) &&
        rows.every((b, i) => b.height >= 48 && (!i || b.top >= rows[i - 1].bottom - 0.5));
    });
    expect(await ok()).toBe(true);
    // 一覧だけがスクロールし、一番下まで選べる
    await page.setViewportSize({ width, height: 400 });
    expect(await scroll.evaluate(el => el.scrollHeight > el.clientHeight)).toBe(true);
    await choices(page).last().tap();
    await expect(checked(page)).toHaveText(['メモ7']);
    expect(await ok()).toBe(true);
  });
});

/* ---------- 次の時刻までの残り時間（今日の日別画面のヘッダー。2026-12-20） ---------- */
test.describe('次の時刻までの残り時間', () => {
  const E = (time: string, nextDay = false) => ({ id: `${time}${nextDay}`, time, nextDay, freeTitle: '予定', titleId: null, elapsedTitle: '', elapsedTitleId: null });
  const D = '2026-12-20', NEXT = '2026-12-21';
  const at = (time: string, date = D) => new Date(`${date}T${time}+09:00`);
  const remain = (page: Page) => page.locator('.page .day-remain');
  const heading = (page: Page) => page.locator('.page .day-head h1');
  const settle = (page: Page) => page.waitForFunction(() => document.getAnimations().length === 0);
  /** 今日と翌日の時刻を入れて、time に「今日の予定」タブを開く。 */
  async function seed(page: Page, time: string, entries: object[], next: object[] = [E('12:00')]) {
    await open(page);
    await page.getByRole('tab', { name: '毎日' }).click();
    await expect.poll(() => savedActive(page)).toBe('daily');
    const data = await savedData(page);
    data.days = { [D]: { title: '旅行', entries }, [NEXT]: { title: '', entries: next } };
    data.activeId = 'today';
    await page.evaluate(async value => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => { const r = indexedDB.open('techo-v1', 1); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
      await new Promise<void>((resolve, reject) => { const tx = db.transaction('app', 'readwrite'); tx.objectStore('app').put(value, 'data'); tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); });
      db.close();
    }, data);
    await page.clock.setFixedTime(at(time));
    await page.reload();
    await expect(page.locator('.page .day-detail')).toBeVisible();
  }
  /** アプリに戻ってきたときと同じように、時刻を進めて取り直させる。 */
  async function comeBack(page: Page, time: string, date = D) {
    await page.clock.setFixedTime(at(time, date));
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  }

  test('最初の時刻より前は最初の時刻まで、ちょうどになったら次の時刻まで、最後の時刻を過ぎたら出さない。読み上げ用の名前', async ({ page }) => {
    await page.clock.setFixedTime(at('00:00:00'));
    await seed(page, '07:55:40', [E('10:25'), E('09:00'), E('00:30', true)]);
    for (const [time, text, label] of [
      ['07:55:40', 'あと1:05', '1時間5分'], ['08:59:59', 'あと0:01', '1分'], ['09:00:00', 'あと1:25', '1時間25分'], ['10:00:00', 'あと0:25', '25分'],
      ['10:25:00', 'あと14:05', '14時間5分'], ['12:00:00', 'あと12:30', '12時間30分'], ['23:30:00', 'あと1:00', '1時間'], // 最後は翌日 0:30
    ]) {
      await comeBack(page, time);
      await expect(remain(page)).toHaveText(text);
      await expect(remain(page)).toHaveAccessibleName(`次の予定まで${label}`);
    }
    await comeBack(page, '00:10:00', NEXT);                      // 日付が変わったら、新しい今日の時刻まで
    await expect(heading(page)).toHaveText('12月21日');
    await expect(remain(page)).toHaveText('あと11:50');
    await comeBack(page, '12:00:00', NEXT);
    await expect(remain(page)).toHaveCount(0);
  });

  test('今日の日別画面だけに出す。今日以外の日・時刻がない日には出さない。今日に戻ったときは今の時刻で計算する', async ({ page }) => {
    await page.clock.setFixedTime(at('00:00:00'));
    await seed(page, '08:00:00', [E('09:00')], [E('23:00')]);
    await expect(remain(page)).toHaveText('あと1:00');
    await page.locator('.page').getByRole('button', { name: '翌日', exact: true }).click();
    await expect(heading(page)).toHaveText('12月21日');
    await expect(remain(page)).toHaveCount(0);
    await page.clock.setFixedTime(at('08:20:00'));
    await page.locator('.page').getByRole('button', { name: '今日に戻る' }).click();
    await expect(heading(page)).toHaveText('12月20日');
    await expect(remain(page)).toHaveText('あと0:40', { timeout: 2000 });
    for (const tab of ['カレンダー', '予定一覧']) {
      await page.getByRole('tab', { name: tab }).click();
      await page.locator(tab === 'カレンダー' ? '.page [aria-label^="2026-12-20"]' : '.page .ten-day-row.is-today button').click();
      await expect(heading(page)).toHaveText('12月20日');
      await expect(remain(page)).toHaveText('あと0:40');
      await settle(page);
      await swipe(page, -200);
      await expect(heading(page)).toHaveText('12月21日');
      await expect(remain(page)).toHaveCount(0);
      await swipe(page, 200); await swipe(page, 200);
      await expect(heading(page)).toHaveText('12月19日');
      await expect(remain(page)).toHaveCount(0);
    }
    // 時刻を消すと、出なくなる
    await page.getByRole('tab', { name: '今日の予定' }).click();
    await page.locator('.page .entry-content').click();
    await page.locator('dialog[open]').getByRole('button', { name: '削除' }).click();
    await page.getByRole('dialog', { name: '時刻を削除' }).getByRole('button', { name: '削除' }).click();
    await expect(page.locator('.page .entry-content')).toHaveCount(0);
    await expect(remain(page)).toHaveCount(0);
  });

  test('開いている間は、分が変わるたびに更新する', async ({ page }) => {
    await page.clock.install({ time: at('07:00:00') });
    await seed(page, '07:58:30', [E('08:00'), E('09:30')]);
    await page.clock.install({ time: at('07:58:30') });
    await page.reload();
    await expect(remain(page)).toHaveText('あと0:02');
    await page.clock.runFor(20_000);
    await expect(remain(page)).toHaveText('あと0:02');           // 同じ分の間は変わらない
    await page.clock.runFor(15_000);
    await expect(remain(page)).toHaveText('あと0:01');
    await page.clock.runFor(60_000);
    await expect(remain(page)).toHaveText('あと1:30');
    await page.clock.runFor(60_000);
    await expect(remain(page)).toHaveText('あと1:29');
  });

  for (const width of [320, 390, 412]) test(`幅 ${width}px：日付・天気・残り時間・ボタンが重ならず、日付が切れない。降水確率の文字は残り時間より小さい`, async ({ page }) => {
    await page.setViewportSize({ width, height: 700 });
    await page.route(WEATHER_API, route => fulfillForecast(route, forecast([[D, 95, 100]])));
    await page.clock.setFixedTime(at('00:00:00'));
    await seed(page, '01:01:00', [E('23:59')]);                  // 一番長い形（あと22:58・降水確率100%）
    const check = async (order: string[]) => {
      await expect(remain(page)).toHaveText('あと22:58');
      await settle(page);
      const parts = await page.locator('.page .day-head > *').evaluateAll(els => els.map(e => { const r = e.getBoundingClientRect(); return { name: e.className, left: r.left, right: r.right, middle: (r.top + r.bottom) / 2, fits: e.scrollWidth <= e.clientWidth }; }));
      expect(parts.map(p => order.find(o => p.name.includes(o)))).toEqual(order);
      for (let i = 1; i < parts.length; i++) expect(parts[i].left - parts[i - 1].right).toBeGreaterThanOrEqual(6);
      expect(parts.at(-1)!.right).toBeLessThanOrEqual(width);
      expect(parts.every(p => p.fits)).toBe(true);
      expect(Math.max(...parts.map(p => p.middle)) - Math.min(...parts.map(p => p.middle))).toBeLessThanOrEqual(2); // 1行
      expect(await heading(page).evaluate(el => el.getClientRects().length === 1 && el.scrollWidth <= el.clientWidth)).toBe(true);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    };
    await expect(page.locator('.page .day-weather')).toBeVisible();
    await check(['header-title', 'day-weather', 'day-remain', 'day-jumps']);
    const font = (selector: string) => page.locator(`.page ${selector}`).evaluate(el => { const c = getComputedStyle(el); return [c.color, c.fontSize, c.fontWeight]; });
    const [remainFont, popFont] = [await font('.day-remain'), await font('.weather-part:first-child .weather-pop')];
    expect([popFont[0], popFont[2]]).toEqual([remainFont[0], remainFont[2]]);
    expect(parseFloat(popFont[1])).toBeLessThan(parseFloat(remainFont[1]));
    await page.getByRole('tab', { name: 'カレンダー' }).click();
    await page.locator('.page [aria-label^="2026-12-20"]').click();
    await check(['back-button', 'header-title', 'day-weather', 'day-remain']);
  });

  test('天気がないときは、日付と曜日のすぐ右に出す', async ({ page }) => {
    await page.route(WEATHER_API, route => route.abort());
    await page.clock.setFixedTime(at('00:00:00'));
    await seed(page, '08:00:00', [E('09:00')]);
    await expect(remain(page)).toHaveText('あと1:00');
    await expect(page.locator('.page .day-weather')).toHaveCount(0);
    await expect(page.locator('.page .header-title + .day-remain')).toHaveCount(1);
  });
});

/* ---------- 残高確認（2026-12-20） ---------- */
test.describe('残高確認', () => {
  const at = (date: string) => new Date(`${date}T10:00:00+09:00`);
  const TODAY = '2026-12-15';
  const db = (page: Page, key: string, value?: unknown) => page.evaluate(async ([key, value]) => {
    const idb = await new Promise<IDBDatabase>((resolve, reject) => { const r = indexedDB.open('techo-v1', 1); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
    const result = await new Promise<any>((resolve, reject) => {
      const tx = idb.transaction('app', value === undefined ? 'readonly' : 'readwrite'), store = tx.objectStore('app');
      const req: IDBRequest = value === undefined ? store.get(key as string) : store.put(value, key as string);
      tx.oncomplete = () => resolve(req.result); tx.onerror = () => reject(tx.error);
    });
    idb.close();
    return result;
  }, [key, value] as const);
  const saved = (page: Page) => db(page, 'balance');
  const tab = (page: Page) => page.getByRole('tab', { name: '残高確認' });
  const cards = (page: Page) => page.locator('.page .bal-card');
  const rows = (page: Page, month: string, root = '.page') => page.locator(`${root} .bal-card[data-month="${month}"] .bal-row`).evaluateAll(els => els.map(e => e.getAttribute('aria-label')));
  const closing = (page: Page, month: string, root = '.page') => page.locator(`${root} .bal-card[data-month="${month}"] .bal-closing`);
  const dialog = (page: Page) => page.locator('dialog[open]');
  const cssVar = (page: Page, name: string) => page.evaluate(n => { const el = document.createElement('span'); el.style.color = `var(${n})`; document.body.append(el); const c = getComputedStyle(el).color; el.remove(); return c; }, name);
  const color = (page: Page, selector: string) => page.locator(selector).first().evaluate(el => getComputedStyle(el).color);
  const ok = async (page: Page) => { await dialog(page).getByRole('button', { name: '決定' }).click(); await expect(dialog(page)).toHaveCount(0); };
  const R = (id: string, date: string, kind: 'in' | 'out', amount: number, item = '', account = 'A') => ({ id, date, kind, account, amount, item });
  const M = (id: string, date: string, from: string, to: string, amount: number, item = '') => ({ id, date, kind: 'move', from, to, amount, item });
  const rule = (id: string, day: number, item: string, amount: number, every: 1 | 2, from: string, account = 'A') => ({ id, account, day, item, amount, every, from });
  /** 保存データを入れて、残高確認タブを開く。 */
  async function seed(page: Page, value: object = {}) {
    await page.clock.setFixedTime(at(TODAY));
    await open(page);
    await db(page, 'balance', { version: 2, accounts: [{ id: 'A', name: 'A銀行', start: 100000 }, { id: 'B', name: 'B銀行', start: 50000 }], records: [], rules: [], carry: null, ...value });
    await page.reload();
    await tab(page).click();
    await expect(cards(page).first()).toBeVisible();
  }
  const FULL = {
    records: [R('a', '2026-10-05', 'out', 10000, '修理'), R('b', '2026-12-20', 'in', 30000, '給料'), R('c', '2026-12-10', 'out', 5000, '病院'), R('d', '2026-12-15', 'out', 1000, '本'), R('e', '2027-02-03', 'out', 400000, '旅行')],
    rules: [rule('r1', 31, '家賃', 20000, 1, '2026-11'), rule('r2', 5, '保険', 3000, 2, '2026-10')],
  };

  test('固定タブ（交通ICの左）。口座がないときの案内、口座の登録・変更・削除、入出金と定期引き落としの追加・修正・削除ができ、ほかのデータとは別のキーに保存する', async ({ page }) => {
    const outside: string[] = [];
    page.on('request', r => { const u = new URL(r.url()); if (/^https?:/.test(u.protocol) && u.hostname !== '127.0.0.1' && u.hostname !== 'api.open-meteo.com') outside.push(r.url()); });
    await page.clock.setFixedTime(at(TODAY));
    await open(page);
    expect((await tabNames(page)).at(-3)).toBe('残高確認');
    await page.getByRole('button', { name: 'メニュー', exact: true }).click();
    await expect(page.getByRole('dialog', { name: 'メニュー' }).getByRole('button', { name: '定期引き落とし' })).toHaveCount(0);
    await page.goBack();
    await tab(page).click();
    await expect(page.locator('.titlebar h1')).toHaveText('残高確認');
    await expect(activeTab(page).locator('.badge')).toHaveCount(0);
    await expect(page.getByText('⋮ メニューの『口座と最初の残高』から口座を登録してください')).toBeVisible();
    await expect(cards(page)).toHaveCount(1);
    await expect(cards(page).locator('h2')).toHaveText('2026年12月');
    await expect(closing(page, '2026-12')).toHaveText('12月末の残高0円');

    // 口座がないときは、入出金も定期引き落としも、入力カードを開かずに案内する
    await page.getByRole('button', { name: '入出金を追加' }).tap();
    await expect(dialog(page)).toContainText('先に『口座と最初の残高』から口座を登録してください');
    await page.goBack(); await expect(dialog(page)).toHaveCount(0);
    await menuItem(page, '定期引き落とし');
    await page.getByRole('button', { name: '定期引き落としを追加' }).tap();
    await expect(dialog(page)).toContainText('先に『口座と最初の残高』から口座を登録してください');
    await page.goBack(); await expect(dialog(page)).toHaveCount(0);
    await page.goBack(); await expect(page.locator('.screen')).toHaveCount(0);

    // 口座
    await menuItem(page, '口座と最初の残高');
    const accounts = page.getByRole('dialog', { name: '口座と最初の残高', exact: true });
    for (const [name, amount] of [['A銀行', '100,000'], ['現金', '-500']]) {
      await accounts.getByRole('button', { name: '口座を追加' }).click();
      await expect(dialog(page)).toHaveAccessibleName('口座の追加');
      await expect(dialog(page).getByRole('button', { name: '決定' })).toBeDisabled();
      await dialog(page).getByLabel('口座名').fill(name);
      await dialog(page).getByLabel('最初の残高').fill(amount);
      await expect(dialog(page).getByLabel('最初の残高')).toHaveAttribute('inputmode', 'numeric');
      await ok(page);
    }
    await expect(accounts.locator('.bal-total')).toHaveText('合計99,500円');
    await accounts.getByRole('button', { name: '現金　−500円' }).click();
    await dialog(page).getByLabel('口座名').fill('B銀行');
    await dialog(page).getByLabel('最初の残高').fill('50000');
    await ok(page);
    await expect(accounts.locator('.bal-set-row')).toHaveText(['A銀行100,000円', 'B銀行50,000円']);
    await page.goBack();
    await expect(accounts).toHaveCount(0);
    await expect(page.locator('.page .bal-guide')).toHaveCount(0);
    await expect(closing(page, '2026-12')).toHaveText('12月末の残高150,000円');

    // 入出金（日付は今日、種類は出金が初期値。0円・空欄は決定できない）
    await page.getByRole('button', { name: '入出金を追加' }).tap();
    const card = dialog(page);
    await expect(card).toHaveAccessibleName('入出金の追加');
    await expect(card.getByLabel('日付')).toHaveValue(TODAY);
    await expect(card.getByRole('radio', { name: '出金' })).toHaveAttribute('aria-checked', 'true');
    await expect(card.getByRole('button', { name: '決定' })).toBeDisabled();
    await card.getByLabel('金額').fill('0');
    await expect(card.getByRole('button', { name: '決定' })).toBeDisabled();
    await card.getByLabel('項目').fill('旅行');
    await card.getByLabel('金額').fill('１２，０００');
    await card.getByLabel('日付').fill('2027-02-10');
    await ok(page);
    await expect(cards(page).locator('h2')).toHaveText(['2026年12月', '2027年1月', '2027年2月']); // 間の月も出る
    expect(await rows(page, '2027-02')).toEqual(['2/10　旅行　A銀行　−12,000円']);
    await expect(closing(page, '2027-02')).toHaveText('2月末の残高138,000円');
    await page.getByRole('button', { name: '2/10　旅行' }).tap();
    await expect(dialog(page)).toHaveAccessibleName('入出金の修正');
    await dialog(page).getByRole('radio', { name: '入金' }).click();
    await ok(page);
    await expect(closing(page, '2027-02')).toHaveText('2月末の残高162,000円');

    // 定期引き落とし
    await menuItem(page, '定期引き落とし');
    const rules = page.getByRole('dialog', { name: '定期引き落とし', exact: true });
    await expect(rules).toContainText('右下の＋ボタンで');
    await rules.getByRole('button', { name: '定期引き落としを追加' }).click();
    await expect(dialog(page).getByLabel('開始月')).toHaveValue('2026-12');
    await expect(dialog(page).getByRole('radio', { name: '毎月' })).toHaveAttribute('aria-checked', 'true');
    await dialog(page).getByLabel('引き落とし日').selectOption('31');
    await expect(dialog(page)).toContainText('31日がない月は、その月の末日に引き落とします。');
    await dialog(page).getByLabel('項目').fill('家賃');
    await dialog(page).getByLabel('金額').fill('60000');
    await dialog(page).getByRole('radio', { name: '隔月' }).click();
    await ok(page);
    await expect(rules.locator('.bal-set-row')).toHaveText(['家賃隔月31日・2026年12月から・A銀行60,000円']);
    await page.goBack();
    await expect(rules).toHaveCount(0);
    expect(await rows(page, '2026-12')).toEqual(['12/31　家賃　定期　A銀行　−60,000円']);
    expect(await rows(page, '2027-01')).toEqual([]);
    expect(await rows(page, '2027-02')).toEqual(['2/10　旅行　A銀行　+12,000円', '2/28　家賃　定期　A銀行　−60,000円']);
    // 定期の行を押すと、その登録が開く。削除は確認してから
    await page.getByRole('button', { name: '2/28　家賃' }).tap();
    await expect(dialog(page)).toHaveAccessibleName('定期引き落としの修正');
    await dialog(page).getByRole('button', { name: '削除' }).click();
    await expect(dialog(page)).toContainText('この定期引き落としを削除しますか？');
    await dialog(page).getByRole('button', { name: 'キャンセル' }).click();
    await expect(dialog(page).getByLabel('項目')).toHaveValue('家賃');
    await dialog(page).getByRole('button', { name: '削除' }).click();
    await dialog(page).getByRole('button', { name: '削除' }).click();
    await expect(dialog(page)).toHaveCount(0);
    await page.getByRole('button', { name: '2/10　旅行' }).tap();
    await dialog(page).getByRole('button', { name: '削除' }).click();
    await dialog(page).getByRole('button', { name: '削除' }).click();
    await expect(cards(page)).toHaveCount(1);
    const value = await saved(page);
    expect(value).toMatchObject({ version: 2, records: [], rules: [], carry: null, accounts: [{ name: 'A銀行', start: 100000 }, { name: 'B銀行', start: 50000 }] });
    const data = await savedData(page);
    expect(data).not.toHaveProperty('balance');
    expect(data.cash).toEqual({ start: null, records: [] });      // 現金管理には影響しない
    await page.reload();
    await expect(closing(page, '2026-12')).toHaveText('12月末の残高150,000円');
    expect(outside).toEqual([]);
  });

  test('過去・今日・未来の入出金と定期引き落とし（毎月・隔月・末日）が、正しい月に古い順で並ぶ。印・色・金額の書き方・残高', async ({ page }) => {
    await seed(page, FULL);
    await expect(cards(page).locator('h2')).toHaveText(['2026年12月', '2027年1月', '2027年2月']);
    expect(await rows(page, '2026-12')).toEqual(['12/5　保険　定期　済　A銀行　−3,000円', '12/10　病院　済　A銀行　−5,000円', '12/15　本　A銀行　−1,000円', '12/20　給料　A銀行　+30,000円', '12/31　家賃　定期　A銀行　−20,000円']);
    expect(await rows(page, '2027-01')).toEqual(['1/31　家賃　定期　A銀行　−20,000円']);
    expect(await rows(page, '2027-02')).toEqual(['2/3　旅行　A銀行　−400,000円', '2/5　保険　定期　A銀行　−3,000円', '2/28　家賃　定期　A銀行　−20,000円']);
    // 150,000 −10,000（10月）−3,000（10月）−20,000（11月）＝117,000 から
    await expect(closing(page, '2026-12')).toHaveText('12月末の残高118,000円');
    await expect(closing(page, '2027-01')).toHaveText('1月末の残高98,000円');
    await expect(closing(page, '2027-02')).toHaveText('2月末の残高−325,000円');
    await expect(page.locator('.page .bal-mark:not(.past)')).toHaveText(['定期', '定期', '定期', '定期', '定期']);
    await expect(page.locator('.page .bal-row.done .bal-mark.past')).toHaveText(['済', '済']);
    const [red, blue, text] = [await cssVar(page, '--red'), await cssVar(page, '--s-saturday'), await cssVar(page, '--text')];
    expect(await color(page, '.page .bal-amount.in')).toBe(blue);
    expect(await color(page, '.page .bal-amount.out')).toBe(red);
    expect(await color(page, '.page .bal-card[data-month="2026-12"] .bal-closing .cash-yen')).toBe(text);
    expect(await color(page, '.page .bal-card[data-month="2027-02"] .bal-closing .cash-yen')).toBe(red);
    expect(await color(page, '.page .bal-mark:not(.past)')).toBe(await cssVar(page, '--accent-text'));
    expect(Number(await page.locator('.page .bal-row.done').first().evaluate(el => getComputedStyle(el).opacity))).toBeLessThan(1);
    expect(await page.locator('body').innerText()).not.toMatch(/[¥￥]/);
    // 「前月以前」ボタンはなく、口座の切り替えのすぐ下から今月のカードが始まる
    await expect(page.locator('.page').getByRole('button', { name: '前月以前' })).toHaveCount(0);
    expect(await page.locator('.page .cash').evaluate(el => [...el.children].slice(0, 2).map(e => e.className))).toEqual(['bal-scopes', 'card bal-card']);
    // 一番下までスクロールしても、＋ ボタンとカードは重ならない
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    const fab = (await page.getByRole('button', { name: '入出金を追加' }).boundingBox())!, last = (await cards(page).last().boundingBox())!;
    expect(last.y + last.height).toBeLessThanOrEqual(fab.y);
  });

  test('「前月以前」で過去の月を見て直せる。過去のデータを削除しても、今月以降の残高は変わらず、登録は残り、繰越が出る', async ({ page }) => {
    await seed(page, FULL);
    await menuItem(page, '前月以前の記録');
    const past = page.getByRole('dialog', { name: '前月以前' });
    await expect(past.locator('.cash-month-row')).toHaveText(['2026年11月月末の残高 117,000円', '2026年10月月末の残高 137,000円']);
    await past.locator('.cash-month-row').nth(1).click();
    const month = page.getByRole('dialog', { name: '2026年10月' });
    expect(await rows(page, '2026-10', '.screen')).toEqual(['10/5　修理　済　A銀行　−10,000円', '10/5　保険　定期　済　A銀行　−3,000円']);
    await month.getByRole('button', { name: '10/5　修理' }).click();
    await dialog(page).getByLabel('金額').fill('12000');
    await ok(page);
    await expect(closing(page, '2026-10', '.screen')).toHaveText('10月末の残高135,000円');
    await page.goBack();
    await expect(month).toHaveCount(0);
    await expect(past.locator('.cash-month-row').first()).toContainText('115,000円');
    await expect(closing(page, '2026-12')).toHaveText('12月末の残高116,000円');

    // 過去のデータを削除
    const before = await page.locator('.page .bal-closing').allInnerTexts();
    await past.getByRole('button', { name: '過去のデータを削除' }).click();
    await expect(dialog(page)).toContainText('すべての口座の、10月〜11月の入出金（3件）を削除します。今の残高は変わりません。定期引き落としの登録は消えません。元に戻せません。');
    await dialog(page).getByRole('button', { name: 'キャンセル' }).click();
    await expect(past.locator('.cash-month-row')).toHaveCount(2);
    await past.getByRole('button', { name: '過去のデータを削除' }).click();
    await dialog(page).getByRole('button', { name: '削除' }).click();
    await expect(past.getByText('前月以前の記録はありません')).toBeVisible();
    await expect(past.getByRole('button', { name: '過去のデータを削除' })).toBeDisabled();
    await page.goBack();
    await expect(past).toHaveCount(0);
    expect(await page.locator('.page .bal-closing').allInnerTexts()).toEqual(before);
    const value = await saved(page);
    expect(value.records.map((r: { id: string }) => r.id)).toEqual(['b', 'c', 'd', 'e']);
    expect(value.rules).toEqual(FULL.rules);
    expect(value.carry).toEqual({ amounts: { A: -35000, B: 0 }, month: '2026-12' });
    await menuItem(page, '口座と最初の残高');
    const accounts = page.getByRole('dialog', { name: '口座と最初の残高', exact: true });
    await expect(accounts.locator('.bal-set-row')).toHaveText(['A銀行繰越 −35,000円100,000円', 'B銀行50,000円']);
    await expect(accounts.locator('.bal-total')).toHaveText('合計115,000円');
    await expect(accounts.locator('.bal-carry')).toHaveText('繰越（過去のデータの削除分）−35,000円');
    await page.goBack();
    // 削除した月より前の日付は、計算に使われないので入れられない
    await page.getByRole('button', { name: '入出金を追加' }).click();
    await dialog(page).getByLabel('金額').fill('1');
    await dialog(page).getByLabel('日付').fill('2026-11-30');
    await expect(dialog(page).getByRole('button', { name: '決定' })).toBeDisabled();
    await expect(dialog(page)).toContainText('2026年12月より前は削除済みのため、入れられません。');
    await page.goBack();
    // 翌月になると、今月だった月が「前月以前」に入る
    await page.clock.setFixedTime(at('2027-01-10'));
    await page.reload();
    await expect(cards(page).locator('h2')).toHaveText(['2027年1月', '2027年2月']);
    await menuItem(page, '前月以前の記録');
    await expect(past.locator('.cash-month-row')).toHaveText(['2026年12月月末の残高 116,000円']);
  });

  test('メニューの2つの項目は残高確認タブのときだけ。並べ替え・スワイプ・「初めに開くタブを選ぶ」が使える', async ({ page }) => {
    await seed(page);
    const menu = page.getByRole('dialog', { name: 'メニュー' });
    await page.getByRole('button', { name: 'メニュー', exact: true }).click();
    await expect(menu.locator('.sheet-item, .menu-line')).toHaveText(['前月以前の記録', '口座と最初の残高', '定期引き落とし', '', '新規メモを作成', '新規リストを作成', 'タブの並び替え', '初めに開くタブを選ぶ', 'ゴミ箱', 'バックアップ']);
    await menu.getByRole('button', { name: '初めに開くタブを選ぶ' }).click();
    await menu.getByRole('radio', { name: '残高確認' }).click();
    await menu.getByRole('button', { name: 'メニューに戻る' }).click();
    await menu.getByRole('button', { name: 'タブの並び替え' }).click();
    await expect(menu.locator('.reorder-row .name').nth(-3)).toHaveText('残高確認');
    const from = (await menu.locator('.handle').nth(-3).boundingBox())!, to = (await menu.locator('.handle').first().boundingBox())!;
    await page.mouse.move(from.x + 20, from.y + 28);
    await page.mouse.down();
    await page.mouse.move(to.x + 20, to.y - 5, { steps: 10 });
    await page.mouse.up();
    await expect(menu.locator('.reorder-row .name').first()).toHaveText('残高確認');
    await page.goBack();
    await expect(menu).toHaveCount(0);
    await swipe(page, -250);
    await expect(activeTab(page)).toHaveText('予定一覧');
    await page.getByRole('button', { name: 'メニュー', exact: true }).click();
    await expect(menu.getByRole('button', { name: '口座と最初の残高' })).toHaveCount(0);
    await page.goBack();
    await page.getByRole('tab', { name: '現金管理' }).click();
    await page.getByRole('button', { name: 'メニュー', exact: true }).click();
    await expect(menu.getByRole('button', { name: '定期引き落とし' })).toHaveCount(0);
    await page.goBack();
    await expect.poll(() => savedActive(page)).toBe('cash');
    await page.reload();
    await expect(activeTab(page)).toHaveText('残高確認');
  });

  test('バックアップに含まれ、残高確認のない古いバックアップは空として読み込む。「残高確認」タブのない古いデータには、一番右に加わる', async ({ page }) => {
    await seed(page, FULL);
    const value = await saved(page);
    await menuItem(page, 'バックアップ');
    const download = page.waitForEvent('download');
    await page.getByRole('dialog', { name: 'メニュー' }).getByRole('button', { name: 'エクスポート' }).click();
    const chunks: Buffer[] = [];
    for await (const c of await (await download).createReadStream()) chunks.push(c as Buffer);
    const backup = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    expect(backup.balance).toEqual(value);
    const load = async (b: unknown) => {
      await page.getByLabel('バックアップのファイル').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(b)) });
      await dialog(page).getByRole('button', { name: '置き換える' }).click();
      await expect(dialog(page)).toHaveCount(0);
    };
    const { balance: _b, ...old } = backup;
    await load({ ...old, data: { ...old.data, tabs: [{ id: 'M', type: 'memo', title: '買い物', text: '' }, ...old.data.tabs.filter((t: { id: string }) => t.id !== 'balance')], activeId: 'M' } });
    expect((await tabNames(page)).at(-1)).toBe('残高確認');
    await tab(page).click();
    await expect(page.locator('.page .bal-guide')).toBeVisible();
    expect(await saved(page)).toEqual({ version: 2, accounts: [], records: [], rules: [], carry: null });
    await load(backup);
    await expect(closing(page, '2027-02')).toHaveText('2月末の残高−325,000円');
    expect(await saved(page)).toEqual(value);
    // 口座を分けていない版 1 のバックアップは、残高確認だけを空にして、ほかは読み込む
    await load({ ...backup, data: { ...backup.data, cash: { start: 777, records: [] } }, balance: { version: 1, accounts: [{ id: 'A', name: '古い', start: 9 }], records: [], rules: [], carry: null } });
    expect(await saved(page)).toEqual({ version: 2, accounts: [], records: [], rules: [], carry: null });
    expect((await savedData(page)).cash.start).toBe(777);
    await load(backup);
    // 形が違うものは読み込まず、今のデータを残す
    await page.getByLabel('バックアップのファイル').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ ...backup, balance: { version: 2 } })) });
    await expect(dialog(page)).toContainText('今のデータは変更していません。');
    expect(await saved(page)).toEqual(value);
  });

  for (const width of [320, 390, 412]) test(`幅 ${width}px：カード・行・入力カード・設定画面が崩れない（長い項目名・大きな金額）`, async ({ page }) => {
    await page.setViewportSize({ width, height: 760 });
    const LONG = 'とても長い項目の名前'.repeat(4), BIG = 999_999_999_999;
    await seed(page, {
      accounts: [{ id: 'A', name: LONG, start: -BIG }, { id: 'B', name: 'W'.repeat(40), start: BIG }, { id: 'C', name: '現金', start: 1 }],
      records: [R('a', '2026-12-01', 'out', BIG, LONG), R('b', '2026-12-20', 'in', BIG, 'W'.repeat(40), 'B'), R('c', '2026-12-21', 'out', BIG, ''), R('g1', '2026-12-22', 'out', BIG, LONG, 'B'), R('g2', '2026-12-23', 'in', 1, 'コンビニ'), R('g3', '2026-12-24', 'in', 1, 'コンビニ', 'C'), M('m', '2026-12-25', 'A', 'B', BIG), R('p', '2026-11-03', 'out', 500, '先月')],
      rules: [rule('r', 31, LONG, BIG, 2, '2026-12')], carry: null,
    });
    const fits = (root: string) => page.locator(root).last().evaluate(el => {
      const r = el.getBoundingClientRect(), bad: string[] = [];
      for (const e of el.querySelectorAll<HTMLElement>('*')) { const b = e.getBoundingClientRect(); if (b.width && (b.left < r.left - 0.5 || b.right > r.right + 0.5)) bad.push(e.className || e.tagName); }
      for (const row of el.querySelectorAll('.bal-row, .bal-set-row')) {
        const kids = [...row.children].map(k => k.getBoundingClientRect());
        for (let i = 1; i < kids.length; i++) if (kids[i].left < kids[i - 1].right - 0.5) bad.push('重なり');
        if (row.getBoundingClientRect().height < 44) bad.push('低い');
      }
      return { bad, wide: document.documentElement.scrollWidth > innerWidth };
    });
    const settle = () => page.waitForFunction(() => document.getAnimations().length === 0);
    const good = { bad: [], wide: false };
    await settle();
    // 口座の切り替えは画面の中で横にスクロールし、カード・行は画面に収まる
    const scopes = page.locator('.page .bal-scopes');
    expect(await scopes.evaluate(e => [e.getBoundingClientRect().left >= 0, e.getBoundingClientRect().right <= innerWidth, Math.min(...[...e.children].map(b => b.getBoundingClientRect().height)) >= 44])).toEqual([true, true, true]);
    for (const fold of await page.locator('.page .bal-row[aria-expanded]').all()) await fold.tap();
    await expect(page.locator('.page .bal-row.detail')).toHaveCount(4);
    for (const card of await cards(page).all()) { await card.evaluate(e => e.setAttribute('data-check', '')); expect(await fits('.page .bal-card[data-check]')).toEqual(good); await card.evaluate(e => e.removeAttribute('data-check')); }
    await page.getByRole('button', { name: '入出金を追加' }).click();
    expect(await fits('dialog[open]')).toEqual(good);
    await dialog(page).getByRole('radio', { name: '移動' }).tap();
    await dialog(page).getByLabel('移動先').selectOption('A');
    await expect(dialog(page)).toContainText('別の口座を選んで');
    expect(await fits('dialog[open]')).toEqual(good);
    await page.goBack(); await expect(dialog(page)).toHaveCount(0);
    for (const [item, add, name] of [['口座と最初の残高', '口座を追加', 'accounts'], ['定期引き落とし', '定期引き落としを追加', 'rules']]) {
      await menuItem(page, item);
      const screen = page.getByRole('dialog', { name: item, exact: true });
      await expect(screen).toBeVisible(); await page.waitForTimeout(350);
      expect(await fits('.screen')).toEqual(good);
      await screen.getByRole('button', { name: add }).click();
      expect(await fits('dialog[open]')).toEqual(good);
      await page.goBack(); await expect(dialog(page)).toHaveCount(0);
      await page.goBack(); await expect(screen).toHaveCount(0);
    }
    await menuItem(page, '前月以前の記録');
    await page.waitForTimeout(350);
    expect(await fits('.screen')).toEqual(good);
    await page.locator('.cash-month-row').first().click();
    await page.waitForTimeout(350);
    expect(await fits('.screen')).toEqual(good);
  });

  const scope = (page: Page, name: string) => page.locator('.page').getByRole('radio', { name, exact: true });
  const SCOPED = {
    records: [R('a1', '2026-10-05', 'out', 10000, '修理'), M('mv0', '2026-11-02', 'A', 'B', 7000), R('b1', '2026-12-20', 'in', 30000, '給料', 'B'), M('mv1', '2026-12-10', 'A', 'B', 5000), M('mv2', '2027-01-08', 'B', 'A', 2000, '戻す')],
    rules: [rule('r1', 31, '家賃', 20000, 1, '2026-12', 'B')],
  };

  test('口座の切り替え：行・残高・月の範囲・前月以前が絞り込まれる。移動の見え方。開くといつも「すべて」', async ({ page }) => {
    await seed(page, SCOPED);
    await expect(page.locator('.page .bal-scopes button')).toHaveText(['すべて', 'A銀行', 'B銀行']);
    const all = async () => { await expect(scope(page, 'すべて')).toHaveAttribute('aria-checked', 'true'); await expect(closing(page, '2026-12')).toHaveText('12月末の残高150,000円'); };
    await all();
    expect(await rows(page, '2026-12')).toEqual(['12/10　移動　済　A銀行 → B銀行　5,000円', '12/20　給料　B銀行　+30,000円', '12/31　家賃　定期　B銀行　−20,000円']);
    expect(await color(page, '.page .bal-amount.move')).toBe(await cssVar(page, '--s-text-soft'));
    expect(await color(page, '.page .bal-scopes .on')).toBe(await cssVar(page, '--accent-text'));
    await scope(page, 'A銀行').tap();
    expect(await rows(page, '2026-12')).toEqual(['12/10　移動　済　→ B銀行　−5,000円']);
    expect(await color(page, '.page .bal-amount')).toBe(await cssVar(page, '--red'));
    await expect(closing(page, '2026-12')).toHaveText('12月末の残高78,000円');
    expect(await rows(page, '2027-01')).toEqual(['1/8　戻す　B銀行 →　+2,000円']);
    await scope(page, 'B銀行').tap();
    expect(await rows(page, '2026-12')).toEqual(['12/10　移動　済　A銀行 →　+5,000円', '12/20　給料　+30,000円', '12/31　家賃　定期　−20,000円']);
    expect(await color(page, '.page .bal-amount')).toBe(await cssVar(page, '--s-saturday'));
    await expect(closing(page, '2026-12')).toHaveText('12月末の残高72,000円');
    // 前月以前も、選んでいる口座だけ。削除は、すべての口座が対象
    await menuItem(page, '前月以前の記録');
    const past = page.getByRole('dialog', { name: '前月以前' });
    await expect(past).toContainText('表示している口座：B銀行');
    await expect(past.locator('.cash-month-row')).toHaveText(['2026年11月月末の残高 57,000円']);
    await past.locator('.cash-month-row').click();
    expect(await rows(page, '2026-11', '.screen')).toEqual(['11/2　移動　済　A銀行 →　+7,000円']);
    await page.goBack();
    await past.getByRole('button', { name: '過去のデータを削除' }).click();
    await expect(dialog(page)).toContainText('すべての口座の、10月〜11月の入出金（2件）を削除します。');
    await dialog(page).getByRole('button', { name: '削除' }).click();
    await expect(past.getByText('前月以前の記録はありません')).toBeVisible();
    await page.goBack();
    await expect(past).toHaveCount(0);
    expect((await saved(page)).carry).toEqual({ amounts: { A: -17000, B: 7000 }, month: '2026-12' });
    await expect(closing(page, '2026-12')).toHaveText('12月末の残高72,000円');
    await scope(page, 'A銀行').tap();
    await expect(closing(page, '2026-12')).toHaveText('12月末の残高78,000円');
    // タブを移る・スワイプで戻る・開き直すと「すべて」
    await page.getByRole('tab', { name: '現金管理' }).click();
    await tab(page).click();
    await all();
    await scope(page, 'B銀行').tap();
    await swipe(page, -250); await swipe(page, 250);
    await expect(activeTab(page)).toHaveText('残高確認');
    await all();
    await scope(page, 'B銀行').tap();
    await page.reload();
    await all();
    // 月の範囲：2027年1月の入出金（移動）を消すと、今月だけになる
    await page.getByRole('button', { name: '1/8　戻す' }).tap();
    await dialog(page).getByRole('button', { name: '削除' }).click();
    await dialog(page).getByRole('button', { name: '削除' }).click();
    await expect(cards(page)).toHaveCount(1);
    await page.getByRole('button', { name: '入出金を追加' }).tap();
    await dialog(page).getByLabel('日付').fill('2027-03-01');
    await dialog(page).getByLabel('金額').fill('1');
    await ok(page);                                              // 最初の値は一番上の口座（A銀行）… 開き直した後は選んだ口座を覚えていない
    await expect(cards(page)).toHaveCount(4);
    await scope(page, 'B銀行').tap();
    await expect(cards(page)).toHaveCount(1);
  });

  test('入力カードの口座：初めの値、移動の追加と修正、同じ口座は決定できない。口座が1つなら選ぶ欄も「移動」も出ない', async ({ page }) => {
    await seed(page);
    const add = async () => { await page.getByRole('button', { name: '入出金を追加' }).tap(); await expect(dialog(page)).toBeVisible(); };
    const cancel = async () => { await dialog(page).getByRole('button', { name: 'キャンセル' }).click(); await expect(dialog(page)).toHaveCount(0); };
    const account = () => dialog(page).getByLabel('口座', { exact: true });
    await add();
    await expect(dialog(page).getByRole('radio')).toHaveText(['出金', '入金', '移動']);
    await expect(account()).toHaveValue('A');
    await cancel();
    await scope(page, 'B銀行').tap();
    await add(); await expect(account()).toHaveValue('B'); await cancel();
    await scope(page, 'すべて').tap();
    await add(); await expect(account()).toHaveValue('B');          // 最後に選んだ口座
    await account().selectOption('A');
    await cancel();
    await menuItem(page, '定期引き落とし');
    await page.getByRole('button', { name: '定期引き落としを追加' }).tap();
    await expect(account()).toHaveValue('A');                       // 入力カードで選んだ口座も覚える
    await expect(dialog(page).getByRole('radio', { name: '移動' })).toHaveCount(0);
    await account().selectOption('B');
    await dialog(page).getByLabel('金額').fill('500');
    await ok(page);
    await page.goBack(); await expect(page.locator('.screen')).toHaveCount(0);
    expect((await saved(page)).rules[0].account).toBe('B');
    // 移動
    await add();
    await dialog(page).getByRole('radio', { name: '移動' }).tap();
    await expect(account()).toHaveCount(0);
    await expect(dialog(page).getByLabel('移動元')).toHaveValue('B');
    await expect(dialog(page).getByLabel('移動先')).toHaveValue('A');
    await dialog(page).getByLabel('金額').fill('3000');
    await dialog(page).getByLabel('移動先').selectOption('B');
    await expect(dialog(page)).toContainText('移動元と移動先は、別の口座を選んでください。');
    await expect(dialog(page).getByRole('button', { name: '決定' })).toBeDisabled();
    await dialog(page).getByLabel('移動元').selectOption('A');
    await ok(page);
    expect((await saved(page)).records).toEqual([{ id: expect.any(String), date: TODAY, item: '', amount: 3000, kind: 'move', from: 'A', to: 'B' }]);
    await expect(closing(page, '2026-12')).toHaveText('12月末の残高149,500円');
    // 出金に変えると、移動の口座の記録は残らない
    await page.getByRole('button', { name: '12/15　移動' }).tap();
    await dialog(page).getByRole('radio', { name: '出金' }).tap();
    await ok(page);
    expect((await saved(page)).records).toEqual([{ id: expect.any(String), date: TODAY, item: '', amount: 3000, kind: 'out', account: 'A' }]);
    await expect(closing(page, '2026-12')).toHaveText('12月末の残高146,500円');
    // 使われている口座は削除できない。名前の変更は、すべての表示に出る
    await menuItem(page, '口座と最初の残高');
    await page.getByRole('button', { name: 'A銀行　100,000円' }).click();
    await dialog(page).getByRole('button', { name: '削除' }).click();
    await expect(dialog(page).getByRole('alert')).toHaveText('この口座を使っている入出金・定期引き落としがあるため削除できません');
    await dialog(page).getByLabel('口座名').fill('新A');
    await ok(page);
    await page.goBack(); await expect(page.locator('.screen')).toHaveCount(0);
    await expect(page.locator('.page .bal-scopes button')).toHaveText(['すべて', '新A', 'B銀行']);
    expect(await rows(page, '2026-12')).toEqual(['12/15　新A　−3,000円', '12/15　定期　B銀行　−500円']);
    // 口座が1つ：切り替え・選ぶ欄・「移動」・行の口座名が出ない
    await db(page, 'balance', { version: 2, accounts: [{ id: 'A', name: 'A銀行', start: 10 }], records: [R('x', TODAY, 'out', 1, '本')], rules: [], carry: null });
    await page.reload();
    await expect.poll(() => rows(page, '2026-12')).toEqual(['12/15　本　−1円']);
    await expect(page.locator('.page .bal-scopes')).toHaveCount(0);
    await add();
    await expect(dialog(page).getByRole('radio')).toHaveText(['出金', '入金']);
    await expect(dialog(page).locator('select')).toHaveCount(0);
    await dialog(page).getByLabel('金額').fill('2');
    await ok(page);
    expect((await saved(page)).records.map((r: { account: string }) => r.account)).toEqual(['A', 'A']);
  });

  test('同じ名前の入出金の統合：件数・合計・最後の日付・済・口座名。内訳を開閉して直せ、タブ・開き直し・口座の切り替えで閉じる。前月以前でも使える', async ({ page }) => {
    await seed(page, { records: [
      R('1', '2026-12-01', 'out', 500, 'コンビニ'), R('2', '2026-12-18', 'out', 300, 'コンビニ', 'B'), R('3', '2026-12-05', 'out', 200, 'コンビニ'), R('4', '2026-12-03', 'in', 50, '利息'), R('5', '2026-12-04', 'in', 60, '利息'),
      R('6', '2026-12-10', 'out', 70, '本'), R('7', '2026-11-01', 'out', 10, '薬'), R('8', '2026-11-02', 'out', 20, '薬'),
    ] });
    const DEC = ['12/4　利息 ×2　済　A銀行　+110円', '12/10　本　済　A銀行　−70円', '12/18　コンビニ ×3　−1,000円'];
    expect(await rows(page, '2026-12')).toEqual(DEC);
    const fold = page.locator('.page .bal-row[aria-expanded]').last(), detail = page.locator('.page .bal-row.detail');
    await expect(fold.locator('.bal-fold')).toHaveText('▸');
    await fold.tap();
    await expect(fold.locator('.bal-fold')).toHaveText('▾');
    const inner = ['12/1　コンビニ　A銀行　−500円', '12/5　コンビニ　A銀行　−200円', '12/18　コンビニ　B銀行　−300円'];
    expect(await rows(page, '2026-12')).toEqual([...DEC, ...inner]);
    await fold.tap();
    await expect(detail).toHaveCount(0);
    // 内訳から直す：開いたまま、合計と残高に反映される
    await fold.tap();
    await detail.first().tap();
    await expect(dialog(page)).toHaveAccessibleName('入出金の修正');
    await dialog(page).getByLabel('金額').fill('1500');
    await ok(page);
    await expect(fold).toHaveAccessibleName('12/18　コンビニ ×3　−2,000円');
    await expect(detail).toHaveCount(3);
    await expect(closing(page, '2026-12')).toHaveText('12月末の残高148,010円');
    await detail.nth(1).tap();
    await dialog(page).getByRole('button', { name: '削除' }).click();
    await dialog(page).getByRole('button', { name: '削除' }).click();
    await expect(fold).toHaveAccessibleName('12/18　コンビニ ×2　−1,800円');
    await expect(detail).toHaveCount(2);
    // 口座を選ぶと、その口座の中だけ（1件ならまとめない）。切り替えると閉じる
    await scope(page, 'A銀行').tap();
    expect(await rows(page, '2026-12')).toEqual(['12/1　コンビニ　済　−1,500円', '12/4　利息 ×2　済　+110円', '12/10　本　済　−70円']);
    await scope(page, 'すべて').tap();
    await expect(detail).toHaveCount(0);
    await fold.tap(); await expect(detail).toHaveCount(2);
    await page.getByRole('tab', { name: '現金管理' }).click();
    await tab(page).click();
    await expect(cards(page).first()).toBeVisible();
    await expect(detail).toHaveCount(0);
    await fold.tap(); await expect(detail).toHaveCount(2);
    await page.reload();
    await expect(cards(page).first()).toBeVisible();
    await expect(detail).toHaveCount(0);
    // 前月以前
    await menuItem(page, '前月以前の記録');
    await page.getByRole('dialog', { name: '前月以前' }).locator('.cash-month-row').click();
    const nov = page.getByRole('dialog', { name: '2026年11月' });
    await nov.locator('.bal-row').click();
    expect(await rows(page, '2026-11', '.screen')).toEqual(['11/2　薬 ×2　済　A銀行　−30円', '11/1　薬　A銀行　−10円', '11/2　薬　A銀行　−20円']);
    await nov.locator('.bal-row.detail').first().click();
    await dialog(page).getByLabel('金額').fill('100');
    await ok(page);
    await expect(nov.locator('.bal-row').first()).toHaveAccessibleName('11/2　薬 ×2　済　A銀行　−120円');
    await page.goBack(); await page.goBack();
    await expect(page.locator('.screen')).toHaveCount(0);
    await menuItem(page, '前月以前の記録');
    await page.getByRole('button', { name: '過去のデータを削除' }).click();
    await expect(dialog(page)).toContainText('11月の入出金（2件）');   // 件数は1件ずつ
  });

  test('版 1 の残高確認は、知らせずに空の版 2 になり、ほかのデータは変わらない。口座が多いときの横スクロールはタブを移動しない', async ({ page }) => {
    await seed(page);
    await page.getByRole('tab', { name: '毎日' }).click();
    await expect.poll(() => savedActive(page)).toBe('daily');
    const data = await savedData(page), E = { id: 'e', time: '08:00', nextDay: false, freeTitle: '家', titleId: null, elapsedTitle: '', elapsedTitleId: null };
    data.days = { '2026-12-20': { title: '出張', entries: [E], checklist: [{ id: 'c', text: '傘', done: true }] } };
    data.cash = { start: 5, records: [] }; data.ic.suica = { start: 6, records: [] };
    data.tabs.push({ id: 'M', type: 'memo', title: 'メモ', text: '本文' }, { id: 'L', type: 'list', title: 'リスト', todo: [{ id: 'i', text: '牛乳', done: false, children: [] }], done: [] });
    await db(page, 'data', data);
    await db(page, 'balance', { version: 1, accounts: [{ id: 'A', name: '古い銀行', start: 1 }], records: [{ id: 'x', date: TODAY, kind: 'out', amount: 1, item: '' }], rules: [], carry: null });
    await page.reload();
    await tab(page).click();
    await expect(page.locator('.page .bal-guide')).toBeVisible();
    await expect(page.locator('body')).not.toContainText('残高確認のデータがあったため');
    expect(await saved(page)).toEqual({ version: 2, accounts: [], records: [], rules: [], carry: null });
    await expect.poll(() => savedActive(page)).toBe('balance');
    expect(await savedData(page)).toEqual({ ...data, activeId: 'balance' });
    const keys = await page.evaluate(async () => {
      const idb = await new Promise<IDBDatabase>((resolve, reject) => { const r = indexedDB.open('techo-v1', 1); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
      const list = await new Promise<IDBValidKey[]>(resolve => { const r = idb.transaction('app').objectStore('app').getAllKeys(); r.onsuccess = () => resolve(r.result); });
      idb.close(); return list.map(String);
    });
    expect(keys.filter(k => k.startsWith('broken:'))).toEqual([]);

    await db(page, 'balance', { version: 2, accounts: Array.from({ length: 8 }, (_, i) => ({ id: `a${i}`, name: `銀行口座${i}`, start: 0 })), records: [], rules: [], carry: null });
    await page.reload();
    const bar = page.locator('.page .bal-scopes'), box = (await bar.boundingBox())!;
    await swipe(page, -200, 0, { x: 300, y: box.y + 22 });
    await expect(activeTab(page)).toHaveText('残高確認');
    await expect.poll(() => bar.evaluate(e => e.scrollLeft)).toBeGreaterThan(50);
    await scope(page, '銀行口座7').click();
    await expect(scope(page, '銀行口座7')).toHaveAttribute('aria-checked', 'true');
    await swipe(page, -200);                                         // カードの上では、今までどおりタブの移動
    await expect(activeTab(page)).toHaveText('交通IC');
  });
});

/* ---------- バックアップのお知らせ（2026-12-20） ---------- */
test.describe('バックアップのお知らせ', () => {
  test.use({ backupNotices: true });
  const at = (date: string, time = '10:00:00') => new Date(`${date}T${time}+09:00`);
  const SUN = '2026-12-20';
  const banner = (page: Page) => page.getByRole('region', { name: 'バックアップのお知らせ' });
  const restore = (page: Page) => page.getByRole('dialog', { name: 'バックアップから戻しますか？' });
  const record = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('techo-v1:backup-notice') ?? '{}'));
  /** 入力したものがある状態（メモが1つ）で、その日時に開く。 */
  async function start(page: Page, date: string, notice?: object) {
    await page.clock.setFixedTime(at(date));
    await open(page);
    await restore(page).getByRole('button', { name: '新しく始める' }).click();
    await menuItem(page, '新規メモを作成');
    await page.keyboard.press('Enter');
    await expect.poll(async () => (await savedData(page))?.tabs.some((t: { type: string }) => t.type === 'memo')).toBe(true);
    if (notice) await page.evaluate(n => localStorage.setItem('techo-v1:backup-notice', JSON.stringify(n)), notice);
    await page.reload();
    await expect(activeTab(page)).toBeVisible();
  }
  const comeBack = (page: Page) => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  /** 共有の画面の代わり。mode に従って、終わる・やめる・断る。 */
  const fakeShare = (page: Page, mode: 'ok' | 'AbortError' | 'NotAllowedError' | 'none') => page.addInitScript(mode => {
    (window as any).shared = [];
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: mode === 'none' ? undefined : () => true });
    Object.defineProperty(navigator, 'share', { configurable: true, value: mode === 'none' ? undefined : async (d: ShareData) => {
      const file = d.files![0];
      (window as any).shared.push({ name: file.name, type: file.type, text: await file.text(), active: navigator.userActivation.isActive });
      if (mode !== 'ok') throw new DOMException('x', mode);
    } });
  }, mode);
  const now = (page: Page) => banner(page).getByRole('button', { name: '今すぐ書き出す' });

  test('日曜日に、その週に書き出していないときだけ出る。「あとで」で閉じ、開き直す・戻ってくるとまた出る', async ({ page }) => {
    await start(page, SUN);
    await expect(banner(page)).toBeVisible();
    await expect(banner(page).locator('strong')).toHaveText('今週のバックアップがまだです');
    await expect(banner(page).locator('p')).toHaveText('スマホが壊れたときのために、データを書き出して Googleドライブなどに保存しておきましょう。');
    await expect(banner(page).getByRole('button')).toHaveText(['あとで', '今すぐ書き出す']);
    await banner(page).getByRole('button', { name: 'あとで' }).tap();
    await expect(banner(page)).toHaveCount(0);
    await comeBack(page);
    await expect(banner(page)).toBeVisible();
    await banner(page).getByRole('button', { name: 'あとで' }).tap();
    await page.reload();
    await expect(banner(page)).toBeVisible();
    expect(await record(page)).toEqual({ started: true });
    // 日曜日でなくなったら消え、月曜〜土曜は出ない
    await page.clock.setFixedTime(at('2026-12-21', '00:00:10'));
    await comeBack(page);
    await expect(banner(page)).toHaveCount(0);
    for (const day of ['2026-12-21', '2026-12-26']) {
      await page.clock.setFixedTime(at(day));
      await page.reload();
      await expect(activeTab(page)).toBeVisible();
      await expect(banner(page)).toHaveCount(0);
    }
    // その週の月曜0:00より前の書き出しなら出て、月曜0:00からなら出ない
    await page.clock.setFixedTime(at(SUN));
    for (const [exportedAt, count] of [[at('2026-12-13', '23:59:59'), 1], [at('2026-12-14', '00:00:00'), 0]] as const) {
      await page.evaluate(n => localStorage.setItem('techo-v1:backup-notice', JSON.stringify(n)), { started: true, exportedAt: exportedAt.getTime() });
      await page.reload();
      await expect(activeTab(page)).toBeVisible();
      await expect(banner(page)).toHaveCount(count);
    }
  });

  test('「今すぐ書き出す」で共有の画面に渡し、終わると記録してお知らせが消える。渡したファイルから戻せる。次の日曜日にはまた出る', async ({ page }) => {
    await fakeShare(page, 'ok');
    await start(page, SUN);
    await now(page).tap();
    await expect(banner(page)).toHaveCount(0);
    await expect(page.locator('.toast')).toHaveText('書き出しました');
    const [file] = await page.evaluate(() => (window as any).shared);
    expect(file).toMatchObject({ name: 'techo-backup-20261220-1000.txt', type: 'text/plain', active: true });
    const backup = JSON.parse(file.text);
    expect(Object.keys(backup).sort()).toEqual(['balance', 'data', 'exportedAt', 'format', 'schemaVersion']);
    expect(backup.data).toEqual(await savedData(page));           // 書き出した記録は含まれない
    expect(await record(page)).toEqual({ started: true, exportedAt: at(SUN).getTime() });
    await comeBack(page);
    await page.reload();
    await expect(activeTab(page)).toBeVisible();
    await expect(banner(page)).toHaveCount(0);
    await page.getByLabel('バックアップのファイル').setInputFiles({ name: file.name, mimeType: file.type, buffer: Buffer.from(file.text) });
    await page.locator('dialog[open]').getByRole('button', { name: '置き換える' }).click();
    await expect(page.locator('.toast')).toHaveText('インポートしました');
    expect(await record(page)).toEqual({ started: true, exportedAt: at(SUN).getTime() });
    await page.clock.setFixedTime(at('2026-12-27'));
    await comeBack(page);
    await expect(banner(page)).toBeVisible();
  });

  test('共有をやめると、書き出していない扱いでお知らせが残る', async ({ page }) => {
    await fakeShare(page, 'AbortError');
    await start(page, SUN);
    await now(page).tap();
    await expect.poll(() => page.evaluate(() => (window as any).shared.length)).toBe(1);
    await page.waitForTimeout(200);
    await expect(banner(page)).toBeVisible();
    await expect(page.locator('.toast')).toHaveCount(0);
    expect(await record(page)).toEqual({ started: true });
  });

  for (const mode of ['none', 'NotAllowedError'] as const) test(`共有が使えないときはダウンロードになる（${mode}）`, async ({ page }) => {
    await fakeShare(page, mode);
    await start(page, SUN);
    const [download] = await Promise.all([page.waitForEvent('download'), now(page).tap()]);
    expect(download.suggestedFilename()).toBe('techo-backup-20261220-1000.json');
    await expect(banner(page)).toHaveCount(0);
    await expect(page.locator('.toast')).toHaveText('書き出しました');
    expect((await record(page)).exportedAt).toBe(at(SUN).getTime());
  });

  test('メニューからエクスポートしても、その週は書き出し済みになる', async ({ page }) => {
    await start(page, '2026-12-16');
    await menuItem(page, 'バックアップ');
    await Promise.all([page.waitForEvent('download'), page.getByRole('dialog', { name: 'メニュー' }).getByRole('button', { name: 'エクスポート' }).click()]);
    expect((await record(page)).exportedAt).toBe(at('2026-12-16').getTime());
    await page.clock.setFixedTime(at(SUN));
    await page.reload();
    await expect(activeTab(page)).toBeVisible();
    await expect(banner(page)).toHaveCount(0);
  });

  test('データが空のときにカードが出る。ファイルの選択や確認をやめるとカードに戻り、読めないファイルは理由を出し、読み込むと二度と出ない', async ({ page }) => {
    await page.clock.setFixedTime(at('2026-12-16'));
    await open(page);
    await expect(restore(page)).toContainText('前のスマホで書き出したバックアップのファイルがあれば、選ぶだけで元に戻せます。');
    await expect(restore(page).locator('.confirm-actions button')).toHaveText(['新しく始める', 'ファイルを選ぶ']);
    const empty = await savedData(page) ?? null;
    const choose = async (name: string, text: string) => {
      const [chooser] = await Promise.all([page.waitForEvent('filechooser'), restore(page).getByRole('button', { name: 'ファイルを選ぶ' }).tap()]);
      await expect(restore(page)).toBeVisible();                   // 選ぶまで（やめたときも）カードは出たまま
      await chooser.setFiles({ name, mimeType: 'application/json', buffer: Buffer.from(text) });
    };
    await choose('x.json', '{');
    const info = page.getByRole('dialog', { name: 'インポートできません' });
    await expect(info).toContainText('今のデータは変更していません。');
    await info.getByRole('button', { name: 'OK' }).click();
    await expect(restore(page)).toBeVisible();
    const data = { version: 1, tabs: [{ id: 'M', type: 'memo', title: '買い物', text: '牛乳' }], activeId: 'M', trash: [] };
    const backup = JSON.stringify({ format: 'techo-backup', schemaVersion: 1, exportedAt: '', data });
    await choose('b.json', backup);
    const confirm = page.getByRole('dialog', { name: 'データを置き換えますか？' });
    await confirm.getByRole('button', { name: 'キャンセル' }).click();
    await expect(confirm).toHaveCount(0);
    await expect(restore(page)).toBeVisible();
    expect((await savedData(page))?.tabs.length ?? null).toEqual(empty?.tabs.length ?? null);
    expect(await record(page)).toEqual({});
    await choose('b.json', backup);
    await confirm.getByRole('button', { name: '置き換える' }).click();
    await expect(page.locator('dialog[open]')).toHaveCount(0);
    await expect(activeTab(page)).toHaveText('買い物');
    expect(await record(page)).toEqual({ started: true });
    // 開いていた画面の数と履歴がずれていない（戻る操作でアプリの外へ出ない）
    await page.goBack();
    await expect(activeTab(page)).toHaveText('買い物');
    await page.reload();
    await expect(activeTab(page)).toHaveText('買い物');
    await expect(restore(page)).toHaveCount(0);
  });

  test('「新しく始める」を選ぶと、データが空のままでも二度と出ない。選ばずに閉じたら次に開いたときにまた出る。データがあれば出ない', async ({ page, context }) => {
    await page.clock.setFixedTime(at('2026-12-16'));
    await open(page);
    await expect(restore(page)).toBeVisible();
    await page.goBack();
    await expect(restore(page)).toHaveCount(0);
    // 予定のタイトルだけでも、入力したものがあれば出ない
    await page.getByRole('button', { name: /^2026-12-16 今日/ }).click();
    await page.getByLabel('日付タイトル').fill('出張');
    await expect.poll(async () => (await savedData(page))?.days['2026-12-16']?.title).toBe('出張');
    await page.reload();
    await expect(activeTab(page)).toBeVisible();
    await page.waitForTimeout(300);
    await expect(restore(page)).toHaveCount(0);
    expect(await record(page)).toEqual({});
    // 空に戻すとまた出る。「新しく始める」で出なくなる
    await page.getByRole('tab', { name: '今日の予定' }).click();
    await page.getByLabel('日付タイトル').fill('');
    await expect.poll(async () => (await savedData(page)).days['2026-12-16']?.title ?? '').toBe('');
    await page.reload();
    await restore(page).getByRole('button', { name: '新しく始める' }).tap();
    await expect(restore(page)).toHaveCount(0);
    await page.reload();
    await expect(activeTab(page)).toBeVisible();
    await page.waitForTimeout(300);
    await expect(restore(page)).toHaveCount(0);
    expect(context.pages()).toHaveLength(1);
  });

  for (const width of [320, 390, 412]) test(`幅 ${width}px：お知らせとカードが崩れない。スクロールしても見え、予定一覧・全画面の画面の高さが合う`, async ({ page }) => {
    const errors: string[] = [];
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('pageerror', e => errors.push(String(e)));
    await page.setViewportSize({ width, height: 760 });
    await page.clock.setFixedTime(at('2026-12-16'));
    await open(page);
    const problems = (root: string) => page.locator(root).evaluate(el => {
      const r = el.getBoundingClientRect(), bad: string[] = [];
      if (document.documentElement.scrollWidth > innerWidth) bad.push('横スクロール');
      if (r.left < 0 || r.right > innerWidth || r.top < 0 || r.bottom > innerHeight) bad.push('画面の外');
      for (const e of el.querySelectorAll('*')) { const b = e.getBoundingClientRect(); if (b.left < r.left - 0.5 || b.right > r.right + 0.5) bad.push(`はみ出し ${e.tagName}`); }
      const [x, y] = [...el.querySelectorAll<HTMLElement>('.confirm-actions button, .backup-actions button')].map(e => ({ h: e.offsetHeight, w: e.scrollWidth - e.clientWidth, box: e.getBoundingClientRect() }));
      if (x.h < 44 || y.h < 44 || x.h > 60 || y.h > 60 || x.w > 0 || y.w > 0) bad.push(`ボタンの大きさ ${JSON.stringify([x, y])}`);
      if (y.box.left < x.box.right || y.box.top !== x.box.top) bad.push('ボタンの並び');
      return bad;
    });
    expect(await problems('dialog[open]')).toEqual([]);
    await start(page, SUN);
    expect(await problems('.backup-notice')).toEqual([]);
    // 予定一覧：一覧の下端が画面の下端に合う（帯を閉じた後も）
    await page.getByRole('tab', { name: '予定一覧' }).click();
    const gap = () => page.locator('.page .date-scroll').evaluate(el => Math.round(innerHeight - el.getBoundingClientRect().bottom));
    await expect.poll(gap).toBe(0);
    await banner(page).getByRole('button', { name: 'あとで' }).tap();
    await expect.poll(gap).toBe(0);
    await comeBack(page);
    await expect(banner(page)).toBeVisible();
    await expect.poll(gap).toBe(0);
    // 全画面の画面：帯のすぐ下から始まり、帯を閉じたらタブ列のすぐ下になる
    await menuItem(page, '予定タイトル一覧');
    const join = () => page.evaluate(() => Math.round(document.querySelector('.screen')!.getBoundingClientRect().top - document.querySelector('.tabbar-wrap')!.getBoundingClientRect().bottom));
    await expect.poll(join).toBe(0);
    await banner(page).getByRole('button', { name: 'あとで' }).tap();
    await expect.poll(join).toBe(0);
    await page.goBack();
    await comeBack(page);
    // 長い画面を下へスクロールしても見える
    await page.getByRole('tab', { name: 'メモ' }).click();
    await page.locator('.page textarea').fill('あ\n'.repeat(80));
    await page.evaluate(() => window.scrollTo(0, 1000));
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(100);
    expect(await problems('.backup-notice')).toEqual([]);
    expect(errors).toEqual([]);
  });
});

/* ---------- カレンダーのカウントダウン（2026-12-25） ---------- */
test.describe('カウントダウン', () => {
  const at = (date: string, time = '10:00:00') => new Date(`${date}T${time}+09:00`);
  const TODAY = '2026-12-25';
  const card = (page: Page) => page.locator('.page .countdown');
  const list = (page: Page) => page.getByRole('dialog', { name: 'カウントダウン', exact: true });
  const editor = (page: Page) => page.getByRole('dialog', { name: /^カウントダウンの(追加|修正)$/ });
  const star = (page: Page) => page.locator('.page .countdown-star');
  const month = (page: Page) => page.locator('.page .month-navigation h2');
  async function begin(page: Page) { await page.clock.setFixedTime(at(TODAY)); await open(page); }
  async function fill(page: Page, date: string, name = '') {
    await editor(page).getByLabel('日付', { exact: true }).fill(date);
    await editor(page).getByLabel('名前').fill(name);
    await editor(page).getByRole('button', { name: '決定' }).tap();
    await expect(editor(page)).toHaveCount(0);
  }
  const back = async (page: Page) => { await page.goBack(); await expect(list(page)).toHaveCount(0); };
  /** 一覧の ＋ から追加して、カレンダーに戻る。 */
  async function add(page: Page, ...items: [string, string?][]) {
    await menuItem(page, 'カウントダウン');
    for (const [date, name] of items) { await list(page).getByRole('button', { name: 'カウントダウンを追加' }).click(); await fill(page, date, name); }
    await back(page);
  }
  /** カレンダーの下のカード（n 番目）を直す。 */
  async function change(page: Page, date: string, name = '', n = 0) { await card(page).nth(n).tap(); await fill(page, date, name); }
  /** カードの上から縦に指を動かす。 */
  async function swipeOn(page: Page, selector: string, dy: number) {
    const b = (await page.locator(selector).boundingBox())!;
    await swipe(page, 0, dy, { x: b.x + b.width / 2, y: b.y + b.height / 2 });
  }

  test('一覧の画面で追加・修正・削除できる。5つあると ＋ が出ない。同じ日にも作れ、近い順（同じ日は作った順）に並ぶ', async ({ page }) => {
    await begin(page);
    await expect(card(page)).toHaveCount(0);
    await expect(star(page)).toHaveCount(0);
    await menuItem(page, 'カウントダウン');
    await expect(list(page)).toContainText('カウントダウンはありません');
    const plus = list(page).getByRole('button', { name: 'カウントダウンを追加' }), rows = list(page).locator('.countdown-row');
    await plus.click();
    await expect(editor(page)).toHaveAccessibleName('カウントダウンの追加');
    await expect(editor(page).getByLabel('日付', { exact: true })).toHaveValue(TODAY);
    await expect(editor(page).getByLabel('日付', { exact: true })).toHaveAttribute('min', TODAY);
    await expect(editor(page).getByRole('button', { name: '削除' })).toHaveCount(0);
    // 今日より前・空の日付は決定できない
    for (const bad of ['2026-12-24', '']) {
      await editor(page).getByLabel('日付', { exact: true }).fill(bad);
      await expect(editor(page).getByRole('button', { name: '決定' })).toBeDisabled();
      await expect(editor(page)).toContainText('今日以降の日付を選んでください。');
    }
    await editor(page).getByRole('button', { name: 'キャンセル' }).click();
    await expect(rows).toHaveCount(0);
    for (const [date, name] of [['2027-02-15', ' 旅行　'], ['2026-12-31', ''], ['2027-02-15', '試験'], [TODAY, '誕生日']]) { await plus.click(); await fill(page, date, name); }
    await expect(plus).toBeVisible();
    await plus.click(); await fill(page, '2026-12-31', '大みそか');
    await expect(plus).toHaveCount(0);                             // 5つまで
    await expect(rows).toHaveText(['12月25日（金）誕生日', '12月31日（木）', '12月31日（木）大みそか', '2月15日（月）旅行', '2月15日（月）試験']);
    // 修正：開いた項目の値が入っていて、キャンセルでは変わらない。日付を変えると並びも変わる
    await rows.nth(3).click();
    await expect(editor(page)).toHaveAccessibleName('カウントダウンの修正');
    await expect(editor(page).getByLabel('日付', { exact: true })).toHaveValue('2027-02-15');
    await expect(editor(page).getByLabel('名前')).toHaveValue('旅行');
    await editor(page).getByLabel('名前').fill('変えない');
    await editor(page).getByRole('button', { name: 'キャンセル' }).click();
    await rows.nth(3).click();
    await fill(page, '2026-12-31', '帰省');
    await expect(rows).toHaveText(['12月25日（金）誕生日', '12月31日（木）帰省', '12月31日（木）', '12月31日（木）大みそか', '2月15日（月）試験']);
    // 削除（確認なし）。＋ がまた出る
    await rows.nth(2).click();
    await editor(page).getByRole('button', { name: '削除' }).tap();
    await expect(editor(page)).toHaveCount(0);
    await expect(rows).toHaveCount(4);
    await expect(plus).toBeVisible();
    await back(page);
    await expect(card(page)).toHaveText(['誕生日12月25日（金）今日です', '帰省12月31日（木）あと6日', '大みそか12月31日（木）あと6日', '試験2月15日（月）あと52日']);
    await page.reload();
    await expect(card(page)).toHaveCount(4);
    expect((await savedData(page)).countdowns.map((c: { date: string; name: string }) => [c.date, c.name])).toEqual([['2026-12-31', '帰省'], ['2027-02-15', '試験'], [TODAY, '誕生日'], ['2026-12-31', '大みそか']]);
  });

  test('カードの形：左に星・名前・日付、右に日数。名前がなければ1行。当日は「今日です」。タップでそのカウントダウンの入力カードが開く', async ({ page }) => {
    await begin(page);
    await add(page, ['2027-02-14', '旅行'], ['2027-02-15']);
    await expect(card(page)).toHaveText(['旅行2月14日（日）あと51日', '2月15日（月）まであと52日']);
    await expect(page.locator('.page')).not.toContainText('2027');
    const look = await card(page).first().evaluate(el => {
      const r = (s: string) => el.querySelector(s)!.getBoundingClientRect(), css = (s: string) => getComputedStyle(el.querySelector(s)!);
      const mark = r('.countdown-mark'), name = r('.countdown-name'), date = r('.countdown-date'), days = r('.countdown-days'), main = r('.countdown-main'), num = css('.countdown-days strong'), text = css('.countdown-name');
      return { order: mark.right <= name.left && name.bottom <= date.top + 1 && main.right <= days.left, middle: Math.abs((days.top + days.bottom) / 2 - (main.top + main.bottom) / 2) < 1.5,
        star: css('.countdown-mark').color, number: parseFloat(num.fontSize) > parseFloat(text.fontSize) * 1.4 && Number(num.fontWeight) >= 600,
        same: css('.countdown-days').fontSize === text.fontSize, small: parseFloat(css('.countdown-date').fontSize) < parseFloat(text.fontSize), gray: css('.countdown-date').color !== text.color };
    });
    expect(look).toEqual({ order: true, middle: true, star: 'rgb(244, 143, 177)', number: true, same: true, small: true, gray: true });
    const grid = (await page.locator('.page .calendar-grid').boundingBox())!, [one, two] = [(await card(page).nth(0).boundingBox())!, (await card(page).nth(1).boundingBox())!];
    expect(one.y).toBeGreaterThanOrEqual(grid.y + grid.height);
    expect(two.y - one.y - one.height).toBeGreaterThan(4);
    await card(page).nth(1).tap();
    await expect(editor(page).getByLabel('日付', { exact: true })).toHaveValue('2027-02-15');
    await fill(page, TODAY);
    await expect(card(page)).toHaveText(['12月25日（金）まで今日です', '旅行2月14日（日）あと51日']);
    await card(page).nth(1).tap();
    await expect(editor(page).getByLabel('名前')).toHaveValue('旅行');
    await editor(page).getByRole('button', { name: '削除' }).tap();
    await expect(card(page)).toHaveCount(1);
    await card(page).tap();
    await editor(page).getByRole('button', { name: '削除' }).tap();
    await expect(card(page)).toHaveCount(0);
    await expect(star(page)).toHaveCount(0);
    expect(await savedData(page)).not.toHaveProperty('countdowns');
  });

  test('カードが多いときは、カードの部分だけがスクロールし、カレンダーは動かない', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 780 });
    await begin(page);
    await add(page, ...['27', '28', '29', '30', '31'].map((d): [string, string] => [`2026-12-${d}`, `予定${d}`]));
    const area = page.locator('.page .countdowns'), top = () => page.locator('.page .calendar').evaluate(e => e.getBoundingClientRect().top);
    const before = await top();
    expect(await area.evaluate(e => e.scrollHeight > e.clientHeight && e.getBoundingClientRect().bottom <= innerHeight + 0.5)).toBe(true);
    await expect(card(page).last()).not.toBeInViewport({ ratio: 0.9 });
    const b = (await area.boundingBox())!;
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await page.mouse.wheel(0, 1000);
    await expect(card(page).last()).toBeInViewport({ ratio: 1 });
    expect(await top()).toBe(before);
    await page.mouse.wheel(0, 1000);                               // 端まで来ても、カレンダーは動かない
    expect(await top()).toBe(before);
    expect(await page.evaluate(() => [...document.querySelectorAll('*')].filter(e => e.scrollTop > 0).map(e => e.className))).toEqual(['countdowns']);
    await swipeOn(page, '.page .countdowns', -150);
    await expect(month(page)).toHaveText('12月');
    await expect(editor(page)).toHaveCount(0);
  });

  test('今までの1つだけの設定は、一覧の1つ目として引き継ぐ', async ({ page }) => {
    await begin(page);
    await page.getByRole('tab', { name: '毎日' }).click();
    await expect.poll(() => savedActive(page)).toBe('daily');
    const data = { ...await savedData(page), countdown: { date: '2026-12-31', name: '旅行' } };
    await page.evaluate(async value => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => { const r = indexedDB.open('techo-v1', 1); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
      await new Promise<void>((resolve, reject) => { const tx = db.transaction('app', 'readwrite'); tx.objectStore('app').put(value, 'data'); tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); });
      db.close();
    }, data);
    await page.reload();
    await page.getByRole('tab', { name: 'カレンダー' }).click();
    await expect(card(page)).toHaveText(['旅行12月31日（木）あと6日']);
    await add(page, ['2026-12-31', '大みそか']);
    await expect(card(page)).toHaveText(['旅行12月31日（木）あと6日', '大みそか12月31日（木）あと6日']);
    const saved = await savedData(page);
    expect(saved).not.toHaveProperty('countdown');
    expect(saved.countdowns).toHaveLength(2);
  });

  test('メニューの項目はカレンダーの月の表示だけ。カードもカレンダーのタブだけに出る', async ({ page }) => {
    await begin(page);
    await add(page, ['2026-12-31', '旅行']);
    const shown = async () => {
      await page.getByRole('button', { name: 'メニュー', exact: true }).click();
      const items = await page.getByRole('dialog', { name: 'メニュー' }).locator('.sheet-item, .menu-line').allInnerTexts();
      await page.goBack();
      await expect(page.getByRole('dialog', { name: 'メニュー' })).toHaveCount(0);
      return items.indexOf('カウントダウン') >= 0 && items.indexOf('カウントダウン') < items.indexOf('');
    };
    expect(await shown()).toBe(true);
    await page.getByRole('button', { name: /^2026-12-25 今日/ }).click();
    expect(await shown()).toBe(false);
    await expect(card(page)).toHaveCount(0);
    await page.goBack();
    await expect(card(page)).toBeVisible();
    for (const name of ['予定一覧', '毎日', '定期', '現金管理', '残高確認']) {
      await page.getByRole('tab', { name, exact: true }).click();
      expect(await shown()).toBe(false);
      await expect(card(page)).toHaveCount(0);
    }
  });

  test('星は指定した日がある月の、その日のマスにだけ出る。今日の丸と一緒にも出る。色は星専用のピンク', async ({ page }) => {
    await begin(page);
    await add(page, ['2027-01-02', '初売り']);
    await expect(star(page)).toHaveCount(0);                       // 12月の表示の端に出る1月2日のマスには付けない
    await expect(page.getByRole('button', { name: '2027-01-02', exact: true })).toBeVisible();
    await swipe(page, 0, -200);
    await expect(month(page)).toHaveText('1月');
    await expect(star(page)).toHaveCount(1);
    await expect(page.locator('.calendar-day:has(.countdown-star)')).toHaveAttribute('aria-label', '2027-01-02 カウントダウンの日');
    expect(await star(page).evaluate(el => getComputedStyle(el).color)).toBe('rgb(244, 143, 177)');
    await swipe(page, 0, -200);
    await expect(star(page)).toHaveCount(0);
    await page.getByRole('button', { name: '今月に戻る' }).click();
    await add(page, [TODAY], [TODAY, '同じ日']);
    await expect(star(page)).toHaveCount(1);                       // 同じ日に2つあっても星は1つ
    await expect(page.locator('.calendar-day.is-today .countdown-star')).toHaveCount(1);
  });

  test('カードの上の上下スワイプでは月が切り替わらない。マスと、カードの下の空白では今までどおり切り替わる', async ({ page }) => {
    await begin(page);
    await add(page, ['2026-12-31', '旅行']);
    await swipeOn(page, '.page .countdown', -150);
    await expect(month(page)).toHaveText('12月');
    await swipeOn(page, '.page .countdown', 100);
    await expect(month(page)).toHaveText('12月');
    await swipeOn(page, '.page .calendar-grid', -150);
    await expect(month(page)).toHaveText('1月');
    await expect(card(page)).toHaveText('旅行12月31日（木）あと6日'); // ほかの月を見ていてもカードは出る
    await swipeOn(page, '.page .calendar-rest', 150);
    await expect(month(page)).toHaveText('12月');
    // 左右のスワイプは、カードの上でもタブの移動
    const b = (await card(page).boundingBox())!;
    await swipe(page, 200, 0, { x: 100, y: b.y + b.height / 2 });
    await expect(activeTab(page)).toHaveText('予定一覧');
  });

  test('0時を過ぎると日数が変わり、指定した日の翌日になると設定も表示も消える', async ({ page }) => {
    await page.clock.install({ time: at('2026-12-30', '23:59:30') });
    await open(page);
    await add(page, ['2026-12-31', '旅行']);
    await expect(card(page)).toHaveText('旅行12月31日（木）あと1日');
    await page.clock.runFor(60_000);
    await expect(card(page)).toHaveText('旅行12月31日（木）今日です');
    await page.clock.runFor(23 * 3600_000 + 58 * 60_000);          // 12月31日 23:58:30
    await expect(card(page)).toHaveText('旅行12月31日（木）今日です');
    await page.clock.runFor(2 * 60_000);
    await expect(card(page)).toHaveCount(0);
    await expect(star(page)).toHaveCount(0);
    await expect.poll(async () => 'countdowns' in await savedData(page)).toBe(false);
  });

  test('閉じている間に過ぎた設定は、開いたときに消える', async ({ page }) => {
    await begin(page);
    await add(page, ['2026-12-31', '旅行']);
    await page.clock.setFixedTime(at('2027-01-01', '00:00:05'));
    await page.reload();
    await expect(activeTab(page)).toHaveText('カレンダー');
    await expect(card(page)).toHaveCount(0);
    await expect.poll(async () => 'countdowns' in await savedData(page)).toBe(false);
  });

  test('保存に失敗したら閉じずに知らせ、設定は変えない', async ({ page }) => {
    await begin(page);
    await add(page, ['2026-12-31', '旅行']);
    await page.evaluate(() => { IDBObjectStore.prototype.put = () => { throw new DOMException('full', 'QuotaExceededError'); }; });
    await card(page).tap();
    await expect(editor(page).getByLabel('名前')).toHaveValue('旅行');
    await editor(page).getByLabel('名前').fill('試験');
    await editor(page).getByRole('button', { name: '決定' }).click();
    await expect(editor(page).getByRole('alert')).toBeVisible();
    await editor(page).getByRole('button', { name: '削除' }).click();
    await expect(editor(page).getByRole('alert')).toBeVisible();
    await expect(card(page)).toHaveText('旅行12月31日（木）あと6日');
  });

  test('バックアップに含まれ、1つだけの古い形・設定のない古いバックアップも読める。日付を過ぎたものは捨てる', async ({ page }) => {
    await begin(page);
    await add(page, ['2026-12-31', '旅行'], ['2026-12-31', '大みそか']);
    await menuItem(page, 'バックアップ');
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('dialog', { name: 'メニュー' }).getByRole('button', { name: 'エクスポート' }).click()]);
    const chunks: Buffer[] = [];
    for await (const c of await download.createReadStream()) chunks.push(c as Buffer);
    const backup = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    expect(backup.data.countdowns.map((c: { date: string; name: string }) => [c.date, c.name])).toEqual([['2026-12-31', '旅行'], ['2026-12-31', '大みそか']]);
    const load = async (extra: object) => {
      const { countdowns: _c, ...data } = backup.data;
      await page.getByLabel('バックアップのファイル').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ ...backup, data: { ...data, ...extra } })) });
      await page.locator('dialog[open]').getByRole('button', { name: '置き換える' }).click();
      await expect(page.locator('dialog[open]')).toHaveCount(0);
    };
    await load({});
    await expect(card(page)).toHaveCount(0);
    await load({ countdowns: [...backup.data.countdowns, { id: 'old', date: '2026-12-24', name: '過ぎた' }] });
    await expect(card(page)).toHaveText(['旅行12月31日（木）あと6日', '大みそか12月31日（木）あと6日']);
    await load({ countdown: { date: '2026-12-31', name: '古い形' } });
    await expect(card(page)).toHaveText(['古い形12月31日（木）あと6日']);
    await load({ countdown: { date: '2026-12-24', name: '過ぎた' } });
    await expect(card(page)).toHaveCount(0);
    expect(await savedData(page)).not.toHaveProperty('countdowns');
  });

  for (const width of [320, 390, 412]) test(`幅 ${width}px：カード・星・入力カードが崩れない。星は予定の点の代わりに同じ場所に出て、数字・今日の丸と重ならない`, async ({ page }) => {
    const errors: string[] = [];
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('pageerror', e => errors.push(String(e)));
    await page.setViewportSize({ width, height: 780 });
    await begin(page);
    const cells = () => page.locator('.page .calendar-day').evaluateAll(els => els.map(e => { const n = e.querySelector('.day-number')!, b = n.getBoundingClientRect(), c = e.getBoundingClientRect(); return [b.x - c.x, b.y - c.y, b.width, b.height, c.width, c.height, getComputedStyle(n).fontSize]; }));
    const before = await cells();
    // 今日に予定（点）を入れて、今日を指定する
    await page.getByRole('button', { name: /^2026-12-25 今日/ }).click();
    await page.getByLabel('日付タイトル').fill('予定');
    await page.goBack();
    const cell = (date: string) => page.locator(`.page .calendar-day[aria-label^="${date}"]`);
    const center = (date: string, s: string) => cell(date).locator(s).evaluate(el => { const r = el.getBoundingClientRect(), c = el.closest('.calendar-day')!.getBoundingClientRect(); return [r.x + r.width / 2 - c.x, r.y + r.height / 2 - c.y]; });
    await expect(cell(TODAY).locator('.event-dot.visible')).toBeVisible();
    const dot = await center(TODAY, '.event-dot');
    await add(page, ['2026-12-30']);                                 // 予定のない日にも星だけが出て、ほかの日の点はそのまま
    await expect(cell('2026-12-30').locator('.countdown-star')).toBeVisible();
    await expect(cell('2026-12-30').locator('.event-dot')).toHaveCount(0);
    await expect(cell(TODAY).locator('.event-dot.visible')).toBeVisible();
    expect(await cells()).toEqual(before);
    await change(page, TODAY);
    await expect(cell('2026-12-30').locator('.countdown-star')).toHaveCount(0);
    await expect(cell(TODAY).locator('.countdown-star')).toBeVisible();
    await expect(cell(TODAY).locator('.event-dot')).toHaveCount(0); // 予定があっても点は出ない
    await expect(cell(TODAY)).toHaveClass(/is-today/);
    expect(await cells()).toEqual(before);                         // マスの数字の大きさ・位置は変わらない
    const at2 = await center(TODAY, '.countdown-star');
    expect(Math.abs(at2[0] - dot[0])).toBeLessThan(0.6);
    expect(Math.abs(at2[1] - dot[1])).toBeLessThan(0.6);
    const gap = await page.locator('.calendar-day:has(.countdown-star)').evaluate(el => {
      const box = (s: string) => el.querySelector(s)!.getBoundingClientRect(), cell = el.getBoundingClientRect(), star = box('.countdown-star'), num = box('.day-number');
      return { belowNumber: star.top - num.bottom, size: star.width, inside: star.bottom <= cell.bottom && star.left >= cell.left && star.right <= cell.right };
    });
    expect(gap.belowNumber).toBeGreaterThan(1);
    expect(gap.size).toBe(12);
    expect(gap.inside).toBe(true);
    // 長い名前・名前なし・当日・4桁の日数でも、日数と重ならず、日付と日数は折り返さない
    await change(page, '2030-12-31', 'とても長い名前の予定'.repeat(5));
    await add(page, ['2030-12-31', 'W'.repeat(60)], ['2030-12-31'], [TODAY, 'とても長い名前の予定'.repeat(5)], [TODAY]);
    const fits = await card(page).evaluateAll(els => els.map(el => {
      const r = el.getBoundingClientRect(), main = el.querySelector('.countdown-main')!.getBoundingClientRect(), days = el.querySelector('.countdown-days')!.getBoundingClientRect();
      const lines = [...el.querySelectorAll<HTMLElement>('.countdown-date, .countdown-only')].every(e => { const range = document.createRange(); range.selectNodeContents(e); const t = range.getBoundingClientRect(); return t.right <= days.left && t.height < 30; });
      return r.left >= 8 && r.right <= innerWidth - 8 && el.scrollWidth <= el.clientWidth && main.right <= days.left && days.right <= r.right - 8 && days.height < 45 && r.height <= 100 && lines;
    }));
    expect(fits).toEqual([true, true, true, true, true]);
    // 星は、1行目の文字と同じ高さ
    const level = await card(page).evaluateAll(els => els.map(el => {
      const star = el.querySelector('.countdown-mark svg')!.getBoundingClientRect(), text = el.querySelector('.countdown-name, .countdown-only')!, first = text.getClientRects()[0], line = parseFloat(getComputedStyle(text).lineHeight);
      return Math.abs((star.top + star.bottom) / 2 - (text.matches('.countdown-only') ? (first.top + first.bottom) / 2 : first.top + line / 2)) < 2.5;
    }));
    expect(level).toEqual([true, true, true, true, true]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
    // 一覧の画面と入力カード
    await menuItem(page, 'カウントダウン');
    await page.waitForFunction(() => document.getAnimations().length === 0);
    expect(await list(page).evaluate(el => [...el.querySelectorAll('.countdown-row, .countdown-row *')].every(e => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth; }) && [...el.querySelectorAll('.countdown-row-date')].every(e => e.getBoundingClientRect().height < 30))).toBe(true);
    await list(page).locator('.countdown-row').first().click();
    expect(await editor(page).evaluate(el => { const r = el.getBoundingClientRect(); return el.scrollWidth <= el.clientWidth && [...el.querySelectorAll('input, button')].every(e => { const b = e.getBoundingClientRect(); return b.left >= r.left && b.right <= r.right; }); })).toBe(true);
    expect(errors).toEqual([]);
  });
});

/* ---------- 時刻がない日の「プリセットを読み込む」（2026-12-25） ---------- */
test.describe('空の日のプリセットのボタン', () => {
  const E = (id: string, time: string, freeTitle: string) => ({ id, time, nextDay: false, freeTitle, titleId: null, elapsedTitle: '', elapsedTitleId: null });
  const PRESET = { id: 'p1', name: '平日', entries: [E('x', '08:00', '起床'), E('y', '09:00', '作業')] };
  const loadButton = (page: Page) => page.locator('.page').getByRole('button', { name: 'プリセットを読み込む', exact: true });
  const heading = (page: Page) => page.locator('.page .day-head h1');
  const entries = (page: Page) => page.locator('.page .day-detail .entry-content');
  const dialog = (page: Page) => page.getByRole('dialog', { name: 'プリセット読み込み' });
  const next = (page: Page) => page.locator('.page').getByRole('button', { name: '翌日', exact: true });
  async function seed(page: Page, change: (data: any) => void) {
    await page.clock.setFixedTime(new Date('2026-12-14T10:00:00+09:00'));
    await open(page);
    await page.getByRole('tab', { name: '毎日' }).click();
    await expect.poll(() => savedActive(page)).toBe('daily');
    const data = await savedData(page);
    change(data);
    await page.evaluate(async value => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => { const r = indexedDB.open('techo-v1', 1); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
      await new Promise<void>((resolve, reject) => { const tx = db.transaction('app', 'readwrite'); tx.objectStore('app').put(value, 'data'); tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); });
      db.close();
    }, data);
    await page.reload();
    await expect(page.getByRole('tablist')).toBeVisible();
  }
  const openDay = async (page: Page, date: string) => {
    await page.getByRole('tab', { name: 'カレンダー' }).click();
    await page.getByRole('button', { name: new RegExp(`^${date}`) }).click();
    await expect(page.locator('.page .day-detail')).toBeVisible();
  };

  test('時刻がない今日・未来の日に出る。押して選ぶと、その日に時刻が入ってボタンが消える。過去の日・時刻がある日には出ない', async ({ page }) => {
    await seed(page, data => { data.presets = [PRESET]; data.days['2026-12-14'] = { title: '出張', entries: [] }; data.days['2026-12-16'] = { title: '', entries: [E('a', '10:00', '会議')] }; });
    await openDay(page, '2026-12-14');
    await expect(loadButton(page)).toBeVisible();                 // 日付タイトルがあっても出る
    const png = await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 40; c.height = 30; c.getContext('2d')!.fillRect(0, 0, 40, 30); return c.toDataURL('image/png').split(',')[1]; });
    await page.getByRole('button', { name: '時刻を追加' }).click();
    const card = page.getByRole('dialog', { name: '新規時刻入力' });
    await card.getByLabel('画像を選択').setInputFiles([{ name: 'a.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') }]);
    await expect(page.locator('.page .day-image')).toHaveCount(1);
    if (await card.count()) await page.goBack();
    await expect(card).toHaveCount(0);
    await expect(loadButton(page)).toBeVisible();                 // 画像があっても出る
    // 見た目は「今日に戻る」と同じ枠・色・文字の大きさ
    await swipe(page, -200);
    await expect(heading(page)).toHaveText('12月15日');
    await expect(loadButton(page)).toBeVisible();
    const look = (sel: string) => page.locator(sel).evaluate(el => { const c = getComputedStyle(el); return [c.color, c.borderTopColor, c.borderTopWidth, c.fontSize]; });
    const [button, back] = [await look('.page .empty-day button'), await look('.page .day-jump-today > span')];
    expect(button).toEqual(back);
    await loadButton(page).tap();
    await expect(dialog(page)).toBeVisible();
    await page.goBack();
    await expect(dialog(page)).toHaveCount(0);
    await expect(loadButton(page)).toBeVisible();
    await loadButton(page).tap();
    await dialog(page).getByRole('button', { name: '平日を読み込む' }).tap();
    await expect(dialog(page)).toHaveCount(0);                    // 「追加／上書き」は聞かない
    await expect(entries(page)).toHaveText(['08:00起床', '09:00作業']);
    await expect(loadButton(page)).toHaveCount(0);
    await expect.poll(async () => (await savedData(page)).days['2026-12-15']?.entries.length).toBe(2);
    expect((await savedData(page)).days['2026-12-14'].entries).toHaveLength(0);
    await swipe(page, -200);
    await expect(heading(page)).toHaveText('12月16日');           // 時刻がある日
    await expect(loadButton(page)).toHaveCount(0);
    for (let i = 0; i < 3; i++) await swipe(page, 200);
    await expect(heading(page)).toHaveText('12月13日');           // 過去の日
    await expect(loadButton(page)).toHaveCount(0);
  });

  test('プリセットが1つもなければ出ない。時刻を入れると消え、全部消すとまた出る', async ({ page }) => {
    await seed(page, () => {});
    await openDay(page, '2026-12-14');
    await expect(page.locator('.page .schedule-area')).toHaveCount(1);
    await expect(loadButton(page)).toHaveCount(0);
    await seed(page, data => { data.presets = [PRESET]; });
    await openDay(page, '2026-12-14');
    await expect(loadButton(page)).toBeVisible();
    await page.getByRole('button', { name: '時刻を追加' }).click();
    const card = page.getByRole('dialog', { name: '新規時刻入力' });
    await card.getByLabel('時刻', { exact: true }).fill('12:00');
    await card.getByLabel('自由入力タイトル').fill('昼');
    await card.getByRole('button', { name: '決定' }).click();
    await expect(entries(page)).toHaveCount(1);
    await expect(loadButton(page)).toHaveCount(0);
    await menuItem(page, 'この日の予定を全削除');
    await page.getByRole('dialog', { name: '予定を全削除' }).getByRole('button', { name: '削除' }).click();
    await expect(loadButton(page)).toBeVisible();
    // プリセット編集画面には出ない
    await menuItem(page, 'プリセット管理');
    await page.getByRole('dialog', { name: 'プリセット管理' }).getByRole('button', { name: 'プリセットの編集' }).click();
    await page.getByRole('button', { name: '平日を編集' }).click();
    await expect(page.locator('.preset-detail')).toBeVisible();
    await expect(page.locator('.preset-detail').getByRole('button', { name: 'プリセットを読み込む' })).toHaveCount(0);
  });

  test('「今日の予定」タブの「翌日 ›」で表示した空の日にも出て、その日に入る', async ({ page }) => {
    await seed(page, data => { data.presets = [PRESET]; data.days['2026-12-14'] = { title: '', entries: [E('a', '09:00', '会議')] }; });
    await page.getByRole('tab', { name: '今日の予定' }).click();
    await expect(heading(page)).toHaveText('12月14日');
    await expect(loadButton(page)).toHaveCount(0);
    await next(page).click();
    await expect(heading(page)).toHaveText('12月15日');
    await loadButton(page).tap();
    await dialog(page).getByRole('button', { name: '平日を読み込む' }).tap();
    await expect(entries(page)).toHaveText(['08:00起床', '09:00作業']);
    await expect.poll(async () => (await savedData(page)).days['2026-12-15']?.entries.length).toBe(2);
    expect((await savedData(page)).days['2026-12-14'].entries).toHaveLength(1);
  });

  for (const width of [320, 390, 412]) test(`幅 ${width}px：ボタンは日付タイトルの下の中央にあり、崩れない`, async ({ page }) => {
    const errors: string[] = [];
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('pageerror', e => errors.push(String(e)));
    await page.setViewportSize({ width, height: 760 });
    await seed(page, data => { data.presets = [PRESET]; });
    await openDay(page, '2026-12-14');
    await page.waitForFunction(() => document.getAnimations().length === 0);
    const box = (await loadButton(page).boundingBox())!, meta = (await page.locator('.page .day-meta').boundingBox())!;
    expect(Math.abs(box.x + box.width / 2 - width / 2)).toBeLessThanOrEqual(1);
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(box.y).toBeGreaterThanOrEqual(meta.y + meta.height);
    expect(await loadButton(page).evaluate(el => el.scrollWidth <= el.clientWidth && el.getClientRects().length === 1)).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    expect(errors).toEqual([]);
  });
});

/* ---------- 日ごとのチェックリスト（2026-12-26） ---------- */
test.describe('日ごとのチェックリスト', () => {
  const T = '2026-12-15';
  const at = (date: string) => new Date(`${date}T10:00:00+09:00`);
  const list = (page: Page) => page.locator('.page .checklist');
  const texts = (page: Page) => list(page).locator('.row .text');
  const box = (page: Page) => page.getByRole('textbox', { name: '項目', exact: true });
  const ring = (page: Page, name: string) => list(page).getByRole('checkbox', { name, exact: true });
  const entryCard = (page: Page) => page.getByRole('dialog', { name: '新規時刻入力' });
  const listButton = (page: Page) => entryCard(page).getByRole('button', { name: 'リスト追加' });
  const E = (id: string, time: string, freeTitle: string) => ({ id, time, nextDay: false, freeTitle, titleId: null, elapsedTitle: '', elapsedTitleId: null });
  const I = (text: string, done = false) => ({ id: text, text, done });
  const saved = async (page: Page, date = T) => ((await savedData(page)).days[date]?.checklist ?? []).map((i: { text: string; done: boolean }) => `${i.done ? '✓' : ''}${i.text}`);
  const openDay = async (page: Page, date = T) => {
    await page.getByRole('tab', { name: 'カレンダー' }).click();
    const back = page.getByRole('button', { name: 'カレンダーに戻る' });
    if (await back.isVisible()) await back.click();
    await page.getByRole('button', { name: new RegExp(`^${date}`) }).click();
  };
  const addCard = async (page: Page) => { await page.getByRole('button', { name: '時刻を追加' }).click(); await expect(entryCard(page)).toBeVisible(); };
  /** 保存データを差し替えて開き直す。 */
  async function begin(page: Page, change: (data: any) => void = () => {}, date = T) {
    await page.clock.setFixedTime(at(date));
    await open(page);
    await page.getByRole('tab', { name: '毎日' }).click();
    await expect.poll(() => savedActive(page)).toBe('daily');
    const data = await savedData(page);
    change(data);
    await store(page, 'data', data);
    await page.reload();
    await expect(page.getByRole('tablist')).toBeVisible();
  }
  const store = (page: Page, key: string, value?: unknown) => page.evaluate(async ([key, value]) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => { const r = indexedDB.open('techo-v1', 1); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
    await new Promise<void>((resolve, reject) => { const tx = db.transaction('app', 'readwrite'), s = tx.objectStore('app'); if (value === undefined) s.delete(key as string); else s.put(value, key as string); tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); });
    db.close();
  }, [key, value] as const);
  const marker = (page: Page) => page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => { const r = indexedDB.open('techo-v1', 1); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
    const value = await new Promise(resolve => { const r = db.transaction('app').objectStore('app').get('cleanup:checklists'); r.onsuccess = () => resolve(r.result ?? null); });
    db.close(); return value;
  });

  test('「リスト追加」で作るとすぐ入力でき、追加（＋・改行）・修正・チェック・削除ができる。全部チェックしても残り、最後の項目を消すとなくなる', async ({ page }) => {
    await begin(page, d => { d.days[T] = { title: '', entries: [E('a', '08:00', '家')] }; });
    await openDay(page);
    await expect(list(page)).toHaveCount(0);
    await addCard(page);
    const image = entryCard(page).getByRole('button', { name: '画像追加' });
    const [l, i] = [(await listButton(page).boundingBox())!, (await image.boundingBox())!];
    expect(l.x + l.width).toBeLessThan(i.x);
    expect([l.y, l.height]).toEqual([i.y, i.height]);
    await listButton(page).tap();
    await expect(entryCard(page)).toHaveCount(0);
    await expect(box(page)).toBeFocused();
    await expect(list(page)).toContainText('チェックリスト');
    await page.keyboard.type('傘');
    await page.keyboard.press('Enter');
    await expect(box(page)).toHaveValue('');
    await expect(box(page)).toBeFocused();
    await page.keyboard.type('財布');
    await list(page).getByRole('button', { name: '項目を追加' }).tap();
    await expect(box(page)).toBeFocused();
    await expect(box(page)).toHaveValue('');
    await page.keyboard.type('鍵');
    // 途中の項目で改行すると、すぐ下に入る
    await texts(page).filter({ hasText: '傘' }).tap();
    await expect(box(page)).toHaveValue('傘');
    await page.keyboard.type('（折りたたみ）');
    await page.keyboard.press('Enter');
    await page.keyboard.type('本');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');                            // 空のまま改行：入力を終える
    await expect(box(page)).toHaveCount(0);
    await expect(texts(page)).toHaveText(['傘（折りたたみ）', '本', '財布', '鍵']);
    // 時刻の下に出る
    expect((await list(page).boundingBox())!.y).toBeGreaterThan((await page.locator('.page .timeline').boundingBox())!.y);
    // チェックしても、その場に薄い文字で残る
    await ring(page, '本').tap();
    await expect(ring(page, '本')).toHaveAttribute('aria-checked', 'true');
    await expect(texts(page)).toHaveText(['傘（折りたたみ）', '本', '財布', '鍵']);
    const color = (n: number) => texts(page).nth(n).evaluate(e => getComputedStyle(e).color);
    expect(await color(1)).not.toBe(await color(0));
    expect(await list(page).locator('.row.done .check svg').evaluate(e => getComputedStyle(e).color)).toBe('rgb(165, 143, 240)');
    await expect.poll(() => saved(page)).toEqual(['傘（折りたたみ）', '✓本', '財布', '鍵']);
    await ring(page, '本').tap();
    await expect(ring(page, '本')).toHaveAttribute('aria-checked', 'false');
    for (const name of ['傘（折りたたみ）', '本', '財布', '鍵']) await ring(page, name).tap();
    await expect(list(page).locator('.row.done')).toHaveCount(4);
    // 開き直しても残る。すでにあるので「リスト追加」は出ない。「今日の予定」タブでも同じもの
    await expect.poll(() => saved(page)).toEqual(['✓傘（折りたたみ）', '✓本', '✓財布', '✓鍵']);
    await page.reload();
    await page.getByRole('tab', { name: '今日の予定' }).click();
    await expect(texts(page)).toHaveText(['傘（折りたたみ）', '本', '財布', '鍵']);
    await addCard(page);
    await expect(image).toBeVisible();
    await expect(listButton(page)).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(entryCard(page)).toHaveCount(0);
    // 文字を空にして確定すると消える。最後の1つを消すとチェックリストがなくなり、また作れる
    for (let n = 4; n > 0; n--) {
      await texts(page).first().tap();
      await box(page).fill('');
      await page.locator('.page .day-head h1').tap();
      await expect(texts(page)).toHaveCount(n - 1);
    }
    await expect(list(page)).toHaveCount(0);
    await expect.poll(async () => (await savedData(page)).days[T]).not.toHaveProperty('checklist');
    await addCard(page);
    await expect(listButton(page)).toBeVisible();
    // 何も入力せずに終えると、作らなかったことになる
    await listButton(page).tap();
    await expect(box(page)).toBeFocused();
    await page.locator('.page .day-head h1').tap();
    await expect(list(page)).toHaveCount(0);
  });

  test('「リスト追加」は前日・今日・未来の日に出て、前々日以前には出ない。入力の途中で閉じても文字は残り、空の項目は残らない', async ({ page }) => {
    await begin(page);
    for (const [date, n] of [['2026-12-13', 0], ['2026-12-14', 1], ['2026-12-20', 1]] as const) {
      await openDay(page, date);
      await addCard(page);
      await expect(listButton(page)).toHaveCount(n);
      await page.keyboard.press('Escape');
      await expect(entryCard(page)).toHaveCount(0);
    }
    await addCard(page);
    await listButton(page).tap();
    await expect(box(page)).toBeFocused();
    await page.keyboard.type('水筒');
    await page.reload();                                           // 確定する前に閉じた
    await openDay(page, '2026-12-20');
    await expect(texts(page)).toHaveText(['水筒']);
    await list(page).getByRole('button', { name: '項目を追加' }).tap();
    await expect(box(page)).toBeFocused();
    await page.reload();
    await openDay(page, '2026-12-20');
    await expect(texts(page)).toHaveText(['水筒']);
    // 入力したまま日付を移っても確定する
    await texts(page).first().tap();
    await page.keyboard.type('2本');
    await swipe(page, -200, 0, { x: 300, y: 600 });
    await expect(page.locator('.page .day-head h1')).toHaveText('12月21日');
    await expect(list(page)).toHaveCount(0);
    await expect.poll(() => saved(page, '2026-12-20')).toEqual(['水筒2本']);
  });

  test('前日より前の日のチェックリストを1日1回だけ自動で消す。予定は残し、失敗しても知らせず、次に開いたときにまた試す', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.addInitScript(() => {
      const put = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function (this: IDBObjectStore, value: unknown, key?: IDBValidKey) {
        if (key === 'data' && localStorage.getItem('test-fail') === '1') throw new DOMException('full', 'QuotaExceededError');
        return put.call(this, value, key);
      };
    });
    await begin(page);
    await expect.poll(() => marker(page)).toBe(T);
    const data = await savedData(page);
    data.days = { '2026-12-12': { title: '', entries: [], checklist: [I('古い')] }, '2026-12-13': { title: '前々日', entries: [E('a', '08:00', '家')], checklist: [I('古い')] },
      '2026-12-14': { title: '', entries: [], checklist: [I('前日')] }, [T]: { title: '', entries: [], checklist: [I('今日')] }, '2026-12-16': { title: '', entries: [], checklist: [I('明日')] } };
    const left = async () => Object.entries((await savedData(page)).days).filter(([, d]) => (d as { checklist?: unknown }).checklist).map(([k]) => k).sort();
    // 今日はもう行ったので消えない
    await store(page, 'data', data);
    await page.reload();
    await expect(page.getByRole('tablist')).toBeVisible();
    await page.waitForTimeout(1200);
    expect(await left()).toEqual(['2026-12-12', '2026-12-13', '2026-12-14', T, '2026-12-16']);
    // まだ行っていないとき：保存に失敗したら何も知らせず、記録も残さない
    await store(page, 'cleanup:checklists');
    await page.evaluate(() => localStorage.setItem('test-fail', '1'));
    await page.reload();
    await expect(page.getByRole('tablist')).toBeVisible();
    await page.waitForTimeout(1200);
    await expect(page.getByRole('alert')).toHaveCount(0);
    expect(await marker(page)).toBeNull();
    expect(await left()).toHaveLength(5);
    await page.evaluate(() => localStorage.removeItem('test-fail'));
    await page.reload();
    await expect.poll(left).toEqual(['2026-12-14', T, '2026-12-16']);
    await expect.poll(() => marker(page)).toBe(T);
    expect((await savedData(page)).days['2026-12-13']).toEqual({ title: '前々日', entries: [E('a', '08:00', '家')] });
    // 日が変わるとまた行う
    await page.clock.setFixedTime(at('2026-12-16'));
    await page.reload();
    await expect.poll(left).toEqual([T, '2026-12-16']);
    expect(errors).toEqual([]);
  });

  test('プリセット：項目の文字だけを保存し、未チェックで入る。上書き・追加・空の日のボタン。チェックリストのない古いプリセットもそのまま使える', async ({ page }) => {
    await begin(page, d => {
      d.days[T] = { title: '', entries: [E('a', '08:00', '家')], checklist: [I('傘', true), I('財布')] };
      d.days['2026-12-17'] = { title: '', entries: [E('b', '09:00', '会社')], checklist: [I('財布', true), I('本')] };
      d.days['2026-12-18'] = { title: '', entries: [], checklist: [I('財布', true), I('本')] };
      const { id: _i, ...old } = E('', '10:00', '昔の');
      d.presets = [{ id: 'old', name: '古い型', entries: [old] }];
    });
    const manager = (page: Page) => page.getByRole('dialog', { name: 'プリセット管理' }), loader = page.getByRole('dialog', { name: 'プリセット読み込み' });
    const load = async (name: string, mode?: string) => {
      await menuItem(page, 'プリセット管理');
      await manager(page).getByRole('button', { name: 'プリセット読み込み' }).click();
      await loader.getByRole('button', { name: `${name}を読み込む` }).click();
      if (mode) await loader.getByRole('button', { name: mode, exact: true }).click();
      await expect(loader).toHaveCount(0);
    };
    await openDay(page);
    await menuItem(page, 'プリセット管理');
    await manager(page).getByRole('button', { name: 'プリセット作成' }).click();
    const create = page.getByRole('dialog', { name: 'プリセット作成' });
    await create.getByLabel('プリセット名').fill('通勤');
    await create.getByRole('button', { name: '保存' }).click();
    await expect(create).toHaveCount(0);
    expect((await savedData(page)).presets.map((p: { checklist?: string[] }) => p.checklist)).toEqual([undefined, ['傘', '財布']]);
    // 空の日のボタンから
    await openDay(page, '2026-12-16');
    await page.getByRole('button', { name: 'プリセットを読み込む' }).click();
    await loader.getByRole('button', { name: '通勤を読み込む' }).click();
    await expect(texts(page)).toHaveText(['傘', '財布']);
    await expect(list(page).locator('.row.done')).toHaveCount(0);
    // 追加：後ろに足す（同じ文字は足さない。チェックはそのまま）
    await openDay(page, '2026-12-17');
    await load('通勤', '追加');
    await expect(texts(page)).toHaveText(['財布', '本', '傘']);
    await expect(list(page).locator('.row.done')).toHaveText(['財布']);
    // 古いプリセットの上書きでは、チェックリストは変わらない
    await load('古い型', '上書き');
    await expect(page.locator('.page .entry-content')).toHaveText(['10:00昔の']);
    await expect(texts(page)).toHaveText(['財布', '本', '傘']);
    await load('通勤', '上書き');
    await expect(texts(page)).toHaveText(['傘', '財布']);
    await expect(list(page).locator('.row.done')).toHaveCount(0);
    // 時刻がなくチェックリストだけの日：聞かずに後ろに足す。プリセットは作れない
    await openDay(page, '2026-12-18');
    await menuItem(page, 'プリセット管理');
    await expect(manager(page).getByRole('button', { name: 'プリセット作成' })).toBeDisabled();
    await page.keyboard.press('Escape');
    await load('通勤');
    await expect(texts(page)).toHaveText(['財布', '本', '傘']);
  });

  test('プリセット編集画面：○ なしで表示し、追加・修正・削除をすぐ保存する。「リスト追加」はないときだけ出る', async ({ page }) => {
    await begin(page, d => { const { id: _i, ...e } = E('', '10:00', '家'); d.presets = [{ id: 'p', name: '通勤', entries: [e] }]; });
    await page.getByRole('tab', { name: 'カレンダー' }).click();
    const edit = page.getByRole('dialog', { name: '通勤' }), rows = edit.locator('.checklist .row .text'), now = async () => (await savedData(page)).presets[0].checklist;
    const openPreset = async () => { await menuItem(page, 'プリセット管理'); await page.getByRole('dialog', { name: 'プリセット管理' }).getByRole('button', { name: '通勤を編集' }).click(); };
    await openPreset();
    await expect(edit.locator('.checklist')).toHaveCount(0);
    await edit.getByRole('button', { name: '時刻を追加' }).click();
    await expect(entryCard(page).getByRole('button', { name: '画像追加' })).toHaveCount(0);
    await listButton(page).tap();
    await expect(box(page)).toBeFocused();
    await page.keyboard.type('傘');
    await page.keyboard.press('Enter');
    await page.keyboard.type('財布');
    await expect.poll(now).toEqual(['傘', '財布']);
    await edit.getByRole('button', { name: '項目を追加' }).tap();
    await page.keyboard.type('鍵');
    await rows.first().tap();
    await box(page).fill('折りたたみ傘');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');
    await expect(rows).toHaveText(['折りたたみ傘', '財布', '鍵']);
    await expect(edit.getByRole('checkbox')).toHaveCount(0);
    await rows.nth(1).tap();
    await box(page).fill('');
    await page.keyboard.press('Enter');
    await expect.poll(now).toEqual(['折りたたみ傘', '鍵']);
    // 時刻を足してもチェックリストは残る。すでにあるので「リスト追加」は出ない
    await edit.getByRole('button', { name: '時刻を追加' }).click();
    await expect(listButton(page)).toHaveCount(0);
    await entryCard(page).getByLabel('時刻', { exact: true }).fill('11:00');
    await entryCard(page).getByLabel('自由入力タイトル').fill('会社');
    await entryCard(page).getByRole('button', { name: '決定' }).click();
    await expect(edit.locator('.entry-content')).toHaveCount(2);
    await expect.poll(now).toEqual(['折りたたみ傘', '鍵']);
    // 入力の途中で戻っても残る
    await rows.nth(1).tap();
    await page.keyboard.type('束');
    await edit.getByRole('button', { name: '戻る' }).click();
    await expect(edit).toHaveCount(0);
    await page.goBack();
    await openPreset();
    await expect(rows).toHaveText(['折りたたみ傘', '鍵束']);
    for (let n = 2; n > 0; n--) { await rows.first().tap(); await box(page).fill(''); await page.keyboard.press('Enter'); await expect(rows).toHaveCount(n - 1); }
    await expect(edit.locator('.checklist')).toHaveCount(0);
    await expect.poll(now).toBeUndefined();
  });

  test('チェックリストだけの今日：「今日の予定」タブが出て、カレンダーの点は付かない。全削除で残り、AI確認用コピーに入らない。バックアップで戻せる', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await begin(page, d => { d.days[T] = { title: '', entries: [], checklist: [I('傘', true), I('財布')] }; });
    expect(await tabNames(page)).toContain('今日の予定');
    await page.getByRole('tab', { name: 'カレンダー' }).click();
    await expect(page.locator('.page .calendar-day.is-today')).toHaveAttribute('aria-label', `${T} 今日`);
    await expect(page.locator('.page .calendar-day.is-today .event-dot.visible')).toHaveCount(0);
    await openDay(page);
    await addCard(page);
    await entryCard(page).getByLabel('時刻', { exact: true }).fill('08:00');
    await entryCard(page).getByLabel('自由入力タイトル').fill('家');
    await entryCard(page).getByRole('button', { name: '決定' }).click();
    await menuItem(page, 'AI確認用コピー');
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toContain('08:00　家');
    expect(await page.evaluate(() => navigator.clipboard.readText())).not.toContain('財布');
    await menuItem(page, 'この日の予定を全削除');
    await page.locator('dialog[open]').getByRole('button', { name: /削除/ }).last().click();
    await expect(page.locator('.page .entry-content')).toHaveCount(0);
    await expect(texts(page)).toHaveText(['傘', '財布']);
    await menuItem(page, 'バックアップ');
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('dialog', { name: 'メニュー' }).getByRole('button', { name: 'エクスポート' }).click()]);
    const chunks: Buffer[] = [];
    for await (const c of await download.createReadStream()) chunks.push(c as Buffer);
    const backup = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    expect(backup.data.days[T].checklist.map((i: { text: string; done: boolean }) => [i.text, i.done])).toEqual([['傘', true], ['財布', false]]);
    const load = async (data: unknown) => {
      await page.getByLabel('バックアップのファイル').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ ...backup, data })) });
      await page.locator('dialog[open]').getByRole('button', { name: '置き換える' }).click();
      await expect(page.locator('dialog[open]')).toHaveCount(0);
    };
    await load({ ...backup.data, days: { [T]: { title: '古い形', entries: [] } } });
    await openDay(page);
    await expect(page.getByLabel('日付タイトル')).toHaveValue('古い形');
    await expect(list(page)).toHaveCount(0);
    await load(backup.data);
    await openDay(page);
    await expect(texts(page)).toHaveText(['傘', '財布']);
    await expect(list(page).locator('.row.done')).toHaveText(['傘']);
  });

  for (const width of [320, 390, 412]) test(`幅 ${width}px：ボタン・チェックリストが崩れない`, async ({ page }) => {
    const errors: string[] = [];
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('pageerror', e => errors.push(String(e)));
    await page.setViewportSize({ width, height: 780 });
    const long = 'とても長い持ち物の名前'.repeat(5);
    await begin(page, d => {
      d.days[T] = { title: '出張', entries: [E('a', '08:00', '家'), E('b', '09:00', '駅')], checklist: [I('傘', true), I(long), I('W'.repeat(60))] };
      const { id: _i, ...e } = E('', '10:00', '家');
      d.presets = [{ id: 'p', name: '通勤', entries: [e], checklist: ['傘', long] }];
    });
    const fits = (sel: string) => page.evaluate(sel => document.documentElement.scrollWidth <= innerWidth &&
      [...document.querySelectorAll(sel)].every(e => { const r = e.getBoundingClientRect(); return r.width === 0 || (r.left >= -0.5 && r.right <= innerWidth + 0.5); }), sel);
    await openDay(page);
    await expect(texts(page)).toHaveCount(3);
    expect(await fits('.page .checklist, .page .checklist *')).toBe(true);
    await openDay(page, '2026-12-16');
    await addCard(page);
    expect(await fits('dialog[open] *')).toBe(true);
    await listButton(page).tap();
    await box(page).fill(long);
    expect(await fits('.page .checklist, .page .checklist *')).toBe(true);
    await menuItem(page, 'プリセット管理');
    await page.getByRole('button', { name: 'プリセットの編集' }).click();
    await page.getByRole('button', { name: '通勤を編集' }).click();
    await expect(page.locator('.screen .checklist .text')).toHaveCount(2);
    await page.waitForFunction(() => document.getAnimations().length === 0);
    expect(await fits('.screen .checklist, .screen .checklist *')).toBe(true);
    expect(errors).toEqual([]);
  });
});

/* ---------- 「今日の予定」タブで、過ぎた予定を隠す（2026-12-26） ---------- */
test.describe('過ぎた予定を隠す', () => {
  const D = '2026-12-20', NEXT = '2026-12-21';
  const E = (time: string, freeTitle: string, nextDay = false) => ({ id: `${time}${nextDay}`, time, nextDay, freeTitle, titleId: null, elapsedTitle: '', elapsedTitleId: null });
  const DAY = [E('08:00', '起床'), E('09:00', '家'), E('10:00', '駅'), E('12:00', '会社'), E('00:30', '帰宅', true)];
  const at = (time: string) => new Date(`${D}T${time}+09:00`);
  const times = (page: Page) => page.locator('.page .entry-content .entry-title');
  const elapsed = (page: Page) => page.locator('.page .elapsed-row');
  const button = (page: Page) => page.locator('.page .day-past');
  const heading = (page: Page) => page.locator('.page .day-head h1');
  const ALL = ['起床', '家', '駅', '会社', '帰宅'];
  async function seed(page: Page, time: string, entries: object[] = DAY) {
    await page.clock.setFixedTime(at(time));
    await open(page);
    await page.getByRole('tab', { name: '毎日' }).click();
    await expect.poll(() => savedActive(page)).toBe('daily');
    const data = await savedData(page);
    data.days = { [D]: { title: '旅行', entries, checklist: [{ id: 'c', text: '傘', done: false }] }, [NEXT]: { title: '', entries: DAY } };
    data.presets = [{ id: 'p', name: '通勤', entries: DAY.map(({ id: _i, ...e }) => e) }];
    data.activeId = 'today';
    await page.evaluate(async value => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => { const r = indexedDB.open('techo-v1', 1); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
      await new Promise<void>((resolve, reject) => { const tx = db.transaction('app', 'readwrite'); tx.objectStore('app').put(value, 'data'); tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); });
      db.close();
    }, data);
    await page.reload();
    await expect(activeTab(page)).toHaveText('今日の予定');
  }
  const comeBack = async (page: Page, time: string) => {
    await page.clock.setFixedTime(at(time));
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  };

  test('直前の時刻より上の時刻と経過時間を順に隠す。最初の時刻より前は隠さず、最後の時刻を過ぎたら最後だけ。件数も合う', async ({ page }) => {
    await seed(page, '07:59:00');
    for (const [time, rows, gaps, label] of [
      ['07:59:00', ALL, 4, null], ['08:00:00', ALL, 4, null], ['08:59:59', ALL, 4, null],
      ['09:00:00', ALL.slice(1), 3, '過去 1'], ['11:59:00', ALL.slice(2), 2, '過去 2'],
      ['12:00:00', ALL.slice(3), 1, '過去 3'], ['23:59:00', ALL.slice(3), 1, '過去 3'], // 翌日 0:30 はまだ先
    ] as const) {
      await comeBack(page, time);
      await expect(times(page)).toHaveText([...rows]);
      await expect(elapsed(page)).toHaveCount(gaps);
      if (label) await expect(button(page)).toHaveText(label); else await expect(button(page)).toHaveCount(0);
    }
    await expect(page.locator('.page .timeline-row').nth(1).locator('.current-icon')).toBeVisible(); // 「▶」は直前の時刻のすぐ下
    await expect(page.locator('.page .day-remain')).toHaveText('あと0:31');
    await expect(page.locator('.page .checklist')).toContainText('傘');
    expect((await savedData(page)).days[D].entries).toHaveLength(5); // データは変えない
    await seed(page, '13:00:00', DAY.slice(0, 4));
    await expect(times(page)).toHaveText(['会社']);
    await expect(elapsed(page)).toHaveCount(0);
    await expect(button(page)).toHaveText('過去 3');
  });

  test('開いたまま分が変わると、過ぎた予定が隠れる', async ({ page }) => {
    await seed(page, '08:30:00');
    await page.clock.install({ time: at('09:59:30') });
    await page.reload();
    await expect(times(page)).toHaveText(ALL.slice(1));
    await page.clock.runFor(40000);
    await expect(times(page)).toHaveText(ALL.slice(2));
    await expect(button(page)).toHaveText('過去 2');
  });

  test('「過去」で表示し「隠す」で戻す。時刻が過ぎても表示のまま。タブを移る・開き直すと隠れる。ほかの画面では隠れない', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await seed(page, '10:30:00');
    await button(page).tap();
    await expect(button(page)).toHaveText('隠す');
    await expect(times(page)).toHaveText(ALL);
    await expect(elapsed(page)).toHaveCount(4);
    await comeBack(page, '12:30:00');
    await expect(page.locator('.page .day-remain')).toHaveText('あと12:00');
    await expect(times(page)).toHaveText(ALL);
    await button(page).tap();
    await expect(button(page)).toHaveText('過去 3');
    await expect(times(page)).toHaveText(ALL.slice(3));
    // 隠れていてもコピーには入る
    await menuItem(page, 'AI確認用コピー');
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toContain('起床');
    // 翌日は全部。今日に戻っても表示の状態は変わらない
    await button(page).tap();
    await page.getByRole('button', { name: '翌日', exact: true }).tap();
    await expect(heading(page)).toHaveText('12月21日');
    await expect(times(page)).toHaveText(ALL);
    await expect(button(page)).toHaveCount(0);
    await page.getByRole('button', { name: '今日に戻る' }).tap();
    await expect(heading(page)).toHaveText('12月20日');
    await expect(button(page)).toHaveText('隠す');
    // カレンダー・予定一覧から開いた今日は全部
    for (const tab of ['カレンダー', '予定一覧']) {
      await page.getByRole('tab', { name: tab }).click();
      await page.locator('.page').getByRole('button', { name: tab === 'カレンダー' ? new RegExp(`^${D}`) : /旅行/ }).first().click();
      await expect(heading(page)).toHaveText('12月20日');
      await expect(times(page)).toHaveText(ALL);
      await expect(button(page)).toHaveCount(0);
    }
    await page.getByRole('tab', { name: '今日の予定' }).click();
    await expect(button(page)).toHaveText('過去 3');
    await expect(times(page)).toHaveText(ALL.slice(3));
    await button(page).tap();
    await expect(times(page)).toHaveText(ALL);
    await page.reload();
    await expect(button(page)).toHaveText('過去 3');
    // プリセットの編集画面も全部
    await menuItem(page, 'プリセット管理');
    await page.getByRole('button', { name: 'プリセットの編集' }).click();
    await page.getByRole('button', { name: '通勤を編集' }).click();
    await expect(page.getByRole('dialog', { name: '通勤' }).locator('.entry-content')).toHaveCount(5);
    await page.goBack(); await page.goBack(); await page.goBack();
    await expect(page.locator('dialog[open]')).toHaveCount(0);
    // 全削除は、隠れている予定も消す
    await menuItem(page, 'この日の予定を全削除');
    await page.locator('dialog[open]').getByRole('button', { name: /削除/ }).last().click();
    await expect(button(page)).toHaveCount(0);
    await expect.poll(async () => (await savedData(page)).days[D].entries).toEqual([]);
  });

  for (const width of [320, 390, 412]) test(`幅 ${width}px：見た目が「翌日 ›」と同じで、タイトル・「過去」・＋ が重ならない`, async ({ page }) => {
    const errors: string[] = [];
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('pageerror', e => errors.push(String(e)));
    await page.setViewportSize({ width, height: 780 });
    await seed(page, '23:50:00', [...Array.from({ length: 12 }, (_, i) => E(`${String(i + 6).padStart(2, '0')}:00`, `予定${i}`)), E('00:30', '帰宅', true)]);
    await expect(button(page)).toHaveText('過去 11');
    const look = (sel: string) => page.locator(sel).evaluate(e => {
      const pick = (el: Element) => { const s = getComputedStyle(el); return [s.color, s.fontSize, s.fontWeight, s.padding, s.border, s.borderRadius, s.backgroundColor, s.lineHeight, el.getBoundingClientRect().height]; };
      return [pick(e), pick(e.firstElementChild!)];
    });
    for (const text of ['過去 11', '隠す']) {
      await expect(button(page)).toHaveText(text);
      expect(await look('.page .day-past')).toEqual(await look('.page .day-jump[aria-label="翌日"]'));
      const [t, b, p] = await Promise.all([page.locator('.page').getByLabel('日付タイトル'), button(page), page.locator('.page .add-time')].map(async l => (await l.boundingBox())!));
      expect(t.width).toBeGreaterThanOrEqual(140);
      expect(t.x + t.width).toBeLessThanOrEqual(b.x);
      expect(p.x - (b.x + b.width)).toBeGreaterThanOrEqual(8);
      expect(Math.min(b.width, b.height, p.width, p.height)).toBeGreaterThanOrEqual(44);
      expect(p.x + p.width).toBeLessThanOrEqual(width);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      await button(page).tap();
    }
    expect(errors).toEqual([]);
  });
});

/* ---------- 交通ICタブ（2026-12-27） ---------- */
test.describe('交通IC', () => {
  const TODAY = '2026-12-27';
  const tab = (page: Page) => page.getByRole('tab', { name: '交通IC' });
  const card = (page: Page, name: 'すべて' | 'PASMO' | 'Suica') => page.locator('.page').getByRole('radio', { name, exact: true });
  const now = (page: Page) => page.locator('.page .cash-last-value');
  const rows = (page: Page) => page.locator('.page .cash-row').evaluateAll(els => els.map(e => e.getAttribute('aria-label')));
  const dialog = (page: Page, name: string | RegExp) => page.getByRole('dialog', { name, exact: true });
  const add = (page: Page) => page.getByRole('button', { name: '利用・チャージを記録' });
  const R = (id: string, date: string, kind: 'out' | 'in', amount: number, memo = kind === 'out' ? '交通費' : '') => ({ id, date, kind, amount, memo });
  async function put(page: Page, change: (data: any) => void) {
    await page.clock.setFixedTime(new Date(`${TODAY}T10:00:00+09:00`));
    await open(page);
    await page.getByRole('tab', { name: '毎日' }).click();
    await expect.poll(() => savedActive(page)).toBe('daily');
    const data = await savedData(page);
    change(data);
    await page.evaluate(async value => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => { const r = indexedDB.open('techo-v1', 1); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
      await new Promise<void>((resolve, reject) => { const tx = db.transaction('app', 'readwrite'); tx.objectStore('app').put(value, 'data'); tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); });
      db.close();
    }, data);
    await page.reload();
    await expect(page.getByRole('tablist')).toBeVisible();
  }
  const FULL = (d: any) => {
    d.cash = { start: 9000, records: [R('x', TODAY, 'out', 100, '現金')], checkedAt: 5 };
    d.ic = {
      pasmo: { start: 1000, records: [R('p1', '2026-10-05', 'out', 200), R('p2', '2026-11-05', 'in', 3000), R('p3', TODAY, 'out', 178, '電車')] },
      suica: { start: 500, records: [R('s1', '2026-11-20', 'out', 100), R('s2', TODAY, 'in', 2000, '駅')] },
    };
  };

  test('最初の残高・記録・修正・削除をカードごとに別々に行う。初期値は「利用」、色、残高チェックはない。現金管理は変わらない', async ({ page }) => {
    await put(page, d => { d.cash = { start: 9000, records: [], checkedAt: 5 }; });
    await tab(page).click();
    await expect(page.locator('.titlebar h1')).toHaveText('交通IC');
    await expect(tab(page).locator('.badge')).toHaveCount(0);
    await expect(page.locator('.page .ic-cards button')).toHaveText(['すべて', 'PASMO', 'Suica']);
    await expect(card(page, 'すべて')).toHaveAttribute('aria-checked', 'true');
    // 2枚とも最初の残高がないときは、「すべて」でも案内を出す
    await expect(page.locator('.page .cash-start')).toHaveText('上の「PASMO」か「Suica」を選んで、最初の残高を入力してください');
    await expect(add(page)).toHaveCount(0);
    await card(page, 'PASMO').tap();
    const begin = async (amount: string) => {
      await expect(page.getByText('最初の残高を入力してください')).toBeVisible();
      await expect(add(page)).toHaveCount(0);
      await page.getByRole('textbox', { name: '最初の残高' }).fill(amount);
      await page.getByRole('button', { name: '決定' }).click();
      await expect(add(page)).toBeVisible();
    };
    const record = async (name: string, amount: string, memo: string, charge = false) => {
      await add(page).tap();
      const c = dialog(page, `${name}の記録`);
      await expect(c.getByRole('radio')).toHaveText(['利用', 'チャージ']);
      await expect(c.getByRole('radio', { name: '利用' })).toHaveAttribute('aria-checked', 'true');
      await expect(c.getByLabel('金額', { exact: true })).toBeFocused();
      await expect(c.getByLabel('日付')).toHaveAttribute('max', TODAY);
      if (charge) await c.getByRole('radio', { name: 'チャージ' }).tap();
      await c.getByLabel('金額', { exact: true }).fill(amount);
      await c.getByLabel('内容').fill(memo);
      await c.getByRole('button', { name: '決定' }).click();
      await expect(c).toHaveCount(0);
    };
    await begin('1000');
    await record('PASMO', '178', '電車');
    await record('PASMO', '3000', '駅', true);
    expect(await rows(page)).toEqual(['12/27　駅　3,000円　チャージ', '12/27　電車　178円　利用']);
    await expect(now(page)).toHaveText('3,822円');
    const color = (s: string) => page.locator(s).first().evaluate(e => getComputedStyle(e).color);
    const cssVar = (name: string) => page.evaluate(n => { const e = document.createElement('span'); e.style.color = `var(${n})`; document.body.append(e); const c = getComputedStyle(e).color; e.remove(); return c; }, name);
    expect(await color('.page .ic-item.out')).toBe(await cssVar('--red'));
    expect(await color('.page .ic-item.in')).toBe(await cssVar('--s-saturday'));
    expect(await color('.page .ic-cards .on')).toBe(await cssVar('--accent-text'));
    await expect(page.locator('.page .cash-check')).toHaveCount(0);
    // Suica は別
    await card(page, 'Suica').tap();
    await begin('500');
    await expect(page.locator('.page .cash-empty')).toHaveText('12月の記録はありません');
    await record('Suica', '700', 'バス');
    await expect(now(page)).toHaveText('−200円');
    expect(await color('.page .cash-last-value')).toBe(await cssVar('--red'));
    await page.locator('.page .cash-row').tap();
    await dialog(page, 'Suicaの記録の修正').getByLabel('金額', { exact: true }).fill('300');
    await dialog(page, 'Suicaの記録の修正').getByRole('button', { name: '決定' }).click();
    await expect(now(page)).toHaveText('200円');
    await card(page, 'PASMO').tap();
    await expect(now(page)).toHaveText('3,822円');
    await page.getByRole('button', { name: '12/27　電車' }).tap();
    await dialog(page, 'PASMOの記録の修正').getByRole('button', { name: '削除' }).click();
    await dialog(page, 'PASMOの記録を削除').getByRole('button', { name: '削除' }).click();
    await expect(now(page)).toHaveText('4,000円');
    const data = await savedData(page);
    expect([data.ic.pasmo.start, data.ic.suica.start]).toEqual([1000, 500]);
    expect([data.ic.pasmo, data.ic.suica].map((c: any) => c.records.map((r: any) => [r.kind, r.amount, r.memo]))).toEqual([[['in', 3000, '駅']], [['out', 300, 'バス']]]);
    expect(data.cash).toEqual({ start: 9000, records: [], checkedAt: 5 });
  });

  test('開くたびに「すべて」。タップ・スワイプで戻ったとき、メモを作って消したとき、開き直したときも。スワイプはタブの移動。並び替えと「初めに開くタブ」で選べる', async ({ page }) => {
    await put(page, FULL);
    const suica = async () => { await card(page, 'Suica').tap(); await expect(now(page)).toHaveText('2,400円'); };
    const all = async () => { await expect(card(page, 'すべて')).toHaveAttribute('aria-checked', 'true'); await expect(now(page)).toHaveText('6,022円'); };
    await tab(page).click();
    await all(); await suica();
    await page.getByRole('tab', { name: '現金管理' }).click();
    await expect(page.locator('.page .cash-check')).toBeVisible();
    await expect(now(page)).toHaveText('8,900円');
    await tab(page).click();
    await all(); await suica();
    await swipe(page, 250);
    await expect(activeTab(page)).toHaveText('残高確認');
    await swipe(page, -250);
    await expect(activeTab(page)).toHaveText('交通IC');
    await all(); await suica();
    await menuItem(page, '新規メモを作成');
    await expect(page.getByRole('textbox', { name: 'タイトル' })).toBeFocused();
    await page.keyboard.press('Enter');
    await menuItem(page, 'このタブを削除');
    await expect(activeTab(page)).toHaveText('残量');
    await page.getByRole('tab', { name: '交通IC' }).click();
    await all(); await suica();
    await expect.poll(() => savedActive(page)).toBe('ic');
    await page.reload();
    await all();
    await menuItem(page, 'タブの並び替え');
    await expect(page.locator('.reorder-row .name').filter({ hasText: '交通IC' })).toHaveCount(1);
    await page.goBack();
    await menuItem(page, '初めに開くタブを選ぶ');
    await page.getByRole('dialog', { name: 'メニュー' }).getByText('交通IC', { exact: true }).click();
    await expect.poll(async () => (await savedData(page)).startTab).toBe('ic');
    await page.goBack();
    await page.getByRole('tab', { name: '毎日' }).click();
    await expect.poll(() => savedActive(page)).toBe('daily');
    await page.reload();
    await expect(activeTab(page)).toHaveText('交通IC');
    await all();
  });

  const totals = (page: Page, root = '.page') => page.locator(`${root} .ic-line.in, ${root} .ic-line.out`);
  const opening = (page: Page) => page.locator('.page .ic-line.opening .cash-yen');

  test('「すべて」：残高は2枚の合計、記録は混ぜてカードの名前を出す。月ごとのチャージ・利用の合計。現金管理には出ない', async ({ page }) => {
    await put(page, d => { FULL(d); d.ic.pasmo.records.push(R('p4', '2026-12-02', 'in', 1000, 'チャージ機')); });
    await tab(page).click();
    await expect(opening(page)).toHaveText('4,200円');
    await expect(now(page)).toHaveText('7,022円');
    expect(await rows(page)).toEqual(['12/27　駅　Suica　2,000円　チャージ', '12/27　電車　PASMO　178円　利用', '12/2　チャージ機　PASMO　1,000円　チャージ']);
    await expect(page.locator('.page .cash-row .bal-sub')).toHaveText(['Suica', 'PASMO', 'PASMO']);
    await expect(totals(page)).toHaveText(['12月のチャージ3,000円', '12月の利用178円']);
    await expect(page.locator('.page .cash-last-note')).toHaveCount(0);
    const color = (s: string) => page.locator(s).first().evaluate(e => getComputedStyle(e).color);
    expect(await color('.page .cash-total.in')).toBe(await color('.page .ic-item.in'));
    expect(await color('.page .cash-total.out')).toBe(await color('.page .ic-item.out'));
    await card(page, 'PASMO').tap();
    await expect(totals(page)).toHaveText(['12月のチャージ1,000円', '12月の利用178円']);
    expect(await rows(page)).toEqual(['12/27　電車　178円　利用', '12/2　チャージ機　1,000円　チャージ']);
    await expect(page.locator('.page .bal-sub')).toHaveCount(0);
    await card(page, 'Suica').tap();
    await expect(totals(page)).toHaveText(['12月のチャージ2,000円', '12月の利用0円']);
    // 現金管理：合計も、カードの名前も、前月以前の「入金の合計」も出ない
    await page.getByRole('tab', { name: '現金管理' }).click();
    await expect(page.locator('.page .cash-check')).toBeVisible();
    await expect(page.locator('.page .ic-summary, .page .ic-heading, .page .ic-cards, .page .bal-sub, .page .cash-last-note')).toHaveCount(0);
    await page.locator('.page .cash-row').tap();
    await expect(dialog(page, '記録の修正').getByRole('radio')).toHaveText(['出金', '入金']);
  });

  test('並びは、切り替え・残高と合計のカード・明細（新しい順、同じ日は後から追加したものが上）。現金管理は今までどおり古い順で一番下から', async ({ page }) => {
    const many = (n: number, id: string) => Array.from({ length: n }, (_, i) => R(`${id}${i}`, '2026-12-10', 'out', 1, `${id}${i}`));
    await put(page, d => {
      d.cash = { start: 100, records: [R('c1', '2026-12-05', 'out', 1, '先'), ...many(30, 'c'), R('c9', TODAY, 'out', 1, '後')] };
      d.ic.pasmo = { start: 5000, records: [R('a', TODAY, 'out', 10, '一'), R('b', '2026-12-01', 'in', 1000, '月初'), R('c', TODAY, 'out', 20, '二'), ...many(30, 'p'), R('old', '2026-11-30', 'in', 1, '前')] };
      d.ic.suica = { start: 7000, records: [] };
    });
    const y = () => page.evaluate(() => Math.round(scrollY)), down = async (to = 400) => { await page.evaluate(v => window.scrollTo(0, v), to); expect(await y()).toBe(to); };
    await tab(page).click();
    expect(await y()).toBe(0);
    expect(await page.locator('.page .content').evaluate(el => [...el.querySelectorAll('.ic-cards, .ic-line, .ic-heading, .cash-records')].map(e => e.className.replace('cash-kinds bal-every ', '')))).toEqual(['ic-cards', 'ic-line opening', 'ic-line in', 'ic-line out', 'ic-line last', 'ic-heading', 'card cash-records']);
    await expect(page.locator('.page .ic-heading')).toHaveText('明細');
    await expect(page.locator('.page .ic-line')).toHaveText(['12月の月初の残高12,001円', '12月のチャージ1,000円', '12月の利用60円', '現在の残高12,941円']);
    const size = (s: string) => page.locator(s).evaluate(e => parseFloat(getComputedStyle(e).fontSize));
    expect(await size('.page .ic-line.last .cash-yen')).toBeGreaterThan(await size('.page .ic-line.opening .cash-yen'));
    await expect(page.locator('.page .ic-line.last')).toHaveCSS('border-top-width', '1px');
    // 切り替えると一番上から
    await down();
    await card(page, 'PASMO').tap();
    await expect(card(page, 'PASMO')).toHaveAttribute('aria-checked', 'true');
    expect(await y()).toBe(0);
    const names = async () => (await rows(page)).map(r => r!.split('　').slice(0, 2).join(' '));
    expect((await names()).slice(0, 4)).toEqual(['12/27 二', '12/27 一', '12/10 p29', '12/10 p28']);
    expect((await names()).at(-1)).toBe('12/1 月初');
    await expect(page.locator('.page .ic-line')).toHaveText(['12月の月初の残高5,001円', '12月のチャージ1,000円', '12月の利用60円', '現在の残高5,941円']);
    // 追加・修正・削除の後は、その場の位置のまま
    await down();
    await add(page).tap();
    await dialog(page, 'PASMOの記録').getByLabel('金額', { exact: true }).fill('5');
    await dialog(page, 'PASMOの記録').getByLabel('内容').fill('三');
    await dialog(page, 'PASMOの記録').getByRole('button', { name: '決定' }).click();
    await expect(page.locator('dialog[open]')).toHaveCount(0);
    expect((await names()).slice(0, 3)).toEqual(['12/27 三', '12/27 二', '12/27 一']);
    const near = async (at: number) => { await page.waitForTimeout(100); expect(Math.abs(await y() - at)).toBeLessThanOrEqual(80); }; // 1行分は、見えている行を保つためにずれることがある
    await near(400);
    let at = await y();
    await page.getByRole('button', { name: '12/10　p22　' }).tap();
    await dialog(page, 'PASMOの記録の修正').getByLabel('金額', { exact: true }).fill('9');
    await dialog(page, 'PASMOの記録の修正').getByRole('button', { name: '決定' }).click();
    await expect(page.locator('dialog[open]')).toHaveCount(0);
    await near(at);
    at = await y();
    await page.getByRole('button', { name: '12/10　p22　' }).tap();
    await dialog(page, 'PASMOの記録の修正').getByRole('button', { name: '削除' }).click();
    await dialog(page, 'PASMOの記録を削除').getByRole('button', { name: '削除' }).click();
    await expect(page.locator('dialog[open]')).toHaveCount(0);
    await near(at);
    // 前月以前から戻ると一番上から
    await menuItem(page, '前月以前の記録');
    await page.goBack();
    await expect(page.locator('.screen')).toHaveCount(0);
    expect(await y()).toBe(0);
    // 記録がない月
    await card(page, 'Suica').tap();
    await expect(page.locator('.page .cash-empty')).toHaveText('12月の記録はありません');
    await expect(page.locator('.page .ic-line')).toHaveText(['12月の月初の残高7,000円', '12月のチャージ0円', '12月の利用0円', '現在の残高7,000円']);
    // 現金管理は変わらない：月初の残高・記録（古い順）・現在の残高の順で、一番下から
    await page.getByRole('tab', { name: '現金管理' }).click();
    await expect(page.locator('.page .cash-check')).toBeVisible();
    expect(await page.locator('.page .cash > *').evaluateAll(els => els.slice(0, 3).map(e => e.className))).toEqual(['cash-opening', 'card cash-records', 'cash-last']);
    expect([(await names())[0], (await names()).at(-1)]).toEqual(['12/5 先', '12/27 後']);
    await expect.poll(() => page.evaluate(() => Math.abs(document.documentElement.scrollHeight - innerHeight - scrollY) <= 1 && scrollY > 0)).toBe(true);
    // 下までスクロールしたタブから移っても、スワイプで移っても、交通ICは一番上から
    await tab(page).click();
    expect(await y()).toBe(0);
    await down();
    await swipe(page, 250); await swipe(page, -250);
    await expect(activeTab(page)).toHaveText('交通IC');
    expect(await y()).toBe(0);
    await down();
    await expect.poll(() => savedActive(page)).toBe('ic');
    await page.reload();
    await expect(now(page)).toBeVisible();
    await page.waitForTimeout(300);
    expect(await y()).toBe(0);
  });

  test('内容が空の利用は「交通費」として保存し、空のチャージは「チャージ」と出すだけ。薄い文字は利用・チャージで変わる', async ({ page }) => {
    await put(page, d => { d.cash = { start: 10, records: [] }; d.ic.pasmo = { start: 1000, records: [] }; });
    await tab(page).click();
    await card(page, 'PASMO').tap();
    const c = page.locator('dialog[open]'), memo = c.getByLabel('内容'), items = page.locator('.page .ic-item');
    const saved = async () => (await savedData(page)).ic.pasmo.records.map((r: any) => [r.kind, r.memo]);
    const ok = async () => { await c.getByRole('button', { name: '決定' }).click(); await expect(c).toHaveCount(0); };
    await add(page).tap();
    await expect(memo).toHaveAttribute('placeholder', '交通費');
    const faint = (l: Locator) => l.evaluate(e => { const s = getComputedStyle(e, '::placeholder'); return [s.color, s.opacity, s.fontSize, s.fontWeight]; });
    const look = await faint(memo);
    await c.getByRole('radio', { name: 'チャージ' }).tap();
    await expect(memo).toHaveAttribute('placeholder', 'チャージ');
    await c.getByRole('radio', { name: '利用' }).tap();
    await expect(memo).toHaveAttribute('placeholder', '交通費');
    await c.getByLabel('金額', { exact: true }).fill('180');
    await ok();
    await add(page).tap();
    await c.getByLabel('金額', { exact: true }).fill('200');
    await memo.fill(' 　');
    await ok();
    await add(page).tap();
    await c.getByRole('radio', { name: 'チャージ' }).tap();
    await c.getByLabel('金額', { exact: true }).fill('3000');
    await ok();
    expect(await saved()).toEqual([['out', '交通費'], ['out', '交通費'], ['in', '']]);
    await expect(items).toHaveText(['チャージ', '交通費', '交通費']);
    // 修正：カードには「交通費」と入っている。空にしても「交通費」になる
    await page.locator('.page .cash-row').last().tap();
    await expect(memo).toHaveValue('交通費');
    await memo.fill('バス'); await ok();
    await expect(items.last()).toHaveText('バス');
    await page.locator('.page .cash-row').last().tap();
    await memo.fill(''); await ok();
    await expect(items.last()).toHaveText('交通費');
    await page.locator('.page .cash-row').first().tap();
    await expect(memo).toHaveValue('');
    await page.goBack();
    // 現金管理は今までどおり（薄い文字の見た目も同じ）
    await page.getByRole('tab', { name: '現金管理' }).click();
    await page.getByRole('button', { name: '出金・入金を記録' }).tap();
    await expect(memo).toHaveAttribute('placeholder', '例：自販機');
    expect(await faint(memo)).toEqual(look);
    await c.getByRole('radio', { name: '入金' }).tap();
    await expect(memo).toHaveAttribute('placeholder', '例：自販機');
    await c.getByLabel('金額', { exact: true }).fill('5');
    await ok();
    await expect(page.locator('.page .cash-kind')).toHaveText(['入金']);
    expect((await savedData(page)).cash.records[0].memo).toBe('');
  });

  test('今ある記録・インポートした記録：内容が空の利用だけが「交通費」になり、保存される', async ({ page }) => {
    const OLD = (d: any) => {
      d.cash = { start: 9, records: [R('x', TODAY, 'out', 1, '')], checkedAt: 5 };
      d.ic = { pasmo: { start: 1000, records: [R('p1', '2026-11-05', 'out', 200, ''), R('p2', TODAY, 'in', 3000, ''), R('p3', TODAY, 'out', 178, '電車')] }, suica: { start: 500, records: [R('s1', TODAY, 'out', 100, ' 　'), R('s2', TODAY, 'in', 10, ' ')] } };
    };
    const memos = async () => { const { ic, cash } = await savedData(page); return [ic.pasmo, ic.suica, cash].map((c: any) => c.records.map((r: any) => r.memo)); };
    const WANT = [['交通費', '', '電車'], ['交通費', ' '], ['']];
    await put(page, OLD);
    await expect.poll(memos).toEqual(WANT);
    const data = await savedData(page);
    expect(data.cash.checkedAt).toBe(5);
    await page.reload();
    await expect(page.getByRole('tablist')).toBeVisible();
    expect(await memos()).toEqual(WANT);
    const old = structuredClone(data); OLD(old);
    await page.getByLabel('バックアップのファイル').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ format: 'techo-backup', schemaVersion: 1, data: old })) });
    await page.locator('dialog[open]').getByRole('button', { name: '置き換える' }).click();
    await expect(page.locator('dialog[open]')).toHaveCount(0);
    expect(await memos()).toEqual(WANT);
    await tab(page).click();
    await expect(page.locator('.page .ic-item')).toHaveText(['チャージ', '交通費', '電車', 'チャージ']);
  });

  for (const width of [320, 390, 412]) test(`幅 ${width}px：明細は内容の色で見分け、桁数や内容の長さが違っても金額が右で揃う。前月以前の月も同じ`, async ({ page }) => {
    await page.setViewportSize({ width, height: 700 });
    const make = (day: string) => [R(`a${day}`, day, 'out', 180), R(`b${day}`, day, 'out', 1264, 'とても長い内容の項目'.repeat(4)), R(`c${day}`, day, 'in', 10000, ''), R(`d${day}`, day, 'out', 999999999999, 'W'.repeat(30)), R(`e${day}`, day, 'in', 1111, '駅')];
    await put(page, d => { d.ic.pasmo = { start: 0, records: [...make('2026-11-10'), ...make(TODAY)] }; d.ic.suica = { start: 0, records: [R('s', TODAY, 'out', 7)] }; });
    await tab(page).click();
    const check = async (root: string, count: number) => {
      const area = page.locator(root);
      await expect(area.locator('.cash-row')).toHaveCount(count);
      await expect(area.locator('.cash-kind')).toHaveCount(0);
      await expect(area.locator('.cash-row .bal-sub')).toHaveCount(count);
      await page.waitForFunction(() => document.getAnimations().length === 0); // タブや画面が出てくる動きが終わってから測る
      const got = await area.locator('.cash-row').evaluateAll(rows => {
        const lum = (c: string) => { const v = c.match(/[\d.]+/g)!.slice(0, 3).map(n => { const x = Number(n) / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
        const probe = (name: string) => { const e = document.createElement('i'); e.style.color = `var(${name})`; document.body.append(e); const c = getComputedStyle(e).color; e.remove(); return c; };
        const back = lum(getComputedStyle(document.querySelector('.cash-records')!).backgroundColor), text = probe('--text'), red = probe('--red'), blue = probe('--s-saturday');
        return rows.map(row => {
          const item = row.querySelector('.ic-item')!, yen = row.querySelector('.ic-amount')!, node = yen.firstChild as Text, box = row.getBoundingClientRect(), color = getComputedStyle(item).color;
          const at = (i: number) => { const r = document.createRange(); r.setStart(node, i); r.setEnd(node, i + 1); return r.getBoundingClientRect(); };
          const last = node.length - 1, memo = row.querySelector('.cash-memo')!.getBoundingClientRect(), amount = yen.getBoundingClientRect();
          return {
            yenRight: at(last).right, digitRight: at(last - 1).right, digitWidth: at(last - 1).width, lines: yen.getClientRects().length === 1 && amount.height < 40, white: getComputedStyle(yen).color === text,
            color: color === red ? 'out' : color === blue ? 'in' : color, kind: item.classList.contains('out') ? 'out' : 'in', contrast: (lum(color) + 0.05) / (back + 0.05), apart: memo.right <= amount.left && memo.width > 30, inside: box.left >= 0 && box.right <= innerWidth,
          };
        });
      });
      for (const key of ['yenRight', 'digitRight', 'digitWidth'] as const) { const v = got.map(g => g[key]); expect(Math.max(...v) - Math.min(...v)).toBeLessThan(0.1); }
      for (const g of got) { expect(g).toMatchObject({ lines: true, white: true, color: g.kind, apart: true, inside: true }); expect(g.contrast).toBeGreaterThanOrEqual(4.5); }
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      expect((await area.locator('.cash-row').allInnerTexts()).join()).not.toContain('利用');
    };
    await check('.page', 6);
    if (process.env.TECHO_SHOT) await page.screenshot({ path: `.cache/shots/row-${width}.png` });
    await menuItem(page, '前月以前の記録');
    await page.locator('.screen .cash-month-row').click();
    await check('.screen .cash-detail', 5);
  });

  const CSV = '新家計簿用CSVを書き出す';
  const CSV_TEXT = '\uFEFF' + ['"取引ID","日付","カード","内容","金額"', '"p1","2026-11-05","PASMO","バス","540"', '"p3","2026-12-27","PASMO","交通費","178"', '"s1","2026-12-27","Suica","交通費","210"'].map(l => `${l}\r\n`).join('');
  const csvData = (d: any) => {
    d.ic.pasmo = { start: 1000, records: [R('p1', '2026-11-05', 'out', 540, 'バス'), R('p2', TODAY, 'in', 3000, '駅'), R('p3', TODAY, 'out', 178)] };
    d.ic.suica = { start: 0, records: [R('s1', TODAY, 'out', 210)] };
  };
  const fakeShare = (page: Page, mode: string) => page.addInitScript(mode => {
    (window as any).shared = [];
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: mode === 'none' ? undefined : () => true });
    Object.defineProperty(navigator, 'share', { configurable: true, value: mode === 'none' ? undefined : async (d: ShareData) => {
      const file = d.files![0], active = navigator.userActivation.isActive;
      (window as any).shared.push({ name: file.name, type: file.type, bytes: [...new Uint8Array(await file.arrayBuffer())], active });
      if (mode !== 'ok') throw new DOMException('x', mode);
    } });
  }, mode);

  test('新家計簿用CSV：どのカードを選んでいても両方の利用をすべて共有の画面に渡す。データとバックアップの記録は変わらない。現金管理には出ない', async ({ page }) => {
    await fakeShare(page, 'ok');
    await put(page, csvData);
    const before = await savedData(page), notice = await page.evaluate(() => localStorage.getItem('techo-v1:backup-notice'));
    await tab(page).click();
    const menu = page.getByRole('dialog', { name: 'メニュー' });
    for (const name of ['すべて', 'PASMO', 'Suica'] as const) {
      await card(page, name).tap();
      await page.getByRole('button', { name: 'メニュー', exact: true }).click();
      const labels = (await menu.getByRole('button').allInnerTexts()).map(t => t.trim()), at = labels.indexOf('前月以前の記録');
      expect(labels.slice(at, at + (name === 'すべて' ? 2 : 3))).toEqual(name === 'すべて' ? ['前月以前の記録', CSV] : ['前月以前の記録', '最初の残高を変更', CSV]);
      await menu.getByRole('button', { name: CSV }).tap();
      await expect(menu).toHaveCount(0);
      await expect(page.locator('.toast')).toHaveText('書き出しました（利用 3件）');
      await page.locator('.toast').click();
      await expect(page.locator('.toast')).toHaveCount(0);
    }
    const shared = await page.evaluate(() => (window as any).shared);
    expect(shared).toHaveLength(3);
    for (const f of shared) {
      expect(f).toMatchObject({ name: 'shinkakeibo-ic-20261227.csv', type: 'text/csv', active: true });
      expect(Buffer.from(f.bytes).toString('utf8')).toBe(CSV_TEXT);
    }
    expect((await savedData(page)).ic).toEqual(before.ic);
    expect((await savedData(page)).cash).toEqual(before.cash);
    expect(await page.evaluate(() => localStorage.getItem('techo-v1:backup-notice'))).toBe(notice);
    await page.getByRole('tab', { name: '現金管理' }).click();
    await page.getByRole('button', { name: 'メニュー', exact: true }).click();
    await expect(menu.getByRole('button', { name: '前月以前の記録' })).toBeVisible();
    await expect(menu.getByRole('button', { name: CSV })).toHaveCount(0);
  });

  for (const mode of ['none', 'NotAllowedError']) test(`新家計簿用CSV：共有が${mode === 'none' ? '使えない' : '断られた'}ときはダウンロードする`, async ({ page }) => {
    await fakeShare(page, mode);
    await put(page, csvData);
    await tab(page).click();
    const wait = page.waitForEvent('download');
    await menuItem(page, CSV);
    const file = await wait, chunks: Buffer[] = [];
    expect(file.suggestedFilename()).toBe('shinkakeibo-ic-20261227.csv');
    for await (const c of await file.createReadStream()) chunks.push(c as Buffer);
    expect(Buffer.concat(chunks).toString('utf8')).toBe(CSV_TEXT);
    await expect(page.locator('.toast')).toHaveText('書き出しました（利用 3件）');
  });

  test('新家計簿用CSV：共有をやめたら何もしない。利用がなければファイルを作らずに知らせる', async ({ page }) => {
    await fakeShare(page, 'AbortError');
    let downloads = 0;
    page.on('download', () => { downloads++; });
    await put(page, csvData);
    await tab(page).click();
    await menuItem(page, CSV);
    await expect.poll(() => page.evaluate(() => (window as any).shared.length)).toBe(1);
    await page.waitForTimeout(500);
    await expect(page.locator('.toast')).toHaveCount(0);
    await expect(page.locator('dialog[open]')).toHaveCount(0);
    await put(page, d => { d.ic = { pasmo: { start: 0, records: [R('c', TODAY, 'in', 1000)] }, suica: { start: null, records: [] } }; });
    await tab(page).click();
    await menuItem(page, CSV);
    await expect(page.locator('.toast')).toHaveText('書き出す利用の記録がありません');
    expect(await page.evaluate(() => (window as any).shared.length)).toBe(0);
    expect(downloads).toBe(0);
  });

  for (const width of [320, 390, 412]) test(`幅 ${width}px：新家計簿用CSVの項目が1行に収まり、メニューが崩れない`, async ({ page }) => {
    await page.setViewportSize({ width, height: 700 });
    await put(page, csvData);
    await tab(page).click();
    await card(page, 'PASMO').tap();
    await page.getByRole('button', { name: 'メニュー', exact: true }).click();
    const item = (name: string) => page.getByRole('dialog', { name: 'メニュー' }).getByRole('button', { name, exact: true });
    await expect(item(CSV)).toBeVisible();
    await page.waitForFunction(() => document.getAnimations().length === 0);
    const [a, b] = [(await item(CSV).boundingBox())!, (await item('最初の残高を変更').boundingBox())!];
    expect(Math.abs(a.height - b.height)).toBeLessThan(1);
    expect(a.x).toBeGreaterThanOrEqual(0);
    expect(a.x + a.width).toBeLessThanOrEqual(width);
    expect(await item(CSV).evaluate(e => e.scrollWidth <= e.clientWidth)).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    if (process.env.TECHO_SHOT) await page.screenshot({ path: `.cache/shots/csv-${width}.png` });
  });

  test('「すべて」：片方だけ最初の残高がないときは0円として合計して知らせ、そのカードには追加できない', async ({ page }) => {
    await put(page, d => { FULL(d); d.ic.suica = { start: null, records: [] }; });
    await tab(page).click();
    await expect(now(page)).toHaveText('3,622円');
    await expect(page.locator('.page .cash-last-note')).toHaveText('Suicaは最初の残高が未入力のため、0円として合計しています');
    await add(page).tap();
    const c = page.locator('dialog[open]');
    await c.getByLabel('金額', { exact: true }).fill('10');
    await expect(c.getByRole('button', { name: '決定' })).toBeEnabled();
    await c.getByRole('radio', { name: 'Suica' }).tap();
    await expect(c).toContainText('Suicaの最初の残高がまだありません。');
    await expect(c.getByRole('button', { name: '決定' })).toBeDisabled();
    await c.getByRole('button', { name: 'キャンセル' }).click();
    await card(page, 'PASMO').tap();
    await expect(page.locator('.page .cash-last-note')).toHaveCount(0);
    await card(page, 'Suica').tap();
    await page.getByRole('textbox', { name: '最初の残高' }).fill('0');
    await page.getByRole('button', { name: '決定' }).click();
    await expect(totals(page)).toHaveText(['12月のチャージ0円', '12月の利用0円']);
    await card(page, 'すべて').tap();
    await expect(page.locator('.page .cash-last-note')).toHaveCount(0);
  });

  test('「すべて」の追加・修正はカードを選べ、変えるともう一方へ移る。PASMO・Suica からは選ぶ欄が出ない', async ({ page }) => {
    await put(page, FULL);
    await tab(page).click();
    const box = (name: string) => dialog(page, name), ok = async (name: string) => { await box(name).getByRole('button', { name: '決定' }).click(); await expect(page.locator('dialog[open]')).toHaveCount(0); };
    await add(page).tap();
    await expect(box('PASMOの記録').getByRole('radio')).toHaveText(['PASMO', 'Suica', '利用', 'チャージ']);
    await expect(box('PASMOの記録').getByRole('radio', { name: 'PASMO' })).toHaveAttribute('aria-checked', 'true');
    await box('PASMOの記録').getByLabel('金額', { exact: true }).fill('400');
    await box('PASMOの記録').getByRole('radio', { name: 'Suica' }).tap();
    await ok('Suicaの記録');
    await expect(now(page)).toHaveText('5,622円');
    expect((await savedData(page)).ic.suica.records.at(-1)).toEqual({ id: expect.any(String), date: TODAY, kind: 'out', amount: 400, memo: '交通費' });
    // PASMO の記録を Suica へ移す。合計は変わらない
    await page.getByRole('button', { name: '12/27　電車　PASMO' }).tap();
    await box('PASMOの記録の修正').getByRole('radio', { name: 'Suica' }).tap();
    await expect(box('Suicaの記録の修正')).toBeVisible();
    await ok('Suicaの記録の修正');
    await expect(now(page)).toHaveText('5,622円');
    await page.getByRole('button', { name: '12/27　電車　Suica' }).tap();
    await box('Suicaの記録の修正').getByRole('radio', { name: 'PASMO' }).tap();
    await box('PASMOの記録の修正').getByRole('button', { name: '削除' }).click();
    await expect(box('Suicaの記録を削除')).toBeVisible();              // 消えるのは、元のカードの記録
    await box('Suicaの記録を削除').getByRole('button', { name: 'キャンセル' }).click();
    await page.goBack();
    await card(page, 'PASMO').tap();
    await expect(now(page)).toHaveText('3,800円');
    await add(page).tap();
    await expect(box('PASMOの記録').getByRole('radio')).toHaveText(['利用', 'チャージ']);
    await page.goBack();
    await card(page, 'Suica').tap();
    await expect(now(page)).toHaveText('1,822円');
    await page.locator('.page .cash-row').first().tap();
    await expect(box('Suicaの記録の修正').getByRole('radio')).toHaveText(['利用', 'チャージ']);
    await page.goBack();
    // 「すべて」から削除
    await card(page, 'すべて').tap();
    await page.getByRole('button', { name: '12/27　電車　Suica' }).tap();
    await box('Suicaの記録の修正').getByRole('button', { name: '削除' }).click();
    await box('Suicaの記録を削除').getByRole('button', { name: '削除' }).click();
    await expect(now(page)).toHaveText('5,800円');
  });

  test('「すべて」のメニューと前月以前：最初の残高は変更できず、一覧は2枚の合計。過去のデータの削除は両方が対象で、残高は変わらない', async ({ page }) => {
    await put(page, FULL);
    await tab(page).click();
    await page.getByRole('button', { name: 'メニュー', exact: true }).click();
    const menu = page.getByRole('dialog', { name: 'メニュー' });
    await expect(menu.getByRole('button', { name: '前月以前の記録' })).toBeVisible();
    await expect(menu.getByRole('button', { name: '最初の残高を変更' })).toHaveCount(0);
    await menu.getByRole('button', { name: '前月以前の記録' }).click();
    const past = dialog(page, 'すべて 前月以前');
    await expect(past.locator('.cash-month-row')).toHaveText(['2026年11月月末の残高 4,200円チャージの合計 3,000円利用の合計 100円', '2026年10月月末の残高 1,300円チャージの合計 0円利用の合計 200円']);
    await past.locator('.cash-month-row').first().click();
    const month = dialog(page, 'すべて 2026年11月');
    await expect(month.locator('.cash-row .bal-sub')).toHaveText(['Suica', 'PASMO']);
    await expect(month.locator('.ic-line')).toHaveText(['11月の月初の残高1,300円', '11月のチャージ3,000円', '11月の利用100円', '11月末の残高4,200円']);
    expect(await month.locator('.cash-detail > *').evaluateAll(els => els.map(e => e.className))).toEqual(['card ic-summary', 'ic-heading', 'card cash-records']);
    await month.locator('.cash-row').first().click();
    await expect(dialog(page, 'Suicaの記録の修正').getByRole('radio', { name: 'Suica' })).toHaveAttribute('aria-checked', 'true');
    await page.goBack(); await page.goBack();
    await expect(month).toHaveCount(0);
    await past.getByRole('button', { name: '過去のデータを削除' }).click();
    const confirm = dialog(page, '過去のデータを削除');
    await expect(confirm).toContainText('PASMO と Suica の両方の10月〜11月の記録（3件）を削除します。今の残高は変わりません。');
    await confirm.getByRole('button', { name: '削除', exact: true }).click();
    await expect(past.locator('.cash-none')).toBeVisible();
    await page.goBack();
    await expect(now(page)).toHaveText('6,022円');
    const { ic, cash } = await savedData(page);
    expect(ic).toEqual({ pasmo: { start: 3800, records: [R('p3', TODAY, 'out', 178, '電車')] }, suica: { start: 400, records: [R('s2', TODAY, 'in', 2000, '駅')] } });
    expect(cash).toEqual({ start: 9000, records: [R('x', TODAY, 'out', 100, '現金')], checkedAt: 5 });
    await card(page, 'PASMO').tap(); await expect(now(page)).toHaveText('3,622円');
    await card(page, 'Suica').tap(); await expect(now(page)).toHaveText('2,400円');
  });

  test('⋮ メニューの前月以前・最初の残高・過去のデータの削除は、選んでいるカードだけ。削除しても残高は変わらない', async ({ page }) => {
    await put(page, FULL);
    const before = await savedData(page);
    await tab(page).click();
    await card(page, 'PASMO').tap();
    await menuItem(page, '前月以前の記録');
    const past = dialog(page, 'PASMO 前月以前');
    await expect(past.locator('.cash-month-row').first()).toContainText('チャージの合計 3,000円');
    await expect(past.locator('.cash-month-name')).toHaveText(['2026年11月', '2026年10月']);
    await expect(past.locator('.cash-month-row').last()).toContainText('利用の合計 200円');
    await page.goBack();
    await expect(past).toHaveCount(0);
    await card(page, 'Suica').tap();
    await menuItem(page, '前月以前の記録');
    const suicaPast = dialog(page, 'Suica 前月以前');
    await expect(suicaPast.locator('.cash-month-name')).toHaveText(['2026年11月']);
    await suicaPast.locator('.cash-month-row').click();
    await expect(dialog(page, 'Suica 2026年11月').locator('.cash-row')).toHaveAccessibleName('11/20　交通費　100円　利用');
    await page.goBack();
    await suicaPast.getByRole('button', { name: '過去のデータを削除' }).click();
    const confirm = dialog(page, '過去のデータを削除');
    await expect(confirm).toContainText('Suicaの11月の記録（1件）を削除します。今の残高は変わりません。');
    await confirm.getByRole('button', { name: '削除', exact: true }).click();
    await expect(suicaPast.locator('.cash-none')).toBeVisible();
    await page.goBack();
    await expect(now(page)).toHaveText('2,400円');
    await expect(opening(page)).toHaveText('400円');
    await expect.poll(async () => (await savedData(page)).ic).toEqual({ pasmo: before.ic.pasmo, suica: { start: 400, records: [before.ic.suica.records[1]] } });
    await menuItem(page, '最初の残高を変更');
    const start = dialog(page, 'Suicaの最初の残高');
    await expect(start).toContainText('すべての利用・チャージの記録より前の残高です。');
    await start.getByRole('textbox').fill('1400');
    await start.getByRole('button', { name: '決定' }).click();
    await expect(now(page)).toHaveText('3,400円');
    await card(page, 'PASMO').tap();
    await expect(now(page)).toHaveText('3,622円');
    const after = await savedData(page);
    expect([after.ic.pasmo, after.cash]).toEqual([before.ic.pasmo, before.cash]);
  });

  test('バックアップに含まれ、交通ICのない古いバックアップは空の交通ICとして読み込む', async ({ page }) => {
    await put(page, FULL);
    await menuItem(page, 'バックアップ');
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('dialog', { name: 'メニュー' }).getByRole('button', { name: 'エクスポート' }).click()]);
    const chunks: Buffer[] = [];
    for await (const c of await download.createReadStream()) chunks.push(c as Buffer);
    const backup = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    expect(backup.data.ic).toEqual((await savedData(page)).ic);
    const load = async (data: unknown) => {
      await page.getByLabel('バックアップのファイル').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ ...backup, data })) });
      await page.locator('dialog[open]').getByRole('button', { name: '置き換える' }).click();
      await expect(page.locator('dialog[open]')).toHaveCount(0);
    };
    const { ic: _ic, ...old } = backup.data;
    await load({ ...old, tabs: old.tabs.filter((t: { id: string }) => t.id !== 'ic') });
    expect((await tabNames(page)).at(-1)).toBe('交通IC');
    await tab(page).click();
    for (const name of ['PASMO', 'Suica'] as const) { await card(page, name).tap(); await expect(page.getByText('最初の残高を入力してください')).toBeVisible(); }
    await load(backup.data);
    await tab(page).click();
    await expect(now(page)).toHaveText('6,022円');
  });

  for (const width of [320, 390, 412]) test(`幅 ${width}px：切り替え・残高と合計・明細・カードが崩れない。下へスクロールしても切り替えは見えたままで、最後の行は ＋ に隠れない`, async ({ page }) => {
    const errors: string[] = [];
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('pageerror', e => errors.push(String(e)));
    await page.setViewportSize({ width, height: 700 });
    await put(page, d => {
      FULL(d);
      d.ic.suica = { start: 999999999999, records: [R('o', '2026-11-01', 'out', 1), ...Array.from({ length: 30 }, (_, i) => R(`r${i}`, '2026-12-20', i % 2 ? 'in' : 'out', i ? 178 : 999999999999, i % 5 ? '電車' : 'とても長い内容'.repeat(6)))] };
    });
    await tab(page).click();
    const settle = () => page.waitForFunction(() => document.getAnimations().length === 0);
    const inside = (sel: string) => page.locator(sel).evaluateAll(els => document.documentElement.scrollWidth <= innerWidth && els.length > 0 && els.every(e => { const r = e.getBoundingClientRect(); return r.left >= -0.5 && r.right <= innerWidth + 0.5; }));
    await settle();
    expect(await inside('.page .ic-cards button, .page .cash-row *, .page .ic-summary, .page .ic-summary *')).toBe(true);
    await expect(page.locator('.page .cash-row .bal-sub')).toHaveCount(31);
    const clear = async () => { await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight)); const t = (await page.locator('.page .cash-row').last().boundingBox())!, f = (await page.locator('.page .fab').boundingBox())!; expect(t.y + t.height).toBeLessThanOrEqual(f.y + 0.5); };
    await clear();                                                 // 明細の最後の行は ＋ に隠れない
    await page.evaluate(() => window.scrollTo(0, 0));
    await add(page).tap();
    expect(await inside('dialog[open] section *')).toBe(true);
    await page.goBack();
    await menuItem(page, '前月以前の記録');
    await expect(dialog(page, 'すべて 前月以前')).toBeVisible();
    await settle();
    expect(await inside('.screen .cash-month-row *')).toBe(true);
    await page.locator('.screen .cash-month-row').first().click();
    await expect.poll(() => inside('.screen .cash-detail *')).toBe(true); // 画面が出てくる動きが終わるまで待つ
    await page.goBack(); await page.goBack();
    await expect(page.locator('.screen')).toHaveCount(0);
    await card(page, 'Suica').tap();
    await expect(now(page)).toBeInViewport({ ratio: 1 });
    await clear();
    await expect(card(page, 'PASMO')).toBeInViewport({ ratio: 1 });
    expect(await inside('.page .ic-cards button, .page .cash-row *')).toBe(true);
    const box = async (sel: string) => (await page.locator(sel).boundingBox())!;
    const bar = await box('.tabbar-wrap'), cards = await box('.page .ic-cards'), b = (await card(page, 'Suica').boundingBox())!;
    expect(Math.abs(cards.y - bar.y - bar.height)).toBeLessThanOrEqual(1);
    expect(b.height).toBeGreaterThanOrEqual(44);
    await add(page).tap();
    expect(await inside('dialog[open] section *')).toBe(true);
    await page.goBack();
    await menuItem(page, '前月以前の記録');
    await expect(dialog(page, 'Suica 前月以前')).toBeVisible();
    await settle();
    expect(await inside('.screen .cash-month-row *')).toBe(true);
    expect(errors).toEqual([]);
  });
});

/* ---------- 残量タブ（2027-01-02） ---------- */
test.describe('残量', () => {
  const at = (s: string) => new Date(`${s}+09:00`);
  const NOW = at('2027-01-02T07:50:10');
  const GB = { id: 'g', name: 'モバイル回線', unit: 'GB', total: 20, step: 0.01, reset: { type: 'month' }, used: 11.6, at: NOW.getTime() };
  const AI = { id: 'a', name: 'AI', unit: '%', total: null, step: 1, reset: { type: 'week', dow: 1, hour: 13 }, used: 38, at: NOW.getTime() };
  const tab = (page: Page) => page.getByRole('tab', { name: '残量' });
  const cards = (page: Page) => page.locator('.page .quota-card');
  const lines = (page: Page, i: number) => cards(page).nth(i).locator('.quota-text').innerText().then(t => t.split(/\s*\n\s*/));
  /** 円グラフ：使った分・期間の経過（%。なければ null）、真ん中の文字、読み上げの説明。 */
  const ring = (page: Page, i: number) => cards(page).nth(i).locator('.quota-ring').evaluate(el => {
    const arc = (name: string) => { const c = el.querySelector(`.${name}:not(.track)`); return c && Math.round(parseFloat(c.getAttribute('stroke-dasharray')!) * 10) / 10; };
    return [arc('used'), arc('elapsed'), [...el.querySelectorAll('text')].map(t => t.textContent).join(' '), el.getAttribute('aria-label')];
  });
  const box = (page: Page, name: string) => page.getByRole('dialog', { name, exact: true });
  const quota = async (page: Page) => (await savedData(page)).quota;
  const ok = async (page: Page) => { await page.locator('dialog[open]').getByRole('button', { name: '決定' }).click(); await expect(page.locator('dialog[open]')).toHaveCount(0); };
  async function put(page: Page, items?: object[], change: (d: any) => void = () => {}) {
    await page.clock.setFixedTime(NOW);
    await open(page);
    await page.getByRole('tab', { name: '毎日' }).click();
    await expect.poll(() => savedActive(page)).toBe('daily');
    const data = await savedData(page);
    if (items) data.quota = items;
    change(data);
    await page.evaluate(async value => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => { const r = indexedDB.open('techo-v1', 1); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
      await new Promise<void>((resolve, reject) => { const tx = db.transaction('app', 'readwrite'); tx.objectStore('app').put(value, 'data'); tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); });
      db.close();
    }, data);
    await page.reload();
    await expect(page.getByRole('tablist')).toBeVisible();
  }

  test('一番右のタブ。初めの2つは設定を案内し、押すと設定のカードが開く。「初めに開くタブ」に選べ、並べ替えられる', async ({ page }) => {
    await put(page, undefined, d => { delete d.quota; d.tabs = d.tabs.filter((t: any) => t.id !== 'quota'); }); // 残量がない古いデータ
    expect((await tabNames(page)).at(-1)).toBe('残量');
    await tab(page).click();
    await expect(page.locator('.titlebar h1')).toHaveText('残量');
    await expect(activeTab(page).locator('.badge')).toHaveCount(0);
    const guide = '⋮ メニューの「項目の編集」から設定してください';
    expect([await lines(page, 0), await lines(page, 1)]).toEqual([['モバイル回線', guide], ['AI', guide]]);
    for (const i of [0, 1]) expect(await ring(page, i)).toEqual([null, null, '—', '設定が足りません']);
    // モバイル回線：全体の量だけ足りない。月末では、曜日と時の欄は出ない
    await cards(page).first().tap();
    const c = box(page, '項目の修正');
    await expect(c.getByLabel('名前')).toHaveValue('モバイル回線');
    await expect(c.getByRole('checkbox', { name: '月末' })).toBeChecked();
    await expect(c.locator('select')).toHaveCount(0);
    await expect(c.getByText('全体の量を入力してください。')).toBeVisible();
    await expect(c.getByRole('button', { name: '決定' })).toBeDisabled();
    await c.getByLabel('全体の量').fill('20.55');
    await expect(c.getByRole('button', { name: '決定' })).toBeDisabled();
    await c.getByLabel('全体の量').fill('20');
    await ok(page);
    expect(await lines(page, 0)).toEqual(['モバイル回線', '使用量を入力してください']);
    // AI：曜日が未設定。% では全体の量の欄は出ない。チェックはどちらか1つ
    await cards(page).nth(1).tap();
    await expect(c.getByLabel('全体の量')).toHaveCount(0);
    const month = c.getByRole('checkbox', { name: '月末' }), week = c.getByRole('checkbox', { name: '曜日' });
    await expect(week).toBeChecked();
    await expect(c.getByText('曜日を選んでください。')).toBeVisible();
    await month.tap();
    await expect(week).not.toBeChecked();
    await expect(c.locator('select')).toHaveCount(0);
    await week.tap();
    await expect(month).not.toBeChecked();
    await expect(c.getByLabel('時', { exact: true }).locator('option')).toHaveCount(24);
    await c.getByLabel('曜日を選ぶ').selectOption('月曜日');
    await c.getByLabel('時', { exact: true }).selectOption('13時');
    await ok(page);
    expect(await lines(page, 1)).toEqual(['AI', '使用量を入力してください']);
    expect((await quota(page))[1]).toMatchObject({ reset: { type: 'week', dow: 1, hour: 13 }, used: null, at: null });
    expect(await ring(page, 1)).toEqual([null, 68.4, '—', '使用 未入力、期間の経過 68%']);
    // 初めに開くタブ・並べ替え
    await menuItem(page, 'タブの並び替え');
    await expect(page.locator('.reorder-row .name').last()).toHaveText('残量');
    await page.goBack();
    await menuItem(page, '初めに開くタブを選ぶ');
    await page.getByRole('dialog', { name: 'メニュー' }).getByText('残量', { exact: true }).click();
    await expect.poll(async () => (await savedData(page)).startTab).toBe('quota');
    await page.goBack();
    await page.getByRole('tab', { name: '毎日' }).click();
    await page.reload();
    await expect(activeTab(page)).toHaveText('残量');
  });

  test('使用量の入力：カードの表示、範囲と細かさのチェック、ペースの色、円グラフ。更新日を過ぎたら案内する', async ({ page }) => {
    await put(page, [{ ...GB, used: null, at: null }, AI]);
    await tab(page).click();
    await cards(page).first().tap();
    const c = box(page, 'モバイル回線の使用量'), input = c.getByLabel('使用量', { exact: true }), done = c.getByRole('button', { name: '決定' });
    await expect(input).toBeFocused();
    await expect(input).toHaveValue('');
    await expect(input).toHaveAttribute('inputmode', 'decimal');
    await expect(c.getByText('使用量を入力してください。')).toBeVisible();
    await expect(done).toBeDisabled();
    for (const bad of ['20.01', '11.655', '-1', 'あ']) {
      await input.fill(bad);
      await expect(c.getByText('0〜20GB を、0.01単位で入力してください。')).toBeVisible();
      await expect(done).toBeDisabled();
    }
    await input.fill('11.65');
    await expect(c.locator('.field-error')).toHaveCount(0);
    await ok(page);
    expect((await quota(page))[0]).toEqual({ ...GB, used: 11.65 });
    await cards(page).first().tap();
    await expect(input).toHaveValue('11.65');
    await input.fill('11.6');
    await ok(page);
    // 入力した日時と、更新までの残り時間は出さない
    expect(await lines(page, 0)).toEqual(['モバイル回線', '使用 11.60GB / 20GB', '残り 8.40GB', '1日あたり 約0.28GB', 'ペース：使いすぎ']);
    expect(await lines(page, 1)).toEqual(['AI', '使用 38%', '残り 62%', '1日あたり 約28.0%', 'ペース：余裕あり']);
    await expect(page.locator('.page .quota')).not.toContainText(/に入力|更新まで|あと/);
    expect(await ring(page, 0)).toEqual([58, 4.3, '残り 42%', '使用 58%、期間の経過 4%']);
    expect(await ring(page, 1)).toEqual([38, 68.4, '残り 62%', '使用 38%、期間の経過 68%']);
    const style = (i: number, sel: string, prop: string) => cards(page).nth(i).locator(sel).evaluate((e, p) => getComputedStyle(e).getPropertyValue(p), prop);
    const css = (name: string) => page.evaluate(n => { const e = document.createElement('i'); e.style.color = `var(${n})`; document.body.append(e); const c = getComputedStyle(e).color; e.remove(); return c; }, name);
    expect([await style(0, '.quota-pace', 'color'), await style(1, '.quota-pace', 'color')]).toEqual([await css('--red'), await css('--s-saturday')]);
    expect([await style(0, '.used:not(.track)', 'stroke'), await style(0, '.elapsed:not(.track)', 'stroke'), await style(0, '.used.track', 'stroke'), await style(0, '.elapsed.track', 'stroke')])
      .toEqual([await css('--accent'), await css('--accent-text'), await css('--line'), await css('--line')]);
    // %：今の使用量が入っている。1単位なら整数だけ。キャンセルでは変わらない
    await cards(page).nth(1).tap();
    const p = box(page, 'AIの使用量'), percent = p.getByLabel('使用量', { exact: true });
    await expect(percent).toHaveValue('38');
    await expect(percent).toHaveAttribute('inputmode', 'numeric');
    for (const bad of ['101', '1.5']) { await percent.fill(bad); await expect(p.getByText('0〜100% を、整数で入力してください。')).toBeVisible(); await expect(p.getByRole('button', { name: '決定' })).toBeDisabled(); }
    await p.getByRole('button', { name: 'キャンセル' }).click();
    expect((await quota(page))[1]).toEqual(AI);
    // 更新まで1日未満では、残りがそのまま目安になる
    const later = async (s: string) => { await page.clock.setFixedTime(at(s)); await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); };
    await later('2027-01-04T07:00:00');
    await expect.poll(() => lines(page, 1)).toEqual(['AI', '使用 38%', '残り 62%', '1日あたり 約62.0%', 'ペース：余裕あり']);
    expect(await ring(page, 1)).toEqual([38, 96.4, '残り 62%', '使用 38%、期間の経過 96%']);
    // ちょうど更新日時：使用量を入力し直すまで案内を出す。自動では戻さない
    await later('2027-01-04T13:00:00');
    await expect.poll(() => lines(page, 1)).toEqual(['AI', '更新日を過ぎました。使用量を入力してください']);
    expect(await ring(page, 1)).toEqual([null, null, '—', '使用 未入力、期間の経過 0%']);
    expect((await quota(page))[1]).toEqual(AI);
    for (const [used, want] of [['0', [null, null, '残り 100%', '使用 0%、期間の経過 0%']], ['100', [100, null, '残り 0%', '使用 100%、期間の経過 0%']]] as const) {
      await cards(page).nth(1).tap();
      await percent.fill(used);
      await ok(page);
      await expect.poll(() => ring(page, 1)).toEqual(want);
    }
    expect(await lines(page, 1)).toEqual(['AI', '使用 100%', '残り 0%', '1日あたり 約0.0%', 'ペース：使いすぎ']);
  });

  test('「残り」を入れていた前のデータは、使用量に置き換えて表示する', async ({ page }) => {
    const old = ({ used: _u, step: _s, ...i }: typeof GB | typeof AI, left: number) => ({ ...i, left });
    await put(page, [old(GB, 8.4), old(AI, 62)]);
    await tab(page).click();
    expect((await lines(page, 0)).slice(0, 3)).toEqual(['モバイル回線', '使用 11.60GB / 20GB', '残り 8.40GB']);
    expect((await lines(page, 1)).slice(0, 3)).toEqual(['AI', '使用 38%', '残り 62%']);
    await expect.poll(() => quota(page)).toEqual([GB, AI]);
  });

  test('1分ごとに、1日あたりと期間の経過が自動で変わる', async ({ page }) => {
    await put(page, [{ ...AI, step: 0.01 }]);
    await page.clock.setFixedTime(at('2027-01-03T00:59:59'));
    await page.reload();
    await tab(page).click();
    const length = () => cards(page).first().locator('.elapsed:not(.track)').evaluate(e => parseFloat(e.getAttribute('stroke-dasharray')!));
    await expect.poll(length).toBeCloseTo((131 * 60 + 59) / (168 * 60) * 100, 6);
    await page.clock.setFixedTime(at('2027-01-03T01:00:00'));
    await expect.poll(length).toBeCloseTo(132 / 168 * 100, 6);
    expect((await lines(page, 0))[3]).toBe('1日あたり 約41.3%'); // 62 ÷ 1.5
  });

  test('項目の編集：追加・変更・削除。全体の量や単位を変えて範囲の外になると未入力に戻る。0件なら案内を出す', async ({ page }) => {
    await put(page, [GB, AI]);
    await tab(page).click();
    await menuItem(page, '項目の編集');
    const screen = page.locator('.screen'), rows = screen.locator('.cash-row'), edit = box(page, '項目の修正');
    await expect(screen.getByText('項目の編集')).toBeVisible();
    const names = () => rows.evaluateAll(els => els.map(e => e.getAttribute('aria-label')));
    expect(await names()).toEqual(['モバイル回線　GB・全体 20GB・月末', 'AI　%・毎週月曜 13時']);
    await screen.getByRole('button', { name: '項目を追加' }).tap();
    const add = box(page, '項目の追加');
    await expect(add.getByText('名前を入力してください。')).toBeVisible();
    await add.getByLabel('名前').fill('タブレット');
    await add.getByLabel('全体の量').fill('3.5');
    // 入力の単位：自分で選ぶまでは、GB は 0.1、% は 1
    const step = (b: Locator) => b.getByRole('radiogroup', { name: '入力の単位' }).getByRole('radio', { checked: true });
    await expect(add.getByRole('radiogroup', { name: '入力の単位' }).getByRole('radio')).toHaveText(['0.01', '0.1', '1']);
    await expect(step(add)).toHaveText('0.1');
    await add.getByRole('radio', { name: '%' }).tap();
    await expect(step(add)).toHaveText('1');
    await add.getByRole('radio', { name: 'GB' }).tap();
    await expect(step(add)).toHaveText('0.1');
    await add.getByRole('checkbox', { name: '月末' }).tap();
    await expect(add.getByText('更新のタイミングを選んでください。')).toBeVisible();
    await add.getByRole('checkbox', { name: '曜日' }).tap();
    await add.getByLabel('曜日を選ぶ').selectOption('日曜日');
    await ok(page);
    await expect.poll(names).toEqual(['モバイル回線　GB・全体 20GB・月末', 'AI　%・毎週月曜 13時', 'タブレット　GB・全体 3.5GB・毎週日曜 0時']);
    // 範囲の中なら残りはそのまま、外なら未入力
    await rows.first().tap();
    await expect(step(edit)).toHaveText('0.01');
    await edit.getByLabel('全体の量').fill('11.6');
    await edit.getByRole('radio', { name: '1', exact: true }).tap();
    await ok(page);
    expect((await quota(page))[0]).toEqual({ ...GB, total: 11.6, step: 1 }); // 入力の単位を変えても、使用量は残る
    await rows.first().tap();
    await edit.getByLabel('全体の量').fill('11.5');
    await ok(page);
    expect((await quota(page))[0]).toEqual({ ...GB, total: 11.5, step: 1, used: null, at: null });
    await rows.nth(1).tap();
    await edit.getByRole('radio', { name: 'GB' }).tap();
    await edit.getByLabel('全体の量').fill('30');
    await ok(page);
    expect((await quota(page))[1]).toEqual({ ...AI, unit: 'GB', total: 30, used: null, at: null });
    // 削除は確認あり
    for (const left of [2, 1, 0]) {
      await rows.first().tap();
      await edit.getByRole('button', { name: '削除' }).click();
      const confirm = page.locator('dialog[open]');
      await expect(confirm).toContainText('を削除しますか？');
      if (left === 2) { await confirm.getByRole('button', { name: 'キャンセル' }).first().click(); expect(await quota(page)).toHaveLength(3); await edit.getByRole('button', { name: '削除' }).click(); }
      await confirm.getByRole('button', { name: '削除' }).first().click();
      await expect(rows).toHaveCount(left);
    }
    await screen.getByRole('button', { name: '戻る' }).click();
    await expect(page.locator('.page').getByText('⋮ メニューの「項目の編集」から項目を追加してください')).toBeVisible();
    await page.reload();
    await expect(page.locator('.page').getByText('⋮ メニューの「項目の編集」から項目を追加してください')).toBeVisible();
    // ほかのタブのメニューには出ない
    await page.getByRole('tab', { name: '交通IC' }).click();
    await page.getByRole('button', { name: 'メニュー', exact: true }).click();
    await expect(page.getByRole('dialog', { name: 'メニュー' }).getByRole('button', { name: '前月以前の記録' })).toBeVisible();
    await expect(page.getByRole('button', { name: '項目の編集' })).toHaveCount(0);
  });

  test('保存に失敗したら、元のままにしてカードの中で知らせる', async ({ page }) => {
    await put(page, [GB]);
    await tab(page).click();
    await expect.poll(() => savedActive(page)).toBe('quota');
    await cards(page).first().tap();
    await page.evaluate(() => { IDBObjectStore.prototype.put = function () { throw new DOMException('いっぱい', 'QuotaExceededError'); }; });
    await page.locator('dialog[open]').getByLabel('使用量', { exact: true }).fill('5');
    await page.locator('dialog[open]').getByRole('button', { name: '決定' }).click();
    await expect(page.locator('dialog[open]').getByRole('alert')).toBeVisible();
    await page.locator('dialog[open]').getByRole('button', { name: 'キャンセル' }).click();
    await expect(cards(page).first()).toContainText('使用 11.60GB / 20GB');
  });

  for (const width of [320, 390, 412]) test(`幅 ${width}px：カード・入力カード・項目の編集が崩れない`, async ({ page }) => {
    await page.setViewportSize({ width, height: 740 });
    const long = 'とても長い名前の項目をここに書いて折り返しを確かめる';
    await put(page, [GB, AI, { ...GB, id: 'l', name: long, total: 99999.9, used: 99999.9, reset: { type: 'week', dow: 3, hour: 23 } }, { ...AI, id: 'o', at: 1, name: '古い' }, { ...GB, id: 's', name: '設定なし', total: null, used: null, at: null }]);
    await tab(page).click();
    const check = async (root: string) => {
      await page.waitForFunction(() => document.getAnimations().length === 0);
      const bad = await page.locator(root).evaluate((el, width) => [...el.querySelectorAll('*')].filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && !e.closest('svg') && (r.left < -0.5 || r.right > width + 0.5 || (getComputedStyle(e).display !== 'inline' && !e.matches('input, select, .modal-header') && e.scrollWidth > e.clientWidth + 1)); }).map(e => e.className || e.tagName), width);
      expect(bad).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    };
    const shot = async (name: string) => { if (process.env.TECHO_SHOT) await page.screenshot({ path: `.cache/shots/${name}-${width}.png` }); };
    await check('.page'); await shot('cards');
    // 円グラフと文字が重ならない
    for (const c of await cards(page).all()) {
      const r = (await c.locator('.quota-ring').boundingBox())!, t = (await c.locator('.quota-text').boundingBox())!;
      expect([r.width, r.height, t.x - (r.x + r.width) >= 8]).toEqual([72, 72, true]);
    }
    if (process.env.TECHO_SHOT) { await cards(page).last().scrollIntoViewIfNeeded(); await shot('cards2'); }
    await cards(page).nth(2).tap();
    await check('dialog[open]'); await shot('used');
    await page.goBack();
    await expect(page.locator('dialog[open]')).toHaveCount(0);
    await menuItem(page, '項目の編集');
    await check('.screen'); await shot('items');
    await page.locator('.screen .cash-row').nth(2).tap();
    await check('dialog[open]'); await shot('edit');
  });
});
