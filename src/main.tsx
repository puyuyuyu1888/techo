import { createRoot } from 'react-dom/client';
import App from './App';
import './styles.css';

createRoot(document.getElementById('root')!).render(<App />);

// オフラインでも起動できるよう、Service Worker を登録する（公開版・プレビューのみ）。
// 新しい版の確認は自分からは行わない（registration.update() は呼ばない）。
// updateViaCache: 'all'：Chrome が sw.js を自動で確認するときも、ブラウザーの控えを使えるときは使う（通信を減らす）。
if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
  window.addEventListener('load', () => { navigator.serviceWorker.register('./sw.js', { scope: './', updateViaCache: 'all' }).catch(() => {}); });
}
