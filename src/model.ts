// 手帳のデータ。保存データの形式はここで決める（形式を変えるときは DATA_VERSION を上げる）。
export const DATA_VERSION = 1;

// 固定タブ（削除・タイトル変更はできない）。今後増えたら FIXED_TABS の末尾に追加する。
export type FixedTabType = 'calendar' | 'agenda' | 'daily' | 'recurring' | 'cash' | 'today' | 'balance' | 'ic' | 'quota';
export const FIXED_TABS: readonly { type: FixedTabType; title: string }[] = [
  { type: 'calendar', title: 'カレンダー' },
  { type: 'agenda', title: '予定一覧' },
  { type: 'daily', title: '毎日' },
  { type: 'recurring', title: '定期' },
  { type: 'cash', title: '現金管理' },
  { type: 'today', title: '今日の予定' }, // 今日に予定・日付タイトル・画像があるときだけタブ列に出す（並び順の位置は覚えておく）
  { type: 'balance', title: '残高確認' },
  { type: 'ic', title: '交通IC' },
  { type: 'quota', title: '残量' },
];
// 初めて起動したときの並び順と、開くタブ。
export const INITIAL_ORDER: readonly FixedTabType[] = ['agenda', 'calendar', 'daily', 'recurring', 'cash', 'today', 'balance', 'ic', 'quota'];
export const INITIAL_ACTIVE: FixedTabType = 'calendar';

// リストの項目は2階層まで（親項目と、その下の子項目）。
export type ListChild = { id: string; text: string; done: boolean };
export type ListItem = ListChild & { children: ListChild[] };
export type FixedTab = { id: FixedTabType; type: FixedTabType };
export type MemoTab = { id: string; type: 'memo'; title: string; text: string };
// 削除済みの項目（24時間だけ残し、元に戻せる）。item.done が削除したときのチェックの状態。
// 親を削除したときは子も item.children に一緒に入る（parentId は null）。子だけを削除したときは parentId が元の親の ID。
export type RemovedItem = { item: ListItem; deletedAt: number; parentId: string | null };
export type ListTab = { id: string; type: 'list'; title: string; todo: ListItem[]; done: ListItem[]; removed?: RemovedItem[] };
export type UserTabType = 'memo' | 'list';
export type UserTab = MemoTab | ListTab;
export type Tab = FixedTab | UserTab;
export type TrashEntry = { deletedAt: number; tab: UserTab };

// 毎日タブ（メモアプリと同じ形）。added / deleted は日付（YYYY-MM-DD）。deleted が null なら今もある項目。
// checks[日付] は、その日にオンにした項目 ID の一覧。日付が変わると記録のない新しい日になる（＝毎日リセット）。
export type DailyItem = { id: string; name: string; added: string; deleted: string | null };
export type Daily = { items: DailyItem[]; checks: Record<string, string[]> };
// 定期タブ（メモアプリと同じ形）。ルールを変えたときは history に「この日から」の新しいルールを足す。
// week：1〜4 は第1〜第4、5 は最終。dow：0（日）〜6（土）。checks のキーは「ルールID|日付」。
export type RuleEntry = { from: string; months: number[]; week: number; dow: number };
export type Rule = { id: string; name: string; history: RuleEntry[] };
export type Recurring = { rules: Rule[]; checks: Record<string, true> };
// 現金管理タブ。start は最初の残高（すべての記録より前の残高。円・未入力なら null）。
// 記録の date は YYYY-MM-DD、amount は1円以上の整数。残高は保存せず、最初の残高と記録から計算する。
export type CashKind = 'out' | 'in';
export type CashRecord = { id: string; date: string; kind: CashKind; amount: number; memo: string };
// checkedAt は、財布の中身と「現在の残高」が合っていることを確かめた日時（照合していなければ持たない）。残高が変わったら外す。
export type Cash = { start: number | null; records: CashRecord[]; checkedAt?: number };
export const emptyCash = (): Cash => ({ start: null, records: [] });
// 交通ICタブ。カードごとに、現金管理と同じ形（kind の out は利用、in はチャージ。checkedAt は使わない）で別々に持つ。
export type IcCard = 'pasmo' | 'suica';
export const IC_CARDS: readonly { id: IcCard; name: string }[] = [{ id: 'pasmo', name: 'PASMO' }, { id: 'suica', name: 'Suica' }];
export const emptyIc = (): Record<IcCard, Cash> => ({ pasmo: emptyCash(), suica: emptyCash() });
// 現金管理の計算・操作の対象：'cash' は現金管理、それ以外は交通ICのカード。
export type CashKey = 'cash' | IcCard;
/** 交通ICで、内容を空にした「利用」に入れる内容。 */
export const IC_DEFAULT_MEMO = '交通費';
// 表示の対象。'all' は、交通ICの2枚を表示の上で合わせた「すべて」（データとしては持たない）。
export type IcScope = 'all' | IcCard;
export type CashScope = CashKey | IcScope;

// 残量タブ（モバイル回線や AI の残り）。並びは作った順。total は全体の量（GB のときだけ。% は 100 として扱い null。未設定も null）。
// reset は更新のタイミング：month は月末の日の終わり、week は毎週 dow 曜日（0〜6。未設定は null）の hour 時。
// step は入力の単位（細かさ）。used は入力した使用量（最新の1つだけ。未入力は null）、at はそれを入力した日時。残りは used から計算する。
export type QuotaUnit = 'GB' | '%';
export const QUOTA_STEPS = [0.01, 0.1, 1] as const;
export type QuotaStep = typeof QUOTA_STEPS[number];
export type QuotaReset = { type: 'month' } | { type: 'week'; dow: number | null; hour: number };
export type QuotaItem = { id: string; name: string; unit: QuotaUnit; total: number | null; step: QuotaStep; reset: QuotaReset; used: number | null; at: number | null };
/** 新しく作る項目の、入力の単位の初めの値。 */
export const quotaStepFor = (unit: QuotaUnit): QuotaStep => unit === 'GB' ? 0.1 : 1;
export const initialQuota = (): QuotaItem[] => [
  { id: 'quota-mobile', name: 'モバイル回線', unit: 'GB', total: null, step: 0.01, reset: { type: 'month' }, used: null, at: null },
  { id: 'quota-ai', name: 'AI', unit: '%', total: null, step: 1, reset: { type: 'week', dow: null, hour: 0 }, used: null, at: null },
];

// 予定（予定アプリと同じ形。日別画面のメモ欄は使わないので持たない）。
// 自由入力タイトルと選択タイトル（titles の ID）は別々に持つ。経過時間の値は保存せず、時刻から計算する。
export type TitleOption = { id: string; name: string; deleted?: true };
// 経過時間タイトル（その時刻から次の時刻までの区間のタイトル）も、自由入力（elapsedTitle。以前からの名前のまま）と
// 選択（elapsedTitleId。elapsedTitles の ID）を別々に持ち、区間の開始側の時刻に結びつける。
export type Entry = { id: string; time: string; nextDay: boolean; freeTitle: string; titleId: string | null; elapsedTitle: string; elapsedTitleId: string | null };
// checklist は、その日の持ち物などのチェックリスト（1日に1つ。項目がなければ持たない）。
export type CheckItem = { id: string; text: string; done: boolean };
export type Day = { title: string; entries: Entry[]; checklist?: CheckItem[] };
// プリセットは時刻の予定と、チェックリストの項目の文字を持つ（日付タイトル・画像・チェックの状態は含めない）。entries には ID を保存しない。
export type PresetEntry = Omit<Entry, 'id'>;
export type Preset = { id: string; name: string; entries: PresetEntry[]; checklist?: string[] };

export type Data = {
  version: typeof DATA_VERSION;
  tabs: Tab[];        // タブ列の並び順（固定タブを含む）
  activeId: string;   // 開いているタブ
  startTab?: string;  // 「初めに開くタブ」に選んだタブの ID（選んでいなければ持たない。タブを削除しても消さず、起動したときにあるかどうかで判断する）
  trash: TrashEntry[];
  daily: Daily;
  recurring: Recurring;
  titles: TitleOption[];       // 予定のタイトル候補（並び順・削除済みの印を含む）
  elapsedTitles: TitleOption[]; // 経過時間タイトルの候補（同上。予定のタイトル候補とは別の一覧）
  days: Record<string, Day>;   // 日付（YYYY-MM-DD）ごとの予定
  presets: Preset[];           // 予定のプリセット
  cash: Cash;                  // 現金管理
  ic: Record<IcCard, Cash>;    // 交通IC
  quota: QuotaItem[];          // 残量
  countdowns?: Countdown[];    // カレンダーのカウントダウン（作った順。1つもなければ持たない。日付を過ぎたものは消す）
};
export type Countdown = { id: string; date: string; name: string }; // date は YYYY-MM-DD。name は空でもよい

const FIXED_TYPES = new Set<string>(FIXED_TABS.map(t => t.type));
export const isFixedType = (value: unknown): value is FixedTabType => typeof value === 'string' && FIXED_TYPES.has(value);
export const isUserTab = (tab: Tab): tab is UserTab => tab.type === 'memo' || tab.type === 'list';

export function tabTitle(tab: Tab): string {
  return isUserTab(tab) ? tab.title : FIXED_TABS.find(t => t.type === tab.type)!.title;
}

export function initialData(): Data {
  return {
    version: DATA_VERSION, tabs: INITIAL_ORDER.map(type => ({ id: type, type })), activeId: INITIAL_ACTIVE, trash: [],
    daily: { items: [], checks: {} }, recurring: { rules: [], checks: {} }, titles: initialTitles(), elapsedTitles: initialElapsedTitles(), days: {}, presets: [], cash: emptyCash(), ic: emptyIc(), quota: initialQuota(),
  };
}
/** 予定のタイトル候補の初期値（予定アプリと同じ）。 */
export const initialTitles = (): TitleOption[] => ['起床', '準備', '作業', '休憩', '食事', '移動', '就寝'].map((name, i) => ({ id: `title-${i}`, name }));
/** 経過時間タイトルの候補の初期値。自動入力（ELAPSED_RULES）で使うものは、決まった ID で結びつける。 */
export const ELAPSED_WALK = 'elapsed-walk', ELAPSED_TRAIN = 'elapsed-train', ELAPSED_SPARE = 'elapsed-spare', ELAPSED_PREP = 'elapsed-prep';
export const initialElapsedTitles = (): TitleOption[] => [
  { id: ELAPSED_WALK, name: '徒歩移動' }, { id: ELAPSED_TRAIN, name: '電車移動' }, { id: ELAPSED_SPARE, name: '予備' },
  { id: 'elapsed-move', name: '移動' }, { id: 'elapsed-car', name: '車移動' }, { id: 'elapsed-wait', name: '待機' }, { id: ELAPSED_PREP, name: '準備' },
];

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
  if (x.type === 'list') return Array.isArray(x.todo) && Array.isArray(x.done) && x.todo.every(i => validItem(i, 0)) && x.done.every(i => validItem(i, 0)) &&
    (x.removed === undefined || (Array.isArray(x.removed) && x.removed.every(r => isObject(r) && validItem(r.item, 0) && typeof r.deletedAt === 'number' &&
      Number.isFinite(r.deletedAt) && (r.parentId === null || isString(r.parentId))))); // 削除済みの項目がない（以前の）形も受け付ける
  return false;
}

function validTab(x: unknown): x is Tab {
  if (isObject(x) && isFixedType(x.type)) return x.id === x.type;
  return validUserTab(x);
}

const isDateKey = (x: unknown): x is string => isString(x) && /^\d{4}-\d{2}-\d{2}$/.test(x);
const isInt = (x: unknown, min: number, max: number) => Number.isInteger(x) && (x as number) >= min && (x as number) <= max;

function validDaily(x: unknown): x is Daily {
  return isObject(x) && Array.isArray(x.items) &&
    x.items.every(i => isObject(i) && isString(i.id) && isString(i.name) && isDateKey(i.added) && (i.deleted === null || isDateKey(i.deleted))) &&
    isObject(x.checks) && Object.entries(x.checks).every(([k, v]) => isDateKey(k) && Array.isArray(v) && v.every(isString));
}
function validRecurring(x: unknown): x is Recurring {
  return isObject(x) && Array.isArray(x.rules) &&
    x.rules.every(r => isObject(r) && isString(r.id) && isString(r.name) && Array.isArray(r.history) && r.history.length > 0 &&
      r.history.every(e => isObject(e) && isDateKey(e.from) && Array.isArray(e.months) && e.months.length > 0 &&
        e.months.every(m => isInt(m, 1, 12)) && isInt(e.week, 1, 5) && isInt(e.dow, 0, 6))) &&
    isObject(x.checks) && Object.values(x.checks).every(v => v === true);
}

const TIME_RE = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
function validTitles(x: unknown): x is TitleOption[] {
  return Array.isArray(x) && x.every(o => isObject(o) && isString(o.id) && isString(o.name) && (o.deleted === undefined || o.deleted === true));
}
const validEntryFields = (e: Record<string, unknown>) => isString(e.time) && TIME_RE.test(e.time) && typeof e.nextDay === 'boolean' &&
  isString(e.freeTitle) && (e.titleId === null || isString(e.titleId)) && isString(e.elapsedTitle) &&
  (e.elapsedTitleId === undefined || e.elapsedTitleId === null || isString(e.elapsedTitleId)); // 経過時間タイトルの選択がない（以前の）形も受け付ける
