import { describe, expect, it } from 'vitest';
import {
  dayHasSchedule,
  appendPasted, cleanPastedLine, parsePastedList,
  FIXED_TABS, TRASH_TTL, addItem, canIndent, clearDone, commitItem, createUserTab, deleteItem, deleteTab, indentItem, initialData, insertAfter,
  moveChild, moveParent, moveTab, neighborTab, outdentItem, pendingCount, purgeTrash, renameTab, restoreTab, setActive, setItemText, tabTitle,
  toggleItem, validateData, type Data, type ListItem, type ListTab,
  REMOVED_TTL, removedItems, restoreItem, purgeRemovedItems, clearDoneChildren,
  allOccurrences, changeRule, commitDailyItem, dailyItemsOn, dailyPendingCount, dateLabel, deleteDailyItem, deleteRule, finishRule,
  isDailyChecked, moveDailyItem, newDailyItem, newRule, nthWeekday, occurrencesOf, recDueCount, ruleText, setDailyCheck, setDailyName,
  setRuleName, toggleOccurrence,
  autoElapsedTitleId, elapsedDisplay, ELAPSED_RULES, ELAPSED_PREP, addAutoEntries, changeChecklist, commitCheck, dropEmptyChecks, dropOldChecklists, hasSchedule, insertCheck, setPresetChecklist, toggleCheck, type CheckItem, ELAPSED_SPARE, ELAPSED_TRAIN, ELAPSED_WALK, fillElapsedTitles, hasElapsedTitle, initialElapsedTitles, withElapsedTitle,
  calendarDays, currentRow, pastEntries, displayTitle, formatElapsed, initialTitles, removeEntry, saveEntry, saveTitle, setDay, setElapsedTitle, timelineRows,
  applyPreset, buildAiReview, clearEntries, LAST_PRESET_ENTRY, longDateLabel, moveById, orderTitles, presetViewEntries, removePreset, removeTitle,
  renamePreset, savePreset, setPresetEntries, type Entry, backupFilename, parseBackup, serializeBackup, emptyBalance,
  accountsTotal, balanceClosing, balanceMonths, balancePastInfo, balancePastMonths, balanceRows, balanceRuleDate, clearBalancePast, removeBalanceRule, saveBalanceAccount, saveBalanceRecord, saveBalanceRule,
  initialQuota, parseQuota, quotaAmounts, quotaPerDayText, quotaPeriod, quotaReady, quotaStatus, removeQuotaItem, saveQuotaItem, setQuotaUsed, type QuotaItem, type QuotaReset,
  fillIcMemo, icCsv, icCsvFilename, icCardOf, moveCashRecord, hasBoldLine, isBoldAt, memoLines, memoOffset, toggleBold, groupBalanceRows, removeBalanceAccount, validateBalance, COUNTDOWN_MAX, daysUntil, dropPastCountdowns, removeCountdown, saveCountdown, sortedCountdowns, backupDue, isUntouched, shiftMonth, type Balance, type BalanceRule,
  cashOf, emptyCash, emptyIc, cashMonth, cashOpening, cashPastInfo, cashPastMonths, clearCashPast, formatYen, parseYen, removeCashRecord, saveCashRecord, setCashStart, cashBalance, toggleCashCheck, type CashRecord,
  chosenStartTab, inTodaySchedule, minutesToNext, openStartTab, setStartTab, startTabChoices, TODAY_LEAD_MIN,
} from './model';

describe('予定の追加機能', () => {
  const E = (id: string, time: string, titleId: string | null, extra: Partial<Entry> = {}): Entry => ({ id, time, nextDay: false, freeTitle: '', titleId, elapsedTitle: '', elapsedTitleId: null, ...extra });
  const base = () => setDay(initialData(), '2026-12-13', { title: '仕事', entries: [E('a', '09:00', 'title-2'), E('b', '08:00', 'title-0', { elapsedTitle: '準備' })] });
  it('段階4までのデータ（プリセットなし）は0件として読み込む。形の違うプリセットは読まない', () => {
    const { presets: _p, ...old } = initialData();
    expect(validateData(old).presets).toEqual([]);
    expect(() => validateData({ ...initialData(), presets: [{ id: 'p', name: 'x', entries: [{ time: '25:00', nextDay: false, freeTitle: '', titleId: null, elapsedTitle: '' }] }] })).toThrow();
  });
  it('予定タイトル一覧：削除は印を付けるだけ（表示には名前を残す）。並べ替えは削除済みを後ろに保つ', () => {
    let d = removeTitle(base(), 'title-0');
    expect(d.titles.find(t => t.id === 'title-0')?.deleted).toBe(true);
    expect(displayTitle(d.days['2026-12-13'].entries[1], d.titles)).toBe('起床');
    const active = d.titles.filter(t => !t.deleted);
    d = orderTitles(d, moveById(active, 'title-6', 'title-1'));
    expect(d.titles.map(t => t.id)).toEqual(['title-6', 'title-1', 'title-2', 'title-3', 'title-4', 'title-5', 'title-0']);
  });
  it('プリセット：作成（時刻順・IDなし・日付タイトルなし）、同じ名前は上書き、名前の変更、削除', () => {
    let d = savePreset(base(), '2026-12-13', ' 平日 ', 'p1');
    expect(d.presets).toEqual([{ id: 'p1', name: '平日', entries: [
      { time: '08:00', nextDay: false, freeTitle: '', titleId: 'title-0', elapsedTitle: '準備', elapsedTitleId: null },
      { time: '09:00', nextDay: false, freeTitle: '', titleId: 'title-2', elapsedTitle: '', elapsedTitleId: null },
    ] }]);
    expect(() => savePreset(d, '2026-12-14', '空')).toThrow('この日には予定がありません。');
    d = savePreset(setDay(d, '2026-12-14', { entries: [E('c', '07:00', 'title-0')] }), '2026-12-14', '平日', 'p2');
    expect(d.presets.map(p => [p.id, p.entries.length])).toEqual([['p1', 1]]);
    d = savePreset(d, '2026-12-13', '休日', 'p2');
    expect(() => renamePreset(d, 'p2', '平日')).toThrow('同じ名前のプリセットがあります。');
    d = renamePreset(d, 'p2', '連休');
    expect(d.presets.map(p => p.name)).toEqual(['平日', '連休']);
    expect(removePreset(d, 'p1').presets.map(p => p.id)).toEqual(['p2']);
  });
  it('プリセットの読み込み：上書きは置き換え、追加は同じ絶対時刻を飛ばす。日付タイトルは変えない', () => {
    const d = savePreset(base(), '2026-12-13', '平日', 'p1');
    const replaced = applyPreset(setDay(d, '2026-12-20', { title: '休み', entries: [E('z', '08:00', 'title-4')] }), '2026-12-20', 'p1', 'replace');
    expect(replaced.data.days['2026-12-20'].title).toBe('休み');
    expect(replaced.data.days['2026-12-20'].entries.map(e => e.time)).toEqual(['08:00', '09:00']);
    expect(replaced.data.days['2026-12-20'].entries[0].titleId).toBe('title-0');
    const added = applyPreset(setDay(d, '2026-12-20', { entries: [E('z', '08:00', 'title-4')] }), '2026-12-20', 'p1', 'add');
    expect([added.added, added.skipped]).toEqual([1, 1]);
    expect(added.data.days['2026-12-20'].entries.map(e => e.time)).toEqual(['08:00', '09:00']);
    expect(added.data.days['2026-12-20'].entries[0].titleId).toBe('title-4');
  });
  it('プリセットの編集：画面用のIDを付け、保存するときは外す。最後の1件は消せない', () => {
    const d = savePreset(base(), '2026-12-13', '平日', 'p1');
    const view = presetViewEntries(d.presets[0]);
    expect(view.every(e => e.id)).toBe(true);
    const next = setPresetEntries(d, 'p1', view.slice(0, 1));
    expect(next.presets[0].entries).toEqual([{ time: '08:00', nextDay: false, freeTitle: '', titleId: 'title-0', elapsedTitle: '準備', elapsedTitleId: null }]);
    expect(() => setPresetEntries(d, 'p1', [])).toThrow(LAST_PRESET_ENTRY);
  });
  it('AI確認用コピー：日付・時刻・タイトル・経過時間。日付タイトルは含めない。時刻がなければ null', () => {
    const d = setDay(base(), '2026-12-31', { entries: [E('x', '23:00', 'title-6'), E('y', '06:30', null, { nextDay: true, freeTitle: '起きる', elapsedTitle: '睡眠' })] });
    expect(buildAiReview('2026-12-30', [], d.titles, d.elapsedTitles)).toBeNull();
    const text = buildAiReview('2026-12-31', d.days['2026-12-31'].entries, d.titles, d.elapsedTitles)!;
    expect(text.split('\n---\n')[0]).toBe('2026年12月31日（木）\n\n23:00　就寝\n（7時間30分）\n翌06:30［2027年1月1日（金）］　起きる\n');
    expect(buildAiReview('2026-12-13', d.days['2026-12-13'].entries, d.titles, d.elapsedTitles)).not.toContain('仕事');
    // 経過時間タイトルは表示されるタイトル（自由入力＋選択）
    const d2 = setDay(d, '2026-12-31', { entries: [E('x', '23:00', 'title-6', { elapsedTitle: '夜の', elapsedTitleId: ELAPSED_SPARE }), E('y', '23:30', 'title-0')] });
    expect(buildAiReview('2026-12-31', d2.days['2026-12-31'].entries, d2.titles, d2.elapsedTitles)!.split('\n---\n')[0]).toContain('23:00　就寝\n夜の予備（30分）\n');
    expect(longDateLabel('2025-11-06', 2026)).toBe('2025年11月6日（木）');
    expect(longDateLabel('2026-11-22', 2026)).toBe('11月22日（日）');
  });
  it('バックアップ：書き出した内容から同じ状態に戻せる。形式の違うファイルは理由を付けて断る', () => {
    const d = createUserTab(savePreset(base(), '2026-12-13', '平日', 'p1'), 'memo');
    const json = serializeBackup(d, emptyBalance(), new Date('2026-12-13T01:02:03Z'));
    expect(JSON.parse(json)).toMatchObject({ format: 'techo-backup', schemaVersion: 1, exportedAt: '2026-12-13T01:02:03.000Z' });
    expect(parseBackup(json)).toEqual({ data: d, balance: emptyBalance() });
    expect(parseBackup(`﻿${json}`).data).toEqual(d);
    expect(() => parseBackup('{')).toThrow('JSON ファイルとして読み込めませんでした。');
    expect(() => parseBackup(JSON.stringify({ app: 'memo', tabs: [] }))).toThrow('手帳のバックアップではありません。');
    expect(() => parseBackup(JSON.stringify({ format: 'techo-backup', schemaVersion: 2, data: d }))).toThrow('対応していないバックアップの版です。');
    expect(() => parseBackup(JSON.stringify({ format: 'techo-backup', schemaVersion: 1, data: { ...d, tabs: 'x' } }))).toThrow('バックアップの中身が正しくありません。');
    expect(backupFilename(new Date(2026, 11, 3, 9, 5))).toBe('techo-backup-20261203-0905.json');
  });
  it('この日の予定を全削除：時刻だけを消し、日付タイトルは残す', () => {
    const d = clearEntries(base(), '2026-12-13');
    expect(d.days['2026-12-13']).toEqual({ title: '仕事', entries: [] });
    expect(clearEntries(setDay(initialData(), '2026-12-14', { entries: [E('a', '08:00', 'title-0')] }), '2026-12-14').days['2026-12-14']).toBeUndefined();
  });
});

const P = (id: string, text: string, children: ListItem['children'] = [], done = false): ListItem => ({ id, text, done, children });
const C = (id: string, text: string, done = false) => ({ id, text, done });
const list = (todo: ListItem[], done: ListItem[] = []): ListTab => ({ id: 'l', type: 'list', title: 'リスト', todo, done });
const ids = (items: ListItem[]) => items.map(p => [p.id, ...p.children.map(c => c.id)].join(','));

describe('初期データ', () => {
  it('固定タブを「予定一覧・カレンダー・毎日・定期・現金管理・今日の予定・残高確認・交通IC」の順に並べ、カレンダーを開く', () => {
    const data = initialData();
    expect(data.tabs.map(tabTitle)).toEqual(['予定一覧', 'カレンダー', '毎日', '定期', '現金管理', '今日の予定', '残高確認', '交通IC', '残量']);
    expect(data.activeId).toBe('calendar');
    expect(data.trash).toEqual([]);
  });
});

describe('検証', () => {
  it('正しいデータはそのまま通す', () => {
    const data: Data = { ...initialData(), tabs: [...initialData().tabs, { id: 'm1', type: 'memo', title: 'メモ', text: 'あ' }], activeId: 'm1' };
    expect(validateData(JSON.parse(JSON.stringify(data)))).toEqual(data);
  });
  it('足りない固定タブは末尾に足し、重複は除き、見つからないタブを開いていたらカレンダーにする', () => {
    const data = validateData({ version: 1, tabs: [{ id: 'daily', type: 'daily' }, { id: 'daily', type: 'daily' }], activeId: 'gone', trash: [] });
    expect(data.tabs.map(t => t.id)).toEqual(['daily', ...FIXED_TABS.map(t => t.type).filter(t => t !== 'daily')]);
    expect(data.activeId).toBe('calendar');
  });
  it.each([
    ['null', null],
    ['旧メモアプリの形式', { version: 3, activeId: null, tabs: [], trash: [], recurring: { rules: [], checks: {} }, daily: { items: [], checks: {} } }],
    ['タブの形が違う', { version: 1, tabs: [{ id: 'x', type: 'unknown' }], activeId: 'x', trash: [] }],
    ['固定タブの名前をユーザータブに使っている', { version: 1, tabs: [{ id: 'calendar', type: 'memo', title: 'a', text: '' }], activeId: 'calendar', trash: [] }],
  ])('形が違えば例外：%s', (_, value) => {
    expect(() => validateData(value)).toThrow();
  });
});

describe('タブの操作', () => {
  it('隣のタブを返し、端の先は null', () => {
    const data = initialData();
    expect(neighborTab(data, -1)?.id).toBe('agenda');
    expect(neighborTab(data, 1)?.id).toBe('daily');
    expect(neighborTab(setActive(data, 'agenda'), -1)).toBeNull();
    expect(neighborTab(setActive(data, 'quota'), 1)).toBeNull();
    // 非表示のタブ（今日の予定）は飛ばす
    const hidden = (t: { type: string }) => t.type === 'today';
    expect(neighborTab(setActive(data, 'cash'), 1, undefined, hidden)?.id).toBe('balance');
    const moved = moveTab(data, 5, 3); // 予定一覧, カレンダー, 毎日, 今日の予定, 定期, 現金管理, 残高確認
    expect(neighborTab(setActive(moved, 'daily'), 1, undefined, hidden)?.id).toBe('recurring');
    expect(neighborTab(setActive(moved, 'recurring'), -1, undefined, hidden)?.id).toBe('daily');
    expect(neighborTab(setActive(moved, 'recurring'), -1)?.id).toBe('today');
  });
  it('今日の予定：日付タイトルか時刻がある日か（空白だけのタイトルは数えない）', () => {
    const data = initialData();
    expect(dayHasSchedule(data, '2026-12-14')).toBe(false);
    expect(dayHasSchedule({ ...data, days: { '2026-12-14': { title: '  ', entries: [] } } }, '2026-12-14')).toBe(false);
    expect(dayHasSchedule({ ...data, days: { '2026-12-14': { title: '旅行', entries: [] } } }, '2026-12-14')).toBe(true);
    expect(dayHasSchedule({ ...data, days: { '2026-12-14': { title: '', entries: [{ id: 'e', time: '09:00', nextDay: false, freeTitle: '', titleId: null, elapsedTitle: '', elapsedTitleId: null }] } } }, '2026-12-14')).toBe(true);
  });
  it('ないタブは開かない', () => {
    const data = initialData();
    expect(setActive(data, 'nothing')).toBe(data);
  });
});

