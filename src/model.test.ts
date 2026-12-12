import { describe, expect, it } from 'vitest';
import { FIXED_TABS, initialData, neighborTab, setActive, tabTitle, validateData, type Data } from './model';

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
