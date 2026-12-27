// 保存先。IndexedDB（techo-v1）を優先し、使えなければ localStorage の同じ名前、どちらも使えなければメモリだけ。
// 旧アプリの保存名（memo-app-data・hibi-timeline-v2・hibi-schedule など）は使わず、読み書きも削除もしない。
// 将来 Android アプリにするときは、このファイルを差し替える。
import { emptyBalance, initialData, isCurrentBalance, validateBalance, validateData, type Balance, type Data } from './model';

export const STORAGE_NAME = 'techo-v1';
const DATA_KEY = 'data';
const BALANCE_KEY = 'balance'; // 残高確認（ほかのデータとは別のキー。localStorage のときは 'techo-v1:balance'）

export type AppDatabase =
  | { mode: 'indexeddb'; db: IDBDatabase }
  | { mode: 'local'; storage: Storage }
  | { mode: 'memory' };

export type Loaded = { data: Data; quarantined: boolean };

export async function openAppDatabase(): Promise<AppDatabase> {
  try {
    return { mode: 'indexeddb', db: await openIndexedDb() };
  } catch {
    try {
      const storage = window.localStorage, probe = `${STORAGE_NAME}:probe`;
      storage.setItem(probe, '1');
      if (storage.getItem(probe) !== '1') throw new Error('端末に保存できません。');
      storage.removeItem(probe);
      return { mode: 'local', storage };
    } catch {
      return { mode: 'memory' };
    }
  }
}

function openIndexedDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(STORAGE_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore('app');
    request.onsuccess = () => {
      request.result.onversionchange = () => request.result.close();
      resolve(request.result);
    };
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('ほかの画面を閉じて再読み込みしてください。'));
  });
}

function transaction<T>(db: IDBDatabase, mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction('app', mode);
    let request: IDBRequest<T> | void;
    tx.oncomplete = () => resolve(request ? request.result : undefined);
    tx.onerror = () => reject(tx.error ?? new Error('保存に失敗しました。'));
    tx.onabort = () => reject(tx.error ?? new Error('保存を中止しました。'));
    try { request = run(tx.objectStore('app')); } catch (error) { tx.abort(); reject(error); }
  });
}

async function readRaw(db: AppDatabase): Promise<unknown> {
  if (db.mode === 'memory') return undefined;
  if (db.mode === 'local') {
    const saved = db.storage.getItem(STORAGE_NAME);
    return saved === null ? undefined : JSON.parse(saved);
  }
  return transaction(db.db, 'readonly', store => store.get(DATA_KEY));
}

/** 読めないデータは消さずに別の名前で退避し、空のデータから始める。 */
async function quarantine(db: AppDatabase, raw: unknown): Promise<void> {
  const key = `broken:${Date.now()}`;
  if (db.mode === 'indexeddb') await transaction(db.db, 'readwrite', store => { store.put(raw, key); store.delete(DATA_KEY); });
  else if (db.mode === 'local') {
    db.storage.setItem(`${STORAGE_NAME}:${key}`, db.storage.getItem(STORAGE_NAME) ?? '');
    db.storage.removeItem(STORAGE_NAME);
  }
}

export async function loadData(db: AppDatabase): Promise<Loaded> {
  let raw: unknown;
  try { raw = await readRaw(db); } catch (error) {
    // localStorage の中身が JSON として読めないとき
    if (db.mode === 'local' && error instanceof SyntaxError) { await quarantine(db, null); return { data: initialData(), quarantined: true }; }
    throw error;
  }
  if (raw === undefined) return { data: initialData(), quarantined: false };
  try { return { data: validateData(raw), quarantined: false }; } catch {
    await quarantine(db, raw);
    return { data: initialData(), quarantined: true };
  }
}

/** データを保存する。balance を渡すと、残高確認も一緒に1回の書き込みで保存する（インポート。途中で失敗したら何も変えない）。 */
export async function persistData(db: AppDatabase, data: Data, balance?: Balance): Promise<void> {
  if (db.mode === 'memory') throw new Error('このブラウザーでは端末に保存できません。');
  if (db.mode === 'local') {
    const key = `${STORAGE_NAME}:${BALANCE_KEY}`, before = balance && db.storage.getItem(key);
    if (balance) db.storage.setItem(key, JSON.stringify(balance));
    try { db.storage.setItem(STORAGE_NAME, JSON.stringify(data)); } catch (error) {
      if (balance) { if (typeof before === 'string') db.storage.setItem(key, before); else db.storage.removeItem(key); }
      throw error;
    }
    return;
  }
  await transaction(db.db, 'readwrite', store => { store.put(data, DATA_KEY); if (balance) store.put(balance, BALANCE_KEY); });
}

