// 天気予報（spec.md 第12-4章）。Open-Meteo の無料の天気予報 API から、今日〜3日先の天気と降水確率を取る。
// 外部へ通信するのはここだけ（CSP の connect-src も https://api.open-meteo.com だけを許可している）。
// 送るのは固定の場所の緯度・経度と、取得する項目の指定だけ。メモや予定などのデータは送らない。
// 将来 Android アプリにするときは、このファイルを差し替える。

/** 予報の場所：半田市役所のあたり（プライバシーのため、公共の場所を小数点以下2けたにまるめた値）。スマホの位置情報は使わない。 */
export const WEATHER_PLACE = { latitude: 34.89, longitude: 136.94 } as const;

// 気象庁のモデル（jma_seamless）は降水確率を返さない（null）ため、天気と降水確率の両方が取れる標準の best_match を使う。
export const WEATHER_URL = 'https://api.open-meteo.com/v1/forecast?' + new URLSearchParams({
  latitude: String(WEATHER_PLACE.latitude),
  longitude: String(WEATHER_PLACE.longitude),
  daily: 'weather_code,precipitation_probability_max',
  models: 'best_match',
  timezone: 'Asia/Tokyo',
  forecast_days: '4',
}).toString();

/** 前回の取得からこれだけたっていれば、開いたとき・戻ってきたときに取り直す。 */
export const WEATHER_INTERVAL_MS = 3 * 60 * 60 * 1000;
/** 表示する日：今日から何日先まで。 */
export const WEATHER_DAYS_AHEAD = 3;

/** code は WMO の天気コード。rain は日ごとの最大の降水確率（%。取れなかった日は null）。 */
export type WeatherDay = { code: number; rain: number | null };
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
export const WEATHER_NAME: Record<WeatherKind, string> = { sunny: '晴れ', cloudy: 'くもり', rain: '雨', snow: '雪', thunder: '雷' };

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const validDay = (value: unknown): value is WeatherDay => {
  const v = value as WeatherDay;
  return !!v && typeof v === 'object' && Number.isInteger(v.code) && (v.rain === null || (typeof v.rain === 'number' && v.rain >= 0 && v.rain <= 100));
};
/** 保存してあった予報を確かめる。形が違えば null（使わない）。 */
export function validWeather(raw: unknown): Weather | null {
  const v = raw as Weather;
  if (!v || typeof v !== 'object' || typeof v.fetchedAt !== 'number' || !Number.isFinite(v.fetchedAt) || !v.days || typeof v.days !== 'object') return null;
  const days: Record<string, WeatherDay> = {};
  for (const [date, day] of Object.entries(v.days)) if (DATE.test(date) && validDay(day)) days[date] = { code: day.code, rain: day.rain };
  return { fetchedAt: v.fetchedAt, days };
}

/** Open-Meteo の応答から予報を作る。形が違えば null。 */
export function parseForecast(json: unknown, fetchedAt: number): Weather | null {
  const daily = (json as { daily?: { time?: unknown; weather_code?: unknown; precipitation_probability_max?: unknown } })?.daily;
  if (!daily || !Array.isArray(daily.time) || !Array.isArray(daily.weather_code)) return null;
  const rains = Array.isArray(daily.precipitation_probability_max) ? daily.precipitation_probability_max : [];
  const days: Record<string, WeatherDay> = {};
  daily.time.forEach((date, i) => {
    const code = (daily.weather_code as unknown[])[i], rain = rains[i];
    if (typeof date !== 'string' || !DATE.test(date) || typeof code !== 'number' || !Number.isInteger(code)) return;
    days[date] = { code, rain: typeof rain === 'number' && Number.isFinite(rain) ? Math.min(100, Math.max(0, Math.round(rain))) : null };
  });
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