describe('ユーザータブ', () => {
  it('新規作成は末尾に足して開く。初期タイトルは「新しいメモ」「新しいリスト」', () => {
    let data = createUserTab(initialData(), 'memo', 'm');
    data = createUserTab(data, 'list', 'l');
    expect(data.tabs.map(tabTitle)).toEqual(['予定一覧', 'カレンダー', '毎日', '定期', '現金管理', '今日の予定', '残高確認', '交通IC', '残量', '新しいメモ', '新しいリスト']);
    expect(data.activeId).toBe('l');
  });
  it('タイトルは改行を空白にして前後の空白を取り、空なら初期タイトルに戻る。固定タブは変えない', () => {
    let data = createUserTab(initialData(), 'memo', 'm');
    data = renameTab(data, 'm', '  買い物\nメモ ');
    expect(tabTitle(data.tabs.at(-1)!)).toBe('買い物 メモ');
    data = renameTab(data, 'm', '   ');
    expect(tabTitle(data.tabs.at(-1)!)).toBe('新しいメモ');
    expect(renameTab(data, 'calendar', 'x')).toBe(data);
  });
  it('削除するとゴミ箱へ入り、同じ位置のタブを開く。固定タブは削除できない', () => {
    let data = createUserTab(createUserTab(initialData(), 'memo', 'a'), 'memo', 'b');
    data = moveTab(moveTab(moveTab(moveTab(data, 10, 0), 7, 5), 8, 5), 9, 5); // b, 予定一覧, カレンダー, 毎日, 定期, 残量, 交通IC, 残高確認, 現金管理, 今日の予定, a
    data = setActive(data, 'b');
    data = deleteTab(data, 'b', 1000);
    expect(data.activeId).toBe('agenda');
    expect(data.trash).toEqual([{ deletedAt: 1000, tab: expect.objectContaining({ id: 'b' }) }]);
    const hidden = (t: { type: string }) => t.type === 'today';
    expect(deleteTab(setActive(data, 'a'), 'a', 2000).activeId).toBe('today'); // 末尾を消したら1つ左
    data = deleteTab(setActive(data, 'a'), 'a', 2000, hidden);
    expect(data.activeId).toBe('cash');                                           // 非表示の「今日の予定」は飛ばす
    expect(deleteTab(data, 'calendar')).toBe(data);
  });
  it('ゴミ箱から戻すと末尾に戻る。24時間たったものは完全に削除する', () => {
    let data = deleteTab(createUserTab(initialData(), 'list', 'l'), 'l', 0);
    data = restoreTab(data, 'l');
    expect(data.tabs.at(-1)?.id).toBe('l');
    expect(data.trash).toEqual([]);
    data = deleteTab(data, 'l', 0);
    expect(purgeTrash(data, TRASH_TTL - 1)).toBe(data);
    expect(purgeTrash(data, TRASH_TTL).trash).toEqual([]);
  });
  it('固定タブも並び替えられる', () => {
    const data = moveTab(initialData(), 0, 3);
    expect(data.tabs.map(t => t.id)).toEqual(['calendar', 'daily', 'recurring', 'agenda', 'cash', 'today', 'balance', 'ic', 'quota']);
    expect(neighborTab(data, -1)).toBeNull(); // カレンダーが左端になった
  });
  it('検証で、親項目の子の一覧がなければ空にそろえる', () => {
    const data = validateData({ version: 1, tabs: [{ id: 'l', type: 'list', title: 'x', todo: [{ id: 'a', text: 'a', done: false }], done: [] }], activeId: 'l', trash: [] });
    expect((data.tabs[0] as ListTab).todo[0].children).toEqual([]);
  });
});

describe('毎日タブ', () => {
  const named = (data: Data, id: string, name: string, today: string) => commitDailyItem(newDailyItem(data, id, today), id, name, '', today);
  it('段階2までの（毎日・定期のない）データは、空の毎日・定期で読み込む', () => {
    const data = validateData({ version: 1, tabs: [], activeId: 'calendar', trash: [] });
    expect(data.daily).toEqual({ items: [], checks: {} });
    expect(data.recurring).toEqual({ rules: [], checks: {} });
    expect(() => validateData({ ...initialData(), daily: { items: 'x', checks: {} } })).toThrow();
  });
  it('オンにした記録は日ごと。日付が変わると記録のない新しい日になる。件数は今日まだオンにしていない数', () => {
    let data = named(named(initialData(), 'a', '体操', '2026-12-10'), 'b', '日記', '2026-12-10');
    data = setDailyCheck(data, '2026-12-10', 'a', true);
    expect(dailyPendingCount(data, '2026-12-10')).toBe(1);
    expect(dailyPendingCount(data, '2026-12-11')).toBe(2);
    expect(isDailyChecked(data, '2026-12-11', 'a')).toBe(false);
  });
  it('削除した項目は今日から消え、昨日までの履歴には残る。今日追加した項目は完全に消す', () => {
    let data = named(initialData(), 'a', '体操', '2026-12-10');
    data = setDailyCheck(data, '2026-12-10', 'a', true);
    data = deleteDailyItem(data, 'a', '2026-12-12');
    expect(dailyItemsOn(data, '2026-12-11').map(i => i.id)).toEqual(['a']);
    expect(dailyItemsOn(data, '2026-12-12')).toEqual([]);
    data = deleteDailyItem(named(data, 'b', 'x', '2026-12-12'), 'b', '2026-12-12');
    expect(data.daily.items.map(i => i.id)).toEqual(['a']);
  });
  it('入力中に空にしても元の名前のまま。空で確定すると削除、改行は空白', () => {
    let data = named(initialData(), 'a', '体操', '2026-12-10');
    data = setDailyName(data, 'a', '', '体操');
    expect(data.daily.items[0].name).toBe('体操');
    expect(commitDailyItem(data, 'a', '朝の\n体操', '体操', '2026-12-12').daily.items[0].name).toBe('朝の 体操');
    expect(commitDailyItem(data, 'a', ' ', '体操', '2026-12-12').daily.items[0].deleted).toBe('2026-12-12');
    expect(commitDailyItem(newDailyItem(initialData(), 'n', '2026-12-12'), 'n', '', '', '2026-12-12').daily.items).toEqual([]);
  });
  it('並び替えは今ある項目だけで、削除済みの項目の位置は変えない', () => {
    let data = named(named(named(initialData(), 'a', 'A', '2026-12-01'), 'b', 'B', '2026-12-01'), 'c', 'C', '2026-12-01');
    data = deleteDailyItem(data, 'b', '2026-12-05');
    data = moveDailyItem(data, 1, 0);
    expect(data.daily.items.map(i => i.id)).toEqual(['c', 'b', 'a']);
  });
});

describe('定期タブ', () => {
  it('第n○曜日と最終○曜日', () => {
    expect(nthWeekday(2026, 12, 2, 2)).toBe(8);    // 2026年12月 第2火曜
    expect(nthWeekday(2026, 12, 5, 4)).toBe(31);   // 最終木曜
    expect(nthWeekday(2026, 2, 1, 0)).toBe(1);     // 2026年2月1日は日曜
    expect(ruleText({ from: '2026-01-01', months: [3, 6, 9, 12], week: 5, dow: 0 })).toBe('3・6・9・12月 最終日曜');
    expect(dateLabel('2026-12-08', '2026-12-13')).toBe('12/8(火)');
    expect(dateLabel('2025-12-09', '2026-12-13')).toBe('2025/12/9(火)');
  });
  it('予定日は登録日から今年の12月31日まで。名前のない（登録中の）項目は出さない', () => {
    let data = setRuleName(newRule(initialData(), 'r', '2026-10-01'), 'r', '槽洗浄');
    data = changeRule(data, 'r', { week: 2, dow: 2 }, '2026-10-01'); // 登録した日の変更は書き換え
    expect(data.recurring.rules[0].history).toHaveLength(1);
    expect(occurrencesOf(data.recurring.rules[0], '2026-12-13')).toEqual(['2026-10-13', '2026-11-10', '2026-12-08']);
    expect(allOccurrences(newRule(data, 'x', '2026-10-01'), '2026-12-13')).toHaveLength(3);
  });
  it('件数は今日以前でまだチェックしていない予定の数。チェックしても並びは変わらない', () => {
    let data = setRuleName(changeRule(newRule(initialData(), 'r', '2026-10-01'), 'r', { week: 2, dow: 2 }, '2026-10-01'), 'r', '槽洗浄');
    expect(recDueCount(data, '2026-12-13')).toBe(3);
    data = toggleOccurrence(data, 'r|2026-11-10');
    expect(recDueCount(data, '2026-12-13')).toBe(2);
    expect(allOccurrences(data, '2026-12-13').map(o => o.date)).toEqual(['2026-10-13', '2026-11-10', '2026-12-08']);
  });
  it('ルールを変えると、今日より前の予定はチェック済みにし、今日からは新しいルール（履歴を残す）', () => {
    let data = setRuleName(changeRule(newRule(initialData(), 'r', '2026-10-01'), 'r', { week: 2, dow: 2 }, '2026-10-01'), 'r', '槽洗浄');
    data = changeRule(data, 'r', { months: [12] }, '2026-11-20');
    const rule = data.recurring.rules[0];
    expect(rule.history.map(e => e.from)).toEqual(['2026-10-01', '2026-11-20']);
    expect(occurrencesOf(rule, '2026-12-13')).toEqual(['2026-10-13', '2026-11-10', '2026-12-08']);
    expect(data.recurring.checks).toEqual({ 'r|2026-10-13': true, 'r|2026-11-10': true });
    expect(changeRule(data, 'r', { months: [12] }, '2026-11-21')).toBe(data); // 同じルールなら何もしない
  });
  it('名前を入れずに戻ると、新しい項目は登録しない。今ある項目は元の名前に戻す。削除するとチェックも消す', () => {
    expect(finishRule(newRule(initialData(), 'r', '2026-12-01'), 'r', true, '').recurring.rules).toEqual([]);
    let data = setRuleName(newRule(initialData(), 'r', '2026-12-01'), 'r', '槽洗浄');
    data = finishRule(setRuleName(data, 'r', ' '), 'r', false, '槽洗浄');
    expect(data.recurring.rules[0].name).toBe('槽洗浄');
    data = deleteRule(toggleOccurrence(data, 'r|2026-12-06'), 'r');
    expect(data.recurring).toEqual({ rules: [], checks: {} });
  });
});

describe('予定', () => {
  const entry = (id: string, time: string, freeTitle = '', titleId: string | null = 'title-0', nextDay = false) => ({ id, time, nextDay, freeTitle, titleId, elapsedTitle: '', elapsedTitleId: null as string | null });
  it('段階3までの（予定のない）データは、初期のタイトル候補と空の予定で読み込む', () => {
    const data = validateData({ version: 1, tabs: [], activeId: 'calendar', trash: [] });
    expect(data.titles.map(t => t.name)).toEqual(['起床', '準備', '作業', '休憩', '食事', '移動', '就寝']);
    expect(data.days).toEqual({});
    expect(() => validateData({ ...initialData(), days: { '2026-12-13': { title: '', entries: [{ ...entry('a', '8:00'), }] } } })).toThrow();
  });
  it('カレンダーは月曜日始まりで、その月に必要な行数（5週または6週）', () => {
    expect(calendarDays(2026, 12)).toHaveLength(35);
    expect(calendarDays(2026, 12)[0]).toBe('2026-11-30');
    expect(calendarDays(2026, 11)).toHaveLength(42);
    expect(calendarDays(2027, 2)).toHaveLength(28); // 2027年2月1日は月曜で28日まで（4週）
  });
  it('時刻順に並べ、隣り合う時刻の間に経過時間の行を作る。翌日指定は24時間を足す。▶ は現在時刻の行', () => {
    const entries = [entry('c', '01:00', '', 'title-6', true), entry('a', '08:00'), entry('b', '09:30', '朝の', 'title-1')];
    expect(timelineRows(entries).map(r => r.kind === 'time' ? r.entry.id : r.minutes)).toEqual(['a', 90, 'b', 930, 'c']);
    expect(formatElapsed(30)).toBe('30分');
    expect(formatElapsed(60)).toBe('1時間');
    expect(formatElapsed(1440)).toBe('24時間');
    expect(displayTitle(entries[2], initialTitles())).toBe('朝の準備');
    expect(currentRow('2026-12-13', entries, new Date(2026, 11, 13, 8, 0))).toBe('time:a');
    expect(currentRow('2026-12-13', entries, new Date(2026, 11, 13, 9, 0))).toBe('elapsed:a');
    expect(currentRow('2026-12-12', entries, new Date(2026, 11, 13, 9, 0))).toBeUndefined();
  });
  it('同じ時刻・タイトルなし・不正な時刻は登録できない。経過時間タイトルは開始側の予定に残す', () => {
    let data = saveEntry(initialData(), '2026-12-13', entry('a', '8:00'));
    expect(data.days['2026-12-13'].entries[0].time).toBe('08:00');
    expect(() => saveEntry(data, '2026-12-13', entry('b', '08:00', 'x'))).toThrow('同じ時刻が登録されています。');
    expect(() => saveEntry(data, '2026-12-13', entry('b', '09:00', ' ', null))).toThrow('タイトルを入力または選択してください。');
    expect(() => saveEntry(data, '2026-12-13', entry('b', '25:00'))).toThrow('時刻を正しく入力してください。');
    data = setElapsedTitle(saveEntry(data, '2026-12-13', entry('b', '09:00')), '2026-12-13', 'a', '準備', ELAPSED_SPARE);
    data = saveEntry(data, '2026-12-13', entry('a', '10:00')); // 最後の時刻になってもタイトルは残す
    expect(data.days['2026-12-13'].entries.find(e => e.id === 'a')).toMatchObject({ elapsedTitle: '準備', elapsedTitleId: ELAPSED_SPARE });
    data = removeEntry(removeEntry(data, '2026-12-13', 'a'), '2026-12-13', 'b');
    expect(data.days).toEqual({}); // 何もない日は記録を消す
  });
  it('タイトル候補は同じ名前を登録できない', () => {
    expect(saveTitle(initialData(), { id: 'n', name: ' 散歩 ' }).titles.at(-1)).toEqual({ id: 'n', name: '散歩' });
    expect(() => saveTitle(initialData(), { id: 'n', name: '起床' })).toThrow('同じ名前が登録されています。');
    expect(setDay(initialData(), '2026-12-13', { title: '旅行' }).days['2026-12-13']).toEqual({ title: '旅行', entries: [] });
  });
});

