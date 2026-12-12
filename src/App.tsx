import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import {
  addItem, canIndent, clearDone, commitItem, createId, createUserTab, deleteItem, deleteTab, doneCount, findItem, indentItem, insertAfter,
  isUserTab, moveChild, moveParent, moveTab, neighborTab, outdentItem, pendingCount, purgeTrash, renameTab, restoreTab, setActive, setItemText,
  tabTitle, toggleItem, updateUserTab, TRASH_TTL, TYPE_LABEL,
  type Data, type ListChild, type ListTab, type MemoTab, type Tab, type TrashEntry, type UserTab, type UserTabType,
} from './model';
import { loadData, openAppDatabase, persistData, requestPersistence, type AppDatabase } from './storage';
import { Autosave } from './autosave';
import { hasLayers, requestBack, startBackHandling, useBackLayer } from './backstack';
import { appVersion, UpdateFooter } from './update';

const SLIDE_MS = 250;
const SLIDE_EASE = 'cubic-bezier(.2, .8, .2, 1)';
const EDGE = 24;          // 画面の左右の端（px）から始めた操作は扱わない（Android の戻る操作と区別）
const SLOP = 10;          // これより小さい動きは、まだ向きを決めない
const LONG_PRESS_MS = 450;
const CHECK_MS = 220;     // ○ を押したとき、チェックを見せてから移動するまでの時間
const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

/* ---------- アイコン ---------- */
const ICON = {
  more: 'M12 8c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2zm0 2c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm0 6c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2z',
  add: 'M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z',
  reorder: 'M3 15h18v-2H3v2zm0 4h18v-2H3v2zm0-8h18V9H3v2zm0-6v2h18V5H3z',
  close: 'M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z',
  trash: 'M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM8 9h8v10H8V9zm7.5-5l-1-1h-5l-1 1H5v2h14V4z',
  chevron: 'M16.59 8.59L12 13.17 7.41 8.59 6 10l6 6 6-6z',
  check: 'M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z',
  handle: 'M4 9h16V7H4v2zm0 4h16v-2H4v2zm0 4h16v-2H4v2z',
  memo: 'M3 18h12v-2H3v2zM3 6v2h18V6H3zm0 7h18v-2H3v2z',
  list: 'M22 7h-9v2h9V7zm0 8h-9v2h9v-2zM5.54 11L2 7.46l1.41-1.41 2.12 2.12 4.24-4.24 1.41 1.41L5.54 11zm0 8L2 15.46l1.41-1.41 2.12 2.12 4.24-4.24 1.41 1.41L5.54 19z',
  calendar: 'M20 3h-1V1h-2v2H7V1H5v2H4c-1.1 0-2 .9-2 2v16c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm0 18H4V8h16v13z',
  agenda: 'M3 14h4v-4H3v4zm0 5h4v-4H3v4zM3 9h4V5H3v4zm5 5h13v-4H8v4zm0 5h13v-4H8v4zM8 5v4h13V5H8z',
  daily: 'M17 7H7c-2.76 0-5 2.24-5 5s2.24 5 5 5h10c2.76 0 5-2.24 5-5s-2.24-5-5-5zm0 8c-1.66 0-3-1.34-3-3s1.34-3 3-3 3 1.34 3 3-1.34 3-3 3z',
  recurring: 'M7 7h10v3l4-4-4-4v3H5v6h2V7zm10 10H7v-3l-4 4 4 4v-3h12v-6h-2v4z',
} as const;
type IconName = keyof typeof ICON;
function Icon({ name, size = 24 }: { name: IconName; size?: number }) {
  return <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true"><path fill="currentColor" d={ICON[name]} /></svg>;
}

const errorText = (error: unknown) => (error as DOMException)?.name === 'QuotaExceededError' ? '保存容量が不足しています。入力内容は保持しています。' : '保存できませんでした。入力内容は保持しています。';
const vibrate = (ms: number) => { try { navigator.vibrate?.(ms); } catch { /* 何もしない */ } };
const blurActive = () => (document.activeElement as HTMLElement | null)?.blur?.();

/* ---------- 入力欄 ---------- */
/** 入力した行数に合わせて高さを伸ばす（画面のスクロール位置は変えない）。 */
function autoGrow(ta: HTMLTextAreaElement) {
  const y = window.scrollY;
  ta.style.height = 'auto';
  ta.style.height = `${ta.scrollHeight}px`;
  if (window.scrollY !== y) window.scrollTo(0, y);
}
function caretToEnd(ta: HTMLTextAreaElement) {
  const n = ta.value.length;
  try { ta.setSelectionRange(n, n); } catch { /* 何もしない */ }
}
/**
 * 改行（Enter）の検出（メモアプリと同じ）。keydown は使わず beforeinput / input で判定する。
 * IME の変換確定は改行を入れないので、ここでは反応しない。貼り付けた改行は空白にする。
 */
function listenEnter(ta: HTMLTextAreaElement, cb: () => void): () => void {
  const before = (e: InputEvent) => {
    if ((e.inputType === 'insertLineBreak' || e.inputType === 'insertParagraph') && e.cancelable) { e.preventDefault(); cb(); }
  };
  const input = (e: Event) => {
    if (!/[\r\n]/.test(ta.value)) return;
    const type = (e as InputEvent).inputType;
    const pasted = type === 'insertFromPaste' || type === 'insertFromDrop';
    const pos = ta.selectionStart;
    const head = ta.value.slice(0, pos).replace(/[\r\n]+/g, pasted ? ' ' : '');
    ta.value = head + ta.value.slice(pos).replace(/[\r\n]+/g, pasted ? ' ' : '');
    try { ta.setSelectionRange(head.length, head.length); } catch { /* 何もしない */ }
    if (!pasted) cb();
  };
  ta.addEventListener('beforeinput', before);
  ta.addEventListener('input', input);
  return () => { ta.removeEventListener('beforeinput', before); ta.removeEventListener('input', input); };
}