const validChecklist = (x: unknown) => Array.isArray(x) && x.every(i => isObject(i) && isString(i.id) && isString(i.text) && typeof i.done === 'boolean');
function validDays(x: unknown): x is Record<string, Day> {
  return isObject(x) && Object.entries(x).every(([k, d]) => isDateKey(k) && isObject(d) && isString(d.title) && Array.isArray(d.entries) &&
    d.entries.every(e => isObject(e) && isString(e.id) && validEntryFields(e)) && (d.checklist === undefined || validChecklist(d.checklist))); // チェックリストがない（以前の）形も受け付ける
}
function validPresets(x: unknown): x is Preset[] {
  return Array.isArray(x) && x.every(p => isObject(p) && isString(p.id) && isString(p.name) && Array.isArray(p.entries) && p.entries.every(e => isObject(e) && validEntryFields(e)) &&
    (p.checklist === undefined || (Array.isArray(p.checklist) && p.checklist.every(isString))));
}

export const CASH_MAX = 999_999_999_999; // 金額・残高の入力の上限（12けた）
// 以前の形の「始まりの月」（startMonth）が残っていても受け付ける（読み込むときに捨てる）。
function validCash(x: unknown): x is Cash {
  if (!isObject(x) || !Array.isArray(x.records)) return false;
  if (x.start === null ? x.records.length > 0 : !Number.isSafeInteger(x.start)) return false;
  if (x.checkedAt !== undefined && !(typeof x.checkedAt === 'number' && Math.abs(x.checkedAt) <= 8.64e15)) return false; // 日時として表せる範囲
  return x.records.every(r => isObject(r) && isString(r.id) && isDateKey(r.date) && (r.kind === 'out' || r.kind === 'in') &&
    Number.isSafeInteger(r.amount) && (r.amount as number) >= 1 && isString(r.memo));
}

// どちらかのカードがなくても受け付ける（ないカードは空にする）。
const validIc = (x: unknown) => isObject(x) && IC_CARDS.every(c => x[c.id] === undefined || validCash(x[c.id]));

/** 残量の全体の量の上限（GB）。 */
export const QUOTA_MAX = 99999.9;
const isTenth = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x) && Math.round(x * 10) / 10 === x; // 小数第1位まで
const validQuotaTotal = (x: unknown): x is number => isTenth(x) && x > 0 && x <= QUOTA_MAX;
const roundTo = (x: number, digits: number) => Math.round(Number((x * 10 ** digits).toFixed(6))) / 10 ** digits; // 小数の計算の誤差を除いて四捨五入する
const quotaTotal = (item: Pick<QuotaItem, 'unit' | 'total'>) => item.unit === '%' ? 100 : item.total;
/** 使用量として持てる数か：0〜全体の量（% は 0〜100）で、小数第2位まで。入力の単位は見ない（後で変えても、今の使用量は残すため）。 */
export const validQuotaUsed = (item: Pick<QuotaItem, 'unit' | 'total'>, x: unknown): x is number => {
  const total = quotaTotal(item);
  return typeof x === 'number' && total !== null && x >= 0 && x <= total && roundTo(x, 2) === x;
};
/** 「残り」を入力していた形（2027-01-02 の途中まで）を、使用量の形にする。入力した日時はそのまま。 */
const upgradeQuota = (x: unknown): unknown => Array.isArray(x) ? x.map(i => {
  if (!isObject(i) || 'used' in i || !('left' in i)) return i;
  const { left, ...rest } = i, total = quotaTotal(i as QuotaItem);
  const step = i.id === 'quota-mobile' || i.name === 'モバイル回線' ? 0.01 : i.id === 'quota-ai' || i.name === 'AI' ? 1 : quotaStepFor(i.unit as QuotaUnit);
  return { id: rest.id, name: rest.name, unit: rest.unit, total: rest.total, step, reset: rest.reset, used: left === null ? null : typeof left === 'number' && total !== null ? roundTo(total - left, 2) : NaN, at: rest.at };
}) : x;
const validQuotaReset = (x: unknown): x is QuotaReset => isObject(x) && (x.type === 'month' || (x.type === 'week' && (x.dow === null || isInt(x.dow, 0, 6)) && isInt(x.hour, 0, 23)));
const validQuota = (x: unknown): x is QuotaItem[] => Array.isArray(x) && new Set(x.map(i => isObject(i) ? i.id : i)).size === x.length &&
  x.every(i => isObject(i) && isString(i.id) && i.id !== '' && isString(i.name) && (i.unit === 'GB' ? i.total === null || validQuotaTotal(i.total) : i.unit === '%' && i.total === null) && QUOTA_STEPS.includes(i.step as QuotaStep) && validQuotaReset(i.reset) &&
    (i.used === null ? i.at === null : validQuotaUsed(i as QuotaItem, i.used) && typeof i.at === 'number' && Math.abs(i.at) <= 8.64e15));

/** 親項目の子の一覧がなければ空の一覧にそろえる。 */
function normalizeTab<T extends Tab>(tab: T): T {
  if (tab.type !== 'list') return tab;
  const fix = (items: ListItem[]) => items.map(p => ({ ...p, children: p.children ?? [] }));
  const next: ListTab = { ...tab, todo: fix(tab.todo), done: fix(tab.done) };
  if (tab.removed) next.removed = tab.removed.map(r => ({ ...r, item: fix([r.item])[0] })); // 削除済みがない（以前の）形はそのまま
  return next as Tab as T;
}

/**
 * 保存データ・回復データを検証して、今の形にそろえる。形が違えば例外を投げる（データは変更しない）。
 * 足りない固定タブは末尾に足し、重複したタブは取り除き、開いているタブが見つからなければ初期のタブにする。
 */
const validCountdown = (v: unknown) => isObject(v) && isDateKey(v.date) && isString(v.name);
const validCountdowns = (v: unknown) => Array.isArray(v) && v.every(c => validCountdown(c) && isString(c.id) && c.id !== '') && new Set(v.map(c => c.id)).size === v.length;
export function validateData(value: unknown): Data {
  if (!isObject(value) || value.version !== DATA_VERSION || !Array.isArray(value.tabs) || !value.tabs.every(validTab) ||
    !isString(value.activeId) || !Array.isArray(value.trash) ||
    !value.trash.every(e => isObject(e) && typeof e.deletedAt === 'number' && validUserTab(e.tab)) ||
    (value.daily !== undefined && !validDaily(value.daily)) || (value.recurring !== undefined && !validRecurring(value.recurring)) ||
    (value.titles !== undefined && !validTitles(value.titles)) || (value.elapsedTitles !== undefined && !validTitles(value.elapsedTitles)) || (value.days !== undefined && !validDays(value.days)) ||
    (value.startTab !== undefined && !isString(value.startTab)) || (value.presets !== undefined && !validPresets(value.presets)) ||
    (value.countdown !== undefined && !validCountdown(value.countdown)) || (value.countdowns !== undefined && !validCountdowns(value.countdowns)) || (value.cash !== undefined && !validCash(value.cash)) ||
    (value.ic !== undefined && !validIc(value.ic)) || (value.quota !== undefined && !validQuota(upgradeQuota(value.quota)))) {
    throw new Error('保存データの形式が正しくありません。');
  }
  // 毎日・定期のデータがない（段階2までに保存した）データは、空の毎日・定期で始める。
  const daily: Daily = value.daily as Daily | undefined ?? { items: [], checks: {} };
  const recurring: Recurring = value.recurring as Recurring | undefined ?? { rules: [], checks: {} };
  // 予定のデータがない（段階3までに保存した）データは、初期のタイトル候補と空の予定で始める。
  const titles = value.titles as TitleOption[] | undefined ?? initialTitles();
  // 経過時間タイトルの候補がない（2026-12-15 までの）データは、初期の候補で始める。
  const elapsedTitles = value.elapsedTitles as TitleOption[] | undefined ?? initialElapsedTitles();
  // 経過時間タイトルの選択がない（以前の）時刻は、選択なしにする（以前のタイトルは自由入力のまま）。
  const withElapsedId = <T extends PresetEntry>(e: T): T => ({ ...e, elapsedTitleId: e.elapsedTitleId ?? null });
  const days = Object.fromEntries(Object.entries(value.days as Record<string, Day> | undefined ?? {}).map(([k, d]) => [k, { ...d, entries: d.entries.map(withElapsedId) }]));
  // プリセットがない（段階4までの）データは0件
  const presets = (value.presets as Preset[] | undefined ?? []).map(p => ({ ...p, entries: p.entries.map(withElapsedId) }));
  // 現金管理がないデータ（古いバックアップなど）は空の現金管理。以前の「始まりの月」は捨てる（残高は変わらない）。
  const cash: Cash = value.cash ? { start: (value.cash as Cash).start, records: (value.cash as Cash).records } : emptyCash();
  if (value.cash && cash.start !== null && (value.cash as Cash).checkedAt !== undefined) cash.checkedAt = (value.cash as Cash).checkedAt; // ない（以前の）形は、照合していない状態
  // 交通ICがない（2026-12-27 より前の）データは、両方のカードとも空
  const ic = emptyIc(), savedIc = value.ic as Partial<Record<IcCard, Cash>> | undefined;
  for (const { id } of IC_CARDS) if (savedIc?.[id]) ic[id] = { start: savedIc[id].start, records: savedIc[id].records };
  // 残量がない（2027-01-02 より前の）データは、初めの2つの項目
  const quota = value.quota === undefined ? initialQuota() : upgradeQuota(value.quota) as QuotaItem[];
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
  // カウントダウンがない（2026-12-25 より前の）データは0件。1つだけの以前の形（countdown）は、一覧の1つ目として引き継ぐ
  const single = value.countdown as { date: string; name: string } | undefined;
  const countdowns = (value.countdowns as Countdown[] | undefined ?? (single ? [{ id: 'countdown-1', ...single }] : [])).map(({ id, date, name }) => ({ id, date, name }));
  // 「初めに開くタブ」の設定がない（以前の）データは、選んでいない状態
  return { version: DATA_VERSION, tabs, activeId, ...(value.startTab === undefined ? {} : { startTab: value.startTab as string }), trash, daily, recurring, titles, elapsedTitles, days, presets, cash, ic, quota, ...(countdowns.length && { countdowns }) };
}

/* ---------- 操作 ---------- */
export function setActive(data: Data, id: string): Data {
  if (data.activeId === id || !data.tabs.some(t => t.id === id)) return data;
  return { ...data, activeId: id };
}

/** 起動したとき、今日の最初の時刻の何分前から「今日の予定」タブを開くか。 */
export const TODAY_LEAD_MIN = 90;
/** 今が、今日の最初の時刻の TODAY_LEAD_MIN 分前から最後の時刻までの間か（今日の時刻だけで判断する。翌日の印の時刻は24時間を足す）。 */
export function inTodaySchedule(data: Data, now = new Date()): boolean {
  const times = (data.days[todayKey(now)]?.entries ?? []).map(absoluteTime), cur = now.getHours() * 60 + now.getMinutes();
  return times.length > 0 && cur >= Math.min(...times) - TODAY_LEAD_MIN && cur <= Math.max(...times);
}
/** 「初めに開くタブ」に選べるタブ（「今日の予定」は、予定のある時間帯に自動で開くので選べない）。 */
export const startTabChoices = (data: Data) => data.tabs.filter(t => t.type !== 'today');
/** 「初めに開くタブ」に選んでいるタブ。選んでいない・今はない（削除した）なら null。 */
export const chosenStartTab = (data: Data): string | null => startTabChoices(data).find(t => t.id === data.startTab)?.id ?? null;
/** 「初めに開くタブ」を選ぶ（null は「選ばない」）。 */
export function setStartTab(data: Data, id: string | null): Data {
  const { startTab: _old, ...rest } = data;
  return id === null ? rest : { ...rest, startTab: id };
}
/** 起動したときに開くタブを決める：今日の予定の時間帯 → 選んだタブ → 前回のタブ（今のまま）。 */
export function openStartTab(data: Data, now = new Date()): Data {
  return setActive(data, inTodaySchedule(data, now) ? 'today' : chosenStartTab(data) ?? data.activeId);
}