/* ---------- 残高確認 ---------- */
/** 残高確認のデータを読む。ないときは空。版が違うデータ（口座を分けていない版 1）は、中身を捨てて空を保存する。読めないデータは消さずに別の名前で退避し、空から始める。 */
export async function loadBalance(db: AppDatabase): Promise<{ balance: Balance; quarantined: boolean }> {
  if (db.mode === 'memory') return { balance: emptyBalance(), quarantined: false };
  const key = `${STORAGE_NAME}:${BALANCE_KEY}`, broken = `broken:${BALANCE_KEY}:${Date.now()}`;
  const raw = db.mode === 'local' ? db.storage.getItem(key) ?? undefined : await transaction<unknown>(db.db, 'readonly', store => store.get(BALANCE_KEY));
  if (raw === undefined) return { balance: emptyBalance(), quarantined: false };
  try {
    const value: unknown = db.mode === 'local' ? JSON.parse(raw as string) : raw;
    if (isCurrentBalance(value)) return { balance: validateBalance(value), quarantined: false };
  } catch {
    if (db.mode === 'local') { db.storage.setItem(`${STORAGE_NAME}:${broken}`, raw as string); db.storage.removeItem(key); }
    else await transaction(db.db, 'readwrite', store => { store.put(raw, broken); store.delete(BALANCE_KEY); });
    return { balance: emptyBalance(), quarantined: true };
  }
  await persistBalance(db, emptyBalance());
  return { balance: emptyBalance(), quarantined: false };
}
export async function persistBalance(db: AppDatabase, balance: Balance): Promise<void> {
  if (db.mode === 'memory') throw new Error('このブラウザーでは端末に保存できません。');
  if (db.mode === 'local') { db.storage.setItem(`${STORAGE_NAME}:${BALANCE_KEY}`, JSON.stringify(balance)); return; }
  await transaction(db.db, 'readwrite', store => { store.put(balance, BALANCE_KEY); });
}

/* ---------- バックアップのお知らせの記録（端末ごと。予定データとは別で、バックアップには含めない） ---------- */
// exportedAt：最後に書き出した日時。started：「バックアップから戻しますか？」をもう出さない（新しく始めた・読み込んだ）。
// 版の記録（techo-v1:app-version）と同じく、小さい記録なので localStorage に置く。
export type BackupNotice = { exportedAt?: number; started?: true };
const BACKUP_NOTICE_KEY = `${STORAGE_NAME}:backup-notice`;
/** 読めないときは記録なしとして扱う（お知らせがもう一度出るだけのため）。 */
export function loadBackupNotice(): BackupNotice {
  try {
    const value = JSON.parse(window.localStorage.getItem(BACKUP_NOTICE_KEY) ?? '{}');
    return { ...(Number.isFinite(value?.exportedAt) && { exportedAt: value.exportedAt }), ...(value?.started === true && { started: true as const }) };
  } catch { return {}; }
}
export function saveBackupNotice(value: BackupNotice): void { window.localStorage.setItem(BACKUP_NOTICE_KEY, JSON.stringify(value)); }

/* ---------- 日ごとの画像（予定アプリと同じ方法） ----------
 * 予定データ（'data'）とは別のキー（image:<日付>:<ID>）に Blob のまま保存する。バックアップの対象外。
 * IndexedDB が使えない環境では保存できない。title（タイトル）と order（並び順）は省略可能。
 * order のある画像が先、ない画像は追加した順（createdAt）で後ろに並ぶ。 */
