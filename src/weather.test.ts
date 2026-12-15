import { describe, expect, it } from 'vitest';
import { parseForecast, validWeather, WEATHER_INTERVAL_MS, WEATHER_PLACE, WEATHER_URL, weatherKind, weatherStale } from './weather';

describe('天気予報', () => {
  it('天気コードを5種類のマークにまとめる。どれにも当たらないコードは出さない', () => {
    const kinds = (codes: number[]) => codes.map(weatherKind);
    expect(kinds([0, 1])).toEqual(['sunny', 'sunny']);
    expect(kinds([2, 3, 45, 48])).toEqual(Array(4).fill('cloudy'));
    expect(kinds([51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82])).toEqual(Array(13).fill('rain'));
    expect(kinds([71, 73, 75, 77, 85, 86])).toEqual(Array(6).fill('snow'));
    expect(kinds([95, 96, 99])).toEqual(Array(3).fill('thunder'));
    expect(kinds([4, 50, 68, 70, 78, 83, 87, 94, 100])).toEqual(Array(9).fill(null));
  });

  it('送るのは固定の場所（半田市役所のあたり）と取得する項目の指定だけ', () => {
    expect(WEATHER_PLACE).toEqual({ latitude: 34.89, longitude: 136.94 });
    const url = new URL(WEATHER_URL);
    expect(url.origin + url.pathname).toBe('https://api.open-meteo.com/v1/forecast');
    expect(Object.fromEntries(url.searchParams)).toEqual({ latitude: '34.89', longitude: '136.94', daily: 'weather_code,precipitation_probability_max', models: 'best_match', timezone: 'Asia/Tokyo', forecast_days: '4' });
  });

  it('応答から日ごとの予報を作る。降水確率がない日は null、形が違えば null', () => {
    const json = { daily: { time: ['2026-12-14', '2026-12-15', 'x', '2026-12-17'], weather_code: [61, 0, 1, null], precipitation_probability_max: [60.4, null, 3] } };
    expect(parseForecast(json, 5)).toEqual({ fetchedAt: 5, days: { '2026-12-14': { code: 61, rain: 60 }, '2026-12-15': { code: 0, rain: null } } });
    expect(parseForecast({ daily: { time: ['2026-12-14'], weather_code: [3] } }, 5)).toEqual({ fetchedAt: 5, days: { '2026-12-14': { code: 3, rain: null } } });
    expect(parseForecast({}, 5)).toBeNull();
    expect(parseForecast(null, 5)).toBeNull();
  });

  it('保存してあった予報を確かめる', () => {
    expect(validWeather({ fetchedAt: 1, days: { '2026-12-14': { code: 2, rain: 10 }, bad: { code: 1, rain: 1 }, '2026-12-15': { code: 'x', rain: 1 } } }))
      .toEqual({ fetchedAt: 1, days: { '2026-12-14': { code: 2, rain: 10 } } });
    expect(validWeather(undefined)).toBeNull();
    expect(validWeather({ days: {} })).toBeNull();
  });

  it('前回の取得から3時間以上たっていれば取り直す', () => {
    const w = { fetchedAt: 1_000_000, days: {} };
    expect(weatherStale(null, 0)).toBe(true);
    expect(weatherStale(w, w.fetchedAt + WEATHER_INTERVAL_MS - 1)).toBe(false);
    expect(weatherStale(w, w.fetchedAt + WEATHER_INTERVAL_MS)).toBe(true);
    expect(weatherStale(w, w.fetchedAt - 1)).toBe(true); // 端末の時刻が戻ったとき
  });
});
