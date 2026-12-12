// 自動保存（予定アプリの仕組みを引き継ぐ）。
// すべての変更は1つのデータにまとめ、順番に保存する。保存が終わる前にアプリが閉じても失わないよう、
// 未保存の内容を localStorage にも控えておき（回復用の控え）、次に起動したときに戻す。
import { STORAGE_NAME } from './storage';
import { validateData, type Data } from './model';

export const AUTOSAVE_DELAY = 500;
export const DRAFT_KEY = `${STORAGE_NAME}:draft`;

type Options = { save: (data: Data) => Promise<void>; onError: (error: unknown) => void; onSaved?: () => void; key?: string; storage?: () => Storage };

export class Autosave {
  data: Data | null = null;
  private base = '';
  private candidates = new Set<string>();
  private timer: ReturnType<typeof setTimeout> | undefined;
  private revision = 0;
  private scheduled = -1;
  private dirty = false;
  private queue: Promise<void> = Promise.resolve();
  constructor(private options: Options) {}
  private get key(): string { return this.options.key ?? DRAFT_KEY; }
  private storage(): Storage { return this.options.storage ? this.options.storage() : window.localStorage; }

  /** 保存済みのデータで始める。回復用の控えがあり、保存済みのデータより新しければ控えを使う。 */
  initialize(saved: Data): Data {
    this.data = saved; this.base = JSON.stringify(saved);
    let raw: string | null;
    try { raw = this.storage().getItem(this.key); } catch { return saved; }
    if (raw === null) return saved;
    try {
      const journal = JSON.parse(raw);
      if (journal?.version !== 1 || typeof journal.base !== 'string' || !Array.isArray(journal.candidates) || journal.candidates.some((s: unknown) => typeof s !== 'string')) throw new Error();
      const draft = validateData(journal.data);
      if (JSON.stringify(draft) !== this.base && (journal.base === this.base || journal.candidates.includes(this.base))) {
        this.data = draft; this.dirty = true; this.revision++;
      }
    } catch {
      // 読めない控えは消さずに退避する。
      try { this.storage().setItem(`${this.key}:broken:${Date.now()}`, raw); this.storage().removeItem(this.key); } catch { /* 何もしない */ }
    }
    return this.data;
  }

  /** 変更を受け取る。immediate なら今すぐ、そうでなければ少し待ってから保存する（文字入力など）。 */
  update(data: Data, immediate = false): void {
    this.data = data; this.dirty = true; this.revision++; clearTimeout(this.timer);
    if (immediate) void this.flush().catch(() => {});
    else this.timer = setTimeout(() => { void this.flush().catch(() => {}); }, AUTOSAVE_DELAY);
  }

  private checkpoint(): void {
    if (!this.dirty) { this.storage().removeItem(this.key); return; }
    this.storage().setItem(this.key, JSON.stringify({ version: 1, base: this.base, candidates: [...this.candidates], data: this.data }));
  }

  flush(): Promise<void> {
    clearTimeout(this.timer);
    if (!this.data || !this.dirty || this.scheduled === this.revision) return this.queue;
    const snapshot = this.data, revision = this.revision, serialized = JSON.stringify(snapshot);
    this.scheduled = revision; this.candidates.add(serialized);
    try { this.checkpoint(); } catch { /* 本来の保存先への保存は続ける */ }
    this.queue = this.queue.catch(() => {}).then(() => this.options.save(snapshot)).then(() => {
      this.base = serialized; this.candidates.delete(serialized);
      if (revision === this.revision) this.dirty = false;
      try { this.checkpoint(); } catch (error) { if (this.dirty) this.options.onError(error); }
      this.options.onSaved?.();
    }).catch(error => { if (this.scheduled === revision) this.scheduled = -1; this.options.onError(error); throw error; });
    return this.queue;
  }

  /** アプリを閉じる・裏に回るとき。控えを書いてから保存する。 */
  leave(): void {
    if (this.dirty) { try { this.checkpoint(); } catch (error) { this.options.onError(error); } }
    void this.flush().catch(() => {});
  }

  /** インポートなどで、保存し終えたデータに置き換えたとき。未保存の変更と回復用の控えを捨てる。 */
  accept(data: Data): void {
    clearTimeout(this.timer);
    this.data = data; this.base = JSON.stringify(data); this.candidates.clear();
    this.dirty = false; this.revision++; this.scheduled = this.revision;
    try { this.storage().removeItem(this.key); } catch { /* 何もしない */ }
  }

  stop(): void { clearTimeout(this.timer); }
}