export type StoredImage = { id: string; date: string; blob: Blob; createdAt: number; title?: string; order?: number };
export function sortImages<T extends Pick<StoredImage, 'createdAt' | 'order'>>(images: T[]): T[] {
  return [...images].sort((a, b) => {
    const ao = typeof a.order === 'number', bo = typeof b.order === 'number';
    if (ao && bo && a.order !== b.order) return a.order! - b.order!;
    if (ao !== bo) return ao ? -1 : 1;
    return a.createdAt - b.createdAt;
  });
}
const imageKey = (date: string, id: string) => `image:${date}:${id}`;
const imageRange = (date: string) => IDBKeyRange.bound(`image:${date}:`, `image:${date}:￿`);
function imageDb(db: AppDatabase): IDBDatabase {
  if (db.mode !== 'indexeddb') throw new Error('このブラウザーでは画像を保存できません。');
  return db.db;
}
export async function listImages(db: AppDatabase, date: string): Promise<StoredImage[]> {
  if (db.mode !== 'indexeddb') return [];
  const list = await transaction(db.db, 'readonly', store => store.getAll(imageRange(date)));
  return sortImages((list ?? []) as StoredImage[]);
}
/** その日の画像の枚数（画像の中身は読まず、キーの範囲で数える）。画像を保存できない保存場所では0。 */
export async function countImages(db: AppDatabase, date: string): Promise<number> {
  if (db.mode !== 'indexeddb') return 0;
  return (await transaction(db.db, 'readonly', store => store.count(imageRange(date)))) as number;
}
/** どの日かに画像が1枚でもあるか。 */
export async function hasImages(db: AppDatabase): Promise<boolean> {
  if (db.mode !== 'indexeddb') return false;
  return (await transaction(db.db, 'readonly', store => store.count(IDBKeyRange.bound('image:', 'image:\uffff'))) ?? 0) > 0;
}
export async function addImage(db: AppDatabase, date: string, file: Blob, id: string, createdAt = Date.now()): Promise<void> {
  const idb = imageDb(db);
  if (!file.type.startsWith('image/')) throw new Error('画像ファイルを選んでください。');
  const image: StoredImage = { id, date, blob: new Blob([file], { type: file.type }), createdAt };
  await transaction(idb, 'readwrite', store => { store.put(image, imageKey(date, id)); });
}
export async function deleteImage(db: AppDatabase, date: string, id: string): Promise<void> {
  await transaction(imageDb(db), 'readwrite', store => { store.delete(imageKey(date, id)); });
}
/** 読み込んで書き換える処理を1つの処理でまとめて行う（途中で失敗したら何も変えない）。 */
function modifyImages(db: AppDatabase, date: string, change: (images: StoredImage[]) => StoredImage[]): Promise<void> {
  const idb = imageDb(db);
  return new Promise((resolve, reject) => {
    let failure: unknown;
    const tx = idb.transaction('app', 'readwrite'), store = tx.objectStore('app'), request = store.getAll(imageRange(date));
    request.onsuccess = () => {
      try { for (const image of change(request.result as StoredImage[])) store.put(image, imageKey(date, image.id)); }
      catch (error) { failure = error; tx.abort(); }
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(failure ?? tx.error ?? new Error('保存に失敗しました。'));
    tx.onabort = () => reject(failure ?? tx.error ?? new Error('保存を中止しました。'));
  });
}
/** タイトルの変更。前後の空白を取り除き、空欄ならタイトルを消す。 */
export function setImageTitle(db: AppDatabase, date: string, id: string, title: string): Promise<void> {
  const value = title.trim();
  if (/[\r\n]/.test(value)) return Promise.reject(new Error('タイトルを1行で入力してください。'));
  return modifyImages(db, date, images => {
    const image = images.find(i => i.id === id);
    if (!image) throw new Error('画像が見つかりません。');
    const { title: _old, ...rest } = image;
    return [value ? { ...rest, title: value } : rest];
  });
}
/** 並び順の保存。その日の画像すべてに 0 からの order を付け直す。 */
export function setImageOrder(db: AppDatabase, date: string, ids: string[]): Promise<void> {
  return modifyImages(db, date, images => {
    if (images.length !== ids.length || images.some(image => !ids.includes(image.id))) throw new Error('画像が変わりました。開き直してください。');
    return images.map(image => ({ ...image, order: ids.indexOf(image.id) }));
  });
}

/*
 * 古い画像の自動削除（spec.md 第7章・第15章）。前々日以前（keepFrom より前の日付）の画像を、1日1回だけ消す。
 * 画像の中身は読まず、キー（image:<日付>:<ID>）の範囲で消す。最後に消した日は、同じ保存場所の別のキーに記録する
 * （端末ごとの記録。予定データ 'data' とは別なので、バックアップには含まれない）。消すのと記録は1回の書き込みで行い、
 * 失敗したら記録も残らない（次に開いたときにもう一度試す）。
 */
const IMAGE_CLEANUP_KEY = 'cleanup:images';
/** 今日まだ行っていなければ、keepFrom より前の日付の画像を消して true を返す。行わなかったら false。 */
export function cleanupOldImages(db: AppDatabase, today: string, keepFrom: string): Promise<boolean> {
  if (db.mode !== 'indexeddb') return Promise.resolve(false); // 画像は IndexedDB にだけ保存する
  return new Promise((resolve, reject) => {
    const tx = db.db.transaction('app', 'readwrite'), store = tx.objectStore('app');
    let cleaned = false;
    const last = store.get(IMAGE_CLEANUP_KEY);
    last.onsuccess = () => {
      if (last.result === today) return;
      // 'image:' 以上、'image:<keepFrom>' 未満＝keepFrom より前の日付の画像（keepFrom の日の画像は 'image:<keepFrom>:…' で範囲外）
      store.delete(IDBKeyRange.bound('image:', `image:${keepFrom}`, false, true));
      store.put(today, IMAGE_CLEANUP_KEY);
      cleaned = true;
    };
    tx.oncomplete = () => resolve(cleaned);
    tx.onerror = () => reject(tx.error ?? new Error('画像を削除できませんでした。'));
    tx.onabort = () => reject(tx.error ?? new Error('画像の削除を中止しました。'));
  });
}

/*
 * 古いチェックリストの自動削除を最後に行った日（端末ごとの記録。バックアップには含まれない）。
 * チェックリストは予定データの中にあるので、消すのはふつうの保存で行い、保存に成功してから今日の日付を記録する。
 */
const CHECKLIST_CLEANUP_KEY = 'cleanup:checklists';
export async function checklistCleanupDue(db: AppDatabase, today: string): Promise<boolean> {
  if (db.mode === 'memory') return false;
  const last = db.mode === 'local' ? db.storage.getItem(`${STORAGE_NAME}:${CHECKLIST_CLEANUP_KEY}`) : await transaction<unknown>(db.db, 'readonly', store => store.get(CHECKLIST_CLEANUP_KEY));
  return last !== today;
}
export async function recordChecklistCleanup(db: AppDatabase, today: string): Promise<void> {
  if (db.mode === 'local') db.storage.setItem(`${STORAGE_NAME}:${CHECKLIST_CLEANUP_KEY}`, today);
  else if (db.mode === 'indexeddb') await transaction(db.db, 'readwrite', store => { store.put(today, CHECKLIST_CLEANUP_KEY); });
}

/** 端末の空き容量が少なくなっても消されにくいように、ブラウザーに保存の継続を頼む（失敗しても何もしない）。 */
export function requestPersistence(): void {
  const storage = navigator.storage;
  if (!storage?.persist) return;
  storage.persisted().then(persisted => { if (!persisted) return storage.persist(); }).catch(() => {});
}

/*
 * 天気予報の記録（最後に取得した予報と取得した日時）。予定データ 'data' とは別のキーに保存するので、
 * バックアップ（エクスポート・インポート）には含まれない。localStorage のときは 'techo-v1:weather'。
 */
const WEATHER_KEY = 'weather';
let memoryWeather: unknown;
export async function loadWeather(db: AppDatabase): Promise<unknown> {
  if (db.mode === 'memory') return memoryWeather;
  if (db.mode === 'local') {
    const saved = db.storage.getItem(`${STORAGE_NAME}:${WEATHER_KEY}`);
    return saved === null ? undefined : JSON.parse(saved);
  }
  return transaction(db.db, 'readonly', store => store.get(WEATHER_KEY));
}
export async function saveWeather(db: AppDatabase, value: unknown): Promise<void> {
  if (db.mode === 'memory') { memoryWeather = value; return; }
  if (db.mode === 'local') { db.storage.setItem(`${STORAGE_NAME}:${WEATHER_KEY}`, JSON.stringify(value)); return; }
  await transaction(db.db, 'readwrite', store => store.put(value, WEATHER_KEY));
}
