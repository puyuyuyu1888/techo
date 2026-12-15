/*
 * 旧予定アプリ（schedule-app）のバックアップを読み込む、移行用の一時的な機能（spec.md 16-2）。
 * 移行が終わったら、このファイルごと削除する（App.tsx の「予定アプリから読み込む（移行用）」の部分も消す）。
 * 旧予定アプリのバックアップ：{ format: 'hibi-timeline-backup', schemaVersion: 1, exportedAt, data: { version: 2, titles, days, featureMemo?, presets? } }
 * 読み込むのは予定の部分（日付タイトル・時刻・タイトル候補・プリセット）だけ。日ごとのメモ（memo）と全体メモ（featureMemo）は捨てる。
 */
import type { Data, Day, Entry, Preset, PresetEntry, TitleOption } from './model';

export const LEGACY_FORMAT = 'hibi-timeline-backup';
export const LEGACY_SCHEMA_VERSION = 1;
export const LEGACY_DATA_VERSION = 2;

/** 読み込んだ予定の部分。手帳のデータの同じ名前の部分と置き換える。 */
export type LegacySchedule = { titles: TitleOption[]; days: Record<string, Day>; presets: Preset[] };

type Obj = Record<string, unknown>;
const isObject = (x: unknown): x is Obj => !!x && typeof x === 'object' && !Array.isArray(x);
const TIME_RE = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const BAD_IDS = new Set(['__proto__', 'constructor', 'prototype']);

function broken(): never { throw new Error('予定アプリのバックアップの中身が正しくありません。'); }
const validId = (x: unknown): x is string => typeof x === 'string' && !!x.trim() && x === x.trim() && !/[\u0000-\u001f\u007f]/.test(x) && !BAD_IDS.has(x);
const validLine = (x: unknown): x is string => typeof x === 'string' && !/[\r\n]/.test(x);
function validDate(k: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(k)) return false;
  const [y, m, d] = k.split('-').map(Number), date = new Date(2000, m - 1, d, 12);
  date.setFullYear(y);
  return y > 0 && date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d;
}

/** 時刻1件（プリセットの時刻は ID なし）。同じ日（プリセット）の中で同じ時刻が重なっていないかも調べる。 */
function entryFields(x: unknown, titleIds: Set<string>, times: Set<number>): PresetEntry {
  if (!isObject(x) || typeof x.time !== 'string' || !TIME_RE.test(x.time) || typeof x.nextDay !== 'boolean' ||
    !validLine(x.freeTitle) || !validLine(x.elapsedTitle) || !(x.titleId === null || (typeof x.titleId === 'string' && titleIds.has(x.titleId))) ||
    (!x.freeTitle.trim() && x.titleId === null)) broken();
  const [h, m] = x.time.split(':').map(Number), total = h * 60 + m + (x.nextDay ? 1440 : 0);
  if (times.has(total)) broken();
  times.add(total);
  return { time: x.time, nextDay: x.nextDay, freeTitle: x.freeTitle, titleId: x.titleId as string | null, elapsedTitle: x.elapsedTitle, elapsedTitleId: null }; // 経過時間タイトルは自由入力として読み込む
}

/** 旧予定アプリのバックアップの JSON を読む。読めない・形が違うときは、理由を書いた例外を投げる（データは変えない）。 */
export function parseLegacySchedule(source: string): LegacySchedule {
  let value: unknown;
  try { value = JSON.parse(source.replace(/^﻿/, '')); } catch { throw new Error('JSON ファイルとして読み込めませんでした。'); }
  if (!isObject(value) || value.format !== LEGACY_FORMAT) throw new Error('予定アプリのバックアップではありません。');
  if (value.schemaVersion !== LEGACY_SCHEMA_VERSION) throw new Error('対応していないバックアップの版です。');
  const data = value.data;
  if (!isObject(data) || data.version !== LEGACY_DATA_VERSION) throw new Error('対応していないデータの版です。');
  if (data.featureMemo !== undefined && typeof data.featureMemo !== 'string') broken();

  // タイトル候補（並び順と削除済みの印をそのまま。削除済みの候補も、過去の予定の表示のために残す）
  if (!Array.isArray(data.titles)) broken();
  const titleIds = new Set<string>(), activeNames = new Set<string>();
  const titles: TitleOption[] = data.titles.map(o => {
    if (!isObject(o) || !validId(o.id) || !validLine(o.name) || !o.name.trim() || titleIds.has(o.id) || (o.deleted !== undefined && o.deleted !== true)) broken();
    if (!o.deleted && activeNames.has(o.name)) broken();
    titleIds.add(o.id);
    if (!o.deleted) activeNames.add(o.name);
    return o.deleted ? { id: o.id, name: o.name, deleted: true } : { id: o.id, name: o.name };
  });

  // 日付ごとの予定（日付タイトルも時刻もない日＝メモだけの日は読み込まない）
  if (!isObject(data.days)) broken();
  const days: Record<string, Day> = {}, entryIds = new Set<string>();
  for (const [k, d] of Object.entries(data.days)) {
    if (!validDate(k) || !isObject(d) || !validLine(d.title) || (d.memo !== undefined && typeof d.memo !== 'string') || !Array.isArray(d.entries)) broken();
    const times = new Set<number>();
    const entries: Entry[] = d.entries.map(e => {
      if (!isObject(e) || !validId(e.id) || entryIds.has(e.id)) broken();
      entryIds.add(e.id);
      return { id: e.id, ...entryFields(e, titleIds, times) };
    });
    if (d.title || entries.length) days[k] = { title: d.title, entries };
  }

  // プリセット（ない古いバックアップは0件）
  if (data.presets !== undefined && !Array.isArray(data.presets)) broken();
  const presetIds = new Set<string>(), presetNames = new Set<string>();
  const presets: Preset[] = ((data.presets ?? []) as unknown[]).map(p => {
    if (!isObject(p) || !validId(p.id) || !validLine(p.name) || !p.name.trim() || presetIds.has(p.id) || presetNames.has(p.name) || !Array.isArray(p.entries)) broken();
    presetIds.add(p.id); presetNames.add(p.name);
    const times = new Set<number>();
    return { id: p.id, name: p.name, entries: p.entries.map(e => entryFields(e, titleIds, times)) };
  });
  return { titles, days, presets };
}

/** 確認画面に出す件数。 */
export function legacyCounts(s: LegacySchedule) {
  const days = Object.values(s.days);
  return {
    days: days.length,
    entries: days.reduce((n, d) => n + d.entries.length, 0),
    titles: s.titles.length,
    deletedTitles: s.titles.filter(t => t.deleted).length,
    presets: s.presets.length,
  };
}

/** 予定の部分（日付タイトル・時刻・タイトル候補・プリセット）だけを置き換える。メモ・リスト・毎日・定期・タブ・ゴミ箱は変えない。 */
export function applyLegacySchedule(data: Data, s: LegacySchedule): Data {
  return { ...data, titles: s.titles, days: s.days, presets: s.presets };
}
