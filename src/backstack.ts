// 戻る操作（画面上の戻るボタンと Android の戻る操作）の共通処理（メモアプリの仕組みを引き継ぐ）。
// 開いているシート・確認画面・編集画面などを「層」として積み、戻る操作のたびに一番上を1つ閉じる。
// 何も開いていないときは何もしない（アプリを閉じない）。
import { useEffect, useRef } from 'react';

// soft の層は、戻る操作では閉じるが、「何か開いている」には数えない（タブ切り替えのスワイプなどを止めない）
type Layer = { id: number; onBack: () => void; soft: boolean };
const layers: Layer[] = [];
let nextId = 1;
// 履歴の移動（history.go）は少し後で実行されるため、移動中に積んだり取り除いたりした分はためておき、
// 移動が終わってから順に反映する（同時に閉じて開くと、履歴と層の数がずれて、アプリの外まで戻ってしまうため）。
let inflight = false; // こちらから始めた履歴の移動が終わっていない
let owedBack = 0;     // これから戻る履歴の数
let owedPush = 0;     // これから積む履歴の数（層は積んであるが、履歴にはまだ積んでいない）
let armed = false;
let started = false;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach(listener => listener());

/** 何か開いているか（開いている間はタブ切り替えのスワイプをしない）。 */
export const hasLayers = () => layers.some(layer => !layer.soft);
export function onLayersChange(listener: () => void): () => void { listeners.add(listener); return () => listeners.delete(listener); }

// 戻る操作でアプリを閉じないよう、履歴を常に1つ積んでおく。
// Chrome は操作なしに積んだ履歴を戻る操作で飛ばすことがあるので、最初の操作のときに積む。
function arm(): void { history.pushState({ techo: 'base' }, ''); armed = true; }

export function startBackHandling(): void {
  if (started) return;
  started = true;
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  document.addEventListener('pointerdown', () => { if (!armed) arm(); }, true);
  window.addEventListener('popstate', () => {
    if (inflight) { inflight = false; sync(); return; } // こちらから始めた移動が終わった
    const layer = layers.pop();
    if (layer) { notify(); layer.onBack(); return; }
    arm(); // 何も開いていない：何もせず、履歴を積み直す
  });
}

/** ためておいた分を履歴に反映する（戻る分が先）。 */
function sync(): void {
  if (inflight) return;
  if (owedBack > 0) { inflight = true; const n = owedBack; owedBack = 0; history.go(-n); return; }
  for (; owedPush > 0; owedPush--) history.pushState({ techo: 'layer' }, '');
}

function open(onBack: () => void, soft: boolean): number {
  const id = nextId++;
  layers.push({ id, onBack, soft });
  owedPush++;
  sync();
  notify();
  return id;
}

/** n 個の層を取り除いた分を履歴に反映する（まだ積んでいない分は積まないだけ）。 */
function forget(n: number): void {
  const cancel = Math.min(owedPush, n);
  owedPush -= cancel;
  owedBack += n - cancel;
  sync();
}

/** 層を閉じる（戻るボタンなど画面の操作から）。一番上なら履歴を1つ戻し、popstate で閉じる。 */
export function requestBack(): void {
  if (!layers.length) return;
  if (!inflight && !owedPush && !owedBack) { history.back(); return; }
  // 履歴の移動中：一番上の層をここで閉じる
  const layer = layers.pop()!;
  forget(1);
  notify();
  layer.onBack();
}

/** 画面の状態が先に閉じた層を、履歴からも取り除く（戻る操作は呼ばない）。 */
function discard(id: number): void {
  const index = layers.findIndex(layer => layer.id === id);
  if (index < 0) return;
  const removed = layers.length - index;
  layers.splice(index);
  forget(removed);
  notify();
}

/**
 * open が true の間、層を1つ積む。戻る操作で onBack が呼ばれる（呼ばれたら open を false にすること）。
 * open が別の理由で false になったときは、積んだ層を履歴から取り除く。
 * soft が true の層は、開いている間もタブ切り替えのスワイプなどを止めない。
 */
export function useBackLayer(open_: boolean, onBack: () => void, soft = false): void {
  const handler = useRef(onBack);
  handler.current = onBack;
  useEffect(() => {
    if (!open_) return;
    let popped = false;
    const id = open(() => { popped = true; handler.current(); }, soft);
    return () => { if (!popped) discard(id); };
  }, [open_]);
}