/** 隣のタブ（dir：1 は右、-1 は左）。hidden のタブ（非表示の「今日の予定」）は飛ばす。なければ null。 */
export function neighborTab(data: Data, dir: 1 | -1, from = data.activeId, hidden: (tab: Tab) => boolean = () => false): Tab | null {
  const index = data.tabs.findIndex(t => t.id === from);
  if (index < 0) return null;
  for (let i = index + dir; i >= 0 && i < data.tabs.length; i += dir) if (!hidden(data.tabs[i])) return data.tabs[i];
  return null;
}
/** その日に、日付タイトル・時刻（予定）・チェックリストのどれかがあるか（「今日の予定」タブを出すかどうか。画像の有無は保存場所で別に調べる）。 */
export function dayHasSchedule(data: Data, date: string): boolean {
  const day = data.days[date];
  return !!day && (day.title.trim() !== '' || day.entries.length > 0 || !!day.checklist?.length);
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

/** ユーザータブをゴミ箱へ移す。開いていたら、同じ位置（なければ1つ左）のタブを開く（hidden のタブは選ばない）。固定タブは削除できない。 */
export function deleteTab(data: Data, id: string, now = Date.now(), hidden: (tab: Tab) => boolean = () => false): Data {
  const tab = data.tabs.find(t => t.id === id);
  if (!tab || !isUserTab(tab)) return data;
  const tabs = data.tabs.filter(t => t.id !== id);
  const shown = data.tabs.filter(t => t.id === id || !hidden(t)), index = shown.indexOf(tab), rest = shown.filter(t => t.id !== id);
  const activeId = data.activeId === id ? rest[Math.min(index, rest.length - 1)].id : data.activeId;
  return { ...data, tabs, activeId, trash: [...data.trash, { deletedAt: now, tab }] };
}

/** ゴミ箱から元に戻す（末尾に戻す）。 */
export function restoreTab(data: Data, id: string): Data {
  const entry = data.trash.find(e => e.tab.id === id);
  if (!entry) return data;
  return { ...data, tabs: [...data.tabs, entry.tab], trash: data.trash.filter(e => e !== entry) };
}

/** 24時間たったゴミ箱のタブと、リストの削除済みの項目（ゴミ箱の中のリストも）を完全に削除する。変わらなければ同じものを返す。 */
export function purgeTrash(data: Data, now = Date.now()): Data {
  let changed = false;
  const purgeTab = <T extends Tab>(tab: T): T => {
    if (tab.type !== 'list' || !(tab as ListTab).removed?.length) return tab;
    const next = purgeRemovedItems(tab as ListTab, now);
    if (next !== (tab as Tab)) changed = true;
    return next as Tab as T;
  };
  const tabs = data.tabs.map(purgeTab);
  const trash = data.trash.filter(e => now - e.deletedAt < TRASH_TTL).map(e => { const tab = purgeTab(e.tab); return tab === e.tab ? e : { ...e, tab }; });
  if (trash.length !== data.trash.length) changed = true;
  return changed ? { ...data, tabs, trash } : data;
}

/** タブの並び順を変える（固定タブも動かせる）。 */
export function moveTab(data: Data, from: number, to: number): Data {
  if (from === to || !data.tabs[from] || !data.tabs[to]) return data;
  const tabs = [...data.tabs];
  tabs.splice(to, 0, tabs.splice(from, 1)[0]);
  return { ...data, tabs };
}

/* ---------- メモの太字の行（先頭が半角の「# 」の行。データは文字のまま） ---------- */
const BOLD_MARK = '# ';
export const isBoldLine = (line: string): boolean => line.startsWith(BOLD_MARK);
export const hasBoldLine = (text: string): boolean => text.split('\n').some(isBoldLine);
/** 表示中の行。太字の行は「# 」を除く。 */
export const memoLines = (text: string): { text: string; bold: boolean }[] =>
  text.split('\n').map(line => isBoldLine(line) ? { text: line.slice(BOLD_MARK.length), bold: true } : { text: line, bold: false });
/** 表示中（「# 」を隠した形）の文字の位置を、元の文字の位置に直す。 */
export function memoOffset(text: string, shown: number): number {
  let raw = 0;
  for (const line of memoLines(text)) {
    if (line.bold) raw += BOLD_MARK.length;
    if (shown <= line.text.length) return raw + shown;
    shown -= line.text.length + 1; raw += line.text.length + 1;
  }
  return text.length;
}
/** 選んでいる範囲にかかる行の先頭の位置（選択が次の行の先頭で終わるとき、その行は含めない）。 */
function touchedLines(text: string, start: number, end: number): number[] {
  const last = end > start && text[end - 1] === '\n' ? end - 1 : end, starts = [text.lastIndexOf('\n', start - 1) + 1];
  if (start === 0) starts[0] = 0; // lastIndexOf は負の位置を 0 として扱うため
  for (let i = text.indexOf('\n', start); i >= 0 && i < last; i = text.indexOf('\n', i + 1)) starts.push(i + 1);
  return starts;
}
/** カーソルのある行（選んでいる範囲にかかるすべての行）が太字か。 */
export const isBoldAt = (text: string, start: number, end: number): boolean => touchedLines(text, start, end).every(i => text.startsWith(BOLD_MARK, i));
/** 「B」ボタン：かかる行がすべて太字なら「# 」を外し、そうでなければ付いていない行に付ける。カーソル・選択は同じ文字の位置に残す。 */
export function toggleBold(text: string, start: number, end: number): { text: string; start: number; end: number } {
  const size = BOLD_MARK.length, remove = isBoldAt(text, start, end);
  const lines = touchedLines(text, start, end).filter(i => remove || !text.startsWith(BOLD_MARK, i));
  const shift = (pos: number) => lines.reduce((to, i) => i > pos ? to : remove ? to - Math.min(size, pos - i) : to + size, pos);
  let next = text;
  for (const i of [...lines].reverse()) next = next.slice(0, i) + (remove ? next.slice(i + size) : BOLD_MARK + next.slice(i));
  return { text: next, start: shift(start), end: shift(end) };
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

/* ---------- 貼り付けて追加（コピーした箇条書きを項目にする） ---------- */
export type PastedItem = { text: string; children: string[] };
// 行の先頭の記号（1つだけ取り除く）：チェックボックス（前に箇条書きの記号が付いていてもまとめて1つ）、見出しの #、番号、箇条書きの記号。
const PASTE_MARKS = [
  /^(?:[-*+・•●○◦‣■□◆◇★☆→>][ \t\u3000]*)?\[[ xX]?\]/,
  /^#+/,
  /^(?:[0-9０-９]+[.)、．）](?![0-9０-９])|[(（][0-9０-９]+[)）]|[\u2460-\u2473\u3251-\u325f\u32b1-\u32bf])/,
  /^[-*+・•●○◦‣■□◆◇★☆→>]/,
];
const indentWidth = (s: string) => [...s].reduce((n, c) => n + (c === '\t' ? 4 : c === '\u3000' ? 2 : 1), 0);
/** 1行の文字から、先頭と末尾の空白、先頭の記号1つ、文字の飾り（**太字** など）を取り除く。 */
export function cleanPastedLine(line: string): string {
  let t = line.replace(/\*\*|__|~~/g, '').replace(/^[\s\u3000]+|[\s\u3000]+$/g, '');
  if (/^([-*_=])\1{2,}$/.test(t.replace(/[ \t\u3000]/g, ''))) return ''; // 区切り線（--- など）は項目にしない
  const mark = PASTE_MARKS.find(re => re.test(t));
  if (mark) t = t.replace(mark, '');
  return cleanText(t.replace(/^[\s\u3000]+/, ''));
}
/** 貼り付けた文字を項目に分ける。1行を1項目にし、前の親より深く字下げされた行（3段目以下も）は直前の親の子にする。 */
export function parsePastedList(text: string): PastedItem[] {
  const items: PastedItem[] = [];
  let parentIndent = 0;
  for (const line of text.split(/\r\n|\r|\n/)) {
    const value = cleanPastedLine(line);
    if (!value) continue;
    const indent = indentWidth(line.match(/^[ \t\u3000]*/)![0]);
    const parent = items.at(-1);
    if (parent && indent > parentIndent) parent.children.push(value);
    else { items.push({ text: value, children: [] }); parentIndent = indent; }
  }
  return items;
}
/** 読み取った項目を、未完了の一番下に読み取った順に足す（すべて未完了）。 */
export function appendPasted(tab: ListTab, items: readonly PastedItem[], newId: () => string): ListTab {
  const added: ListItem[] = items.map(p => ({ id: newId(), text: p.text, done: false, children: p.children.map(text => ({ id: newId(), text, done: false })) }));
  return { ...tab, todo: [...tab.todo, ...added] };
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

/**
 * ○ を押したとき。チェックした項目は、チェック済みのまとまりの一番下へ（親は子と一緒にリストの下の done へ、子は親の中で下へ）。
 * チェックを外すと、チェックしていない項目の一番下へ戻す。チェック済みの親の子を外したときは、親ごと戻す。
 */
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

/** 項目を削除済みにする（親を消すと子も一緒に）。削除した日時とチェックの状態を付けて、削除済みの先頭に残す。 */
export function deleteItem(tab: ListTab, id: string, now = Date.now()): ListTab {
  return edit(tab, t => {
    const f = find(t, id);
    if (!f) return false;
    f.list.splice(f.index, 1);
    const item: ListItem = f.parent ? { id: f.item.id, text: f.item.text, done: f.item.done, children: [] } : f.item as ListItem;
    t.removed = [{ item, deletedAt: now, parentId: f.parent?.id ?? null }, ...(t.removed ?? [])];
  });
}

/** チェックしていない親の、チェック済みの子だけを削除済みにする（並び順のまま、まとめて削除済みの先頭へ）。 */
export function clearDoneChildren(tab: ListTab, id: string, now = Date.now()): ListTab {
  return edit(tab, t => {
    const p = t.todo.find(i => i.id === id), done = p?.children.filter(c => c.done) ?? [];
    if (!p || !done.length) return false;
    p.children = p.children.filter(c => !c.done);
    t.removed = [...done.map(c => ({ item: { ...c, children: [] }, deletedAt: now, parentId: id })), ...(t.removed ?? [])];
  });
}
/** チェック済みの親を子と一緒にすべて削除済みにする（並び順のまま、まとめて削除済みの先頭へ）。 */
export function clearDone(tab: ListTab, now = Date.now()): ListTab {
  if (!tab.done.length) return tab;
  return { ...tab, done: [], removed: [...tab.done.map(item => ({ item, deletedAt: now, parentId: null })), ...(tab.removed ?? [])] };
}

export const REMOVED_TTL = 24 * 60 * 60 * 1000; // 削除済みの項目は24時間後に完全に消す
/** 削除済みの項目（削除した日時の新しい順）。 */
export const removedItems = (tab: ListTab) => [...(tab.removed ?? [])].sort((a, b) => b.deletedAt - a.deletedAt);
/**
 * 削除済みの項目を元に戻す（削除したときのチェックの状態のまま）。未完了は未完了の一番下、実行済みは実行済みの一番上。
 * 子だけを削除していたときは、元の親がリストにあればその親の子に戻し（未完了の子の一番下か、子の一番下。実行済みの親の子は実行済みにする）、
 * なければ親の項目として戻す。
 */
export function restoreItem(tab: ListTab, id: string): ListTab {
  return edit(tab, t => {
    const index = (t.removed ?? []).findIndex(r => r.item.id === id);
    if (index < 0) return false;
    const [{ item, parentId }] = t.removed!.splice(index, 1);
    const parent = parentId ? find(t, parentId) : null;
    if (parent && !parent.parent) {
      const p = parent.item as ListItem, done = parent.section === 'done' || item.done;
      const child: ListChild = { id: item.id, text: item.text, done };
      if (done) p.children.push(child); else p.children.splice(firstDoneIndex(p.children), 0, child);
    } else if (item.done) t.done.unshift(item);
    else t.todo.push(item);
  });
}
/** 24時間たった削除済みの項目を完全に消す。 */
export function purgeRemovedItems(tab: ListTab, now = Date.now()): ListTab {
  const removed = tab.removed ?? [];
  const kept = removed.filter(r => now - r.deletedAt < REMOVED_TTL);
  return kept.length === removed.length ? tab : { ...tab, removed: kept };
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

/* ---------- 日付（すべて端末のローカル時刻。toISOString は UTC になるので使わない） ---------- */
export const DOW = '日月火水木金土';
const pad2 = (n: number) => String(n).padStart(2, '0');
export const dateKey = (y: number, m: number, d: number) => `${y}-${pad2(m)}-${pad2(d)}`;
export const todayKey = (now = new Date()) => dateKey(now.getFullYear(), now.getMonth() + 1, now.getDate());
export function parseKey(k: string) { const [y, m, d] = k.split('-').map(Number); return { y, m, d }; }
const dowOf = (y: number, m: number, d: number) => new Date(y, m - 1, d).getDay();
/** 「12/13(土)」。今年でなければ年も付ける。 */
export function dateLabel(k: string, today: string): string {
  const { y, m, d } = parseKey(k);
  const s = `${m}/${d}(${DOW[dowOf(y, m, d)]})`;
  return y === parseKey(today).y ? s : `${y}/${s}`;
}
/** n 日前の日付。 */
export function daysBefore(k: string, n: number): string {
  const { y, m, d } = parseKey(k), x = new Date(y, m - 1, d - n);
  return dateKey(x.getFullYear(), x.getMonth() + 1, x.getDate());
}

/* ---------- 毎日タブ（メモアプリと同じ） ---------- */
/** その日にあった項目（並び順は編集画面のとおり）。 */
export const dailyItemsOn = (data: Data, date: string) =>
  data.daily.items.filter(it => it.name && it.added <= date && (!it.deleted || date < it.deleted));
export const isDailyChecked = (data: Data, date: string, id: string) => (data.daily.checks[date] ?? []).includes(id);
export const dailyDoneCount = (data: Data, date: string) => dailyItemsOn(data, date).filter(it => isDailyChecked(data, date, it.id)).length;
/** 件数バッジ：今日まだオンにしていない項目の数。 */
export const dailyPendingCount = (data: Data, today: string) => dailyItemsOn(data, today).length - dailyDoneCount(data, today);

function withChecks(checks: Record<string, string[]>, date: string, id: string, on: boolean): Record<string, string[]> {
  const ids = (checks[date] ?? []).filter(x => x !== id);
  if (on) ids.push(id);
  const next = { ...checks };
  if (ids.length) next[date] = ids; else delete next[date];
  return next;
}
export function setDailyCheck(data: Data, date: string, id: string, on: boolean): Data {
  return { ...data, daily: { ...data.daily, checks: withChecks(data.daily.checks, date, id, on) } };
}
/** 空の項目を作る（afterId の項目のすぐ下。なければ末尾）。 */
export function newDailyItem(data: Data, id: string, today: string, afterId?: string): Data {
  const items = [...data.daily.items];
  const i = afterId ? items.findIndex(x => x.id === afterId) : -1;
  items.splice(i < 0 ? items.length : i + 1, 0, { id, name: '', added: today, deleted: null });
  return { ...data, daily: { ...data.daily, items } };
}
/** 入力中の名前。空にしている途中は元の名前のままにする（過去の履歴の名前を失わないため）。 */
export function setDailyName(data: Data, id: string, text: string, orig: string): Data {
  const name = cleanText(text) || orig;
  return { ...data, daily: { ...data.daily, items: data.daily.items.map(x => x.id === id && x.name !== name ? { ...x, name } : x) } };
}
/** 今日から消す。昨日までの履歴には残す（今日追加した項目・名前のない項目は、完全に消す）。 */
export function deleteDailyItem(data: Data, id: string, today: string): Data {
  const it = data.daily.items.find(x => x.id === id);
  if (!it) return data;
  let checks = withChecks(data.daily.checks, today, id, false);
  if (!it.name || it.added >= today) {
    for (const date of Object.keys(checks)) checks = withChecks(checks, date, id, false);
    return { ...data, daily: { items: data.daily.items.filter(x => x !== it), checks } };
  }
  return { ...data, daily: { items: data.daily.items.map(x => x === it ? { ...x, deleted: today } : x), checks } };
}
/** 編集を確定する。空なら項目を削除する。 */
export function commitDailyItem(data: Data, id: string, text: string, orig: string, today: string): Data {
  const name = cleanText(text);
  if (!name) return deleteDailyItem(setDailyName(data, id, '', orig), id, today);
  return setDailyName(data, id, name, orig);
}
/** 今ある項目の並び替え（削除済みの項目の位置はそのまま）。 */
export function moveDailyItem(data: Data, from: number, to: number): Data {
  if (from === to) return data;
  const act = data.daily.items.filter(x => !x.deleted);
  act.splice(to, 0, act.splice(from, 1)[0]);
  return { ...data, daily: { ...data.daily, items: data.daily.items.map(x => x.deleted ? x : act.shift()!) } };
}
/** 履歴の最初の日（項目がなければ null）。 */
export const dailyFirstDay = (data: Data) => data.daily.items.filter(x => x.name).map(x => x.added).sort()[0] ?? null;

/* ---------- 定期タブ（メモアプリと同じ） ---------- */
export const WEEK_LABEL: Record<number, string> = { 1: '第1', 2: '第2', 3: '第3', 4: '第4', 5: '最終' };
export const ALL_MONTHS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
export const MONTH_PRESETS = [
  { label: '毎月', months: ALL_MONTHS },
  { label: '奇数月', months: [1, 3, 5, 7, 9, 11] },
  { label: '偶数月', months: [2, 4, 6, 8, 10, 12] },
  { label: '3の倍数月', months: [3, 6, 9, 12] },
];
export const sameSet = (a: number[], b: number[]) => a.length === b.length && a.every(x => b.includes(x));
export const curRule = (r: Rule) => r.history[r.history.length - 1];
export const occKey = (r: Rule, date: string) => `${r.id}|${date}`;

/** y 年 m 月の「第 w ○曜日」の日。w = 5 は最終。 */
export function nthWeekday(y: number, m: number, w: number, dow: number): number {
  if (w === 5) {
    const last = new Date(y, m, 0).getDate();
    return last - ((dowOf(y, m, last) - dow + 7) % 7);
  }
  return 1 + ((dow - dowOf(y, m, 1) + 7) % 7) + 7 * (w - 1);
}
/** 「毎月 第2火曜」「3・6・9・12月 最終日曜」など。 */
export function ruleText(e: RuleEntry): string {
  const ms = e.months.length === 12 ? '毎月' : `${e.months.join('・')}月`;
  return `${ms} ${WEEK_LABEL[e.week]}${DOW[e.dow]}曜`;
}
/** 1つの項目の予定日（登録日から今年の12/31まで、昇順）。変更履歴ごとに、その期間のルールで作る。 */
export function occurrencesOf(r: Rule, today: string): string[] {
  const endYear = parseKey(today).y, end = `${endYear}-12-31`, startYear = parseKey(r.history[0].from).y;
  const out: string[] = [];
  r.history.forEach((e, i) => {
    const until = i + 1 < r.history.length ? r.history[i + 1].from : null; // この日より前まで
    for (let y = startYear; y <= endYear; y++) for (const m of e.months) {
      const k = dateKey(y, m, nthWeekday(y, m, e.week, e.dow));
      if (k >= e.from && k <= end && (!until || k < until)) out.push(k);
    }
  });
  return out.sort();
}
export type Occurrence = { rule: Rule; date: string; key: string };
/** すべての項目の予定を日付順に（同じ日は編集画面の並び順）。名前のない（登録中の）項目は出さない。 */
export function allOccurrences(data: Data, today: string): Occurrence[] {
  const list: (Occurrence & { order: number })[] = [];
  data.recurring.rules.forEach((rule, order) => {
    if (!rule.name) return;
    for (const date of occurrencesOf(rule, today)) list.push({ rule, date, order, key: occKey(rule, date) });
  });
  return list.sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : a.order - b.order);
}
/** 件数バッジ：予定日が今日以前で、まだチェックしていない予定の数。 */
export const recDueCount = (data: Data, today: string) => allOccurrences(data, today).filter(o => o.date <= today && !data.recurring.checks[o.key]).length;

export function toggleOccurrence(data: Data, key: string): Data {
  const checks = { ...data.recurring.checks };
  if (checks[key]) delete checks[key]; else checks[key] = true;
  return { ...data, recurring: { ...data.recurring, checks } };
}
const withRule = (data: Data, id: string, fn: (r: Rule) => Rule): Data =>
  ({ ...data, recurring: { ...data.recurring, rules: data.recurring.rules.map(r => r.id === id ? fn(r) : r) } });
/** 新しい項目（名前は空。初期のルールは毎月 第1日曜）。 */
export function newRule(data: Data, id: string, today: string): Data {
  const rule: Rule = { id, name: '', history: [{ from: today, months: [...ALL_MONTHS], week: 1, dow: 0 }] };
  return { ...data, recurring: { ...data.recurring, rules: [...data.recurring.rules, rule] } };
}
export function deleteRule(data: Data, id: string): Data {
  const prefix = `${id}|`;
  const checks = Object.fromEntries(Object.entries(data.recurring.checks).filter(([k]) => !k.startsWith(prefix))) as Record<string, true>;
  return { ...data, recurring: { rules: data.recurring.rules.filter(r => r.id !== id), checks } };
}
/** 入力中の名前（改行は空白）。 */
export const setRuleName = (data: Data, id: string, text: string) => withRule(data, id, r => ({ ...r, name: text.replace(/[\r\n]+/g, ' ') }));
/** 詳細画面を閉じたとき。名前を入れずに戻ったら、新しい項目は登録しない（今ある項目は元の名前に戻す）。 */
export function finishRule(data: Data, id: string, isNew: boolean, origName: string): Data {
  const r = data.recurring.rules.find(x => x.id === id);
  if (!r) return data;
  const name = cleanText(r.name);
  if (!name && isNew) return deleteRule(data, id);
  return withRule(data, id, x => ({ ...x, name: name || origName }));
}
/**
 * ルールを変える。今日より前の予定は自動でチェック済みにし、今日からは新しいルールを使う（変更の履歴を残す）。
 * 今日登録した（または今日変えた）ルールは、そのまま書き換える。
 */
export function changeRule(data: Data, id: string, patch: Partial<Omit<RuleEntry, 'from'>>, today: string): Data {
  const r = data.recurring.rules.find(x => x.id === id);
  if (!r) return data;
  const cur = curRule(r);
  const next: RuleEntry = { from: today, months: patch.months ? [...patch.months].sort((a, b) => a - b) : cur.months, week: patch.week ?? cur.week, dow: patch.dow ?? cur.dow };
  if (sameSet(cur.months, next.months) && cur.week === next.week && cur.dow === next.dow) return data;
  const checks = { ...data.recurring.checks };
  for (const d of occurrencesOf(r, today)) if (d < today) checks[occKey(r, d)] = true;
  const history = cur.from >= today ? [...r.history.slice(0, -1), { ...cur, months: next.months, week: next.week, dow: next.dow }] : [...r.history, next];
  return { ...data, recurring: { rules: data.recurring.rules.map(x => x.id === id ? { ...x, history } : x), checks } };
}
/** 編集画面の並び替え（名前のある項目の中で from 番目を to 番目へ）。 */
export function moveRule(data: Data, from: number, to: number): Data {
  if (from === to) return data;
  const named = data.recurring.rules.filter(r => r.name);
  named.splice(to, 0, named.splice(from, 1)[0]);
  const rules = data.recurring.rules.map(r => r.name ? named.shift()! : r);
  return { ...data, recurring: { ...data.recurring, rules } };
}

/* ---------- 予定（カレンダー・予定一覧・日別画面。予定アプリと同じルール） ---------- */
/** 「12月13日（日）」。 */
export function dayLabel(k: string): string {
  const { y, m, d } = parseKey(k);
  return `${m}月${d}日（${DOW[dowOf(y, m, d)]}）`;
}
export const dowOfKey = (k: string) => { const { y, m, d } = parseKey(k); return dowOf(y, m, d); };
/** k から n 日後（n が負なら前）。 */
export const shiftDay = (k: string, n: number) => daysBefore(k, -n);
/** その月（m は1〜12）のカレンダーに並べる日付。月曜日始まりで、必要な行数（5週または6週）だけ。 */
export function calendarDays(y: number, m: number): string[] {
  const offset = (dowOf(y, m, 1) + 6) % 7, count = Math.ceil((offset + new Date(y, m, 0).getDate()) / 7) * 7;
  return Array.from({ length: count }, (_, i) => { const x = new Date(y, m - 1, 1 - offset + i); return dateKey(x.getFullYear(), x.getMonth() + 1, x.getDate()); });
}
/** カレンダーに点を付ける日（時刻または日付タイトルがある日）。 */
/** カレンダーに予定の点を付ける日か（チェックリストだけの日には付けない）。 */
export const hasSchedule = (data: Data, k: string) => !!data.days[k]?.entries.length || !!data.days[k]?.title.trim();
export const emptyDay = (): Day => ({ title: '', entries: [] });

export function normalizeTime(time: string): string {
  if (!/^(?:[01]?\d|2[0-3]):[0-5]\d$/.test(time)) throw new Error('時刻を正しく入力してください。');
  return time.padStart(5, '0');
}
export function minutesOf(time: string): number { const [h, m] = normalizeTime(time).split(':').map(Number); return h * 60 + m; }
/** 翌日指定の時刻は24時間を足して数える。 */
export const absoluteTime = (e: Pick<Entry, 'time' | 'nextDay'>) => minutesOf(e.time) + (e.nextDay ? 1440 : 0);
export const sortedEntries = (entries: readonly Entry[]) => [...entries].sort((a, b) => absoluteTime(a) - absoluteTime(b));
/** 表示するタイトル：自由入力タイトル＋選択タイトル（スペースを入れずにつなげる）。 */
export const displayTitle = (e: Entry, titles: readonly TitleOption[]) => e.freeTitle + (titles.find(t => t.id === e.titleId)?.name ?? '');
/** タイトル候補の一覧の種類：予定タイトル一覧（titles）と経過時間タイトル一覧（elapsedTitles）。どちらも同じ扱い。 */
export type TitleListKey = 'titles' | 'elapsedTitles';
export const activeTitles = (data: Data, key: TitleListKey = 'titles') => data[key].filter(t => !t.deleted);
/** 経過時間タイトルの表示：自由入力＋選択（スペースを入れずにつなげる。時刻のタイトルと同じ）。 */
export const elapsedDisplay = (e: Entry, elapsedTitles: readonly TitleOption[]) => e.elapsedTitle + (elapsedTitles.find(t => t.id === e.elapsedTitleId)?.name ?? '');
/** 経過時間タイトルがあるか（自由入力か選択のどちらか）。 */
export const hasElapsedTitle = (e: Entry) => !!e.elapsedTitle.trim() || e.elapsedTitleId !== null;

/** その日の日付タイトル・時刻・チェックリストを変える。何もない日になったら記録を消す。 */
export function setDay(data: Data, k: string, patch: Partial<Day>): Data {
  if (!isDateKey(k)) throw new Error('日付が不正です。');
  const day = { ...(data.days[k] ?? emptyDay()), ...patch };
  const days = { ...data.days };
  if (!day.checklist?.length) delete day.checklist;
  if (!day.title && !day.entries.length && !day.checklist) delete days[k]; else days[k] = day;
  return { ...data, days };
}
/** 時刻の追加・変更（予定アプリと同じルール）。経過時間タイトルは区間の開始側の予定に残す。 */
export function upsertEntry(entries: readonly Entry[], titles: readonly TitleOption[], draft: Entry): Entry[] {
  const existing = entries.find(e => e.id === draft.id);
  if (!draft.id.trim()) throw new Error('時刻IDが不正です。');
  const entry = { ...draft, time: normalizeTime(draft.time) };
  if (/[\r\n]/.test(entry.freeTitle)) throw new Error('タイトルを1行で入力してください。');
  const option = titles.find(t => t.id === entry.titleId);
  if (entry.titleId !== null && (!option || option.deleted && existing?.titleId !== option.id)) throw new Error('タイトル候補を選び直してください。');
  if (!entry.freeTitle.trim() && !option) throw new Error('タイトルを入力または選択してください。');
  if (entries.some(e => e.id !== entry.id && absoluteTime(e) === absoluteTime(entry))) throw new Error('同じ時刻が登録されています。');
  const saved = { ...entry, elapsedTitle: existing?.elapsedTitle ?? '', elapsedTitleId: existing?.elapsedTitleId ?? null };
  return existing ? entries.map(e => e.id === saved.id ? saved : e) : [...entries, saved];
}
export function saveEntry(data: Data, k: string, draft: Entry): Data {
  if (Object.entries(data.days).some(([key, day]) => key !== k && day.entries.some(e => e.id === draft.id))) throw new Error('時刻IDが不正です。');
  return setDay(data, k, { entries: upsertEntry(data.days[k]?.entries ?? [], data.titles, draft) });
}
export const removeEntry = (data: Data, k: string, id: string) => setDay(data, k, { entries: (data.days[k]?.entries ?? []).filter(e => e.id !== id) });
/**
 * 時刻の一覧の中の1件の経過時間タイトルを変える（自由入力は前後の空白を除く。両方空ならタイトルなし）。
 * 選択は経過時間タイトルの候補から。削除済みの候補は、すでに選んでいたものだけそのまま残せる。
 */
export function withElapsedTitle(entries: readonly Entry[], elapsedTitles: readonly TitleOption[], id: string, free: string, titleId: string | null): Entry[] {
  const elapsedTitle = free.trim();
  if (/[\r\n]/.test(elapsedTitle)) throw new Error('経過時間タイトルを1行で入力してください。');
  const existing = entries.find(e => e.id === id);
  if (!existing) throw new Error('時刻が見つかりません。');
  const option = elapsedTitles.find(t => t.id === titleId);
  if (titleId !== null && (!option || option.deleted && existing.elapsedTitleId !== titleId)) throw new Error('タイトル候補を選び直してください。');
  return entries.map(e => e.id === id ? { ...e, elapsedTitle, elapsedTitleId: titleId } : e);
}
export const setElapsedTitle = (data: Data, k: string, id: string, free: string, titleId: string | null): Data =>
  setDay(data, k, { entries: withElapsedTitle(data.days[k]?.entries ?? [], data.elapsedTitles, id, free, titleId) });

/* ---------- 経過時間タイトルの自動入力（アプリの決まり。設定画面はない） ---------- */
/** 時刻の表示されるタイトル全体（前後の空白を除く）に当てはまるか：同じ（equals）か、その文字で終わる（endsWith）。 */
type TitleMatch = { equals: string } | { endsWith: string };
export type ElapsedRule = { start: TitleMatch; end: TitleMatch; titleId: string };
/** 上から順に調べ、最初に当てはまったルールの選択肢を入れる。ルールの追加・変更はここだけで行う。 */
export const ELAPSED_RULES: readonly ElapsedRule[] = [
  { start: { equals: '出発' }, end: { equals: '亀崎駅出発' }, titleId: ELAPSED_WALK },
  { start: { endsWith: '駅出発' }, end: { endsWith: '駅到着' }, titleId: ELAPSED_TRAIN },
  { start: { endsWith: '到着' }, end: { endsWith: '集合' }, titleId: ELAPSED_SPARE },
  { start: { equals: '起床' }, end: { equals: '出発' }, titleId: ELAPSED_PREP },
];
const matches = (title: string, m: TitleMatch) => 'equals' in m ? title === m.equals : title.endsWith(m.endsWith);
/** 区間の前後の時刻のタイトルから、自動で入れる経過時間タイトルの選択肢を決める（なければ null）。削除した選択肢のルールは使わない。 */
export function autoElapsedTitleId(start: string, end: string, elapsedTitles: readonly TitleOption[]): string | null {
  const [s, e] = [start.trim(), end.trim()];
  for (const rule of ELAPSED_RULES) {
    if (!matches(s, rule.start) || !matches(e, rule.end)) continue;
    if (elapsedTitles.some(t => t.id === rule.titleId && !t.deleted)) return rule.titleId;
  }
  return null;
}
/**
 * その日の経過時間の行のうち、タイトルが空（自由入力も選択もない）のものに、ルールに当てはまれば選択肢を入れる。
 * 時刻を追加・変更・削除したときだけ呼ぶ。今日より前の日では何もしない。入っているタイトルは変えない。
 */
export function fillElapsedTitles(data: Data, k: string, today: string): Data {
  const entries = data.days[k]?.entries;
  if (k < today || !entries) return data;
  const sorted = sortedEntries(entries), fill = new Map<string, string>();
  sorted.forEach((entry, i) => {
    const next = sorted[i + 1];
    if (!next || hasElapsedTitle(entry)) return;
    const id = autoElapsedTitleId(displayTitle(entry, data.titles), displayTitle(next, data.titles), data.elapsedTitles);
    if (id) fill.set(entry.id, id);
  });
  return fill.size ? setDay(data, k, { entries: entries.map(e => fill.has(e.id) ? { ...e, elapsedTitle: '', elapsedTitleId: fill.get(e.id)! } : e) }) : data;
}

/* ---------- 時刻の自動追加（アプリの決まり。設定画面はない） ---------- */
/** when：きっかけの時刻の表示されるタイトル（ちょうど同じもの）。その minutesBefore 分前に、title の時刻を追加する。 */
export type AutoEntryRule = { when: string; minutesBefore: number; title: string };
/** 自動で追加した時刻も、次のルールのきっかけになる。ルールの追加・変更はここだけで行う。 */
export const AUTO_ENTRY_RULES: readonly AutoEntryRule[] = [
  { when: '亀崎駅出発', minutesBefore: 10, title: '出発' },
  { when: '出発', minutesBefore: 90, title: '起床' },
];
/**
 * 新しく追加した時刻（id）をきっかけに、ルールの時刻を追加する。新しく時刻を追加したときだけ呼ぶ。今日より前の日では何もしない。
 * 同じタイトルの時刻がきっかけより前にあるとき、追加する時刻が埋まっているとき、前の日になるときは追加しない（続くルールも動かない）。
 */
export function addAutoEntries(data: Data, k: string, id: string, today: string): Data {
  let trigger = data.days[k]?.entries.find(e => e.id === id);
  if (k < today || !trigger) return data;
  const used = new Set<AutoEntryRule>(), queue: Entry[] = [trigger]; // 同じルールは1回だけ（終わりなく続かないように）
  while ((trigger = queue.shift())) {
    const title = displayTitle(trigger, data.titles).trim(), from = absoluteTime(trigger);
    for (const rule of AUTO_ENTRY_RULES) {
      if (rule.when !== title || used.has(rule)) continue;
      used.add(rule);
      const at = from - rule.minutesBefore, entries = data.days[k].entries;
      if (at < 0 || entries.some(e => absoluteTime(e) === at || absoluteTime(e) < from && displayTitle(e, data.titles).trim() === rule.title)) continue;
      const option = activeTitles(data).find(t => t.name === rule.title), minutes = at % 1440;
      const added: Entry = {
        id: createId(), time: `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`, nextDay: at >= 1440,
        freeTitle: option ? '' : rule.title, titleId: option?.id ?? null, elapsedTitle: '', elapsedTitleId: null,
      };
      data = saveEntry(data, k, added);
      queue.push(added);
    }
  }
  return data;
}

/** タイトル候補を追加・変更する（同じ名前は登録できない）。key で予定タイトル一覧と経過時間タイトル一覧を選ぶ。 */
export function saveTitle(data: Data, option: TitleOption, key: TitleListKey = 'titles'): Data {
  const name = option.name.trim(), list = data[key];
  if (!name || /[\r\n]/.test(name)) throw new Error('名前を1行で入力してください。');
  if (list.some(o => !o.deleted && o.id !== option.id && o.name === name)) throw new Error('同じ名前が登録されています。');
  const old = list.find(o => o.id === option.id);
  if (old?.deleted) throw new Error('削除済みの候補は編集できません。');
  return { ...data, [key]: old ? list.map(o => o.id === option.id ? { ...option, name } : o) : [...list, { ...option, name }] };
}

/** タイトル候補を削除する（選択肢から消えるが、既存の予定の表示には名前を残す）。 */
export const removeTitle = (data: Data, id: string, key: TitleListKey = 'titles'): Data => ({ ...data, [key]: data[key].map(o => o.id === id ? { ...o, deleted: true as const } : o) });
/** タイトル一覧の並び替え（削除していない候補の新しい並び）。 */
export const orderTitles = (data: Data, active: TitleOption[], key: TitleListKey = 'titles'): Data => ({ ...data, [key]: [...active, ...data[key].filter(o => o.deleted)] });
export function moveById<T extends { id: string }>(items: T[], id: string, targetId: string): T[] {
  const from = items.findIndex(i => i.id === id), to = items.findIndex(i => i.id === targetId);
  if (from < 0 || to < 0 || from === to) return items;
  const next = [...items];
  next.splice(to, 0, next.splice(from, 1)[0]);
  return next;
}

/** その日の時刻をすべて削除する（翌日指定・経過時間タイトルを含む）。日付タイトルとチェックリストは残す。 */
export const clearEntries = (data: Data, k: string) => setDay(data, k, { entries: [] });

/* ---------- 日ごとのチェックリスト（プリセットの編集画面でも同じ操作を使う） ---------- */
export const setCheckText = (items: CheckItem[], id: string, text: string): CheckItem[] => items.map(i => i.id === id ? { ...i, text } : i);
export const toggleCheck = (items: CheckItem[], id: string): CheckItem[] => items.map(i => i.id === id ? { ...i, done: !i.done } : i);
/** 空の項目を足す。after があればそのすぐ下、なければ一番下。 */
export function insertCheck(items: CheckItem[], id: string, after?: string): CheckItem[] {
  const at = items.findIndex(i => i.id === after), next = [...items];
  next.splice(at < 0 ? items.length : at + 1, 0, { id, text: '', done: false });
  return next;
}
/** 項目の入力を確定する（前後の空白を除く）。空なら項目を消す。 */
export const commitCheck = (items: CheckItem[], id: string): CheckItem[] =>
  items.flatMap(i => i.id !== id ? [i] : cleanText(i.text) ? [{ ...i, text: cleanText(i.text) }] : []);
export function changeChecklist(data: Data, k: string, fn: (items: CheckItem[]) => CheckItem[]): Data {
  return setDay(data, k, { checklist: fn(data.days[k]?.checklist ?? []) });
}
/** 前日（keepFrom）より前の日のチェックリストを消す。日付タイトル・時刻は残す。 */
export function dropOldChecklists(data: Data, keepFrom: string): Data {
  return Object.keys(data.days).filter(k => k < keepFrom && data.days[k].checklist).reduce((d, k) => setDay(d, k, { checklist: [] }), data);
}
/** 入力の途中で閉じて残った、文字のない項目を消す（アプリを開いたとき）。 */
export function dropEmptyChecks(data: Data): Data {
  return Object.keys(data.days).filter(k => data.days[k].checklist?.some(i => !i.text.trim()))
    .reduce((d, k) => changeChecklist(d, k, items => items.filter(i => i.text.trim())), data);
}

/* ---------- プリセット（予定アプリと同じ） ---------- */
function presetName(name: string): string {
  const trimmed = name.trim();
  if (!trimmed || /[\r\n]/.test(trimmed)) throw new Error('名前を1行で入力してください。');
  return trimmed;
}
export const findPreset = (data: Data, name: string) => data.presets.find(p => p.name === name.trim());
/** その日の予定からプリセットを作る。同じ名前があれば中身を置き換える（上書きの確認は画面側で行う）。 */
export function savePreset(data: Data, k: string, name: string, id = createId()): Data {
  const entries = sortedEntries(data.days[k]?.entries ?? []).map(({ id: _id, ...rest }) => ({ ...rest }));
  if (!entries.length) throw new Error('この日には予定がありません。');
  const trimmed = presetName(name), existing = data.presets.find(p => p.name === trimmed);
  const preset: Preset = { id: existing?.id ?? id, name: trimmed, entries }, checklist = checkTexts(data.days[k].checklist ?? []);
  if (checklist.length) preset.checklist = checklist;
  return { ...data, presets: existing ? data.presets.map(p => p.id === existing.id ? preset : p) : [...data.presets, preset] };
}
/** チェックリストの項目の文字だけ（文字のないものは除く）。 */
const checkTexts = (items: readonly CheckItem[]) => items.map(i => cleanText(i.text)).filter(Boolean);
/** プリセット編集画面用。画面を開いている間だけ使う ID を付ける。 */
export const presetViewChecklist = (preset: Preset): CheckItem[] => (preset.checklist ?? []).map(text => ({ id: createId(), text, done: false }));
/** 編集後のチェックリストをプリセットに保存する（文字だけ。1つもなければ持たない）。 */
export function setPresetChecklist(data: Data, id: string, items: readonly CheckItem[]): Data {
  const checklist = checkTexts(items);
  return { ...data, presets: data.presets.map(p => {
    if (p.id !== id) return p;
    const { checklist: _old, ...rest } = p;
    return checklist.length ? { ...rest, checklist } : rest;
  }) };
}
export function renamePreset(data: Data, id: string, name: string): Data {
  const trimmed = presetName(name);
  if (!data.presets.some(p => p.id === id)) throw new Error('プリセットが見つかりません。');
  if (data.presets.some(p => p.id !== id && p.name === trimmed)) throw new Error('同じ名前のプリセットがあります。');
  return { ...data, presets: data.presets.map(p => p.id === id ? { ...p, name: trimmed } : p) };
}
/** プリセット編集画面用。保存データには ID がないため、画面を開いている間だけ使う ID を付ける。 */
export const presetViewEntries = (preset: Preset): Entry[] => preset.entries.map(e => ({ ...e, id: createId() }));
export const LAST_PRESET_ENTRY = '最後の時刻は削除できません。プリセットごと削除してください。';
/** 編集後の時刻一覧をプリセットに保存する（ID は保存しない）。最後の1件は消せない。 */
export function setPresetEntries(data: Data, id: string, entries: readonly Entry[]): Data {
  if (!entries.length) throw new Error(LAST_PRESET_ENTRY);
  if (!data.presets.some(p => p.id === id)) throw new Error('プリセットが見つかりません。');
  return { ...data, presets: data.presets.map(p => p.id === id ? { ...p, entries: entries.map(({ id: _id, ...rest }) => ({ ...rest })) } : p) };
}
export const removePreset = (data: Data, id: string): Data => ({ ...data, presets: data.presets.filter(p => p.id !== id) });
/** プリセットをその日に反映する。replace は時刻をすべて置き換え、add は同じ絶対時刻の予定を飛ばして追加する。
 * チェックリストがあれば未チェックで入れる：replace は置き換え、add は今の項目の後ろに足す（同じ文字の項目は足さない）。
 * プリセットにチェックリストがないとき・withChecklist が false のとき（古い日）は、その日のチェックリストを変えない。 */
export function applyPreset(data: Data, k: string, id: string, mode: 'replace' | 'add', withChecklist = true): { data: Data; added: number; skipped: number } {
  const preset = data.presets.find(p => p.id === id);
  if (!preset) throw new Error('プリセットが見つかりません。');
  const current = mode === 'replace' ? [] : data.days[k]?.entries ?? [], taken = new Set(current.map(absoluteTime)), added: Entry[] = [];
  for (const e of preset.entries) {
    if (taken.has(absoluteTime(e))) continue;
    taken.add(absoluteTime(e));
    added.push({ ...e, id: createId() });
  }
  const patch: Partial<Day> = { entries: [...current, ...added] };
  if (withChecklist && preset.checklist?.length) {
    const now = mode === 'replace' ? [] : data.days[k]?.checklist ?? [], texts = new Set(now.map(i => i.text));
    patch.checklist = [...now, ...presetViewChecklist(preset).filter(i => !texts.has(i.text))];
  }
  return { data: setDay(data, k, patch), added: added.length, skipped: preset.entries.length - added.length };
}

/* ---------- AI確認用コピー（予定アプリと同じ文面。日付タイトル・内部IDは含めない） ---------- */
export const AI_REVIEW_REQUEST = `【AIへの最終確認依頼】

以下の予定について、最新の情報をインターネットで調査し、内容に誤りがないか最終確認してください。

特に、電車・バスなどの公共交通機関の時刻表を重点的に確認してください。

### 確認事項

1. 予定の日付と曜日が一致しているか。
2. 電車・バスの出発時刻と到着時刻が正しいか。
3. 予定日に実際に運行される列車・バスか。
4. 平日・土休日・祝日のダイヤが正しく適用されているか。
5. 乗車駅、降車駅、停留所、路線、行き先が正しいか。
6. 乗り換え時間に無理がないか。
7. 駅構内や停留所間の移動時間が考慮されているか。
8. 予定にある移動時間が現実的か。
9. ダイヤ改正、工事、運休、運行変更など、予定に影響する情報がないか。
10. その他の予定についても、時間の矛盾や無理な移動がないか。

### 調査方法

- 最新の情報をインターネットで検索する。
- 鉄道会社・バス会社などの公式サイトを優先する。
- 公式時刻表と、対象の日付に適用される運行カレンダーを確認する。
- 公式情報が確認できない場合は、信頼できる経路検索サービスなども参考にする。
- 情報源のURLを提示する。
- 古い時刻表を現在のものとして扱わない。
- 予定の日時点で適用されるダイヤかどうか確認する。
- 調査時点でまだ発表されていない運行情報は、確認不能と明記する。
- リアルタイム運行状況を確認できない場合は、そのことを明記する。

### 情報不足の場合

駅名、停留所名、路線名、乗車区間など、予定の確認に必要な情報が不足している場合は、推測で確定しないでください。

特定できない情報を明示し、必要に応じて質問してください。

特に、時刻だけから特定の列車やバスを勝手に断定しないでください。

### 回答形式

結果を次の3種類に分類してください。

【確認できた項目】
公式情報などによって確認できた内容。

【修正が必要な項目】
時刻・乗り換え・移動時間などに誤りがある内容。正しい情報と修正案を提示する。

【未確認・情報不足の項目】
情報不足や未発表などの理由で確認できなかった内容。

最後に、予定をそのまま使用できるか、修正が必要か、追加情報が必要かを簡潔にまとめてください。

確認できていない事項を、問題がないと断定しないでください。`;
/** 「2026年12月13日（日）」。withYear が false で今年なら年を省く。 */
export function longDateLabel(k: string, todayYear?: number): string {
  const { y, m, d } = parseKey(k);
  return `${todayYear === y ? '' : `${y}年`}${m}月${d}日（${DOW[dowOf(y, m, d)]}）`;
}
export function buildAiReview(k: string, entries: readonly Entry[], titles: readonly TitleOption[], elapsedTitles: readonly TitleOption[]): string | null {
  if (!entries.length) return null;
  const { y } = parseKey(k), next = shiftDay(k, 1);
  const nextLabel = longDateLabel(next, y);
  const lines = timelineRows(entries).map(row => row.kind === 'time'
    ? `${pointTime(row.entry)}${row.entry.nextDay ? `［${nextLabel}］` : ''}　${displayTitle(row.entry, titles)}`
    : `${elapsedDisplay(row.entry, elapsedTitles)}（${formatElapsed(row.minutes)}）`);
  return `${longDateLabel(k)}\n\n${lines.join('\n')}\n\n---\n\n${AI_REVIEW_REQUEST}`;
}

/* ---------- バックアップ（エクスポート・インポート）。画像は含めない ---------- */
export const BACKUP_FORMAT = 'techo-backup';
export const BACKUP_SCHEMA_VERSION = 1;
export function serializeBackup(data: Data, balance: Balance = emptyBalance(), now = new Date()): string {
  return JSON.stringify({ format: BACKUP_FORMAT, schemaVersion: BACKUP_SCHEMA_VERSION, exportedAt: now.toISOString(), data, balance }, null, 2);
}
export function backupFilename(now = new Date()): string {
  return `techo-backup-${todayKey(now).replaceAll('-', '')}-${pad2(now.getHours())}${pad2(now.getMinutes())}.json`;
}
/** バックアップの JSON を読む。形が違えば、理由を書いた例外を投げる（今のデータは変えない）。 */
export function parseBackup(source: string): { data: Data; balance: Balance } {
  let value: unknown;
  try { value = JSON.parse(source.replace(/^﻿/, '')); } catch { throw new Error('JSON ファイルとして読み込めませんでした。'); }
  if (!isObject(value) || value.format !== BACKUP_FORMAT) throw new Error('手帳のバックアップではありません。');
  if (value.schemaVersion !== BACKUP_SCHEMA_VERSION) throw new Error('対応していないバックアップの版です。');
  // 残高確認がない・版が違う（口座を分けていない）バックアップは、空の残高確認として読み込む
  try { return { data: fillIcMemo(validateData(value.data)), balance: isCurrentBalance(value.balance) ? validateBalance(value.balance) : emptyBalance() }; } catch { throw new Error('バックアップの中身が正しくありません。'); }
}

/** 経過時間の表示：「1時間30分」（0の部分は省略）。 */
export function formatElapsed(min: number): string {
  if (!Number.isInteger(min) || min < 0) throw new Error('経過時間が不正です。');
  const h = Math.floor(min / 60), rest = min % 60;
  return h ? `${h}時間${rest ? `${rest}分` : ''}` : `${rest}分`;
}
export const pointTime = (e: Entry) => `${e.nextDay ? '翌' : ''}${e.time}`;
/** 時刻の行と、隣り合う2つの時刻の間の経過時間の行（最後の時刻の後には作らない）。 */
export type TimelineRow = { kind: 'time'; entry: Entry } | { kind: 'elapsed'; entry: Entry; minutes: number };
export function timelineRows(entries: readonly Entry[]): TimelineRow[] {
  const sorted = sortedEntries(entries);
  return sorted.flatMap((entry, i): TimelineRow[] => {
    const next = sorted[i + 1];
    return [{ kind: 'time', entry }, ...(next ? [{ kind: 'elapsed' as const, entry, minutes: absoluteTime(next) - absoluteTime(entry) }] : [])];
  });
}
/** 今日の画面で「▶」を付ける行（現在時刻にあたる時刻行または経過時間行）。 */
export function currentRow(k: string, entries: readonly Entry[], now: Date): string | undefined {
  if (k !== todayKey(now)) return;
  const cur = now.getHours() * 60 + now.getMinutes(), sorted = sortedEntries(entries);
  const exact = sorted.find(e => absoluteTime(e) === cur);
  if (exact) return `time:${exact.id}`;
  const start = sorted.find((e, i) => sorted[i + 1] && absoluteTime(e) < cur && cur < absoluteTime(sorted[i + 1]));
  return start ? `elapsed:${start.id}` : undefined;
}
/** 「今日の予定」タブで隠す時刻：今日の、直前の時刻（今ちょうどを含む、過ぎた中で一番新しい時刻）より前のもの。 */
export function pastEntries(k: string, entries: readonly Entry[], now: Date): Entry[] {
  if (k !== todayKey(now)) return [];
  const cur = now.getHours() * 60 + now.getMinutes(), latest = Math.max(...entries.map(absoluteTime).filter(t => t <= cur));
  return entries.filter(e => absoluteTime(e) < latest);
}
/** 今日の、今より後の一番近い時刻までの残り（分。分の単位で比べる）。今日でない・もう時刻がないなら null。 */
export function minutesToNext(k: string, entries: readonly Entry[], now: Date): number | null {
  if (k !== todayKey(now)) return null;
  const cur = now.getHours() * 60 + now.getMinutes(), rest = entries.map(e => absoluteTime(e) - cur).filter(n => n > 0);
  return rest.length ? Math.min(...rest) : null;
}

/* ---------- 現金管理 ---------- */
export const monthKeyOf = (date: string) => date.slice(0, 7);
export function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split('-').map(Number), n = y * 12 + (m - 1) + delta;
  return `${Math.floor(n / 12)}-${String(n % 12 + 1).padStart(2, '0')}`;
}
/** 「1,234円」「−1,234円」。 */
export function formatYen(n: number): string {
  return `${n < 0 ? '−' : ''}${String(Math.abs(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',')}円`;
}
/** 金額の入力を読む（全角数字・カンマ・「円」も受け付ける）。読めなければ null。 */
export function parseYen(text: string, allowMinus = false): number | null {
  const t = text.replace(/[０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/[,，\s円]/g, '').replace(/^[−－ー]/, '-');
  if (!(allowMinus ? /^-?\d+$/ : /^\d+$/).test(t)) return null;
  const n = Number(t);
  return Math.abs(n) <= CASH_MAX ? n : null;
}
const signed = (r: CashRecord) => r.kind === 'in' ? r.amount : -r.amount;
/** 日付の古い順（同じ日は記録した順）。 */
export const sortedCash = (records: readonly CashRecord[]) => records.map((r, i) => ({ r, i })).sort((a, b) => a.r.date < b.r.date ? -1 : a.r.date > b.r.date ? 1 : a.i - b.i).map(x => x.r);
/** その月の月初の残高（前月の最後の残高をそのまま引き継ぐ）。 */
export function cashOpening(cash: Cash, month: string): number {
  const from = `${month}-01`;
  return (cash.start ?? 0) + cash.records.reduce((sum, r) => r.date < from ? sum + signed(r) : sum, 0);
}
export type CashMonth = { month: string; opening: number; closing: number; inTotal: number; outTotal: number; records: CashRecord[] };
export function cashMonth(cash: Cash, month: string): CashMonth {
  const records = sortedCash(cash.records.filter(r => monthKeyOf(r.date) === month)), opening = cashOpening(cash, month);
  const total = (kind: CashKind) => records.reduce((sum, r) => r.kind === kind ? sum + r.amount : sum, 0);
  return { month, opening, records, closing: records.reduce((sum, r) => sum + signed(r), opening), inTotal: total('in'), outTotal: total('out') };
}
/** 前月以前の月のうち、記録がある月（新しい月から順）。 */
export function cashPastMonths(cash: Cash, today: string): string[] {
  const month = monthKeyOf(today);
  return [...new Set(cash.records.map(r => monthKeyOf(r.date)).filter(m => m < month))].sort().reverse();
}
/** 現在の残高（最初の残高とすべての記録から計算する）。 */
export const cashBalance = (cash: Cash) => cash.records.reduce((sum, r) => sum + signed(r), cash.start ?? 0);
/** 対象（現金管理か、交通ICのカード）のデータ。'all' は、2枚の最初の残高を足し（ない分は0円。2枚ともなければ null）、記録を PASMO、Suica の順に並べたもの（表示専用）。 */
export function cashOf(data: Data, key: CashScope): Cash {
  if (key === 'cash') return data.cash;
  if (key !== 'all') return data.ic[key];
  const cards = IC_CARDS.map(c => data.ic[c.id]);
  return { start: cards.every(c => c.start === null) ? null : cards.reduce((sum, c) => sum + (c.start ?? 0), 0), records: cards.flatMap(c => c.records) };
}
/** 記録が入っている交通ICのカード（「すべて」の行に名前を出す・修正するとき）。 */
export const icCardOf = (data: Data, record: CashRecord): IcCard => IC_CARDS.find(c => data.ic[c.id].records.includes(record))?.id ?? IC_CARDS[0].id;
/** 現金管理・交通ICのデータを変えるときは必ずここを通す。前と後で現在の残高が違えば、照合を外す。 */
function withCash(data: Data, key: CashKey, change: Pick<Cash, 'start'> | Pick<Cash, 'records'> | Pick<Cash, 'start' | 'records'>): Data {
  const before = cashOf(data, key), cash: Cash = { ...before, ...change };
  if (cashBalance(cash) !== cashBalance(before)) delete cash.checkedAt;
  return key === 'cash' ? { ...data, cash } : { ...data, ic: { ...data.ic, [key]: cash } };
}
/** 残高チェック（現金管理だけ）：照合済みにして日時を記録する。照合済みなら取り消す。 */
export function toggleCashCheck(data: Data, now = Date.now()): Data {
  if (data.cash.start === null) return data;
  const { checkedAt, ...cash } = data.cash;
  return { ...data, cash: checkedAt === undefined ? { ...cash, checkedAt: now } : cash };
}
/** 最初の残高（すべての記録より前の残高）を入れる。変えると、すべての残高が計算し直しになる。 */
export function setCashStart(data: Data, start: number, key: CashKey = 'cash'): Data {
  if (!Number.isSafeInteger(start) || Math.abs(start) > CASH_MAX) throw new Error('金額を正しく入力してください。');
  return withCash(data, key, { start });
}
/** 交通ICの、内容が空の「利用」の記録を「交通費」にする（アプリを開いたとき・インポートしたとき）。なければ同じデータを返す。 */
export function fillIcMemo(data: Data): Data {
  const empty = (r: CashRecord) => r.kind === 'out' && !r.memo.trim();
  if (!IC_CARDS.some(c => data.ic[c.id].records.some(empty))) return data;
  const fill = (cash: Cash): Cash => ({ ...cash, records: cash.records.map(r => empty(r) ? { ...r, memo: IC_DEFAULT_MEMO } : r) });
  return { ...data, ic: { pasmo: fill(data.ic.pasmo), suica: fill(data.ic.suica) } };
}
/** 記録を追加・修正する（同じ ID があれば置き換える）。日付は今日以前ならいつでもよい。交通ICの利用で内容が空なら「交通費」を入れる。 */
export function saveCashRecord(data: Data, record: CashRecord, today: string, key: CashKey = 'cash'): Data {
  const { start, records } = cashOf(data, key);
  if (start === null) throw new Error('先に最初の残高を入力してください。');
  if (!isDateKey(record.date) || record.date > today) throw new Error('日付は今日までの日を選んでください。');
  if (!Number.isSafeInteger(record.amount) || record.amount < 1 || record.amount > CASH_MAX) throw new Error('金額は1円以上で入力してください。');
  const rec = { ...record, memo: record.memo.trim() || (key !== 'cash' && record.kind === 'out' ? IC_DEFAULT_MEMO : '') };
  const exists = records.some(r => r.id === rec.id);
  return withCash(data, key, { records: exists ? records.map(r => r.id === rec.id ? rec : r) : [...records, rec] });
}
export function removeCashRecord(data: Data, id: string, key: CashKey = 'cash'): Data {
  return withCash(data, key, { records: cashOf(data, key).records.filter(r => r.id !== id) });
}
/** 記録を、もう一方の交通ICのカードへ移して保存する（中身も同時に変えられる）。 */
export function moveCashRecord(data: Data, record: CashRecord, today: string, from: CashKey, to: CashKey): Data {
  return saveCashRecord(from === to ? data : removeCashRecord(data, record.id, from), record, today, to);
}
/**
 * パソコンの「新家計簿」で読み込むCSV：交通ICの2枚の「利用」をすべて（チャージは含めない）。列の名前・順番・書き方は新家計簿と合わせているので変えない。
 * 日付の古い順で、同じ日は PASMO、Suica の順（カードの中は追加した順）。先頭に BOM を付け、改行は CRLF。
 */
export function icCsv(data: Data): { text: string; count: number } {
  const rows = IC_CARDS.flatMap(c => data.ic[c.id].records.filter(r => r.kind === 'out')
    .map(r => [r.id, r.date, c.name, r.memo.replace(/[\r\n]+/g, ' ').trim() || IC_DEFAULT_MEMO, String(r.amount)]));
  rows.sort((a, b) => a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0); // 同じ日付は、並べた順のまま
  const line = (cells: string[]) => `${cells.map(v => `"${v.replaceAll('"', '""')}"`).join(',')}\r\n`;
  return { text: `\uFEFF${[['取引ID', '日付', 'カード', '内容', '金額'], ...rows].map(line).join('')}`, count: rows.length };
}
export const icCsvFilename = (now = new Date()) => `shinkakeibo-ic-${todayKey(now).replaceAll('-', '')}.csv`;
/** 「過去のデータを削除」で消える範囲（前月以前の記録がなければ null）。 */
export function cashPastInfo(cash: Cash, today: string): { from: string; to: string; count: number } | null {
  const months = cashPastMonths(cash, today);
  if (!months.length) return null;
  const first = `${monthKeyOf(today)}-01`;
  return { from: months.at(-1)!, to: months[0], count: cash.records.filter(r => r.date < first).length };
}
/** 今月より前の記録をすべて消し、消す前の今月の月初の残高を新しい最初の残高にする（今の残高は変わらない）。'all' は、交通ICの2枚をそれぞれ行う。 */
export function clearCashPast(data: Data, today: string, key: CashScope = 'cash'): Data {
  if (key === 'all') return IC_CARDS.reduce((d, c) => clearCashPast(d, today, c.id), data);
  const month = monthKeyOf(today), first = `${month}-01`, cash = cashOf(data, key);
  if (cash.start === null || !cash.records.some(r => r.date < first)) return data;
  return withCash(data, key, { start: cashOpening(cash, month), records: cash.records.filter(r => r.date >= first) });
}

/* ---------- 残高確認（現金管理とは別の機能。ほかのデータとは別のキーに保存する） ---------- */
// 口座ごとの最初の残高、手動の入出金（口座の間の移動を含む）、定期引き落としの登録。月末の残高は保存せず、そのつど計算する。
// carry（繰越）は「過去のデータを削除」で作る：消した分の口座ごとの金額と、計算を始める月（その月より前の入出金は計算に使わない）。
export type BalanceAccount = { id: string; name: string; start: number };
type BalanceRecordBase = { id: string; date: string; amount: number; item: string };
export type BalanceRecord = BalanceRecordBase & ({ kind: CashKind; account: string } | { kind: 'move'; from: string; to: string }); // account・from（移動元）・to（移動先）は口座の ID
export type BalanceRule = { id: string; account: string; day: number; item: string; amount: number; every: 1 | 2; from: string }; // every：1は毎月、2は隔月。from：開始月（YYYY-MM）
export const BALANCE_VERSION = 2;
export type Balance = { version: typeof BALANCE_VERSION; accounts: BalanceAccount[]; records: BalanceRecord[]; rules: BalanceRule[]; carry: { amounts: Record<string, number>; month: string } | null };
export const emptyBalance = (): Balance => ({ version: BALANCE_VERSION, accounts: [], records: [], rules: [], carry: null });

export const isMonthKey = (value: unknown): value is string => isString(value) && /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
const validAmount = (n: unknown) => Number.isSafeInteger(n) && (n as number) >= 1 && (n as number) <= CASH_MAX;
const validRecord = (r: unknown): r is BalanceRecord => isObject(r) && isString(r.id) && isDateKey(r.date) && validAmount(r.amount) && isString(r.item) &&
  (r.kind === 'move' ? isString(r.from) && isString(r.to) && r.from !== r.to : (r.kind === 'out' || r.kind === 'in') && isString(r.account));
/** 使っている口座が、どれも登録されているか。 */
const knownAccounts = (accounts: readonly BalanceAccount[], x: BalanceRecord | BalanceRule) => ('kind' in x && x.kind === 'move' ? [x.from, x.to] : [x.account]).every(id => accounts.some(a => a.id === id));
const validBalanceRule = (r: unknown): r is BalanceRule => isObject(r) && isString(r.id) && isString(r.account) && Number.isInteger(r.day) && (r.day as number) >= 1 && (r.day as number) <= 31 &&
  isString(r.item) && validAmount(r.amount) && (r.every === 1 || r.every === 2) && isMonthKey(r.from);
/** 残高確認のデータを検証する。形が違えば例外を投げる。 */
export function validateBalance(value: unknown): Balance {
  if (!isObject(value) || value.version !== BALANCE_VERSION || !Array.isArray(value.accounts) || !Array.isArray(value.records) || !Array.isArray(value.rules) ||
    !value.accounts.every(a => isObject(a) && isString(a.id) && isString(a.name) && Number.isSafeInteger(a.start)) ||
    !value.records.every(validRecord) || !value.rules.every(validBalanceRule) ||
    !(value.carry === null || (isObject(value.carry) && isObject(value.carry.amounts) && Object.values(value.carry.amounts).every(Number.isSafeInteger) && isMonthKey(value.carry.month))) ||
    ![...value.records, ...value.rules].every(x => knownAccounts(value.accounts as BalanceAccount[], x))) throw new Error('残高確認のデータの形式が正しくありません。');
  const { version, accounts, records, rules, carry } = value as unknown as Balance;
  return { version, accounts, records, rules, carry };
}
/** 今の版の残高確認のデータか。版 1（口座を分けていない 2026-12-27 までの形）などは、中身を捨てて空から始める（ユーザーの指示）。 */
export const isCurrentBalance = (value: unknown): boolean => isObject(value) && value.version === BALANCE_VERSION;

const monthNumber = (month: string) => Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - 1;
const sum = (list: readonly number[]) => list.reduce((a, b) => a + b, 0);
/** その月の引き落とし日（引き落としがない月は null）。その月にない日は末日にする。 */
export function balanceRuleDate(rule: BalanceRule, month: string): string | null {
  const diff = monthNumber(month) - monthNumber(rule.from);
  if (diff < 0 || diff % rule.every !== 0) return null;
  const last = new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0).getDate();
  return `${month}-${pad2(Math.min(rule.day, last))}`;
}
/** 計算・表示の対象の口座。null は「すべて」。 */
export type BalanceScope = string | null;
/** 最初の残高の合計（繰越は含めない）。口座を渡すと、その口座の最初の残高。 */
export const accountsTotal = (b: Balance, scope: BalanceScope = null) => sum(b.accounts.filter(a => scope === null || a.id === scope).map(a => a.start));
/** 繰越の合計。口座を渡すと、その口座の繰越。 */
export const carryTotal = (b: Balance, scope: BalanceScope = null) => scope === null ? sum(Object.values(b.carry?.amounts ?? {})) : b.carry?.amounts[scope] ?? 0;
/** 入出金が残高に与える増減（出金はマイナス。「すべて」では、移動は合計を変えないので0）。 */
const recordEffect = (r: BalanceRecord, scope: BalanceScope) => r.kind === 'move' ? (scope === null ? 0 : scope === r.to ? r.amount : -r.amount) : r.kind === 'in' ? r.amount : -r.amount;
const scopedRecords = (b: Balance, scope: BalanceScope) => scope === null ? b.records : b.records.filter(r => r.kind === 'move' ? r.from === scope || r.to === scope : r.account === scope);
const scopedRules = (b: Balance, scope: BalanceScope) => scope === null ? b.rules : b.rules.filter(r => r.account === scope);
export type BalanceRow = { key: string; date: string; item: string; amount: number; record?: BalanceRecord; rule?: BalanceRule }; // amount は残高の増減（出金ならマイナス。「すべて」の移動は0）
/** その月の入出金（日付の古い順。同じ日は、手動の入出金、定期引き落としの順）。計算を始める月より前は空。 */
export function balanceRows(b: Balance, month: string, scope: BalanceScope = null): BalanceRow[] {
  if (b.carry && month < b.carry.month) return [];
  const rows: BalanceRow[] = scopedRecords(b, scope).filter(r => monthKeyOf(r.date) === month).map(r => ({ key: `m:${r.id}`, date: r.date, item: r.item, amount: recordEffect(r, scope), record: r }));
  for (const rule of scopedRules(b, scope)) {
    const date = balanceRuleDate(rule, month);
    if (date) rows.push({ key: `r:${rule.id}`, date, item: rule.item, amount: -rule.amount, rule });
  }
  return rows.map((row, i) => ({ row, i })).sort((a, z) => a.row.date < z.row.date ? -1 : a.row.date > z.row.date ? 1 : a.i - z.i).map(x => x.row);
}
export type BalanceGroup = { key: string; date: string; item: string; amount: number; rows: BalanceRow[] };
/**
 * 表示のために、同じ月の同じ名前・同じ種類の手動の出金・入金を1行にまとめる（2件以上のときだけ。データは変えない）。
 * まとめた行は、中の最後の入出金の位置に置く。定期引き落とし・移動・項目が空のものはまとめない。rows は1か月分。
 */
export function groupBalanceRows(rows: readonly BalanceRow[]): (BalanceRow | BalanceGroup)[] {
  const keyOf = (r: BalanceRow) => r.record && r.record.kind !== 'move' && r.item.trim() ? `g:${r.record.kind}:${r.item.trim()}` : '';
  const groups = new Map<string, BalanceRow[]>();
  for (const r of rows) if (keyOf(r)) groups.set(keyOf(r), [...groups.get(keyOf(r)) ?? [], r]);
  return rows.flatMap((r): (BalanceRow | BalanceGroup)[] => {
    const key = keyOf(r), list = groups.get(key) ?? [];
    if (list.length < 2) return [r];
    return list.at(-1) === r ? [{ key, date: r.date, item: r.item.trim(), amount: sum(list.map(x => x.amount)), rows: list }] : [];
  });
}
/** その月末までの引き落としの回数（計算を始める月より前は数えない）。 */
function ruleCount(rule: BalanceRule, month: string, since: string | undefined): number {
  const upTo = (m: number) => { const diff = m - monthNumber(rule.from); return diff < 0 ? 0 : Math.floor(diff / rule.every) + 1; };
  return Math.max(0, upTo(monthNumber(month)) - (since ? upTo(monthNumber(since) - 1) : 0));
}
/** ○月末の残高（「すべて」は全口座の合計）。 */
export function balanceClosing(b: Balance, month: string, scope: BalanceScope = null): number {
  const since = b.carry?.month;
  return accountsTotal(b, scope) + carryTotal(b, scope)
    + sum(scopedRecords(b, scope).filter(r => { const m = monthKeyOf(r.date); return m <= month && (!since || m >= since); }).map(r => recordEffect(r, scope)))
    - sum(scopedRules(b, scope).map(r => r.amount * ruleCount(r, month, since)));
}
/** メイン画面に並べる月：今月から、手動の入出金の最後の日付がある月まで。 */
export function balanceMonths(b: Balance, today: string, scope: BalanceScope = null): string[] {
  const first = monthKeyOf(today), last = scopedRecords(b, scope).reduce((m, r) => monthKeyOf(r.date) > m ? monthKeyOf(r.date) : m, first);
  return Array.from({ length: monthNumber(last) - monthNumber(first) + 1 }, (_, i) => shiftMonth(first, i));
}
/** 今月より前で入出金（手動・定期）がある月（新しい月から順）。計算を始める月より前は含めない。 */
export function balancePastMonths(b: Balance, today: string, scope: BalanceScope = null): string[] {
  const month = monthKeyOf(today), since = b.carry?.month ?? '', months = new Set(scopedRecords(b, scope).map(r => monthKeyOf(r.date)));
  for (const rule of scopedRules(b, scope)) for (let m = rule.from; m < month; m = shiftMonth(m, rule.every)) months.add(m);
  return [...months].filter(m => m < month && m >= since).sort().reverse();
}
/** 「過去のデータを削除」で消える範囲と件数（すべての口座の、前月以前に並んでいる手動と定期の行の数）。なければ null。 */
export function balancePastInfo(b: Balance, today: string): { from: string; to: string; count: number } | null {
  const months = balancePastMonths(b, today);
  return months.length ? { from: months.at(-1)!, to: months[0], count: sum(months.map(m => balanceRows(b, m).length)) } : null;
}
/** すべての口座の今月より前の手動の入出金を消し、その分を口座ごとの繰越にする（どの口座も、今月以降の各月末の残高は変わらない）。定期引き落としの登録は消さない。 */
export function clearBalancePast(b: Balance, today: string): Balance {
  const month = monthKeyOf(today), last = shiftMonth(month, -1);
  if (!balancePastMonths(b, today).length) return b;
  return { ...b, records: b.records.filter(r => monthKeyOf(r.date) >= month), carry: { amounts: Object.fromEntries(b.accounts.map(a => [a.id, balanceClosing(b, last, a.id) - a.start])), month } };
}
const putById = <T extends { id: string }>(list: readonly T[], value: T) => list.some(x => x.id === value.id) ? list.map(x => x.id === value.id ? value : x) : [...list, value];
/** 入力できる日付・開始月の範囲：10年先まで（打ちまちがいで何千か月ものカードが並ばないように）。入出金は、計算を始める月より前には入れられない。 */
export const BALANCE_YEARS = 10;
export function balanceDateRange(b: Balance, today: string): { min?: string; max: string } {
  const max = `${shiftMonth(monthKeyOf(today), BALANCE_YEARS * 12)}-01`;
  return b.carry ? { min: `${b.carry.month}-01`, max } : { max };
}
export function saveBalanceRecord(b: Balance, record: BalanceRecord, today: string): Balance {
  const next = { ...record, item: record.item.trim() }, { min, max } = balanceDateRange(b, today);
  if (next.kind === 'move' && next.from === next.to) throw new Error('移動元と移動先は、別の口座を選んでください。');
  if (!validRecord(next) || !knownAccounts(b.accounts, next) || next.date > max || (min && next.date < min)) throw new Error('日付と金額を正しく入力してください。');
  return { ...b, records: putById(b.records, next) };
}
export const removeBalanceRecord = (b: Balance, id: string): Balance => ({ ...b, records: b.records.filter(r => r.id !== id) });
/** 開始月の範囲（前後10年）。 */
export const balanceFromRange = (today: string) => ({ min: shiftMonth(monthKeyOf(today), -BALANCE_YEARS * 12), max: shiftMonth(monthKeyOf(today), BALANCE_YEARS * 12) });
export function saveBalanceRule(b: Balance, rule: BalanceRule): Balance {
  const next = { ...rule, item: rule.item.trim() };
  if (!validBalanceRule(next) || !knownAccounts(b.accounts, next)) throw new Error('定期引き落としを正しく入力してください。');
  return { ...b, rules: putById(b.rules, next) };
}
export const removeBalanceRule = (b: Balance, id: string): Balance => ({ ...b, rules: b.rules.filter(r => r.id !== id) });
export function saveBalanceAccount(b: Balance, account: BalanceAccount): Balance {
  const next = { ...account, name: account.name.trim() };
  if (!next.name || !Number.isSafeInteger(next.start) || Math.abs(next.start) > CASH_MAX) throw new Error('口座名と残高を正しく入力してください。');
  return { ...b, accounts: putById(b.accounts, next) };
}
/** 入出金・移動・定期引き落としで使われている口座か（使われている口座は削除できない）。 */
export const balanceAccountUsed = (b: Balance, id: string): boolean => scopedRecords(b, id).length > 0 || scopedRules(b, id).length > 0;
export function removeBalanceAccount(b: Balance, id: string): Balance {
  if (balanceAccountUsed(b, id)) throw new Error('この口座を使っている入出金・定期引き落としがあるため削除できません');
  const accounts = b.accounts.filter(a => a.id !== id);
  if (!b.carry) return { ...b, accounts };
  const { [id]: _removed, ...amounts } = b.carry.amounts;
  return { ...b, accounts, carry: { ...b.carry, amounts } };
}

/* ---------- バックアップのお知らせ ---------- */
/** 日曜日に、その週（月曜〜日曜）にまだ書き出していなければ true。last は最後に書き出した日時（なければ undefined）。 */
export function backupDue(now: Date, last: number | undefined): boolean {
  return now.getDay() === 0 && (last === undefined || last < new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6).getTime());
}
/** 利用者が入力したものが何もないか（初期のタイトル候補・タブの並び・開くタブの設定は数えない。ゴミ箱の中身は入力したものに数える）。 */
export function isUntouched(data: Data, balance: Balance): boolean {
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  return !data.tabs.some(isUserTab) && !data.trash.length && !data.daily.items.length && !data.recurring.rules.length && !data.presets.length && !data.countdowns?.length &&
    !Object.values(data.days).some(d => d.title.trim() || d.entries.length || d.checklist?.length) && [data.cash, ...Object.values(data.ic)].every(c => c.start === null && !c.records.length) &&
    !balance.accounts.length && !balance.records.length && !balance.rules.length && !balance.carry &&
    same(data.titles, initialTitles()) && same(data.elapsedTitles, initialElapsedTitles()) && same(data.quota, initialQuota());
}

