import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { isUserTab, neighborTab, setActive, tabTitle, type Data, type Tab } from './model';
import { loadData, openAppDatabase, persistData, requestPersistence, type AppDatabase } from './storage';
import { Autosave } from './autosave';
import { hasLayers, requestBack, startBackHandling, useBackLayer } from './backstack';
import { appVersion, UpdateFooter } from './update';

const SLIDE_MS = 250;
const SLIDE_EASE = 'cubic-bezier(.2, .8, .2, 1)';
const EDGE = 24;          // 画面の左右の端（px）から始めた操作は扱わない（Android の戻る操作と区別）
const SLOP = 10;          // これより小さい動きは、まだ向きを決めない
const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

const MORE_ICON = 'M12 8c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2zm0 2c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm0 6c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2z';
function MoreIcon() {
  return <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path fill="currentColor" d={MORE_ICON} /></svg>;
}

const errorText = (error: unknown) => (error as DOMException)?.name === 'QuotaExceededError' ? '保存容量が不足しています。入力内容は保持しています。' : '保存できませんでした。入力内容は保持しています。';

/* ---------- タブ列 ---------- */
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
  return <nav className="tabbar" aria-label="タブ">
    <div ref={scroller} className="tabs" role="tablist" onTouchStart={() => cancelAnimationFrame(anim.current)}>
      {tabs.map(tab => <button key={tab.id} type="button" role="tab" aria-selected={tab.id === activeId} className={`tab${tab.id === activeId ? ' active' : ''}`} data-id={tab.id} onClick={() => onSelect(tab.id)}>
        <span className="tab-label">{tabTitle(tab)}</span>
      </button>)}
    </div>
    <button type="button" className="menu-btn" aria-label="メニュー" onClick={onMenu}><MoreIcon /></button>
  </nav>;
}

/* ---------- タブの中身（preview はスワイプ中に隣のタブを見せる仮の表示で、操作できない） ---------- */
function TabView({ tab, preview = false }: { tab: Tab; preview?: boolean }) {
  // カレンダー・予定一覧ではタイトル行を表示しない（年・月や日付の表示があるため）。
  const showTitle = tab.type !== 'calendar' && tab.type !== 'agenda';
  return <>
    {showTitle && <header className="titlebar"><h1 className={`title${isUserTab(tab) ? '' : ' fixed'}`}>{tabTitle(tab)}</h1></header>}
    <main className={`content content-${tab.type}`} aria-label={preview ? undefined : tabTitle(tab)} aria-hidden={preview || undefined}>
      <p className="placeholder">準備中です</p>
    </main>
  </>;
}

