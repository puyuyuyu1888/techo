import { describe, expect, it } from 'vitest';
import {
  FIXED_TABS, TRASH_TTL, addItem, canIndent, clearDone, commitItem, createUserTab, deleteItem, deleteTab, indentItem, initialData, insertAfter,
  moveChild, moveParent, moveTab, neighborTab, outdentItem, pendingCount, purgeTrash, renameTab, restoreTab, setActive, setItemText, tabTitle,
  toggleItem, validateData, type Data, type ListItem, type ListTab,
} from './model';

const P = (id: string, text: string, children: ListItem['children'] = [], done = false): ListItem => ({ id, text, done, children });
const C = (id: string, text: string, done = false) => ({ id, text, done });
const list = (todo: ListItem[], done: ListItem[] = []): ListTab => ({ id: 'l', type: 'list', title: 'リスト', todo, done });
const ids = (items: ListItem[]) => items.map(p => [p.id, ...p.children.map(c => c.id)].join(','));

describe('初期データ', () => {
  it('固定タブを「予定一覧・カレンダー・毎日・定期」の順に並べ、カレンダーを開く', () => {
    const data = initialData();
    expect(data.tabs.map(tabTitle)).toEqual(['予定一覧', 'カレンダー', '毎日', '定期']);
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
    expect(neighborTab(setActive(data, 'recurring'), 1)).toBeNull();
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
    expect(data.tabs.map(tabTitle)).toEqual(['予定一覧', 'カレンダー', '毎日', '定期', '新しいメモ', '新しいリスト']);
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
    data = moveTab(data, 5, 0); // b, 予定一覧, カレンダー, 毎日, 定期, a
    data = setActive(data, 'b');
    data = deleteTab(data, 'b', 1000);
    expect(data.activeId).toBe('agenda');
    expect(data.trash).toEqual([{ deletedAt: 1000, tab: expect.objectContaining({ id: 'b' }) }]);
    data = deleteTab(setActive(data, 'a'), 'a', 2000);
    expect(data.activeId).toBe('recurring'); // 末尾を消したら1つ左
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
    expect(data.tabs.map(t => t.id)).toEqual(['calendar', 'daily', 'recurring', 'agenda']);
    expect(neighborTab(data, -1)).toBeNull(); // カレンダーが左端になった
  });
  it('検証で、親項目の子の一覧がなければ空にそろえる', () => {
    const data = validateData({ version: 1, tabs: [{ id: 'l', type: 'list', title: 'x', todo: [{ id: 'a', text: 'a', done: false }], done: [] }], activeId: 'l', trash: [] });
    expect((data.tabs[0] as ListTab).todo[0].children).toEqual([]);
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
  it('親を実行済みにすると子も一緒に「実行済み」へ。戻すと未完了の末尾へ', () => {
    let t = toggleItem(list([P('a', 'a', [C('b', 'b')]), P('c', 'c')]), 'a');
    expect(ids(t.todo)).toEqual(['c']);
    expect(t.done).toEqual([P('a', 'a', [C('b', 'b', true)], true)]);
    t = toggleItem(t, 'b'); // 実行済みの子を押すと、親ごと未完了に戻る
    expect(ids(t.todo)).toEqual(['c', 'a,b']);
    expect(t.todo[1].done || t.todo[1].children[0].done).toBe(false);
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