/* ---------- 残量（モバイル回線・AI など） ---------- */
/** 使用量を入力できる設定がそろっているか。 */
export const quotaReady = (item: QuotaItem): boolean => (item.unit === '%' || item.total !== null) && (item.reset.type === 'month' || item.reset.dow !== null);
const quotaDigits = (step: QuotaStep) => step === 1 ? 0 : step === 0.1 ? 1 : 2;
/** 量の入力を読む（全角の数字・小数点も受け付ける）。入力の単位より細かい数と、読めないものは null（誤差が出ないよう、文字のまま桁を見る）。 */
export function parseQuota(text: string, step: QuotaStep): number | null {
  const m = /^(\d{1,9})(?:\.(\d+))?$/.exec(text.normalize('NFKC').replace(/[,\s]/g, '').replace('。', '.'));
  return m && (m[2] ?? '').replace(/0+$/, '').length <= quotaDigits(step) ? Number(m[0]) : null;
}
/** 今の期間の始まりと終わり（＝次の更新日時）。ちょうど切り替わりの日時は、新しい期間の始まり。曜日が未設定なら null。 */
export function quotaPeriod(reset: QuotaReset, now: Date): { start: Date; end: Date } | null {
  const y = now.getFullYear(), m = now.getMonth();
  if (reset.type === 'month') return { start: new Date(y, m, 1), end: new Date(y, m + 1, 1) };
  if (reset.dow === null) return null;
  const at = (day: number) => new Date(y, m, day, reset.hour);
  let day = now.getDate() - (now.getDay() - reset.dow + 7) % 7;
  if (at(day) > now) day -= 7; // 今日が切り替わりの曜日で、まだその時刻の前
  return { start: at(day), end: at(day + 7) };
}
export type QuotaStatus = {
  state: 'setup' | 'empty' | 'stale' | 'ok'; // 設定が足りない・使用量が未入力・更新日を過ぎた・表示できる
  elapsed: number | null;                    // 今の期間のうち、過ぎた割合（0〜1。設定が足りなければ null）
  used: number | null; perDay: number; over: boolean; // 使った割合（0〜1。表示できるときだけ）、1日あたりの目安、使いすぎか
};
export function quotaStatus(item: QuotaItem, now: Date): QuotaStatus {
  const period = quotaReady(item) ? quotaPeriod(item.reset, now) : null;
  if (!period) return { state: 'setup', elapsed: null, used: null, perDay: 0, over: false };
  const start = period.start.getTime(), end = period.end.getTime(), minute = Math.floor(now.getTime() / 60000) * 60000, total = quotaTotal(item)!;
  const base = { elapsed: Math.max(0, minute - start) / (end - start), used: null, perDay: 0, over: false };
  if (item.used === null || item.at === null) return { ...base, state: 'empty' };
  if (item.at < start) return { ...base, state: 'stale' };
  // 割り算の誤差で境目がずれないよう、量は0.01単位の整数にして、かけ算で比べる（使用量÷全体 と 期間の始まりから入力した日時まで÷期間の長さ）
  const over = Math.round(item.used * 100) * (end - start) > Math.round(total * 100) * (item.at - start);
  // 更新日時まで1日未満なら、1日として計算する
  return { ...base, state: 'ok', used: item.used / total, over, perDay: roundTo(total - item.used, 2) / Math.max(1, (end - minute) / 86_400_000) };
}
/** カードに出す使用量と残り。桁は入力の単位に合わせる（残りは、表示する使用量と足して全体の量になるように計算する）。 */
export function quotaAmounts(item: QuotaItem): { used: string; left: string } {
  const digits = quotaDigits(item.step), used = roundTo(item.used!, digits);
  return { used: used.toFixed(digits) + item.unit, left: roundTo(Math.max(0, quotaTotal(item)! - used), digits).toFixed(digits) + item.unit };
}
export const quotaPerDayText = (n: number, unit: QuotaUnit) => { const digits = unit === 'GB' ? 2 : 1; return `約${roundTo(n, digits).toFixed(digits)}${unit}`; };
/** 使用量を入力する（入力した日時と一緒に、最新の1つだけを持つ）。 */
export function setQuotaUsed(data: Data, id: string, used: number, now = Date.now()): Data {
  return { ...data, quota: data.quota.map(i => {
    if (i.id !== id) return i;
    if (!validQuotaUsed(i, used) || roundTo(used, quotaDigits(i.step)) !== used) throw new Error('使用量が正しくありません。');
    return { ...i, used, at: now };
  }) };
}
/** 項目の設定を追加・変更する（同じ ID があれば置き換え、なければ最後に足す）。今の使用量は引き継ぎ、新しい設定の範囲の外になったら未入力に戻す（入力の単位を変えても、そのまま残す）。 */
export function saveQuotaItem(data: Data, value: Pick<QuotaItem, 'id' | 'name' | 'unit' | 'total' | 'step' | 'reset'>): Data {
  const name = value.name.trim(), total = value.unit === '%' ? null : value.total;
  if (!name) throw new Error('名前を入力してください。');
  if (value.unit === 'GB' && !validQuotaTotal(total)) throw new Error('全体の量を入力してください。');
  if (!validQuotaReset(value.reset) || (value.reset.type === 'week' && value.reset.dow === null)) throw new Error('更新のタイミングを選んでください。');
  if (!QUOTA_STEPS.includes(value.step)) throw new Error('入力の単位を選んでください。');
  const old = data.quota.find(i => i.id === value.id), set = { id: value.id, name, unit: value.unit, total, step: value.step, reset: value.reset };
  const next: QuotaItem = old && validQuotaUsed(set, old.used) ? { ...set, used: old.used, at: old.at } : { ...set, used: null, at: null };
  return { ...data, quota: old ? data.quota.map(i => i === old ? next : i) : [...data.quota, next] };
}
export const removeQuotaItem = (data: Data, id: string): Data => ({ ...data, quota: data.quota.filter(i => i.id !== id) });

