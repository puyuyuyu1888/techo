// 手帳のデータ。保存データの形式はここで決める（形式を変えるときは DATA_VERSION を上げる）。
export const DATA_VERSION = 1;

// 固定タブ（削除・タイトル変更はできない）。今後増えたら FIXED_TABS の末尾に追加する。
export type FixedTabType = 'calendar' | 'agenda' | 'daily' | 'recurring';
export const FIXED_TABS: readonly { type: FixedTabType; title: string }[] = [
  { type: 'calendar', title: 'カレンダー' },
  { type: 'agenda', title: '予定一覧' },
  { type: 'daily', title: '毎日' },
  { type: 'recurring', title: '定期' },
];
// 初めて起動したときの並び順と、開くタブ。
export const INITIAL_ORDER: readonly FixedTabType[] = ['agenda', 'calendar', 'daily', 'recurring'];
export const INITIAL_ACTIVE: FixedTabType = 'calendar';

export type ListItem = { id: string; text: string; done: boolean; children?: ListItem[] };
export type FixedTab = { id: FixedTabType; type: FixedTabType };
export type MemoTab = { id: string; type: 'memo'; title: string; text: string };
export type ListTab = { id: string; type: 'list'; title: string; todo: ListItem[]; done: ListItem[] };
export type UserTab = MemoTab | ListTab;
export type Tab = FixedTab | UserTab;
export type TrashEntry = { deletedAt: number; tab: UserTab };

export type Data = {
  version: typeof DATA_VERSION;
  tabs: Tab[];        // タブ列の並び順（固定タブを含む）
  activeId: string;   // 開いているタブ
  trash: TrashEntry[];
};

const FIXED_TYPES = new Set<string>(FIXED_TABS.map(t => t.type));
export const isFixedType = (value: unknown): value is FixedTabType => typeof value === 'string' && FIXED_TYPES.has(value);
export const isUserTab = (tab: Tab): tab is UserTab => tab.type === 'memo' || tab.type === 'list';

export function tabTitle(tab: Tab): string {
  return isUserTab(tab) ? tab.title : FIXED_TABS.find(t => t.type === tab.type)!.title;
}

export function initialData(): Data {
  return { version: DATA_VERSION, tabs: INITIAL_ORDER.map(type => ({ id: type, type })), activeId: INITIAL_ACTIVE, trash: [] };
}

export function createId(): string {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
}

/* ---------- 検証 ---------- */
const isObject = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
const isString = (x: unknown): x is string => typeof x === 'string';

function validItem(x: unknown, depth: number): x is ListItem {
  if (!isObject(x) || !isString(x.id) || !isString(x.text) || typeof x.done !== 'boolean') return false;
  if (depth === 0) return x.children === undefined || (Array.isArray(x.children) && x.children.every(c => validItem(c, 1)));
  return x.children === undefined;
}

function validUserTab(x: unknown): x is UserTab {
  if (!isObject(x) || !isString(x.id) || !isString(x.title) || isFixedType(x.id)) return false;
  if (x.type === 'memo') return isString(x.text);
  if (x.type === 'list') return Array.isArray(x.todo) && Array.isArray(x.done) && x.todo.every(i => validItem(i, 0)) && x.done.every(i => validItem(i, 0));
  return false;
}

function validTab(x: unknown): x is Tab {
  if (isObject(x) && isFixedType(x.type)) return x.id === x.type;
  return validUserTab(x);
}

/**
 * 保存データ・回復データを検証して、今の形にそろえる。形が違えば例外を投げる（データは変更しない）。
 * 足りない固定タブは末尾に足し、重複したタブは取り除き、開いているタブが見つからなければ初期のタブにする。
 */
export function validateData(value: unknown): Data {
  if (!isObject(value) || value.version !== DATA_VERSION || !Array.isArray(value.tabs) || !value.tabs.every(validTab) ||
    !isString(value.activeId) || !Array.isArray(value.trash) ||
    !value.trash.every(e => isObject(e) && typeof e.deletedAt === 'number' && validUserTab(e.tab))) {
    throw new Error('保存データの形式が正しくありません。');
  }
  const seen = new Set<string>();
  const tabs: Tab[] = [];
  for (const tab of value.tabs as Tab[]) {
    if (seen.has(tab.id)) continue;
    seen.add(tab.id);
    tabs.push(tab);
  }
  for (const { type } of FIXED_TABS) if (!seen.has(type)) tabs.push({ id: type, type });
  const activeId = tabs.some(t => t.id === value.activeId) ? value.activeId : INITIAL_ACTIVE;
  return { version: DATA_VERSION, tabs, activeId, trash: value.trash as TrashEntry[] };
}

/* ---------- 操作 ---------- */
export function setActive(data: Data, id: string): Data {
  if (data.activeId === id || !data.tabs.some(t => t.id === id)) return data;
  return { ...data, activeId: id };
}

/** 隣のタブ（dir：1 は右、-1 は左）。なければ null。 */
export function neighborTab(data: Data, dir: 1 | -1, from = data.activeId): Tab | null {
  const index = data.tabs.findIndex(t => t.id === from);
  return index < 0 ? null : data.tabs[index + dir] ?? null;
}
