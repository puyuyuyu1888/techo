// 天気予報（spec.md 第12-4章）。Open-Meteo の無料の天気予報 API から、今日〜3日先の1時間ごとの天気と降水確率を取り、
// 朝と夜の通勤時間帯の2つにまとめる。
// 外部へ通信するのはここだけ（CSP の connect-src も https://api.open-meteo.com だけを許可している）。
// 送るのは固定の場所の緯度・経度と、取得する項目の指定だけ。メモや予定などのデータは送らない。
// 将来 Android アプリにするときは、このファイルを差し替える。

/** 予報の場所：半田市役所のあたり（プライバシーのため、公共の場所を小数点以下2けたにまるめた値）。スマホの位置情報は使わない。 */
export const WEATHER_PLACE = { latitude: 34.89, longitude: 136.94 } as const;

// 気象庁のモデル（jma_seamless）は降水確率を返さない（null）ため、天気と降水確率の両方が取れる標準の best_match を使う。
export const WEATHER_URL = 'https://api.open-meteo.com/v1/forecast?' + new URLSearchParams({
  latitude: String(WEATHER_PLACE.latitude),
  longitude: String(WEATHER_PLACE.longitude),
  hourly: 'weather_code,precipitation_probability',
  models: 'best_match',
  timezone: 'Asia/Tokyo',
  forecast_days: '4',
}).toString();

/** 前回の取得からこれだけたっていれば、開いたとき・戻ってきたときに取り直す。 */
export const WEATHER_INTERVAL_MS = 3 * 60 * 60 * 1000;
/** 表示する日：今日から何日先まで。 */
export const WEATHER_DAYS_AHEAD = 3;

/** 天気を表示する時間帯（この時刻の予報をまとめる）。時間帯を変えるときはここだけを直す。 */
export const WEATHER_PARTS = [
  { key: 'morning', label: '朝', hours: [6, 7, 8] },
  { key: 'night', label: '夜', hours: [18, 19, 20] },
] as const;
export type WeatherPartKey = typeof WEATHER_PARTS[number]['key'];

/** 1つの時間帯の天気：いちばん悪い天気と、いちばん高い降水確率（%。取れなかったときは null）。 */
export type WeatherPart = { kind: WeatherKind; rain: number | null };
/** 予報がそろわなかった時間帯は持たない。 */
export type WeatherDay = Partial<Record<WeatherPartKey, WeatherPart>>;
/** 最後に取得した予報（日付 YYYY-MM-DD ごと）と、取得した日時。 */
export type Weather = { fetchedAt: number; days: Record<string, WeatherDay> };
export type WeatherKind = 'sunny' | 'cloudy' | 'rain' | 'snow' | 'thunder';

/** 天気コードを5種類のマークにまとめる。どれにも当たらないコードは null（何も出さない）。 */
export function weatherKind(code: number): WeatherKind | null {
  if (code === 0 || code === 1) return 'sunny';
  if (code === 2 || code === 3 || code === 45 || code === 48) return 'cloudy';
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return 'rain';
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
  if (code >= 95 && code <= 99) return 'thunder';
  return null;
}
/** 悪い順。時間帯の中でいちばん前にある天気をマークにする。 */
const WORST_FIRST: WeatherKind[] = ['thunder', 'snow', 'rain', 'cloudy', 'sunny'];
export const WEATHER_NAME: Record<WeatherKind, string> = { sunny: '晴れ', cloudy: 'くもり', rain: '雨', snow: '雪', thunder: '雷' };

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const validPart = (value: unknown): value is WeatherPart => {
  const v = value as WeatherPart;
  return !!v && typeof v === 'object' && WORST_FIRST.includes(v.kind) && (v.rain === null || (typeof v.rain === 'number' && v.rain >= 0 && v.rain <= 100));
};
/** 保存してあった予報を確かめる。形が違えば null（使わずに取り直す。1日ごとの予報だった 2026-12-25 より前の形も捨てる）。 */
export function validWeather(raw: unknown): Weather | null {
  const v = raw as Weather;
  if (!v || typeof v !== 'object' || typeof v.fetchedAt !== 'number' || !Number.isFinite(v.fetchedAt) || !v.days || typeof v.days !== 'object') return null;
  const days: Record<string, WeatherDay> = {};
  for (const [date, value] of Object.entries(v.days)) {
    const day: WeatherDay = {};
    for (const { key } of WEATHER_PARTS) {
      const part = value?.[key];
      if (part === undefined) continue;
      if (!validPart(part)) return null;
      day[key] = { kind: part.kind, rain: part.rain };
    }
    if (!DATE.test(date) || !Object.keys(day).length) return null;
    days[date] = day;
  }
  return { fetchedAt: v.fetchedAt, days };
}

/** Open-Meteo の応答（1時間ごと）から、日ごとの朝・夜の予報を作る。形が違えば null。 */
export function parseForecast(json: unknown, fetchedAt: number): Weather | null {
  const hourly = (json as { hourly?: { time?: unknown; weather_code?: unknown; precipitation_probability?: unknown } })?.hourly;
  if (!hourly || !Array.isArray(hourly.time) || !Array.isArray(hourly.weather_code)) return null;
  const codes: unknown[] = hourly.weather_code, rains: unknown[] = Array.isArray(hourly.precipitation_probability) ? hourly.precipitation_probability : [];
  const index = new Map(hourly.time.map((time: unknown, i) => [time, i])); // 時刻は日本時間の「YYYY-MM-DDTHH:MM」
  const days: Record<string, WeatherDay> = {};
  for (const date of new Set(hourly.time.map(time => String(time).slice(0, 10)))) {
    if (!DATE.test(date)) continue;
    const day: WeatherDay = {};
    for (const { key, hours } of WEATHER_PARTS) {
      const at = hours.map(h => index.get(`${date}T${String(h).padStart(2, '0')}:00`) ?? -1);
      const kinds = at.map(i => typeof codes[i] === 'number' ? weatherKind(codes[i]) : null);
      if (kinds.includes(null)) continue; // 時間帯の予報がそろわない
      const chances = at.map(i => rains[i]).filter((r): r is number => typeof r === 'number' && Number.isFinite(r));
      day[key] = { kind: WORST_FIRST.find(k => kinds.includes(k))!, rain: chances.length ? Math.min(100, Math.max(0, Math.round(Math.max(...chances)))) : null };
    }
    if (Object.keys(day).length) days[date] = day;
  }
  return { fetchedAt, days };
}

/** 前回の取得から3時間以上たっているか（取得していない・端末の時刻が前回より戻ったときも取り直す）。 */
export const weatherStale = (weather: Weather | null, now = Date.now()) =>
  !weather || now - weather.fetchedAt >= WEATHER_INTERVAL_MS || now < weather.fetchedAt;

/** 予報を取得する。失敗したら例外（呼び出し側は何も表示せず、前回の予報を使い続ける）。 */
export async function fetchWeather(now = Date.now()): Promise<Weather> {
  const response = await fetch(WEATHER_URL, { cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer' });
  if (!response.ok) throw new Error('天気予報を取得できませんでした。');
  const weather = parseForecast(await response.json(), now);
  if (!weather) throw new Error('天気予報の形が正しくありません。');
  return weather;
}
