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

// リストの項目は2階層まで（親項目と、その下の子項目）。
export type ListChild = { id: string; text: string; done: boolean };
export type ListItem = ListChild & { children: ListChild[] };
export type FixedTab = { id: FixedTabType; type: FixedTabType };
export type MemoTab = { id: string; type: 'memo'; title: string; text: string };
export type ListTab = { id: string; type: 'list'; title: string; todo: ListItem[]; done: ListItem[] };
export type UserTabType = 'memo' | 'list';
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

function validItem(x: unknown, depth: number): boolean {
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

/** 親項目の子の一覧がなければ空の一覧にそろえる。 */
function normalizeTab<T extends Tab>(tab: T): T {
  if (tab.type !== 'list') return tab;
  const fix = (items: ListItem[]) => items.map(p => ({ ...p, children: p.children ?? [] }));
  return { ...tab, todo: fix(tab.todo), done: fix(tab.done) };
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
    tabs.push(normalizeTab(tab));
  }
  for (const { type } of FIXED_TABS) if (!seen.has(type)) tabs.push({ id: type, type });
  const activeId = tabs.some(t => t.id === value.activeId) ? value.activeId : INITIAL_ACTIVE;
  const trash = (value.trash as TrashEntry[]).filter(e => !seen.has(e.tab.id)).map(e => ({ deletedAt: e.deletedAt, tab: normalizeTab(e.tab) }));
  return { version: DATA_VERSION, tabs, activeId, trash };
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

/* ---------- ユーザータブ（メモ・リスト）の作成・削除・ゴミ箱・並び替え（メモアプリと同じ） ---------- */
export const TRASH_TTL = 24 * 60 * 60 * 1000;  // ゴミ箱のタブは24時間後に完全に削除する
export const DEFAULT_TITLE: Record<UserTabType, string> = { memo: '新しいメモ', list: '新しいリスト' };
export const TYPE_LABEL: Record<UserTabType, string> = { memo: 'メモ', list: 'リスト' };

/** 改行を空白にして、前後の空白を取る（タイトルや項目の確定時）。 */
export const cleanText = (s: string) => s.replace(/[\r\n]+/g, ' ').trim();

/** 新しいタブを末尾に作って開く。 */
export function createUserTab(data: Data, type: UserTabType, id = createId()): Data {
  const tab: UserTab = type === 'memo' ? { id, type, title: DEFAULT_TITLE.memo, text: '' } : { id, type, title: DEFAULT_TITLE.list, todo: [], done: [] };
  return { ...data, tabs: [...data.tabs, tab], activeId: id };
}

/** ユーザータブの中身を変える。fn が同じものを返したら何もしない。 */
export function updateUserTab<T extends UserTab>(data: Data, id: string, fn: (tab: T) => T): Data {
  let changed = false;
  const tabs = data.tabs.map(tab => {
    if (tab.id !== id || !isUserTab(tab)) return tab;
    const next = fn(tab as T);
    if (next !== tab) changed = true;
    return next;
  });
  return changed ? { ...data, tabs } : data;
}

/** タイトルを変える。空にすると初期タイトルに戻る。 */
export function renameTab(data: Data, id: string, title: string): Data {
  return updateUserTab<UserTab>(data, id, tab => {
    const next = cleanText(title) || DEFAULT_TITLE[tab.type];
    return next === tab.title ? tab : { ...tab, title: next };
  });
}

/** ユーザータブをゴミ箱へ移す。開いていたら、同じ位置（なければ1つ左）のタブを開く。固定タブは削除できない。 */
export function deleteTab(data: Data, id: string, now = Date.now()): Data {
  const index = data.tabs.findIndex(t => t.id === id);
  const tab = data.tabs[index];
  if (!tab || !isUserTab(tab)) return data;
  const tabs = data.tabs.filter(t => t.id !== id);
  const activeId = data.activeId === id ? tabs[Math.min(index, tabs.length - 1)].id : data.activeId;
  return { ...data, tabs, activeId, trash: [...data.trash, { deletedAt: now, tab }] };
}

/** ゴミ箱から元に戻す（末尾に戻す）。 */
export function restoreTab(data: Data, id: string): Data {
  const entry = data.trash.find(e => e.tab.id === id);
  if (!entry) return data;
  return { ...data, tabs: [...data.tabs, entry.tab], trash: data.trash.filter(e => e !== entry) };
}

/** 24時間たったゴミ箱のタブを完全に削除する。 */
export function purgeTrash(data: Data, now = Date.now()): Data {
  const trash = data.trash.filter(e => now - e.deletedAt < TRASH_TTL);
  return trash.length === data.trash.length ? data : { ...data, trash };
}

/** タブの並び順を変える（固定タブも動かせる）。 */
export function moveTab(data: Data, from: number, to: number): Data {
  if (from === to || !data.tabs[from] || !data.tabs[to]) return data;
  const tabs = [...data.tabs];
  tabs.splice(to, 0, tabs.splice(from, 1)[0]);
  return { ...data, tabs };
}

/* ---------- リストの項目（メモアプリと同じ） ---------- */
/** 未完了の項目数（件数バッジ。空の項目は数えない）。 */
export function pendingCount(tab: ListTab): number {
  let n = 0;
  for (const p of tab.todo) {
    if (!p.done && p.text) n++;
    for (const c of p.children) if (!c.done && c.text) n++;
  }
  return n;
}
export const doneCount = (tab: ListTab) => tab.done.reduce((n, p) => n + 1 + p.children.length, 0);
const firstDoneIndex = (kids: ListChild[]) => { const i = kids.findIndex(c => c.done); return i < 0 ? kids.length : i; };

type Found = { item: ListItem | ListChild; section: 'todo' | 'done'; parent: ListItem | null; index: number; list: (ListItem | ListChild)[] };
/** 項目を探す（tab は書き換えてよいコピーを渡す）。 */
function find(tab: ListTab, id: string): Found | null {
  for (const section of ['todo', 'done'] as const) {
    const arr = tab[section];
    for (let i = 0; i < arr.length; i++) {
      const p = arr[i];
      if (p.id === id) return { item: p, section, parent: null, index: i, list: arr };
      const j = p.children.findIndex(c => c.id === id);
      if (j >= 0) return { item: p.children[j], section, parent: p, index: j, list: p.children };
    }
  }
  return null;
}

/** 項目の場所（表示用）。 */
export function findItem(tab: ListTab, id: string): { item: ListChild; section: 'todo' | 'done'; parentId: string | null; index: number; hasChildren: boolean } | null {
  const f = find(tab, id);
  return f && { item: f.item, section: f.section, parentId: f.parent?.id ?? null, index: f.index, hasChildren: !f.parent && (f.item as ListItem).children.length > 0 };
}

/** コピーしてから書き換える。fn が false を返したら元のまま。 */
function edit(tab: ListTab, fn: (copy: ListTab) => boolean | void): ListTab {
  const copy = structuredClone(tab);
  return fn(copy) === false ? tab : copy;
}

/** 入力中の文字（改行は空白にする）。 */
export function setItemText(tab: ListTab, id: string, text: string): ListTab {
  return edit(tab, t => { const f = find(t, id); if (!f) return false; f.item.text = text.replace(/[\r\n]+/g, ' '); });
}

/** 編集を確定する。空なら項目を削除する（子を持つ親は元の文字 orig に戻す）。 */
export function commitItem(tab: ListTab, id: string, orig: string): ListTab {
  return edit(tab, t => {
    const f = find(t, id);
    if (!f) return false;
    const text = cleanText(f.item.text);
    if (!text && !(f.parent === null && (f.item as ListItem).children.length)) { f.list.splice(f.index, 1); return; }
    f.item.text = text || orig;
  });
}

/** 未完了の末尾に空の項目を足す。 */
export function addItem(tab: ListTab, newId: string): ListTab {
  return { ...tab, todo: [...tab.todo, { id: newId, text: '', done: false, children: [] }] };
}

/** 改行で確定したとき：同じ階層のすぐ下に空の項目を作る。作れないとき（空・実行済み）は null。 */
export function insertAfter(tab: ListTab, id: string, newId: string): ListTab | null {
  const f = find(tab, id);
  if (!f || !cleanText(f.item.text) || f.section === 'done' || f.item.done) return null;
  return edit(tab, t => {
    const g = find(t, id)!;
    g.item.text = cleanText(g.item.text);
    if (g.parent) g.parent.children.splice(g.index + 1, 0, { id: newId, text: '', done: false });
    else t.todo.splice(g.index + 1, 0, { id: newId, text: '', done: false, children: [] });
  });
}

/** ○ を押したとき。親を実行済みにすると子も一緒に「実行済み」へ。子だけなら親の中で下へ。実行済みの ○ は未完了に戻す。 */
export function toggleItem(tab: ListTab, id: string): ListTab {
  return edit(tab, t => {
    const f = find(t, id);
    if (!f) return false;
    const it = f.item;
    if (f.section === 'todo') {
      if (!f.parent) {
        const p = it as ListItem;
        p.done = true;
        p.children.forEach(c => { c.done = true; });
        t.todo.splice(f.index, 1);
        t.done.push(p);
      } else if (!it.done) {
        it.done = true;
        f.list.splice(f.index, 1);
        f.list.push(it);
      } else {
        it.done = false;
        f.list.splice(f.index, 1);
        f.list.splice(firstDoneIndex(f.list as ListChild[]), 0, it);
      }
    } else {
      const p = f.parent ?? (it as ListItem);
      p.done = false;
      p.children.forEach(c => { c.done = false; });
      t.done.splice(t.done.indexOf(p), 1);
      t.todo.push(p);
    }
  });
}

/** インデントできるか（未完了の親で、すぐ上に親があり、自分に子がない）。 */
export function canIndent(tab: ListTab, id: string): boolean {
  const f = find(tab, id);
  return !!f && f.section === 'todo' && !f.parent && f.index > 0 && (f.item as ListItem).children.length === 0;
}

/** すぐ上の親の子にする。 */
export function indentItem(tab: ListTab, id: string): ListTab {
  if (!canIndent(tab, id)) return tab;
  return edit(tab, t => {
    const f = find(t, id)!;
    const prev = t.todo[f.index - 1];
    t.todo.splice(f.index, 1);
    prev.children.splice(firstDoneIndex(prev.children), 0, { id: f.item.id, text: f.item.text, done: false });
  });
}

/** 子を親の階層に戻す（親のすぐ下。実行済みなら「実行済み」の末尾）。 */
export function outdentItem(tab: ListTab, id: string): ListTab {
  return edit(tab, t => {
    const f = find(t, id);
    if (!f || !f.parent) return false;
    f.list.splice(f.index, 1);
    const it: ListItem = { id: f.item.id, text: f.item.text, done: f.item.done, children: [] };
    if (it.done) t.done.push(it);
    else t.todo.splice(t.todo.indexOf(f.parent) + 1, 0, it);
  });
}

/** 項目を削除する（親を消すと子も一緒に消える）。 */
export function deleteItem(tab: ListTab, id: string): ListTab {
  return edit(tab, t => { const f = find(t, id); if (!f) return false; f.list.splice(f.index, 1); });
}

/** 実行済みの項目をすべて削除する。 */
export function clearDone(tab: ListTab): ListTab {
  return tab.done.length ? { ...tab, done: [] } : tab;
}

/** 親項目の並び替え（section の中で from 番目を to 番目へ）。 */
export function moveParent(tab: ListTab, section: 'todo' | 'done', from: number, to: number): ListTab {
  if (from === to) return tab;
  return edit(tab, t => { const arr = t[section]; arr.splice(to, 0, arr.splice(from, 1)[0]); });
}

/** 子項目の並び替え（同じ親の中で、未完了どうし・実行済みどうしの順番を変える）。 */
export function moveChild(tab: ListTab, id: string, from: number, to: number): ListTab {
  if (from === to) return tab;
  return edit(tab, t => {
    const f = find(t, id);
    if (!f || !f.parent) return false;
    const parent = f.parent, done = f.item.done;
    const same = parent.children.filter(c => c.done === done), other = parent.children.filter(c => c.done !== done);
    same.splice(to, 0, same.splice(from, 1)[0]);
    parent.children = done ? [...other, ...same] : [...same, ...other];
  });
}