/** 1行の入力欄（タイトル・リストの項目）。表示と同時にフォーカスする。改行で onEnter、フォーカスが外れたら onDone。 */
function EditBox({ className, value, label, enterKeyHint, selectAll = false, onText, onEnter, onDone }: {
  className: string; value: string; label: string; enterKeyHint: 'done' | 'next'; selectAll?: boolean;
  onText?: (text: string) => void; onEnter: (ta: HTMLTextAreaElement) => void; onDone: (text: string) => void;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const cb = useRef({ onText, onEnter, onDone });
  cb.current = { onText, onEnter, onDone };
  useLayoutEffect(() => {
    const ta = ref.current!;
    autoGrow(ta);
    ta.focus();
    if (selectAll) ta.select(); else caretToEnd(ta);
    return listenEnter(ta, () => cb.current.onEnter(ta));
  }, []);
  return <textarea ref={ref} className={className} rows={1} enterKeyHint={enterKeyHint} aria-label={label} defaultValue={value}
    onInput={e => { autoGrow(e.currentTarget); cb.current.onText?.(e.currentTarget.value); }}
    onBlur={e => cb.current.onDone(e.currentTarget.value)} />;
}

/* ---------- タップ・長押し・ドラッグの共通処理（メモアプリの仕組みを引き継ぐ） ---------- */
let suppressNextClick = false;  // スワイプ・長押しのあとの click は使わない
let typingAtDown = false;       // 指を置いたときに入力中だったか
type Sorter = { move: (clientY: number) => void; end: () => void };
type Press = { pid: number; row: HTMLElement; x0: number; y0: number; x: number; y: number; mode: 'pending' | 'drag' | 'menu'; timer: number; sorter?: Sorter };
let press: Press | null = null;
let gesturesInstalled = false;

function installGestures() {
  if (gesturesInstalled) return;
  gesturesInstalled = true;
  // 入力中に入力欄の外を押したとき：フォーカスを今は動かさない（キーボードを閉じない）。
  // 押した操作は click で行う。data-keep の操作は、キーボードを閉じずに次の入力欄へ移る。
  // それ以外は、先に入力を確定・保存してキーボードを閉じてから行う。
  document.addEventListener('pointerdown', e => {
    suppressNextClick = false;
    typingAtDown = false;
    const a = document.activeElement as HTMLElement | null, target = e.target as Element;
    if (!a || a.tagName !== 'TEXTAREA' || a.contains(target)) return;
    typingAtDown = true;
    if (target.closest?.('textarea, input')) return; // 別の入力欄はブラウザーに任せる
    e.preventDefault();
  }, true);
  document.addEventListener('click', e => {
    if (suppressNextClick) { suppressNextClick = false; e.preventDefault(); e.stopPropagation(); return; }
    const a = document.activeElement as HTMLElement | null, target = e.target as Element;
    if (typingAtDown && a && a.tagName === 'TEXTAREA' && !a.contains(target) && !target.closest?.('[data-keep], textarea, input')) a.blur();
  }, true);
  document.addEventListener('pointermove', e => {
    if (!press || e.pointerId !== press.pid) return;
    press.x = e.clientX; press.y = e.clientY;
    if (press.mode === 'pending') {
      if (Math.hypot(press.x - press.x0, press.y - press.y0) >= SLOP) { clearTimeout(press.timer); press = null; }
      return;
    }
    if (press.mode === 'drag') press.sorter!.move(press.y);
  });
  const end = (e: PointerEvent) => {
    if (!press || e.pointerId !== press.pid) return;
    clearTimeout(press.timer);
    if (press.mode === 'drag') { press.sorter!.end(); suppressNextClick = true; }
    else if (press.mode === 'menu') suppressNextClick = true;
    press = null;
  };
  document.addEventListener('pointerup', end);
  document.addEventListener('pointercancel', end);
  // ドラッグ中はページのスクロールを止める
  document.addEventListener('touchmove', e => { if (press?.mode === 'drag') e.preventDefault(); }, { passive: false });
}

/**
 * 長押しを始める。指を動かさずに一定時間たつと onLong を呼ぶ。
 * onLong は、並び替えなら Sorter、メニューを出したなら 'menu'、何もしないなら null を返す。
 */
function startPress(e: ReactPointerEvent, row: HTMLElement, onLong: (y: number) => Sorter | 'menu' | null) {
  if ((e.pointerType === 'mouse' && e.button !== 0) || press) return;
  const p: Press = { pid: e.pointerId, row, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, mode: 'pending', timer: 0 };
  press = p;
  p.timer = window.setTimeout(() => {
    if (press !== p || p.mode !== 'pending') return;
    const a = document.activeElement as HTMLElement | null;
    if (a && a.tagName === 'TEXTAREA') flushSync(() => a.blur()); // 入力を確定・保存してキーボードを閉じる
    if (!p.row.isConnected) { press = null; return; }              // 確定で行が消えた（空の項目）
    const result = onLong(p.y);
    if (!result) { press = null; return; }
    if (result === 'menu') { p.mode = 'menu'; vibrate(12); }
    else { p.sorter = result; p.mode = 'drag'; vibrate(18); }
  }, LONG_PRESS_MS);
}

/** 並び替えの共通処理（メモアプリと同じ）。groups は「一緒に動く行のまとまり」。scroller が null ならページ全体をスクロールする。 */
function createSorter({ groups, index, clientY, scroller, edges, onDrop }: {
  groups: HTMLElement[][]; index: number; clientY: number; scroller: HTMLElement | null;
  edges: () => { top: number; bottom: number }; onDrop: (from: number, to: number) => void;
}): Sorter {
  const getScroll = () => (scroller ? scroller.scrollTop : window.scrollY);
  const scrollBy = (d: number) => { if (scroller) scroller.scrollTop += d; else window.scrollBy(0, d); };
  const s0 = getScroll();
  const units = groups.map(els => {
    const a = els[0].getBoundingClientRect(), b = els[els.length - 1].getBoundingClientRect();
    return { els, top: a.top + s0, h: b.bottom - a.top };
  });
  const me = units[index], H = me.h, last = units[units.length - 1];
  const minDy = units[0].top - me.top, maxDy = last.top + last.h - (me.top + H);
  for (const u of units) for (const el of u.els) {
    el.style.transition = u === me ? 'none' : 'transform .15s ease';
    if (u === me) el.classList.add('lifted');
  }
  let y = clientY, target = index, raf = 0;
  const y0 = clientY;
  const update = () => {
    const dy = Math.max(minDy, Math.min(maxDy, (y - y0) + (getScroll() - s0)));
    for (const el of me.els) el.style.transform = `translateY(${dy}px)`;
    const top = me.top + dy, bottom = top + H;
    let k = index;
    for (let j = index + 1; j < units.length; j++) if (bottom > units[j].top + units[j].h / 2) k = j;
    for (let j = index - 1; j >= 0; j--) if (top < units[j].top + units[j].h / 2) k = j;
    target = k;
    units.forEach((u, j) => {
      if (u === me) return;
      const off = j > index && j <= k ? -H : j < index && j >= k ? H : 0;
      for (const el of u.els) el.style.transform = off ? `translateY(${off}px)` : '';
    });
  };
  // 上下の端に近づいたら自動でスクロールする
  const loop = () => {
    const { top, bottom } = edges(), zone = 64;
    let v = 0;
    if (y < top + zone) v = -(top + zone - y) / 4;
    else if (y > bottom - zone) v = (y - (bottom - zone)) / 4;
    if (v) {
      const before = getScroll();
      scrollBy(Math.max(-18, Math.min(18, v)));
      if (getScroll() !== before) update();
    }
    raf = requestAnimationFrame(loop);
  };
  update();
  raf = requestAnimationFrame(loop);
  return {
    move(cy) { y = cy; update(); },
    end() {
      cancelAnimationFrame(raf);
      for (const u of units) for (const el of u.els) { el.style.transform = ''; el.style.transition = ''; el.classList.remove('lifted'); }
      if (target !== index) onDrop(index, target);
    },
  };
}

const tabbarBottom = () => Math.max(0, document.querySelector('.tabbar-wrap')?.getBoundingClientRect().bottom ?? 0);

/* ---------- 長押しメニュー（指の近くに出す小さなメニュー） ---------- */
type PopupItem = { label: string; danger?: boolean; disabled?: boolean; run: () => void };
type PopupState = { items: PopupItem[]; x: number; y: number; onClose?: () => void };
function PopupMenu({ popup, onClose }: { popup: PopupState; onClose: () => void }) {
  useBackLayer(true, onClose);
  const box = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(false);
  useLayoutEffect(() => {
    const el = box.current!, bw = el.offsetWidth, bh = el.offsetHeight;
    el.style.left = `${Math.max(12, Math.min(window.innerWidth - bw - 12, popup.x - bw / 2))}px`;
    let top = popup.y + 12;
    if (top + bh > window.innerHeight - 12) top = Math.max(12, popup.y - bh - 12);
    el.style.top = `${top}px`;
    const id = requestAnimationFrame(() => setShown(true));
    return () => cancelAnimationFrame(id);
  }, [popup]);
  return <div className={`popup-layer${shown ? ' show' : ''}`}>
    <div className="popup-scrim" onClick={requestBack} />
    <div ref={box} className="popup" role="menu">
      {popup.items.map(it => <button key={it.label} type="button" role="menuitem" className={`popup-item${it.danger ? ' danger' : ''}`} disabled={it.disabled}
        onClick={() => { requestBack(); it.run(); }}>{it.label}</button>)}
    </div>
  </div>;
}

/* ---------- タブ列 ---------- */
const badgeCount = (tab: Tab) => tab.type === 'list' ? pendingCount(tab) : 0;

function TabBar({ tabs, activeId, onSelect, onMenu }: { tabs: Tab[]; activeId: string; onSelect: (id: string) => void; onMenu: () => void }) {
  const scroller = useRef<HTMLDivElement>(null), anim = useRef(0), first = useRef(true);
  // 選んだタブをタブ列の中央に持ってくる（左右に余白があるので、端のタブも中央に来る）。
  useLayoutEffect(() => {
    const box = scroller.current, el = box?.querySelector<HTMLElement>('.tab.active');
    if (!box || !el) return;
    cancelAnimationFrame(anim.current);
    const max = box.scrollWidth - box.clientWidth;
    const to = Math.max(0, Math.min(max, el.offsetLeft + el.offsetWidth / 2 - box.clientWidth / 2));
    const from = box.scrollLeft;
    if (first.current || reducedMotion() || Math.abs(to - from) < 1) { box.scrollLeft = to; first.current = false; return; }
    // ブラウザの smooth スクロールは描き直しと同時だと止まることがあるので、自前で動かす
    const t0 = performance.now();
    const step = (now: number) => {
      const p = Math.min(1, (now - t0) / SLIDE_MS);
      box.scrollLeft = from + (to - from) * (1 - Math.pow(1 - p, 3));
      if (p < 1) anim.current = requestAnimationFrame(step);
    };
    anim.current = requestAnimationFrame(step);
  }, [activeId, tabs.length]);
  return <nav className="tabbar" aria-label="タブ" onContextMenu={e => e.preventDefault()}>
    <div ref={scroller} className="tabs" role="tablist" onTouchStart={() => cancelAnimationFrame(anim.current)}>
      {tabs.map(tab => {
        const n = badgeCount(tab);
        return <button key={tab.id} type="button" role="tab" aria-selected={tab.id === activeId} className={`tab${tab.id === activeId ? ' active' : ''}`} data-id={tab.id} onClick={() => onSelect(tab.id)}>
          <span className="tab-label">{tabTitle(tab)}</span>
          {n > 0 && <span className="badge" aria-label={`未完了${n}件`}>{n}</span>}
        </button>;
      })}
    </div>
    <button type="button" className="menu-btn" aria-label="メニュー" onClick={onMenu}><Icon name="more" /></button>
  </nav>;
}

/* ---------- メモタブ ---------- */
function MemoView({ tab, preview, onText }: { tab: MemoTab; preview: boolean; onText: (text: string) => void }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => { if (ref.current) autoGrow(ref.current); }, []);
  return <div className="card memo-card" onClick={e => {
    // 空いている部分をタップしても入力できる（入力中なら、入力を終えるだけ）
    if (preview || e.target !== e.currentTarget || typingAtDown) return;
    ref.current!.focus(); caretToEnd(ref.current!);
  }}>
    <textarea ref={ref} className="memo-text" placeholder="メモ" aria-label="メモ" defaultValue={tab.text} readOnly={preview} tabIndex={preview ? -1 : undefined}
      onInput={e => { autoGrow(e.currentTarget); onText(e.currentTarget.value); }} />
  </div>;
}