describe('リストの項目', () => {
  it('未完了の項目数は、空の項目と実行済みを数えない', () => {
    expect(pendingCount(list([P('a', 'a', [C('b', 'b'), C('c', 'c', true), C('d', '')]), P('e', '')], [P('f', 'f', [], true)]))).toBe(2);
  });
  it('確定：空なら削除、子を持つ親は元の文字に戻す。改行は空白', () => {
    let t = setItemText(list([P('a', ''), P('b', 'b', [C('c', 'c')])]), 'b', '');
    t = commitItem(commitItem(t, 'a', ''), 'b', 'b');
    expect(t.todo).toEqual([P('b', 'b', [C('c', 'c')])]);
    expect(setItemText(t, 'c', 'x\ny').todo[0].children[0].text).toBe('x y');
  });
  it('改行で同じ階層のすぐ下に新しい項目を作る（空・実行済みでは作らない）', () => {
    const t = list([P('a', 'a', [C('b', 'b')]), P('c', 'c')]);
    expect(ids(insertAfter(t, 'a', 'n')!.todo)).toEqual(['a,b', 'n', 'c']);
    expect(ids(insertAfter(t, 'b', 'n')!.todo)).toEqual(['a,b,n', 'c']);
    expect(insertAfter(list([P('a', ' ')]), 'a', 'n')).toBeNull();
    expect(ids(addItem(t, 'n').todo)).toEqual(['a,b', 'c', 'n']);
  });
  it('親をチェックすると子も一緒に、チェック済みの一番下へ（子のときと同じ）。外すと未完了の末尾へ', () => {
    let t = toggleItem(list([P('a', 'a', [C('b', 'b')]), P('c', 'c')]), 'a');
    expect(ids(t.todo)).toEqual(['c']);
    expect(t.done).toEqual([P('a', 'a', [C('b', 'b', true)], true)]);
    t = toggleItem(t, 'b'); // 実行済みの子を押すと、親ごと未完了に戻る
    expect(ids(t.todo)).toEqual(['c', 'a,b']);
    expect(t.todo[1].done || t.todo[1].children[0].done).toBe(false);
    t = toggleItem(toggleItem(list([P('a', 'a'), P('c', 'c')], [P('x', 'x', [], true)]), 'c'), 'a');
    expect([ids(t.todo), ids(t.done)]).toEqual([[], ['x', 'c', 'a']]);
    expect(ids(toggleItem(addItem(t, 'n'), 'x').todo)).toEqual(['n', 'x']);
  });
  it('子だけを実行済みにすると親の中で下へ。戻すと実行済みの子の前へ', () => {
    let t = toggleItem(list([P('a', 'a', [C('b', 'b'), C('c', 'c'), C('d', 'd')])]), 'b');
    expect(ids(t.todo)).toEqual(['a,c,d,b']);
    t = toggleItem(t, 'c');
    t = toggleItem(t, 'b');
    expect(ids(t.todo)).toEqual(['a,d,b,c']);
  });
  it('インデント・インデント解除・削除・実行済みの全削除', () => {
    const t = list([P('a', 'a'), P('b', 'b')], [P('x', 'x', [], true)]);
    expect(canIndent(t, 'a')).toBe(false);
    let u = indentItem(t, 'b');
    expect(ids(u.todo)).toEqual(['a,b']);
    u = outdentItem(u, 'b');
    expect(ids(u.todo)).toEqual(['a', 'b']);
    expect(ids(deleteItem(indentItem(t, 'b'), 'a').todo)).toEqual([]); // 親を消すと子も消える
    expect(clearDone(t).done).toEqual([]);
  });
  it('並び替え：親は子と一緒に、子は同じ状態どうしで動く', () => {
    const t = list([P('a', 'a', [C('b', 'b'), C('c', 'c'), C('d', 'd', true)]), P('e', 'e')]);
    expect(ids(moveParent(t, 'todo', 0, 1).todo)).toEqual(['e', 'a,b,c,d']);
    expect(ids(moveChild(t, 'c', 1, 0).todo)).toEqual(['a,c,b,d', 'e']);
  });
});

describe('現金管理', () => {
  const R = (id: string, date: string, kind: 'out' | 'in', amount: number, memo = ''): CashRecord => ({ id, date, kind, amount, memo });
  const started = (start = 10000) => setCashStart(initialData(), start);
  it('初めは空。最初の残高だけを持つ。古いデータ（現金管理なし）は空、「始まりの月」がある古いデータは始まりの月を捨てて読む', () => {
    expect(initialData().cash).toEqual({ start: null, records: [] });
    const { cash: _c, ...old } = initialData();
    expect(validateData(old).cash).toEqual({ start: null, records: [] });
    expect(started().cash).toEqual({ start: 10000, records: [] });
    expect(setCashStart(started(), -500).cash).toEqual({ start: -500, records: [] });
    const withMonth = { ...initialData(), cash: { start: 8000, startMonth: '2026-11', records: [R('a', '2026-11-03', 'out', 3000)] } };
    const read = validateData(withMonth);
    expect(read.cash).toEqual({ start: 8000, records: [R('a', '2026-11-03', 'out', 3000)] });
    expect(cashMonth(read.cash, '2026-12').closing).toBe(5000);
    expect(validateData({ ...initialData(), cash: { start: null, startMonth: null, records: [] } }).cash).toEqual({ start: null, records: [] });
    expect(() => validateData({ ...initialData(), cash: { start: null, records: [R('a', '2026-11-01', 'out', 1)] } })).toThrow();
    expect(() => validateData({ ...started(), cash: { ...started().cash, records: [R('a', '2026-11-01', 'out', 0)] } })).toThrow();
  });
  it('出金・入金で残高を計算する。前月の最後の残高が、今月の月初の残高になる。修正・削除でも計算し直す', () => {
    let d = started();
    d = saveCashRecord(d, R('a', '2026-11-03', 'out', 3000, ' 自販機 '), '2026-12-14');
    d = saveCashRecord(d, R('b', '2026-12-10', 'in', 500), '2026-12-14');
    d = saveCashRecord(d, R('c', '2026-12-02', 'out', 2354), '2026-12-14');
    expect(d.cash.records[0].memo).toBe('自販機');
    expect(cashOpening(d.cash, '2026-12')).toBe(7000);
    const dec = cashMonth(d.cash, '2026-12');
    expect(dec.records.map(r => r.id)).toEqual(['c', 'b']); // 古い順
    expect(dec).toMatchObject({ opening: 7000, closing: 5146, outTotal: 2354 });
    expect(cashMonth(d.cash, '2026-11')).toMatchObject({ opening: 10000, closing: 7000, outTotal: 3000 });
    d = saveCashRecord(d, R('a', '2026-11-03', 'out', 4000), '2026-12-14');   // 過去の月の修正
    expect(cashMonth(d.cash, '2026-12').closing).toBe(4146);
    d = saveCashRecord(d, R('x', '2025-06-30', 'in', 1000), '2026-12-14');    // ずっと前の月にも追加できる
    expect(cashMonth(d.cash, '2026-11')).toMatchObject({ opening: 11000, closing: 7000 });
    expect(cashMonth(d.cash, '2026-12')).toMatchObject({ opening: 7000, closing: 5146 });
    d = removeCashRecord(removeCashRecord(d, 'a'), 'x');
    expect(cashMonth(d.cash, '2026-12')).toMatchObject({ opening: 10000, closing: 8146 });
    d = setCashStart(d, 0);
    expect(cashMonth(d.cash, '2026-12').closing).toBe(-1854);              // マイナスも記録できる
  });
  it('未来の日・0円・最初の残高がないときは記録できない。今日以前ならいつでも記録できる', () => {
    const d = started();
    expect(() => saveCashRecord(d, R('a', '2026-12-15', 'out', 1), '2026-12-14')).toThrow();
    expect(() => saveCashRecord(d, R('a', '2026-11-01', 'out', 0), '2026-12-14')).toThrow();
    expect(() => saveCashRecord(initialData(), R('a', '2026-11-01', 'out', 1), '2026-12-14')).toThrow();
    expect(saveCashRecord(d, R('a', '2020-01-01', 'out', 1), '2026-12-14').cash.records).toHaveLength(1);
    expect(saveCashRecord(d, R('a', '2026-12-14', 'out', 1), '2026-12-14').cash.records).toHaveLength(1);
  });
  it('金額の表示と入力', () => {
    expect(formatYen(1234)).toBe('1,234円');
    expect(formatYen(-1234567)).toBe('−1,234,567円');
    expect(formatYen(0)).toBe('0円');
    expect(parseYen('１，２３４円')).toBe(1234);
    expect(parseYen('')).toBeNull();
    expect(parseYen('-5')).toBeNull();
    expect(parseYen('-5', true)).toBe(-5);
    expect(parseYen('1.5')).toBeNull();
    expect(parseYen('1000000000000')).toBeNull();
  });
  it('前月以前は記録がある月だけ（新しい順）。過去のデータの削除で今の残高は変わらない', () => {
    let d = started();
    d = saveCashRecord(d, R('a', '2026-11-03', 'out', 3000), '2026-12-14');
    d = saveCashRecord(d, R('z', '2026-08-20', 'in', 2000), '2026-12-14');
    d = saveCashRecord(d, R('b', '2026-12-01', 'out', 100), '2026-12-14');
    expect(cashPastMonths(d.cash, '2026-12-14')).toEqual(['2026-11', '2026-08']);   // 9・10月は記録がないので出さない
    expect(cashPastInfo(d.cash, '2026-12-14')).toEqual({ from: '2026-08', to: '2026-11', count: 2 });
    const before = cashMonth(d.cash, '2026-12').closing;
    const c = clearCashPast(d, '2026-12-14');
    expect(c.cash).toEqual({ start: 9000, records: [R('b', '2026-12-01', 'out', 100)] });
    expect(cashMonth(c.cash, '2026-12').closing).toBe(before);
    expect(cashPastMonths(c.cash, '2026-12-14')).toEqual([]);
    expect(cashPastInfo(c.cash, '2026-12-14')).toBeNull();
    expect(clearCashPast(c, '2026-12-14')).toBe(c);
    // 年をまたいでも並ぶ
    const y = saveCashRecord(saveCashRecord(started(), R('p', '2025-11-02', 'out', 1), '2026-01-10'), R('q', '2025-12-31', 'out', 1), '2026-01-10');
    expect(cashPastMonths(y.cash, '2026-01-10')).toEqual(['2025-12', '2025-11']);
  });
  it('バックアップに含まれる', () => {
    const d = saveCashRecord(started(), R('a', '2026-11-03', 'in', 5, 'x'), '2026-12-14');
    expect(parseBackup(serializeBackup(d)).data.cash).toEqual(d.cash);
  });
  it('残高チェック：付け外しと日時。現在の残高が変わったときだけ外れる', () => {
    const T = '2026-12-14', base = saveCashRecord(saveCashRecord(started(), R('a', '2026-11-03', 'out', 3000, 'x'), T), R('b', '2026-12-10', 'out', 500), T);
    expect(toggleCashCheck(initialData(), 5)).toEqual(initialData());            // 最初の残高がないうちは何もしない
    const on = toggleCashCheck(base, 5);
    expect(on.cash).toEqual({ ...base.cash, checkedAt: 5 });
    expect(toggleCashCheck(on, 9).cash).toEqual(base.cash);                      // もう一度で取り消し
    // 残高が変わる：外れる
    const gone = [saveCashRecord(on, R('c', T, 'out', 1), T), saveCashRecord(on, R('c', T, 'in', 1), T), saveCashRecord(on, R('b', '2026-12-10', 'out', 501), T),
      saveCashRecord(on, R('b', '2026-12-10', 'in', 500), T), saveCashRecord(on, R('a', '2026-11-03', 'out', 1), T), removeCashRecord(on, 'b'), setCashStart(on, 1)];
    for (const d of gone) expect(d.cash).not.toHaveProperty('checkedAt');
    expect(setCashStart(gone[6], 10000).cash).not.toHaveProperty('checkedAt');   // 元の金額に戻しても外れたまま
    // 残高が変わらない：外れない
    const kept = [saveCashRecord(on, R('b', '2026-12-10', 'out', 500, '駐車場'), T), saveCashRecord(on, R('b', '2026-10-01', 'out', 500), T), clearCashPast(on, T), setCashStart(on, 10000)];
    for (const d of kept) { expect(d.cash.checkedAt).toBe(5); expect(cashBalance(d.cash)).toBe(6500); }
    // バックアップ・読み込み
    expect(parseBackup(serializeBackup(on)).data.cash).toEqual(on.cash);
    expect(validateData(base).cash).not.toHaveProperty('checkedAt');
    expect(() => validateData({ ...on, cash: { ...on.cash, checkedAt: 'x' } })).toThrow();
  });
});

describe('貼り付けて追加', () => {
  const EXAMPLE = '• 豚こま肉（または牛こま）250g\n• じゃがいも 4〜5個\n• 玉ねぎ 1〜2個\n• にんじん 1本\n• しらたき 1袋\n• 絹さや、またはいんげん（お好みで）\n• 醤油、砂糖、みりん、酒、だし、サラダ油（家にない場合だけ）\n';
  it('例の7行が、記号「•」と前後の空白を取った7項目になる', () => {
    expect(parsePastedList(EXAMPLE)).toEqual([
      '豚こま肉（または牛こま）250g', 'じゃがいも 4〜5個', '玉ねぎ 1〜2個', 'にんじん 1本', 'しらたき 1袋', '絹さや、またはいんげん（お好みで）', '醤油、砂糖、みりん、酒、だし、サラダ油（家にない場合だけ）',
    ].map(text => ({ text, children: [] })));
  });
  it('先頭の記号を1つだけ取り除く。途中・末尾の記号や括弧は残す', () => {
    for (const line of ['- 牛乳', '* 牛乳', '+ 牛乳', '・牛乳', '● 牛乳', '→ 牛乳', '> 牛乳', '1. 牛乳', '12) 牛乳', '3、牛乳', '(1) 牛乳', '（10）牛乳', '① 牛乳', '⑳牛乳',
      '- [ ] 牛乳', '[x] 牛乳', '* [X] 牛乳', '# 牛乳', '### 牛乳', '  牛乳', '\u3000牛乳\t', '**牛乳**', '- **牛乳**'])
      expect(cleanPastedLine(line), line).toBe('牛乳');
    expect(cleanPastedLine('牛乳 - 2本')).toBe('牛乳 - 2本');
    expect(cleanPastedLine('・・牛乳')).toBe('・牛乳');            // 記号は1つだけ
    expect(cleanPastedLine('1.5kg の肉')).toBe('1.5kg の肉');      // 小数は番号ではない
    expect(cleanPastedLine('2本の牛乳')).toBe('2本の牛乳');
    expect(cleanPastedLine('豚肉（200g）')).toBe('豚肉（200g）');
    expect(cleanPastedLine('-')).toBe('');
    expect(cleanPastedLine('---')).toBe('');                       // 区切り線
  });
  it('空の行は無視する。字下げした行は直前の親の子にする（3段目以下も子）。最初の行が字下げされていても親', () => {
    const text = '    野菜\n      - 人参\n\n  \u3000 \n          - 皮むき\n      - 芋\n- 肉\n  - 豚\n\t- 鶏\n- 卵';
    expect(parsePastedList(text)).toEqual([
      { text: '野菜', children: ['人参', '皮むき', '芋'] },
      { text: '肉', children: ['豚', '鶏'] },
      { text: '卵', children: [] },
    ]);
    expect(parsePastedList('\n  \n- \n')).toEqual([]);
  });
  it('未完了の一番下に、読み取った順に未完了として足す', () => {
    let n = 0;
    const tab = { id: 'L', type: 'list' as const, title: 'x', todo: [{ id: 'a', text: '前から', done: false, children: [] }], done: [] };
    const next = appendPasted(tab, parsePastedList('- [x] 野菜\n  - [x] 人参\n- 卵'), () => 'n' + n++);
    expect(next.todo).toEqual([
      { id: 'a', text: '前から', done: false, children: [] },
      { id: 'n0', text: '野菜', done: false, children: [{ id: 'n1', text: '人参', done: false }] },
      { id: 'n2', text: '卵', done: false, children: [] },
    ]);
    expect(next.done).toEqual([]);
  });
});

