// 版の表示と「最新版に更新」。更新は、このボタンを押したときだけ行う（spec.md 第17章）。
// ページからはネットワークに通信しない（CSP の connect-src 'none'）。新しい版の確認とダウンロードは Service Worker に頼む。
import { useEffect, useRef, useState } from 'react';

/** 版（ビルドした日時）。ビルド時に HTML の meta に埋め込む。開発中の画面などでは空。 */
export const appVersion = (): string => document.querySelector<HTMLMetaElement>('meta[name="app-version"]')?.content ?? '';
export const UPDATE_TIMEOUT_MS = 15_000;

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

/** メニューの一番下に置く「最新版に更新」と今の版。メニューを閉じたら、確認中でも読み込み直さない。 */
export function UpdateFooter({ version, onSave }: { version: string; onSave: () => Promise<void> }) {
  const [checking, setChecking] = useState(false), [message, setMessage] = useState('');
  const run = useRef(0);
  useEffect(() => () => { run.current++; }, []);
  const update = async () => {
    const id = ++run.current, finish = (text: string) => { if (run.current === id) { run.current++; setChecking(false); setMessage(text); } };
    setChecking(true); setMessage('');
    const timer = window.setTimeout(() => finish('更新を確認できませんでした'), UPDATE_TIMEOUT_MS);
    // 新しい版の確認と、あればファイル一式のダウンロード（すべてそろうまで、今の版は変えない）
    let answer: Answer;
    try { answer = await ask({ type: 'check', version }); } catch { finish('更新を確認できませんでした'); return; } finally { clearTimeout(timer); }
    if (run.current !== id) return;
    if (answer.status !== 'ready') { finish('最新版です'); return; }
    // 切り替える前に入力途中の内容を保存する。保存できなければ切り替えない。
    try { await onSave(); } catch { finish('保存できなかったため更新を中止しました'); return; }
    if (run.current !== id) return;
    try { await ask({ type: 'switch', cache: answer.cache, version: answer.version }); } catch { finish('更新を確認できませんでした'); return; }
    if (run.current === id) window.location.reload();
  };
  return <div className="update-footer">
    <div className="update-info"><span className="update-version">版 {version.slice(0, 16)}</span><span className="update-message" role="status">{message}</span></div>
    <button type="button" className="update-button" disabled={checking} onClick={() => void update()}>{checking ? '確認中…' : '最新版に更新'}</button>
  </div>;
}