/* ---------- リストタブ ---------- */
type ListRole = 'todoParent' | 'todoChild' | 'doneParent' | 'doneChild';
function ListView({ tab, preview, doneOpen, onToggleDone, change, latest, openPopup }: {
  tab: ListTab; preview: boolean; doneOpen: boolean; onToggleDone: () => void;
  change: (fn: (tab: ListTab) => ListTab, immediate?: boolean) => void; latest: () => ListTab | undefined; openPopup: (popup: PopupState) => void;
}) {
  const [editId, setEditId] = useState<string | null>(null);
  const session = useRef<{ id: string; orig: string } | null>(null);   // 編集中の項目と、編集前の文字
  const [checking, setChecking] = useState<string | null>(null);
  const [pressed, setPressed] = useState<string | null>(null);
  const toggling = useRef(false);
  const root = useRef<HTMLDivElement>(null);

  /** 編集を確定する。空なら項目を削除する（子を持つ親は元の文字に戻す）。 */
  const commit = () => {
    const s = session.current;
    if (!s) return;
    session.current = null;
    change(t => commitItem(t, s.id, s.orig));
  };
  const beginEdit = (id: string, orig: string) => { session.current = { id, orig }; setEditId(id); };
  const startEdit = (id: string) => {
    if (session.current?.id === id) return;
    commit();
    const f = latest() && findItem(latest()!, id);
    if (f) beginEdit(id, f.item.text); else setEditId(null);
  };
  const endEdit = (id: string) => { if (session.current?.id !== id) return; commit(); setEditId(null); };
  const add = () => {
    commit();
    const id = createId();
    change(t => addItem(t, id));
    beginEdit(id, '');
  };
  /** 改行で確定し、同じ階層のすぐ下に次の項目を作る。 */
  const enter = (id: string, ta: HTMLTextAreaElement) => {
    const t = latest(), newId = createId();
    const next = t && insertAfter(t, id, newId);
    if (!next) { ta.blur(); return; }
    session.current = null;
    change(() => next);
    beginEdit(newId, '');
  };
  const toggle = (id: string) => {
    if (toggling.current) return;
    const f = latest() && findItem(latest()!, id);
    if (!f) return;
    const apply = () => { toggling.current = false; setChecking(null); change(t => toggleItem(t, id)); };
    if (f.item.done) { apply(); return; }
    // チェックを一瞬見せてから移動する
    toggling.current = true;
    setChecking(id);
    window.setTimeout(apply, CHECK_MS);
  };

  const rowEl = (id: string) => root.current?.querySelector<HTMLElement>(`.row[data-id="${CSS.escape(id)}"]`) ?? null;
  const groupRows = (pid: string) => {
    const first = rowEl(pid);
    return first ? [first, ...root.current!.querySelectorAll<HTMLElement>(`.row[data-pid="${CSS.escape(pid)}"]`)] : [];
  };
  /** つまみの長押し：並び替え（親は子と一緒に動く）。 */
  const startDrag = (id: string, y: number): Sorter | null => {
    const t = latest(), f = t && findItem(t, id);
    if (!t || !f) return null;
    let groups: (HTMLElement | null)[][], index: number, onDrop: (a: number, b: number) => void;
    if (!f.parentId) {
      const section = f.section;
      groups = t[section].map(p => groupRows(p.id));
      index = f.index;
      onDrop = (a, b) => change(x => moveParent(x, section, a, b));
    } else {
      const parent = t[f.section].find(p => p.id === f.parentId)!;
      const same = parent.children.filter(c => c.done === f.item.done);
      groups = same.map(c => [rowEl(c.id)]);
      index = same.findIndex(c => c.id === id);
      onDrop = (a, b) => change(x => moveChild(x, id, a, b));
    }
    if (groups.some(g => !g.length || g.some(r => !r))) return null;
    return createSorter({ groups: groups as HTMLElement[][], index, clientY: y, scroller: null, edges: () => ({ top: tabbarBottom(), bottom: window.innerHeight }), onDrop });
  };
  /** 文字の長押し：メニュー。 */
  const openRowMenu = (key: string, role: ListRole | 'doneHead', x: number, y: number) => {
    const t = latest();
    if (!t) return;
    let items: PopupItem[];
    if (role === 'doneHead') items = [{ label: '実行済みの項目を削除する', danger: true, run: () => change(clearDone) }];
    else {
      const del: PopupItem = { label: '削除', danger: true, run: () => change(x => deleteItem(x, key)) };
      if (role === 'todoParent') items = [{ label: 'インデント', disabled: !canIndent(t, key), run: () => change(x => indentItem(x, key)) }, del];
      else if (role === 'todoChild') items = [{ label: 'インデント解除', run: () => change(x => outdentItem(x, key)) }, del];
      else items = [del];
    }
    setPressed(key);
    openPopup({ items, x, y, onClose: () => setPressed(null) });
  };

  const renderRow = (item: ListChild, role: ListRole, parentId: string | null) => {
    const child = parentId !== null;
    const isChecking = checking !== null && (checking === item.id || checking === parentId);
    const cls = `row${child ? ' child' : ''}${item.done ? ' done' : ''}${isChecking ? ' checking' : ''}${pressed === item.id ? ' pressed' : ''}`;
    const editing = !preview && editId === item.id;
    return <div key={item.id} className={cls} data-id={item.id} data-pid={parentId ?? undefined}>
      <div className="row-main">
        <div className="check" role="checkbox" aria-checked={item.done} aria-label={item.text || '項目'} onClick={preview ? undefined : () => toggle(item.id)}>
          <div className="ring" /><Icon name="check" />
        </div>
        {editing
          ? <EditBox className="text" value={item.text} label="項目" enterKeyHint={item.done ? 'done' : 'next'}
            onText={text => { if (session.current?.id === item.id) change(t => setItemText(t, item.id, text), false); }}
            onEnter={ta => enter(item.id, ta)} onDone={() => endEdit(item.id)} />
          : <div className="text" data-keep onClick={preview ? undefined : () => startEdit(item.id)}>{item.text}</div>}
        <div className="handle" aria-label="長押しで並び替え"
          onPointerDown={preview ? undefined : e => startPress(e, e.currentTarget.closest<HTMLElement>('.row')!, y => startDrag(item.id, y))}>
          <Icon name="handle" />
        </div>
      </div>
    </div>;
  };
  const onTextPress = (e: ReactPointerEvent) => {
    if (preview) return;
    const row = (e.target as Element).closest<HTMLElement>('.row');
    if (!row || !(e.target as Element).closest('.text, .done-head .row-main')) return;
    const id = row.dataset.id, roleOf = (): ListRole | 'doneHead' => {
      if (row.classList.contains('done-head')) return 'doneHead';
      const f = findItem(latest()!, id!);
      return f ? `${f.section}${f.parentId ? 'Child' : 'Parent'}` as ListRole : 'doneParent';
    };
    startPress(e, row, y => { openRowMenu(id ?? 'doneHead', roleOf(), press?.x ?? e.clientX, y); return 'menu'; });
  };

  return <div ref={root} className="list" onPointerDown={onTextPress}>
    {tab.todo.length > 0 && <div className="card todo-card">
      {tab.todo.map(p => [renderRow(p, 'todoParent', null), ...p.children.map(c => renderRow(c, 'todoChild', p.id))])}
    </div>}
    {tab.done.length > 0 && <div className={`card done-card${doneOpen ? ' open' : ''}`}>
      <div className={`row done-head${pressed === 'doneHead' ? ' pressed' : ''}`}>
        <div className="row-main" role="button" aria-expanded={doneOpen} onClick={preview ? undefined : onToggleDone}>
          <div className="chev"><Icon name="chevron" /></div>
          <div className="done-label">実行済み（{doneCount(tab)}件）</div>
        </div>
      </div>
      {doneOpen && tab.done.map(p => [renderRow(p, 'doneParent', null), ...p.children.map(c => renderRow(c, 'doneChild', p.id))])}
    </div>}
    <div className="blank" onClick={() => { if (!preview && !typingAtDown) add(); }} />
    <button type="button" className="fab" data-keep aria-label="項目を追加" tabIndex={preview ? -1 : undefined} onClick={preview ? undefined : add}><Icon name="add" /></button>
  </div>;
}

