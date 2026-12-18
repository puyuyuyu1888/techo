// 版の表示と「最新版に更新」。更新は、このボタンを押したときだけ行う（spec.md 第17章）。
// ページからは公開場所に通信しない（CSP の connect-src は天気予報の https://api.open-meteo.com だけ）。新しい版の確認とダウンロードは Service Worker に頼む。
import { useEffect, useRef, useState } from 'react';

/** 版（ビルドした日時）。ビルド時に HTML の meta に埋め込む。開発中の画面などでは空。 */
export const appVersion = (): string => document.querySelector<HTMLMetaElement>('meta[name="app-version"]')?.content ?? '';
export const UPDATE_TIMEOUT_MS = 15_000;
/** メニューなどに表示する版（「2026.12.14 17:50」の形）。 */
export const shortVersion = (version: string) => version.slice(0, 16);

// 端末に残す小さな記録（保存データ・バックアップには入れない）。前回開いたときの版と、「最新版に更新」で読み込み直す目印。
const VERSION_KEY = 'techo-v1:app-version', UPDATING_KEY = 'techo-v1:updating';
/**
 * 開いたときに、前回開いたときの版と比べる（端末の中の記録を見るだけで、通信はしない）。
 * 版が変わっていればお知らせの文を返し、記録を今の版にする。初めて開いたときは記録だけする。
 * 記録できない端末では、お知らせを出さないだけでアプリは普通に使える。
 */
export function versionNotice(version: string): string | null {
  if (!version) return null;
  try {
    const storage = window.localStorage, previous = storage.getItem(VERSION_KEY), updating = storage.getItem(UPDATING_KEY) !== null;
    storage.removeItem(UPDATING_KEY);
    if (previous !== version) storage.setItem(VERSION_KEY, version);
    if (!previous || previous === version) return null;
    return `${updating ? '最新版に更新しました' : '新しい版になりました'}（版 ${shortVersion(version)}）`;
  } catch { return null; }
}
function markUpdating(): void {
  try { window.localStorage.setItem(UPDATING_KEY, '1'); } catch { /* 目印を残せなくても更新はする（お知らせが「新しい版になりました」になるだけ） */ }
}
export type UpdateTone = 'ok' | 'muted';

type Answer = { status: 'latest' } | { status: 'ready'; cache: string; version: string } | { status: 'switched' } | { status: 'error' };

/** Service Worker に問い合わせる（MessageChannel で答えを受け取る）。 */
async function ask(message: unknown): Promise<Answer> {
  const registration = await navigator.serviceWorker.getRegistration();
  const worker = navigator.serviceWorker.controller ?? registration?.active;
  if (!worker) throw new Error('Service Worker がありません。');
  const answer = await new Promise<Answer>(resolve => {
    const channel = new MessageChannel();
    channel.port1.onmessage = event => { channel.port1.close(); resolve(event.data as Answer); };
    worker.postMessage(message, [channel.port2]);
  });
  if (answer?.status === 'error') throw new Error('更新できませんでした。');
  return answer;
}

/**
 * メニューの一番下に置く「更新履歴」「最新版に更新」と今の版。onHistory がないときは「更新履歴」を、版が分からない・更新の仕組みが使えないときは「最新版に更新」と版を出さない。結果は onResult でお知らせにする（新しい版のときは読み込み直す）。
 * メニューを閉じたら（active が false）、確認中でも読み込み直さず、結果も知らせない。
 */
export function UpdateFooter({ version, active, onSave, onResult, onHistory }: { version: string; active: boolean; onSave: () => Promise<void>; onResult: (text: string, tone: UpdateTone) => void; onHistory?: () => void }) {
  const [checking, setChecking] = useState(false);
  const run = useRef(0);
  useEffect(() => () => { run.current++; }, []);
  useEffect(() => { if (!active) { run.current++; setChecking(false); } }, [active]);
  const update = async () => {
    const id = ++run.current, finish = (text: string, tone: UpdateTone = 'muted') => { if (run.current === id) { run.current++; setChecking(false); onResult(text, tone); } };
    setChecking(true);
    const timer = window.setTimeout(() => finish('更新を確認できませんでした'), UPDATE_TIMEOUT_MS);
    // 新しい版の確認と、あればファイル一式のダウンロード（すべてそろうまで、今の版は変えない）
    let answer: Answer;
    try { answer = await ask({ type: 'check', version }); } catch { finish('更新を確認できませんでした'); return; } finally { clearTimeout(timer); }
    if (run.current !== id) return;
    if (answer.status !== 'ready') { finish('すでに最新版です', 'ok'); return; }
    // 切り替える前に入力途中の内容を保存する。保存できなければ切り替えない。
    try { await onSave(); } catch { finish('保存できなかったため、更新を中止しました'); return; }
    if (run.current !== id) return;
    try { await ask({ type: 'switch', cache: answer.cache, version: answer.version }); } catch { finish('更新を確認できませんでした'); return; }
    if (run.current === id) { markUpdating(); window.location.reload(); }
  };
  const updatable = !!version && 'serviceWorker' in navigator;
  return <div className="update-footer">
    <div className="update-buttons">
      {onHistory && <button type="button" className="update-button" onClick={onHistory}>更新履歴</button>}
      {updatable && <button type="button" className="update-button" disabled={checking} onClick={() => void update()}>{checking ? '確認中…' : '最新版に更新'}</button>}
    </div>
    {updatable && <span className="update-version">版 {shortVersion(version)}</span>}
    {/* 天気予報のデータの出どころ（Open-Meteo のライセンス CC BY 4.0）。リンクにはしない */}
    <span className="weather-credit">天気データ：Open-Meteo.com（CC BY 4.0）</span>
  </div>;
}
