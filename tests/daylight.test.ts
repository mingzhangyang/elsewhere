import { describe, expect, it } from 'vitest';
import { calculateDailyEvents } from '@orangely/sky-engine/internal/domain/astronomy';
import { localDayBounds } from '@orangely/sky-engine/internal/domain/time';
import { alongTimeline, daylightGradient } from '../src/lib/daylight';
import type { LocationInfo } from '../src/types';

const place = (latitude: number, longitude: number, timezone: string): LocationInfo => ({
  id: 'test',
  name: 'Test',
  country: '',
  latitude,
  longitude,
  elevation: 0,
  timezone,
});
const gradient = (location: LocationInfo, instant: string, sunAltitude: number) => {
  const date = new Date(instant);
  const events = calculateDailyEvents(location, date);
  return daylightGradient(localDayBounds(date, location.timezone), events, sunAltitude);
};
/** Each stop's colour and share of the day. */
const stops = (css: string) =>
  [...css.matchAll(/(#\w{6}) calc\([^)]*\) \* ([\d.]+)\)/g)].map(([, colour, share]) => ({
    colour,
    share: Number(share),
  }));

describe('the light along the time slider', () => {
  it('runs from night through one warm sunrise and sunset back to night', () => {
    const date = '2026-11-12T17:00:00Z';
    const newYork = place(40.71, -74.01, 'America/New_York');
    const marks = stops(gradient(newYork, date, 30));
    expect(marks[0].colour).toBe(marks.at(-1)!.colour);
    const warm = marks.filter(({ colour }) => colour === '#e2a57e');
    expect(warm).toHaveLength(2);
    const { sunrise, sunset } = calculateDailyEvents(newYork, new Date(date));
    const { start, end } = localDayBounds(new Date(date), newYork.timezone);
    const share = (time: Date) => (time.getTime() - start.getTime()) / (end.getTime() - start.getTime());
    expect(warm[0].share).toBeCloseTo(share(sunrise!), 3);
    expect(warm[1].share).toBeCloseTo(share(sunset!), 3);
  });
  it('keeps its stops in order, at every latitude and season', () => {
    for (const latitude of [-78, -55, 0, 48, 60, 66, 70])
      for (const month of ['01', '03', '05', '06', '08', '12']) {
        const css = gradient(place(latitude, 15, 'Europe/Oslo'), `2026-${month}-21T11:00:00Z`, 5);
        const shares = stops(css).map(({ share }) => share);
        expect(shares, `${latitude} ${month}`).toEqual([...shares].sort((a, b) => a - b));
        for (const share of shares) expect(share).toBeLessThanOrEqual(1);
      }
  });
  it('is one colour when the Sun crosses neither line that day', () => {
    const svalbard = place(78.2, 15.6, 'Arctic/Longyearbyen');
    const summer = gradient(svalbard, '2026-06-21T12:00:00Z', 34);
    const winter = gradient(svalbard, '2026-12-21T12:00:00Z', -12);
    expect(new Set(summer.match(/#\w{6}/g)).size).toBe(1);
    expect(new Set(winter.match(/#\w{6}/g)).size).toBe(1);
    expect(summer).not.toBe(winter);
  });
  it('places a time where the thumb of the slider stands', () => {
    expect(alongTimeline(0.5)).toBe('calc(8px + (100% - 16px) * 0.5)');
  });
});