/* ---------- タブの中身（preview はスワイプ中に隣のタブを見せる仮の表示で、操作できない） ---------- */
type ViewContext = {
  titleEdit: { id: string; selectAll: boolean } | null;
  editTitle: (id: string) => void;
  finishTitle: (id: string, text: string) => void;
  change: (id: string, fn: (tab: UserTab) => UserTab, immediate?: boolean) => void;
  latest: (id: string) => Tab | undefined;
  doneOpen: Set<string>;
  toggleDone: (id: string) => void;
  openPopup: (popup: PopupState) => void;
};
function TabView({ tab, preview = false, ctx }: { tab: Tab; preview?: boolean; ctx: ViewContext }) {
  // カレンダー・予定一覧ではタイトル行を表示しない（年・月や日付の表示があるため）。
  const showTitle = tab.type !== 'calendar' && tab.type !== 'agenda';
  const editingTitle = !preview && isUserTab(tab) && ctx.titleEdit?.id === tab.id;
  let body: ReactNode = <p className="placeholder">準備中です</p>;
  if (tab.type === 'memo') {
    body = <MemoView tab={tab} preview={preview} onText={text => ctx.change(tab.id, t => ({ ...t, text } as MemoTab), false)} />;
  } else if (tab.type === 'list') {
    body = <ListView tab={tab} preview={preview} doneOpen={ctx.doneOpen.has(tab.id)} onToggleDone={() => ctx.toggleDone(tab.id)}
      change={(fn, immediate) => ctx.change(tab.id, t => fn(t as ListTab), immediate)} latest={() => ctx.latest(tab.id) as ListTab | undefined} openPopup={ctx.openPopup} />;
  }
  return <>
    {showTitle && <header className="titlebar">
      {editingTitle
        ? <EditBox className="title-edit" value={tabTitle(tab)} label="タイトル" enterKeyHint="done" selectAll={ctx.titleEdit!.selectAll}
          onEnter={ta => ta.blur()} onDone={text => ctx.finishTitle(tab.id, text)} />
        : <h1 className={`title${isUserTab(tab) ? '' : ' fixed'}`} data-keep={isUserTab(tab) || undefined}
          onClick={!preview && isUserTab(tab) ? () => ctx.editTitle(tab.id) : undefined}>{tabTitle(tab)}</h1>}
    </header>}
    <main className={`content content-${tab.type}`} aria-label={preview ? undefined : tabTitle(tab)} aria-hidden={preview || undefined}
      onContextMenu={e => { if (!(e.target as Element).closest('textarea')) e.preventDefault(); }}>
      {body}
    </main>
  </>;
}