describe('経過時間タイトル（自由入力・選択・自動入力）', () => {
  const E = (id: string, time: string, freeTitle: string, titleId: string | null = null, extra: Partial<Entry> = {}): Entry =>
    ({ id, time, nextDay: false, freeTitle, titleId, elapsedTitle: '', elapsedTitleId: null, ...extra });
  const day = (data: Data, k: string) => data.days[k].entries;
  const elapsedOf = (data: Data, k: string, id: string) => { const e = day(data, k).find(x => x.id === id)!; return { free: e.elapsedTitle, id: e.elapsedTitleId }; };

  it('最初の候補は7つ（自動入力の3つは決まった ID）。予定タイトル一覧とは別の一覧', () => {
    expect(initialElapsedTitles().map(t => t.name)).toEqual(['徒歩移動', '電車移動', '予備', '移動', '車移動', '待機', '準備']);
    expect(initialElapsedTitles().slice(0, 3).map(t => t.id)).toEqual([ELAPSED_WALK, ELAPSED_TRAIN, ELAPSED_SPARE]);
    expect(initialData().elapsedTitles).toEqual(initialElapsedTitles());
    const d = saveTitle(initialData(), { id: 'n', name: '起床' }, 'elapsedTitles'); // 予定タイトル一覧にある名前でも登録できる
    expect(d.elapsedTitles.at(-1)).toEqual({ id: 'n', name: '起床' });
    expect(d.titles).toEqual(initialData().titles);
    expect(() => saveTitle(d, { id: 'm', name: '予備' }, 'elapsedTitles')).toThrow('同じ名前が登録されています。');
  });
  it('今までのデータ：経過時間タイトルの候補がなければ最初の7つを加え、今あるタイトルは自由入力として引き継ぐ（表示は変わらない）', () => {
    const { elapsedTitles: _e, ...old } = initialData();
    const oldEntry = { id: 'a', time: '08:00', nextDay: false, freeTitle: '起床', titleId: null, elapsedTitle: '準備' };
    const d = validateData({ ...old, days: { '2026-12-13': { title: '', entries: [oldEntry, { ...oldEntry, id: 'b', time: '09:00' }] } },
      presets: [{ id: 'p', name: '型', entries: [{ ...oldEntry, id: undefined }] }] });
    expect(d.elapsedTitles).toEqual(initialElapsedTitles());
    expect(day(d, '2026-12-13')[0]).toMatchObject({ elapsedTitle: '準備', elapsedTitleId: null });
    expect(d.presets[0].entries[0]).toMatchObject({ elapsedTitle: '準備', elapsedTitleId: null });
    expect(elapsedDisplay(day(d, '2026-12-13')[0], d.elapsedTitles)).toBe('準備');
    // 古いバックアップ（経過時間のタイトルが1つの文字のもの）も同じ
    const backup = JSON.stringify({ format: 'techo-backup', schemaVersion: 1, exportedAt: '', data: { ...old, days: { '2026-12-13': { title: '', entries: [oldEntry] } } } });
    expect(day(parseBackup(backup).data, '2026-12-13')[0]).toMatchObject({ elapsedTitle: '準備', elapsedTitleId: null });
    // 新しい形はそのまま保存・読み込みできる
    const now = setElapsedTitle(d, '2026-12-13', 'a', '朝の', ELAPSED_SPARE);
    expect(parseBackup(serializeBackup(now)).data).toEqual(now);
  });
  it('入力：自由入力だけ・選択だけ・組み合わせ。表示は自由入力＋選択。両方空ならタイトルなし。削除した候補は名前を残す', () => {
    let d = setDay(initialData(), '2026-12-13', { entries: [E('a', '08:00', '起床'), E('b', '09:00', '出発')] });
    d = setElapsedTitle(d, '2026-12-13', 'a', ' 朝の ', null);
    expect(elapsedOf(d, '2026-12-13', 'a')).toEqual({ free: '朝の', id: null });
    d = setElapsedTitle(d, '2026-12-13', 'a', '', 'elapsed-prep');
    expect(elapsedDisplay(day(d, '2026-12-13')[0], d.elapsedTitles)).toBe('準備');
    d = setElapsedTitle(d, '2026-12-13', 'a', '朝の', 'elapsed-prep');
    expect(elapsedDisplay(day(d, '2026-12-13')[0], d.elapsedTitles)).toBe('朝の準備');
    expect(hasElapsedTitle(day(d, '2026-12-13')[0])).toBe(true);
    d = removeTitle(d, 'elapsed-prep', 'elapsedTitles');
    expect(elapsedDisplay(day(d, '2026-12-13')[0], d.elapsedTitles)).toBe('朝の準備');
    expect(() => setElapsedTitle(d, '2026-12-13', 'b', '', 'elapsed-prep')).toThrow('タイトル候補を選び直してください。');
    expect(() => setElapsedTitle(d, '2026-12-13', 'a', '', 'none')).toThrow('タイトル候補を選び直してください。');
    d = setElapsedTitle(d, '2026-12-13', 'a', '  ', null);
    expect(elapsedOf(d, '2026-12-13', 'a')).toEqual({ free: '', id: null });
    expect(hasElapsedTitle(day(d, '2026-12-13')[0])).toBe(false);
    expect(withElapsedTitle(day(d, '2026-12-13'), d.elapsedTitles, 'b', '歩き', ELAPSED_WALK).find(e => e.id === 'b')).toMatchObject({ elapsedTitle: '歩き', elapsedTitleId: ELAPSED_WALK });
  });
  it('時刻の追加・変更・削除で、経過時間タイトル（自由入力と選択）は開始側の時刻に残る。間に追加したら前半に残り、後半は空欄', () => {
    let d = setDay(initialData(), '2026-12-13', { entries: [E('a', '08:00', 'A', null, { elapsedTitle: '朝の', elapsedTitleId: ELAPSED_SPARE }), E('b', '10:00', 'B')] });
    d = saveEntry(d, '2026-12-13', E('c', '09:00', 'C'));
    expect(elapsedOf(d, '2026-12-13', 'a')).toEqual({ free: '朝の', id: ELAPSED_SPARE });
    expect(elapsedOf(d, '2026-12-13', 'c')).toEqual({ free: '', id: null });
    d = saveEntry(d, '2026-12-13', E('a', '07:30', 'A2'));
    expect(elapsedOf(d, '2026-12-13', 'a')).toEqual({ free: '朝の', id: ELAPSED_SPARE });
  });
  it('自動入力のルール（表示されるタイトル全体で判断。上から順に最初に当てはまったもの）', () => {
    const list = initialElapsedTitles();
    expect(ELAPSED_RULES).toHaveLength(4);
    expect(autoElapsedTitleId('起床', '出発', list)).toBe(ELAPSED_PREP);
    expect(autoElapsedTitleId('起床', '亀崎駅出発', list)).toBeNull();
    expect(autoElapsedTitleId('出発', '亀崎駅出発', list)).toBe(ELAPSED_WALK);
    expect(autoElapsedTitleId(' 出発 ', '亀崎駅出発', list)).toBe(ELAPSED_WALK);
    expect(autoElapsedTitleId('家を出発', '亀崎駅出発', list)).toBeNull();
    expect(autoElapsedTitleId('亀崎駅出発', '東刈谷駅到着', list)).toBe(ELAPSED_TRAIN);
    expect(autoElapsedTitleId('亀崎駅出発', '東刈谷到着', list)).toBeNull();
    expect(autoElapsedTitleId('東刈谷駅到着', '東刈谷集合', list)).toBe(ELAPSED_SPARE);
    expect(autoElapsedTitleId('東刈谷到着', '会社に集合', list)).toBe(ELAPSED_SPARE);
    expect(autoElapsedTitleId('到着', '集合する', list)).toBeNull();
    // 削除した選択肢のルールは使わない。名前を変えても ID で結びつく
    expect(autoElapsedTitleId('亀崎駅出発', '東刈谷駅到着', list.map(t => t.id === ELAPSED_TRAIN ? { ...t, deleted: true as const } : t))).toBeNull();
    expect(autoElapsedTitleId('亀崎駅出発', '東刈谷駅到着', list.map(t => t.id === ELAPSED_TRAIN ? { ...t, name: 'JR' } : t))).toBe(ELAPSED_TRAIN);
  });
  it('自動入力：タイトルが空の区間だけに入れ、入っているタイトルは変えない。今日より前の日には入れない', () => {
    let d = saveTitle(initialData(), { id: 'arr', name: '到着' });
    d = setDay(d, '2026-12-14', { entries: [
      E('a', '08:00', '出発'), E('b', '08:20', '亀崎駅出発'), E('c', '08:50', '東刈谷駅', 'arr'), E('d', '09:00', '会社', null, {}), E('e', '09:10', '会社集合'),
    ] });
    d = setDay(d, '2026-12-14', { entries: d.days['2026-12-14'].entries.map(e => e.id === 'd' ? { ...e, elapsedTitle: '自分で' } : e) });
    const filled = fillElapsedTitles(d, '2026-12-14', '2026-12-14');
    expect(['a', 'b', 'c', 'd', 'e'].map(id => elapsedOf(filled, '2026-12-14', id))).toEqual([
      { free: '', id: ELAPSED_WALK }, { free: '', id: ELAPSED_TRAIN }, { free: '', id: null }, { free: '自分で', id: null }, { free: '', id: null },
    ]);
    expect(fillElapsedTitles(d, '2026-12-14', '2026-12-15')).toBe(d);               // 過去の日
    expect(fillElapsedTitles(filled, '2026-12-14', '2026-12-14')).toBe(filled);     // 変わるものがなければそのまま
    expect(fillElapsedTitles(d, '2026-12-20', '2026-12-14')).toBe(d);               // 予定のない日
  });
  describe('時刻の自動追加', () => {
    const K = '2026-12-14';
    const add = (data: Data, e: Entry, today = K) => fillElapsedTitles(addAutoEntries(saveEntry(data, K, e), K, e.id, today), K, today);
    const view = (data: Data) => [...day(data, K)].sort((a, b) => minutes(a) - minutes(b))
      .map(e => `${e.nextDay ? '翌' : ''}${e.time} ${displayTitle(e, data.titles)}/${elapsedDisplay(e, data.elapsedTitles)}`);
    const minutes = (e: Entry) => Number(e.time.slice(0, 2)) * 60 + Number(e.time.slice(3)) + (e.nextDay ? 1440 : 0);

    it('亀崎駅出発→10分前に出発→90分前に起床と続く。選択肢があれば選択、なければ・削除済みなら自由入力', () => {
      const d = add(initialData(), E('a', '7:00', ' 亀崎駅出発 '));
      expect(view(d)).toEqual(['05:20 起床/準備', '06:50 出発/徒歩移動', '07:00  亀崎駅出発 /']);
      expect(day(d, K).find(e => e.time === '05:20')).toMatchObject({ freeTitle: '', titleId: 'title-0', elapsedTitle: '', elapsedTitleId: ELAPSED_PREP });
      expect(day(d, K).find(e => e.time === '06:50')).toMatchObject({ freeTitle: '出発', titleId: null });
      expect(new Set(day(d, K).map(e => e.id)).size).toBe(3);
      let t = saveTitle(removeTitle(initialData(), 'title-0'), { id: 'dep', name: '出発' });
      t = add(t, E('a', '07:00', '亀崎駅', 'dep'));               // 自由入力＋選択
      expect(day(t, K).find(e => e.time === '06:50')).toMatchObject({ freeTitle: '', titleId: 'dep' });
      expect(day(t, K).find(e => e.time === '05:20')).toMatchObject({ freeTitle: '起床', titleId: null });
      expect(view(add(initialData(), E('a', '08:00', '家を出発')))).toEqual(['08:00 家を出発/']);
    });
    it('追加しないとき：今日より前の日、同じタイトルが前にある、時刻が埋まっている、前の日になる。続くルールも動かない', () => {
      expect(view(add(initialData(), E('a', '07:00', '亀崎駅出発'), '2026-12-15'))).toEqual(['07:00 亀崎駅出発/']);
      const with1 = (e: Entry) => setDay(initialData(), K, { entries: [e] });
      expect(view(add(with1(E('x', '06:00', '出発')), E('a', '07:00', '亀崎駅出発')))).toEqual(['06:00 出発/徒歩移動', '07:00 亀崎駅出発/']);
      expect(view(add(with1(E('x', '06:50', '朝食')), E('a', '07:00', '亀崎駅出発')))).toEqual(['06:50 朝食/', '07:00 亀崎駅出発/']);
      expect(view(add(with1(E('x', '05:00', '', 'title-0')), E('a', '07:00', '亀崎駅出発')))).toEqual(['05:00 起床/準備', '06:50 出発/徒歩移動', '07:00 亀崎駅出発/']);
      expect(view(add(with1(E('x', '05:20', '朝食')), E('a', '07:00', '亀崎駅出発')))).toEqual(['05:20 朝食/', '06:50 出発/徒歩移動', '07:00 亀崎駅出発/']);
      // 同じタイトルがきっかけより後にあるだけなら追加する
      expect(view(add(with1(E('x', '20:00', '', 'title-0')), E('a', '08:00', '出発')))).toEqual(['06:30 起床/準備', '08:00 出発/', '20:00 起床/']);
      expect(view(add(initialData(), E('a', '01:00', '出発')))).toEqual(['01:00 出発/']);
      expect(view(add(initialData(), E('a', '01:30', '出発')))).toEqual(['00:00 起床/準備', '01:30 出発/']);
      expect(view(add(initialData(), E('a', '00:05', '亀崎駅出発')))).toEqual(['00:05 亀崎駅出発/']);
    });
    it('翌日の時刻：計算した時刻が翌日の範囲なら翌日の印を付け、その日の範囲なら付けない', () => {
      const N = { nextDay: true };
      expect(view(add(initialData(), E('a', '01:00', '亀崎駅出発', null, N)))).toEqual(['23:20 起床/準備', '翌00:50 出発/徒歩移動', '翌01:00 亀崎駅出発/']);
      expect(view(add(initialData(), E('a', '00:10', '亀崎駅出発', null, N)))).toEqual(['22:30 起床/準備', '翌00:00 出発/徒歩移動', '翌00:10 亀崎駅出発/']);
      // 同じ時刻でも翌日の印が違えば別の時刻
      expect(view(add(setDay(initialData(), K, { entries: [E('x', '00:50', '夜食')] }), E('a', '01:00', '亀崎駅出発', null, N))))
        .toEqual(['00:50 夜食/', '23:20 起床/準備', '翌00:50 出発/徒歩移動', '翌01:00 亀崎駅出発/']);
    });
    it('間に追加したときは、今ある経過時間タイトルを前半に残し、後半は空欄から自動入力する', () => {
      const d = setDay(initialData(), K, { entries: [E('x', '04:00', '夜勤', null, { elapsedTitle: '自分で' }), E('y', '09:00', '会社')] });
      expect(view(add(d, E('a', '07:00', '亀崎駅出発')))).toEqual(['04:00 夜勤/自分で', '05:20 起床/準備', '06:50 出発/徒歩移動', '07:00 亀崎駅出発/', '09:00 会社/']);
    });
  });
});

