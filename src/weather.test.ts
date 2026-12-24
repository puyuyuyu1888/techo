import { describe, expect, it } from 'vitest';
import { parseForecast, validWeather, WEATHER_INTERVAL_MS, WEATHER_PARTS, WEATHER_PLACE, WEATHER_URL, weatherKind, weatherStale } from './weather';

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
    expect(Object.fromEntries(url.searchParams)).toEqual({ latitude: '34.89', longitude: '136.94', hourly: 'weather_code,precipitation_probability', models: 'best_match', timezone: 'Asia/Tokyo', forecast_days: '4' });
  });

  const D = '2026-12-14';
  /** 1日分の1時間ごとの応答。hours は時刻ごとの [天気コード, 降水確率]。ほかの時刻はいちばん悪い天気（まとめに入らないことを確かめる）。 */
  const hourly = (hours: Record<number, [unknown, unknown]>) => {
    const all = Array.from({ length: 24 }, (_, h) => hours[h] ?? [99, 100]);
    return { hourly: { time: all.map((_, h) => `${D}T${String(h).padStart(2, '0')}:00`), weather_code: all.map(a => a[0]), precipitation_probability: all.map(a => a[1]) } };
  };

  it('時間帯は朝6〜8時と夜18〜20時', () => {
    expect(WEATHER_PARTS.map(p => [p.label, ...p.hours])).toEqual([['朝', 6, 7, 8], ['夜', 18, 19, 20]]);
  });

  it('3時間のうち、いちばん悪い天気と、いちばん高い降水確率にまとめる', () => {
    expect(parseForecast(hourly({ 6: [0, 10], 7: [61, 60.4], 8: [3, 80], 18: [0, 0], 19: [1, 5], 20: [0, 10] }), 5))
      .toEqual({ fetchedAt: 5, days: { [D]: { morning: { kind: 'rain', rain: 80 }, night: { kind: 'sunny', rain: 10 } } } });
    const worst = (...codes: number[]) => parseForecast(hourly({ 6: [codes[0], 0], 7: [codes[1], 0], 8: [codes[2], 0] }), 5)!.days[D].morning!.kind;
    expect([worst(71, 95, 61), worst(65, 71, 3), worst(3, 0, 51), worst(0, 1, 2), worst(0, 1, 0)]).toEqual(['thunder', 'snow', 'rain', 'cloudy', 'sunny']);
  });

  it('降水確率がなければ null（一部だけないときは、ある分のいちばん高い値）。予報がそろわない時間帯は作らない', () => {
    expect(parseForecast(hourly({ 6: [0, null], 7: [0, null], 8: [0, null], 18: [0, null], 19: [0, 30], 20: [0, 20] }), 5)!.days[D])
      .toEqual({ morning: { kind: 'sunny', rain: null }, night: { kind: 'sunny', rain: 30 } });
    for (const bad of [null, 4]) expect(parseForecast(hourly({ 6: [0, 0], 7: [bad, 0], 8: [0, 0], 18: [0, 0], 19: [0, 0], 20: [0, 0] }), 5)!.days[D]).toEqual({ night: { kind: 'sunny', rain: 0 } });
    // 時刻が途中までしかない応答
    const short = { hourly: { time: [6, 7, 8, 18, 19].map(h => `${D}T${String(h).padStart(2, '0')}:00`), weather_code: [0, 0, 0, 0, 0] } };
    expect(parseForecast(short, 5)!.days).toEqual({ [D]: { morning: { kind: 'sunny', rain: null } } });
    expect(parseForecast({ hourly: { time: ['x'], weather_code: [0] } }, 5)).toEqual({ fetchedAt: 5, days: {} });
    expect(parseForecast({ daily: { time: [D], weather_code: [0] } }, 5)).toBeNull();
    expect(parseForecast(null, 5)).toBeNull();
  });

  it('保存してあった予報を確かめる。以前の形（1日ごと）は使わない', () => {
    const good = { fetchedAt: 1, days: { [D]: { morning: { kind: 'rain', rain: 10 } }, '2026-12-15': { morning: { kind: 'sunny', rain: null }, night: { kind: 'snow', rain: 0 } } } };
    expect(validWeather(good)).toEqual(good);
    expect(validWeather({ fetchedAt: 1, days: {} })).toEqual({ fetchedAt: 1, days: {} });
    for (const day of [{ code: 2, rain: 10 }, { morning: { kind: 'x', rain: 1 } }, { night: { kind: 'rain', rain: 101 } }, null]) expect(validWeather({ fetchedAt: 1, days: { [D]: day } })).toBeNull();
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