/* ---------- メニュー（画面の下から出るシート） ---------- */
type MenuView = 'main' | 'new' | 'reorder' | 'trash';
function MenuSheet({ open, onClose, children }: { open: boolean; onClose: () => void; children: ReactNode }) {
  const [shown, setShown] = useState(false), [mounted, setMounted] = useState(open);
  useBackLayer(open, onClose);
  useEffect(() => {
    if (open) { setMounted(true); const id = requestAnimationFrame(() => requestAnimationFrame(() => setShown(true))); return () => cancelAnimationFrame(id); }
    setShown(false);
    const timer = window.setTimeout(() => setMounted(false), 230);
    return () => clearTimeout(timer);
  }, [open]);
  if (!mounted) return null;
  return <div className={`sheet${shown ? ' show' : ''}`}>
    <div className="scrim" onClick={requestBack} />
    <div className="sheet-panel" role="dialog" aria-modal="true" aria-label="メニュー">
      <div className="grabber" />
      {children}
    </div>
  </div>;
}

function SheetItem({ icon, label, onClick, disabled = false }: { icon: IconName; label: string; onClick: () => void; disabled?: boolean }) {
  return <button type="button" className="sheet-item" onClick={onClick} disabled={disabled}><Icon name={icon} /><span>{label}</span></button>;
}

