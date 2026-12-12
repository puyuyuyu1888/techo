import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { initialData, setActive } from './model';
import { loadData, openAppDatabase, persistData, STORAGE_NAME, type AppDatabase } from './storage';

let opened: AppDatabase | null = null;
afterEach(async () => {
  if (opened?.mode === 'indexeddb') opened.db.close();
  opened = null;
  await new Promise<void>(resolve => { const r = indexedDB.deleteDatabase(STORAGE_NAME); r.onsuccess = r.onerror = () => resolve(); });
  localStorage.clear();
});

describe('保存', () => {
  it('新アプリ専用の名前（techo-v1）の IndexedDB に保存し、読み戻せる', async () => {
    const db = opened = await openAppDatabase();
    expect(db.mode).toBe('indexeddb');
    expect(await loadData(db)).toEqual({ data: initialData(), quarantined: false });
    const next = setActive(initialData(), 'daily');
    await persistData(db, next);
    expect((await loadData(db)).data).toEqual(next);
    expect(STORAGE_NAME).toBe('techo-v1');
  });

  it('読めないデータは消さずに退避し、空の状態から始める', async () => {
    const db = opened = await openAppDatabase();
    if (db.mode !== 'indexeddb') throw new Error();
    const broken = { version: 99, something: 'old' };
    await new Promise<void>((resolve, reject) => { const tx = db.db.transaction('app', 'readwrite'); tx.objectStore('app').put(broken, 'data'); tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); });
    expect(await loadData(db)).toEqual({ data: initialData(), quarantined: true });
    const kept = await new Promise<unknown[]>((resolve, reject) => { const tx = db.db.transaction('app', 'readonly'); const r = tx.objectStore('app').getAll(); tx.oncomplete = () => resolve(r.result); tx.onerror = () => reject(tx.error); });
    expect(kept).toEqual([broken]);
  });

  it('旧アプリの保存名には触らない', async () => {
    localStorage.setItem('memo-app-data', 'memo');
    localStorage.setItem('hibi-schedule', 'schedule');
    const db = opened = await openAppDatabase();
    await persistData(db, initialData());
    expect(localStorage.getItem('memo-app-data')).toBe('memo');
    expect(localStorage.getItem('hibi-schedule')).toBe('schedule');
    const names = (await indexedDB.databases()).map(d => d.name);
    expect(names).toEqual(['techo-v1']);
  });

  it('localStorage しか使えないときは同じ名前で保存し、壊れた中身は退避する', async () => {
    const db: AppDatabase = { mode: 'local', storage: localStorage };
    await persistData(db, setActive(initialData(), 'agenda'));
    expect(JSON.parse(localStorage.getItem('techo-v1')!).activeId).toBe('agenda');
    localStorage.setItem('techo-v1', '{壊れている');
    expect(await loadData(db)).toEqual({ data: initialData(), quarantined: true });
    expect(Object.keys(localStorage).some(k => k.startsWith('techo-v1:broken:'))).toBe(true);
  });

  it('端末に保存できないときは保存エラーにする（黙って無視しない）', async () => {
    await expect(persistData({ mode: 'memory' }, initialData())).rejects.toThrow('保存できません');
  });
});