describe('リストの削除済みの項目（24時間残して元に戻せる）', () => {
  const C = (id: string, done = false) => ({ id, text: id.toUpperCase(), done });
  const P = (id: string, children: ReturnType<typeof C>[] = [], done = false): ListItem => ({ id, text: id.toUpperCase(), done, children });
  const tab = (): ListTab => ({ id: 'l', type: 'list', title: 'L', todo: [P('a', [C('a1'), C('a2', true)]), P('b'), P('c')], done: [P('d', [C('d1', true)], true), P('e', [], true)] });
  const T0 = 1_000_000;
  it('削除：親は子と一緒に、子だけなら元の親の ID を付けて、削除した日時とチェックの状態を残す。件数には数えない', () => {
    let t = deleteItem(tab(), 'a', T0);
    expect(t.todo.map(p => p.id)).toEqual(['b', 'c']);
    expect(t.removed).toEqual([{ item: P('a', [C('a1'), C('a2', true)]), deletedAt: T0, parentId: null }]);
    t = deleteItem(t, 'd1', T0 + 1);
    expect(t.removed![0]).toEqual({ item: { ...P('d1'), done: true }, deletedAt: T0 + 1, parentId: 'd' });
    expect(pendingCount(t)).toBe(2);
    // 空のまま確定して消えた項目は、削除済みにしない
    const empty = commitItem(setItemText(addItem(t, 'z'), 'z', ''), 'z', '');
    expect(empty.removed).toHaveLength(2);
    expect(empty.todo.map(p => p.id)).toEqual(['b', 'c']);
  });
  it('チェック済みの子項目を削除：その親のチェック済みの子だけが、並び順のまま削除済みになり、元に戻せる', () => {
    const t0: ListTab = { ...tab(), todo: [P('a', [C('a1'), C('a2', true), C('a3', true)]), P('b', [C('b1', true)])] };
    let t = clearDoneChildren(t0, 'a', T0);
    expect(t.todo).toEqual([P('a', [C('a1')]), P('b', [C('b1', true)])]);
    expect(t.done).toEqual(t0.done);
    expect(removedItems(t)).toEqual(['a2', 'a3'].map(id => ({ item: P(id, [], true), deletedAt: T0, parentId: 'a' })));
    t = restoreItem(restoreItem(t, 'a2'), 'a3');
    expect(t.todo).toEqual(t0.todo);
    expect(clearDoneChildren(tab(), 'd', T0)).toEqual(tab()); // チェック済みの親・子のない親には何もしない
    expect(clearDoneChildren(tab(), 'b', T0).removed).toBeUndefined();
  });
  it('チェック済みを削除：まとめて削除済み（並び順のまま）', () => {
    const t = clearDone(deleteItem(tab(), 'b', T0), T0 + 5);
    expect(t.done).toEqual([]);
    expect(removedItems(t).map(r => [r.item.id, r.item.done, r.deletedAt])).toEqual([['d', true, T0 + 5], ['e', true, T0 + 5], ['b', false, T0]]);
  });
  it('元に戻す：チェックの状態のまま。未完了は未完了の一番下、実行済みは実行済みの一番上。親は子と一緒に', () => {
    let t = clearDone(deleteItem(tab(), 'a', T0), T0);
    t = restoreItem(t, 'a');
    expect(t.todo.map(p => p.id)).toEqual(['b', 'c', 'a']);
    expect(t.todo[2].children).toEqual([C('a1'), C('a2', true)]);
    t = restoreItem(restoreItem(t, 'e'), 'd');
    expect(t.done.map(p => p.id)).toEqual(['d', 'e']);
    expect(t.done[0]).toEqual(P('d', [C('d1', true)], true));
    expect(t.removed).toEqual([]);
    expect(restoreItem(t, 'none')).toBe(t);
  });
  it('子だけを戻す：元の親があればその子へ（未完了の子の一番下）。親が削除済み・完全に消えたなら親の項目として戻す', () => {
    let t = deleteItem(tab(), 'a1', T0);
    t = restoreItem(t, 'a1');
    expect(t.todo[0].children.map(c => c.id)).toEqual(['a1', 'a2']);
    t = deleteItem(t, 'a2', T0);             // 実行済みの子は子の一番下
    t = restoreItem(t, 'a2');
    expect(t.todo[0].children.map(c => [c.id, c.done])).toEqual([['a1', false], ['a2', true]]);
    // 親も削除済み：子は親の項目として、チェックの状態のまま戻す（親は戻さない）
    t = deleteItem(deleteItem(t, 'a2', T0), 'a', T0 + 1);
    t = restoreItem(t, 'a2');
    expect(t.done[0]).toEqual(P('a2', [], true));
    expect(removedItems(t).map(r => r.item.id)).toEqual(['a']);
    // 実行済みの親の子に戻すときは、実行済みにする
    t = deleteItem(tab(), 'd1', T0);
    t = { ...t, removed: t.removed!.map(r => ({ ...r, item: { ...r.item, done: false } })) };
    expect(restoreItem(t, 'd1').done[0].children).toEqual([C('d1', true)]);
  });
  it('24時間たったものは完全に消す（タブとゴミ箱の中のリスト）', () => {
    const t = deleteItem(deleteItem(tab(), 'a', T0), 'b', T0 + 1000);
    expect(purgeRemovedItems(t, T0 + REMOVED_TTL - 1)).toBe(t);
    expect(removedItems(purgeRemovedItems(t, T0 + REMOVED_TTL)).map(r => r.item.id)).toEqual(['b']);
    let d = { ...initialData(), tabs: [...initialData().tabs, t] };
    d = deleteTab(d, 'l', T0 + 2000);
    const purged = purgeTrash(d, T0 + REMOVED_TTL + 1);
    expect((purged.trash[0].tab as ListTab).removed!.map(r => r.item.id)).toEqual(['b']);
    expect(purgeTrash(purged, T0 + REMOVED_TTL + 2)).toBe(purged);
    // ゴミ箱から戻すと削除済みも戻る（期限はそのまま）
    expect((restoreTab(purged, 'l').tabs.at(-1) as ListTab).removed![0].deletedAt).toBe(T0 + 1000);
  });
  it('保存データ・バックアップ：削除済みの項目を含めて読み込める。削除済みのない以前の形も読める。形が違えば断る', () => {
    const t = deleteItem(tab(), 'a', T0);
    const d = { ...initialData(), tabs: [...initialData().tabs, t] };
    expect(validateData(JSON.parse(JSON.stringify(d)))).toEqual(d);
    const old = { ...initialData(), tabs: [...initialData().tabs, tab()] };
    expect(validateData(old).tabs.at(-1)).toEqual(tab());
    expect(() => validateData({ ...d, tabs: [...initialData().tabs, { ...t, removed: [{ item: P('x'), deletedAt: 'x', parentId: null }] }] })).toThrow();
  });
});

describe('起動したときに開くタブ', () => {
  const E = (time: string, nextDay = false): Entry => ({ id: time, time, nextDay, freeTitle: '', titleId: null, elapsedTitle: '', elapsedTitleId: null });
  const D = '2026-12-19', at = (time: string, date = D) => new Date(`${date}T${time}:00`);
  const withDay = (entries: Entry[], title = '', date = D) => setDay(initialData(), date, { title, entries });
  it('今日の最初の時刻の90分前から最後の時刻まで（分の単位。並び順によらない）', () => {
    expect(TODAY_LEAD_MIN).toBe(90);
    const d = withDay([E('18:00'), E('09:00'), E('12:00')]);
    for (const [t, open] of [['00:00', false], ['07:29', false], ['07:30', true], ['09:00', true], ['15:00', true], ['18:00', true], ['18:01', false]] as const) expect([t, inTodaySchedule(d, at(t))]).toEqual([t, open]);
    expect(inTodaySchedule(withDay([E('00:30')]), at('00:00'))).toBe(true);
    expect(inTodaySchedule(withDay([E('00:30')]), at('00:31'))).toBe(false);
  });
  it('翌日の印の時刻は24時間を足す。前日の予定は見ない。時刻がない日は対象外', () => {
    const d = withDay([E('22:00'), E('01:00', true)]);
    for (const [t, open] of [['20:29', false], ['20:30', true], ['23:59', true]] as const) expect([t, inTodaySchedule(d, at(t))]).toEqual([t, open]);
    expect(inTodaySchedule(d, at('00:30', '2026-12-20'))).toBe(false);        // 日付が変わったら、新しい今日だけで判断する
    expect(inTodaySchedule(withDay([E('01:00', true)]), at('23:30'))).toBe(true);
    expect(inTodaySchedule(withDay([E('01:00', true)]), at('01:00'))).toBe(false);
    expect(inTodaySchedule(withDay([], '旅行'), at('12:00'))).toBe(false);
    expect(inTodaySchedule(initialData(), at('12:00'))).toBe(false);
  });
  it('今日の予定の時間帯 → 選んだタブ → 前回のタブ の順に決める', () => {
    const d = setActive(withDay([E('09:00')]), 'cash');
    expect(openStartTab(d, at('05:00'))).toBe(d);
    expect(openStartTab(setStartTab(d, 'daily'), at('05:00')).activeId).toBe('daily');
    expect(openStartTab(setStartTab(d, 'daily'), at('09:00')).activeId).toBe('today');
    expect(openStartTab(setStartTab(setStartTab(d, 'daily'), null), at('05:00')).activeId).toBe('cash');
    expect(openStartTab({ ...d, startTab: 'today' }, at('05:00')).activeId).toBe('cash');
  });
  it('選んだタブを削除すると「選ばない」と同じ。設定は残り、元に戻すとまた選んだタブになる', () => {
    const made = createUserTab(initialData(), 'memo', 'm');
    const d = setStartTab(made, 'm');
    expect(startTabChoices(d).map(t => t.id)).toEqual(d.tabs.map(t => t.id).filter(id => id !== 'today'));
    expect(chosenStartTab(d)).toBe('m');
    const gone = setActive(deleteTab(d, 'm', 0), 'cash');
    expect(chosenStartTab(gone)).toBeNull();
    expect(openStartTab(gone, at('05:00')).activeId).toBe('cash');
    expect(chosenStartTab(purgeTrash(gone, TRASH_TTL))).toBeNull();
    expect(openStartTab(restoreTab(gone, 'm'), at('05:00')).activeId).toBe('m');
  });
  it('バックアップに含まれる。設定がない古いデータは選んでいない状態', () => {
    const d = setStartTab(initialData(), 'agenda');
    expect(parseBackup(serializeBackup(d)).data.startTab).toBe('agenda');
    expect(validateData(initialData())).not.toHaveProperty('startTab');
    expect(setStartTab(d, null)).toEqual(initialData());
    expect(() => validateData({ ...d, startTab: 1 })).toThrow();
  });
});

it('次の時刻までの残り：今より後の一番近い時刻まで（分の単位）。今日でない・もう時刻がないなら null', () => {
  const E = (time: string, nextDay = false): Entry => ({ id: time, time, nextDay, freeTitle: '', titleId: null, elapsedTitle: '', elapsedTitleId: null });
  const D = '2026-12-20', at = (time: string) => new Date(`${D}T${time}`), list = [E('10:25'), E('09:00'), E('00:30', true)];
  for (const [time, n] of [['07:55:59', 65], ['08:59:59', 1], ['09:00:00', 85], ['10:25:00', 845], ['23:59:00', 31]] as const) expect(minutesToNext(D, list, at(time))).toBe(n);
  expect(minutesToNext(D, [E('09:00')], at('09:00:00'))).toBeNull();
  expect(minutesToNext(D, [], at('09:00:00'))).toBeNull();
  expect(minutesToNext('2026-12-21', list, at('07:00:00'))).toBeNull();
});

describe('メモの太字の行', () => {
  it('先頭が半角の「# 」の行だけを太字にし、表示の位置を元の位置に直す', () => {
    const text = '# 買い物\n#買い物\n＃ 買い物\n#　買い物\n # 買い物\n# \n\n# # 終';
    expect(memoLines(text).map(l => [l.bold, l.text])).toEqual([[true, '買い物'], [false, '#買い物'], [false, '＃ 買い物'], [false, '#　買い物'], [false, ' # 買い物'], [true, ''], [false, ''], [true, '# 終']]);
    expect([hasBoldLine(text), hasBoldLine('#買い物\n # a'), hasBoldLine('')]).toEqual([true, false, false]);
    const t = '# ab\ncd\n# \n# e';               // 表示は「ab\ncd\n\ne」
    expect(Array.from({ length: 9 }, (_, i) => memoOffset(t, i))).toEqual([2, 3, 4, 5, 6, 7, 10, 13, 14]);
    expect(memoOffset(t, 99)).toBe(t.length);
  });
  it('付け外し：かかる行がすべて太字なら外し、そうでなければ付いていない行に付ける。位置は同じ文字に残す', () => {
    /** 「|」で選択の始まりと終わり（1つならカーソル）を書く。 */
    const run = (s: string) => {
      const [x, y, z] = s.split('|'), r = toggleBold(x + y + (z ?? ''), x.length, z === undefined ? x.length : x.length + y.length);
      return r.start === r.end ? `${r.text.slice(0, r.start)}|${r.text.slice(r.start)}` : `${r.text.slice(0, r.start)}|${r.text.slice(r.start, r.end)}|${r.text.slice(r.end)}`;
    };
    for (const [from, to] of [
      ['|', '# |'], ['# |', '|'], ['|ab', '# |ab'], ['a|b\nc', '# a|b\nc'], ['# a|b\nc', 'a|b\nc'], ['|# ab', '|ab'], ['#| ab', '|ab'], ['x\n|\ny', 'x\n# |\ny'], ['x\ny|', 'x\n# y|'],
      ['a|b\ncd\ne|f\ng', '# a|b\n# cd\n# e|f\ng'], ['# a|b\ncd\n# e|f', '# a|b\n# cd\n# e|f'], ['# a|b\n# cd\n# e|f\n# g', 'a|b\ncd\ne|f\n# g'],
      ['|ab\n|cd', '# |ab\n|cd'], ['\n|ab', '\n# |ab'], ['|\nab', '# |\nab'], ['|\n|ab', '# |\n|ab'], [' # a|', '#  # a|'], ['#a|', '# #a|'],
    ]) expect([from, run(from)]).toEqual([from, to]);
    expect([isBoldAt('# a\nb', 1, 1), isBoldAt('# a\nb', 1, 4), isBoldAt('# a\nb', 1, 5), isBoldAt('# a\nb', 4, 4)]).toEqual([true, true, false, false]);
  });
});