/* ---------- カレンダーのカウントダウン ---------- */
/** 作れるカウントダウンの数。 */
export const COUNTDOWN_MAX = 5;
const withCountdowns = (data: Data, list: Countdown[]): Data => { const { countdowns: _old, ...rest } = data; return list.length ? { ...rest, countdowns: list } : rest; };
/** 追加・修正する（同じ ID があれば置き換え、なければ最後に足す）。今日より前の日は設定できない。 */
export function saveCountdown(data: Data, value: Countdown, today: string): Data {
  if (!isDateKey(value.date) || value.date < today) throw new Error('今日以降の日付を選んでください。');
  const list = data.countdowns ?? [], next = { id: value.id, date: value.date, name: value.name.trim() };
  if (list.some(c => c.id === next.id)) return withCountdowns(data, list.map(c => c.id === next.id ? next : c));
  if (list.length >= COUNTDOWN_MAX) throw new Error(`カウントダウンは${COUNTDOWN_MAX}つまでです。`);
  return withCountdowns(data, [...list, next]);
}
export const removeCountdown = (data: Data, id: string): Data => withCountdowns(data, (data.countdowns ?? []).filter(c => c.id !== id));
/** 指定した日を過ぎた（翌日になった）ものを消す。 */
export const dropPastCountdowns = (data: Data, today: string): Data =>
  data.countdowns?.some(c => c.date < today) ? withCountdowns(data, data.countdowns.filter(c => c.date >= today)) : data;
/** 表示する順：日付が近い順。同じ日のものは作った順。過ぎたものは出さない。 */
export const sortedCountdowns = (data: Data, today: string): Countdown[] =>
  (data.countdowns ?? []).filter(c => c.date >= today).sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
/** 指定した日まで、あと何日か（当日は0）。 */
export function daysUntil(date: string, today: string): number {
  const utc = (k: string) => { const { y, m, d } = parseKey(k); return Date.UTC(y, m - 1, d); };
  return Math.round((utc(date) - utc(today)) / 86_400_000);
}
