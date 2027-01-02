import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode, type Ref } from 'react';
import { flushSync } from 'react-dom';
import {
  addItem, canIndent, clearDone, clearDoneChildren, commitItem, createId, createUserTab, deleteItem, deleteTab, findItem, indentItem, insertAfter,
  isUserTab, hasBoldLine, isBoldAt, memoLines, memoOffset, toggleBold, dayHasSchedule, moveChild, moveParent, moveTab, neighborTab, outdentItem, pendingCount, purgeTrash, renameTab, restoreTab, setActive, setItemText,
  tabTitle, toggleItem, updateUserTab, TRASH_TTL, TYPE_LABEL, appendPasted, parsePastedList, type PastedItem, REMOVED_TTL, removedItems, restoreItem,
  ALL_MONTHS, DOW, MONTH_PRESETS, WEEK_LABEL, allOccurrences, changeRule, cleanText, commitDailyItem, curRule, dailyDoneCount, dailyFirstDay,
  dailyItemsOn, dailyPendingCount, dateLabel, daysBefore, deleteDailyItem, deleteRule, isDailyChecked, moveDailyItem, moveRule, newDailyItem,
  newRule, occKey, occurrencesOf, recDueCount, ruleText, sameSet, setDailyCheck, setDailyName, setRuleName, finishRule, todayKey, toggleOccurrence,
  type Data, type ListChild, type ListTab, type MemoTab, type Tab, type TrashEntry, type UserTab, type UserTabType,
  calendarDays, currentRow, pastEntries, dayLabel, displayTitle, dowOfKey, emptyDay, formatElapsed, hasSchedule, parseKey, pointTime, removeEntry, saveEntry,
  saveTitle, setDay, setElapsedTitle, shiftDay, timelineRows, type Entry, type TitleOption, elapsedDisplay, hasElapsedTitle, fillElapsedTitles, addAutoEntries, withElapsedTitle, type TitleListKey,
  activeTitles, applyPreset, buildAiReview, clearEntries, findPreset, LAST_PRESET_ENTRY, longDateLabel, moveById, orderTitles, presetViewEntries,
  removePreset, removeTitle, renamePreset, savePreset, setPresetEntries, upsertEntry, type Preset,
  changeChecklist, commitCheck, dropEmptyChecks, fillIcMemo, IC_DEFAULT_MEMO, dropOldChecklists, insertCheck, presetViewChecklist, setCheckText, setPresetChecklist, toggleCheck, type CheckItem,
  backupFilename, icCsv, icCsvFilename, parseBackup, serializeBackup,
  parseQuota, QUOTA_MAX, QUOTA_STEPS, quotaAmounts, quotaPerDayText, quotaStatus, quotaStepFor, removeQuotaItem, saveQuotaItem, setQuotaUsed, validQuotaUsed, type QuotaItem, type QuotaReset, type QuotaStatus, type QuotaStep, type QuotaUnit,
  cashMonth, clearCashPast, removeCashRecord, saveCashRecord, setCashStart, cashPastInfo, cashPastMonths, formatYen, parseYen, toggleCashCheck,
  accountsTotal, BALANCE_YEARS, balanceClosing, balanceDateRange, balanceFromRange, balanceMonths, balancePastInfo, balancePastMonths, balanceRows, balanceAccountUsed, carryTotal, groupBalanceRows, type BalanceGroup, type BalanceRow, type BalanceScope, clearBalancePast, COUNTDOWN_MAX, daysUntil, dropPastCountdowns, removeCountdown, saveCountdown, sortedCountdowns, type Countdown, backupDue, emptyBalance, isUntouched, isMonthKey,
  removeBalanceAccount, removeBalanceRecord, removeBalanceRule, saveBalanceAccount, saveBalanceRecord, saveBalanceRule, type Balance, type BalanceAccount, type BalanceRecord, type BalanceRule,
  minutesToNext, chosenStartTab, openStartTab, setStartTab, startTabChoices, cashOf, icCardOf, moveCashRecord, IC_CARDS, type IcCard, type IcScope, type CashKey, type CashScope, type Cash, type CashKind, type CashMonth, type CashRecord,
} from './model';
import { addImage, checklistCleanupDue, cleanupOldImages, recordChecklistCleanup, countImages, deleteImage, hasImages, listImages, loadBackupNotice, loadBalance, loadData, loadWeather, openAppDatabase, saveBackupNotice, type BackupNotice, persistBalance, persistData, requestPersistence, saveWeather, setImageOrder, setImageTitle, type AppDatabase } from './storage';
import { fetchWeather, validWeather, WEATHER_DAYS_AHEAD, WEATHER_NAME, WEATHER_PARTS, weatherStale, type Weather, type WeatherKind } from './weather';
import { Autosave } from './autosave';
import { hasLayers, requestBack, startBackHandling, useBackLayer } from './backstack';
import { appVersion, UpdateFooter, versionNotice, type UpdateTone } from './update';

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
  balance: 'M4 10v7h3v-7H4zm6 0v7h3v-7h-3zM2 22h19v-3H2v3zm14-12v7h3v-7h-3zm-4.5-9L2 6v2h19V6l-9.5-5z',
  home: 'M10 20v-6h4v6h5v-8h3L12 3 2 12h3v8z',
  reorder: 'M3 15h18v-2H3v2zm0 4h18v-2H3v2zm0-8h18V9H3v2zm0-6v2h18V5H3z',
  close: 'M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z',
  trash: 'M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM8 9h8v10H8V9zm7.5-5l-1-1h-5l-1 1H5v2h14V4z',
  check: 'M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z',
  handle: 'M4 9h16V7H4v2zm0 4h16v-2H4v2zm0 4h16v-2H4v2z',
  memo: 'M3 18h12v-2H3v2zM3 6v2h18V6H3zm0 7h18v-2H3v2z',
  list: 'M22 7h-9v2h9V7zm0 8h-9v2h9v-2zM5.54 11L2 7.46l1.41-1.41 2.12 2.12 4.24-4.24 1.41 1.41L5.54 11zm0 8L2 15.46l1.41-1.41 2.12 2.12 4.24-4.24 1.41 1.41L5.54 19z',
  calendar: 'M20 3h-1V1h-2v2H7V1H5v2H4c-1.1 0-2 .9-2 2v16c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm0 18H4V8h16v13z',
  agenda: 'M3 14h4v-4H3v4zm0 5h4v-4H3v4zM3 9h4V5H3v4zm5 5h13v-4H8v4zm0 5h13v-4H8v4zM8 5v4h13V5H8z',
  daily: 'M17 7H7c-2.76 0-5 2.24-5 5s2.24 5 5 5h10c2.76 0 5-2.24 5-5s-2.24-5-5-5zm0 8c-1.66 0-3-1.34-3-3s1.34-3 3-3 3 1.34 3 3-1.34 3-3 3z',
  recurring: 'M7 7h10v3l4-4-4-4v3H5v6h2V7zm10 10H7v-3l-4 4 4 4v-3h12v-6h-2v4z',
  today: 'M19 4h-1V2h-2v2H8V2H6v2H5c-1.11 0-1.99.9-1.99 2L3 20a2 2 0 0 0 2 2h14c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 16H5V10h14v10zM9 14H7v-2h2v2zm4 0h-2v-2h2v2zm4 0h-2v-2h2v2z',
  quota: 'M13 2.05v3.03c3.39.49 6 3.39 6 6.92 0 .9-.18 1.75-.48 2.54l2.6 1.53c.56-1.24.88-2.62.88-4.07 0-5.18-3.95-9.45-9-9.95zM12 19c-3.87 0-7-3.13-7-7 0-3.53 2.61-6.43 6-6.92V2.05c-5.06.5-9 4.76-9 9.95 0 5.52 4.47 10 9.99 10 3.31 0 6.24-1.61 8.06-4.09l-2.6-1.53C16.17 17.98 14.21 19 12 19z',
  ic: 'M20 4H4c-1.11 0-1.99.89-1.99 2L2 18c0 1.11.89 2 2 2h16c1.11 0 2-.89 2-2V6c0-1.11-.89-2-2-2zm0 14H4v-6h16v6zm0-10H4V6h16v2z',
  cash: 'M21 18v1c0 1.1-.9 2-2 2H5c-1.11 0-2-.9-2-2V5c0-1.1.89-2 2-2h14c1.1 0 2 .9 2 2v1h-9c-1.11 0-2 .9-2 2v8c0 1.1.89 2 2 2h9zm-9-2h10V8H12v8zm4-2.5c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5 1.5.67 1.5 1.5-.67 1.5-1.5 1.5z',
  edit: 'M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04a1 1 0 0 0 0-1.41l-2.34-2.34a1 1 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z',
  chevronLeft: 'M15.41 7.41L14 6l-6 6 6 6 1.41-1.41L10.83 12z',
  back: 'M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20v-2z',
  right: 'M10 6L8.59 7.41 13.17 12l-4.58 4.59L10 18l6-6z',
  label: 'M17.63 5.84C17.27 5.33 16.67 5 16 5L5 5.01C3.9 5.01 3 5.9 3 7v10c0 1.1.9 1.99 2 1.99L16 19c.67 0 1.27-.33 1.63-.84L22 12l-4.37-6.16z',
  preset: 'M19 3h-4.18C14.4 1.84 13.3 1 12 1c-1.3 0-2.4.84-2.82 2H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm-7 0c.55 0 1 .45 1 1s-.45 1-1 1-1-.45-1-1 .45-1 1-1zm7 16H5V5h2v3h10V5h2v14z',
  paste: 'M19 2h-4.18C14.4.84 13.3 0 12 0c-1.3 0-2.4.84-2.82 2H5c-1.1 0-2 .9-2 2v16c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zm-7 0c.55 0 1 .45 1 1s-.45 1-1 1-1-.45-1-1 .45-1 1-1zm7 18H5V4h2v3h10V4h2v16z',
  copy: 'M16 1H4c-1.1 0-2 .9-2 2v14h2V3h12V1zm3 4H8c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h11c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 16H8V7h11v14z',
  sweep: 'M15 16h4v2h-4zm0-8h7v2h-7zm0 4h6v2h-6zM3 18c0 1.1.9 2 2 2h6c1.1 0 2-.9 2-2V8H3v10zM14 5h-3l-1-1H6L5 5H2v2h12z',
  backup: 'M9 3L5 6.99h3V14h2V6.99h3L9 3zm7 14.01V10h-2v7.01h-3L15 21l4-3.99h-3z',
  download: 'M19 9h-4V3H9v6H5l7 7 7-7zM5 18v2h14v-2H5z',
  upload: 'M9 16h6v-6h4l-7-7-7 7h4zm-4 2h14v2H5z',
  star: 'M12 17.27L18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z',
  timer: 'M15 1H9v2h6V1zm-4 13h2V8h-2v6zm8.03-6.61l1.42-1.42c-.43-.51-.9-.99-1.41-1.41l-1.42 1.42C16.07 4.74 14.12 4 12 4c-4.97 0-9 4.03-9 9s4.02 9 9 9 9-4.03 9-9c0-2.12-.74-4.07-1.97-5.61zM12 20c-3.87 0-7-3.13-7-7s3.13-7 7-7 7 3.13 7 7-3.13 7-7 7z',
  history: 'M13 3c-4.97 0-9 4.03-9 9H1l3.89 3.89.07.14L9 12H6c0-3.87 3.13-7 7-7s7 3.13 7 7-3.13 7-7 7c-1.93 0-3.68-.79-4.94-2.06l-1.42 1.42C8.27 19.99 10.51 21 13 21c4.97 0 9-4.03 9-9s-4.03-9-9-9zm-1 5v5l4.28 2.54.72-1.21-3.5-2.08V8H12z',
} as const;
type IconName = keyof typeof ICON;
function Icon({ name, size = 24 }: { name: IconName; size?: number }) {
  return <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true"><path fill="currentColor" d={ICON[name]} /></svg>;
}

/* ---------- 天気のマーク（日別画面のヘッダーの右端。外部のアイコンは使わず、ここで描く） ---------- */
const CLOUD = 'M19.35 10.04C18.67 6.59 15.64 4 12 4 9.11 4 6.6 5.64 5.35 8.04 2.34 8.36 0 10.91 0 14c0 3.31 2.69 6 6 6h13c2.76 0 5-2.24 5-5 0-2.64-2.05-4.78-4.65-4.96z';
const SMALL_CLOUD = 'translate(2.4 -1.4) scale(.8)'; // 雨・雷のときは、雲を少し小さくして上に寄せる
function WeatherMark({ kind }: { kind: WeatherKind }) {
  return <svg viewBox="0 0 24 24" width={20} height={20} aria-hidden="true" fill="currentColor">
    {kind === 'sunny' && <><circle cx="12" cy="12" r="4.6" /><path d="M11 1.5h2v3h-2zm0 18h2v3h-2zM1.5 11h3v2h-3zm18 0h3v2h-3zM4.22 5.64l1.42-1.42 2.12 2.12-1.42 1.42zm12.02 12.02 1.42-1.42 2.12 2.12-1.42 1.42zM4.22 18.36l2.12-2.12 1.42 1.42-2.12 2.12zM16.24 6.34l2.12-2.12 1.42 1.42-2.12 2.12z" /></>}
    {kind === 'cloudy' && <path d={CLOUD} />}
    {kind === 'rain' && <><path d={CLOUD} transform={SMALL_CLOUD} /><path d="M8 17.5 6.8 21.2M12.4 17.5l-1.2 3.7M16.8 17.5l-1.2 3.7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></>}
    {kind === 'snow' && <path d="M22 11h-4.17l3.24-3.24-1.41-1.42L15 11h-2V9l4.66-4.66-1.42-1.41L13 6.17V2h-2v4.17L7.76 2.93 6.34 4.34 11 9v2H9L4.34 6.34 2.93 7.76 6.17 11H2v2h4.17l-3.24 3.24 1.41 1.42L9 13h2v2l-4.66 4.66 1.42 1.41L11 17.83V22h2v-4.17l3.24 3.24 1.42-1.41L13 15v-2h2l4.66 4.66 1.41-1.42L17.83 13H22z" />}
    {kind === 'thunder' && <><path d={CLOUD} transform={SMALL_CLOUD} /><path d="M12.8 15.2 9.4 20.4h2.5l-1 3.6 4.4-5.8h-2.6l1.2-3z" /></>}
  </svg>;
}
/** その日の朝と夜の天気（マークと、その下に降水確率）。今日〜3日先で、予報が保存されている時間帯だけ出す。タップしても何も起きない。 */
function DayWeather({ date, today, weather }: { date: string; today: string; weather: Weather | null }) {
  const day = date >= today && date <= shiftDay(today, WEATHER_DAYS_AHEAD) ? weather?.days[date] : undefined;
  const parts = WEATHER_PARTS.flatMap(({ key, label }) => { const part = day?.[key]; return part ? [{ key, label, ...part }] : []; });
  if (!parts.length) return null;
  const name = parts.map(p => `${p.label} ${WEATHER_NAME[p.kind]}${p.rain === null ? '' : ` 降水確率${p.rain}%`}`).join('、');
  return <div className="day-weather" role="img" aria-label={name}>{parts.map(p => <div key={p.key} className={`weather-part weather-${p.kind}`}>
    <span className="weather-label">{p.label}</span><WeatherMark kind={p.kind} />{p.rain !== null && <span className="weather-pop">{p.rain}%</span>}
  </div>)}</div>;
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
/** 件数バッジ（リスト：未完了の数、毎日：今日まだオンにしていない数、定期：今日以前でまだチェックしていない数）。 */
function badgeCount(tab: Tab, data: Data, today: string): number {
  if (tab.type === 'list') return pendingCount(tab);
  if (tab.type === 'daily') return dailyPendingCount(data, today);
  if (tab.type === 'recurring') return recDueCount(data, today);
  return 0;
}

function TabBar({ tabs, activeId, onSelect, onMenu, badge }: { tabs: Tab[]; activeId: string; onSelect: (id: string) => void; onMenu: () => void; badge: (tab: Tab) => number }) {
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
        const n = badge(tab);
        return <button key={tab.id} type="button" role="tab" aria-selected={tab.id === activeId} className={`tab${tab.id === activeId ? ' active' : ''}`} data-id={tab.id} onClick={() => onSelect(tab.id)}>
          <span className="tab-label">{tabTitle(tab)}</span>
          {n > 0 && <span className="badge" aria-label={`${n}件`}>{n}</span>}
        </button>;
      })}
    </div>
    <button type="button" className="menu-btn" aria-label="メニュー" onClick={onMenu}><Icon name="more" /></button>
  </nav>;
}

/* ---------- メモタブ ---------- */
/**
 * 入力欄は、いつも置いたままにする（日本語入力のしくみは変えない）。先頭が「# 」の行があるメモは、入力中でないとき、
 * 入力欄を透明にして、同じ位置に「# 」を隠して太字にした表示を重ねる。
 */
function MemoView({ tab, preview, onText }: { tab: MemoTab; preview: boolean; onText: (text: string) => void }) {
  const ref = useRef<HTMLTextAreaElement>(null), view = useRef<HTMLDivElement>(null), selecting = useRef(false), pressedAt = useRef(0);
  const [editing, setEditing] = useState(false), [boldOn, setBoldOn] = useState(false), [top, setTop] = useState(0);
  const text = tab.text.replace(/\r\n?/g, '\n'), shown = !editing && hasBoldLine(text);
  useLayoutEffect(() => {
    const ta = ref.current!;
    if (document.activeElement !== ta && ta.value !== text) ta.value = text; // インポートなどで中身が入れ替わったとき
    autoGrow(ta);
  }, [text]);
  const checkBold = () => { const ta = ref.current!; setBoldOn(isBoldAt(ta.value, ta.selectionStart, ta.selectionEnd)); };
  useEffect(() => {
    if (!editing) return;
    const viewport = window.visualViewport, ta = ref.current!;
    const keyboard = () => !!viewport && window.innerHeight - viewport.height * viewport.scale > 120;
    let opened = keyboard(), timer = 0;
    // キーボードを閉じたら（Android の戻る操作など。入力欄のカーソルは残る）入力を終える。切り替えの途中の一瞬は待つ
    const resize = () => {
      clearTimeout(timer);
      if (keyboard()) opened = true;
      else if (opened) timer = window.setTimeout(() => { if (!keyboard()) ta.blur(); }, 200);
    };
    const hidden = () => { if (document.visibilityState === 'hidden') ta.blur(); };
    document.addEventListener('selectionchange', checkBold);
    document.addEventListener('visibilitychange', hidden);
    viewport?.addEventListener('resize', resize);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('selectionchange', checkBold);
      document.removeEventListener('visibilitychange', hidden);
      viewport?.removeEventListener('resize', resize);
    };
  }, [editing]);
  /** 太字を付け外しする（普通の入力と同じく保存する。入力欄のカーソルは外さない）。 */
  const toggle = () => {
    const ta = ref.current!, next = toggleBold(ta.value, ta.selectionStart, ta.selectionEnd), direction = ta.selectionDirection;
    ta.value = next.text;
    ta.setSelectionRange(next.start, next.end, direction);
    autoGrow(ta); onText(next.text); checkBold();
  };
  return <div className="card memo-card" onPointerDownCapture={e => { selecting.current = !window.getSelection()?.isCollapsed; pressedAt.current = e.timeStamp; }} onClick={e => {
    // 表示や、空いている部分をタップしても入力できる（入力中なら、入力を終えるだけ。長押しは文字の選択に使い、文字を選んでいたときは選択をやめるだけ）
    const ta = ref.current!, inView = !!view.current?.contains(e.target as Node);
    if (preview || typingAtDown || !(inView || e.target === e.currentTarget)) return;
    if (inView && (e.timeStamp - pressedAt.current >= LONG_PRESS_MS || selecting.current || !window.getSelection()?.isCollapsed)) return;
    const hit = inView ? document.caretRangeFromPoint(e.clientX, e.clientY) : null;
    if (hit && view.current!.contains(hit.startContainer)) {
      const before = document.createRange();
      before.setStart(view.current!, 0); before.setEnd(hit.startContainer, hit.startOffset);
      const pos = memoOffset(ta.value, before.toString().length);
      ta.setSelectionRange(pos, pos);
    } else caretToEnd(ta);
    ta.focus({ preventScroll: inView });
  }}>
    <div className="memo-body">
      <textarea ref={ref} className={`memo-text${shown ? ' covered' : ''}`} placeholder="メモ" aria-label="メモ" defaultValue={text} readOnly={preview} tabIndex={preview ? -1 : undefined}
        onFocus={() => { if (preview) return; setTop(tabbarBottom()); setEditing(true); checkBold(); }}
        onBlur={e => { if (document.activeElement !== e.currentTarget) setEditing(false); }}
        onInput={e => { autoGrow(e.currentTarget); onText(e.currentTarget.value); checkBold(); }} />
      {shown && <div ref={view} className="memo-view" aria-hidden="true">{memoLines(text).map((line, i) => <Fragment key={i}>{i > 0 && '\n'}{line.bold ? <b>{line.text}</b> : line.text}</Fragment>)}</div>}
    </div>
    {editing && <div className="memo-tools"><button type="button" className={`memo-bold${boldOn ? ' on' : ''}`} style={{ top: top + 6 }} data-keep aria-label="太字" aria-pressed={boldOn} onClick={toggle}>B</button></div>}
  </div>;
}

