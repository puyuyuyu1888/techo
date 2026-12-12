// 保存先。IndexedDB（techo-v1）を優先し、使えなければ localStorage の同じ名前、どちらも使えなければメモリだけ。
// 旧アプリの保存名（memo-app-data・hibi-timeline-v2・hibi-schedule など）は使わず、読み書きも削除もしない。
// 将来 Android アプリにするときは、このファイルを差し替える。
import { initialData, validateData, type Data } from './model';

export const STORAGE_NAME = 'techo-v1';
const DATA_KEY = 'data';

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

export async function persistData(db: AppDatabase, data: Data): Promise<void> {
  if (db.mode === 'memory') throw new Error('このブラウザーでは端末に保存できません。');
  if (db.mode === 'local') { db.storage.setItem(STORAGE_NAME, JSON.stringify(data)); return; }
  await transaction(db.db, 'readwrite', store => { store.put(data, DATA_KEY); });
}

/** 端末の空き容量が少なくなっても消されにくいように、ブラウザーに保存の継続を頼む（失敗しても何もしない）。 */
export function requestPersistence(): void {
  const storage = navigator.storage;
  if (!storage?.persist) return;
  storage.persisted().then(persisted => { if (!persisted) return storage.persist(); }).catch(() => {});
}
