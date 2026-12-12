// 版の表示と「最新版に更新」（予定アプリの仕組みを引き継ぐ）。
import { useEffect, useRef, useState } from 'react';

/** 版（ビルドした日時）。ビルド時に HTML の meta に埋め込む。開発中の画面などでは空。 */
export const appVersion = (): string => document.querySelector<HTMLMetaElement>('meta[name="app-version"]')?.content ?? '';
export const UPDATE_TIMEOUT_MS = 15_000;

/** Service Worker の更新を確認し、新しい版があれば有効になるまで待って、有効な Service Worker の版を返す。 */
async function activeVersion(): Promise<string> {
  const registration = await navigator.serviceWorker.getRegistration() ?? await navigator.serviceWorker.register('./sw.js', { scope: './' });
  await registration.update();
  const next = registration.installing ?? registration.waiting;
  if (next) await new Promise<void>((resolve, reject) => {
    const check = () => { if (next.state === 'activated') resolve(); else if (next.state === 'redundant') reject(new Error('新しい版を準備できませんでした。')); };
    next.addEventListener('statechange', check); check();
  });
  const worker = registration.active;
  if (!worker) throw new Error('有効な版がありません。');
  return new Promise(resolve => {
    const channel = new MessageChannel();
    channel.port1.onmessage = event => { channel.port1.close(); resolve(String(event.data)); };
    worker.postMessage('version', [channel.port2]);
  });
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
    let latest: string;
    try { latest = await activeVersion(); } catch { finish('更新を確認できませんでした'); return; } finally { clearTimeout(timer); }
    if (run.current !== id) return;
    // 起動時の裏の更新で Service Worker だけ新しくなっている場合も、版の違いで見分ける。
    if (latest === version) { finish('最新版です'); return; }
    try { await onSave(); } catch { finish('保存できなかったため更新を中止しました'); return; }
    if (run.current === id) window.location.reload();
  };
  return <div className="update-footer">
    <div className="update-info"><span className="update-version">版 {version.slice(0, 16)}</span><span className="update-message" role="status">{message}</span></div>
    <button type="button" className="update-button" disabled={checking} onClick={() => void update()}>{checking ? '確認中…' : '最新版に更新'}</button>
  </div>;
}