/* ---------- リストタブ ---------- */
type ListRole = 'todoParent' | 'todoChild' | 'doneParent' | 'doneChild';
function ListView({ tab, preview, isOpen, setOpen, change, latest, openPopup }: {
  tab: ListTab; preview: boolean;
  isOpen: (id: string) => boolean; setOpen: (id: string, open: boolean) => void; // 子項目の開閉（初めは折りたたみ。保存しない）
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
  const openRowMenu = (key: string, role: ListRole, x: number, y: number) => {
    const t = latest();
    if (!t) return;
    const items: PopupItem[] = [];
    if (role === 'todoParent') {
      items.push({ label: 'インデント', disabled: !canIndent(t, key), run: () => {
        change(x => indentItem(x, key));
        // 折りたたんでいる親の子にしたときは、入れた項目が見えるようにその親を開く
        const f = latest() && findItem(latest()!, key);
        if (f?.parentId) setOpen(f.parentId, true);
      } });
      if (t.todo.find(p => p.id === key)?.children.some(c => c.done)) items.push({ label: 'チェック済みの子項目を削除', danger: true, run: () => change(x => clearDoneChildren(x, key)) });
    } else if (role === 'todoChild') items.push({ label: 'インデント解除', run: () => change(x => outdentItem(x, key)) });
    items.push({ label: '削除', danger: true, run: () => change(x => deleteItem(x, key)) });
    setPressed(key);
    openPopup({ items, x, y, onClose: () => setPressed(null) });
  };

  const renderRow = (item: ListChild, role: ListRole, parentId: string | null, kids = 0) => {
    const child = parentId !== null, open = kids > 0 && isOpen(item.id);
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
        {/* 子項目の開閉。入力中に押したときは、先に入力を確定する（data-keep を付けないので、共通の処理で確定される） */}
        {kids > 0 && <button type="button" className={`fold${open ? ' open' : ''}`} aria-expanded={open} tabIndex={preview ? -1 : undefined}
          aria-label={open ? '子項目を隠す' : `子項目を表示（${kids}件）`} onClick={preview ? undefined : () => setOpen(item.id, !open)}>
          {!open && <span className="fold-count">{kids}</span>}
          <svg className="fold-mark" viewBox="0 0 24 24" aria-hidden="true"><path d="M9.5 6.5L15 12l-5.5 5.5" /></svg>
        </button>}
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
    if (!row || !(e.target as Element).closest('.text')) return;
    const id = row.dataset.id!, roleOf = (): ListRole => {
      const f = findItem(latest()!, id);
      return f ? `${f.section}${f.parentId ? 'Child' : 'Parent'}` as ListRole : 'doneParent';
    };
    startPress(e, row, y => { openRowMenu(id, roleOf(), press?.x ?? e.clientX, y); return 'menu'; });
  };

  return <div ref={root} className="list" onPointerDown={onTextPress}>
    {tab.todo.length > 0 && <div className="card todo-card">
      {tab.todo.map(p => [renderRow(p, 'todoParent', null, p.children.length), ...(isOpen(p.id) ? p.children.map(c => renderRow(c, 'todoChild', p.id)) : [])])}
    </div>}
    {/* チェック済みのまとまり（いつも下に出す） */}
    {tab.done.length > 0 && <div className="card done-card">
      {tab.done.map(p => [renderRow(p, 'doneParent', null, p.children.length), ...(isOpen(p.id) ? p.children.map(c => renderRow(c, 'doneChild', p.id)) : [])])}
    </div>}
    <div className="blank" onClick={() => { if (!preview && !typingAtDown) add(); }} />
    <button type="button" className="fab" data-keep aria-label="項目を追加" tabIndex={preview ? -1 : undefined} onClick={preview ? undefined : add}><Icon name="add" /></button>
  </div>;
}

/* ---------- 毎日タブ ---------- */
/** 毎日の1行（行のどこを押してもオン・オフが切り替わる）。メイン画面と履歴で共通。 */
function DailyRow({ name, on, onToggle }: { name: string; on: boolean; onToggle?: () => void }) {
  return <div className={`row daily-row${on ? ' on' : ''}`} role="switch" aria-checked={on} aria-label={name} onClick={onToggle}>
    <div className="row-main"><div className="text">{name}</div><div className="switch"><div className="knob" /></div></div>
  </div>;
}

function DailyView({ data, today, preview, update }: { data: Data; today: string; preview: boolean; update: (fn: (d: Data) => Data) => void }) {
  const items = dailyItemsOn(data, today);
  return <>
    <div className="daily-today">{dateLabel(today, today)}</div>
    {items.length
      ? <div className="card">{items.map(it => <DailyRow key={it.id} name={it.name} on={isDailyChecked(data, today, it.id)}
        onToggle={preview ? undefined : () => update(d => setDailyCheck(d, today, it.id, !isDailyChecked(d, today, it.id)))} />)}</div>
      : <div className="rec-empty">⋮ の「毎日の編集」から項目を追加</div>}
  </>;
}

/* ---------- 定期タブ ---------- */
function CheckMark() { return <><div className="ring" /><Icon name="check" /></>; }

function RecurringView({ data, today, preview, update, scrollKey }: { data: Data; today: string; preview: boolean; update: (fn: (d: Data) => Data) => void; scrollKey: number }) {
  const root = useRef<HTMLDivElement>(null);
  const occ = allOccurrences(data, today);
  // 直近の未実行の予定が、タブ列のすぐ下に来るようにスクロールする（隣のタブとして見せるときも同じ位置）
  useLayoutEffect(() => {
    const el = root.current, target = el?.querySelector<HTMLElement>('.rec-row:not(.done)');
    if (!el || !target) return;
    const label = el.querySelector<HTMLElement>(`.rec-date[data-date="${target.dataset.date}"]`) ?? target;
    const peek = el.closest<HTMLElement>('.peek');
    if (peek) peek.scrollTop = Math.max(0, label.getBoundingClientRect().top - peek.getBoundingClientRect().top + peek.scrollTop - 4);
    else window.scrollTo(0, Math.max(0, label.getBoundingClientRect().top + window.scrollY - tabbarBottom() - 4));
  }, [scrollKey]);
  if (!occ.length) {
    return <div className="rec-empty">{data.recurring.rules.some(r => r.name) ? '今年の予定はありません' : '⋮ の「定期の編集」から、定期的な予定を登録できます'}</div>;
  }
  const days: { date: string; list: typeof occ }[] = [];
  for (const o of occ) {
    if (days.at(-1)?.date !== o.date) days.push({ date: o.date, list: [] });
    days.at(-1)!.list.push(o);
  }
  return <div ref={root} className="rec-list">
    {days.map(day => <section key={day.date}>
      <div className={`rec-date${day.date === today ? ' today' : ''}`} data-date={day.date}>{dateLabel(day.date, today)}</div>
      <div className="card rec-day">{day.list.map(o => {
        const done = !!data.recurring.checks[o.key];
        return <div key={o.key} className={`row rec-row${done ? ' done' : ''}${!done && o.date < today ? ' overdue' : ''}`} data-date={o.date}>
          <div className="row-main">
            <div className="check" role="checkbox" aria-checked={done} aria-label={`${o.rule.name}（${dateLabel(o.date, today)}）`}
              onClick={preview ? undefined : () => update(d => toggleOccurrence(d, o.key))}><CheckMark /></div>
            <div className="text">{o.rule.name}</div>
          </div>
        </div>;
      })}</div>
    </section>)}
    <div className="rec-spacer" />
  </div>;
}

/* ---------- 全画面の画面（編集画面・詳細画面）。タブ列の下に出し、戻る操作で閉じる ---------- */
function Screen({ title, onBack, children }: { title: string; onBack: () => void; children: ReactNode }) {
  useBackLayer(true, onBack);
  const [top, setTop] = useState(tabbarBottom);
  useEffect(() => { const resize = () => setTop(tabbarBottom()); window.addEventListener('resize', resize); return () => window.removeEventListener('resize', resize); }, []);
  const [shown, setShown] = useState(false);
  useEffect(() => { const id = requestAnimationFrame(() => requestAnimationFrame(() => setShown(true))); return () => cancelAnimationFrame(id); }, []);
  return <div className={`screen${shown ? ' show' : ''}`} style={{ top }} role="dialog" aria-label={title}
    onContextMenu={e => { if (!(e.target as Element).closest('textarea')) e.preventDefault(); }}>
    <div className="screen-head">
      <button type="button" className="icon-btn" aria-label="戻る" onClick={requestBack}><Icon name="back" /></button>
      <div className="screen-title">{title}</div>
    </div>
    {children}
  </div>;
}

/** 毎日の編集画面（［項目］と［履歴］）。 */
const HISTORY_CHUNK = 60; // 履歴は下にスクロールするたびに、この日数ずつ描き足す
function DailyEditor({ data, today, update, latest, openPopup, onBack }: {
  data: Data; today: string; update: (fn: (d: Data) => Data, immediate?: boolean) => void; latest: () => Data; openPopup: (p: PopupState) => void; onBack: () => void;
}) {
  const [mode, setMode] = useState<'items' | 'history'>('items');
  const [editId, setEditId] = useState<string | null>(null);
  const [pressed, setPressed] = useState<string | null>(null);
  const [shownDays, setShownDays] = useState(HISTORY_CHUNK);
  const session = useRef<{ id: string; orig: string; text: string } | null>(null);
  const body = useRef<HTMLDivElement>(null), list = useRef<HTMLDivElement>(null);
  const todayRef = useRef(today);
  todayRef.current = today;

  /** 入力を確定する。空なら項目を削除する（リストと同じ）。 */
  const commit = () => {
    const s = session.current;
    if (!s) return;
    session.current = null;
    update(d => commitDailyItem(d, s.id, s.text, s.orig, todayRef.current));
  };
  const commitRef = useRef(commit);
  commitRef.current = commit;
  useEffect(() => () => commitRef.current(), []); // 画面を閉じたら確定する
  const begin = (id: string, orig: string) => { session.current = { id, orig, text: orig }; setEditId(id); };
  const startEdit = (id: string) => {
    if (session.current?.id === id) return;
    commit();
    const it = latest().daily.items.find(x => x.id === id && !x.deleted);
    if (it) begin(id, it.name); else setEditId(null);
  };
  const endEdit = (id: string) => { if (session.current?.id !== id) return; commit(); setEditId(null); };
  const add = () => {
    commit();
    const id = createId();
    update(d => newDailyItem(d, id, today));
    begin(id, '');
    requestAnimationFrame(() => list.current?.querySelector(`.row[data-id="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'nearest' }));
  };
  /** 改行で確定し、すぐ下に次の項目を作る。 */
  const enter = (id: string, ta: HTMLTextAreaElement) => {
    const s = session.current;
    if (!s || s.id !== id) return;
    const name = cleanText(s.text);
    if (!name) { ta.blur(); return; }
    session.current = null;
    const nid = createId();
    update(d => newDailyItem(setDailyName(d, id, name, s.orig), nid, today, id));
    begin(nid, '');
  };
  const startDrag = (id: string, y: number): Sorter | null => {
    const rows = [...list.current!.querySelectorAll<HTMLElement>('.row')];
    const index = rows.findIndex(r => r.dataset.id === id), box = body.current!;
    if (index < 0) return null;
    return createSorter({
      groups: rows.map(r => [r]), index, clientY: y, scroller: box,
      edges: () => { const b = box.getBoundingClientRect(); return { top: b.top, bottom: b.bottom }; },
      onDrop: (a, b) => update(d => moveDailyItem(d, a, b)),
    });
  };
  const openMenu = (id: string, x: number, y: number) => {
    setPressed(id);
    openPopup({ items: [{ label: '削除', danger: true, run: () => update(d => deleteDailyItem(d, id, todayRef.current)) }], x, y, onClose: () => setPressed(null) });
  };
  const switchMode = (m: 'items' | 'history') => {
    blurActive();
    setMode(m);
    if (body.current) body.current.scrollTop = 0;
  };

  const items = data.daily.items.filter(x => !x.deleted);
  const first = dailyFirstDay(data);
  const days: string[] = [];
  if (mode === 'history' && first) for (let i = 0; i < shownDays; i++) { const d = daysBefore(today, i); if (d < first) break; days.push(d); }
  return <Screen title="毎日の編集" onBack={onBack}>
    <div className="segments" role="tablist">
      <button type="button" role="tab" aria-selected={mode === 'items'} className={mode === 'items' ? 'on' : ''} onClick={() => switchMode('items')}>項目</button>
      <button type="button" role="tab" aria-selected={mode === 'history'} className={mode === 'history' ? 'on' : ''} onClick={() => switchMode('history')}>履歴</button>
    </div>
    <div ref={body} className="screen-body" onScroll={e => {
      const b = e.currentTarget;
      if (mode === 'history' && b.scrollTop + b.clientHeight > b.scrollHeight - 1000 && first && daysBefore(today, shownDays) >= first) setShownDays(n => n + HISTORY_CHUNK);
    }}>
      {mode === 'items' ? <>
        {items.length > 0 && <div ref={list} className="card">{items.map(it => <div key={it.id} className={`row daily-item${pressed === it.id ? ' pressed' : ''}`} data-id={it.id}>
          <div className="row-main">
            {editId === it.id
              ? <EditBox className="text" value={it.name} label="項目" enterKeyHint="next"
                onText={text => { const s = session.current; if (s?.id === it.id) { s.text = text; update(d => setDailyName(d, it.id, text, s.orig), false); } }}
                onEnter={ta => enter(it.id, ta)} onDone={() => endEdit(it.id)} />
              : <div className="text" data-keep onClick={() => startEdit(it.id)}
                onPointerDown={e => startPress(e, e.currentTarget.closest<HTMLElement>('.row')!, y => { openMenu(it.id, press?.x ?? e.clientX, y); return 'menu'; })}>{it.name}</div>}
            <div className="handle" aria-label="長押しで並び替え" onPointerDown={e => startPress(e, e.currentTarget.closest<HTMLElement>('.row')!, y => startDrag(it.id, y))}><Icon name="handle" /></div>
          </div>
        </div>)}</div>}
        {items.length === 0 && <div className="rec-empty">右下の＋ボタンで、毎日やることを追加します</div>}
      </> : <>
        {!first && <div className="rec-empty">項目を追加すると、ここに毎日の結果が並びます</div>}
        {days.map((date, i) => {
          const dayItems = dailyItemsOn(data, date);
          return <section key={date} className="daily-day">
            <div className={`rec-date${i === 0 ? ' today' : ''}`}><span>{dateLabel(date, today)}</span><span className="daily-count">{dailyDoneCount(data, date)}/{dayItems.length}</span></div>
            {dayItems.length > 0 && <div className="card">{dayItems.map(it => <DailyRow key={it.id} name={it.name} on={isDailyChecked(data, date, it.id)}
              onToggle={() => update(d => setDailyCheck(d, date, it.id, !isDailyChecked(d, date, it.id)))} />)}</div>}
          </section>;
        })}
      </>}
    </div>
    {mode === 'items' && <button type="button" className="fab" data-keep aria-label="項目を追加" onClick={add}><Icon name="add" size={28} /></button>}
  </Screen>;
}

/** 定期の編集画面（登録した項目の一覧）。 */
function RecEditor({ data, update, openPopup, onOpen, onNew, onBack }: {
  data: Data; update: (fn: (d: Data) => Data) => void; openPopup: (p: PopupState) => void;
  onOpen: (id: string) => void; onNew: () => void; onBack: () => void;
}) {
  const [pressed, setPressed] = useState<string | null>(null);
  const body = useRef<HTMLDivElement>(null), list = useRef<HTMLDivElement>(null);
  const rules = data.recurring.rules.filter(r => r.name);
  const startDrag = (id: string, y: number): Sorter | null => {
    const rows = [...list.current!.querySelectorAll<HTMLElement>('.rule-row')];
    const index = rows.findIndex(r => r.dataset.id === id), box = body.current!;
    if (index < 0) return null;
    return createSorter({
      groups: rows.map(r => [r]), index, clientY: y, scroller: box,
      edges: () => { const b = box.getBoundingClientRect(); return { top: b.top, bottom: b.bottom }; },
      onDrop: (a, b) => update(d => moveRule(d, a, b)),
    });
  };
  return <Screen title="定期の編集" onBack={onBack}>
    <div ref={body} className="screen-body">
      {rules.length > 0
        ? <div ref={list} className="card rule-card">{rules.map(r => <div key={r.id} className={`row rule-row${pressed === r.id ? ' pressed' : ''}`} data-id={r.id}>
          <div className="row-main">
            <div className="rule-text" role="button" onClick={() => onOpen(r.id)}
              onPointerDown={e => startPress(e, e.currentTarget.closest<HTMLElement>('.row')!, y => {
                setPressed(r.id);
                openPopup({ items: [{ label: '削除', danger: true, run: () => update(d => deleteRule(d, r.id)) }], x: press?.x ?? e.clientX, y, onClose: () => setPressed(null) });
                return 'menu';
              })}>
              <div className="rule-name">{r.name}</div>
              <div className="rule-desc">{ruleText(curRule(r))}</div>
            </div>
            <div className="handle" aria-label="長押しで並び替え" onPointerDown={e => startPress(e, e.currentTarget.closest<HTMLElement>('.row')!, y => startDrag(r.id, y))}><Icon name="handle" /></div>
          </div>
        </div>)}</div>
        : <div className="rec-empty">右下の＋ボタンで、定期的な予定を登録します</div>}
    </div>
    <button type="button" className="fab" aria-label="予定を追加" onClick={onNew}><Icon name="add" size={28} /></button>
  </Screen>;
}

/** 定期の詳細画面（登録・変更）：項目名・ルールと、その項目の予定日の一覧。 */
function RuleDetail({ data, today, ruleId, isNew, update, onBack }: {
  data: Data; today: string; ruleId: string; isNew: boolean; update: (fn: (d: Data) => Data, immediate?: boolean) => void; onBack: () => void;
}) {
  const nameRef = useRef<HTMLTextAreaElement>(null);
  const rule = data.recurring.rules.find(r => r.id === ruleId);
  useLayoutEffect(() => {
    const ta = nameRef.current;
    if (!ta) return;
    autoGrow(ta);
    if (isNew) ta.focus();
    return listenEnter(ta, () => ta.blur());
  }, []);
  const title = isNew ? '予定の登録' : '予定の詳細';
  if (!rule) return <Screen title={title} onBack={onBack}><div className="screen-body" /></Screen>;
  const e = curRule(rule);
  const change = (patch: Parameters<typeof changeRule>[2]) => update(d => changeRule(d, ruleId, patch, today));
  const chip = (label: string, on: boolean, onClick: () => void) => <button key={label} type="button" className={`chip${on ? ' on' : ''}`} aria-pressed={on} onClick={onClick}>{label}</button>;
  const dates = occurrencesOf(rule, today);
  return <Screen title={title} onBack={onBack}>
    <div className="screen-body">
      <div className="field">
        <div className="field-label">項目名</div>
        <textarea ref={nameRef} className="field-input" rows={1} enterKeyHint="done" placeholder="項目名（例：洗濯機の槽洗浄）" aria-label="項目名" defaultValue={rule.name}
          onInput={ev => { autoGrow(ev.currentTarget); const v = ev.currentTarget.value; update(d => setRuleName(d, ruleId, v), false); }} />
      </div>
      <div className="field">
        <div className="field-label">月</div>
        <div className="chips">{MONTH_PRESETS.map(p => chip(p.label, sameSet(e.months, p.months), () => change({ months: p.months })))}</div>
        <div className="chips months">{ALL_MONTHS.map(m => chip(`${m}月`, e.months.includes(m), () => {
          const ms = e.months.includes(m) ? e.months.filter(x => x !== m) : [...e.months, m];
          if (ms.length) change({ months: ms }); // 0か月にはできない
        }))}</div>
      </div>
      <div className="field"><div className="field-label">週</div><div className="chips">{[1, 2, 3, 4, 5].map(w => chip(WEEK_LABEL[w], e.week === w, () => change({ week: w })))}</div></div>
      <div className="field"><div className="field-label">曜日</div><div className="chips">{[0, 1, 2, 3, 4, 5, 6].map(d => chip(DOW[d], e.dow === d, () => change({ dow: d })))}</div></div>
      <div className="rule-summary">{ruleText(e)}</div>
      <div className="field-label section">予定</div>
      <div className="card occ-card">{dates.length ? dates.map(d => {
        const done = !!data.recurring.checks[occKey(rule, d)];
        return <div key={d} className={`row rec-row static${done ? ' done' : ''}${!done && d < today ? ' overdue' : ''}`}>
          <div className="row-main"><div className="check"><CheckMark /></div><div className="text">{dateLabel(d, today)}</div></div>
        </div>;
      }) : <div className="rec-empty small">今年の予定はありません</div>}</div>
    </div>
  </Screen>;
}

/* ---------- 予定（カレンダー・予定一覧・日別画面）。見た目と動きは予定アプリと同じ ---------- */
type SchedTab = 'calendar' | 'agenda';
type Month = { y: number; m: number };   // m は1〜12
const monthOf = (k: string): Month => { const { y, m } = parseKey(k); return { y, m }; };
const addMonth = (mo: Month, n: number): Month => { const x = new Date(mo.y, mo.m - 1 + n, 1); return { y: x.getFullYear(), m: x.getMonth() + 1 }; };
const WEEK_HEAD = ['月', '火', '水', '木', '金', '土', '日'];
const weekdayClass = (k: string) => `weekday-${(dowOfKey(k) + 6) % 7}`;  // 5：土曜、6：日曜の色
const MONTH_SWIPE = 50;  // 月・日付の切り替え：この距離以上動かし、主な向きの動きがもう一方の1.5倍以上のとき

/** カレンダー（月表示）。上スワイプで翌月、下スワイプで前月。スライドするのは日付のマスだけ。 */
function CalendarView({ data, today, month, preview, onMonth, onOpen, onCountdown }: {
  data: Data; today: string; month: Month; preview: boolean; onMonth: (m: Month) => void; onOpen: (k: string) => void; onCountdown: (c: Countdown) => void;
}) {
  const grid = useRef<HTMLDivElement>(null), slide = useRef<'' | 'up' | 'down'>('');
  const start = useRef<{ pid: number; x: number; y: number } | null>(null);
  const shift = (n: number) => { slide.current = n > 0 ? 'up' : 'down'; onMonth(addMonth(month, n)); };
  // 日付のマスは作り直さず（触れている要素を消さないため）、アニメーションだけをやり直す
  useLayoutEffect(() => {
    const el = grid.current;
    if (!el) return;
    el.classList.remove('slide-up', 'slide-down');
    if (slide.current) { void el.offsetWidth; el.classList.add(`slide-${slide.current}`); slide.current = ''; }
  }, [month.y, month.m]);
  const thisMonth = monthOf(today), isThisMonth = month.y === thisMonth.y && month.m === thisMonth.m;
  const countdowns = sortedCountdowns(data, today);
  const swipe = {
    onPointerDown: preview ? undefined : (e: ReactPointerEvent) => {
      // 画面の左右の端から始めた操作は扱わない（Android の戻る操作と区別）
      start.current = !e.isPrimary || (e.pointerType === 'mouse' && e.button !== 0) || e.clientX < EDGE || e.clientX > window.innerWidth - EDGE ? null : { pid: e.pointerId, x: e.clientX, y: e.clientY };
    },
    onPointerUp: preview ? undefined : (e: ReactPointerEvent) => {
      const s = start.current;
      start.current = null;
      if (!s || s.pid !== e.pointerId) return;
      const dx = e.clientX - s.x, dy = e.clientY - s.y;
      if (Math.abs(dy) >= MONTH_SWIPE && Math.abs(dy) >= 1.5 * Math.abs(dx)) { suppressNextClick = true; shift(dy < 0 ? 1 : -1); } // スワイプでは日付を開かない
    },
    onPointerCancel: () => { start.current = null; },
  };
  return <><section className={`sch calendar${countdowns.length ? ' has-countdown' : ''}`} aria-label="月間カレンダー" {...swipe}>
    <div className="month-navigation">
      <div><span className="year-label">{month.y}</span><h2>{month.m}<span>月</span></h2></div>
      <div className="month-controls">{!isThisMonth && <button type="button" className="today-button" tabIndex={preview ? -1 : undefined}
        onClick={preview ? undefined : () => { slide.current = ''; onMonth(thisMonth); }}>今月に戻る</button>}</div>
    </div>
    <div className="weekday-grid">{WEEK_HEAD.map((w, i) => <span key={w} className={`weekday-${i}`}>{w}</span>)}</div>
    <div className="calendar-clip"><div ref={grid} className="calendar-grid">{calendarDays(month.y, month.m).map(k => {
      const has = hasSchedule(data, k), outside = parseKey(k).m !== month.m, star = !outside && countdowns.some(c => c.date === k);
      return <button key={k} type="button" className={`calendar-day ${weekdayClass(k)}${outside ? ' outside-month' : ''}${k === today ? ' is-today' : ''}`}
        aria-label={`${k}${k === today ? ' 今日' : ''}${has ? ' 予定あり' : ''}${star ? ' カウントダウンの日' : ''}`} tabIndex={preview ? -1 : undefined} onClick={preview ? undefined : () => onOpen(k)}>
        <span className="day-number">{parseKey(k).d}</span>
        {star ? <span className="countdown-star"><Icon name="star" size={12} /></span> : <span className={`event-dot${has ? ' visible' : ''}`} aria-hidden="true" />}
      </button>;
    })}</div></div>
  </section>
  {countdowns.length > 0 && <div className="countdowns">
    {countdowns.map(c => <CountdownCard key={c.id} countdown={c} today={today} preview={preview} onOpen={() => onCountdown(c)} />)}
    <div className="calendar-rest" {...swipe} />
  </div>}</>;
}
/** 指定した日までの日数のカード。タップで修正する。この上の上下スワイプでは月を切り替えない（カレンダーの外に置く）。 */
function CountdownCard({ countdown: { date, name }, today, preview, onOpen }: { countdown: Countdown; today: string; preview: boolean; onOpen: () => void }) {
  const days = daysUntil(date, today), label = dayLabel(date);
  return <button type="button" className="card countdown" tabIndex={preview ? -1 : undefined} onClick={preview ? undefined : onOpen}
    aria-label={`カウントダウン　${name ? `${name}　${label}` : `${label}まで`}　${days ? `あと${days}日` : '今日です'}`}>
    <span className="countdown-mark"><Icon name="star" size={14} /></span>
    <span className="countdown-main">
      {name ? <><span className="countdown-name">{name}</span><span className="countdown-date">{label}</span></> : <span className="countdown-only">{label}まで</span>}
    </span>
    <span className="countdown-days">{days ? <>あと<strong>{days}</strong>日</> : <strong className="countdown-today">今日です</strong>}</span>
  </button>;
}
/** 「カウントダウン」の画面（⋮ メニューから）：近い順の一覧。5つあるときは ＋ ボタンを出さない。 */
function CountdownList({ data, today, onOpen, onBack }: { data: Data; today: string; onOpen: (state: CountdownEditorState) => void; onBack: () => void }) {
  const list = sortedCountdowns(data, today);
  return <Screen title="カウントダウン" onBack={onBack}>
    <div className="screen-body sch">
      {list.length ? <div className="card">{list.map(c => <button key={c.id} type="button" className="cash-row countdown-row" aria-label={[dayLabel(c.date), c.name].filter(Boolean).join('　')} onClick={() => onOpen({ mode: 'edit', value: c })}>
        <span className="countdown-row-date">{dayLabel(c.date)}</span><span className="cash-memo">{c.name}</span>
      </button>)}</div> : <div className="rec-empty">カウントダウンはありません</div>}
    </div>
    {list.length < COUNTDOWN_MAX && <button type="button" className="fab" aria-label="カウントダウンを追加" onClick={() => onOpen({ mode: 'new', value: { id: createId(), date: today, name: '' } })}><Icon name="add" size={28} /></button>}
  </Screen>;
}
/** カウントダウンの日付と名前の入力カード（一覧の ＋・項目、カレンダーの下のカードから）。 */
type CountdownEditorState = { mode: 'new' | 'edit'; value: Countdown };
function CountdownEditor({ state: { mode, value }, today, onSave, onDelete, onCancel }: { state: CountdownEditorState; today: string; onSave: (value: Countdown) => Promise<void>; onDelete: () => Promise<void>; onCancel: () => void }) {
  const [date, setDate] = useState(value.date), [name, setName] = useState(value.name), { error, saving, run } = useSubmit();
  const ok = /^\d{4}-\d{2}-\d{2}$/.test(date) && date >= today;
  return <Modal className="time-modal" title={`カウントダウンの${mode === 'new' ? '追加' : '修正'}`} busy={saving} onClose={onCancel}>
    <form className="entry-editor cash-editor" aria-label="カウントダウンの設定" noValidate onSubmit={e => { e.preventDefault(); if (ok) void run(() => onSave({ id: value.id, date, name })); }}>
      <fieldset disabled={saving}>
        <label className="cash-field"><span>日付</span><input aria-label="日付" type="date" min={today} required value={date} onChange={e => setDate(e.target.value)} /></label>
        <label className="cash-field"><span>名前</span><input aria-label="名前" placeholder="例：旅行（なくてもよい）" value={name} onChange={e => setName(e.target.value)} /></label>
        {!ok && <p className="field-error">今日以降の日付を選んでください。</p>}
        <div className="editor-control-row">
          <button className="primary" type="submit" disabled={!ok}>決定</button>
          <button className="secondary" type="button" onClick={onCancel}>キャンセル</button>
        </div>
        {error && <p className="field-error" role="alert">{error}</p>}
        {mode === 'edit' && <button className="danger text-button" type="button" onClick={() => void run(onDelete)}>削除</button>}
      </fieldset>
    </form>
  </Modal>;
}

/** 予定一覧：今日を初期位置に、前後の日付を縦にスクロール（表示範囲は前後90日で、スクロールに合わせて入れ替える）。 */
type ListPosition = { date: string; offset: number };
const LIST_RADIUS = 90, LIST_ROWS = LIST_RADIUS * 2 + 1, LIST_EDGE = 30;
const LIST_TODAY_ROW = 4; // 今日の位置から表示するときは、今日を上から4段目にする（一番上は3日前）
function AgendaView({ data, today, position, preview, onOpen }: {
  data: Data; today: string; position?: { current: ListPosition | null }; preview: boolean; onOpen: (k: string) => void;
}) {
  const own = useRef<ListPosition | null>(null), pos = position ?? own;
  const list = useRef<HTMLDivElement>(null);
  // 元の位置がなければ（今日の位置から表示するとき）、3日前の行を一番上にする。表示範囲は今まで通り今日の前後90日から始める
  const initial = useRef(pos.current ?? { date: shiftDay(today, 1 - LIST_TODAY_ROW), offset: 0 });
  const pending = useRef<ListPosition | null>(initial.current);
  const [start, setStart] = useState(() => shiftDay(pos.current ? initial.current.date : today, -LIST_RADIUS));
  const dates = Array.from({ length: LIST_ROWS }, (_, i) => shiftDay(start, i));
  const measure = () => {
    const el = list.current!, rows = el.querySelectorAll<HTMLElement>('.ten-day-row');
    const height = rows[0]?.getBoundingClientRect().height;
    if (!height) return null;
    const index = Math.min(rows.length - 1, Math.max(0, Math.floor(el.scrollTop / height)));
    return { index, date: rows[index].dataset.date!, offset: el.scrollTop - index * height };
  };
  useLayoutEffect(() => {
    const el = list.current!;
    const restore = () => {
      const anchor = pending.current ?? pos.current ?? initial.current;
      const row = el.querySelector<HTMLElement>(`[data-date="${anchor.date}"]`);
      if (!row) return;
      el.scrollTop += row.getBoundingClientRect().top - el.getBoundingClientRect().top + anchor.offset;
      pos.current = anchor; pending.current = null;
    };
    // 一覧だけをスクロールする（高さは画面の下端まで。画面全体はスクロールさせない）
    const resize = () => {
      el.style.height = `${Math.max(1, window.innerHeight - el.getBoundingClientRect().top - window.scrollY)}px`;
      if (!el.closest('.peek') && window.scrollY) window.scrollTo(0, 0);
      restore();
    };
    resize();
    window.addEventListener('resize', resize);
    return () => {
      const anchor = measure();
      if (anchor && !pending.current) pos.current = { date: anchor.date, offset: anchor.offset };
      window.removeEventListener('resize', resize);
    };
  }, [start]);
  const scroll = () => {
    if (pending.current) return;
    const anchor = measure();
    if (!anchor) return;
    pos.current = { date: anchor.date, offset: anchor.offset };
    const el = list.current!, visible = Math.ceil(el.clientHeight / el.firstElementChild!.getBoundingClientRect().height);
    if (anchor.index < LIST_EDGE || anchor.index + visible >= LIST_ROWS - LIST_EDGE) {
      pending.current = pos.current;
      setStart(shiftDay(anchor.date, -LIST_RADIUS));
    }
  };
  return <section className="sch ten-day-list" aria-label="予定一覧"><div ref={list} className="date-scroll" onScroll={scroll}>
    {dates.map(k => {
      const day = data.days[k], isToday = k === today, label = dayLabel(k);
      return <article key={k} className={`ten-day-row${isToday ? ' is-today' : ''}`} data-date={k}>
        <button type="button" className="ten-day-heading" tabIndex={preview ? -1 : undefined} onClick={preview ? undefined : () => onOpen(k)}
          aria-label={isToday ? `${label} 今日${day?.title ? ` ${day.title}` : ''}` : undefined}>
          <span className={`ten-day-date ${weekdayClass(k)}`}>{label}</span>
          {day?.title && <span className="ten-day-title">{day.title}</span>}
        </button>
      </article>;
    })}
  </div></section>;
}

/** 日付タイトル（1日1件、自由入力。入力するたびに自動保存）。 */
function DayTitle({ initial, readOnly, onChange, onFlush }: { initial: string; readOnly: boolean; onChange: (v: string) => void; onFlush: () => void }) {
  const [value, setValue] = useState(initial);
  return <input className="day-title" aria-label="日付タイトル" value={value} readOnly={readOnly} tabIndex={readOnly ? -1 : undefined}
    onChange={e => { setValue(e.target.value); onChange(e.target.value); }} onBlur={onFlush}
    onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) e.currentTarget.blur(); }} />;
}
/** 経過時間の行。タイトル（自由入力＋選択）がなければ「（30分）」だけ。タップで入力カードを開く。経過時間の値は編集させない。 */
function ElapsedContent({ title, minutes, preview, onEdit }: { title: string; minutes: number; preview: boolean; onEdit: () => void }) {
  const duration = `（${formatElapsed(minutes)}）`;
  return <button type="button" className="elapsed-content" aria-label={`${title}${duration}を編集`} tabIndex={preview ? -1 : undefined}
    onClick={preview ? undefined : onEdit}><span className="entry-title">{title}</span><span className="entry-duration">{duration}</span></button>;
}
/** 時刻・経過時間の一覧。今日の画面では、現在時刻にあたる行に「▶」を付ける。hidden の時刻と、そのすぐ下の経過時間の行は出さない。 */
function Timeline({ entries, titles, elapsedTitles, active, hidden = [], preview, onEdit, onEditElapsed }: {
  entries: Entry[]; titles: TitleOption[]; elapsedTitles: TitleOption[]; active?: string; hidden?: Entry[]; preview: boolean; onEdit: (id: string) => void; onEditElapsed: (id: string) => void;
}) {
  return <div className="timeline">{timelineRows(entries).filter(row => !hidden.some(e => e.id === row.entry.id)).map(row => {
    const key = `${row.kind}:${row.entry.id}`, title = displayTitle(row.entry, titles);
    return <div key={key} className={`timeline-row ${row.kind}-row`}>
      <span className="current-slot" aria-label={active === key ? '現在の予定' : undefined}>{active === key && <span className="current-icon">▶</span>}</span>
      {row.kind === 'time'
        // 時刻の数字からタイトル・行の右端までの全体を1つのボタンにする（「▶」の列は含めない）
        ? <button type="button" className="entry-content" aria-label={`${pointTime(row.entry)}${title ? ` ${title}` : ''}を修正`} tabIndex={preview ? -1 : undefined}
          onClick={preview ? undefined : () => onEdit(row.entry.id)}><span className="entry-time">{pointTime(row.entry)}</span><span className="entry-title">{title}</span></button>
        : <ElapsedContent title={elapsedDisplay(row.entry, elapsedTitles)} minutes={row.minutes} preview={preview} onEdit={() => onEditElapsed(row.entry.id)} />}
    </div>;
  })}</div>;
}

/**
 * 日ごとのチェックリスト（リストタブより簡単な形）。checks が false なら ○ を出さない（プリセットの編集画面）。
 * 「リスト追加」で作った直後（空の項目が1つだけ）は、その項目の入力から始める。
 */
function Checklist({ items, checks, preview = false, change }: {
  items: CheckItem[]; checks: boolean; preview?: boolean; change: (fn: (items: CheckItem[]) => CheckItem[], immediate?: boolean) => void;
}) {
  const [editId, setEditId] = useState(() => !preview && items.length === 1 && !items[0].text ? items[0].id : null);
  const session = useRef(editId); // 入力中の項目
  /** 入力を確定する。空なら項目を消す。 */
  const commit = () => {
    const id = session.current;
    if (id === null) return;
    session.current = null;
    change(list => commitCheck(list, id));
  };
  const commitRef = useRef(commit);
  commitRef.current = commit;
  useEffect(() => () => commitRef.current(), []); // 画面を閉じたら確定する
  const begin = (id: string) => { session.current = id; setEditId(id); };
  const startEdit = (id: string) => { if (session.current === id) return; commit(); begin(id); };
  const endEdit = (id: string) => { if (session.current !== id) return; commit(); setEditId(null); };
  const add = (after?: string) => { commit(); const id = createId(); change(list => insertCheck(list, id, after)); begin(id); };
  return <section className={`checklist${checks ? '' : ' plain'}`} aria-label="チェックリスト">
    <div className="checklist-head">チェックリスト</div>
    <div className="card">
      {items.map(item => <div key={item.id} className={`row${checks && item.done ? ' done' : ''}`}>
        <div className="row-main">
          {checks && <div className="check" role="checkbox" aria-checked={item.done} aria-label={item.text || '項目'} onClick={preview ? undefined : () => change(list => toggleCheck(list, item.id))}>
            <div className="ring" /><Icon name="check" />
          </div>}
          {!preview && editId === item.id
            ? <EditBox className="text" value={item.text} label="項目" enterKeyHint="next"
              onText={text => { if (session.current === item.id) change(list => setCheckText(list, item.id, text), false); }}
              onEnter={ta => { if (ta.value.trim()) add(item.id); else ta.blur(); }} onDone={() => endEdit(item.id)} />
            : <div className="text" data-keep onClick={preview ? undefined : () => startEdit(item.id)}>{item.text}</div>}
        </div>
      </div>)}
      <button type="button" className="checklist-add" data-keep tabIndex={preview ? -1 : undefined} onClick={preview ? undefined : () => add()}>＋ 項目を追加</button>
    </div>
  </section>;
}

/**
 * 日別画面。左右スワイプで日付を移る（左で翌日、右で前日）。戻る操作で開いたときの画面に戻る。
 * 「今日の予定」タブ（from が 'today'）では、← を出さず、左右スワイプはタブの移動（この画面では受け取らない）にする。
 * 「今日の予定」タブの今日では、過ぎた時刻を直前のもの以外隠し、「過去」ボタンで表示する（pastShown。タブを移ると隠した状態に戻る）。
 * ヘッダーの右端：今日以外の日を表示しているときは「今日」、「今日の予定」タブでは「翌日 ›」も出す。
 */
function DayView({ data, date, today, from, preview, db, imageVersion, weather, pastShown = false, onPast, update, flush, onBack, onMove, onToday, onAddTime, onLoadPreset, onEditTime, onEditElapsed, onImageCount }: {
  data: Data; date: string; today: string; from: SchedTab | 'today'; preview: boolean; db: AppDatabase | null; imageVersion: number; weather: Weather | null; pastShown?: boolean; onPast?: (show: boolean) => void;
  update: (fn: (d: Data) => Data, immediate?: boolean) => void; flush: () => void;
  onBack: () => void; onMove: (delta: number) => void; onToday: () => void; onAddTime: () => void; onLoadPreset: () => void; onEditTime: (id: string) => void; onEditElapsed: (id: string) => void; onImageCount?: (n: number) => void;
}) {
  const daySwipe = !preview && from !== 'today';
  const ref = useRef<HTMLElement>(null), slide = useRef<'' | 'next' | 'prev'>('');
  const start = useRef<{ pid: number; x: number; y: number } | null>(null);
  // 「▶」と残り時間のため、今日の画面を開いているときだけ分の切り替わりで現在時刻を取り直す
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    if (date !== today) return;
    const fresh = new Date();
    if (Math.floor(fresh.getTime() / 60000) !== Math.floor(now.getTime() / 60000)) { setNow(fresh); return; } // ほかの日から今日に戻ったときなど、古いままなら取り直す
    const timer = window.setTimeout(() => setNow(new Date()), 60000 - Date.now() % 60000 + 20);
    const visible = () => { if (document.visibilityState === 'visible') setNow(new Date()); };
    document.addEventListener('visibilitychange', visible);
    return () => { clearTimeout(timer); document.removeEventListener('visibilitychange', visible); };
  }, [now, date, today]);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.classList.remove('slide-next', 'slide-prev');
    if (slide.current) { void el.offsetWidth; el.classList.add(`slide-${slide.current}`); slide.current = ''; }
  }, [date]);
  const typing = () => !!(document.activeElement as Element | null)?.closest?.('input, textarea, select, [contenteditable]');
  // キーボードが実際に出ているか（見えている高さが画面より大きく減っているか）
  const keyboardOpen = () => { const vv = window.visualViewport; return typing() && !!vv && window.innerHeight - vv.height * vv.scale > 120; };
  const canSwipe = () => !document.querySelector('dialog[open]') && !keyboardOpen();
  const day = data.days[date] ?? emptyDay(), { m, d } = parseKey(date);
  const active = currentRow(date, day.entries, now), remain = date === today ? minutesToNext(date, day.entries, now) : null;
  const past = from === 'today' && date === today ? pastEntries(date, day.entries, now) : [];
  return <section ref={ref} className="sch day-detail" aria-label="日別予定"
    onPointerDown={!daySwipe ? undefined : e => {
      start.current = !e.isPrimary || (e.pointerType === 'mouse' && e.button !== 0) || e.clientX < EDGE || e.clientX > window.innerWidth - EDGE ||
        (e.target as Element).closest('input, textarea, select') || !canSwipe() ? null : { pid: e.pointerId, x: e.clientX, y: e.clientY };
    }}
    onPointerUp={!daySwipe ? undefined : e => {
      const s = start.current;
      start.current = null;
      if (!s || s.pid !== e.pointerId || !canSwipe()) return;
      const dx = e.clientX - s.x, dy = e.clientY - s.y;
      if (Math.abs(dx) < MONTH_SWIPE || Math.abs(dx) < 1.5 * Math.abs(dy)) return;
      suppressNextClick = true; // スワイプで移ったときは、時刻や経過時間の行のタップとして扱わない
      if (typing()) blurActive(); // 入力途中の内容を確定・保存してから移る
      slide.current = dx < 0 ? 'next' : 'prev';
      onMove(dx < 0 ? 1 : -1);
    }}
    onPointerCancel={() => { start.current = null; }}>
    <header className="day-head">
      {from !== 'today' && <button type="button" className="icon-button back-button" aria-label={from === 'calendar' ? 'カレンダーに戻る' : '予定一覧に戻る'} tabIndex={preview ? -1 : undefined}
        onClick={preview ? undefined : onBack}><Icon name="back" /></button>}
      <div className="header-title">
        <h1>{m}月{d}日</h1>
        <span className={`date-weekday ${weekdayClass(date)}`}>{DOW[dowOfKey(date)]}曜日{date === today ? ' ・ 今日' : ''}</span>
      </div>
      <DayWeather date={date} today={today} weather={weather} />
      {remain !== null && <div className="day-remain" role="img" aria-label={`次の予定まで${formatElapsed(remain)}`}>あと{Math.floor(remain / 60)}:{String(remain % 60).padStart(2, '0')}</div>}
      {(date !== today || from === 'today') && <div className="day-jumps">
        {date !== today && <button type="button" className="day-jump day-jump-today" tabIndex={preview ? -1 : undefined}
          onClick={preview ? undefined : () => { blurActive(); slide.current = date > today ? 'prev' : 'next'; onToday(); }}><span>今日に戻る</span></button>}
        {from === 'today' && <button type="button" className="day-jump" aria-label="翌日" tabIndex={preview ? -1 : undefined}
          onClick={preview ? undefined : () => { blurActive(); slide.current = 'next'; onMove(1); }}><span>翌日 ›</span></button>}
      </div>}
    </header>
    <div className="day-meta">
      <DayTitle key={date} initial={day.title} readOnly={preview} onChange={title => update(x => setDay(x, date, { title }), false)} onFlush={flush} />
      {past.length > 0 && <button type="button" className="day-jump day-past" tabIndex={preview ? -1 : undefined}
        onClick={preview ? undefined : () => { blurActive(); onPast?.(!pastShown); }}><span>{pastShown ? '隠す' : `過去 ${past.length}`}</span></button>}
      <button type="button" className="icon-button add-time" aria-label="時刻を追加" tabIndex={preview ? -1 : undefined} onClick={preview ? undefined : onAddTime}>＋</button>
    </div>
    <div className="schedule-area">
      {/* 時刻が1件もない今日・未来の日で、プリセットがあるときだけ */}
      {!day.entries.length && date >= today && data.presets.length > 0 && <div className="empty-day"><button type="button" className="today-button" tabIndex={preview ? -1 : undefined} onClick={preview ? undefined : onLoadPreset}>プリセットを読み込む</button></div>}
      <Timeline key={date} entries={day.entries} titles={data.titles} elapsedTitles={data.elapsedTitles} active={active} hidden={pastShown ? [] : past} preview={preview} onEdit={onEditTime} onEditElapsed={onEditElapsed} />
      {!!day.checklist?.length && <Checklist key={`checklist:${date}`} items={day.checklist} checks preview={preview} change={(fn, immediate) => update(x => changeChecklist(x, date, fn), immediate)} />}
      {!preview && db && <DayImages key={`images:${date}`} db={db} date={date} version={imageVersion} onCount={date === today ? onImageCount : undefined} />}
    </div>
  </section>;
}

/** カード（確認画面・入力カード）。予定アプリと同じ。footer はカードの外（すぐ下）に置き、その操作では閉じない。 */
function Modal({ children, title, onClose, busy = false, className = '', footer }: { children: ReactNode; title: string; onClose: () => void; busy?: boolean; className?: string; footer?: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null), outsideStart = useRef(false);
  const busyRef = useRef(busy);
  busyRef.current = busy;
  useBackLayer(true, () => { if (!busyRef.current) onClose(); });
  useLayoutEffect(() => {
    const el = ref.current!, body = document.body, root = document.documentElement;
    const x = window.scrollX, y = window.scrollY, opener = document.activeElement as HTMLElement | null;
    const previous = { position: body.style.position, top: body.style.top, left: body.style.left, width: body.style.width, overflow: root.style.overflow };
    body.style.position = 'fixed'; body.style.top = `-${y}px`; body.style.left = `-${x}px`; body.style.width = '100%'; root.style.overflow = 'hidden';
    const viewport = window.visualViewport;
    const resize = () => {
      el.style.setProperty('--modal-height', `${viewport?.height ?? window.innerHeight}px`);
      el.style.setProperty('--modal-center-y', `${(viewport?.offsetTop ?? 0) + (viewport?.height ?? window.innerHeight) / 2}px`);
    };
    resize(); el.showModal();
    viewport?.addEventListener('resize', resize); viewport?.addEventListener('scroll', resize); window.addEventListener('resize', resize);
    return () => {
      viewport?.removeEventListener('resize', resize); viewport?.removeEventListener('scroll', resize); window.removeEventListener('resize', resize);
      el.close();
      body.style.position = previous.position; body.style.top = previous.top; body.style.left = previous.left; body.style.width = previous.width; root.style.overflow = previous.overflow;
      if (opener?.isConnected) opener.focus({ preventScroll: true });
      window.scrollTo(x, y);
    };
  }, []);
  return <dialog className={`sch modal ${className}${footer ? ' has-footer' : ''}`} ref={ref} aria-label={title}
    onCancel={e => { e.preventDefault(); if (!busy) onClose(); }}
    onPointerDown={e => {
      const box = e.currentTarget.getBoundingClientRect();
      outsideStart.current = e.target === e.currentTarget && (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom);
    }}
    onClick={e => { if (outsideStart.current && e.target === e.currentTarget && !busy) onClose(); outsideStart.current = false; }}>
    <section onClick={e => e.stopPropagation()}>
      <header className="modal-header"><h2>{title}</h2><button type="button" className="icon-button" aria-label="閉じる" onClick={onClose} disabled={busy}><Icon name="close" /></button></header>
      {children}
    </section>
    {footer && <div className="modal-footer"
      onPointerDown={e => { e.stopPropagation(); outsideStart.current = e.target === e.currentTarget; }}
      onClick={e => { e.stopPropagation(); if (outsideStart.current && e.target === e.currentTarget && !busy) onClose(); outsideStart.current = false; }}>{footer}</div>}
  </dialog>;
}

/** タイトル選択（単一選択。選ばなくてもよい）。最後の「＋ 新しいタイトルを追加」から候補を追加できる。 */
const ADD_OPTION = '__add_option__';
function OptionSelect({ label, options, value, emptyLabel, onChange, onCreate, onAddingChange }: {
  label: string; options: TitleOption[]; value: string; emptyLabel: string; onChange: (id: string) => void; onCreate: (name: string) => string; onAddingChange?: (adding: boolean) => void;
}) {
  const [adding, setAdding] = useState(false), [name, setName] = useState(''), [error, setError] = useState('');
  const toggle = (next: boolean) => { setAdding(next); onAddingChange?.(next); setError(''); setName(''); };
  const create = () => {
    try { const id = onCreate(name); onChange(id); toggle(false); } catch (e) { setError((e as Error).message); }
  };
  return <div className="option-select">
    <label>{label}
      <select aria-label={label} value={value} onChange={e => {
        if (e.target.value === ADD_OPTION) toggle(true); else { onChange(e.target.value); if (adding) toggle(false); }
      }}>
        <option value="">{emptyLabel}</option>
        {options.filter(o => !o.deleted || o.id === value).map(o => <option key={o.id} value={o.id}>{o.name}</option>)}
        <option value={ADD_OPTION}>＋ 新しいタイトルを追加</option>
      </select>
    </label>
    {adding && <div className="inline-option-editor">
      <label>新しいタイトル名<input autoFocus aria-label={`新しい${label}名`} value={name} onChange={e => setName(e.target.value)} onKeyDown={e => {
        if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); create(); }
      }} /></label>
      {error && <p className="field-error" role="alert">{error}</p>}
      <div className="inline-option-actions"><button type="button" className="secondary" onClick={() => toggle(false)}>キャンセル</button><button type="button" className="primary" onClick={create}>追加</button></div>
    </div>}
  </div>;
}

const saveErrorText = (error: unknown) => (error as DOMException)?.name === 'QuotaExceededError' ? '保存容量が不足しています。' : (error as Error)?.message || '保存できませんでした。';

/** 時刻の入力（新規・修正とも同じ形式）。保存に成功してから閉じる。削除は修正カード内で確認してから行う。 */
type EntryEditorState = { date: string; mode: 'new' | 'edit'; entry: Entry };
function EntryEditor({ state, data, onSave, onCancel, onDelete, onAddList, onAddImages, deleteBlocked }: {
  state: EntryEditorState; data: Data; onSave: (entry: Entry, created: TitleOption[]) => Promise<void>; onCancel: () => void; onDelete: () => Promise<void>;
  onAddList?: () => void; // 「リスト追加」：カードを閉じてチェックリストを作る（作れないときは渡さない）
  onAddImages?: (files: File[]) => Promise<void>;
  deleteBlocked?: string; // 削除できないときの理由（プリセットの最後の時刻など）。あれば確認画面に進まず、カード内に表示する
}) {
  const [draft, setDraft] = useState({ ...state.entry }), [created, setCreated] = useState<TitleOption[]>([]);
  const [error, setError] = useState(''), [adding, setAdding] = useState(false), [confirmDelete, setConfirmDelete] = useState(false), [saving, setSaving] = useState(false);
  const locked = useRef(false), imageInput = useRef<HTMLInputElement>(null), [imageBusy, setImageBusy] = useState(false);
  // 「画像追加」：選んだ画像はその日にすぐ保存する（時刻の保存とは別）。カードと入力中の内容はそのまま残す
  const addImages = async (files: File[]) => {
    if (!onAddImages || !files.length) return;
    setImageBusy(true); setError('');
    try { await onAddImages(files); } catch (e) { setError((e as DOMException)?.name === 'QuotaExceededError' ? '保存容量が不足しています。' : (e as Error)?.message || '画像を保存できませんでした。'); }
    finally { setImageBusy(false); }
  };
  const footer = state.mode === 'new' && (onAddList || onAddImages) && !confirmDelete ? <>
    {onAddList && <button type="button" className="secondary image-add" disabled={saving || imageBusy} onClick={onAddList}>リスト追加</button>}
    {onAddImages && <><input ref={imageInput} type="file" accept="image/*" multiple hidden aria-label="画像を選択" onChange={e => { const files = Array.from(e.target.files ?? []); e.target.value = ''; void addImages(files); }} />
    <button type="button" className="secondary image-add" disabled={saving || imageBusy} onClick={() => imageInput.current?.click()}>画像追加</button></>}
  </> : undefined;
  const patch = (values: Partial<Entry>) => setDraft(old => ({ ...old, ...values }));
  const createTitle = (name: string): string => {
    const option = { id: createId(), name: name.trim() };
    saveTitle({ ...data, titles: [...data.titles, ...created] }, option); // 同じ名前などを確かめる
    setCreated(old => [...old, option]);
    return option.id;
  };
  const submit = async (deleting = false) => {
    if (locked.current) return;
    locked.current = true; setSaving(true); setError('');
    try { if (deleting) await onDelete(); else await onSave(draft, created); } catch (e) { setError(saveErrorText(e)); } finally { locked.current = false; setSaving(false); }
  };
  return <Modal className="time-modal" title={confirmDelete ? '時刻を削除' : state.mode === 'new' ? '新規時刻入力' : '時刻の修正'} busy={saving || imageBusy} onClose={onCancel} footer={footer}>
    {confirmDelete ? <>
      <p className="confirm-text">この時刻を削除しますか？</p>
      {hasElapsedTitle(state.entry) && <p className="confirm-text">経過時間タイトル「{elapsedDisplay(state.entry, data.elapsedTitles)}」も削除されます。</p>}
      {error && <p className="field-error" role="alert">{error}</p>}
      <div className="confirm-actions">
        <button type="button" className="secondary" disabled={saving} onClick={() => { setConfirmDelete(false); setError(''); }}>キャンセル</button>
        <button type="button" className="danger-fill" disabled={saving} onClick={() => void submit(true)}>削除</button>
      </div>
    </> : <form className="entry-editor" aria-label={state.mode === 'edit' ? '時刻の編集' : '時刻の追加'} noValidate onSubmit={e => { e.preventDefault(); void submit(); }}>
      <fieldset disabled={saving}>
        <div className="editor-input-row">
          <input aria-label="時刻" type="time" step="60" required value={draft.time} onChange={e => patch({ time: e.target.value })} />
          <input aria-label="自由入力タイトル" value={draft.freeTitle} onChange={e => patch({ freeTitle: e.target.value })} />
          <OptionSelect label="タイトル選択" options={[...data.titles, ...created]} value={draft.titleId ?? ''} emptyLabel="選択"
            onChange={id => patch({ titleId: id || null })} onCreate={createTitle} onAddingChange={setAdding} />
        </div>
        <div className="editor-control-row">
          <button className="primary" type="submit" disabled={adding}>決定</button>
          <button className="secondary" type="button" onClick={onCancel}>キャンセル</button>
          <label className="check-label"><input type="checkbox" checked={draft.nextDay} onChange={e => patch({ nextDay: e.target.checked })} />翌日</label>
        </div>
        {error && <p className="field-error" role="alert">{error}</p>}
        {state.mode === 'edit' && <button className="danger text-button" type="button" onClick={() => { if (deleteBlocked) { setError(deleteBlocked); return; } setError(''); setConfirmDelete(true); }}>削除</button>}
      </fieldset>
    </form>}
  </Modal>;
}

/** 経過時間タイトルの入力（時刻の入力カードと同じ形：自由入力と選択。両方空で決定するとタイトルを消す）。保存に成功してから閉じる。 */
type ElapsedEditorState = { target: 'day' | 'preset'; date: string; entry: Entry };
function ElapsedEditor({ state, data, onSave, onCancel }: {
  state: ElapsedEditorState; data: Data; onSave: (free: string, titleId: string | null, created: TitleOption[]) => Promise<void>; onCancel: () => void;
}) {
  const [free, setFree] = useState(state.entry.elapsedTitle), [titleId, setTitleId] = useState(state.entry.elapsedTitleId);
  const [created, setCreated] = useState<TitleOption[]>([]), [adding, setAdding] = useState(false);
  const { error, saving, run } = useSubmit();
  const createTitle = (name: string): string => {
    const option = { id: createId(), name: name.trim() };
    saveTitle({ ...data, elapsedTitles: [...data.elapsedTitles, ...created] }, option, 'elapsedTitles'); // 同じ名前などを確かめる
    setCreated(old => [...old, option]);
    return option.id;
  };
  return <Modal className="time-modal" title="経過時間タイトル" busy={saving} onClose={onCancel}>
    <form className="entry-editor" aria-label="経過時間タイトルの編集" noValidate onSubmit={e => { e.preventDefault(); void run(() => onSave(free, titleId, created)); }}>
      <fieldset disabled={saving}>
        <div className="editor-input-row elapsed-input-row">
          <input aria-label="自由入力タイトル" value={free} onChange={e => setFree(e.target.value)} />
          <OptionSelect label="タイトル選択" options={[...data.elapsedTitles, ...created]} value={titleId ?? ''} emptyLabel="選択"
            onChange={id => setTitleId(id || null)} onCreate={createTitle} onAddingChange={setAdding} />
        </div>
        <div className="editor-control-row">
          <button className="primary" type="submit" disabled={adding}>決定</button>
          <button className="secondary" type="button" onClick={onCancel}>キャンセル</button>
        </div>
        {error && <p className="field-error" role="alert">{error}</p>}
      </fieldset>
    </form>
  </Modal>;
}

/* ---------- 予定の追加機能（予定タイトル一覧・プリセット・画像・AI確認用コピー・全削除）。予定アプリと同じ ---------- */
/** 保存に成功してから閉じる処理をまとめる（二重押しを防ぎ、失敗時はカード内に表示）。 */
function useSubmit() {
  const [error, setError] = useState(''), [saving, setSaving] = useState(false), locked = useRef(false);
  const run = async (action: () => Promise<void>) => {
    if (locked.current) return;
    locked.current = true; setSaving(true); setError('');
    try { await action(); } catch (e) { setError(saveErrorText(e)); } finally { locked.current = false; setSaving(false); }
  };
  return { error, setError, saving, run };
}
/** つまみのドラッグで並べ替える一覧（予定タイトル一覧・画像の並び替え）。 */
function SortableList<T extends { id: string }>({ items, onChange, render, label }: { items: T[]; onChange: (items: T[]) => void; render: (item: T) => ReactNode; label: (item: T) => string }) {
  const root = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: string; target: string } | null>(null);
  const [active, setActive] = useState<string | null>(null), [target, setTarget] = useState<string | null>(null);
  const finish = (cancel: boolean) => {
    if (!cancel && drag.current) onChange(moveById(items, drag.current.id, drag.current.target));
    drag.current = null; setActive(null); setTarget(null);
  };
  return <div className="sortable-list" ref={root}>
    {items.map((item, index) => <div key={item.id} data-sort-id={item.id}
      className={`sort-row${active === item.id ? ' drag-active' : ''}${target === item.id && active !== item.id ? ' drop-target' : ''}`}>
      {render(item)}
      <button type="button" className="drag-handle icon-button" aria-label={`${label(item)}を並べ替え`} aria-pressed={active === item.id}
        onPointerDown={e => {
          if (e.button !== 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = { id: item.id, target: item.id }; setActive(item.id);
        }}
        onPointerMove={e => {
          if (!drag.current) return;
          const rows = Array.from(root.current?.querySelectorAll<HTMLElement>('[data-sort-id]') ?? []);
          const row = rows.find(r => { const box = r.getBoundingClientRect(); return e.clientY >= box.top && e.clientY <= box.bottom; });
          if (row?.dataset.sortId) { drag.current.target = row.dataset.sortId; setTarget(row.dataset.sortId); }
          // 端に近づいたら一覧をスクロールする
          const scroller = root.current?.closest<HTMLElement>('.screen-body, .image-order');
          if (scroller) {
            const box = scroller.getBoundingClientRect();
            if (e.clientY < box.top + 40) scroller.scrollTop -= 16;
            if (e.clientY > box.bottom - 40) scroller.scrollTop += 16;
          }
        }}
        onPointerUp={() => finish(false)} onPointerCancel={() => finish(true)}
        onLostPointerCapture={() => { if (drag.current) finish(true); }}
        onKeyDown={e => {
          if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
          e.preventDefault();
          const next = items[index + (e.key === 'ArrowUp' ? -1 : 1)];
          if (next) onChange(moveById(items, item.id, next.id));
        }}><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M8 6h.01M16 6h.01M8 12h.01M16 12h.01M8 18h.01M16 18h.01" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" /></svg></button>
    </div>)}
  </div>;
}

/** 予定タイトル一覧・経過時間タイトル一覧（kind で選ぶ。同じ画面）：タイトル候補の追加・名前の変更・削除・ドラッグでの並べ替え。 */
function TitleManager({ data, kind, update, onBack }: { data: Data; kind: TitleListKey; update: (fn: (d: Data) => Data) => void; onBack: () => void }) {
  const [edit, setEdit] = useState<TitleOption | null>(null), [name, setName] = useState(''), [deleting, setDeleting] = useState<TitleOption | null>(null), [error, setError] = useState('');
  return <Screen title={kind === 'titles' ? '予定タイトル一覧' : '経過時間タイトル一覧'} onBack={onBack}>
    <div className="screen-body sch manager">
      <SortableList items={activeTitles(data, kind)} onChange={items => update(d => orderTitles(d, items, kind))} label={t => t.name} render={option => <>
        <button type="button" className="option-row" onClick={() => { setEdit(option); setName(option.name); setError(''); }}>{option.name}</button>
        <button type="button" className="icon-button danger" aria-label={`${option.name}を削除`} onClick={() => setDeleting(option)}><Icon name="trash" /></button>
      </>} />
      <button type="button" className="add-option secondary" onClick={() => { setEdit({ id: createId(), name: '' }); setName(''); setError(''); }}>＋ 追加</button>
    </div>
    {edit && <Modal title={data[kind].some(t => t.id === edit.id) ? '名前を編集' : '新規追加'} onClose={() => setEdit(null)}>
      <form className="option-editor" noValidate onSubmit={e => {
        e.preventDefault();
        try { const next = saveTitle(data, { ...edit, name }, kind); update(() => next); setEdit(null); } catch (err) { setError((err as Error).message); }
      }}>
        <label>名前<input autoFocus required value={name} onChange={e => setName(e.target.value)} /></label>
        {error && <p className="field-error" role="alert">{error}</p>}
        <div className="editor-actions"><button type="button" className="secondary" onClick={() => setEdit(null)}>キャンセル</button><button type="submit" className="primary">保存</button></div>
      </form>
    </Modal>}
    {deleting && <Modal title="候補を削除" onClose={() => setDeleting(null)}>
      <p className="confirm-text">「{deleting.name}」を削除しますか？</p>
      <div className="confirm-actions"><button type="button" className="secondary" onClick={() => setDeleting(null)}>キャンセル</button>
        <button type="button" className="danger-fill" onClick={() => { update(d => removeTitle(d, deleting.id, kind)); setDeleting(null); }}>削除</button></div>
    </Modal>}
  </Screen>;
}

/** 日ごとの画像。並び順どおりに1枚ずつ縦に並べ、タイトルがあれば画像のすぐ上に出す。長押し（約0.5秒）か右クリックでメニュー。 */
const IMAGE_PRESS_MS = 500, IMAGE_PRESS_MOVE = 10;
type ImageItem = { id: string; url: string; title: string };
/** 画像のタイトル。1行に収まらないときは「…」で省略し、タップで全文と1行を切り替える。 */
function ImageTitle({ title }: { title: string }) {
  const [expanded, setExpanded] = useState(false);
  return <figcaption className={`image-title${expanded ? ' expanded' : ''}`} onClick={e => {
    const el = e.currentTarget;
    if (expanded || el.scrollWidth > el.clientWidth + 1) setExpanded(!expanded);
  }}>{title}</figcaption>;
}
function ImageTitleEditor({ item, onSave, onCancel }: { item: ImageItem; onSave: (title: string) => Promise<void>; onCancel: () => void }) {
  const [title, setTitle] = useState(item.title), { error, saving, run } = useSubmit();
  const submit = () => void run(() => onSave(title));
  return <Modal className="time-modal" title="タイトル変更" busy={saving} onClose={onCancel}>
    <form className="option-editor" noValidate onSubmit={e => { e.preventDefault(); submit(); }}><label>タイトル<input autoFocus aria-label="タイトル" value={title} disabled={saving} onChange={e => setTitle(e.target.value)} /></label></form>
    {error && <p className="field-error" role="alert">{error}</p>}
    <div className="confirm-actions"><button type="button" className="secondary" disabled={saving} onClick={onCancel}>キャンセル</button><button type="button" className="primary" disabled={saving} onClick={submit}>決定</button></div>
  </Modal>;
}
function ImageOrderEditor({ items, onSave, onCancel }: { items: ImageItem[]; onSave: (items: ImageItem[]) => Promise<void>; onCancel: () => void }) {
  const [order, setOrder] = useState(items), { error, saving, run } = useSubmit();
  const name = (item: ImageItem) => item.title || `画像${items.indexOf(item) + 1}`;
  return <Modal className="time-modal" title="並び替え" busy={saving} onClose={onCancel}>
    <div className="image-order"><SortableList items={order} onChange={setOrder} label={name} render={item => <div className="image-order-row">
      <img className="image-thumb" src={item.url} alt="" draggable={false} /><span className="image-order-title">{name(item)}</span>
    </div>} /></div>
    {error && <p className="field-error" role="alert">{error}</p>}
    <div className="confirm-actions"><button type="button" className="secondary" disabled={saving} onClick={onCancel}>キャンセル</button><button type="button" className="primary" disabled={saving} onClick={() => void run(() => onSave(order))}>決定</button></div>
  </Modal>;
}
type ImageAction = { kind: 'menu' | 'title' | 'order' | 'delete'; id: string };
function DayImages({ db, date, version, onCount }: { db: AppDatabase; date: string; version: number; onCount?: (n: number) => void }) {
  const [items, setItems] = useState<ImageItem[]>([]), [error, setError] = useState('');
  // 読み込んだ後と削除した後に、枚数を知らせる（「今日の予定」タブの表示・非表示のため）
  const loaded = useRef(false), countRef = useRef(onCount);
  countRef.current = onCount;
  useEffect(() => { if (loaded.current) countRef.current?.(items.length); }, [items]);
  const [action, setAction] = useState<ImageAction | null>(null), [busy, setBusy] = useState(false);
  const hold = useRef<{ id: number; x: number; y: number; timer: number } | null>(null);
  useEffect(() => {
    let live = true;
    const urls: string[] = [];
    listImages(db, date).then(list => {
      if (!live) return;
      loaded.current = true;
      setItems(list.map(image => { const url = URL.createObjectURL(image.blob); urls.push(url); return { id: image.id, url, title: image.title ?? '' }; }));
    }).catch(() => { if (live) setError('画像を読み込めませんでした。'); });
    return () => { live = false; urls.forEach(url => URL.revokeObjectURL(url)); };
  }, [db, date, version]);
  const cancelHold = () => { if (hold.current) { clearTimeout(hold.current.timer); hold.current = null; } };
  useEffect(() => cancelHold, []);
  const open = (id: string) => { cancelHold(); setError(''); setAction({ kind: 'menu', id }); };
  const close = () => { setAction(null); setError(''); };
  const item = action ? items.find(i => i.id === action.id) : undefined;
  const remove = async () => {
    if (!action || busy) return;
    setBusy(true); setError('');
    try { await deleteImage(db, date, action.id); setItems(old => old.filter(i => i.id !== action.id)); setAction(null); }
    catch (e) { setError(saveErrorText(e)); }
    finally { setBusy(false); }
  };
  return <>
    {error && !action && <p className="field-error" role="alert">{error}</p>}
    {items.length > 0 && <div className="day-images" role="group" aria-label="画像">{items.map((image, index) => <figure key={image.id} className="day-image-item">
      {image.title && <ImageTitle title={image.title} />}
      <img className="day-image" src={image.url} alt={image.title || `画像${index + 1}`} draggable={false}
        onPointerDown={e => {
          if (e.pointerType === 'mouse' && e.button !== 0) return;
          cancelHold();
          // 長押しのあと指を離したときの click は、開いたメニューの項目のタップとして扱わない
          hold.current = { id: e.pointerId, x: e.clientX, y: e.clientY, timer: window.setTimeout(() => { suppressNextClick = true; open(image.id); }, IMAGE_PRESS_MS) };
        }}
        onPointerMove={e => { const p = hold.current; if (p && p.id === e.pointerId && Math.hypot(e.clientX - p.x, e.clientY - p.y) > IMAGE_PRESS_MOVE) cancelHold(); }}
        onPointerUp={cancelHold} onPointerCancel={cancelHold} onPointerLeave={cancelHold}
        // Android の長押しメニュー（画像の保存・共有など）とパソコンの右クリックメニューを出さず、この画像のメニューにする
        onContextMenu={e => { e.preventDefault(); if (!action) open(image.id); }} />
    </figure>)}</div>}
    {action?.kind === 'menu' && item && <Modal title="画像" onClose={close}><nav className="menu-items">
      <button type="button" onClick={() => setAction({ kind: 'title', id: item.id })}>タイトル変更<Icon name="right" /></button>
      {items.length >= 2 && <button type="button" onClick={() => setAction({ kind: 'order', id: item.id })}>並び替え<Icon name="right" /></button>}
      <button type="button" className="danger" onClick={() => { setError(''); setAction({ kind: 'delete', id: item.id }); }}>削除<Icon name="right" /></button>
    </nav></Modal>}
    {action?.kind === 'title' && item && <ImageTitleEditor item={item} onCancel={close} onSave={async title => {
      await setImageTitle(db, date, item.id, title);
      setItems(old => old.map(i => i.id === item.id ? { ...i, title: title.trim() } : i)); setAction(null);
    }} />}
    {action?.kind === 'order' && <ImageOrderEditor items={items} onCancel={close} onSave={async order => {
      await setImageOrder(db, date, order.map(i => i.id)); setItems(order); setAction(null);
    }} />}
    {action?.kind === 'delete' && <Modal className="time-modal" title="画像を削除" busy={busy} onClose={close}>
      <p className="confirm-text">この画像を削除しますか？</p>
      {error && <p className="field-error" role="alert">{error}</p>}
      <div className="confirm-actions"><button type="button" className="secondary" disabled={busy} onClick={close}>キャンセル</button><button type="button" className="danger-fill" disabled={busy} onClick={() => void remove()}>削除</button></div>
    </Modal>}
  </>;
}

/** AI確認用コピー：クリップボードへ。使えない環境では、選択してコピーする方法を試す。 */
async function copyReviewText(text: string, container: HTMLElement): Promise<boolean> {
  try {
    if (typeof navigator.clipboard?.writeText === 'function') { await navigator.clipboard.writeText(text); return true; }
  } catch { /* 選択してコピーする方法を試す */ }
  const active = document.activeElement as HTMLElement | null;
  const field = document.createElement('textarea');
  field.value = text; field.readOnly = true; field.tabIndex = -1;
  field.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:1px;opacity:0;pointer-events:none;';
  try {
    container.appendChild(field); field.focus({ preventScroll: true }); field.select(); field.setSelectionRange(0, text.length);
    return typeof document.execCommand === 'function' && document.execCommand('copy') === true;
  } catch { return false; }
  finally { field.remove(); if (active?.isConnected) active.focus({ preventScroll: true }); }
}
/** 自動でコピーできなかったときに、全文を選択できるようにして見せる。 */
function ManualCopy({ text, onClose }: { text: string; onClose: () => void }) {
  const field = useRef<HTMLTextAreaElement>(null);
  const select = () => { field.current?.focus(); field.current?.select(); field.current?.setSelectionRange(0, text.length); };
  useEffect(select, [text]);
  return <Modal title="AI確認用コピー" onClose={onClose}><div className="manual-copy">
    <p className="field-error">自動コピーできませんでした。</p>
    <textarea ref={field} aria-label="AI確認用テキスト" readOnly value={text} rows={12} />
    <button type="button" className="secondary" onClick={select}>すべて選択</button>
  </div></Modal>;
}
/** 貼り付けて追加：クリップボードを読み取れなかったときの、貼り付け用の入力欄。 */
function PasteInput({ onNext, onCancel }: { onNext: (items: PastedItem[]) => void; onCancel: () => void }) {
  const [text, setText] = useState(''), [error, setError] = useState('');
  return <Modal className="time-modal" title="貼り付けて追加" onClose={onCancel}>
    <form className="entry-editor paste-input" aria-label="貼り付ける文字の入力" noValidate onSubmit={e => {
      e.preventDefault();
      const items = parsePastedList(text);
      if (items.length) onNext(items); else setError('追加できる文字がありません');
    }}>
      <p className="confirm-text">クリップボードを読み取れませんでした。下の欄に貼り付けて「次へ」を押してください。</p>
      <textarea aria-label="貼り付ける文字" rows={8} value={text} onChange={e => { setText(e.target.value); setError(''); }} />
      {error && <p className="field-error" role="alert">{error}</p>}
      <div className="confirm-actions">
        <button type="button" className="secondary" onClick={onCancel}>キャンセル</button>
        <button type="submit" className="primary" disabled={!text.trim()}>次へ</button>
      </div>
    </form>
  </Modal>;
}
/** 貼り付けて追加：追加する前の確認（件数と、追加される内容の一覧）。保存に成功してから閉じる。 */
function PasteConfirm({ items, onAdd, onCancel }: { items: PastedItem[]; onAdd: () => Promise<void>; onCancel: () => void }) {
  const { error, saving, run } = useSubmit();
  const children = items.reduce((n, p) => n + p.children.length, 0);
  return <Modal className="time-modal" title="貼り付けて追加" busy={saving} onClose={onCancel}>
    <p className="confirm-text">{items.length + children}件を追加します{children ? `（うち子項目${children}件）` : ''}</p>
    <ul className="paste-preview" aria-label="追加する項目">{items.map((p, i) => <li key={i}>
      <span>{p.text}</span>
      {p.children.length > 0 && <ul>{p.children.map((c, j) => <li key={j}><span>{c}</span></li>)}</ul>}
    </li>)}</ul>
    {error && <p className="field-error" role="alert">{error}</p>}
    <div className="confirm-actions">
      <button type="button" className="secondary" disabled={saving} onClick={onCancel}>キャンセル</button>
      <button type="button" className="primary" disabled={saving} onClick={() => void run(onAdd)}>追加</button>
    </div>
  </Modal>;
}
/** この日の予定を全削除（確認画面）。保存に成功してから閉じる。 */
function ClearDayConfirm({ date, entries, today, onConfirm, onCancel }: { date: string; entries: Entry[]; today: string; onConfirm: () => Promise<void>; onCancel: () => void }) {
  const { error, saving, run } = useSubmit();
  const titled = entries.filter(hasElapsedTitle).length; // 経過時間タイトル：自由入力か選択のどちらかがあるもの
  return <Modal className="time-modal" title="予定を全削除" busy={saving} onClose={onCancel}>
    <p className="confirm-text">{longDateLabel(date, parseKey(today).y)}の時刻{entries.length}件{titled ? `と、経過時間タイトル${titled}件` : ''}を削除します。日付タイトルは残ります。</p>
    {error && <p className="field-error" role="alert">{error}</p>}
    <div className="confirm-actions"><button type="button" className="secondary" disabled={saving} onClick={onCancel}>キャンセル</button><button type="button" className="danger-fill" disabled={saving} onClick={() => void run(onConfirm)}>削除</button></div>
  </Modal>;
}

/** プリセット作成：名前を入れて、その日の時刻の予定を保存する。同じ名前があれば上書きを確認する。 */
function PresetCreate({ data, onSave, onCancel }: { data: Data; onSave: (name: string) => Promise<void>; onCancel: () => void }) {
  const [name, setName] = useState(''), [overwrite, setOverwrite] = useState(false), { error, setError, saving, run } = useSubmit();
  const submit = () => {
    if (!name.trim() || /[\r\n]/.test(name)) { setError('名前を入力してください。'); return; }
    if (!overwrite && findPreset(data, name)) { setError(''); setOverwrite(true); return; }
    void run(() => onSave(name));
  };
  return <Modal className="time-modal" title={overwrite ? 'プリセットを上書き' : 'プリセット作成'} busy={saving} onClose={onCancel}>
    {overwrite ? <p className="confirm-text">「{name.trim()}」はすでにあります。上書きしますか？</p>
      : <form className="option-editor" noValidate onSubmit={e => { e.preventDefault(); submit(); }}><label>名前<input autoFocus aria-label="プリセット名" value={name} disabled={saving} onChange={e => setName(e.target.value)} /></label></form>}
    {error && <p className="field-error" role="alert">{error}</p>}
    <div className="confirm-actions"><button type="button" className="secondary" disabled={saving} onClick={() => overwrite ? setOverwrite(false) : onCancel()}>キャンセル</button><button type="button" className="primary" disabled={saving} onClick={submit}>{overwrite ? '上書き' : '保存'}</button></div>
  </Modal>;
}
/** プリセット読み込み：一覧から選んでその日に反映するだけの画面。 */
function PresetLoad({ data, hasEntries, onApply, onCancel }: { data: Data; hasEntries: boolean; onApply: (preset: Preset, mode: 'replace' | 'add') => Promise<void>; onCancel: () => void }) {
  const [applying, setApplying] = useState<Preset | null>(null), { error, setError, saving, run } = useSubmit();
  return <Modal className="time-modal" title="プリセット読み込み" busy={saving} onClose={onCancel}>
    {applying ? <p className="confirm-text">この日にはすでに予定があります。「{applying.name}」を上書きしますか？ それとも今の予定に追加しますか？</p>
      : data.presets.length ? <div className="preset-list">{data.presets.map(preset => <div className="preset-row" key={preset.id}>
        <button type="button" className="option-row" disabled={saving} aria-label={`${preset.name}を読み込む`}
          onClick={() => { setError(''); if (hasEntries) setApplying(preset); else void run(() => onApply(preset, 'add')); }}>
          <span className="preset-name">{preset.name}</span><span className="preset-count">{preset.entries.length}件</span></button>
      </div>)}</div> : <p className="confirm-text">プリセットがありません</p>}
    {error && <p className="field-error" role="alert">{error}</p>}
    {applying && <div className="confirm-actions">
      <button type="button" className="secondary" disabled={saving} onClick={() => { setError(''); setApplying(null); }}>キャンセル</button>
      <button type="button" className="secondary" disabled={saving} onClick={() => void run(() => onApply(applying, 'add'))}>追加</button>
      <button type="button" className="primary" disabled={saving} onClick={() => void run(() => onApply(applying, 'replace'))}>上書き</button>
    </div>}
  </Modal>;
}
function PresetRename({ preset, onSave, onCancel }: { preset: Preset; onSave: (name: string) => Promise<void>; onCancel: () => void }) {
  const [name, setName] = useState(preset.name), { error, saving, run } = useSubmit();
  const submit = () => void run(() => onSave(name));
  return <Modal className="time-modal" title="プリセット名の変更" busy={saving} onClose={onCancel}>
    <form className="option-editor" noValidate onSubmit={e => { e.preventDefault(); submit(); }}><label>名前<input autoFocus aria-label="プリセット名" value={name} disabled={saving} onChange={e => setName(e.target.value)} /></label></form>
    {error && <p className="field-error" role="alert">{error}</p>}
    <div className="confirm-actions"><button type="button" className="secondary" disabled={saving} onClick={onCancel}>キャンセル</button><button type="button" className="primary" disabled={saving} onClick={submit}>保存</button></div>
  </Modal>;
}
function PresetDelete({ preset, onConfirm, onCancel }: { preset: Preset; onConfirm: () => Promise<void>; onCancel: () => void }) {
  const { error, saving, run } = useSubmit();
  return <Modal className="time-modal" title="プリセットを削除" busy={saving} onClose={onCancel}>
    <p className="confirm-text">「{preset.name}」を削除しますか？</p>
    {error && <p className="field-error" role="alert">{error}</p>}
    <div className="confirm-actions"><button type="button" className="secondary" disabled={saving} onClick={onCancel}>キャンセル</button><button type="button" className="danger-fill" disabled={saving} onClick={() => void run(onConfirm)}>削除</button></div>
  </Modal>;
}
type PresetAction = { kind: 'rename' | 'remove'; preset: Preset };
/** プリセット管理（一覧）：名前だけを並べ、行をタップすると編集画面を開く。新しいプリセットはここでは作らない。 */
function PresetManager({ data, onOpen, onAction, onBack }: { data: Data; onOpen: (preset: Preset) => void; onAction: (action: PresetAction) => void; onBack: () => void }) {
  return <Screen title="プリセット管理" onBack={onBack}>
    <div className="screen-body sch manager">
      {data.presets.length ? data.presets.map(preset => <div className="sort-row preset-manage-row" key={preset.id}>
        <button type="button" className="option-row" aria-label={`${preset.name}を編集`} onClick={() => onOpen(preset)}>{preset.name}</button>
        <button type="button" className="icon-button" aria-label={`${preset.name}の名前を変更`} onClick={() => onAction({ kind: 'rename', preset })}><Icon name="edit" /></button>
        <button type="button" className="icon-button danger" aria-label={`${preset.name}を削除`} onClick={() => onAction({ kind: 'remove', preset })}><Icon name="trash" /></button>
      </div>) : <p className="confirm-text empty-presets">プリセットがありません</p>}
    </div>
  </Screen>;
}
/** プリセット編集画面：日別画面と同じ部品で時刻とチェックリストを編集する（日付タイトル・画像・「▶」・チェックの ○ はない）。 */
function PresetEditView({ name, entries, checklist, onChecklist, titles, elapsedTitles, onBack, onAdd, onEdit, onEditElapsed }: {
  name: string; entries: Entry[]; checklist: CheckItem[]; onChecklist: (fn: (items: CheckItem[]) => CheckItem[], immediate?: boolean) => void;
  titles: TitleOption[]; elapsedTitles: TitleOption[]; onBack: () => void; onAdd: () => void; onEdit: (id: string) => void; onEditElapsed: (id: string) => void;
}) {
  return <Screen title={name} onBack={onBack}>
    <div className="screen-body sch preset-detail">
      <div className="day-meta preset-meta"><span className="preset-meta-space" /><button type="button" className="icon-button add-time" aria-label="時刻を追加" onClick={onAdd}>＋</button></div>
      <div className="schedule-area"><Timeline entries={entries} titles={titles} elapsedTitles={elapsedTitles} preview={false} onEdit={onEdit} onEditElapsed={onEditElapsed} />
        {checklist.length > 0 && <Checklist items={checklist} checks={false} change={onChecklist} />}</div>
    </div>
  </Screen>;
}

/* ---------- 更新履歴（見るだけの画面）。古い順に並べ、最新を一番下にする ---------- */
// 利用者向けの言葉で書く（書き方は CLAUDE.md 第7章）。古い順に並べ、新しい日付は一番下に追加する。
type ChangelogDay = { date: string; items: string[] };
// 2026.12.13 の統合の項目より前は、統合前の2つのアプリの履歴（「メモ：」はメモアプリ、「予定：」は予定アプリ）。
const CHANGELOG: readonly ChangelogDay[] = [
  { date: '2026.11.22', items: [
    '予定：初版（これより前の更新は記録なし）',
    '予定：ホーム画面に追加して使える版（PWA版）を公開',
    '予定：日付の画面のメニューに「この日の予定を全削除」を追加',
    '予定：カレンダー画面の上部の見出しをなくし、スワイプで月を切り替えるように変更',
    '予定：メニューの「機能追加用メモ」を「メモ」に改名',
    '予定：画面を下に引っぱったときの再読み込みを防止',
  ] },
  { date: '2026.11.25', items: [
    '予定：全体メモをカレンダーの下へ移動',
    '予定：「今月」ボタンを、今月以外を表示しているときだけ出すように変更',
    '予定：日付の画面に画像（スクショ）を追加できるように',
    '予定：予定のプリセット（作成・読み込み）を追加',
    '予定：毎秒の画面更新をやめる',
    '予定：アプリ名を「スケジュール」に変更',
    '予定：常にダークモードの配色に変更',
  ] },
  { date: '2026.11.29', items: [
    'メモ：最初の公開です',
    'メモ：メモとチェックリストを、タブで切り替えて使えます',
    'メモ：リストは子項目を作れて、チェックした項目は「実行済み」にまとまります',
    'メモ：消したタブは、24時間はゴミ箱から元に戻せます',
    'メモ：データをファイルに書き出して、バックアップ・復元できます',
    'メモ：ホーム画面に追加すれば、電波がなくても使えます',
    'メモ：左右のスワイプでタブを切り替えられるようにしました',
    'メモ：右端のつまみを長押しして、項目を並び替えられるようにしました',
    'メモ：項目の文字を長押しすると、インデントや削除のメニューが出るようにしました',
    'メモ：入力中に入力欄の外を押すと、入力を終えるようにしました',
    'メモ：タブを新しく作ると、すぐにタイトルを入力できるようにしました',
  ] },
  { date: '2026.11.30', items: [
    'メモ：決まった日にやることを管理する「定期」タブを追加しました（例：毎月第1日曜日）',
    'メモ：予定は日付順に並び、日にちが過ぎたものは赤く表示されます',
    'メモ：まだ済んでいない予定の数を、タブに表示するようにしました',
    'メモ：リストの追加ボタンを丸い形にしました',
  ] },
  { date: '2026.12.03', items: [
    'メモ：選んだタブが、タブ列の真ん中に来るようにしました',
    'メモ：左右のスワイプで、指に合わせて隣のタブが見えながら切り替わるようにしました',
    'メモ：入力中にタブやボタンを押したとき、1回で反応するようにしました',
    'メモ：タブを切り替えると、いつもページの一番上から表示するようにしました',
    'メモ：戻る操作でアプリが閉じないようにし、下に引っぱったときの再読み込みもなくしました',
    '予定：全体メモを画面の下まで広げ、長文は画面全体をスクロールするように変更',
    '予定：画像を画面幅の90%で縦に並べて表示し、タップでの拡大表示を廃止',
    '予定：画像を長押しで削除できるように',
    '予定：＋ボタンですぐ新規時刻入力を開き、カードの下の「画像追加」で画像を追加するように変更',
  ] },
  { date: '2026.12.09', items: [
    '予定：メニューを「プリセット管理」にまとめ、プリセットの一覧画面と編集画面を追加',
    '予定：画像にタイトルを付けられるように',
    '予定：画像の長押しメニュー（タイトル変更・並び替え・削除）を追加',
    '予定：日付の画面で横スワイプして前日・翌日へ移動できるように',
  ] },
  { date: '2026.12.10', items: [
    '予定：カレンダーの「予定一覧」ボタンを「前月」ボタンに変更',
    '予定：今月の画面で右スワイプすると予定一覧を開くように',
    '予定：日付の画面で横スワイプが効かないことがある不具合を修正',
  ] },
  { date: '2026.12.12', items: [
    'メモ：毎日やることをチェックする「毎日」タブを追加しました',
    'メモ：日付が変わると、チェックが自動で外れて新しい日になります',
    'メモ：スイッチを押すだけでチェックでき、まだの数がタブに表示されます',
    'メモ：鉛筆ボタンから、項目の追加・名前の変更・並び替え・削除ができます',
    'メモ：過去の日の結果を「履歴」で見られ、あとから直すこともできます',
    '予定：メニューに「更新履歴」を追加',
    '予定：メニューの下に、今の版の表示と、すぐに新しい版へ切り替えられる「最新版に更新」ボタンを追加',
  ] },
  { date: '2026.12.13', items: [
    'メモ：メニューから更新履歴を見られるようにしました',
    'メモ：メニューの一番下に、今のバージョンを表示するようにしました',
    'メモアプリと予定アプリを統合し、「手帳」として公開しました',
    '通信を減らすため、アプリを開いたときの更新の確認をやめ、更新は「最新版に更新」を押したときだけにしました',
    '予定アプリのバックアップを読み込んで、予定を手帳に移せるようにしました（移行用の一時的な機能）',
  ] },
  { date: '2026.12.14', items: [
    '容量を減らすため、前日より前の日の画像を自動で削除するようにしました',
    '前日より前の日には、画像を追加できないようにしました',
    'リストで、インデントした項目を折りたためるようにしました',
    '財布の現金の出し入れを記録する「現金管理」タブを追加しました',
    '現金管理で、前の月の日付でも記録できるようにしました',
    'リストに、コピーした箇条書きをまとめて追加できる「貼り付けて追加」を付けました',
    '最新版に更新したときや、更新がなかったときに、結果を画面の下に表示するようにしました',
    '今日の予定があるときだけ表示される「今日の予定」タブを追加しました',
  ] },
  { date: '2026.12.15', items: [
    'アプリのアイコンを、白い背景のデザインに変えました',
    'アプリの色を紫にそろえ、赤い色も1色にまとめました',
    '日別画面に、今日から3日先までの天気と降水確率を表示するようにしました',
    '「今日の予定」で、「翌日 ›」を押して翌日以降の予定も見られるようにしました',
    '日別画面に、今日の表示にすぐ戻れる「今日」ボタンを付けました',
    '天気の表示を、日付のすぐ横に移しました',
  ] },
  { date: '2026.12.16', items: [
    '経過時間のタイトルを、時刻のタイトルと同じように、自由に入力したり選択肢から選んだりできるようにしました',
    'メニューに「経過時間タイトル一覧」を追加し、経過時間のタイトルの選択肢を追加・変更・並べ替えできるようにしました',
    '駅の出発・到着などの組み合わせで、経過時間のタイトルが自動で入るようにしました',
    '予定一覧を開いたとき、3日前から表示するようにしました（今日は上から4段目）',
    'ボタンの名前を「今月に戻る」「今日に戻る」に変え、「今日に戻る」の色を「今月に戻る」にそろえました',
    'リストで削除した項目を、24時間は「削除済みを表示」から見たり元に戻したりできるようにしました',
  ] },
  { date: '2026.12.18', items: [
    '移行が終わったため、予定アプリのバックアップを読み込む機能をなくしました',
  ] },
  { date: '2026.12.19', items: [
    'メニューを ⋮ の下に出るカードに変え、開いているタブに合わせた項目を上に出すようにしました',
    '各タブの編集ボタンをメニューにまとめました',
    'メモとリストを、メニューからすぐに作れるようにしました',
    '現金管理に、財布の中身と残高が合っているかを記録する「残高チェック」を付けました',
    '日付の画面で、時刻の行のどこを押しても修正できるようにしました',
    '今日の予定の時刻が近いときは、起動したときに「今日の予定」を開くようにしました',
    'メニューの「初めに開くタブを選ぶ」で、起動したときに開くタブを選べるようにしました',
  ] },
  { date: '2026.12.20', items: [
    '今日の日付の画面に、次の予定までの残り時間を表示するようにしました',
    'ほかの日から今日の画面に戻ったとき、今の時刻を示す「▶」が古い位置のままになることがある不具合を直しました',
    '別のアプリ「残高確認」を統合し、口座の残高が今後の引き落とし予定に足りているかを確認できる「残高確認」タブを追加しました',
    '日曜日に、その週のバックアップがまだのときはお知らせを出し、すぐに書き出せるようにしました',
    '新しく始めたときに、バックアップのファイルから元に戻せるようにしました',
  ] },
  { date: '2026.12.25', items: [
    'カレンダーに、指定した日まであと何日かを表示するカウントダウンを付けました',
    'カウントダウンに指定した日には、カレンダーに星のマークが付きます',
    '天気を、朝（6〜8時）と夜（18〜20時）の通勤時間帯の2つで表示するようにしました',
    '予定のない日に、プリセットをすぐ読み込めるボタンを付けました',
    '現金管理と残高確認の「前月以前」を、メニューの「前月以前の記録」に移しました',
  ] },
  { date: '2026.12.26', items: [
    '「亀崎駅出発」を入れると10分前に「出発」を、「出発」を入れると90分前に「起床」を、自動で追加するようにしました',
    '「起床」と「出発」の間の経過時間に、「準備」が自動で入るようにしました',
    'カウントダウンの星を、予定の印の場所に表示するようにしました',
    'カウントダウンを5つまで作れるようにし、近い順に表示するようにしました',
    'カウントダウンの表示を、名前と日付を左、残りの日数を右に置いて見やすくしました',
    'カウントダウンの表示をタップして、日付や名前を直せるようにしました',
    '日付の画面に、持ち物などをメモできるチェックリストを付けました（時刻を入力するカードの下の「リスト追加」から作れます）',
    'チェックリストは、その日の2日後以降にアプリを開いたとき、自動で削除されます',
    'プリセットにチェックリストも保存できるようにしました',
    '「今日の予定」で、過ぎた予定を直前のもの以外隠し、「過去」ボタンで表示できるようにしました',
  ] },
  { date: '2026.12.27', items: [
    'PASMO と Suica の残高を管理する「交通IC」タブを追加しました',
    '残高確認を、口座ごとに入出金を記録して口座ごとの残高も見られるようにし、口座の間の移動も記録できるようにしました',
    '残高確認で、同じ月の同じ名前の入出金を1行にまとめ、押すと内訳が見られるようにしました',
    'この更新で、残高確認のこれまでのデータを消して、空から始めるようにしました',
  ] },
  { date: '2026.12.28', items: [
    'メモで、行の先頭に「# 」（半角）を付けると、その行を太字で表示するようにしました。入力中に出る「B」ボタンでも付け外しできます',
    '交通ICに、PASMO と Suica を合わせた「すべて」の表示を追加し、開いたときは「すべて」を表示するようにしました',
    '交通ICで、月ごとのチャージと利用の合計を表示するようにしました',
  ] },
  { date: '2026.12.30', items: [
    '交通ICの画面で、残高とその月のチャージ・利用の合計を上にまとめ、その下に明細を新しい順で表示するようにしました',
    '交通ICで、内容を空にした利用を「交通費」として記録するようにしました（これまでの記録も「交通費」にしました）',
    '交通ICの明細の「利用」「チャージ」の文字をなくし、内容の色（利用は赤、チャージは青）で見分けられるようにして、金額を右で揃えました',
    'リストで、チェックした項目を「実行済み」へ移すのをやめ、リストの下へ移すようにしました',
    'リストで、子を持つ項目の長押しから、チェック済みの子項目をまとめて削除できるようにしました',
    'リストの ⋮ メニューに「チェック済みを削除」を追加し、チェック済みの項目をまとめて削除できるようにしました',
    '交通ICの ⋮ メニューに「新家計簿用CSVを書き出す」を追加し、PASMO と Suica の利用の記録を、パソコンの「新家計簿」で読み込めるファイルに書き出せるようにしました',
  ] },
  { date: '2027.01.02', items: [
    'モバイル回線や AI の残りを入力して、更新日までの残り時間と1日あたりの目安を見られる「残量」タブを追加しました',
    '残量タブで、残りの代わりに使用量を入力するようにし、入力の細かさ（0.01・0.1・1）を項目ごとに選べるようにしました（入力済みの残りは、使用量に置き換わります）',
    '残量タブのカードに、使用量と期間の経過を見比べられる円グラフを付けました',
    '残量タブのカードに、入力した日時と更新までの残り時間を出さないようにしました',
    '残量タブの「1日あたり」の目安を、更新まで1日を切ったときも表示するようにしました',
  ] },
];
function Changelog({ onBack }: { onBack: () => void }) {
  const body = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => { if (body.current) body.current.scrollTop = body.current.scrollHeight; }, []); // 開いたときは一番下（最新）
  return <Screen title="更新履歴" onBack={onBack}>
    <div ref={body} className="screen-body sch manager changelog">
      {CHANGELOG.length ? CHANGELOG.map(day => <section className="changelog-day" key={day.date}>
        <h2>{day.date}</h2><ul>{day.items.map((item, i) => <li key={i}>{item}</li>)}</ul>
      </section>) : <p className="confirm-text empty-presets">まだ更新履歴はありません</p>}
    </div>
  </Screen>;
}

/* ---------- 現金管理タブ（交通ICタブも、言葉とカード名を変えて同じ部品を使う） ---------- */
/** 画面に出す言葉。card は交通ICのカード名（現金管理では空）。 */
type CashWords = { card: string; out: string; in: string; example: Record<CashKind, string> }; // example は、内容の入力欄の薄い文字
const CASH_WORDS: CashWords = { card: '', out: '出金', in: '入金', example: { out: '例：自販機', in: '例：自販機' } };
const IC_SCOPES: readonly { id: IcScope; name: string }[] = [{ id: 'all', name: 'すべて' }, ...IC_CARDS];
const icName = (id: IcScope) => IC_SCOPES.find(c => c.id === id)!.name;
const cashWords = (key: CashScope): CashWords => key === 'cash' ? CASH_WORDS : { card: icName(key), out: '利用', in: 'チャージ', example: { out: IC_DEFAULT_MEMO, in: 'チャージ' } };
/** 「12月」（今年でなければ「2025年12月」）。 */
function cashMonthLabel(month: string, today: string, withYear = false): string {
  const [y, m] = month.split('-').map(Number);
  return withYear || String(y) !== today.slice(0, 4) ? `${y}年${m}月` : `${m}月`;
}
const Yen = ({ value, className = '' }: { value: number; className?: string }) =>
  <span className={`cash-yen ${className}${value < 0 ? ' minus' : ''}`}>{formatYen(value)}</span>;
const kindLabel = (kind: CashKind, words = CASH_WORDS) => words[kind];
type CashMonthProps = {
  summary: CashMonth; words: CashWords; today: string; preview?: boolean; onEdit: (r: CashRecord) => void;
  /** 最後の残高の名前（今月は「現在の残高」、過去の月は月末の残高）。 */
  lastLabel: string;
};
/** 記録のカード。渡した順に並べる。交通ICでは、利用・チャージの文字の代わりに内容の色で見分け、金額を右で揃える（内容が空のチャージは「チャージ」と出す）。cardName は行に出すカードの名前（交通ICの「すべて」のときだけ）。 */
function CashRecords({ records, empty, words, preview, onEdit, cardName }: { records: CashRecord[]; empty: string; words: CashWords; preview: boolean; onEdit: (r: CashRecord) => void; cardName?: (r: CashRecord) => string }) {
  return <div className="card cash-records">
    {records.length ? records.map(r => {
      const [, m, d] = r.date.split('-').map(Number), card = cardName?.(r);
      return <button key={`${card ?? ''}${r.id}`} type="button" className="cash-row" tabIndex={preview ? -1 : undefined} onClick={preview ? undefined : () => onEdit(r)}
        aria-label={`${m}/${d}　${r.memo ? `${r.memo}　` : ''}${card ? `${card}　` : ''}${formatYen(r.amount)}　${kindLabel(r.kind, words)}`}>
        <span className="cash-date">{m}/{d}</span>
        {words.card ? <>
          <span className="cash-memo"><span className={`ic-item ${r.kind}`}>{r.memo.trim() || kindLabel(r.kind, words)}</span>{card && <span className="bal-sub">{card}</span>}</span>
          <span className="cash-yen ic-amount">{formatYen(r.amount)}</span>
        </> : <>
          <span className="cash-memo">{r.memo}</span>
          <span className="cash-money"><span className="cash-yen">{formatYen(r.amount)}</span><span className={`cash-kind ${r.kind}`}>{kindLabel(r.kind, words)}</span></span>
        </>}
      </button>;
    }) : <div className="cash-empty">{empty}</div>}
  </div>;
}
/** 現金管理の1か月分：月初の残高、記録（古い順）、最後の残高。check は現在の残高の右に置く残高チェック。 */
function CashMonthBlock({ summary, words, today, lastLabel, preview = false, onEdit, check }: CashMonthProps & { check?: ReactNode }) {
  const name = cashMonthLabel(summary.month, today);
  return <>
    <div className="cash-opening"><span>{name}の月初の残高</span><Yen value={summary.opening} /></div>
    <CashRecords records={summary.records} empty={`${name}の記録はありません`} words={words} preview={preview} onEdit={onEdit} />
    <div className="cash-last"><div className="cash-last-label">{lastLabel}</div><Yen value={summary.closing} className="cash-last-value" />{check}</div>
  </>;
}
/** 交通ICの1か月分：残高と合計のカード、明細（新しい順。同じ日は後から追加したものが上）。note は残高の下の小さなお知らせ。 */
function IcMonthBlock({ summary, words, today, lastLabel, preview = false, onEdit, cardName, note }: CashMonthProps & { cardName?: (r: CashRecord) => string; note?: string }) {
  const name = cashMonthLabel(summary.month, today);
  return <>
    <section className="card ic-summary" aria-label="残高と合計">
      <div className="ic-line opening"><span>{name}の月初の残高</span><Yen value={summary.opening} /></div>
      <div className="ic-line in"><span>{name}の{words.in}</span><span className="cash-total in">{formatYen(summary.inTotal)}</span></div>
      <div className="ic-line out"><span>{name}の{words.out}</span><span className="cash-total out">{formatYen(summary.outTotal)}</span></div>
      <div className="ic-line last"><span>{lastLabel}</span><Yen value={summary.closing} className="cash-last-value" /></div>
      {note && <p className="cash-last-note">{note}</p>}
    </section>
    <h2 className="ic-heading">明細</h2>
    <CashRecords records={[...summary.records].reverse()} empty={`${name}の記録はありません`} words={words} preview={preview} onEdit={onEdit} cardName={cardName} />
  </>;
}
/** 残高チェック：財布の中身と現在の残高を照合した印と、照合した日付（今年でなければ年も付ける）。押すたびに付け外しする。 */
function CashCheck({ checkedAt, today, preview, onToggle }: { checkedAt: number | undefined; today: string; preview: boolean; onToggle: () => void }) {
  const on = checkedAt !== undefined, [y, m, d] = on ? todayKey(new Date(checkedAt)).split('-').map(Number) : [0, 0, 0];
  return <>
    <button type="button" className={`cash-check${on ? ' on' : ''}`} aria-label={on ? '残高の照合を取り消す' : '残高を照合済みにする'} tabIndex={preview ? -1 : undefined} onClick={preview ? undefined : onToggle}>
      <span className="cash-check-ring">{on && <Icon name="check" size={18} />}</span>
    </button>
    <div className="cash-check-date">{on && `${String(y) === today.slice(0, 4) ? '' : `${y}/`}${m}/${d} 照合済み`}</div>
  </>;
}
/** 金額の入力欄（数字のキーボードを出す）。 */
function YenInput({ value, label, onChange, inputRef }: { value: string; label: string; onChange: (v: string) => void; inputRef?: Ref<HTMLInputElement> }) {
  return <div className="cash-input"><input ref={inputRef} aria-label={label} inputMode="numeric" enterKeyHint="done" autoComplete="off" value={value} onChange={e => onChange(e.target.value)} /><span>円</span></div>;
}
/** onCheck がなければ、残高チェックは出さない（交通IC）。guide は、最初の残高の入力欄の代わりに出す案内（交通ICの「すべて」）。 */
function CashView({ cash, words, today, preview, scrollKey, onStart, onAdd, onEdit, onCheck, cardName, note, guide }: {
  cardName?: (r: CashRecord) => string; note?: string; guide?: string;
  cash: Cash; words: CashWords; today: string; preview: boolean; scrollKey: number; onStart: (start: number) => Promise<void>; onAdd: () => void; onEdit: (r: CashRecord) => void; onCheck?: () => void;
}) {
  const root = useRef<HTMLDivElement>(null), form = useRef<HTMLFormElement>(null);
  const [text, setText] = useState(''), { error, saving, run } = useSubmit();
  const ic = !!words.card;
  // 交通ICは、開いたとき・カードを切り替えたとき（key が変わる）に一番上から表示する。記録を追加しても動かさない。
  // 現金管理は、開いたときは一番下（最新の記録と現在の残高）から表示する。タブ切り替えの動きの間は画面の大きさが変わることがあるため、動きが終わったらもう一度
  useLayoutEffect(() => {
    const peek = (root.current ?? form.current)?.closest<HTMLElement>('.peek');
    if (peek) { peek.scrollTop = ic ? 0 : peek.scrollHeight; return; }
    if (preview) return;
    if (ic) { window.scrollTo(0, 0); return; }
    const toBottom = () => window.scrollTo(0, document.documentElement.scrollHeight);
    toBottom();
    let alive = true;
    void Promise.all(document.getAnimations().map(a => a.finished.catch(() => {}))).then(() => { if (alive) toBottom(); });
    return () => { alive = false; };
  }, [ic ? 0 : scrollKey, cash.start === null]);
  if (cash.start === null && guide) return <div ref={root} className="cash-start"><p className="cash-start-text">{guide}</p></div>;
  if (cash.start === null) {
    const start = parseYen(text, true);
    return <form ref={form} className="cash-start sch" aria-label="最初の残高" noValidate onSubmit={e => { e.preventDefault(); if (start !== null && !preview) void run(() => onStart(start)); }}>
      <p className="cash-start-text">最初の残高を入力してください</p>
      <fieldset disabled={saving || preview}>
        <YenInput value={text} label="最初の残高" onChange={setText} />
        <button className="primary" type="submit" disabled={start === null}>決定</button>
      </fieldset>
      {error && <p className="field-error" role="alert">{error}</p>}
    </form>;
  }
  const month: CashMonthProps = { summary: cashMonth(cash, today.slice(0, 7)), words, today, lastLabel: '現在の残高', preview, onEdit };
  return <div ref={root} className="cash">
    {ic ? <IcMonthBlock {...month} cardName={cardName} note={note} />
      : <CashMonthBlock {...month} check={onCheck && <CashCheck checkedAt={cash.checkedAt} today={today} preview={preview} onToggle={onCheck} />} />}
    <div className="cash-spacer cash-spacer-tight" />
    <button type="button" className="fab" aria-label={`${words.out}・${words.in}を記録`} tabIndex={preview ? -1 : undefined} onClick={preview ? undefined : onAdd}><Icon name="add" size={28} /></button>
  </div>;
}
/** 「すべて」で、片方のカードだけ最初の残高がないときのお知らせ。 */
function icNote(data: Data, scope: CashScope): string | undefined {
  const missing = IC_CARDS.filter(c => data.ic[c.id].start === null);
  return scope === 'all' && missing.length === 1 ? `${missing[0].name}は最初の残高が未入力のため、0円として合計しています` : undefined;
}
/** 交通ICタブ：「すべて」・PASMO・Suica の切り替えと、選んでいるものの残高・明細。切り替えは、下へスクロールしても見えるよう、タブ列のすぐ下に留める。 */
function IcView({ card, preview, onCard, children }: { card: IcScope; preview: boolean; onCard: (card: IcScope) => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const bar = document.querySelector('.tabbar-wrap');
    if (preview || !bar) return;
    // タブ列の高さは、バックアップのお知らせが出ると変わる
    const place = () => { if (ref.current) ref.current.style.top = `${bar.getBoundingClientRect().height}px`; };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(bar);
    return () => observer.disconnect();
  }, [preview]);
  return <>
    <div ref={ref} className="cash-kinds bal-every ic-cards" role="radiogroup" aria-label="カード">
      {IC_SCOPES.map(c => <button key={c.id} type="button" role="radio" aria-checked={card === c.id} className={card === c.id ? 'on' : ''} tabIndex={preview ? -1 : undefined}
        onClick={preview ? undefined : () => onCard(c.id)}>{c.name}</button>)}
    </div>
    {children}
  </>;
}
/** 出金・入金の入力カード（新規・修正とも同じ形式）。choose は、交通ICのカードを選ぶ欄を出すか（「すべて」から開いたとき）。保存に成功してから閉じる。削除は修正カード内で確認してから行う。 */
type CashEditorState = { mode: 'new' | 'edit'; record: CashRecord; key: CashKey; choose: boolean };
function CashEditor({ state, data, today, onSave, onDelete, onCancel }: {
  state: CashEditorState; data: Data; today: string; onSave: (r: CashRecord, key: CashKey) => Promise<void>; onDelete: () => Promise<void>; onCancel: () => void;
}) {
  const { record } = state, [key, setKey] = useState(state.key), words = cashWords(key), noStart = cashOf(data, key).start === null;
  const [date, setDate] = useState(record.date), [kind, setKind] = useState<CashKind>(record.kind);
  const [amount, setAmount] = useState(state.mode === 'edit' ? String(record.amount) : ''), [memo, setMemo] = useState(record.memo);
  const [confirmDelete, setConfirmDelete] = useState(false), { error, saving, run } = useSubmit();
  const card = confirmDelete ? cashWords(state.key).card : words.card, of = card && `${card}の`; // 削除するのは、元のカードの記録
  const amountRef = useRef<HTMLInputElement>(null);
  useEffect(() => { if (state.mode === 'new') amountRef.current?.focus(); }, []); // すぐに金額を入力できるようにする
  const value = parseYen(amount);
  const dateOk = /^\d{4}-\d{2}-\d{2}$/.test(date) && date <= today;
  const ok = !noStart && dateOk && value !== null && value >= 1;
  return <Modal className="time-modal" title={confirmDelete ? `${of}記録を削除` : state.mode === 'new' ? (of ? `${of}記録` : '出金・入金の記録') : `${of}記録の修正`} busy={saving} onClose={onCancel}>
    {confirmDelete ? <>
      <p className="confirm-text">この記録を削除しますか？</p>
      {error && <p className="field-error" role="alert">{error}</p>}
      <div className="confirm-actions">
        <button type="button" className="secondary" disabled={saving} onClick={() => setConfirmDelete(false)}>キャンセル</button>
        <button type="button" className="danger-fill" disabled={saving} onClick={() => void run(onDelete)}>削除</button>
      </div>
    </> : <form className="entry-editor cash-editor" aria-label={state.mode === 'edit' ? '記録の修正' : '記録の追加'} noValidate
      onSubmit={e => { e.preventDefault(); if (ok) void run(() => onSave({ ...record, date, kind, amount: value!, memo }, key)); }}>
      <fieldset disabled={saving}>
        {state.choose && <div className="cash-kinds bal-every" role="radiogroup" aria-label="カード">
          {IC_CARDS.map(c => <button key={c.id} type="button" role="radio" aria-checked={key === c.id} className={key === c.id ? 'on' : ''} onClick={() => setKey(c.id)}>{c.name}</button>)}
        </div>}
        {noStart && <p className="field-error">{words.card}の最初の残高がまだありません。先に「{words.card}」を選んで入力してください。</p>}
        <div className="cash-kinds" role="radiogroup" aria-label={`${words.out}・${words.in}`}>
          {(['out', 'in'] as const).map(k => <button key={k} type="button" role="radio" aria-checked={kind === k} className={`${k}${kind === k ? ' on' : ''}`} onClick={() => setKind(k)}>{kindLabel(k, words)}</button>)}
        </div>
        <label className="cash-field"><span>日付</span><input aria-label="日付" type="date" max={today} required value={date} onChange={e => setDate(e.target.value)} /></label>
        <label className="cash-field"><span>金額</span><YenInput inputRef={amountRef} value={amount} label="金額" onChange={setAmount} /></label>
        <label className="cash-field"><span>内容</span><input aria-label="内容" placeholder={words.example[kind]} value={memo} onChange={e => setMemo(e.target.value)} /></label>
        {!dateOk && <p className="field-error">日付は今日までの日を選んでください。</p>}
        <div className="editor-control-row">
          <button className="primary" type="submit" disabled={!ok}>決定</button>
          <button className="secondary" type="button" onClick={onCancel}>キャンセル</button>
        </div>
        {error && <p className="field-error" role="alert">{error}</p>}
        {state.mode === 'edit' && <button className="danger text-button" type="button" onClick={() => setConfirmDelete(true)}>削除</button>}
      </fieldset>
    </form>}
  </Modal>;
}
/** 最初の残高の変更（⋮ メニューの「最初の残高を変更」）。 */
function CashStartEditor({ cash, words, onSave, onCancel }: { cash: Cash; words: CashWords; onSave: (start: number) => Promise<void>; onCancel: () => void }) {
  const [text, setText] = useState(cash.start === null ? '' : String(cash.start)), { error, saving, run } = useSubmit();
  const value = parseYen(text, true);
  return <Modal className="time-modal" title={words.card ? `${words.card}の最初の残高` : '最初の残高'} busy={saving} onClose={onCancel}>
    <form className="entry-editor cash-editor" aria-label="最初の残高の変更" noValidate onSubmit={e => { e.preventDefault(); if (value !== null) void run(() => onSave(value)); }}>
      <fieldset disabled={saving}>
        <p className="cash-note">すべての{words.out}・{words.in}の記録より前の残高です。<br />変えると、すべての残高を計算し直します。</p>
        <YenInput value={text} label="最初の残高" onChange={setText} />
        <div className="editor-control-row">
          <button className="primary" type="submit" disabled={value === null}>決定</button>
          <button className="secondary" type="button" onClick={onCancel}>キャンセル</button>
        </div>
        {error && <p className="field-error" role="alert">{error}</p>}
      </fieldset>
    </form>
  </Modal>;
}
/** 「前月以前」の画面：過去の月の一覧（新しい月から）。月を押すと、その月の記録を今月と同じ形で表示する。 */
function CashPast({ cash, words, today, cardName, note, onEdit, onClear, onBack }: { cardName?: (r: CashRecord) => string; note?: string; cash: Cash; words: CashWords; today: string; onEdit: (r: CashRecord) => void; onClear: () => void; onBack: () => void }) {
  const [month, setMonth] = useState<string | null>(null);
  const months = cashPastMonths(cash, today), prefix = words.card && `${words.card} `;
  return <>
    <Screen title={`${prefix}前月以前`} onBack={onBack}>
      <div className="screen-body sch cash-past">
        {months.length ? <div className="card cash-months">{months.map(m => {
          const sum = cashMonth(cash, m);
          return <button key={m} type="button" className="cash-month-row" onClick={() => setMonth(m)}>
            <span className="cash-month-name">{cashMonthLabel(m, today, true)}</span>
            <span className="cash-month-info">
              <span>月末の残高 <Yen value={sum.closing} /></span>
              {words.card && <span>{words.in}の合計 <span className="cash-yen">{formatYen(sum.inTotal)}</span></span>}
              <span>{words.out}の合計 <span className="cash-yen">{formatYen(sum.outTotal)}</span></span>
            </span>
            <Icon name="right" />
          </button>;
        })}</div> : <p className="cash-none">前月以前の記録はありません</p>}
        <button type="button" className="danger-fill cash-clear" disabled={!months.length} onClick={onClear}>過去のデータを削除</button>
      </div>
    </Screen>
    {month && <Screen title={`${prefix}${cashMonthLabel(month, today, true)}`} onBack={() => setMonth(null)}>
      <div className="screen-body cash cash-detail">
        {words.card ? <IcMonthBlock summary={cashMonth(cash, month)} words={words} today={today} lastLabel={`${cashMonthLabel(month, today)}末の残高`} onEdit={onEdit} cardName={cardName} note={note} />
          : <CashMonthBlock summary={cashMonth(cash, month)} words={words} today={today} lastLabel={`${cashMonthLabel(month, today)}の月末の残高`} onEdit={onEdit} />}
      </div>
    </Screen>}
  </>;
}
/** 「過去のデータを削除」の確認。 */
function CashClearConfirm({ cash, target, today, onConfirm, onCancel }: { cash: Cash; target: string; today: string; onConfirm: () => Promise<void>; onCancel: () => void }) {
  const info = cashPastInfo(cash, today), { error, saving, run } = useSubmit();
  if (!info) return null;
  const range = info.from === info.to ? cashMonthLabel(info.from, today) : `${cashMonthLabel(info.from, today)}〜${cashMonthLabel(info.to, today)}`;
  return <Modal className="time-modal" title="過去のデータを削除" busy={saving} onClose={onCancel}>
    <p className="confirm-text">{target && `${target}の`}{range}の記録（{info.count}件）を削除します。今の残高は変わりません。元に戻せません。</p>
    {error && <p className="field-error" role="alert">{error}</p>}
    <div className="confirm-actions">
      <button type="button" className="secondary" disabled={saving} onClick={onCancel}>キャンセル</button>
      <button type="button" className="danger-fill" disabled={saving} onClick={() => void run(onConfirm)}>削除</button>
    </div>
  </Modal>;
}

/* ---------- 残高確認タブ（現金管理とはデータがつながらない別の機能） ---------- */
/** 「+1,234円」「−1,234円」。 */
const signedYen = (n: number) => `${n > 0 ? '+' : ''}${formatYen(n)}`;
const monthLabel = (month: string) => { const [y, m] = month.split('-').map(Number); return `${y}年${m}月`; };
/** 残高確認の入力カード・確認カードの種類。 */
type BalanceCardState =
  | { kind: 'record'; isNew: boolean; value: BalanceRecord }
  | { kind: 'rule'; isNew: boolean; value: BalanceRule }
  | { kind: 'account'; isNew: boolean; value: BalanceAccount }
  | { kind: 'clear' };
/** 残高確認の表示のしかた（どれも保存しない）：対象の口座（null は「すべて」）と、内訳を開いている統合した行。 */
type BalanceViewState = { scope: BalanceScope; open: ReadonlySet<string>; toggle: (key: string) => void };
const BALANCE_DEFAULT_VIEW: BalanceViewState = { scope: null, open: new Set(), toggle: () => {} };
const accountName = (balance: Balance, id: string) => balance.accounts.find(a => a.id === id)?.name ?? '';
/** 1か月のカード：年月、入出金（日付の古い順。同じ名前のものは1行に統合）、月末の残高。行を押すと、手動の入出金または定期引き落としの入力カード、統合した行なら内訳を開く。 */
function BalanceMonthCard({ balance, month, today, view, preview = false, onOpen }: { balance: Balance; month: string; today: string; view: BalanceViewState; preview?: boolean; onOpen: (card: BalanceCardState) => void }) {
  const { scope } = view, rows = groupBalanceRows(balanceRows(balance, month, scope));
  // 項目の下の小さな文字：「すべて」では口座名（口座が1つだけなら出さない）、移動は相手の口座
  const subText = ({ record: r, rule }: BalanceRow) => {
    if (r?.kind === 'move') return scope === null ? `${accountName(balance, r.from)} → ${accountName(balance, r.to)}` : scope === r.from ? `→ ${accountName(balance, r.to)}` : `${accountName(balance, r.from)} →`;
    return scope === null && balance.accounts.length > 1 ? accountName(balance, (r ?? rule!).account) : '';
  };
  /** 1行。detail は統合した行の内訳、group は統合した行。 */
  const line = (row: BalanceRow | BalanceGroup, detail = false) => {
    const group = 'rows' in row ? row : null, single = 'rows' in row ? null : row, openKey = `${month}:${row.key}`, open = !!group && view.open.has(openKey);
    const [, m, d] = row.date.split('-').map(Number), done = !detail && row.date < today;
    const subs = group ? [...new Set(group.rows.map(subText))] : [subText(single!)], sub = subs.length === 1 ? subs[0] : '';
    const move = single?.record?.kind === 'move', neutral = move && scope === null;
    const item = group ? `${group.item} ×${group.rows.length}` : row.item || (move ? '移動' : ''), yen = neutral ? formatYen(single!.record!.amount) : signedYen(row.amount);
    return <Fragment key={row.key}>
      <button type="button" className={`cash-row bal-row${done ? ' done' : ''}${detail ? ' detail' : ''}`} tabIndex={preview ? -1 : undefined} aria-expanded={group ? open : undefined}
        aria-label={[`${m}/${d}`, item, single?.rule && '定期', done && '済', sub, yen].filter(Boolean).join('　')}
        onClick={preview ? undefined : () => group ? view.toggle(openKey) : onOpen(single!.record ? { kind: 'record', isNew: false, value: single!.record } : { kind: 'rule', isNew: false, value: single!.rule! })}>
        {group && <span className="bal-fold">{open ? '▾' : '▸'}</span>}
        <span className="cash-date">{m}/{d}</span>
        <span className="cash-memo">{item}{single?.rule && <span className="bal-mark">定期</span>}{done && <span className="bal-mark past">済</span>}{sub && <span className="bal-sub">{sub}</span>}</span>
        <span className={`bal-amount ${neutral ? 'move' : row.amount > 0 ? 'in' : 'out'}`}>{yen}</span>
      </button>
      {open && group!.rows.map(r => line(r, true))}
    </Fragment>;
  };
  return <section className="card bal-card" aria-label={monthLabel(month)} data-month={month}>
    <h2>{monthLabel(month)}</h2>
    {rows.length ? rows.map(r => line(r)) : <div className="cash-empty">入出金はありません</div>}
    <div className="bal-closing"><span>{Number(month.slice(5))}月末の残高</span><Yen value={balanceClosing(balance, month, scope)} /></div>
  </section>;
}
/** メイン画面：口座の切り替え（2つ以上のとき）と、今月から、手動の入出金の最後の月までのカード。 */
function BalanceView({ balance, today, view, preview, onScope, onAdd, onOpen }: {
  balance: Balance; today: string; view: BalanceViewState; preview: boolean; onScope: (scope: BalanceScope) => void; onAdd: () => void; onOpen: (card: BalanceCardState) => void;
}) {
  return <div className="cash">
    {!balance.accounts.length && <p className="bal-guide">⋮ メニューの『口座と最初の残高』から口座を登録してください</p>}
    {balance.accounts.length > 1 && <div className="bal-scopes" role="radiogroup" aria-label="表示する口座">
      {[{ id: null, name: 'すべて' }, ...balance.accounts].map(a => <button key={a.id ?? ''} type="button" role="radio" aria-checked={view.scope === a.id} className={view.scope === a.id ? 'on' : ''} tabIndex={preview ? -1 : undefined}
        onClick={preview ? undefined : e => { onScope(a.id); e.currentTarget.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }}>{a.name}</button>)}
    </div>}
    {balanceMonths(balance, today, view.scope).map(m => <BalanceMonthCard key={m} balance={balance} month={m} today={today} view={view} preview={preview} onOpen={onOpen} />)}
    <div className="cash-spacer" />
    <button type="button" className="fab" aria-label="入出金を追加" tabIndex={preview ? -1 : undefined} onClick={preview ? undefined : onAdd}><Icon name="add" size={28} /></button>
  </div>;
}
/** 「前月以前」の画面（現金管理と同じ形）。選んでいる口座の月を並べる。月を押すと、その月のカードを表示する。削除はすべての口座が対象。 */
function BalancePast({ balance, today, view, onOpen, onBack }: { balance: Balance; today: string; view: BalanceViewState; onOpen: (card: BalanceCardState) => void; onBack: () => void }) {
  const [month, setMonth] = useState<string | null>(null), months = balancePastMonths(balance, today, view.scope);
  return <>
    <Screen title="前月以前" onBack={onBack}>
      <div className="screen-body sch cash-past">
        {view.scope !== null && <p className="bal-guide">表示している口座：{accountName(balance, view.scope)}</p>}
        {months.length ? <div className="card cash-months">{months.map(m => <button key={m} type="button" className="cash-month-row" onClick={() => setMonth(m)}>
          <span className="cash-month-name">{monthLabel(m)}</span>
          <span className="cash-month-info"><span>月末の残高 <Yen value={balanceClosing(balance, m, view.scope)} /></span></span>
          <Icon name="right" />
        </button>)}</div> : <p className="cash-none">前月以前の記録はありません</p>}
        <button type="button" className="danger-fill cash-clear" disabled={!balancePastMonths(balance, today).length} onClick={() => onOpen({ kind: 'clear' })}>過去のデータを削除</button>
      </div>
    </Screen>
    {month && <Screen title={monthLabel(month)} onBack={() => setMonth(null)}>
      <div className="screen-body cash cash-detail"><BalanceMonthCard balance={balance} month={month} today={today} view={view} onOpen={onOpen} /></div>
    </Screen>}
  </>;
}
/** 「口座と最初の残高」の画面：合計額と、口座ごとの内訳（繰越があれば口座ごとと合計を出し、合計額に含める）。 */
function BalanceAccounts({ balance, onOpen, onBack }: { balance: Balance; onOpen: (card: BalanceCardState) => void; onBack: () => void }) {
  const { accounts, carry } = balance;
  return <Screen title="口座と最初の残高" onBack={onBack}>
    <div className="screen-body sch">
      <div className="bal-total"><span>合計</span><Yen value={accountsTotal(balance) + carryTotal(balance)} /></div>
      {accounts.length ? <div className="card">{accounts.map(a => {
        const own = carryTotal(balance, a.id), desc = own ? `繰越 ${formatYen(own)}` : '';
        return <button key={a.id} type="button" className="cash-row bal-set-row" aria-label={[a.name, desc, formatYen(a.start)].filter(Boolean).join('　')} onClick={() => onOpen({ kind: 'account', isNew: false, value: a })}>
          <span className="cash-memo">{a.name}{desc && <span className="bal-desc">{desc}</span>}</span><Yen value={a.start} className="bal-value" />
        </button>;
      })}</div> : <div className="rec-empty">右下の＋ボタンで、口座と最初の残高を登録します</div>}
      {carry && <div className="bal-carry"><span>繰越（過去のデータの削除分）</span><Yen value={carryTotal(balance)} className="bal-value" /></div>}
    </div>
    <button type="button" className="fab" aria-label="口座を追加" onClick={() => onOpen({ kind: 'account', isNew: true, value: { id: createId(), name: '', start: 0 } })}><Icon name="add" size={28} /></button>
  </Screen>;
}
const everyLabel = (every: 1 | 2) => every === 1 ? '毎月' : '隔月';
/** 「定期引き落とし」の画面：登録の一覧。 */
function BalanceRules({ balance, today, onOpen, onBack }: { balance: Balance; today: string; onOpen: (card: BalanceCardState) => void; onBack: () => void }) {
  return <Screen title="定期引き落とし" onBack={onBack}>
    <div className="screen-body sch">
      {balance.rules.length ? <div className="card">{balance.rules.map(r => {
        const desc = `${everyLabel(r.every)}${r.day}日・${monthLabel(r.from)}から${balance.accounts.length > 1 ? `・${accountName(balance, r.account)}` : ''}`;
        return <button key={r.id} type="button" className="cash-row bal-set-row" aria-label={[r.item, desc, formatYen(r.amount)].filter(Boolean).join('　')} onClick={() => onOpen({ kind: 'rule', isNew: false, value: r })}>
          <span className="cash-memo">{r.item}<span className="bal-desc">{desc}</span></span><Yen value={r.amount} className="bal-value" />
        </button>;
      })}</div> : <div className="rec-empty">右下の＋ボタンで、定期引き落としを登録します</div>}
    </div>
    <button type="button" className="fab" aria-label="定期引き落としを追加" onClick={() => onOpen({ kind: 'rule', isNew: true, value: { id: createId(), account: '', day: Number(today.slice(8)), item: '', amount: 0, every: 1, from: today.slice(0, 7) } })}><Icon name="add" size={28} /></button>
  </Screen>;
}
/** 残高確認の入力カードの共通の形。決定・削除は、保存に成功してから閉じる。blocked は削除できない理由（あれば、削除を押したときに出す）。 */
function BalanceForm({ title, isNew, removeText, blocked, ok, onSave, onDelete, onCancel, children }: {
  title: string; isNew: boolean; removeText: string; blocked?: string; ok: boolean; onSave: () => Promise<void>; onDelete: () => Promise<void>; onCancel: () => void; children: ReactNode;
}) {
  const [removing, setRemoving] = useState(false), { error, saving, run } = useSubmit();
  const alert = error && <p className="field-error" role="alert">{error}</p>;
  return <Modal className="time-modal" title={removing ? `${title}を削除` : `${title}の${isNew ? '追加' : '修正'}`} busy={saving} onClose={onCancel}>
    {removing && <>
      <p className="confirm-text">{removeText}</p>
      {alert}
      <div className="confirm-actions">
        <button type="button" className="secondary" disabled={saving} onClick={() => setRemoving(false)}>キャンセル</button>
        <button type="button" className="danger-fill" disabled={saving} onClick={() => void run(onDelete)}>削除</button>
      </div>
    </>}
    <form className="entry-editor cash-editor" hidden={removing} noValidate onSubmit={e => { e.preventDefault(); if (ok) void run(onSave); }}>
      <fieldset disabled={saving}>
        {children}
        <div className="editor-control-row">
          <button className="primary" type="submit" disabled={!ok}>決定</button>
          <button className="secondary" type="button" onClick={onCancel}>キャンセル</button>
        </div>
        {!removing && alert}
        {!isNew && <button className="danger text-button" type="button" onClick={() => { if (blocked) void run(() => Promise.reject(new Error(blocked))); else setRemoving(true); }}>削除</button>}
      </fieldset>
    </form>
  </Modal>;
}
/** 口座を選ぶ欄。 */
function AccountField({ label, balance, value, wide, onChange }: { label: string; balance: Balance; value: string; wide?: boolean; onChange: (id: string) => void }) {
  return <label className={`cash-field${wide ? ' bal-field' : ''}`}><span>{label}</span><select aria-label={label} value={value} onChange={e => onChange(e.target.value)}>
    {balance.accounts.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>;
}
/** onAccount は、入力カードで口座を選んだとき（次に開くときの初めの値にする）。 */
type BalanceEditorProps<T> = { value: T; isNew: boolean; balance: Balance; today: string; onAccount: (id: string) => void; onSave: (next: (b: Balance) => Balance) => Promise<void>; onCancel: () => void };
function BalanceRecordEditor({ value, isNew, balance, today, onAccount, onSave, onCancel }: BalanceEditorProps<BalanceRecord>) {
  const other = (id: string) => balance.accounts.find(a => a.id !== id)?.id ?? '';
  // account は、出金・入金の口座と、移動の移動元を兼ねる
  const [account, setAccount] = useState(value.kind === 'move' ? value.from : value.account), [to, setTo] = useState(value.kind === 'move' ? value.to : other(account));
  const [date, setDate] = useState(value.date), [item, setItem] = useState(value.item), [amount, setAmount] = useState(isNew ? '' : String(value.amount)), [kind, setKind] = useState(value.kind);
  const yen = parseYen(amount), { min, max } = balanceDateRange(balance, today);
  const dateOk = /^\d{4}-\d{2}-\d{2}$/.test(date) && date <= max && (!min || date >= min);
  const multi = balance.accounts.length > 1, same = kind === 'move' && account === to;
  const next = (): BalanceRecord => ({ id: value.id, date, item, amount: yen!, ...(kind === 'move' ? { kind, from: account, to } : { kind, account }) });
  return <BalanceForm title="入出金" isNew={isNew} removeText="この入出金を削除しますか？" ok={!same && dateOk && yen !== null && yen >= 1} onCancel={onCancel}
    onSave={() => onSave(b => saveBalanceRecord(b, next(), today))} onDelete={() => onSave(b => removeBalanceRecord(b, value.id))}>
    <div className="cash-kinds" role="radiogroup" aria-label="種類">
      {(multi ? ['out', 'in', 'move'] as const : ['out', 'in'] as const).map(k => <button key={k} type="button" role="radio" aria-checked={kind === k} className={`${k}${kind === k ? ' on' : ''}`}
        onClick={() => { setKind(k); if (k === 'move' && kind !== 'move' && account === to) setTo(other(account)); }}>{k === 'move' ? '移動' : kindLabel(k)}</button>)}
    </div>
    {multi && (kind === 'move' ? <>
      <AccountField label="移動元" balance={balance} value={account} onChange={setAccount} />
      <AccountField label="移動先" balance={balance} value={to} onChange={setTo} />
      {same && <p className="field-error">移動元と移動先は、別の口座を選んでください。</p>}
    </> : <AccountField label="口座" balance={balance} value={account} onChange={id => { setAccount(id); onAccount(id); }} />)}
    <label className="cash-field"><span>日付</span><input aria-label="日付" type="date" min={min} max={max} required value={date} onChange={e => setDate(e.target.value)} /></label>
    <label className="cash-field"><span>項目</span><input aria-label="項目" placeholder="例：クレジットカード" value={item} onChange={e => setItem(e.target.value)} /></label>
    <label className="cash-field"><span>金額</span><YenInput value={amount} label="金額" onChange={setAmount} /></label>
    {!dateOk && <p className="field-error">{min && date && date < min ? `${monthLabel(min.slice(0, 7))}より前は削除済みのため、入れられません。` : `日付は${BALANCE_YEARS}年先までの日を選んでください。`}</p>}
  </BalanceForm>;
}
function BalanceRuleEditor({ value, isNew, balance, today, onAccount, onSave, onCancel }: BalanceEditorProps<BalanceRule>) {
  const [day, setDay] = useState(value.day), [item, setItem] = useState(value.item), [amount, setAmount] = useState(isNew ? '' : String(value.amount)), [every, setEvery] = useState(value.every), [from, setFrom] = useState(value.from);
  const [account, setAccount] = useState(value.account);
  const yen = parseYen(amount), { min, max } = balanceFromRange(today);
  const fromOk = isMonthKey(from) && (from === value.from || (from >= min && from <= max));
  return <BalanceForm title="定期引き落とし" isNew={isNew} removeText="この定期引き落としを削除しますか？これまでの月の分も計算から外れます。" ok={fromOk && yen !== null && yen >= 1} onCancel={onCancel}
    onSave={() => onSave(b => saveBalanceRule(b, { ...value, account, day, item, amount: yen!, every, from }))} onDelete={() => onSave(b => removeBalanceRule(b, value.id))}>
    <div className="cash-kinds bal-every" role="radiogroup" aria-label="くり返し">
      {([1, 2] as const).map(n => <button key={n} type="button" role="radio" aria-checked={every === n} className={every === n ? 'on' : ''} onClick={() => setEvery(n)}>{everyLabel(n)}</button>)}
    </div>
    {balance.accounts.length > 1 && <AccountField wide label="口座" balance={balance} value={account} onChange={id => { setAccount(id); onAccount(id); }} />}
    <label className="cash-field bal-field"><span>引き落とし日</span><select aria-label="引き落とし日" value={day} onChange={e => setDay(Number(e.target.value))}>{Array.from({ length: 31 }, (_, i) => <option key={i} value={i + 1}>{i + 1}日</option>)}</select></label>
    <label className="cash-field bal-field"><span>項目</span><input aria-label="項目" placeholder="例：家賃" value={item} onChange={e => setItem(e.target.value)} /></label>
    <label className="cash-field bal-field"><span>金額</span><YenInput value={amount} label="金額" onChange={setAmount} /></label>
    <label className="cash-field bal-field"><span>開始月</span><input aria-label="開始月" type="month" min={min} max={max} required value={from} onChange={e => setFrom(e.target.value)} /></label>
    {day > 28 && <p className="cash-note bal-note">{day}日がない月は、その月の末日に引き落とします。</p>}
    {!fromOk && <p className="field-error">開始月は前後{BALANCE_YEARS}年の月を選んでください。</p>}
  </BalanceForm>;
}
function BalanceAccountEditor({ value, isNew, balance, onSave, onCancel }: BalanceEditorProps<BalanceAccount>) {
  const [name, setName] = useState(value.name), [amount, setAmount] = useState(isNew ? '' : String(value.start)), start = parseYen(amount, true);
  return <BalanceForm title="口座" isNew={isNew} removeText={`「${value.name}」を削除しますか？最初の残高${carryTotal(balance, value.id) ? 'と繰越' : ''}の合計から外れます。`}
    blocked={balanceAccountUsed(balance, value.id) ? 'この口座を使っている入出金・定期引き落としがあるため削除できません' : undefined} ok={!!name.trim() && start !== null} onCancel={onCancel}
    onSave={() => onSave(b => saveBalanceAccount(b, { ...value, name, start: start! }))} onDelete={() => onSave(b => removeBalanceAccount(b, value.id))}>
    <label className="cash-field bal-field"><span>口座名</span><input aria-label="口座名" placeholder="例：A銀行" value={name} onChange={e => setName(e.target.value)} /></label>
    <label className="cash-field bal-field"><span>最初の残高</span><YenInput value={amount} label="最初の残高" onChange={setAmount} /></label>
  </BalanceForm>;
}
/** 「過去のデータを削除」の確認。 */
function BalanceClearConfirm({ balance, today, onSave, onCancel }: Omit<BalanceEditorProps<never>, 'value' | 'isNew' | 'onAccount'>) {
  const info = balancePastInfo(balance, today), { error, saving, run } = useSubmit();
  if (!info) return null;
  const range = info.from === info.to ? cashMonthLabel(info.from, today) : `${cashMonthLabel(info.from, today)}〜${cashMonthLabel(info.to, today)}`;
  return <Modal className="time-modal" title="過去のデータを削除" busy={saving} onClose={onCancel}>
    <p className="confirm-text">すべての口座の、{range}の入出金（{info.count}件）を削除します。今の残高は変わりません。定期引き落としの登録は消えません。元に戻せません。</p>
    {error && <p className="field-error" role="alert">{error}</p>}
    <div className="confirm-actions">
      <button type="button" className="secondary" disabled={saving} onClick={onCancel}>キャンセル</button>
      <button type="button" className="danger-fill" disabled={saving} onClick={() => void run(() => onSave(b => clearBalancePast(b, today)))}>削除</button>
    </div>
  </Modal>;
}

/* ---------- 残量タブ（モバイル回線・AI などの残りと、更新日までの目安） ---------- */
/** 開いているカード：使用量の入力か、項目の設定（追加・変更）。 */
type QuotaCardState = { kind: 'used'; item: QuotaItem } | { kind: 'item'; isNew: boolean; item: QuotaItem };
const QUOTA_SETUP = '⋮ メニューの「項目の編集」から設定してください';
/** 円グラフ：内側の輪は使った分、外側の細い輪は期間の過ぎた分（どちらも12時の位置から時計回り）。真ん中は残りの割合。 */
function QuotaRing({ status: { state, used, elapsed } }: { status: QuotaStatus }) {
  const percent = (x: number) => `${Math.round(Number((x * 100).toFixed(6)))}%`;
  const arc = (name: string, r: number, ratio: number | null) => <>
    <circle className={`${name} track`} cx="36" cy="36" r={r} />
    {ratio !== null && ratio > 0 && <circle className={name} cx="36" cy="36" r={r} pathLength="100" strokeDasharray={`${ratio * 100} 100`} transform="rotate(-90 36 36)" />}
  </>;
  const label = state === 'setup' ? '設定が足りません' : `使用 ${used === null ? '未入力' : percent(used)}、期間の経過 ${percent(elapsed!)}`;
  return <svg className="quota-ring" viewBox="0 0 72 72" width="72" height="72" role="img" aria-label={label}>
    {arc('elapsed', 34, elapsed)}{arc('used', 26.5, used)}
    {used === null ? <text className="value" x="36" y="41">—</text> : <><text x="36" y="31">残り</text><text className="value" x="36" y="46">{percent(1 - used)}</text></>}
  </svg>;
}
function QuotaView({ items, preview, onOpen }: { items: QuotaItem[]; preview: boolean; onOpen: (card: QuotaCardState) => void }) {
  // 目安と期間の経過のため、分の切り替わりと、アプリに戻ってきたときに現在時刻を取り直す
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    if (preview) return;
    const timer = window.setTimeout(() => setNow(new Date()), 60000 - Date.now() % 60000 + 20);
    const visible = () => { if (document.visibilityState === 'visible') setNow(new Date()); };
    document.addEventListener('visibilitychange', visible);
    return () => { clearTimeout(timer); document.removeEventListener('visibilitychange', visible); };
  }, [now, preview]);
  if (!items.length) return <p className="placeholder">⋮ メニューの「項目の編集」から項目を追加してください</p>;
  return <div className="quota">{items.map(item => {
    const s = quotaStatus(item, now), amounts = s.state === 'ok' ? quotaAmounts(item) : null;
    return <button key={item.id} type="button" className="card quota-card" tabIndex={preview ? -1 : undefined}
      onClick={preview ? undefined : () => onOpen(s.state === 'setup' ? { kind: 'item', isNew: false, item } : { kind: 'used', item })}>
      <QuotaRing status={s} />
      <span className="quota-text">
        <span className="quota-name">{item.name}</span>
        {s.state === 'setup' && <span className="quota-guide">{QUOTA_SETUP}</span>}
        {s.state === 'empty' && <span className="quota-guide">使用量を入力してください</span>}
        {s.state === 'stale' && <span className="quota-guide">更新日を過ぎました。使用量を入力してください</span>}
        {amounts && <>
          <span className="quota-line">使用 <b>{amounts.used}</b>{item.unit === 'GB' && ` / ${item.total}GB`}</span>
          <span className="quota-line">残り {amounts.left}</span>
          <span className="quota-line">1日あたり {quotaPerDayText(s.perDay, item.unit)}</span>
          <span className={`quota-line quota-pace${s.over ? ' over' : ''}`}>ペース：{s.over ? '使いすぎ' : '余裕あり'}</span>
        </>}
      </span>
    </button>;
  })}</div>;
}
/** 量の入力欄（step に合った数字のキーボードと単位）。 */
function QuotaInput({ value, unit, step, label, onChange, inputRef }: { value: string; unit: QuotaUnit; step: QuotaStep; label: string; onChange: (v: string) => void; inputRef?: Ref<HTMLInputElement> }) {
  return <div className="cash-input"><input ref={inputRef} aria-label={label} inputMode={step === 1 ? 'numeric' : 'decimal'} enterKeyHint="done" autoComplete="off" value={value} onChange={e => onChange(e.target.value)} /><span>{unit}</span></div>;
}
/** 使用量の入力カード。保存に成功してから閉じる。 */
function QuotaUsedEditor({ item, onSave, onCancel }: { item: QuotaItem; onSave: (used: number) => Promise<void>; onCancel: () => void }) {
  const [text, setText] = useState(item.used === null ? '' : String(item.used)), { error, saving, run } = useSubmit();
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { input.current?.focus(); input.current?.select(); }, []); // すぐに入力し直せるようにする
  const value = parseQuota(text, item.step), ok = validQuotaUsed(item, value);
  const reason = !text.trim() ? '使用量を入力してください。' : `0〜${item.unit === 'GB' ? item.total : 100}${item.unit} を、${item.step === 1 ? '整数' : `${item.step}単位`}で入力してください。`;
  return <Modal className="time-modal" title={`${item.name}の使用量`} busy={saving} onClose={onCancel}>
    <form className="entry-editor cash-editor" aria-label="使用量の入力" noValidate onSubmit={e => { e.preventDefault(); if (ok) void run(() => onSave(value!)); }}>
      <fieldset disabled={saving}>
        <QuotaInput inputRef={input} value={text} unit={item.unit} step={item.step} label="使用量" onChange={setText} />
        {!ok && <p className="field-error">{reason}</p>}
        <div className="editor-control-row">
          <button className="primary" type="submit" disabled={!ok}>決定</button>
          <button className="secondary" type="button" onClick={onCancel}>キャンセル</button>
        </div>
        {error && <p className="field-error" role="alert">{error}</p>}
      </fieldset>
    </form>
  </Modal>;
}
/** 項目の設定カード（追加・変更）。「月末」と「曜日」はどちらか1つだけ選べる。 */
function QuotaItemEditor({ item, isNew, onSave, onDelete, onCancel }: { item: QuotaItem; isNew: boolean; onSave: (item: QuotaItem) => Promise<void>; onDelete: () => Promise<void>; onCancel: () => void }) {
  const week = item.reset.type === 'week' ? item.reset : null;
  const [name, setName] = useState(item.name), [unit, setUnit] = useState(item.unit), [total, setTotal] = useState(item.total === null ? '' : String(item.total));
  const [timing, setTiming] = useState<QuotaReset['type'] | null>(item.reset.type), [dow, setDow] = useState(week?.dow ?? null), [hour, setHour] = useState(week?.hour ?? 0);
  const [step, setStep] = useState(item.step), stepPicked = useRef(!isNew); // 新しい項目では、自分で選ぶまで、単位に合わせた初めの値にする
  const pickUnit = (u: QuotaUnit) => { setUnit(u); if (!stepPicked.current) setStep(quotaStepFor(u)); };
  const amount = parseQuota(total, 0.1), totalOk = unit === '%' || (amount !== null && amount > 0 && amount <= QUOTA_MAX);
  const reason = !name.trim() ? '名前を入力してください。' : !totalOk ? (total.trim() ? `全体の量は 0.1〜${QUOTA_MAX}GB を、小数第1位までで入力してください。` : '全体の量を入力してください。')
    : !timing ? '更新のタイミングを選んでください。' : timing === 'week' && dow === null ? '曜日を選んでください。' : '';
  return <BalanceForm title="項目" isNew={isNew} removeText={`「${item.name}」を削除しますか？入力した使用量も消えます。`} ok={!reason} onCancel={onCancel} onDelete={onDelete}
    onSave={() => onSave({ ...item, name, unit, step, total: unit === 'GB' ? amount : null, reset: timing === 'week' ? { type: 'week', dow, hour } : { type: 'month' } })}>
    <label className="cash-field bal-field"><span>名前</span><input aria-label="名前" placeholder="例：モバイル回線" value={name} onChange={e => setName(e.target.value)} /></label>
    <div className="cash-field bal-field"><span>単位</span><div className="cash-kinds bal-every quota-units" role="radiogroup" aria-label="単位">
      {(['GB', '%'] as const).map(u => <button key={u} type="button" role="radio" aria-checked={unit === u} className={unit === u ? 'on' : ''} onClick={() => pickUnit(u)}>{u}</button>)}
    </div></div>
    {unit === 'GB' && <label className="cash-field bal-field"><span>全体の量</span><QuotaInput value={total} unit="GB" step={0.1} label="全体の量" onChange={setTotal} /></label>}
    <div className="cash-field bal-field"><span>入力の単位</span><div className="cash-kinds bal-every quota-units" role="radiogroup" aria-label="入力の単位">
      {QUOTA_STEPS.map(s => <button key={s} type="button" role="radio" aria-checked={step === s} className={step === s ? 'on' : ''} onClick={() => { stepPicked.current = true; setStep(s); }}>{s}</button>)}
    </div></div>
    <div className="quota-timing" role="group" aria-label="更新のタイミング">
      <span>更新のタイミング</span>
      <div>{([['month', '月末'], ['week', '曜日']] as const).map(([type, label]) => <label key={type} className="check-label"><input type="checkbox" checked={timing === type} onChange={e => setTiming(e.target.checked ? type : null)} />{label}</label>)}</div>
    </div>
    {timing === 'week' && <div className="quota-week">
      <select aria-label="曜日を選ぶ" value={dow ?? ''} onChange={e => setDow(e.target.value === '' ? null : Number(e.target.value))}>
        <option value="" disabled>曜日</option>{[...DOW].map((d, i) => <option key={d} value={i}>{d}曜日</option>)}
      </select>
      <select aria-label="時" value={hour} onChange={e => setHour(Number(e.target.value))}>{Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{h}時</option>)}</select>
    </div>}
    {reason && <p className="field-error">{reason}</p>}
  </BalanceForm>;
}
/** 「項目の編集」の画面：項目の一覧（作った順）。 */
function QuotaItems({ items, onOpen, onBack }: { items: QuotaItem[]; onOpen: (card: QuotaCardState) => void; onBack: () => void }) {
  const describe = ({ unit, total, reset }: QuotaItem) => [
    unit === '%' ? '%' : total === null ? 'GB・全体の量が未設定' : `GB・全体 ${total}GB`,
    reset.type === 'month' ? '月末' : reset.dow === null ? '曜日が未設定' : `毎週${DOW[reset.dow]}曜 ${reset.hour}時`].join('・');
  return <Screen title="項目の編集" onBack={onBack}>
    <div className="screen-body sch">
      {items.length ? <div className="card">{items.map(item => <button key={item.id} type="button" className="cash-row bal-set-row" aria-label={`${item.name}　${describe(item)}`} onClick={() => onOpen({ kind: 'item', isNew: false, item })}>
        <span className="cash-memo">{item.name}<span className="bal-desc">{describe(item)}</span></span><Icon name="right" />
      </button>)}</div> : <div className="rec-empty">右下の＋ボタンで、項目を追加します</div>}
    </div>
    <button type="button" className="fab" aria-label="項目を追加" onClick={() => onOpen({ kind: 'item', isNew: true, item: { id: createId(), name: '', unit: 'GB', total: null, step: quotaStepFor('GB'), reset: { type: 'month' }, used: null, at: null } })}><Icon name="add" size={28} /></button>
  </Screen>;
}

/* ---------- ファイルの書き出し（バックアップと、交通ICの新家計簿用CSVで共通） ---------- */
function downloadFile(text: string, name: string, type: string): void {
  if (typeof Blob === 'undefined' || typeof URL.createObjectURL !== 'function' || !('download' in document.createElement('a'))) throw new Error('このブラウザーではファイルを保存できません。');
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement('a');
  link.href = url; link.download = name;
  try { document.body.appendChild(link); link.click(); } finally { link.remove(); window.setTimeout(() => URL.revokeObjectURL(url), 30_000); }
}
/** ファイルを Android の共有の画面に渡す。共有した・やめた・この環境では使えない、のどれかを返す。 */
async function shareFile(text: string, name: string, type: string): Promise<'shared' | 'cancelled' | 'unavailable'> {
  try {
    const file = new File([text], name, { type });
    if (!navigator.share || !navigator.canShare?.({ files: [file] })) return 'unavailable';
    await navigator.share({ files: [file] });
    return 'shared';
  } catch (e) {
    const name = (e as Error)?.name;
    return name === 'AbortError' || name === 'InvalidStateError' ? 'cancelled' : 'unavailable'; // InvalidStateError：共有の画面をすでに開いている
  }
}
/* ---------- バックアップ（エクスポート・インポート）。画像は含めない ---------- */
function downloadBackup(data: Data, balance: Balance): void {
  const now = new Date();
  downloadFile(serializeBackup(data, balance, now), backupFilename(now), 'application/json;charset=utf-8');
}
/** 中身はエクスポートと同じ。.json は Chrome で共有できる種類に入っていないので、共有のときだけ .txt にする（インポートではどちらも選べる）。 */
function shareBackup(data: Data, balance: Balance) {
  const now = new Date();
  return shareFile(serializeBackup(data, balance, now), backupFilename(now).replace(/\.json$/, '.txt'), 'text/plain');
}
/** 新しく始めたときの「バックアップから戻しますか？」。ファイルの選択をやめても、このカードは出たまま。 */
function RestoreCard({ onFile, onStart, onClose }: { onFile: () => void; onStart: () => void; onClose: () => void }) {
  return <Modal className="time-modal" title="バックアップから戻しますか？" onClose={onClose}>
    <p className="confirm-text">前のスマホで書き出したバックアップのファイルがあれば、選ぶだけで元に戻せます。</p>
    <div className="confirm-actions"><button type="button" className="secondary" onClick={onStart}>新しく始める</button><button type="button" className="primary" onClick={onFile}>ファイルを選ぶ</button></div>
  </Modal>;
}
/** インポートの確認。置き換えに成功してから閉じ、失敗したら今のデータを残してカード内に表示する。 */
function ImportConfirm({ onConfirm, onCancel }: { onConfirm: () => Promise<void>; onCancel: () => void }) {
  const { error, saving, run } = useSubmit();
  return <Modal className="time-modal" title="データを置き換えますか？" busy={saving} onClose={onCancel}>
    <p className="confirm-text">今あるすべてのデータ（タブ・メモ・リスト・毎日・定期・予定・タイトル候補・プリセット・現金管理・残高確認・交通IC・残量）とゴミ箱が、選んだファイルの内容に置き換わります。画像はそのまま残ります。</p>
    {error && <p className="field-error" role="alert">{error}</p>}
    <div className="confirm-actions"><button type="button" className="secondary" disabled={saving} onClick={onCancel}>キャンセル</button><button type="button" className="danger-fill" disabled={saving} onClick={() => void run(onConfirm)}>{saving ? '置き換え中…' : '置き換える'}</button></div>
  </Modal>;
}
/** 短い知らせのカード（インポートできない理由など）。 */
function InfoModal({ title, message, onClose }: { title: string; message: string; onClose: () => void }) {
  return <Modal className="time-modal" title={title} onClose={onClose}>
    <p className="confirm-text">{message}</p>
    <div className="confirm-actions"><button type="button" className="primary" onClick={onClose}>OK</button></div>
  </Modal>;
}

/* ---------- タブの中身（preview はスワイプ中に隣のタブを見せる仮の表示で、操作できない） ---------- */
type ViewContext = {
  data: Data;
  balance: Balance;
  openBalance: (card: BalanceCardState) => void;
  openQuota: (card: QuotaCardState) => void;
  balanceView: BalanceViewState;
  setBalanceScope: (scope: BalanceScope) => void;
  today: string;
  update: (fn: (d: Data) => Data) => void;
  cashScroll: number;
  saveCashStart: (start: number) => Promise<void>;
  openCash: (record: CashRecord | null) => void;
  icCard: IcScope;
  setIcCard: (card: IcScope) => void;
  recScroll: number;
  titleEdit: { id: string; selectAll: boolean } | null;
  editTitle: (id: string) => void;
  finishTitle: (id: string, text: string) => void;
  change: (id: string, fn: (tab: UserTab) => UserTab, immediate?: boolean) => void;
  latest: (id: string) => Tab | undefined;
  openParents: Set<string>;
  setParentOpen: (id: string, open: boolean) => void;
  openPopup: (popup: PopupState) => void;
  updateData: (fn: (d: Data) => Data, immediate?: boolean) => void;
  flush: () => void;
  dayOpen: Record<SchedTab, string | null>;
  calMonth: Month;
  setCalMonth: (m: Month) => void;
  agendaPos: { current: ListPosition | null };
  openDay: (from: SchedTab, k: string) => void;
  moveDay: (from: SchedTab, delta: number) => void;
  todayTabDay: string;
  /** 「今日の予定」タブの表示日を delta 日進める（0 なら今日に戻す）。 */
  pastShown: boolean; showPast: (show: boolean) => void;
  moveTodayTab: (delta: number) => void;
  openEntry: (date: string, id: string | null) => void;
  openPresetLoad: () => void;
  openCountdown: (c: Countdown) => void;
  openElapsed: (date: string, id: string) => void;
  setTodayImages: (has: boolean) => void;
  weather: Weather | null;
  db: AppDatabase | null;
  imageVersion: number;
};
function TabView({ tab, preview = false, ctx }: { tab: Tab; preview?: boolean; ctx: ViewContext }) {
  // カレンダー・予定一覧ではタイトル行を表示しない（年・月や日付の表示があるため）。
  const showTitle = tab.type !== 'calendar' && tab.type !== 'agenda' && tab.type !== 'today';
  const editingTitle = !preview && isUserTab(tab) && ctx.titleEdit?.id === tab.id;
  let body: ReactNode = <p className="placeholder">準備中です</p>;
  if (tab.type === 'memo') {
    body = <MemoView tab={tab} preview={preview} onText={text => ctx.change(tab.id, t => ({ ...t, text } as MemoTab), false)} />;
  } else if (tab.type === 'list') {
    body = <ListView tab={tab} preview={preview}
      isOpen={id => ctx.openParents.has(id)} setOpen={ctx.setParentOpen}
      change={(fn, immediate) => ctx.change(tab.id, t => fn(t as ListTab), immediate)} latest={() => ctx.latest(tab.id) as ListTab | undefined} openPopup={ctx.openPopup} />;
  } else if (tab.type === 'daily') {
    body = <DailyView data={ctx.data} today={ctx.today} preview={preview} update={ctx.update} />;
  } else if (tab.type === 'recurring') {
    body = <RecurringView data={ctx.data} today={ctx.today} preview={preview} update={ctx.update} scrollKey={ctx.recScroll} />;
  } else if (tab.type === 'cash') {
    body = <CashView cash={ctx.data.cash} words={CASH_WORDS} today={ctx.today} preview={preview} scrollKey={ctx.cashScroll} onStart={ctx.saveCashStart}
      onAdd={() => ctx.openCash(null)} onEdit={r => ctx.openCash(r)} onCheck={() => ctx.updateData(d => toggleCashCheck(d))} />;
  } else if (tab.type === 'ic') {
    const card = preview ? 'all' : ctx.icCard;
    body = <IcView card={card} preview={preview} onCard={ctx.setIcCard}>
      <CashView key={card} cash={cashOf(ctx.data, card)} words={cashWords(card)} today={ctx.today} preview={preview} scrollKey={ctx.cashScroll} onStart={ctx.saveCashStart}
        cardName={card === 'all' ? r => icName(icCardOf(ctx.data, r)) : undefined} note={icNote(ctx.data, card)}
        guide={card === 'all' ? '上の「PASMO」か「Suica」を選んで、最初の残高を入力してください' : undefined}
        onAdd={() => ctx.openCash(null)} onEdit={r => ctx.openCash(r)} />
    </IcView>;
  } else if (tab.type === 'balance') {
    body = <BalanceView balance={ctx.balance} today={ctx.today} view={preview ? BALANCE_DEFAULT_VIEW : ctx.balanceView} onScope={ctx.setBalanceScope} preview={preview} onOpen={ctx.openBalance}
      onAdd={() => ctx.openBalance({ kind: 'record', isNew: true, value: { id: createId(), date: todayKey(), kind: 'out', account: '', amount: 0, item: '' } })} />;
  } else if (tab.type === 'quota') {
    body = <QuotaView items={ctx.data.quota} preview={preview} onOpen={ctx.openQuota} />;
  } else if (tab.type === 'today') {
    // 今日の日別画面（カレンダー・予定一覧から開く日別画面と同じデータ）。「翌日 ›」で翌日以降も表示できる（隣のタブとして見せるときは今日）
    const day = preview ? ctx.today : ctx.todayTabDay;
    body = <DayView data={ctx.data} date={day} today={ctx.today} from="today" preview={preview} db={ctx.db} imageVersion={ctx.imageVersion} weather={ctx.weather} pastShown={ctx.pastShown} onPast={ctx.showPast} update={ctx.updateData} flush={ctx.flush}
      onBack={() => {}} onMove={delta => ctx.moveTodayTab(delta)} onToday={() => ctx.moveTodayTab(0)} onAddTime={() => ctx.openEntry(day, null)} onLoadPreset={ctx.openPresetLoad} onEditTime={id => ctx.openEntry(day, id)} onEditElapsed={id => ctx.openElapsed(day, id)} onImageCount={n => ctx.setTodayImages(n > 0)} />;
  } else if (tab.type === 'calendar' || tab.type === 'agenda') {
    const from = tab.type, day = ctx.dayOpen[from];
    body = day
      ? <DayView data={ctx.data} date={day} today={ctx.today} from={from} preview={preview} db={ctx.db} imageVersion={ctx.imageVersion} weather={ctx.weather} update={ctx.updateData} flush={ctx.flush}
        onBack={requestBack} onMove={delta => ctx.moveDay(from, delta)} onToday={() => ctx.openDay(from, ctx.today)} onAddTime={() => ctx.openEntry(day, null)} onLoadPreset={ctx.openPresetLoad} onEditTime={id => ctx.openEntry(day, id)} onEditElapsed={id => ctx.openElapsed(day, id)} onImageCount={n => ctx.setTodayImages(n > 0)} />
      : from === 'calendar'
        // 隣のタブとして見せるときは、切り替えたときと同じ今月を表示する
        ? <CalendarView data={ctx.data} today={ctx.today} month={preview ? monthOf(ctx.today) : ctx.calMonth} preview={preview} onMonth={ctx.setCalMonth} onOpen={k => ctx.openDay(from, k)} onCountdown={ctx.openCountdown} />
        : <AgendaView data={ctx.data} today={ctx.today} position={preview ? undefined : ctx.agendaPos} preview={preview} onOpen={k => ctx.openDay(from, k)} />;
  }
  return <>
    {showTitle && <header className="titlebar">
      {editingTitle
        ? <EditBox className="title-edit" value={tabTitle(tab)} label="タイトル" enterKeyHint="done" selectAll={ctx.titleEdit!.selectAll}
          onEnter={ta => ta.blur()} onDone={text => ctx.finishTitle(tab.id, text)} />
        // リスト・メモのタイトルはタップして変えられる。毎日・定期・現金管理・残高確認・交通IC・残量のタイトルは変えられない
        : <h1 className={`title${isUserTab(tab) ? '' : ' fixed'}`} data-keep={isUserTab(tab) || undefined}
            onClick={!preview && isUserTab(tab) ? () => ctx.editTitle(tab.id) : undefined}>{tabTitle(tab)}</h1>}
    </header>}
    <main className={`content content-${tab.type}`} aria-label={preview ? undefined : tabTitle(tab)} aria-hidden={preview || undefined}
      onContextMenu={e => { if (!(e.target as Element).closest('textarea, input')) e.preventDefault(); }}>
      {body}
    </main>
  </>;
}

/* ---------- メニュー（⋮ のすぐ下に出るカード） ---------- */
type MenuView = 'main' | 'reorder' | 'start' | 'trash' | 'backup';
const MENU_FADE_MS = 150;
function MenuCard({ open, onClose, children }: { open: boolean; onClose: () => void; children: ReactNode }) {
  const [shown, setShown] = useState(false), [mounted, setMounted] = useState(open), [top, setTop] = useState(0);
  useBackLayer(open, onClose);
  useLayoutEffect(() => { if (open) setTop(tabbarBottom()); }, [open]);
  useEffect(() => {
    if (open) { setMounted(true); const id = requestAnimationFrame(() => requestAnimationFrame(() => setShown(true))); return () => cancelAnimationFrame(id); }
    setShown(false);
    const timer = window.setTimeout(() => setMounted(false), MENU_FADE_MS + 10);
    return () => clearTimeout(timer);
  }, [open]);
  if (!mounted) return null;
  return <div className={`menu-layer${shown ? ' show' : ''}${open ? '' : ' closing'}`}>
    <div className="scrim" onClick={requestBack} />
    <div className="menu-card" role="dialog" aria-modal="true" aria-label="メニュー" style={{ '--menu-top': `${top}px` } as CSSProperties}>{children}</div>
  </div>;
}

function MenuItem({ icon, label, onClick, danger = false }: { icon: IconName; label: string; onClick: () => void; danger?: boolean }) {
  return <button type="button" className={`sheet-item${danger ? ' danger' : ''}`} onClick={onClick}><Icon name={icon} /><span>{label}</span></button>;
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

/** 初めに開くタブを選ぶ（1つだけ。押すとすぐに保存する）。選んだタブが今はないときは「選ばない」にチェックを付ける。 */
function StartTabView({ data, onChoose }: { data: Data; onChoose: (id: string | null) => void }) {
  const chosen = chosenStartTab(data);
  const row = (id: string | null, icon: IconName, label: string) => <button key={id ?? ''} type="button" role="radio" aria-checked={chosen === id} className="sheet-item start-tab" onClick={() => onChoose(id)}>
    <Icon name={icon} size={20} /><span>{label}</span>{chosen === id && <Icon name="check" size={20} />}
  </button>;
  return <div className="sheet-scroll" role="radiogroup" aria-label="初めに開くタブ">
    {row(null, 'history', '選ばない（前回開いていたタブ）')}
    {startTabChoices(data).map(t => row(t.id, tabIcon(t), tabTitle(t)))}
  </div>;
}

function remainText(ms: number): string {
  if (ms < 60 * 1000) return 'まもなく完全に削除';
  const totalMin = Math.floor(ms / 60000), hh = Math.floor(totalMin / 60), mm = totalMin % 60;
  return hh > 0 ? `あと${hh}時間${mm}分で完全に削除` : `あと${mm}分で完全に削除`;
}

/** リストの「削除済み」の一覧（全画面）。削除した日時の新しい順。見るだけで、「元に戻す」だけができる（親を戻すと子も一緒）。 */
function RemovedView({ tab, onRestore, onBack }: { tab: ListTab; onRestore: (id: string) => void; onBack: () => void }) {
  const now = Date.now(), list = removedItems(tab);
  const state = (done: boolean) => done ? '実行済み' : '未完了';
  return <Screen title="削除済み" onBack={onBack}>
    <div className="screen-body removed-list">
      {list.length === 0 ? <p className="sheet-empty">削除済みの項目はありません</p> : list.map(r => <div key={r.item.id} className="removed-entry">
        <div className="trash-row removed-row">
          <div className="trash-info">
            <div className="trash-name removed-text">{r.item.text}</div>
            <div className="trash-meta">{state(r.item.done)}・{remainText(r.deletedAt + REMOVED_TTL - now)}</div>
          </div>
          <button type="button" className="pill-btn" aria-label={`${r.item.text}を元に戻す`} onClick={() => onRestore(r.item.id)}>元に戻す</button>
        </div>
        {r.item.children.map(c => <div key={c.id} className="removed-child">
          <div className="trash-name removed-text">{c.text}</div>
          <div className="trash-meta">{state(c.done)}</div>
        </div>)}
      </div>)}
    </div>
  </Screen>;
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
  const quietSave = useRef(false); // 古いチェックリストの自動削除の保存中（失敗しても知らせない）
  saverRef.current ??= new Autosave({
    save: async next => { await persistData(db.current!, next); },
    onSaved: () => setStorageError(''),
    onError: error => { if (!quietSave.current) setStorageError(errorText(error)); },
  });
  const saver = saverRef.current;
  const [menu, setMenu] = useState(false), [menuView, setMenuView] = useState<MenuView>('main');
  const [version] = useState(appVersion);
  const [titleEdit, setTitleEdit] = useState<{ id: string; selectAll: boolean } | null>(null);
  // リストの子項目を開いている親（保存しない。起動したときは空＝すべて折りたたみ）
  const [openParents, setOpenParents] = useState<Set<string>>(() => new Set());
  const setParentOpen = useCallback((id: string, open: boolean) => setOpenParents(cur => {
    if (cur.has(id) === open) return cur;
    const next = new Set(cur);
    if (open) next.add(id); else next.delete(id);
    return next;
  }), []);
  const [popup, setPopup] = useState<PopupState | null>(null);
  const [today, setToday] = useState(() => todayKey());
  const [dailyEditor, setDailyEditor] = useState(false), [recEditor, setRecEditor] = useState(false);
  const [ruleDetail, setRuleDetail] = useState<{ id: string; isNew: boolean; origName: string } | null>(null);
  const [recScroll, setRecScroll] = useState(0);   // 増やすと、定期タブを直近の未実行の予定の位置へスクロールする
  // 現金管理・交通IC（表示しているほうが対象。下の cashKey）：入力カード、最初の残高の変更、「前月以前」の画面、過去のデータの削除の確認。cashScroll を増やすと、現金管理を一番下へスクロールする
  // 残高確認（ほかのデータとは別のキーに保存する）：データ、全画面の画面、入力カード・確認カード
  const [balance, setBalance] = useState<Balance>(emptyBalance), balanceRef = useRef(balance);
  const [balanceScreen, setBalanceScreen] = useState<'past' | 'accounts' | 'rules' | null>(null), [balanceCard, setBalanceCard] = useState<BalanceCardState | null>(null);
  // 表示する口座（null は「すべて」）、内訳を開いている統合した行、最後に選んだ口座（入力カードの初めの値）。どれも保存しない
  const [balancePicked, setBalancePicked] = useState<BalanceScope>(null), [balanceUnfolded, setBalanceUnfolded] = useState<ReadonlySet<string>>(new Set());
  const lastAccount = useRef<string | null>(null);
  const setBalanceScope = (scope: BalanceScope) => {
    if (scope !== null) lastAccount.current = scope;
    setBalancePicked(scope);
    if (scope !== balanceView.scope) setBalanceUnfolded(new Set());
  };
  const balanceView: BalanceViewState = {
    scope: balance.accounts.length > 1 && balance.accounts.some(a => a.id === balancePicked) ? balancePicked : null, // 選んでいた口座がなくなったら「すべて」
    open: balanceUnfolded,
    toggle: key => setBalanceUnfolded(cur => { const next = new Set(cur); if (!next.delete(key)) next.add(key); return next; }),
  };
  /** 入力カードを開く。新しい入出金・定期引き落としには口座の初めの値を入れる（口座がなければ、開かずに案内する）。 */
  const openBalance = (card: BalanceCardState) => {
    if ((card.kind === 'record' || card.kind === 'rule') && card.isNew) {
      const { accounts } = balanceRef.current, account = balanceView.scope ?? accounts.find(a => a.id === lastAccount.current)?.id ?? accounts[0]?.id;
      if (!account) { setInfo({ title: '口座がありません', message: '先に『口座と最初の残高』から口座を登録してください' }); return; }
      setBalanceCard({ ...card, value: { ...card.value, account } } as BalanceCardState);
      return;
    }
    setBalanceCard(card);
  };
  const showBalance = (next: Balance) => { balanceRef.current = next; setBalance(next); };
  const [countdownsOpen, setCountdownsOpen] = useState(false), [countdownEditor, setCountdownEditor] = useState<CountdownEditorState | null>(null); // カウントダウンの一覧の画面と入力カード
  const [cashEditor, setCashEditor] = useState<CashEditorState | null>(null), [cashStartOpen, setCashStartOpen] = useState(false);
  const [cashPastOpen, setCashPastOpen] = useState(false), [cashClearing, setCashClearing] = useState(false), [cashScroll, setCashScroll] = useState(0);
  const [quotaOpen, setQuotaOpen] = useState(false), [quotaCard, setQuotaCard] = useState<QuotaCardState | null>(null); // 残量：「項目の編集」の画面と、入力カード
  const [icCard, setIcCard] = useState<IcScope>('all'); // 交通ICで選んでいるもの（保存しない。タブを開いたときは、いつも「すべて」）
  const pageRef = useRef<HTMLDivElement>(null), tabbarRef = useRef<HTMLDivElement>(null);
  // 最新のデータ（同じ操作の中で続けて変更しても失わないよう、描画を待たずに更新する）
  const dataRef = useRef<Data | null>(null);
  // 予定：日別画面を開いている日付（カレンダー・予定一覧のタブごと。保存しない）、カレンダーの表示月、予定一覧の位置、時刻の入力カード
  const [dayOpen, setDayOpen] = useState<Record<SchedTab, string | null>>({ calendar: null, agenda: null });
  // 今日に画像があるか（「今日の予定」タブの表示・非表示のため。画像の中身は読まず、枚数だけを数える）
  const [todayImages, setTodayImages] = useState(false);
  // 「今日の予定」タブで表示している日（null は今日。保存しない。今日より前の日にはならない）
  const [todayShown, setTodayShown] = useState<string | null>(null);
  const [pastShownOn, setPastShownOn] = useState<string | null>(null); // 「今日の予定」タブで「過去」を押して、過ぎた予定を表示している日（保存しない）
  const [weather, setWeather] = useState<Weather | null>(null);
  const dayOpenRef = useRef(dayOpen);
  dayOpenRef.current = dayOpen;
  const [calMonth, setCalMonth] = useState<Month>(() => monthOf(todayKey()));
  const agendaPos = useRef<ListPosition | null>(null);
  const [entryEditor, setEntryEditor] = useState<EntryEditorState | null>(null);
  const [elapsedEditor, setElapsedEditor] = useState<ElapsedEditorState | null>(null);
  // 予定の追加機能：画像の読み直し用の番号、予定タイトル一覧・プリセット管理・プリセット編集画面、各確認画面、短いお知らせ
  const [imageVersion, setImageVersion] = useState(0);
  const [titlesOpen, setTitlesOpen] = useState<TitleListKey | null>(null), [presetsOpen, setPresetsOpen] = useState(false);
  // プリセット編集画面：開いている間だけ時刻に ID を付けて、日別画面と同じ部品で編集する
  const [presetView, setPresetView] = useState<{ id: string; entries: Entry[]; checklist: CheckItem[] } | null>(null);
  const presetViewRef = useRef(presetView);
  presetViewRef.current = presetView;
  const [presetEditor, setPresetEditor] = useState<EntryEditorState | null>(null);
  const [presetAction, setPresetAction] = useState<PresetAction | null>(null);
  const [presetDialog, setPresetDialog] = useState<'choose' | 'create' | 'load' | null>(null);
  const [clearing, setClearing] = useState<{ date: string; entries: Entry[] } | null>(null);
  const [manualCopy, setManualCopy] = useState<string | null>(null);
  // 貼り付けて追加：読み取れなかったときの入力欄（items なし）、または追加前の確認（items あり）
  const [paste, setPaste] = useState<{ tabId: string; items: PastedItem[] | null } | null>(null);
  // 画面の下の短いお知らせ（3秒。タップで消える）。tone が muted ならグレー（失敗などのお知らせ）
  const [toast, setToastState] = useState<{ text: string; tone: UpdateTone } | null>(null);
  const setToast = useCallback((text: string, tone: UpdateTone = 'ok') => setToastState(text ? { text, tone } : null), []);
  // 更新履歴の画面、バックアップ（インポートの確認と、読めなかったときの知らせ）
  const [changelogOpen, setChangelogOpen] = useState(false);
  const [removedOpen, setRemovedOpen] = useState<string | null>(null); // 「削除済み」の一覧を開いているリストタブの ID
  const [importing, setImporting] = useState<{ data: Data; balance: Balance } | null>(null);
  const [info, setInfo] = useState<{ title: string; message: string } | null>(null);
  const importInput = useRef<HTMLInputElement>(null);
  // バックアップのお知らせ：日曜日の帯（「あとで」で閉じても、開き直す・戻ってくるとまた出す）と、データが空のときのカード
  const [backupAsk, setBackupAsk] = useState(false), [restoreAsk, setRestoreAsk] = useState(false);
  const backupNotice = useRef<BackupNotice>({});
  const checkBackup = useCallback(() => {
    backupNotice.current = { ...backupNotice.current, ...loadBackupNotice() };
    setBackupAsk(backupDue(new Date(), backupNotice.current.exportedAt));
  }, []);
  /** 端末ごとの記録を残す。残せなかったら知らせて false を返す。 */
  const recordBackup = (value: BackupNotice) => {
    backupNotice.current = { ...backupNotice.current, ...value };
    try { saveBackupNotice(backupNotice.current); return true; } catch { setToast('記録を保存できませんでした。次に開いたとき、またお知らせが出ます', 'muted'); return false; }
  };
  const markExported = () => { setBackupAsk(false); return recordBackup({ exportedAt: Date.now() }); };
  // 開いたときに版が変わっていれば知らせる（画面が表示されてから。端末の中の記録を見るだけで、通信はしない）
  const versionChecked = useRef(false);
  useEffect(() => {
    if (!data || versionChecked.current) return;
    versionChecked.current = true;
    const notice = versionNotice(version);
    if (notice) setToast(notice);
  }, [data, version, setToast]);
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(''), 3000);
    return () => clearTimeout(timer);
  }, [toast]);

  const init = async () => {
    setLoadError(false); setStorageError('');
    try {
      db.current ??= await openAppDatabase();
      const loaded = await loadData(db.current), loadedBalance = await loadBalance(db.current);
      const notices = [];
      if (db.current.mode === 'memory') notices.push('このブラウザーでは端末に保存できません。閉じると入力した内容は消えます。');
      if (loaded.quarantined) notices.push('読めないデータがあったため、消さずに別の場所へ移して、空の状態から始めました。');
      if (loadedBalance.quarantined) notices.push('読めない残高確認のデータがあったため、消さずに別の場所へ移して、空の状態から始めました。');
      showBalance(loadedBalance.balance);
      setNotice(notices.join(''));
      const initial = saver.initialize(loaded.data);
      let purged = openStartTab(fillIcMemo(dropEmptyChecks(purgeTrash(initial))));
      // 開くタブ（前回のタブ）が「今日の予定」で、今日に何もなく非表示のときは、カレンダーから開く
      if (purged.activeId === 'today') {
        const now = todayKey(), images = !dayHasSchedule(purged, now) && await countImages(db.current, now).catch(() => 0);
        setTodayImages(images !== false && images > 0);
        if (images === 0) purged = setActive(purged, 'calendar');
      }
      if (purged !== initial) saver.update(purged, true);
      checkBackup();
      if (db.current.mode !== 'memory' && !backupNotice.current.started && isUntouched(initial, loadedBalance.balance) && !await hasImages(db.current).catch(() => true)) setRestoreAsk(true);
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

  // 古い画像・チェックリストの自動削除：アプリを開いて画面を表示した後、手のすいたときに1回だけ行う（その日すでに行っていれば何もしない）。
  // 知らせは出さず、失敗しても何もしない（最後に消した日が更新されないので、次に開いたときにもう一度試す）。
  const cleanupStarted = useRef(false);
  useEffect(() => {
    if (!data || cleanupStarted.current || !db.current) return;
    cleanupStarted.current = true;
    const target = db.current;
    const run = () => {
      const now = todayKey();
      cleanupOldImages(target, now, daysBefore(now, 1)).then(cleaned => { if (cleaned) setImageVersion(v => v + 1); }, () => {});
      void cleanupChecklists(target, now).catch(() => {});
    };
    // チェックリストは予定データの中にあるので、ふつうの保存で消す。保存できたときだけ、今日行ったことを記録する
    const cleanupChecklists = async (target: AppDatabase, now: string) => {
      if (!await checklistCleanupDue(target, now)) return;
      quietSave.current = true;
      try {
        updateWith(d => dropOldChecklists(d, daysBefore(now, 1)));
        await saver.flush();
      } finally { quietSave.current = false; }
      await recordChecklistCleanup(target, now);
    };
    if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(run, { timeout: 3000 });
    else window.setTimeout(run, 500);
  }, [data]);

  // 天気予報：開いたとき（画面の表示の後）と、アプリに戻ってきたときに、前回の取得から3時間以上たっていれば裏で取得する。
  // 失敗したら何も表示せず、前回の予報を使い続ける（その場では繰り返さず、次に開いたとき・戻ってきたときにもう一度試す）。
  // 予報の記録の保存に失敗しても知らせない（予定データではなく、次に取得し直せばよいため）。
  const weatherRef = useRef<{ started: boolean; loaded: boolean; busy: boolean; value: Weather | null }>({ started: false, loaded: false, busy: false, value: null });
  const refreshWeather = useCallback(() => {
    const state = weatherRef.current, target = db.current;
    if (!state.loaded || state.busy || !target || !weatherStale(state.value)) return;
    state.busy = true;
    fetchWeather().then(next => {
      state.value = next;
      setWeather(next);
      return saveWeather(target, next).catch(() => {});
    }, () => {}).finally(() => { state.busy = false; });
  }, []);
  useEffect(() => {
    if (!data || !db.current || weatherRef.current.started) return;
    weatherRef.current.started = true;
    const target = db.current;
    loadWeather(target).catch(() => undefined).then(raw => {
      const saved = validWeather(raw);
      weatherRef.current.value = saved;
      weatherRef.current.loaded = true;
      if (saved) setWeather(saved);
      if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(refreshWeather, { timeout: 2000 });
      else window.setTimeout(refreshWeather, 300);
    });
  }, [data, refreshWeather]);
  useEffect(() => {
    const visible = () => { if (document.visibilityState === 'visible') refreshWeather(); };
    document.addEventListener('visibilitychange', visible);
    return () => document.removeEventListener('visibilitychange', visible);
  }, [refreshWeather]);

  // 今日の画像の有無を数え直す（開いたとき・日付が変わったとき・画像を追加したときなど）
  const loadedData = !!data;
  useEffect(() => {
    if (!loadedData || !db.current) return;
    let live = true;
    countImages(db.current, today).then(n => { if (live) setTodayImages(n > 0); }, () => {});
    return () => { live = false; };
  }, [loadedData, today, imageVersion]);
  const update = useCallback((next: Data, immediate = true) => {
    if (next === dataRef.current) return;
    dataRef.current = next;
    saver.update(next, immediate);
    setData(next);
  }, [saver]);
  const updateWith = useCallback((fn: (d: Data) => Data, immediate = true) => { if (dataRef.current) update(fn(dataRef.current), immediate); }, [update]);

  /* ---------- 日付の切り替え（開いたままでも0時に毎日タブを新しい日にする） ---------- */
  useEffect(() => {
    let timer = 0;
    // 端末の時刻の変更に備えて、長くても1分ごとに確かめる
    const watch = () => {
      setToday(todayKey());
      const n = new Date(), midnight = new Date(n.getFullYear(), n.getMonth(), n.getDate() + 1);
      timer = window.setTimeout(watch, Math.min(60000, midnight.getTime() - n.getTime() + 20));
    };
    watch();
    const visible = () => {
      if (document.visibilityState !== 'visible') return;
      setToday(todayKey());
      if (dataRef.current) { update(purgeTrash(dataRef.current)); checkBackup(); }
    };
    document.addEventListener('visibilitychange', visible);
    return () => { clearTimeout(timer); document.removeEventListener('visibilitychange', visible); };
  }, [update, checkBackup]);
  const showBackupAsk = !!data && backupAsk && dowOfKey(today) === 0; // 日付が変わって日曜日でなくなったら消す
  // 帯が出る・消えると画面の高さが変わるので、高さを測っている部品（予定一覧・全画面の画面）に測り直してもらう
  useLayoutEffect(() => { window.dispatchEvent(new Event('resize')); }, [showBackupAsk]);
  useEffect(() => { if (loadedData) updateWith(d => dropPastCountdowns(d, today)); }, [loadedData, today, updateWith]); // 指定した日を過ぎたものを消す
  const firstDay = useRef(true);
  useEffect(() => {
    if (firstDay.current) { firstDay.current = false; return; }
    if (!hasLayers()) setRecScroll(n => n + 1); // 日付が変わったら、定期タブを直近の未実行の予定の位置にする
  }, [today]);

  /* ---------- 「今日の予定」タブの表示・非表示 ---------- */
  // 今日に日付タイトル・時刻・チェックリスト・画像のどれかがあるときだけ表示する。開いている間は（中身を消しても、0時を過ぎても）表示したまま。
  // 非表示の間も、並び順の中の位置はそのまま覚えている（タブ列・スワイプで飛ばすだけ）。
  const showToday = !!data && (data.activeId === 'today' || dayHasSchedule(data, today) || todayImages);
  const hiddenTab = (tab: Tab) => tab.type === 'today' && !showToday;
  const hiddenRef = useRef(hiddenTab);
  hiddenRef.current = hiddenTab;

  /* ---------- タブの切り替え ---------- */
  const sliding = useRef(false);
  const switchTab = useCallback((id: string, animate = true) => {
    const current = dataRef.current;
    if (!current || sliding.current) return;
    if (id === current.activeId) {
      // 日別画面を開いているタブをもう一度タップすると、戻るボタンと同じく元の画面に戻る
      if ((id === 'calendar' || id === 'agenda') && dayOpenRef.current[id] && hasLayers()) requestBack();
      // 「今日の予定」タブをもう一度タップすると、今日の表示に戻る
      if (id === 'today') { blurActive(); setTodayShown(null); window.scrollTo(0, 0); }
      return;
    }
    blurActive(); // 入力中の内容を確定・保存し、キーボードを閉じる
    setPastShownOn(null);
    setTodayShown(null); // 「今日の予定」タブは、ほかのタブから戻ってきたら今日の表示にする
    // カレンダーは毎回今月、予定一覧は毎回今日の位置から（日別画面を開いたままのタブは日別画面のまま）
    if (id === 'calendar' && !dayOpenRef.current.calendar) setCalMonth(monthOf(todayKey()));
    if (id === 'agenda' && !dayOpenRef.current.agenda) agendaPos.current = null;
    const latest = dataRef.current!;
    const order = latest.tabs.map(t => t.id);
    const dir = order.indexOf(id) > order.indexOf(latest.activeId) ? 1 : -1;
    update(setActive(purgeTrash(latest), id)); // 24時間たったゴミ箱のタブ・リストの削除済みの項目も消す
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
      if (!target.closest?.('.page') || target.closest('.handle, .bal-scopes')) return; // 口座の切り替えは横にスクロールする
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
        sw.next = neighborTab(dataRef.current!, dir, undefined, hiddenRef.current);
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
  /** 毎日・定期の編集画面、最初の残高の変更を開く（⋮ メニューから）。 */
  const openEditor = (type: 'daily' | 'recurring' | 'cash') => {
    closeMenu();
    if (type === 'cash') { setCashStartOpen(true); return; } // 現金管理は、最初の残高を変えるカードを出す
    window.scrollTo(0, 0);
    if (type === 'daily') setDailyEditor(true); else setRecEditor(true);
  };
  const activeTab = data?.tabs.find(t => t.id === data.activeId);
  const cashKey: CashScope = activeTab?.type === 'ic' ? icCard : 'cash', words = cashWords(cashKey); // 現金管理の画面・カードの対象
  // ほかのタブへ移ったら、選んだカード・口座と、開いた内訳を元に戻す
  useLayoutEffect(() => { setIcCard('all'); setBalancePicked(null); setBalanceUnfolded(new Set()); }, [data?.activeId]);
  const activeSched = activeTab?.type === 'calendar' || activeTab?.type === 'agenda' ? activeTab.type : null;
  const schedDay = activeSched ? dayOpen[activeSched] : null;           // カレンダー・予定一覧から開いた日別画面
  const todayTabDay = todayShown && todayShown > today ? todayShown : today; // 「今日の予定」タブで表示している日
  const activeDay = activeTab?.type === 'today' ? todayTabDay : schedDay;     // 表示している日別画面（「今日の予定」タブを含む）
  const flush = () => { void saver.flush().catch(() => {}); };
  /** 日別画面を閉じて元の画面に戻る（カレンダーなら最後に表示していた日の月、予定一覧なら元のスクロール位置）。 */
  const closeDay = () => {
    blurActive();
    const from = dataRef.current?.activeId;
    if (from !== 'calendar' && from !== 'agenda') return;
    const date = dayOpenRef.current[from];
    if (from === 'calendar' && date) setCalMonth(monthOf(date));
    setEntryEditor(null); setElapsedEditor(null); setPresetDialog(null); setClearing(null);
    setDayOpen(cur => ({ ...cur, [from]: null }));
    window.scrollTo(0, 0);
  };
  useBackLayer(!!schedDay, closeDay);
  // 「今日の予定」タブ：今日以外を表示しているときは、戻る操作で今日の表示に戻す（今日を表示しているときは何もしない）
  // （タブ切り替えのスワイプは止めない）
  useBackLayer(activeTab?.type === 'today' && todayTabDay !== today, () => { blurActive(); setTodayShown(null); window.scrollTo(0, 0); }, true);
  /** プリセット編集画面のチェックリストを変える（変えるたびに保存する。保存するのは文字だけ）。 */
  const changePresetChecklist = (fn: (items: CheckItem[]) => CheckItem[], immediate?: boolean) => {
    const view = presetViewRef.current;
    if (!view) return;
    const checklist = fn(view.checklist);
    presetViewRef.current = { ...view, checklist };
    setPresetView(presetViewRef.current);
    updateWith(d => setPresetChecklist(d, view.id, checklist), immediate);
  };
  /** 予定を変えて、保存に成功するまで待つ（失敗したら元に戻して、カード内にエラーを出す）。 */
  const commitNow = async (next: Data) => {
    const prev = dataRef.current!;
    update(next);
    try { await saver.flush(); } catch (error) { update(prev); throw error; }
  };
  /** 残高確認のデータを変える。保存に成功してから画面に反映し、入力カードを閉じる（失敗したら何も変えず、カード内にエラーを出す）。 */
  const commitBalance = async (change: (b: Balance) => Balance) => {
    const next = change(balanceRef.current);
    await persistBalance(db.current!, next);
    showBalance(next); setBalanceCard(null);
  };
  const ctx: ViewContext = {
    data: data!,
    balance,
    openBalance, balanceView, setBalanceScope,
    today,
    update: fn => updateWith(fn),
    updateData: (fn, immediate = true) => updateWith(fn, immediate),
    flush,
    dayOpen,
    calMonth,
    setCalMonth,
    agendaPos,
    openDay: (from, k) => { blurActive(); setDayOpen(cur => ({ ...cur, [from]: k })); window.scrollTo(0, 0); },
    moveDay: (from, delta) => setDayOpen(cur => cur[from] ? { ...cur, [from]: shiftDay(cur[from]!, delta) } : cur),
    todayTabDay,
    pastShown: pastShownOn === today, showPast: show => setPastShownOn(show ? today : null),
    moveTodayTab: delta => { setTodayShown(delta === 0 ? null : shiftDay(todayTabDay, delta)); window.scrollTo(0, 0); },
    setTodayImages,
    weather,
    openElapsed: (date, id) => {
      flush();
      const entry = dataRef.current?.days[date]?.entries.find(e => e.id === id);
      if (entry) setElapsedEditor({ target: 'day', date, entry: { ...entry } });
    },
    openPresetLoad: () => { flush(); setPresetDialog('load'); },
    openCountdown: value => { flush(); setCountdownEditor({ mode: 'edit', value }); },
    openEntry: (date, id) => {
      flush();
      const entry = id ? dataRef.current?.days[date]?.entries.find(e => e.id === id) : { id: createId(), time: '', nextDay: false, freeTitle: '', titleId: null, elapsedTitle: '', elapsedTitleId: null };
      if (entry) setEntryEditor({ date, mode: id ? 'edit' : 'new', entry: { ...entry } });
    },
    db: db.current,
    imageVersion,
    recScroll,
    cashScroll,
    saveCashStart: async start => { if (cashKey === 'all') return; await commitNow(setCashStart(dataRef.current!, start, cashKey)); setCashScroll(n => n + 1); },
    openQuota: setQuotaCard,
    icCard, setIcCard,
    openCash: record => {
      flush();
      const all = cashKey === 'all', target = { key: !all ? cashKey : record ? icCardOf(dataRef.current!, record) : IC_CARDS[0].id, choose: all };
      setCashEditor(record ? { ...target, mode: 'edit', record: { ...record } } : { ...target, mode: 'new', record: { id: createId(), date: todayKey(), kind: 'out', amount: 0, memo: '' } });
    },
    titleEdit,
    editTitle: id => setTitleEdit({ id, selectAll: false }),
    finishTitle: (id, text) => {
      setTitleEdit(cur => cur?.id === id ? null : cur);
      if (dataRef.current) update(renameTab(dataRef.current, id, text));
    },
    change: (id, fn, immediate = true) => { if (dataRef.current) update(updateUserTab(dataRef.current, id, fn), immediate); },
    latest: id => dataRef.current?.tabs.find(t => t.id === id),
    openParents,
    setParentOpen,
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
    update(deleteTab(current, id, Date.now(), hiddenRef.current));
    window.scrollTo(0, 0);
  };
  const showTrash = () => { update(purgeTrash(dataRef.current!)); setMenuView('trash'); };

  // 全画面の画面を開いている間は、タブ（⋮ 以外）を押せず、メニューにアプリ全体の項目を出さない
  const screenOpen = dailyEditor || recEditor || !!titlesOpen || presetsOpen || !!presetView || changelogOpen || cashPastOpen || !!balanceScreen || !!removedOpen || countdownsOpen || quotaOpen;
  const dayScreen = !!activeDay && !screenOpen; // 日別画面を表示しているとき（AI確認用コピー・全削除・プリセットの作成と読み込み）
  const currentPreset = presetView ? data?.presets.find(p => p.id === presetView.id) : undefined;
  const openTitles = (kind: TitleListKey) => { closeMenu(); setTitlesOpen(kind); };
  // 「プリセット管理」：日別画面では作成・読み込み・編集を選ぶ画面を出し、それ以外ではプリセット管理画面へ移る
  const openPresets = () => { closeMenu(); if (dayScreen) setPresetDialog('choose'); else setPresetsOpen(true); };
  /** 貼り付けて追加：クリップボードの文字を読み取る（読めなければ貼り付け用の入力欄を出す）。外部とは通信しない。 */
  const startPaste = async (tabId: string) => {
    closeMenu();
    let text: string;
    try {
      if (!navigator.clipboard?.readText) throw new Error('unsupported');
      text = await navigator.clipboard.readText();
    } catch { setPaste({ tabId, items: null }); return; }
    const items = parsePastedList(text);
    if (items.length) setPaste({ tabId, items }); else setToast('追加できる文字がありません');
  };
  /** 読み取った項目を未完了の一番下に足す。足した親項目は開いた状態にし、最後の項目が見えるようにする。 */
  const addPasted = async (tabId: string, items: PastedItem[]) => {
    const tab = dataRef.current!.tabs.find(t => t.id === tabId);
    if (!tab || tab.type !== 'list') throw new Error('リストが見つかりません。');
    const next = updateUserTab(dataRef.current!, tabId, t => appendPasted(t as ListTab, items, createId));
    const added = (next.tabs.find(t => t.id === tabId) as ListTab).todo.slice(tab.todo.length);
    await commitNow(next);
    setOpenParents(cur => new Set([...cur, ...added.filter(p => p.children.length).map(p => p.id)]));
    setPaste(null);
    const last = added.at(-1);
    if (last) requestAnimationFrame(() => document.querySelector(`.page .row[data-id="${CSS.escape(last.children.at(-1)?.id ?? last.id)}"]`)?.scrollIntoView({ block: 'nearest' }));
  };
  const copyForAi = async () => {
    const date = activeDay, d = dataRef.current;
    if (!date || !d) return;
    const text = buildAiReview(date, d.days[date]?.entries ?? [], d.titles, d.elapsedTitles);
    closeMenu();
    if (text === null) { setToast('予定がありません'); return; }
    if (await copyReviewText(text, document.body)) setToast('コピーしました'); else setManualCopy(text);
  };
  const startClear = () => {
    const date = activeDay;
    closeMenu();
    if (!date) return;
    const entries = dataRef.current?.days[date]?.entries ?? [];
    if (!entries.length) { setToast('削除する予定がありません'); return; }
    setClearing({ date, entries });
  };
  const hasEntries = !!(activeDay && data?.days[activeDay]?.entries.length);
  const exportData = async () => {
    blurActive();
    await saver.flush().catch(() => {}); // 保存できなくても、今の内容を書き出す
    closeMenu();
    try { downloadBackup(dataRef.current!, balanceRef.current); markExported(); } catch (e) { setInfo({ title: 'エクスポートできません', message: (e as Error).message }); }
  };
  /** お知らせの「今すぐ書き出す」。押した直後でないと共有の画面を開けないので、保存を待たずに画面の内容を書き出す。 */
  const exportNow = async () => {
    blurActive();
    void saver.flush().catch(() => {});
    const result = await shareBackup(dataRef.current!, balanceRef.current);
    if (result === 'cancelled') return;
    try { if (result === 'unavailable') downloadBackup(dataRef.current!, balanceRef.current); } catch (e) { setInfo({ title: 'エクスポートできません', message: (e as Error).message }); return; }
    if (markExported()) setToast('書き出しました');
  };
  /** 交通ICの利用（どのカードを選んでいても2枚とも）を、新家計簿用のCSVで書き出す。共有の画面を開けるように、押した直後に渡す。データは変えない。 */
  const exportIcCsv = async () => {
    closeMenu();
    const { text, count } = icCsv(dataRef.current!), name = icCsvFilename();
    if (!count) { setToast('書き出す利用の記録がありません'); return; }
    const result = await shareFile(text, name, 'text/csv');
    if (result === 'cancelled') return;
    try { if (result === 'unavailable') downloadFile(text, name, 'text/csv;charset=utf-8'); } catch (e) { setInfo({ title: '書き出せません', message: (e as Error).message }); return; }
    setToast(`書き出しました（利用 ${count}件）`);
  };
  const startImport = () => {
    try {
      if (typeof FileReader === 'undefined' || !importInput.current) throw new Error();
      importInput.current.click();
    } catch { closeMenu(); setInfo({ title: 'インポートできません', message: 'このブラウザーではファイルを選択・読み込みできません。' }); }
  };
  const readImport = async (file: File) => {
    closeMenu();
    try {
      const source = await file.text();
      setImporting(parseBackup(source));
    } catch (e) { setInfo({ title: 'インポートできません', message: `${(e as Error).message}今のデータは変更していません。` }); }
  };
  /** バックアップの内容に置き換える（残高確認も含めて1回で書き込む）。保存に成功してから画面に反映し、失敗したら今のデータを残す。 */
  const replaceAll = async (next: { data: Data; balance: Balance }) => {
    blurActive();
    await saver.flush().catch(() => {});
    const restored = dropPastCountdowns(purgeTrash(next.data), todayKey());
    await persistData(db.current!, restored, next.balance);
    saver.accept(restored);
    showBalance(next.balance); setBalanceScreen(null); setBalanceCard(null); setBalancePicked(null); setBalanceUnfolded(new Set()); lastAccount.current = null;
    dataRef.current = restored;
    setData(restored); setStorageError('');
    // 開いている画面をすべて閉じて、最初から表示する
    setImporting(null); setEntryEditor(null); setPresetEditor(null); setPresetView(null); setPresetsOpen(false); setTitlesOpen(null); setElapsedEditor(null);
    setDailyEditor(false); setRecEditor(false); setRuleDetail(null); setChangelogOpen(false); setRemovedOpen(null); setPresetDialog(null); setClearing(null);
    setDayOpen({ calendar: null, agenda: null }); setCalMonth(monthOf(todayKey())); agendaPos.current = null;
    setTitleEdit(null); setOpenParents(new Set()); setRecScroll(n => n + 1); setImageVersion(v => v + 1);
    setCashEditor(null); setCashStartOpen(false); setCashPastOpen(false); setCashClearing(false); setIcCard('all'); setPaste(null); setCountdownsOpen(false); setCountdownEditor(null); setQuotaOpen(false); setQuotaCard(null);
    window.scrollTo(0, 0);
    setToast('インポートしました');
    setRestoreAsk(false); recordBackup({ started: true });
  };
  // カードの一番下（常に見える）。更新履歴を開いている間は「更新履歴」を出さない
  const footer = <UpdateFooter version={version} active={menu} onSave={() => saver.flush()} onResult={(text, tone) => { closeMenu(); setToast(text, tone); }}
    onHistory={changelogOpen ? undefined : () => { closeMenu(); setChangelogOpen(true); }} />;
  /** 開いているタブ・画面の項目（使えない項目は出さない。赤い項目は一番下）。 */
  const ownItems = (): ReactNode => {
    if (currentPreset && !changelogOpen) return <>
      <MenuItem icon="edit" label="名前の変更" onClick={() => { closeMenu(); setPresetAction({ kind: 'rename', preset: currentPreset }); }} />
      <MenuItem icon="trash" label="このプリセットを削除" danger onClick={() => { closeMenu(); setPresetAction({ kind: 'remove', preset: currentPreset }); }} />
    </>;
    if (screenOpen || !activeTab) return null;
    const removeTab = <MenuItem icon="close" label="このタブを削除" danger onClick={deleteActive} />;
    switch (activeTab.type) {
      case 'calendar': case 'agenda': case 'today': return <>
        <MenuItem icon="label" label="予定タイトル一覧" onClick={() => openTitles('titles')} />
        <MenuItem icon="timer" label="経過時間タイトル一覧" onClick={() => openTitles('elapsedTitles')} />
        <MenuItem icon="preset" label="プリセット管理" onClick={openPresets} />
        {activeTab.type === 'calendar' && !dayScreen && <MenuItem icon="star" label="カウントダウン" onClick={() => { closeMenu(); setCountdownsOpen(true); }} />}
        {dayScreen && <MenuItem icon="copy" label="AI確認用コピー" onClick={() => void copyForAi()} />}
        {dayScreen && <MenuItem icon="sweep" label="この日の予定を全削除" danger onClick={startClear} />}
      </>;
      case 'memo': return removeTab;
      case 'list': return <>
        <MenuItem icon="paste" label="貼り付けて追加" onClick={() => void startPaste(activeTab.id)} />
        <MenuItem icon="trash" label="削除済みを表示" onClick={() => { closeMenu(); update(purgeTrash(dataRef.current!)); setRemovedOpen(activeTab.id); }} />
        {activeTab.done.length > 0 && <MenuItem icon="sweep" label="チェック済みを削除" danger onClick={() => { closeMenu(); update(updateUserTab(dataRef.current!, activeTab.id, t => clearDone(t as ListTab))); }} />}
        {removeTab}
      </>;
      case 'daily': return <MenuItem icon="edit" label="毎日の編集" onClick={() => openEditor('daily')} />;
      case 'recurring': return <MenuItem icon="edit" label="定期の編集" onClick={() => openEditor('recurring')} />;
      case 'cash': case 'ic': return <>
        <MenuItem icon="history" label="前月以前の記録" onClick={() => { closeMenu(); setCashPastOpen(true); }} />
        {/* 交通ICの「すべて」では、どちらのカードか決まらないので出さない */}
        {cashKey !== 'all' && <MenuItem icon="edit" label="最初の残高を変更" onClick={() => openEditor('cash')} />}
        {activeTab.type === 'ic' && <MenuItem icon="download" label="新家計簿用CSVを書き出す" onClick={() => void exportIcCsv()} />}
      </>;
      case 'balance': return <>
        <MenuItem icon="history" label="前月以前の記録" onClick={() => { closeMenu(); setBalanceScreen('past'); }} />
        <MenuItem icon="balance" label="口座と最初の残高" onClick={() => { closeMenu(); setBalanceScreen('accounts'); }} />
        <MenuItem icon="recurring" label="定期引き落とし" onClick={() => { closeMenu(); setBalanceScreen('rules'); }} />
      </>;
      case 'quota': return <MenuItem icon="edit" label="項目の編集" onClick={() => { closeMenu(); setQuotaOpen(true); }} />;
      default: return null;
    }
  };
  /** カードの中で切り替わる画面の見出し（左上の ‹ でメニューに戻る）。 */
  const subHead = (title: string) => <div className="menu-head">
    <button type="button" className="icon-btn" aria-label="メニューに戻る" onClick={() => setMenuView('main')}><Icon name="chevronLeft" /></button>
    <div className="sheet-title">{title}</div>
  </div>;
  let menuBody: ReactNode;
  if (data && menuView === 'reorder') {
    menuBody = <>{subHead('タブの並び替え')}<ReorderView tabs={data.tabs} onMove={(a, b) => update(moveTab(dataRef.current!, a, b))} /></>;
  } else if (data && menuView === 'start') {
    menuBody = <>{subHead('初めに開くタブを選ぶ')}<StartTabView data={data} onChoose={id => updateWith(d => setStartTab(d, id))} /></>;
  } else if (data && menuView === 'trash') {
    menuBody = <>{subHead('ゴミ箱')}<TrashView trash={data.trash} onRestore={id => update(restoreTab(dataRef.current!, id))} /></>;
  } else if (data && menuView === 'backup') {
    menuBody = <>{subHead('バックアップ')}<div className="sheet-scroll">
      <p className="sheet-note">手帳のデータを1つのファイルに書き出し、そのファイルから元に戻せます。画像は含まれません。</p>
      <MenuItem icon="download" label="エクスポート" onClick={() => void exportData()} />
      <MenuItem icon="upload" label="インポート" onClick={() => startImport()} />
    </div></>;
  } else {
    const own = data ? ownItems() : null, common = !!data && !screenOpen; // 全画面の画面では、アプリ全体の項目を出さない
    menuBody = <>
      {(own || common) && <div className="sheet-scroll">
        {own}
        {own && common && <hr className="menu-line" />}
        {common && <>
          <MenuItem icon="memo" label="新規メモを作成" onClick={() => createTab('memo')} />
          <MenuItem icon="list" label="新規リストを作成" onClick={() => createTab('list')} />
          <MenuItem icon="reorder" label="タブの並び替え" onClick={() => setMenuView('reorder')} />
          <MenuItem icon="home" label="初めに開くタブを選ぶ" onClick={() => setMenuView('start')} />
          <MenuItem icon="trash" label="ゴミ箱" onClick={showTrash} />
          <MenuItem icon="backup" label="バックアップ" onClick={() => setMenuView('backup')} />
        </>}
      </div>}
      {footer}
    </>;
  }

  const closeRecEditor = () => { setRecEditor(false); setRecScroll(n => n + 1); };
  const newRuleDetail = () => {
    const id = createId();
    updateWith(d => newRule(d, id, today));
    setRuleDetail({ id, isNew: true, origName: '' });
  };
  const openRuleDetail = (id: string) => setRuleDetail({ id, isNew: false, origName: dataRef.current?.recurring.rules.find(r => r.id === id)?.name ?? '' });
  const closeRuleDetail = () => {
    const r = ruleDetail;
    setRuleDetail(null);
    if (r) updateWith(d => finishRule(d, r.id, r.isNew, r.origName));
  };

  return <div className={`app${screenOpen ? ' screen-open' : ''}`}>
    <div ref={tabbarRef} className="tabbar-wrap">
      {data ? <TabBar tabs={data.tabs.filter(t => !hiddenTab(t))} activeId={data.activeId} onSelect={id => switchTab(id)} onMenu={openMenu} badge={tab => badgeCount(tab, data, today)} /> : <nav className="tabbar" aria-label="タブ"><div className="tabs" /><button type="button" className="menu-btn" aria-label="メニュー" onClick={openMenu}><Icon name="more" /></button></nav>}
      {showBackupAsk && <div className="notice backup-notice" role="region" aria-label="バックアップのお知らせ">
        <strong>今週のバックアップがまだです</strong>
        <p>スマホが壊れたときのために、データを書き出して Googleドライブなどに保存しておきましょう。</p>
        <div className="backup-actions"><button type="button" onClick={() => setBackupAsk(false)}>あとで</button><button type="button" className="now" onClick={() => void exportNow()}>今すぐ書き出す</button></div>
      </div>}
    </div>
    {notice && <div className="notice" role="alert">{notice}</div>}
    {storageError && <div className="notice error" role="alert"><span>{storageError}</span><button type="button" onClick={() => loadError ? void init() : void saver.flush().catch(() => {})}>再試行</button></div>}
    <div ref={pageRef} className="page">
      {!data ? <div className="loading" role="status">{loadError ? '読み込みエラー' : '読み込み中…'}</div> : activeTab && <TabView key={activeTab.id} tab={activeTab} ctx={ctx} />}
    </div>
    {peek && <div ref={peekRef} key={`${peek.tab.id}:${peek.dir}`} className="peek" style={{ top: peek.top, transform: `translateX(${peek.dir * 100}vw)` }}><TabView tab={peek.tab} preview ctx={ctx} /></div>}
    {data && dailyEditor && <DailyEditor data={data} today={today} update={updateWith} latest={() => dataRef.current!} openPopup={setPopup} onBack={() => setDailyEditor(false)} />}
    {data && recEditor && <RecEditor data={data} update={updateWith} openPopup={setPopup} onOpen={openRuleDetail} onNew={newRuleDetail} onBack={closeRecEditor} />}
    {data && ruleDetail && <RuleDetail key={ruleDetail.id} data={data} today={today} ruleId={ruleDetail.id} isNew={ruleDetail.isNew} update={updateWith} onBack={closeRuleDetail} />}
    {data && titlesOpen && <TitleManager key={titlesOpen} data={data} kind={titlesOpen} update={updateWith} onBack={() => setTitlesOpen(null)} />}
    {data && presetsOpen && <PresetManager data={data} onAction={setPresetAction} onBack={() => setPresetsOpen(false)}
      onOpen={preset => { flush(); setPresetView({ id: preset.id, entries: presetViewEntries(preset), checklist: presetViewChecklist(preset) }); }} />}
    {data && presetView && <PresetEditView name={currentPreset?.name ?? ''} entries={presetView.entries} checklist={presetView.checklist} onChecklist={changePresetChecklist} titles={data.titles} elapsedTitles={data.elapsedTitles}
      onBack={() => { flush(); setPresetView(null); setPresetEditor(null); setElapsedEditor(null); }}
      onAdd={() => { flush(); setPresetEditor({ date: '', mode: 'new', entry: { id: createId(), time: '', nextDay: false, freeTitle: '', titleId: null, elapsedTitle: '', elapsedTitleId: null } }); }}
      onEdit={id => { flush(); const entry = presetView.entries.find(e => e.id === id); if (entry) setPresetEditor({ date: '', mode: 'edit', entry: { ...entry } }); }}
      onEditElapsed={id => { flush(); const entry = presetView.entries.find(e => e.id === id); if (entry) setElapsedEditor({ target: 'preset', date: '', entry: { ...entry } }); }} />}
    {data && presetEditor && presetView && <EntryEditor key={presetEditor.entry.id} state={presetEditor} data={data} onCancel={() => setPresetEditor(null)}
      onAddList={presetView.checklist.length ? undefined : () => { setPresetEditor(null); changePresetChecklist(list => insertCheck(list, createId())); }}
      deleteBlocked={presetView.entries.length <= 1 ? LAST_PRESET_ENTRY : undefined}
      onSave={async (entry, created) => {
        let next = dataRef.current!;
        for (const option of created) next = saveTitle(next, option);
        const entries = upsertEntry(presetView.entries, next.titles, entry);
        await commitNow(setPresetEntries(next, presetView.id, entries));
        setPresetView(old => old && { ...old, entries }); setPresetEditor(null);
      }}
      onDelete={async () => {
        const entries = presetView.entries.filter(e => e.id !== presetEditor.entry.id);
        await commitNow(setPresetEntries(dataRef.current!, presetView.id, entries));
        setPresetView(old => old && { ...old, entries }); setPresetEditor(null);
      }} />}
    {presetAction?.kind === 'rename' && <PresetRename preset={presetAction.preset} onCancel={() => setPresetAction(null)} onSave={async name => {
      await commitNow(renamePreset(dataRef.current!, presetAction.preset.id, name)); setPresetAction(null);
    }} />}
    {presetAction?.kind === 'remove' && <PresetDelete preset={presetAction.preset} onCancel={() => setPresetAction(null)} onConfirm={async () => {
      const id = presetAction.preset.id;
      await commitNow(removePreset(dataRef.current!, id)); setPresetAction(null);
      if (presetViewRef.current?.id === id) { setPresetView(null); setPresetEditor(null); }
    }} />}
    {presetDialog === 'choose' && activeDay && <Modal title="プリセット管理" onClose={() => setPresetDialog(null)}><nav className="menu-items">
      <button type="button" disabled={!hasEntries} onClick={() => setPresetDialog('create')}>プリセット作成<Icon name="right" /></button>
      <button type="button" onClick={() => setPresetDialog('load')}>プリセット読み込み<Icon name="right" /></button>
      <button type="button" onClick={() => { setPresetDialog(null); setPresetsOpen(true); }}>プリセットの編集<Icon name="right" /></button>
    </nav></Modal>}
    {data && presetDialog === 'create' && activeDay && <PresetCreate data={data} onCancel={() => setPresetDialog(null)} onSave={async name => {
      await commitNow(savePreset(dataRef.current!, activeDay, name)); setPresetDialog(null); setToast(`プリセット「${name.trim()}」を保存しました`);
    }} />}
    {data && presetDialog === 'load' && activeDay && <PresetLoad data={data} hasEntries={hasEntries} onCancel={() => setPresetDialog(null)} onApply={async (preset, mode) => {
      const result = applyPreset(dataRef.current!, activeDay, preset.id, mode, activeDay >= daysBefore(todayKey(), 1)); // 前々日以前の日にはチェックリストを入れない
      await commitNow(result.data); setPresetDialog(null);
      setToast(result.skipped ? `${result.added}件追加しました。${result.skipped}件は同じ時刻があるため飛ばしました` : `「${preset.name}」を読み込みました`);
    }} />}
    {clearing && <ClearDayConfirm date={clearing.date} entries={clearing.entries} today={today} onCancel={() => setClearing(null)} onConfirm={async () => {
      await commitNow(clearEntries(dataRef.current!, clearing.date)); setClearing(null);
    }} />}
    {manualCopy !== null && <ManualCopy text={manualCopy} onClose={() => setManualCopy(null)} />}
    {paste && (paste.items
      ? <PasteConfirm items={paste.items} onCancel={() => setPaste(null)} onAdd={() => addPasted(paste.tabId, paste.items!)} />
      : <PasteInput onCancel={() => setPaste(null)} onNext={items => setPaste({ tabId: paste.tabId, items })} />)}
    {changelogOpen && <Changelog onBack={() => setChangelogOpen(false)} />}
    {(() => {
      const tab = removedOpen ? data?.tabs.find(t => t.id === removedOpen) : undefined;
      return tab?.type === 'list' && <RemovedView tab={tab} onBack={() => setRemovedOpen(null)} onRestore={id => {
        update(updateUserTab<ListTab>(dataRef.current!, tab.id, t => restoreItem(t, id)));
        setToast('元に戻しました');
      }} />;
    })()}
    {data && cashPastOpen && <CashPast cash={cashOf(data, cashKey)} words={words} today={today} cardName={cashKey === 'all' ? r => icName(icCardOf(data, r)) : undefined} note={icNote(data, cashKey)} onEdit={r => ctx.openCash(r)} onClear={() => setCashClearing(true)} onBack={() => { setCashPastOpen(false); if (cashKey !== 'cash') window.scrollTo(0, 0); }} />}
    {data && cashEditor && <CashEditor key={cashEditor.record.id} state={cashEditor} data={data} today={today} onCancel={() => setCashEditor(null)}
      onSave={async (record, key) => {
        await commitNow(moveCashRecord(dataRef.current!, record, todayKey(), cashEditor.key, key)); setCashEditor(null);
        if (cashEditor.mode === 'new') setCashScroll(n => n + 1); // 追加した記録と現在の残高が見えるように（現金管理だけ）
      }}
      onDelete={async () => { await commitNow(removeCashRecord(dataRef.current!, cashEditor.record.id, cashEditor.key)); setCashEditor(null); }} />}
    {data && cashStartOpen && cashKey !== 'all' && <CashStartEditor cash={cashOf(data, cashKey)} words={words} onCancel={() => setCashStartOpen(false)}
      onSave={async start => { await commitNow(setCashStart(dataRef.current!, start, cashKey)); setCashStartOpen(false); }} />}
    {data && cashClearing && <CashClearConfirm cash={cashOf(data, cashKey)} target={cashKey === 'all' ? 'PASMO と Suica の両方' : words.card} today={today} onCancel={() => setCashClearing(false)}
      onConfirm={async () => { await commitNow(clearCashPast(dataRef.current!, todayKey(), cashKey)); setCashClearing(false); }} />}
    {data && countdownsOpen && <CountdownList data={data} today={today} onOpen={setCountdownEditor} onBack={() => setCountdownsOpen(false)} />}
    {data && countdownEditor && <CountdownEditor key={countdownEditor.value.id} state={countdownEditor} today={today} onCancel={() => setCountdownEditor(null)}
      onSave={async value => { await commitNow(saveCountdown(dataRef.current!, value, todayKey())); setCountdownEditor(null); }}
      onDelete={async () => { await commitNow(removeCountdown(dataRef.current!, countdownEditor.value.id)); setCountdownEditor(null); }} />}
    {data && quotaOpen && <QuotaItems items={data.quota} onOpen={setQuotaCard} onBack={() => setQuotaOpen(false)} />}
    {data && quotaCard?.kind === 'used' && <QuotaUsedEditor key={quotaCard.item.id} item={quotaCard.item} onCancel={() => setQuotaCard(null)}
      onSave={async used => { await commitNow(setQuotaUsed(dataRef.current!, quotaCard.item.id, used)); setQuotaCard(null); }} />}
    {data && quotaCard?.kind === 'item' && <QuotaItemEditor key={quotaCard.item.id} item={quotaCard.item} isNew={quotaCard.isNew} onCancel={() => setQuotaCard(null)}
      onSave={async item => { await commitNow(saveQuotaItem(dataRef.current!, item)); setQuotaCard(null); }}
      onDelete={async () => { await commitNow(removeQuotaItem(dataRef.current!, quotaCard.item.id)); setQuotaCard(null); }} />}
    {balanceScreen === 'past' && <BalancePast balance={balance} today={today} view={balanceView} onOpen={openBalance} onBack={() => setBalanceScreen(null)} />}
    {balanceScreen === 'accounts' && <BalanceAccounts balance={balance} onOpen={openBalance} onBack={() => setBalanceScreen(null)} />}
    {balanceScreen === 'rules' && <BalanceRules balance={balance} today={today} onOpen={openBalance} onBack={() => setBalanceScreen(null)} />}
    {balanceCard && (() => {
      const common = { balance, today, onSave: commitBalance, onAccount: (id: string) => { lastAccount.current = id; }, onCancel: () => setBalanceCard(null) };
      if (balanceCard.kind === 'clear') return <BalanceClearConfirm {...common} />;
      if (balanceCard.kind === 'record') return <BalanceRecordEditor key={balanceCard.value.id} {...common} value={balanceCard.value} isNew={balanceCard.isNew} />;
      if (balanceCard.kind === 'rule') return <BalanceRuleEditor key={balanceCard.value.id} {...common} value={balanceCard.value} isNew={balanceCard.isNew} />;
      return <BalanceAccountEditor key={balanceCard.value.id} {...common} value={balanceCard.value} isNew={balanceCard.isNew} />;
    })()}
    <input ref={importInput} type="file" accept=".json,application/json,.txt,text/plain" hidden aria-label="バックアップのファイル"
      onChange={e => { const file = e.currentTarget.files?.[0]; e.currentTarget.value = ''; if (file) void readImport(file); }} />
    {data && restoreAsk && <RestoreCard onFile={startImport} onStart={() => { setRestoreAsk(false); recordBackup({ started: true }); }} onClose={() => setRestoreAsk(false)} />}
    {importing && <ImportConfirm onCancel={() => setImporting(null)} onConfirm={() => replaceAll(importing)} />}
    {info && <InfoModal title={info.title} message={info.message} onClose={() => setInfo(null)} />}
    {data && entryEditor && <EntryEditor key={entryEditor.entry.id} state={entryEditor} data={data} onCancel={() => setEntryEditor(null)}
      // 前々日以前の日にはチェックリストと画像を追加できない（古いものは自動で削除するため）。チェックリストは1日に1つ
      onAddList={entryEditor.date < daysBefore(today, 1) || data.days[entryEditor.date]?.checklist?.length ? undefined : () => {
        setEntryEditor(null);
        updateWith(d => changeChecklist(d, entryEditor.date, list => insertCheck(list, createId())));
      }}
      onAddImages={entryEditor.date < daysBefore(today, 1) ? undefined : async files => {
        // 1枚ずつ保存し、失敗したらそこで止める（それまでに保存した画像は残す）
        try { for (const file of files) await addImage(db.current!, entryEditor.date, file, createId()); }
        finally { setImageVersion(v => v + 1); }
      }}
      onSave={async (entry, created) => {
        let next = dataRef.current!;
        for (const option of created) next = saveTitle(next, option);
        const date = entryEditor.date, now = todayKey();
        next = saveEntry(next, date, entry);
        // 新しく追加したときだけ、決まった時刻（出発・起床）も一緒に追加する（今日より前の日は除く）
        if (entryEditor.mode === 'new') next = addAutoEntries(next, date, entry.id, now);
        // 時刻を追加・変更したら、タイトルが空の経過時間に自動で入れる（今日より前の日は除く）
        await commitNow(fillElapsedTitles(next, date, now));
        setEntryEditor(null);
      }}
      onDelete={async () => {
        if (entryEditor.mode !== 'edit') return;
        await commitNow(fillElapsedTitles(removeEntry(dataRef.current!, entryEditor.date, entryEditor.entry.id), entryEditor.date, todayKey()));
        setEntryEditor(null);
      }} />}
    {data && elapsedEditor && <ElapsedEditor key={elapsedEditor.entry.id} state={elapsedEditor} data={data} onCancel={() => setElapsedEditor(null)}
      onSave={async (free, titleId, created) => {
        let next = dataRef.current!;
        for (const option of created) next = saveTitle(next, option, 'elapsedTitles');
        const { target, date, entry } = elapsedEditor;
        if (target === 'day') await commitNow(setElapsedTitle(next, date, entry.id, free, titleId));
        else {
          const view = presetViewRef.current;
          if (!view) throw new Error('プリセットが見つかりません。');
          const entries = withElapsedTitle(view.entries, next.elapsedTitles, entry.id, free, titleId);
          await commitNow(setPresetEntries(next, view.id, entries));
          setPresetView(old => old && { ...old, entries });
        }
        setElapsedEditor(null);
      }} />}
    <MenuCard open={menu} onClose={closeMenu}>{menuBody}</MenuCard>
    {popup && <PopupMenu popup={popup} onClose={() => { popup.onClose?.(); setPopup(null); }} />}
    {toast && <div className={`toast${toast.tone === 'muted' ? ' muted' : ''}`} role="status" onClick={() => setToast('')}>{toast.text}</div>}
  </div>;
}
