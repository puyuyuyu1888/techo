import { expect, test, type Page } from '@playwright/test';
import { activeTab, longPress, menuItem, open, savedActive, savedData, swipe, tabNames } from './helpers';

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

test.describe('メモタブ', () => {
  test('新規作成でメモを末尾に作り、タイトルを全選択して入力できる。本文は自動保存する', async ({ page }) => {
    await open(page);
    await menuItem(page, '新規作成');
    await page.getByRole('dialog', { name: 'メニュー' }).getByRole('button', { name: 'メモ', exact: true }).click();
    const title = page.getByRole('textbox', { name: 'タイトル' });
    await expect(title).toBeFocused();
    expect(await title.evaluate((ta: HTMLTextAreaElement) => ta.value.slice(ta.selectionStart, ta.selectionEnd))).toBe('新しいメモ');
    await page.keyboard.type('買い物');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { level: 1, name: '買い物' })).toBeVisible();
    expect(await tabNames(page)).toEqual(['予定一覧', 'カレンダー', '毎日', '定期', '買い物']);
    await page.getByRole('textbox', { name: 'メモ' }).fill('牛乳\nパン');
    await expect.poll(async () => (await savedData(page))?.tabs.at(-1)?.text).toBe('牛乳\nパン');
    await page.reload();
    await expect(activeTab(page)).toHaveText('買い物');
    await expect(page.getByRole('textbox', { name: 'メモ' })).toHaveValue('牛乳\nパン');
  });

  test('タイトルをタップすると変更でき、空にすると初期タイトルに戻る', async ({ page }) => {
    await open(page);
    await menuItem(page, '新規作成');
    await page.getByRole('dialog', { name: 'メニュー' }).getByRole('button', { name: 'メモ', exact: true }).click();
    await page.keyboard.press('Enter');
    await page.getByRole('heading', { level: 1, name: '新しいメモ' }).tap();
    await page.getByRole('textbox', { name: 'タイトル' }).fill('');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { level: 1, name: '新しいメモ' })).toBeVisible();
  });
});