describe('残高確認', () => {
  const T = '2026-12-15';
  const rule = (id: string, day: number, amount: number, every: 1 | 2, from: string): BalanceRule => ({ id, account: 'A', day, item: id, amount, every, from });
  const base = (): Balance => {
    let b = saveBalanceAccount(saveBalanceAccount(emptyBalance(), { id: 'A', name: ' A銀行 ', start: 100000 }), { id: 'B', name: 'B', start: -500 });
    b = saveBalanceRecord(b, { id: 'x', date: '2026-10-05', kind: 'out', account: 'A', amount: 1000, item: '' }, T);
    b = saveBalanceRecord(b, { id: 'y', date: '2027-02-03', kind: 'in', account: 'B', amount: 700, item: ' 給料 ' }, T);
    return saveBalanceRule(saveBalanceRule(b, rule('毎月', 31, 2000, 1, '2026-11')), rule('隔月', 3, 30, 2, '2026-09'));
  };
  it('引き落とし日：開始月より前にはさかのぼらない。隔月は開始月から2か月ごと。その月にない日は末日', () => {
    const m = rule('a', 31, 1, 1, '2026-11'), e = rule('b', 30, 1, 2, '2026-12');
    expect(['2026-10', '2026-11', '2026-12', '2027-02', '2028-02'].map(x => balanceRuleDate(m, x))).toEqual([null, '2026-11-30', '2026-12-31', '2027-02-28', '2028-02-29']);
    expect(['2026-10', '2026-12', '2027-01', '2027-02', '2027-03', '2027-04'].map(x => balanceRuleDate(e, x))).toEqual([null, '2026-12-30', null, '2027-02-28', null, '2027-04-30']);
  });
  it('月末の残高は、その月までの行を足したものと同じ。並ぶ月', () => {
    const b = base();
    expect(accountsTotal(b)).toBe(99500);
    let total = accountsTotal(b);
    for (let m = '2026-08'; m <= '2028-03'; m = shiftMonth(m, 1)) { total += balanceRows(b, m).reduce((s, r) => s + r.amount, 0); expect([m, balanceClosing(b, m)]).toEqual([m, total]); }
    expect(balanceRows(b, '2027-02')).toEqual([]
      .concat(...[[{ key: 'm:y', date: '2027-02-03', item: '給料', amount: 700, record: expect.anything() }, { key: 'r:毎月', date: '2027-02-28', item: '毎月', amount: -2000, rule: expect.anything() }]] as never[]));
    expect(balanceMonths(b, T)).toEqual(['2026-12', '2027-01', '2027-02']);
    expect(balanceMonths({ ...b, records: [] }, T)).toEqual(['2026-12']);
    expect(balancePastMonths(b, T)).toEqual(['2026-11', '2026-10', '2026-09']);
    expect(balancePastInfo(b, T)).toEqual({ from: '2026-09', to: '2026-11', count: 4 });
  });
  it('過去のデータを削除：今月以降の残高は変わらない。隔月の月もずれない。口座を変えると合計に反映する。もう一度削除できる', () => {
    const b = base(), c = clearBalancePast(b, T);
    expect(c.records.map(r => r.id)).toEqual(['y']);
    expect(c.rules).toEqual(b.rules);
    expect(c.carry).toEqual({ amounts: { A: -1000 - 2000 - 60, B: 0 }, month: '2026-12' });
    for (let m = '2026-12'; m <= '2028-03'; m = shiftMonth(m, 1)) { expect(balanceClosing(c, m)).toBe(balanceClosing(b, m)); expect(balanceRows(c, m)).toEqual(balanceRows(b, m)); }
    expect(balancePastMonths(c, T)).toEqual([]);
    expect(balancePastInfo(c, T)).toBeNull();
    expect(clearBalancePast(c, T)).toBe(c);
    expect(balanceRows(c, '2026-11')).toEqual([]);
    expect(balanceClosing(saveBalanceAccount(c, { id: 'B', name: 'B', start: 500 }), '2026-12')).toBe(balanceClosing(b, '2026-12') + 1000);
    const later = clearBalancePast(c, '2027-03-01');
    expect(later.carry!.month).toBe('2027-03');
    expect(balanceClosing(later, '2027-05')).toBe(balanceClosing(b, '2027-05'));
    expect(() => saveBalanceRecord(c, { id: 'z', date: '2026-11-30', kind: 'out', account: 'A', amount: 1, item: '' }, T)).toThrow();
    expect(removeBalanceRule(c, '毎月').rules).toHaveLength(1);
  });
  it('検証とバックアップ。形が違えば例外、ない古いバックアップは空', () => {
    const b = clearBalancePast(base(), T);
    expect(validateBalance(JSON.parse(JSON.stringify(b)))).toEqual(b);
    expect(parseBackup(serializeBackup(initialData(), b))).toEqual({ data: initialData(), balance: b });
    const { balance: _b, ...old } = JSON.parse(serializeBackup(initialData(), b));
    expect(parseBackup(JSON.stringify(old)).balance).toEqual(emptyBalance());
    for (const bad of [null, {}, { ...b, version: 1 }, { ...b, carry: { amounts: {}, month: '2026-13' } }, { ...b, carry: { amount: 1, month: '2026-12' } }, { ...b, accounts: [] }, { ...b, records: [{ id: 'm', date: T, kind: 'move', from: 'A', to: 'A', amount: 1, item: '' }] }, { ...b, rules: [{ ...b.rules[0], every: 3 }] }, { ...b, records: [{ ...b.records[0], amount: 0 }] }]) expect(() => validateBalance(bad)).toThrow();
    expect(() => saveBalanceRecord(b, { id: 'z', date: '2026-12-15', kind: 'out', account: 'A', amount: 0, item: '' }, T)).toThrow();
    expect(() => saveBalanceRecord(b, { id: 'z', date: '2226-12-15', kind: 'out', account: 'A', amount: 1, item: '' }, T)).toThrow();
    expect(() => saveBalanceAccount(b, { id: 'z', name: ' ', start: 1 })).toThrow();
    // 口座を分けていない版 1 は、残高確認だけを空にして読み込む。版 2 で形が違うものは読まない
    const file = JSON.parse(serializeBackup(setCashStart(initialData(), 5), b));
    expect(parseBackup(JSON.stringify({ ...file, balance: { version: 1, accounts: [{ id: 'A', name: 'A', start: 1 }], records: [], rules: [], carry: null } }))).toEqual({ data: setCashStart(initialData(), 5), balance: emptyBalance() });
    expect(() => parseBackup(JSON.stringify({ ...file, balance: { version: 2 } }))).toThrow();
  });
  const withMoves = () => {
    let b = saveBalanceRecord(base(), { id: 'm1', date: '2026-11-10', kind: 'move', from: 'A', to: 'B', amount: 5000, item: '' }, T);
    b = saveBalanceRecord(b, { id: 'm2', date: '2027-04-01', kind: 'move', from: 'B', to: 'A', amount: 300, item: '戻す' }, T);
    return saveBalanceRule(b, { ...rule('Bの定期', 5, 11, 1, '2026-10'), account: 'B' });
  };
  it('口座ごとの残高：行を足したものと同じで、合計は「すべて」と同じ。移動は合計を変えない。並ぶ月も口座で決まる', () => {
    const b = withMoves(), noMove = { ...b, records: b.records.filter(r => r.kind !== 'move') };
    for (const scope of ['A', 'B']) {
      let total = accountsTotal(b, scope);
      for (let m = '2026-08'; m <= '2028-03'; m = shiftMonth(m, 1)) { total += balanceRows(b, m, scope).reduce((s, r) => s + r.amount, 0); expect([scope, m, balanceClosing(b, m, scope)]).toEqual([scope, m, total]); }
    }
    for (let m = '2026-08'; m <= '2028-03'; m = shiftMonth(m, 1)) expect([balanceClosing(b, m, 'A') + balanceClosing(b, m, 'B'), balanceClosing(noMove, m)]).toEqual([balanceClosing(b, m), balanceClosing(b, m)]);
    expect([null, 'A', 'B'].map(s => balanceRows(b, '2026-11', s).filter(r => r.record).map(r => r.amount))).toEqual([[0], [-5000], [5000]]);
    expect(balanceClosing(b, '2026-11', 'B')).toBe(-500 + 5000 - 22);
    expect([balanceMonths(b, T).length, balanceMonths(noMove, T, 'A').length, balanceMonths(noMove, T, 'B').length]).toEqual([5, 1, 3]);
    expect([balancePastMonths(b, T, 'A'), balancePastMonths(b, T, 'B')]).toEqual([['2026-11', '2026-10', '2026-09'], ['2026-11', '2026-10']]);
  });
  it('過去のデータを削除しても、どの口座の残高も変わらない（続けて削除しても）。件数は全口座の行の数', () => {
    const b = withMoves(), c = clearBalancePast(b, T), later = clearBalancePast(c, '2027-05-01');
    expect(balancePastInfo(b, T)!.count).toBe(4 + 1 + 2);
    expect(c.records.map(r => r.id)).toEqual(['y', 'm2']);
    expect(c.carry!.amounts).toEqual({ A: -3060 - 5000, B: 5000 - 22 });
    for (const scope of [null, 'A', 'B']) for (let m = '2026-12'; m <= '2028-03'; m = shiftMonth(m, 1)) {
      expect([scope, m, balanceClosing(c, m, scope)]).toEqual([scope, m, balanceClosing(b, m, scope)]);
      if (m >= '2027-05') expect(balanceClosing(later, m, scope)).toBe(balanceClosing(b, m, scope));
    }
    // 使われている口座は削除できない。繰越だけが残る口座は、繰越と一緒に消える
    expect(() => removeBalanceAccount(c, 'A')).toThrow('この口座を使っている入出金・定期引き落としがあるため削除できません');
    expect(() => removeBalanceAccount({ ...c, records: c.records.filter(r => r.kind === 'move'), rules: [] }, 'B')).toThrow();
    const free = removeBalanceAccount({ ...c, records: [], rules: [] }, 'B');
    expect([free.accounts.map(a => a.id), free.carry!.amounts]).toEqual([['A'], { A: -8060 }]);
    expect(() => saveBalanceRecord(b, { id: 'z', date: T, kind: 'move', from: 'A', to: 'A', amount: 1, item: '' }, T)).toThrow('別の口座');
    expect(() => saveBalanceRecord(b, { id: 'z', date: T, kind: 'out', account: 'なし', amount: 1, item: '' }, T)).toThrow();
    expect(() => saveBalanceRule(b, { ...rule('z', 1, 1, 1, '2026-12'), account: 'なし' })).toThrow();
  });
  it('統合：同じ月・同じ名前（前後の空白は除く）・同じ種類の手動の入出金が2件以上のときだけ、最後の日付の位置で1行にする', () => {
    const r = (id: string, day: string, item: string, amount = 100, kind: 'out' | 'in' = 'out', account = 'A') => ({ id, date: `2026-12-${day}`, kind, account, amount, item });
    const b: Balance = { ...emptyBalance(), accounts: [{ id: 'A', name: 'A', start: 0 }, { id: 'B', name: 'B', start: 0 }], records: [
      r('1', '01', 'コンビニ', 500), r('2', '20', ' コンビニ ', 300, 'out', 'B'), r('3', '10', 'コンビニ', 50, 'in'), r('4', '20', '本'), r('5', '03', ''), r('6', '04', ''), r('7', '20', 'コンビニ', 20),
      { ...r('8', '01', 'コンビニ'), date: '2027-01-01' }, { id: '9', date: '2026-12-05', kind: 'move', from: 'A', to: 'B', amount: 1, item: 'コンビニ' }, { id: '10', date: '2026-12-06', kind: 'move', from: 'A', to: 'B', amount: 1, item: 'コンビニ' },
    ], rules: [{ ...rule('q', 20, 9, 1, '2026-12'), item: 'コンビニ' }] };
    const view = (scope: string | null, month = '2026-12') => groupBalanceRows(balanceRows(b, month, scope)).map(x => 'rows' in x ? [x.date.slice(8), `${x.item}×${x.rows.length}`, x.amount, x.rows.map(y => y.record!.id).join()] : [x.date.slice(8), x.key, x.amount]);
    expect(view(null)).toEqual([['03', 'm:5', -100], ['04', 'm:6', -100], ['05', 'm:9', 0], ['06', 'm:10', 0], ['10', 'm:3', 50], ['20', 'm:4', -100], ['20', 'コンビニ×3', -820, '1,2,7'], ['20', 'r:q', -9]]);
    expect(view('A').filter(x => x.length === 4)).toEqual([['20', 'コンビニ×2', -520, '1,7']]);
    expect(view('B')).toEqual([['05', 'm:9', 1], ['06', 'm:10', 1], ['20', 'm:2', -300]]);
    expect(view(null, '2027-01')).toEqual([['01', 'm:8', -100], ['20', 'r:q', -9]]);
  });
});

describe('バックアップのお知らせ', () => {
  it('日曜日に、その週の月曜0:00より後に書き出していなければ出す', () => {
    const sunday = new Date(2026, 11, 20, 23, 59), monday = new Date(2026, 11, 14).getTime();
    expect([undefined, monday - 1, monday, sunday.getTime()].map(last => backupDue(sunday, last))).toEqual([true, true, false, false]);
    for (let d = 14; d < 20; d++) expect(backupDue(new Date(2026, 11, d, 12), undefined)).toBe(false);
    expect(backupDue(new Date(2027, 0, 3, 0, 0), new Date(2026, 11, 28).getTime())).toBe(false); // 年をまたぐ週
  });
  it('入力したものが何もないか：タブの並び・開くタブは数えず、どれか1つでも入力があれば空ではない', () => {
    const d = initialData(), b = emptyBalance();
    expect(isUntouched(moveTab(setActive(d, 'daily'), 0, 3), b)).toBe(true);
    expect(isUntouched({ ...d, days: { '2026-12-20': { title: ' ', entries: [] } } }, b)).toBe(true);
    const memo = createUserTab(d, 'memo', 'm');
    const some: [Data, Balance][] = [
      [memo, b], [deleteTab(memo, 'm', 1), b], [{ ...d, daily: { items: [{ id: 'a', name: '薬', added: '2026-12-20', deleted: null }], checks: {} } }, b],
      [{ ...d, recurring: { rules: [{ id: 'a', name: '掃除', history: [] }], checks: {} } }, b], [{ ...d, days: { '2026-12-20': { title: '出張', entries: [] } } }, b],
      [{ ...d, presets: [{ id: 'p', name: '平日', entries: [] }] }, b], [{ ...d, cash: { start: 0, records: [] } }, b], [{ ...d, titles: d.titles.slice(1) }, b],
      [d, saveBalanceAccount(b, { id: 'a', name: 'A', start: 0 })], [d, { ...b, carry: { amounts: {}, month: '2026-12' } }],
    ];
    expect(some.map(([x, y]) => isUntouched(x, y))).toEqual(some.map(() => false));
  });
});

describe('カウントダウン', () => {
  const T = '2026-12-25';
  const C = (id: string, date: string, name = '') => ({ id, date, name });
  const all = (...list: ReturnType<typeof C>[]) => list.reduce((d, c) => saveCountdown(d, c, T), initialData());
  it('残りの日数：当日、年をまたぐとき、うるう年をまたぐとき', () => {
    expect([daysUntil(T, T), daysUntil('2026-12-31', T), daysUntil('2027-01-06', T), daysUntil('2028-03-01', '2028-02-28')]).toEqual([0, 6, 12, 2]);
  });
  it('追加・修正・削除。5つまで。同じ日にも作れる。近い順（同じ日は作った順）', () => {
    let d = all(C('a', '2027-02-15', ' 旅行 '), C('b', '2026-12-31'), C('c', '2027-02-15', '試験'), C('d', T), C('e', '2026-12-31', '大みそか'));
    expect(d.countdowns).toHaveLength(COUNTDOWN_MAX);
    expect(d.countdowns![0]).toEqual({ id: 'a', date: '2027-02-15', name: '旅行' });
    expect(sortedCountdowns(d, T).map(c => c.id)).toEqual(['d', 'b', 'e', 'a', 'c']);
    expect(() => saveCountdown(d, C('f', T), T)).toThrow('5つまで');
    d = saveCountdown(d, C('a', '2026-12-31', '帰省'), T); // 5つあっても修正はできる。作った順は変わらない
    expect(sortedCountdowns(d, T).map(c => c.id)).toEqual(['d', 'a', 'b', 'e', 'c']);
    d = removeCountdown(d, 'b');
    expect(d.countdowns!.map(c => c.id)).toEqual(['a', 'c', 'd', 'e']);
    expect(() => saveCountdown(d, C('a', '2026-12-24'), T)).toThrow('今日以降');
    expect(removeCountdown(all(C('a', T)), 'a')).toEqual(initialData());
  });
  it('過ぎたものだけを消す', () => {
    const d = all(C('a', T), C('b', '2026-12-26'));
    expect(dropPastCountdowns(d, T)).toBe(d);
    expect(dropPastCountdowns(d, '2026-12-26').countdowns).toEqual([C('b', '2026-12-26')]);
    expect(sortedCountdowns(d, '2026-12-26').map(c => c.id)).toEqual(['b']);
    expect(dropPastCountdowns(d, '2026-12-27')).toEqual(initialData());
    expect(dropPastCountdowns(initialData(), T)).toEqual(initialData());
  });
  it('保存とバックアップ。1つだけの以前の形は一覧の1つ目になる。設定のないデータも読める。形の違うものは読まない', () => {
    const base = initialData(), d = all(C('a', T, '旅行'), C('b', T));
    expect(parseBackup(serializeBackup(d)).data).toEqual(d);
    const old = validateData({ ...base, countdown: { date: '2027-02-15', name: '旅行' } });
    expect(old).not.toHaveProperty('countdown');
    expect(old.countdowns).toEqual([{ id: expect.any(String), date: '2027-02-15', name: '旅行' }]);
    expect(saveCountdown(old, C('n', T), T).countdowns).toHaveLength(2);
    expect(validateData(JSON.parse(JSON.stringify(base)))).not.toHaveProperty('countdowns');
    for (const bad of [null, { date: 'x', name: '' }, { date: T }]) expect(() => validateData({ ...base, countdown: bad })).toThrow();
    for (const bad of [null, {}, [{ date: T, name: '' }], [C('a', 'x')], [C('a', T), C('a', T)]]) expect(() => validateData({ ...base, countdowns: bad })).toThrow();
    expect(isUntouched(d, emptyBalance())).toBe(false);
  });
});

