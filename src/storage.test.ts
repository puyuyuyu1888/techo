import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { emptyBalance, initialData, setActive } from './model';
import { hasImages, loadBackupNotice, saveBackupNotice, addImage, loadBalance, loadData, persistBalance, openAppDatabase, persistData, STORAGE_NAME, type AppDatabase } from './storage';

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

  it('残高確認は別のキーに保存し、ほかのデータを変えない。読めないものは退避する。インポートでは一緒に書き込む', async () => {
    const balance = { ...emptyBalance(), accounts: [{ id: 'a', name: 'A銀行', start: 5 }] }, data = setActive(initialData(), 'daily');
    const idb = opened = await openAppDatabase();
    for (const db of [idb, { mode: 'local', storage: localStorage } as AppDatabase]) {
      expect(await loadBalance(db)).toEqual({ balance: emptyBalance(), quarantined: false });
      await persistData(db, data);
      await persistBalance(db, balance);
      expect(await loadBalance(db)).toEqual({ balance, quarantined: false });
      expect((await loadData(db)).data).toEqual(data);
      await persistData(db, initialData(), emptyBalance());
      expect([(await loadBalance(db)).balance, (await loadData(db)).data]).toEqual([emptyBalance(), initialData()]);
      // 版 1（口座を分けていない形）は、退避も知らせもせずに、空の版 2 にして保存する
      await persistBalance(db, { version: 1, accounts: [{ id: 'a', name: 'A銀行', start: 5 }], records: [], rules: [], carry: null } as never);
      expect(await loadBalance(db)).toEqual({ balance: emptyBalance(), quarantined: false });
      if (db.mode === 'local') expect(JSON.parse(localStorage.getItem('techo-v1:balance')!)).toEqual(emptyBalance());
      expect(Object.keys(localStorage).some(k => k.startsWith('techo-v1:broken:balance:'))).toBe(false);
      await persistBalance(db, { version: 2 } as never);
      expect(await loadBalance(db)).toEqual({ balance: emptyBalance(), quarantined: true });
      expect((await loadData(db)).data).toEqual(initialData());
    }
    expect(Object.keys(localStorage).some(k => k.startsWith('techo-v1:broken:balance:'))).toBe(true);
    await expect(persistBalance({ mode: 'memory' }, balance)).rejects.toThrow('保存できません');
  });

  it('バックアップのお知らせの記録は端末ごとに残し、読めないときは記録なしとして扱う。画像が1枚でもあるかが分かる', async () => {
    localStorage.clear();
    expect(loadBackupNotice()).toEqual({});
    saveBackupNotice({ exportedAt: 5, started: true });
    expect(loadBackupNotice()).toEqual({ exportedAt: 5, started: true });
    for (const bad of ['{', 'null', '{"exportedAt":"x","started":1}']) { localStorage.setItem('techo-v1:backup-notice', bad); expect(loadBackupNotice()).toEqual({}); }
    const db = opened = await openAppDatabase();
    await persistData(db, initialData());
    expect(await hasImages(db)).toBe(false);
    await addImage(db, '2026-12-20', new Blob(['x'], { type: 'image/png' }), 'a');
    expect(await hasImages(db)).toBe(true);
  });

  it('端末に保存できないときは保存エラーにする（黙って無視しない）', async () => {
    await expect(persistData({ mode: 'memory' }, initialData())).rejects.toThrow('保存できません');
  });
});