test.describe('リストタブ', () => {
  async function newList(page: Page) {
    await open(page);
    await menuItem(page, '新規作成');
    await page.getByRole('dialog', { name: 'メニュー' }).getByRole('button', { name: 'リスト', exact: true }).click();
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
    expect(await texts(page)).toEqual(['卵', '牛乳']);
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

  test('○で実行済みへ移り、見出しで開閉。実行済みの ○ で未完了に戻る', async ({ page }) => {
    await newList(page);
    await page.getByRole('button', { name: '項目を追加' }).tap();
    await page.keyboard.type('卵');
    await page.keyboard.press('Enter');
    await page.keyboard.type('牛乳');
    await page.locator('.blank').tap();
    await page.getByRole('checkbox', { name: '卵' }).tap();
    await expect(page.getByRole('button', { name: '実行済み（1件）' })).toBeVisible();
    expect(await texts(page)).toEqual(['牛乳']);
    await expect(activeTab(page).locator('.badge')).toHaveText('1');
    await page.getByRole('button', { name: '実行済み（1件）' }).tap();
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
    await expect(page.getByText('右上の編集ボタンから項目を追加')).toBeVisible();
    await expect(page.locator('.daily-today')).toHaveText('12/13(日)');
    await page.getByRole('button', { name: '毎日の編集' }).tap();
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
    // 全画面の画面では、新規作成などは押せない。最新版に更新の行は押せる
    await page.getByRole('button', { name: 'メニュー', exact: true }).click();
    await expect(page.getByRole('dialog', { name: 'メニュー' }).getByRole('button', { name: '新規作成' })).toBeDisabled();
    await page.goBack();
    await page.goBack(); // 編集画面を閉じる
    await expect(screen).toHaveCount(0);
    await expect(activeTab(page).locator('.badge')).toHaveText('2');
    await page.getByRole('switch', { name: '体操' }).tap();
    await expect(page.getByRole('switch', { name: '体操' })).toHaveAttribute('aria-checked', 'true');
    await expect(activeTab(page).locator('.badge')).toHaveText('1');
    await page.getByRole('button', { name: '毎日の編集' }).tap();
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
    await page.getByRole('button', { name: '毎日の編集' }).tap();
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
    await expect(page.getByText('タイトル右の編集ボタンから、定期的な予定を登録できます')).toBeVisible();
    await page.getByRole('button', { name: '定期の編集' }).tap();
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
    await page.getByRole('button', { name: '定期の編集' }).tap();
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
    await expect(page.getByText('タイトル右の編集ボタンから、定期的な予定を登録できます')).toBeVisible();
  });
});

test.describe('予定（カレンダー・予定一覧・日別画面）', () => {
  test.beforeEach(async ({ page }) => { await page.clock.setFixedTime(new Date('2026-12-13T10:00:00+09:00')); });
  const month = (page: Page) => page.locator('.month-navigation h2');
  const dayHeading = (page: Page) => page.locator('.day-head h1');

  test('カレンダー：上スワイプで翌月、下スワイプで前月。スワイプでは日付を開かない。今月ボタン', async ({ page }) => {
    await open(page);
    await expect(month(page)).toHaveText('12月');
    await expect(page.getByRole('button', { name: '今月' })).toHaveCount(0);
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
    await page.getByRole('button', { name: '今月' }).click();
    await expect(month(page)).toHaveText('12月');
    await expect(page.getByRole('button', { name: '今月' })).toHaveCount(0);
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
    await card.getByRole('button', { name: '追加' }).click();
    await expect(card.getByRole('combobox', { name: 'タイトル選択' })).toHaveValue(/.+/);
    await card.getByRole('button', { name: '決定' }).click();
    await expect(card).toHaveCount(0);
    await expect(page.locator('.entry-content')).toHaveText(['08:00起床', '11:00朝の散歩']);
    // 経過時間行（今は10:00なので、▶ は経過時間行）
    const elapsed = page.locator('.elapsed-row .elapsed-content');
    await expect(elapsed).toHaveText('（3時間）');
    await expect(page.locator('.elapsed-row').getByLabel('現在の予定')).toHaveText('▶');
    await expect(page.locator('.current-icon')).toHaveCount(1);
    await elapsed.click();
    await page.keyboard.type('準備');
    await page.keyboard.press('Enter');
    await expect(elapsed).toHaveText('準備（3時間）');
    // 同じ時刻は登録できない
    card = await add('08:00', '二度寝');
    await card.getByRole('button', { name: '決定' }).click();
    await expect(card.getByRole('alert')).toHaveText('同じ時刻が登録されています。');
    await card.getByRole('button', { name: 'キャンセル' }).click();
    await expect(card).toHaveCount(0);
    // 修正：時刻を変えると並べ直す
    await page.getByRole('button', { name: '08:00を修正' }).click();
    card = page.getByRole('dialog', { name: '時刻の修正' });
    await card.getByLabel('時刻', { exact: true }).fill('12:30');
    await card.getByRole('button', { name: '決定' }).click();
    await expect(page.locator('.entry-content')).toHaveText(['11:00朝の散歩', '12:30起床']);
    await expect(elapsed).toHaveText('（1時間30分）');
    // 削除（経過時間タイトルは区間の開始側の予定に結びつき、最後の時刻になっても残る。消えるときは確認画面に出す）
    await page.getByRole('button', { name: '12:30を修正' }).click();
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

  test('予定一覧：今日の行を強調。タップで日別画面、戻ると元の位置。日付タイトルを表示する', async ({ page }) => {
    await open(page);
    await page.getByRole('tab', { name: '予定一覧' }).click();
    const today = page.locator('.ten-day-row.is-today');
    await expect(today).toHaveText('12月13日（日）');
    await expect(today).toBeInViewport();
    // 画面の位置でタップする（locator の click は一覧を少しスクロールしてから押すため）
    const box = (await page.locator('.ten-day-row[data-date="2026-12-15"] button').boundingBox())!;
    await page.mouse.click(box.x + 40, box.y + box.height / 2);
    await expect(dayHeading(page)).toHaveText('12月15日');
    await expect(page.locator('.date-weekday')).toHaveText('火曜日');
    await page.getByLabel('日付タイトル').fill('旅行');
    await page.getByRole('button', { name: '予定一覧に戻る' }).click();
    await expect(page.locator('.ten-day-row[data-date="2026-12-15"]')).toHaveText('12月15日（火）旅行');
    expect(await today.evaluate(el => el.getBoundingClientRect().top)).toBeCloseTo(box.y - 130 - 8, -1); // タップしたときと同じ位置（今日が一番上）
    await expect.poll(async () => (await savedData(page))?.days['2026-12-15']?.title).toBe('旅行');
    await page.getByRole('tab', { name: 'カレンダー' }).click();
    await expect(page.getByRole('button', { name: '2026-12-15 予定あり' })).toBeVisible();
  });
});

test.describe('タブの削除・ゴミ箱・並び替え', () => {
  test('固定タブは削除できない。ユーザータブは削除するとゴミ箱へ入り、元に戻すと末尾に戻る', async ({ page }) => {
    await open(page);
    await page.getByRole('button', { name: 'メニュー', exact: true }).click();
    await expect(page.getByRole('dialog', { name: 'メニュー' }).getByRole('button', { name: 'タブの削除' })).toBeDisabled();
    await page.goBack();
    await menuItem(page, '新規作成');
    await page.getByRole('dialog', { name: 'メニュー' }).getByRole('button', { name: 'リスト', exact: true }).click();
    await page.keyboard.type('買い物');
    await page.keyboard.press('Enter');
    await menuItem(page, 'タブの削除');
    expect(await tabNames(page)).toEqual(['予定一覧', 'カレンダー', '毎日', '定期']);
    await expect(activeTab(page)).toHaveText('定期');
    await menuItem(page, 'ゴミ箱');
    const sheet = page.getByRole('dialog', { name: 'メニュー' });
    await expect(sheet.locator('.trash-name')).toHaveText('買い物');
    await expect(sheet.locator('.trash-meta')).toHaveText(/^リスト・あと23時間59分で完全に削除$/);
    await sheet.getByRole('button', { name: '元に戻す' }).click();
    await expect(sheet.getByText('ゴミ箱は空です')).toBeVisible();
    expect(await tabNames(page)).toEqual(['予定一覧', 'カレンダー', '毎日', '定期', '買い物']);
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
    expect(await sheet.locator('.reorder-row .name').allInnerTexts()).toEqual(['カレンダー', '毎日', '予定一覧', '定期']);
    expect(await tabNames(page)).toEqual(['カレンダー', '毎日', '予定一覧', '定期']);
    await page.goBack();
    await swipe(page, 200); // カレンダーは左端になった
    await expect(activeTab(page)).toHaveText('カレンダー');
    await swipe(page, -200);
    await swipe(page, -200);
    await expect(activeTab(page)).toHaveText('予定一覧');
    await page.reload();
    expect(await tabNames(page)).toEqual(['カレンダー', '毎日', '予定一覧', '定期']);
  });
});

test.describe('画面幅', () => {
  for (const width of [320, 390, 412]) {
    test(`幅 ${width}px で横スクロールが出ない`, async ({ page }) => {
      await page.setViewportSize({ width, height: 760 });
      await open(page);
      for (const type of ['メモ', 'リスト']) {
        await menuItem(page, '新規作成');
        await page.getByRole('dialog', { name: 'メニュー' }).getByRole('button', { name: type, exact: true }).click();
        await page.keyboard.type('とても長いタイトルのタブとても長いタイトルのタブ');
        await page.keyboard.press('Enter');
      }
      await page.getByRole('button', { name: '項目を追加' }).tap();
      await page.keyboard.type('とても長い項目の文字列とても長い項目の文字列とても長い項目の文字列');
      await page.locator('.blank').tap();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      for (const name of ['予定一覧', 'カレンダー', '毎日', '定期']) {
        await page.getByRole('tab', { name }).click();
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      }
      // 定期の詳細画面（ボタンがいちばん多い画面）
      await page.getByRole('button', { name: '定期の編集' }).tap();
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
      await page.goBack();
      await page.getByRole('tab', { name: '予定一覧' }).click();
      expect(await noScroll()).toBe(true);
      await page.getByRole('button', { name: 'メニュー', exact: true }).click();
      await expect(page.getByRole('dialog', { name: 'メニュー' })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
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
  await menuItem(page, '新規作成');
  await page.getByRole('dialog', { name: 'メニュー' }).getByRole('button', { name: 'リスト', exact: true }).click();
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: '項目を追加' }).tap();
  await page.keyboard.type('卵');
  await page.locator('.blank').tap();
  await page.getByRole('checkbox', { name: '卵' }).tap();
  await swipe(page, 200);
  await menuItem(page, 'ゴミ箱');
  await page.goBack();
  await page.getByRole('tab', { name: '毎日' }).click();
  await page.getByRole('button', { name: '毎日の編集' }).tap();
  await page.getByRole('button', { name: '項目を追加' }).tap();
  await page.keyboard.type('体操');
  await page.getByRole('tab', { name: '履歴' }).tap();
  await page.goBack();
  await page.getByRole('tab', { name: '定期' }).click();
  await page.getByRole('button', { name: '定期の編集' }).tap();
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
  await swipe(page, -200);
  await page.goBack();
  await page.getByRole('tab', { name: '予定一覧' }).click();
  await page.locator('.ten-day-row.is-today button').click();
  await page.goBack();
  expect(errors).toEqual([]);
  expect(requests.every(url => url.startsWith('http://127.0.0.1:4173/') || /^(data|blob):/.test(url))).toBe(true);
});