describe('日ごとのチェックリスト', () => {
  const K = '2026-12-25';
  const I = (id: string, text: string, done = false): CheckItem => ({ id, text, done });
  const E = (id: string, time: string): Entry => ({ id, time, nextDay: false, freeTitle: '予定', titleId: null, elapsedTitle: '', elapsedTitleId: null });
  const put = (d: Data, k: string, ...items: CheckItem[]) => changeChecklist(d, k, () => items);
  const shown = (d: Data, k = K) => d.days[k]?.checklist?.map(i => `${i.done ? '✓' : ''}${i.text}`);
  it('追加・確定・チェック。最後の項目を消すとチェックリストも日の記録もなくなる', () => {
    let list = insertCheck(insertCheck([], 'a'), 'b');
    list = insertCheck(list, 'c', 'a');
    expect(list.map(i => i.id)).toEqual(['a', 'c', 'b']);
    expect(commitCheck([I('a', ' 傘\n '), I('b', ' ')], 'a')).toEqual([I('a', '傘'), I('b', ' ')]);
    expect(commitCheck([I('a', '傘'), I('b', ' ')], 'b')).toEqual([I('a', '傘')]);
    expect(toggleCheck(toggleCheck([I('a', '傘')], 'a'), 'a')).toEqual([I('a', '傘')]);
    const d = put(initialData(), K, I('a', '傘', true));
    expect(shown(d)).toEqual(['✓傘']);
    expect(put(d, K)).toEqual(initialData());
    expect(setDay(put(setDay(initialData(), K, { title: '旅行' }), K, I('a', '傘')), K, { title: '' }).days[K].checklist).toHaveLength(1);
    expect(shown(dropEmptyChecks(put(d, K, I('a', '傘'), I('b', '')))!)).toEqual(['傘']);
    expect(dropEmptyChecks(d)).toBe(d);
  });
  it('「今日の予定」タブの条件には入れ、カレンダーの点・AI確認用コピー・全削除には関係しない', () => {
    const d = put(initialData(), K, I('a', '傘'));
    expect([dayHasSchedule(d, K), hasSchedule(d, K), isUntouched(d, emptyBalance())]).toEqual([true, false, false]);
    const both = setDay(d, K, { entries: [E('e', '08:00')] });
    expect(shown(clearEntries(both, K))).toEqual(['傘']);
    expect(buildAiReview(K, both.days[K].entries, both.titles, both.elapsedTitles)).not.toContain('傘');
  });
  it('前日より前の日のチェックリストだけを消す（予定は残す）', () => {
    let d = setDay(initialData(), '2026-12-23', { title: '古い日' });
    for (const k of ['2026-12-22', '2026-12-23', '2026-12-24', K]) d = put(d, k, I('a', '傘'));
    const next = dropOldChecklists(d, '2026-12-24');
    expect(Object.keys(next.days).sort()).toEqual(['2026-12-23', '2026-12-24', '2026-12-25']);
    expect(next.days['2026-12-23']).toEqual({ title: '古い日', entries: [] });
    expect(dropOldChecklists(next, '2026-12-24')).toBe(next);
  });
  it('プリセット：文字だけを保存し、未チェックで入れる。上書き・追加・チェックリストなし・古い日', () => {
    const src = put(setDay(initialData(), K, { entries: [E('e', '08:00')] }), K, I('a', '傘', true), I('b', '財布'));
    let d = savePreset(src, K, '通勤', 'p');
    expect(d.presets[0].checklist).toEqual(['傘', '財布']);
    expect(() => savePreset(put(initialData(), K, I('a', '傘')), K, 'x')).toThrow('この日には予定がありません。');
    const T = '2026-12-30', load = (x: Data, mode: 'add' | 'replace', on = true) => applyPreset(x, T, 'p', mode, on).data;
    expect(shown(load(d, 'add'), T)).toEqual(['傘', '財布']);
    const has = put(d, T, I('x', '財布', true), I('y', '本'));
    expect(shown(load(has, 'add'), T)).toEqual(['✓財布', '本', '傘']);
    expect(shown(load(has, 'replace'), T)).toEqual(['傘', '財布']);
    expect(shown(load(has, 'replace', false), T)).toEqual(['✓財布', '本']);
    const plain = setPresetChecklist(has, 'p', [I('a', ' ')]);
    expect(plain.presets[0]).not.toHaveProperty('checklist');
    expect(shown(load(plain, 'replace'), T)).toEqual(['✓財布', '本']);
    d = setPresetChecklist(d, 'p', [I('a', ' 鍵 '), I('b', '')]);
    expect(d.presets[0].checklist).toEqual(['鍵']);
    expect(savePreset(setDay(d, K, { checklist: [] }), K, '通勤').presets).toEqual([{ id: 'p', name: '通勤', entries: d.presets[0].entries }]); // 同じ名前で上書き
  });
  it('保存・バックアップに含まれ、ない古い形も読める。形の違うものは読まない', () => {
    const d = savePreset(put(setDay(initialData(), K, { entries: [E('e', '08:00')] }), K, I('a', '傘', true)), K, '通勤', 'p');
    expect(parseBackup(serializeBackup(d)).data).toEqual(d);
    expect(validateData(JSON.parse(JSON.stringify(setDay(initialData(), K, { title: 'x' })))).days[K]).toEqual({ title: 'x', entries: [] });
    for (const bad of [null, [{ id: 'a', text: '傘' }], ['傘']]) expect(() => validateData({ ...d, days: { [K]: { title: '', entries: [], checklist: bad } } })).toThrow();
    for (const bad of [null, [1]]) expect(() => validateData({ ...d, presets: [{ ...d.presets[0], checklist: bad }] })).toThrow();
  });
});

it('「今日の予定」で隠す時刻：直前の時刻（ちょうどを含む）より前だけ。翌日の印・最後の時刻の後・今日以外', () => {
  const E = (time: string, nextDay = false): Entry => ({ id: time, time, nextDay, freeTitle: '', titleId: null, elapsedTitle: '', elapsedTitleId: null });
  const entries = [E('00:30', true), E('12:00'), E('08:00'), E('10:00')], K = '2026-12-26';
  const past = (h: number, m: number, list = entries, k = K) => pastEntries(k, list, new Date(2026, 11, 26, h, m)).map(e => e.id).sort();
  expect(past(7, 59)).toEqual([]);
  expect(past(8, 0)).toEqual([]);
  expect(past(9, 59)).toEqual([]);
  expect(past(10, 0)).toEqual(['08:00']);
  expect(past(12, 0)).toEqual(['08:00', '10:00']);
  expect(past(23, 59)).toEqual(['08:00', '10:00']); // 翌日 0:30 はまだ先
  expect(past(23, 59, [])).toEqual([]);
  expect(past(12, 0, entries, '2026-12-27')).toEqual([]);
});