/* ---------- メニュー（画面の下から出るシート） ---------- */
function MenuSheet({ open, onClose, footer }: { open: boolean; onClose: () => void; footer?: ReactNode }) {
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
      <div className="sheet-scroll">
        <p className="sheet-empty">メニューの項目は、これから追加します。</p>
      </div>
      {footer}
    </div>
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
  const [menu, setMenu] = useState(false);
  const [version] = useState(appVersion);
  const pageRef = useRef<HTMLDivElement>(null), tabbarRef = useRef<HTMLDivElement>(null);

  const init = async () => {
    setLoadError(false); setStorageError('');
    try {
      db.current ??= await openAppDatabase();
      const loaded = await loadData(db.current);
      const notices = [];
      if (db.current.mode === 'memory') notices.push('このブラウザーでは端末に保存できません。閉じると入力した内容は消えます。');
      if (loaded.quarantined) notices.push('読めないデータがあったため、消さずに別の場所へ移して、空の状態から始めました。');
      setNotice(notices.join(''));
      setData(saver.initialize(loaded.data));
      void saver.flush().catch(() => {});
    } catch { setLoadError(true); setStorageError('データを読み込めませんでした。'); }
  };

  useEffect(() => {
    startBackHandling();
    requestPersistence();
    void init();
    const leave = () => saver.leave();
    const visibility = () => { if (document.visibilityState === 'hidden') leave(); };
    window.addEventListener('pagehide', leave);
    document.addEventListener('visibilitychange', visibility);
    return () => { window.removeEventListener('pagehide', leave); document.removeEventListener('visibilitychange', visibility); saver.stop(); };
  }, []);

  const update = useCallback((next: Data, immediate = true) => { saver.update(next, immediate); setData(next); }, [saver]);
  const dataRef = useRef(data);
  dataRef.current = data;

  /* ---------- タブの切り替え ---------- */
  const sliding = useRef(false);
  const switchTab = useCallback((id: string, animate = true) => {
    const current = dataRef.current;
    if (!current || id === current.activeId || sliding.current) return;
    // 入力中の内容を確定・保存し、キーボードを閉じる
    (document.activeElement as HTMLElement | null)?.blur?.();
    const order = current.tabs.map(t => t.id);
    const dir = order.indexOf(id) > order.indexOf(current.activeId) ? 1 : -1;
    update(setActive(current, id));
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
    type Swipe = { pid: number; x0: number; y0: number; mode: 'pending' | 'h'; dir: 1 | -1 | 0; next: Tab | null; dx: number };
    let sw: Swipe | null = null;
    let suppressClick = false;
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
    const down = (e: PointerEvent) => {
      sw = null;
      if (sliding.current || !e.isPrimary || (e.pointerType === 'mouse' && e.button !== 0)) return;
      if (hasLayers() || !dataRef.current) return; // シート・編集画面などが開いているときは切り替えない
      if (!(e.target as Element).closest?.('.page')) return;
      if (e.clientX < EDGE || e.clientX > window.innerWidth - EDGE) return;
      sw = { pid: e.pointerId, x0: e.clientX, y0: e.clientY, mode: 'pending', dir: 0, next: null, dx: 0 };
    };
    const move = (e: PointerEvent) => {
      if (!sw || e.pointerId !== sw.pid) return;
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
        const top = Math.max(0, tabbarRef.current?.getBoundingClientRect().bottom ?? 0);
        setPeek(sw.next ? { tab: sw.next, dir, top } : null);
      }
      sw.dx = dx;
      setTransforms(dx);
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
        (document.activeElement as HTMLElement | null)?.blur?.(); // 入力を確定・保存し、キーボードを閉じる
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
    const up = (e: PointerEvent) => {
      if (!sw || e.pointerId !== sw.pid) return;
      const s = sw; sw = null;
      if (s.mode !== 'h') return;
      suppressClick = true;
      const dx = e.clientX - s.x0, dy = e.clientY - s.y0;
      const ok = !!s.next && Math.abs(dx) >= window.innerWidth * 0.25 && Math.abs(dx) > Math.abs(dy) * 1.5 && Math.sign(dx) === -s.dir;
      finish(s, ok);
    };
    const cancel = (e: PointerEvent) => {
      if (!sw || e.pointerId !== sw.pid) return;
      const s = sw; sw = null;
      if (s.mode === 'h') finish(s, false);
    };
    // 横スワイプ中はページの縦スクロールを止める
    const touchmove = (e: TouchEvent) => { if (sw?.mode === 'h') e.preventDefault(); };
    // スワイプのあとの click は使わない
    const click = (e: MouseEvent) => { if (suppressClick) { suppressClick = false; e.preventDefault(); e.stopPropagation(); } };
    const resetClick = () => { suppressClick = false; };
    document.addEventListener('pointerdown', resetClick, true);
    document.addEventListener('pointerdown', down);
    document.addEventListener('pointermove', move);
    document.addEventListener('pointerup', up);
    document.addEventListener('pointercancel', cancel);
    document.addEventListener('touchmove', touchmove, { passive: false });
    document.addEventListener('click', click, true);
    return () => {
      document.removeEventListener('pointerdown', resetClick, true);
      document.removeEventListener('pointerdown', down);
      document.removeEventListener('pointermove', move);
      document.removeEventListener('pointerup', up);
      document.removeEventListener('pointercancel', cancel);
      document.removeEventListener('touchmove', touchmove);
      document.removeEventListener('click', click, true);
    };
  }, [switchTab]);

  const openMenu = () => { (document.activeElement as HTMLElement | null)?.blur?.(); void saver.flush().catch(() => {}); setMenu(true); };
  const activeTab = data?.tabs.find(t => t.id === data.activeId);
  const footer = version && 'serviceWorker' in navigator ? <UpdateFooter version={version} onSave={() => saver.flush()} /> : undefined;

  return <div className="app">
    <div ref={tabbarRef} className="tabbar-wrap">
      {data ? <TabBar tabs={data.tabs} activeId={data.activeId} onSelect={id => switchTab(id)} onMenu={openMenu} /> : <nav className="tabbar" aria-label="タブ"><div className="tabs" /><button type="button" className="menu-btn" aria-label="メニュー" onClick={openMenu}><MoreIcon /></button></nav>}
    </div>
    {notice && <div className="notice" role="alert">{notice}</div>}
    {storageError && <div className="notice error" role="alert"><span>{storageError}</span><button type="button" onClick={() => loadError ? void init() : void saver.flush().catch(() => {})}>再試行</button></div>}
    <div ref={pageRef} className="page">
      {!data ? <div className="loading" role="status">{loadError ? '読み込みエラー' : '読み込み中…'}</div> : activeTab && <TabView key={activeTab.id} tab={activeTab} />}
    </div>
    {peek && <div ref={peekRef} key={`${peek.tab.id}:${peek.dir}`} className="peek" style={{ top: peek.top, transform: `translateX(${peek.dir * 100}vw)` }}><TabView tab={peek.tab} preview /></div>}
    <MenuSheet open={menu} onClose={() => setMenu(false)} footer={footer} />
  </div>;
}
