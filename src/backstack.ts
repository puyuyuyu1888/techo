// 戻る操作（画面上の戻るボタンと Android の戻る操作）の共通処理（メモアプリの仕組みを引き継ぐ）。
// 開いているシート・確認画面・編集画面などを「層」として積み、戻る操作のたびに一番上を1つ閉じる。
// 何も開いていないときは何もしない（アプリを閉じない）。
import { useEffect, useRef } from 'react';

type Layer = { id: number; onBack: () => void };
const layers: Layer[] = [];
let nextId = 1;
let skipPops = 0;
let armed = false;
let started = false;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach(listener => listener());

/** 何か開いているか（開いている間はタブ切り替えのスワイプをしない）。 */
export const hasLayers = () => layers.length > 0;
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
    if (skipPops > 0) { skipPops--; return; }
    const layer = layers.pop();
    if (layer) { notify(); layer.onBack(); return; }
    arm(); // 何も開いていない：何もせず、履歴を積み直す
  });
}

function open(onBack: () => void): number {
  const id = nextId++;
  layers.push({ id, onBack });
  history.pushState({ techo: 'layer', id }, '');
  notify();
  return id;
}

/** 層を閉じる（戻るボタンなど画面の操作から）。一番上なら履歴を1つ戻し、popstate で閉じる。 */
export function requestBack(): void {
  if (layers.length) history.back();
}

/** 画面の状態が先に閉じた層を、履歴からも取り除く（戻る操作は呼ばない）。 */
function discard(id: number): void {
  const index = layers.findIndex(layer => layer.id === id);
  if (index < 0) return;
  const removed = layers.length - index;
  layers.splice(index);
  skipPops++;
  history.go(-removed);
  notify();
}

/**
 * open が true の間、層を1つ積む。戻る操作で onBack が呼ばれる（呼ばれたら open を false にすること）。
 * open が別の理由で false になったときは、積んだ層を履歴から取り除く。
 */
export function useBackLayer(open_: boolean, onBack: () => void): void {
  const handler = useRef(onBack);
  handler.current = onBack;
  useEffect(() => {
    if (!open_) return;
    let popped = false;
    const id = open(() => { popped = true; handler.current(); });
    return () => { if (!popped) discard(id); };
  }, [open_]);
}
