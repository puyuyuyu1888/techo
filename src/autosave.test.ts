import { afterEach, describe, expect, it, vi } from 'vitest';
import { Autosave, DRAFT_KEY } from './autosave';
import { initialData, setActive, type Data } from './model';

afterEach(() => { localStorage.clear(); vi.useRealTimers(); });

describe('自動保存', () => {
  it('少し待ってからまとめて保存し、保存できたら回復用の控えを消す', async () => {
    vi.useFakeTimers();
    const saved: Data[] = [];
    const saver = new Autosave({ save: async d => { saved.push(d); }, onError: () => {} });
    saver.initialize(initialData());
    saver.update(setActive(initialData(), 'agenda'));
    saver.update(setActive(initialData(), 'daily'));
    expect(saved).toEqual([]);
    await vi.advanceTimersByTimeAsync(600);
    expect(saved.map(d => d.activeId)).toEqual(['daily']);
    expect(localStorage.getItem(DRAFT_KEY)).toBeNull();
  });

  it('保存が終わる前に閉じても、次の起動で控えから戻す', () => {
    const saver = new Autosave({ save: () => new Promise(() => {}), onError: () => {} });
    saver.initialize(initialData());
    saver.update(setActive(initialData(), 'recurring'));
    saver.leave();
    const next = new Autosave({ save: async () => {}, onError: () => {} });
    expect(next.initialize(initialData()).activeId).toBe('recurring');
  });

  it('保存に失敗したら知らせる（黙って無視しない）', async () => {
    const onError = vi.fn();
    const saver = new Autosave({ save: async () => { throw new Error('失敗'); }, onError });
    saver.initialize(initialData());
    saver.update(setActive(initialData(), 'agenda'), true);
    await expect(saver.flush()).rejects.toThrow();
    expect(onError).toHaveBeenCalled();
  });

  it('読めない控えは消さずに退避して、保存済みのデータで始める', () => {
    localStorage.setItem(DRAFT_KEY, '{壊れている');
    const saver = new Autosave({ save: async () => {}, onError: () => {} });
    expect(saver.initialize(initialData())).toEqual(initialData());
    expect(localStorage.getItem(DRAFT_KEY)).toBeNull();
    expect(Object.keys(localStorage).some(k => k.startsWith(`${DRAFT_KEY}:broken:`))).toBe(true);
  });
});