describe('交通IC', () => {
  const R = (id: string, date: string, kind: 'out' | 'in', amount: number): CashRecord => ({ id, date, kind, amount, memo: kind === 'out' ? '交通費' : '' });
  const T = '2026-12-27';
  it('新家計簿用CSV：見出し・並び順・" と改行・空の内容。チャージは含めない。先頭に BOM、改行は CRLF', () => {
    const r = (id: string, date: string, kind: 'out' | 'in', amount: number, memo: string): CashRecord => ({ id, date, kind, amount, memo });
    const d: Data = { ...initialData(), cash: { start: 1, records: [r('cash', T, 'out', 9, '現金')] }, ic: {
      pasmo: { start: 1, records: [r('p1', '2026-12-02', 'out', 1264, 'A"B",C'), r('p2', '2026-12-01', 'out', 540, 'ファミリーマート'), r('p3', '2026-12-01', 'in', 3000, 'チャージ機'), r('p4', '2026-12-01', 'out', 1, '一\r\n二\n\n三')] },
      suica: { start: null, records: [r('s1', '2026-12-01', 'out', 210, ''), r('s2', '2026-11-30', 'out', 100, ' 　')] },
    } };
    const before = structuredClone(d), { text, count } = icCsv(d);
    expect(count).toBe(5);
    expect(text).toBe('\uFEFF' + [
      '"取引ID","日付","カード","内容","金額"',
      '"s2","2026-11-30","Suica","交通費","100"',
      '"p2","2026-12-01","PASMO","ファミリーマート","540"',
      '"p4","2026-12-01","PASMO","一 二 三","1"',
      '"s1","2026-12-01","Suica","交通費","210"',
      '"p1","2026-12-02","PASMO","A""B"",C","1264"',
    ].map(l => `${l}\r\n`).join(''));
    expect([...new TextEncoder().encode(text).slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect(d).toEqual(before);
    expect(icCsv(initialData())).toEqual({ text: '\uFEFF"取引ID","日付","カード","内容","金額"\r\n', count: 0 });
    expect(icCsvFilename(new Date(2026, 0, 3, 0, 5))).toBe('shinkakeibo-ic-20260103.csv');
  });
  it('内容が空の利用は「交通費」にする（保存・開いたとき・インポート）。チャージと現金管理は空のまま', () => {
    const blank = (id: string, kind: 'out' | 'in', memo = ''): CashRecord => ({ id, date: T, kind, amount: 1, memo });
    let d = setCashStart(setCashStart(setCashStart(initialData(), 1, 'pasmo'), 1, 'suica'), 1);
    for (const key of ['cash', 'pasmo', 'suica'] as const) for (const r of [blank('a', 'out', ' 　'), blank('b', 'in', ' '), blank('c', 'out', ' バス ')]) d = saveCashRecord(d, r, T, key);
    expect((['cash', 'pasmo', 'suica'] as const).map(k => cashOf(d, k).records.map(r => r.memo))).toEqual([['', '', 'バス'], ['交通費', '', 'バス'], ['交通費', '', 'バス']]);
    expect(saveCashRecord(d, blank('c', 'out'), T, 'suica').ic.suica.records[2].memo).toBe('交通費');
    expect(fillIcMemo(d)).toBe(d);
    const old: Data = { ...d, cash: { start: 1, records: [blank('x', 'out')], checkedAt: 3 }, ic: { pasmo: { start: 1, records: [blank('p', 'out'), blank('q', 'in')] }, suica: { start: 1, records: [blank('s', 'out', '　 '), blank('t', 'out', '電車')] } } };
    const filled = fillIcMemo(old);
    expect(filled.ic).toEqual({ pasmo: { start: 1, records: [blank('p', 'out', '交通費'), blank('q', 'in')] }, suica: { start: 1, records: [blank('s', 'out', '交通費'), blank('t', 'out', '電車')] } });
    expect(filled.cash).toBe(old.cash);
    expect(parseBackup(serializeBackup(old)).data).toEqual(filled);
  });
  it('カードごとに別々に計算し、現金管理やもう1枚のカードを変えない。過去のデータの削除も1枚だけ', () => {
    let d = setCashStart(setCashStart(initialData(), 1000, 'pasmo'), 5000);
    expect(d.ic).toEqual({ pasmo: { start: 1000, records: [] }, suica: emptyCash() });
    expect(() => saveCashRecord(d, R('a', T, 'out', 1), T, 'suica')).toThrow('先に最初の残高を入力してください。');
    d = setCashStart(d, 2000, 'suica');
    d = saveCashRecord(d, R('a', '2026-11-05', 'out', 300), T, 'pasmo');
    d = saveCashRecord(d, R('b', T, 'in', 3000), T, 'pasmo');
    d = saveCashRecord(d, R('c', '2026-11-06', 'out', 200), T, 'suica');
    const balances = (x: Data) => (['cash', 'pasmo', 'suica'] as const).map(k => cashBalance(cashOf(x, k)));
    expect(balances(d)).toEqual([5000, 3700, 1800]);
    const cleared = clearCashPast(d, T, 'pasmo');
    expect(cleared.ic).toEqual({ pasmo: { start: 700, records: [R('b', T, 'in', 3000)] }, suica: d.ic.suica });
    expect(balances(cleared)).toEqual([5000, 3700, 1800]);
    expect(balances(removeCashRecord(d, 'b', 'pasmo'))).toEqual([5000, 700, 1800]);
    expect(balances(removeCashRecord(d, 'b', 'suica'))).toEqual([5000, 3700, 1800]);
    expect(cleared.cash).toBe(d.cash);
    expect(parseBackup(serializeBackup(d)).data).toEqual(d);
    expect(isUntouched(setCashStart(initialData(), 0, 'suica'), emptyBalance())).toBe(false);
  });
  it('「すべて」：2枚の最初の残高・記録・合計を表示の上で合わせる。記録をもう一方のカードへ移す。過去のデータの削除は両方', () => {
    let d = setCashStart(initialData(), 1000, 'suica');
    expect(cashOf(initialData(), 'all').start).toBe(null);
    d = saveCashRecord(d, R('s1', T, 'in', 500), T, 'suica');
    d = saveCashRecord(d, R('s0', '2026-11-03', 'out', 40), T, 'suica');
    expect([cashOf(d, 'all').start, cashBalance(cashOf(d, 'all'))]).toEqual([1000, 1460]);          // 片方がないときは0円
    expect(() => moveCashRecord(d, R('s1', T, 'in', 500), T, 'suica', 'pasmo')).toThrow('先に最初の残高');
    d = setCashStart(d, 200, 'pasmo');
    d = saveCashRecord(d, R('p1', T, 'out', 30), T, 'pasmo');
    d = saveCashRecord(d, R('p0', '2026-10-01', 'in', 7), T, 'pasmo');
    const all = cashOf(d, 'all'), m = cashMonth(all, '2026-12');
    expect([m.opening, m.closing, m.inTotal, m.outTotal, m.records.map(r => r.id)]).toEqual([1167, 1637, 500, 30, ['p1', 's1']]);
    expect(m.records.map(r => icCardOf(d, r))).toEqual(['pasmo', 'suica']);
    expect(cashPastMonths(all, T)).toEqual(['2026-11', '2026-10']);
    expect([cashMonth(all, '2026-09').inTotal, cashMonth(all, '2026-09').outTotal]).toEqual([0, 0]);
    const moved = moveCashRecord(d, R('s1', T, 'in', 600), T, 'suica', 'pasmo');
    expect([cashBalance(moved.ic.pasmo), cashBalance(moved.ic.suica)]).toEqual([200 - 30 + 7 + 600, 960]);
    expect(moveCashRecord(d, R('s1', T, 'in', 600), T, 'suica', 'suica').ic.suica.records.map(r => [r.id, r.amount])).toEqual([['s1', 600], ['s0', 40]]);
    const cleared = clearCashPast(d, T, 'all');
    expect(cleared.ic).toEqual({ pasmo: { start: 207, records: [R('p1', T, 'out', 30)] }, suica: { start: 960, records: [R('s1', T, 'in', 500)] } });
    expect([cashBalance(cashOf(cleared, 'all')), cleared.cash]).toEqual([1637, d.cash]);
  });
  it('データのない古い形・片方だけの形は空で補い、タブは一番右に足す。形が違えば読まない', () => {
    const { ic: _ic, ...old } = initialData();
    const read = validateData({ ...old, tabs: old.tabs.filter(t => t.type !== 'ic').reverse() });
    expect(read.ic).toEqual(emptyIc());
    expect(read.tabs.at(-1)).toEqual({ id: 'ic', type: 'ic' });
    expect(validateData({ ...old, ic: { suica: { start: 5, records: [] } } }).ic).toEqual({ pasmo: emptyCash(), suica: { start: 5, records: [] } });
    for (const bad of [null, { pasmo: { start: null, records: [R('a', T, 'out', 1)] } }, { suica: { start: 1, records: [{}] } }]) expect(() => validateData({ ...old, ic: bad })).toThrow();
  });
});

describe('残量', () => {
  const GB = (used: number | null, at: Date | null, total: number | null = 20, step: QuotaItem['step'] = 0.1): QuotaItem => ({ id: 'g', name: '回線', unit: 'GB', total, step, reset: { type: 'month' }, used, at: at && at.getTime() });
  const AI = (used: number | null, at: Date | null, reset: QuotaReset = { type: 'week', dow: 1, hour: 13 }, step: QuotaItem['step'] = 1): QuotaItem => ({ id: 'a', name: 'エーアイ', unit: '%', total: null, step, reset, used, at: at && at.getTime() });
  const period = (reset: QuotaReset, now: Date) => { const p = quotaPeriod(reset, now)!; return [p.start, p.end]; };
  const MON13: QuotaReset = { type: 'week', dow: 1, hour: 13 };
  it('初めは「モバイル回線」「AI」の2つ（設定はまだ足りない）。残量のない古いデータ・バックアップも同じ。0件はそのまま', () => {
    expect(initialData().quota.map(i => [i.name, i.unit, i.step, i.reset.type, quotaReady(i)])).toEqual([['モバイル回線', 'GB', 0.01, 'month', false], ['AI', '%', 1, 'week', false]]);
    const { quota: _q, ...old } = initialData();
    expect(validateData({ ...old, tabs: old.tabs.filter(t => t.type !== 'quota') }).tabs.at(-1)).toEqual({ id: 'quota', type: 'quota' });
    expect(validateData(old).quota).toEqual(initialQuota());
    expect(parseBackup(JSON.stringify({ format: 'techo-backup', schemaVersion: 1, data: old })).data.quota).toEqual(initialQuota());
    expect(validateData({ ...old, quota: [] }).quota).toEqual([]);
    const d = { ...initialData(), quota: [GB(11.65, new Date(2027, 0, 2)), AI(38, new Date(2027, 0, 2))] };
    expect(parseBackup(serializeBackup(d)).data).toEqual(d);
    expect(isUntouched(initialData(), emptyBalance())).toBe(true);
    expect(isUntouched(d, emptyBalance())).toBe(false);
    for (const bad of [[GB(8.455, new Date())], [GB(21, new Date())], [AI(101, new Date())], [{ ...GB(1, new Date()), step: 0.5 }], [{ ...GB(1, new Date()), step: undefined }], [{ ...GB(1, new Date()), at: null }], [GB(null, null), GB(null, null)], [AI(null, null, { type: 'week', dow: 7, hour: 0 })]]) expect(() => validateData({ ...old, quota: bad })).toThrow();
  });
  it('「残り」を入れていた形は、使用量に置き換える（入力した日時はそのまま）。バックアップも同じ', () => {
    const at = new Date(2027, 0, 2, 7, 50).getTime(), month = { type: 'month' }, week = { type: 'week', dow: 1, hour: 13 };
    const old = (id: string, name: string, unit: string, total: number | null, reset: object, left: number | null) => ({ id, name, unit, total, reset, left, at: left === null ? null : at });
    const list = [
      old('quota-mobile', 'モバイル回線', 'GB', 20, month, 8.4), old('quota-ai', 'AI', '%', null, week, 62),
      old('x', 'タブレット', 'GB', 3.3, week, 1.1), old('y', 'ほか', '%', null, month, 0), old('z', '未入力', 'GB', null, month, null),
      old('quota-mobile2', 'モバイル回線', 'GB', 5, month, 5),
    ];
    const data = { ...initialData(), quota: list }, want = [[11.6, 0.01, at], [38, 1, at], [2.2, 0.1, at], [100, 1, at], [null, 0.1, null], [0, 0.01, at]];
    const read = validateData(data).quota;
    expect(read.map(i => [i.used, i.step, i.at])).toEqual(want);
    expect(read.some(i => 'left' in i)).toBe(false);
    expect(read.map(i => [i.id, i.name, i.unit, i.total, i.reset])).toEqual(list.map(i => [i.id, i.name, i.unit, i.total, i.reset]));
    expect(parseBackup(JSON.stringify({ format: 'techo-backup', schemaVersion: 1, data })).data.quota).toEqual(read);
    expect(validateData({ ...data, quota: read }).quota).toEqual(read);
    // 何も入力していない初めの2つは、新しい形でも「初めのまま」
    const fresh = [old('quota-mobile', 'モバイル回線', 'GB', null, month, null), old('quota-ai', 'AI', '%', null, { type: 'week', dow: null, hour: 0 }, null)];
    expect(isUntouched(validateData({ ...data, quota: fresh }), emptyBalance())).toBe(true);
    for (const left of [-1, 21, '8', undefined]) expect(() => validateData({ ...data, quota: [{ ...list[0], left }] })).toThrow();
  });
  it('月末：その月の1日0:00から翌月1日0:00まで。12月→1月、うるう年の2月', () => {
    const month = { type: 'month' } as const;
    expect(period(month, new Date(2027, 0, 15, 8))).toEqual([new Date(2027, 0, 1), new Date(2027, 1, 1)]);
    expect(period(month, new Date(2026, 11, 31, 23, 59, 59))).toEqual([new Date(2026, 11, 1), new Date(2027, 0, 1)]);
    expect(period(month, new Date(2027, 0, 1))).toEqual([new Date(2027, 0, 1), new Date(2027, 1, 1)]);
    expect(period(month, new Date(2027, 1, 10))).toEqual([new Date(2027, 1, 1), new Date(2027, 2, 1)]);
    expect(period(month, new Date(2028, 1, 29, 12))).toEqual([new Date(2028, 1, 1), new Date(2028, 2, 1)]);
  });
  it('曜日：直前と次の切り替わり。ちょうどは新しい期間の始まり。同じ曜日の前と後、月・年をまたぐとき', () => {
    const jan4 = new Date(2027, 0, 4, 13), jan11 = new Date(2027, 0, 11, 13), dec28 = new Date(2026, 11, 28, 13); // 2027-01-04 は月曜
    expect(period(MON13, new Date(2027, 0, 2, 7, 50))).toEqual([dec28, jan4]);
    expect(period(MON13, new Date(2027, 0, 4, 12, 59, 59))).toEqual([dec28, jan4]);
    expect(period(MON13, jan4)).toEqual([jan4, jan11]);
    expect(period(MON13, new Date(2027, 0, 4, 20))).toEqual([jan4, jan11]);
    expect(period(MON13, new Date(2027, 0, 10, 23))).toEqual([jan4, jan11]);
    for (let dow = 0; dow < 7; dow++) for (let h = 0; h < 24 * 8; h += 5) {
      const now = new Date(2026, 11, 29, h), [start, end] = period({ type: 'week', dow, hour: 5 }, now);
      expect([start.getDay(), start.getHours(), end.getTime() - start.getTime(), start <= now && now < end]).toEqual([dow, 5, 7 * 86400000, true]);
    }
    expect(quotaPeriod({ type: 'week', dow: null, hour: 0 }, jan4)).toBeNull();
  });
  it('1日あたり：残り ÷ 更新日時までの日数。1日未満は1日として計算する（残りをそのまま出す）', () => {
    const at = new Date(2027, 0, 2), on = (now: Date, item = AI(38, at)) => quotaPerDayText(quotaStatus(item, now).perDay, item.unit);
    expect(on(new Date(2027, 0, 1, 8, 0, 30))).toBe('約19.3%');    // 62 ÷ (77/24)
    expect(on(new Date(2027, 0, 2, 1))).toBe('約24.8%');            // 2.5日なら 2.5 で割る
    for (const now of [new Date(2027, 0, 3, 13), new Date(2027, 0, 3, 13, 1), new Date(2027, 0, 4, 12, 59, 59)]) expect(on(now)).toBe('約62.0%');
    expect(on(new Date(2027, 0, 4), GB(11.6, at))).toBe('約0.30GB'); // 8.4 ÷ 28
    expect(on(new Date(2027, 0, 31, 12), GB(11.65, at, 20, 0.01))).toBe('約8.35GB');
    expect(on(new Date(2027, 0, 31, 12), GB(20, at))).toBe('約0.00GB');
  });
  it('使用・残りの桁は入力の単位に合わせ、足すと全体の量になる', () => {
    const at = new Date(2027, 0, 2);
    expect(quotaAmounts(GB(11.6, at, 20, 0.01))).toEqual({ used: '11.60GB', left: '8.40GB' });
    expect(quotaAmounts(GB(0.3, at, 1))).toEqual({ used: '0.3GB', left: '0.7GB' });
    expect(quotaAmounts(GB(12, at, 20, 1))).toEqual({ used: '12GB', left: '8GB' });
    expect(quotaAmounts(AI(38, at))).toEqual({ used: '38%', left: '62%' });
    expect(quotaAmounts(AI(38.25, at, undefined, 0.01))).toEqual({ used: '38.25%', left: '61.75%' });
    expect(quotaAmounts(GB(11.65, at, 20, 0.1))).toEqual({ used: '11.7GB', left: '8.3GB' }); // 単位を粗く変えた後
  });
  it('ペース：入力した日時の時点で、使った割合が期間の過ぎた割合以下なら余裕あり（境目を含む）', () => {
    const half = new Date(2027, 0, 1, 1), now = new Date(2027, 0, 2); // 12/28(月) 13:00 〜 1/4(月) 13:00 の真ん中
    expect(quotaStatus(AI(50, half), now)).toMatchObject({ state: 'ok', over: false });
    expect(quotaStatus(AI(51, half), now).over).toBe(true);
    expect(quotaStatus(AI(50, new Date(half.getTime() - 1)), now).over).toBe(true);
    // 30日の月の27日が過ぎたとき（90%）：20GB の 18GB が境目。時間がたっても、判断は入力した日時のまま
    const d27 = new Date(2027, 3, 28), end = new Date(2027, 3, 30, 23);
    expect([18, 18.1].map(used => quotaStatus(GB(used, d27), end).over)).toEqual([false, true]);
    expect([2.7, 2.71].map(used => quotaStatus(GB(used, d27, 3, 0.01), end).over)).toEqual([false, true]); // 小数の誤差でずれない
    expect(quotaStatus(GB(0, new Date(2027, 3, 1)), end).over).toBe(false);
  });
  it('円グラフの割合：使った分と、今の時点の期間の経過（0%・100% を含む）', () => {
    const at = new Date(2027, 3, 1), s = (used: number, now: Date) => { const { used: u, elapsed } = quotaStatus(GB(used, at), now); return [u, elapsed]; };
    expect(s(0, at)).toEqual([0, 0]);
    expect(s(11.6, new Date(2027, 3, 16))).toEqual([0.58, 0.5]);
    expect(s(20, new Date(2027, 3, 28))).toEqual([1, 0.9]);
    expect(quotaStatus(AI(38, new Date(2027, 0, 1)), new Date(2027, 0, 1, 1))).toMatchObject({ used: 0.38, elapsed: 0.5 });
  });
  it('設定が足りない・未入力・更新日を過ぎた。入力し直すと戻る', () => {
    const now = new Date(2027, 3, 16), old = GB(11.6, new Date(2027, 2, 31, 23, 59));
    expect(quotaStatus(GB(null, null, null), now)).toMatchObject({ state: 'setup', used: null, elapsed: null });
    expect(quotaStatus(AI(null, null, { type: 'week', dow: null, hour: 0 }), now).state).toBe('setup');
    expect(quotaStatus(GB(null, null), now)).toMatchObject({ state: 'empty', used: null, elapsed: 0.5 });
    expect(quotaStatus(old, new Date(2027, 2, 31, 23, 59, 59)).state).toBe('ok');
    expect(quotaStatus(old, new Date(2027, 3, 1))).toMatchObject({ state: 'stale', used: null, elapsed: 0 });
    const d = setQuotaUsed({ ...initialData(), quota: [old] }, 'g', 0, now.getTime());
    expect(quotaStatus(d.quota[0], now)).toMatchObject({ state: 'ok', used: 0, over: false });
  });
  it('入力の読み取り：入力の単位より細かい数は読まない。ちょうどの数は、小数の誤差で弾かない', () => {
    expect(['8.4', '８．４', '20', '0', '11.60', '11.65', '-1', '', '1.', 'a'].map(t => parseQuota(t, 0.1))).toEqual([8.4, 8.4, 20, 0, 11.6, null, null, null, null, null]);
    expect(['11.65', '11.655', '5'].map(t => parseQuota(t, 0.01))).toEqual([11.65, null, 5]);
    expect(['62', '62.5', '１００'].map(t => parseQuota(t, 1))).toEqual([62, null, 100]);
    for (const [step, digits] of [[0.01, 2], [0.1, 1], [1, 0]] as const) for (let n = 0; n <= 100 * 10 ** digits; n++) {
      const text = (n / 10 ** digits).toFixed(digits), value = parseQuota(text, step)!;
      const item = setQuotaUsed({ ...initialData(), quota: [GB(null, null, 100, step)] }, 'g', value, 5).quota[0];
      if (item.used !== Number(text) || quotaAmounts(item).used !== `${text}GB`) throw new Error(`${text} が使えない`);
    }
  });
  it('使用量の範囲：GB は0〜全体の量、% は0〜100。入力の単位より細かい数は保存しない', () => {
    const d: Data = { ...initialData(), quota: [GB(null, null), AI(null, null)] };
    for (const [id, n] of [['g', 20.1], ['g', -0.1], ['g', 11.65], ['a', 101], ['a', 1.5], ['a', NaN]] as const) expect(() => setQuotaUsed(d, id, n)).toThrow();
    expect(setQuotaUsed(d, 'g', 0, 5).quota).toEqual([{ ...GB(0, null), at: 5 }, AI(null, null)]);
    expect(setQuotaUsed(d, 'a', 100, 5).quota[1]).toMatchObject({ used: 100, at: 5 });
  });
  it('項目の追加・変更・削除。使用量は引き継ぎ、範囲の外になったら未入力に戻す。入力の単位を変えても残す', () => {
    const at = new Date(2027, 0, 2), d: Data = { ...initialData(), quota: [GB(11.65, at, 20, 0.01), AI(62, at)] };
    const added = saveQuotaItem(d, { id: 'n', name: ' 新しい ', unit: 'GB', total: 5.5, step: 1, reset: MON13 });
    expect(added.quota.at(-1)).toEqual({ id: 'n', name: '新しい', unit: 'GB', total: 5.5, step: 1, reset: MON13, used: null, at: null });
    for (const step of [0.1, 1] as const) expect(saveQuotaItem(d, GB(null, null, 20, step)).quota[0]).toEqual(GB(11.65, at, 20, step));
    expect(saveQuotaItem(d, { ...GB(null, null, 11.7), name: '改' }).quota[0]).toEqual({ ...GB(11.65, at, 11.7), name: '改' });
    expect(saveQuotaItem(d, GB(null, null, 11.6)).quota[0]).toEqual(GB(null, null, 11.6));
    expect(saveQuotaItem(d, { ...AI(null, null), unit: 'GB', total: 50 }).quota[1]).toMatchObject({ unit: 'GB', total: 50, used: null, at: null });
    for (const bad of [{ name: ' ' }, { total: null }, { total: 0 }, { total: 1.25 }, { step: 0.5 as 1 }, { reset: { type: 'week', dow: null, hour: 1 } as QuotaReset }]) expect(() => saveQuotaItem(d, { ...GB(null, null), ...bad })).toThrow();
    expect(removeQuotaItem(d, 'g').quota.map(i => i.id)).toEqual(['a']);
  });
});