const tabIcon = (tab: Tab): IconName => tab.type;

/** タブの並び替え（つまみを押したままドラッグ。固定タブも動かせる）。 */
function ReorderView({ tabs, onMove }: { tabs: Tab[]; onMove: (from: number, to: number) => void }) {
  const scroll = useRef<HTMLDivElement>(null);
  const down = (e: ReactPointerEvent, index: number) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    const box = scroll.current!;
    const rows = [...box.querySelectorAll<HTMLElement>('.reorder-row')];
    const sorter = createSorter({
      groups: rows.map(r => [r]), index, clientY: e.clientY, scroller: box,
      edges: () => { const r = box.getBoundingClientRect(); return { top: r.top, bottom: r.bottom }; },
      onDrop: onMove,
    });
    vibrate(12);
    const pid = e.pointerId;
    const move = (ev: PointerEvent) => { if (ev.pointerId === pid) sorter.move(ev.clientY); };
    const up = (ev: PointerEvent) => {
      if (ev.pointerId !== pid) return;
      document.removeEventListener('pointermove', move);
      document.removeEventListener('pointerup', up);
      document.removeEventListener('pointercancel', up);
      sorter.end();
    };
    document.addEventListener('pointermove', move);
    document.addEventListener('pointerup', up);
    document.addEventListener('pointercancel', up);
  };
  return <div ref={scroll} className="sheet-scroll">
    {tabs.map((tab, i) => <div key={tab.id} className="reorder-row" data-id={tab.id}>
      <div className="handle" aria-label={`${tabTitle(tab)}を並び替え`} onPointerDown={e => down(e, i)}><Icon name="handle" /></div>
      <div className="kind"><Icon name={tabIcon(tab)} size={20} /></div>
      <div className="name">{tabTitle(tab)}</div>
    </div>)}
  </div>;
}

function remainText(ms: number): string {
  if (ms < 60 * 1000) return 'まもなく完全に削除';
  const totalMin = Math.floor(ms / 60000), hh = Math.floor(totalMin / 60), mm = totalMin % 60;
  return hh > 0 ? `あと${hh}時間${mm}分で完全に削除` : `あと${mm}分で完全に削除`;
}

function TrashView({ trash, onRestore }: { trash: TrashEntry[]; onRestore: (id: string) => void }) {
  const now = Date.now();
  const list = [...trash].sort((a, b) => b.deletedAt - a.deletedAt);
  return <div className="sheet-scroll">
    {list.length === 0 ? <p className="sheet-empty">ゴミ箱は空です</p> : list.map(x => <div key={x.tab.id} className="trash-row">
      <div className="trash-info">
        <div className="trash-name">{x.tab.title}</div>
        <div className="trash-meta">{TYPE_LABEL[x.tab.type]}・{remainText(x.deletedAt + TRASH_TTL - now)}</div>
      </div>
      <button type="button" className="pill-btn" onClick={() => onRestore(x.tab.id)}>元に戻す</button>
    </div>)}
  </div>;
}

export default function App() {
  const [data, setData] = useState<Data | null>(null);
  const [storageError, setStorageError] = useState(''), [loadError, setLoadError] = useState(false), [notice, setNotice] = useState('');
  const db = useRef<AppDatabase | null>(null), saverRef = useRef<Autosave | null>(null);
  saverRef.current ??= new Autosave({
    save: async next => { await persistData(db.current!, next); },
    onSaved: () => setStorageError(''),
    onError: error => setStorageError(errorText(error)),
  });
  const saver = saverRef.current;
  const [menu, setMenu] = useState(false), [menuView, setMenuView] = useState<MenuView>('main');
  const [version] = useState(appVersion);
  const [titleEdit, setTitleEdit] = useState<{ id: string; selectAll: boolean } | null>(null);
  const [doneOpen, setDoneOpen] = useState<Set<string>>(() => new Set());  // 「実行済み」を開いているリスト（保存しない）
  const [popup, setPopup] = useState<PopupState | null>(null);
  const pageRef = useRef<HTMLDivElement>(null), tabbarRef = useRef<HTMLDivElement>(null);
  // 最新のデータ（同じ操作の中で続けて変更しても失わないよう、描画を待たずに更新する）
  const dataRef = useRef<Data | null>(null);

  const init = async () => {
    setLoadError(false); setStorageError('');
    try {
      db.current ??= await openAppDatabase();
      const loaded = await loadData(db.current);
      const notices = [];
      if (db.current.mode === 'memory') notices.push('このブラウザーでは端末に保存できません。閉じると入力した内容は消えます。');
      if (loaded.quarantined) notices.push('読めないデータがあったため、消さずに別の場所へ移して、空の状態から始めました。');
      setNotice(notices.join(''));
      const initial = saver.initialize(loaded.data), purged = purgeTrash(initial);
      if (purged !== initial) saver.update(purged, true);
      dataRef.current = purged;
      setData(purged);
      void saver.flush().catch(() => {});
    } catch { setLoadError(true); setStorageError('データを読み込めませんでした。'); }
  };

  useEffect(() => {
    startBackHandling();
    installGestures();
    requestPersistence();
    void init();
    const leave = () => saver.leave();
    const visibility = () => { if (document.visibilityState === 'hidden') leave(); };
    window.addEventListener('pagehide', leave);
    document.addEventListener('visibilitychange', visibility);
    return () => { window.removeEventListener('pagehide', leave); document.removeEventListener('visibilitychange', visibility); saver.stop(); };
  }, []);

  const update = useCallback((next: Data, immediate = true) => {
    if (next === dataRef.current) return;
    dataRef.current = next;
    saver.update(next, immediate);
    setData(next);
  }, [saver]);

  /* ---------- タブの切り替え ---------- */
  const sliding = useRef(false);
  const switchTab = useCallback((id: string, animate = true) => {
    const current = dataRef.current;
    if (!current || id === current.activeId || sliding.current) return;
    blurActive(); // 入力中の内容を確定・保存し、キーボードを閉じる
    const latest = dataRef.current!;
    const order = latest.tabs.map(t => t.id);
    const dir = order.indexOf(id) > order.indexOf(latest.activeId) ? 1 : -1;
    update(setActive(latest, id));
    window.scrollTo(0, 0);
    const page = pageRef.current;
    if (animate && page?.animate && !reducedMotion()) {
      page.animate([{ transform: `translateX(${dir * 30}%)`, opacity: 0.35 }, { transform: 'none', opacity: 1 }], { duration: SLIDE_MS, easing: SLIDE_EASE });
    }
  }, [update]);

  /* ---------- 左右スワイプで隣のタブへ（指に合わせて本文が動き、隣のタブが横から見える） ---------- */
  const [peek, setPeek] = useState<{ tab: Tab; dir: 1 | -1; top: number } | null>(null);
  const peekRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    type Swipe = { pid: number; x0: number; y0: number; mode: 'pending' | 'h'; dir: 1 | -1 | 0; next: Tab | null };
    let sw: Swipe | null = null;
    const page = () => pageRef.current!;
    const hasSelection = () => {
      const a = document.activeElement as HTMLTextAreaElement | HTMLInputElement | null;
      if (a && (a.tagName === 'TEXTAREA' || a.tagName === 'INPUT') && a.selectionStart !== a.selectionEnd) return true;
      const s = window.getSelection?.();
      return !!s && !s.isCollapsed && String(s).length > 0;
    };
    const setTransforms = (dx: number) => {
      if (!sw) return;
      if (!sw.next) {
        // その先にタブがない：ゴムのように少しだけ動く
        const x = sw.dir < 0 ? Math.min(dx * 0.3, 60) : Math.max(dx * 0.3, -60);
        page().style.transform = `translateX(${x}px)`;
        return;
      }
      page().style.transform = `translateX(${dx}px)`;
      if (peekRef.current) peekRef.current.style.transform = `translateX(${dx + sw.dir * window.innerWidth}px)`;
    };
    const animateTo = (el: HTMLElement | null, transform: string) => {
      if (!el) return;
      el.style.transition = `transform ${SLIDE_MS}ms ${SLIDE_EASE}`;
      el.style.transform = transform;
    };
    const finish = (s: Swipe, ok: boolean) => {
      sliding.current = true;
      const W = window.innerWidth;
      if (ok) {
        blurActive(); // 入力を確定・保存し、キーボードを閉じる
        animateTo(page(), `translateX(${-s.dir * W}px)`);
        animateTo(peekRef.current, 'translateX(0)');
      } else {
        animateTo(page(), '');
        animateTo(peekRef.current, `translateX(${s.dir * W}px)`);
      }
      window.setTimeout(() => {
        const el = page();
        el.style.transition = 'none'; el.style.transform = ''; el.style.willChange = '';
        sliding.current = false;
        if (ok && s.next) switchTab(s.next.id, false);
        setPeek(null);
        requestAnimationFrame(() => { el.style.transition = ''; });
      }, SLIDE_MS + 20);
    };
    const down = (e: PointerEvent) => {
      sw = null;
      if (sliding.current || !e.isPrimary || (e.pointerType === 'mouse' && e.button !== 0)) return;
      if (hasLayers() || !dataRef.current) return; // シート・編集画面などが開いているときは切り替えない
      const target = e.target as Element;
      if (!target.closest?.('.page') || target.closest('.handle')) return;
      if (e.clientX < EDGE || e.clientX > window.innerWidth - EDGE) return;
      sw = { pid: e.pointerId, x0: e.clientX, y0: e.clientY, mode: 'pending', dir: 0, next: null };
    };
    const move = (e: PointerEvent) => {
      if (!sw || e.pointerId !== sw.pid) return;
      if (press?.mode === 'drag') { cancelSwipe(); return; } // 並び替えのドラッグ中は切り替えない
      const dx = e.clientX - sw.x0, dy = e.clientY - sw.y0;
      if (sw.mode === 'pending') {
        if (Math.hypot(dx, dy) < SLOP) return;
        if (Math.abs(dx) > Math.abs(dy) * 1.5 && !hasSelection()) {
          sw.mode = 'h';
          page().style.transition = 'none';
          page().style.willChange = 'transform';
        } else { sw = null; return; } // 縦のスクロール
      }
      const dir: 1 | -1 = dx < 0 ? 1 : -1; // 1：右のタブへ、-1：左のタブへ
      if (dir !== sw.dir) {
        sw.dir = dir;
        sw.next = neighborTab(dataRef.current!, dir);
        setPeek(sw.next ? { tab: sw.next, dir, top: tabbarBottom() } : null);
      }
      setTransforms(dx);
    };
    const up = (e: PointerEvent) => {
      if (!sw || e.pointerId !== sw.pid) return;
      const s = sw; sw = null;
      if (s.mode !== 'h') return;
      suppressNextClick = true;
      const dx = e.clientX - s.x0, dy = e.clientY - s.y0;
      const ok = !!s.next && Math.abs(dx) >= window.innerWidth * 0.25 && Math.abs(dx) > Math.abs(dy) * 1.5 && Math.sign(dx) === -s.dir;
      finish(s, ok);
    };
    const cancelSwipe = () => {
      const s = sw; sw = null;
      if (s?.mode === 'h') finish(s, false);
    };
    const cancel = (e: PointerEvent) => { if (sw && e.pointerId === sw.pid) cancelSwipe(); };
    // 横スワイプ中はページの縦スクロールを止める
    const touchmove = (e: TouchEvent) => { if (sw?.mode === 'h') e.preventDefault(); };
    document.addEventListener('pointerdown', down);
    document.addEventListener('pointermove', move);
    document.addEventListener('pointerup', up);
    document.addEventListener('pointercancel', cancel);
    document.addEventListener('touchmove', touchmove, { passive: false });
    return () => {
      document.removeEventListener('pointerdown', down);
      document.removeEventListener('pointermove', move);
      document.removeEventListener('pointerup', up);
      document.removeEventListener('pointercancel', cancel);
      document.removeEventListener('touchmove', touchmove);
    };
  }, [switchTab]);

  /* ---------- タブの中身の操作 ---------- */
  const ctx: ViewContext = {
    titleEdit,
    editTitle: id => setTitleEdit({ id, selectAll: false }),
    finishTitle: (id, text) => {
      setTitleEdit(cur => cur?.id === id ? null : cur);
      if (dataRef.current) update(renameTab(dataRef.current, id, text));
    },
    change: (id, fn, immediate = true) => { if (dataRef.current) update(updateUserTab(dataRef.current, id, fn), immediate); },
    latest: id => dataRef.current?.tabs.find(t => t.id === id),
    doneOpen,
    toggleDone: id => setDoneOpen(cur => { const next = new Set(cur); if (!next.delete(id)) next.add(id); return next; }),
    openPopup: p => setPopup(p),
  };

  /* ---------- メニュー ---------- */
  const openMenu = () => { blurActive(); void saver.flush().catch(() => {}); setMenuView('main'); setMenu(true); };
  const closeMenu = () => setMenu(false);
  const createTab = (type: UserTabType) => {
    closeMenu();
    const next = createUserTab(dataRef.current!, type);
    update(next);
    window.scrollTo(0, 0);
    setTitleEdit({ id: next.activeId, selectAll: true }); // すぐにタイトルを入力できるようにする（初期タイトルは全選択）
  };
  const deleteActive = () => {
    closeMenu();
    const current = dataRef.current!;
    const id = current.activeId;
    setDoneOpen(cur => { const next = new Set(cur); next.delete(id); return next; });
    update(deleteTab(current, id));
    window.scrollTo(0, 0);
  };
  const showTrash = () => { update(purgeTrash(dataRef.current!)); setMenuView('trash'); };

  const activeTab = data?.tabs.find(t => t.id === data.activeId);
  const footer = version && 'serviceWorker' in navigator ? <UpdateFooter version={version} onSave={() => saver.flush()} /> : undefined;
  let sheet: ReactNode = null;
  if (data) {
    if (menuView === 'new') {
      sheet = <><div className="sheet-title">新規作成</div><div className="sheet-scroll">
        <SheetItem icon="memo" label="メモ" onClick={() => createTab('memo')} />
        <SheetItem icon="list" label="リスト" onClick={() => createTab('list')} />
      </div></>;
    } else if (menuView === 'reorder') {
      sheet = <><div className="sheet-title">タブの並び替え</div><ReorderView tabs={data.tabs} onMove={(a, b) => update(moveTab(dataRef.current!, a, b))} /></>;
    } else if (menuView === 'trash') {
      sheet = <><div className="sheet-title">ゴミ箱</div><TrashView trash={data.trash} onRestore={id => update(restoreTab(dataRef.current!, id))} /></>;
    } else {
      sheet = <><div className="sheet-scroll">
        <SheetItem icon="add" label="新規作成" onClick={() => setMenuView('new')} />
        <SheetItem icon="reorder" label="タブの並び替え" onClick={() => setMenuView('reorder')} />
        <SheetItem icon="close" label="タブの削除" disabled={!activeTab || !isUserTab(activeTab)} onClick={deleteActive} />
        <SheetItem icon="trash" label="ゴミ箱" onClick={showTrash} />
      </div>{footer}</>;
    }
  } else sheet = footer;

  return <div className="app">
    <div ref={tabbarRef} className="tabbar-wrap">
      {data ? <TabBar tabs={data.tabs} activeId={data.activeId} onSelect={id => switchTab(id)} onMenu={openMenu} /> : <nav className="tabbar" aria-label="タブ"><div className="tabs" /><button type="button" className="menu-btn" aria-label="メニュー" onClick={openMenu}><Icon name="more" /></button></nav>}
    </div>
    {notice && <div className="notice" role="alert">{notice}</div>}
    {storageError && <div className="notice error" role="alert"><span>{storageError}</span><button type="button" onClick={() => loadError ? void init() : void saver.flush().catch(() => {})}>再試行</button></div>}
    <div ref={pageRef} className="page">
      {!data ? <div className="loading" role="status">{loadError ? '読み込みエラー' : '読み込み中…'}</div> : activeTab && <TabView key={activeTab.id} tab={activeTab} ctx={ctx} />}
    </div>
    {peek && <div ref={peekRef} key={`${peek.tab.id}:${peek.dir}`} className="peek" style={{ top: peek.top, transform: `translateX(${peek.dir * 100}vw)` }}><TabView tab={peek.tab} preview ctx={ctx} /></div>}
    <MenuSheet open={menu} onClose={closeMenu}>{sheet}</MenuSheet>
    {popup && <PopupMenu popup={popup} onClose={() => { popup.onClose?.(); setPopup(null); }} />}
  </div>;
}
