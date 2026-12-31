import { describe, expect, it } from 'vitest';
import { calculateSky } from '@orangely/sky-engine/internal/domain/astronomy';
import { defaultWeatherValues } from '../src/domain/weather';
import { loadLanguage, loadNamespace } from '../src/i18n';
import { PRESETS, receivedLocation } from '../src/lib/locations';
import type { MomentSnapshot } from '../src/lib/moment';
import { moonCardText } from '../src/moment/moonCard';
import { moonCardWidth } from '../src/moment/moonCardLayout';
import { DEFAULT_MOON_SETTINGS } from '../src/moment/moonPortrait';

const location = PRESETS[0];
// January 9 locally, despite January 10 in UTC.
const instant = new Date('2026-01-10T00:30:00Z');
const sky = calculateSky(location, instant);
const snapshot: MomentSnapshot = {
  location,
  instant,
  sky: {
    ...sky,
    moon: {
      ...sky.moon,
      phase: 'full',
      illumination: 0.98,
      visible: false,
      altitude: -12,
      distanceKm: 384420,
    },
  },
  weather: defaultWeatherValues(),
  view: { heading: 0, altitude: 18, fov: 66 },
  aspect: 1.6,
  layers: { stars: true, lines: false, labels: true },
  skyBrightness: 'dark',
  provenance: { kind: 'none' },
};

describe('Moon keepsake text', () => {
  it.each(['en', 'zh-Hans'] as const)('uses local time and localized facts in %s', async (locale) => {
    const [i18n, moment] = await Promise.all([loadLanguage(locale), loadNamespace('moment', locale)]);
    const text = moonCardText(
      snapshot,
      { ...DEFAULT_MOON_SETTINGS, orientation: 'north-up' },
      i18n,
      'example.test',
      moment,
    );
    expect(text.title).toBe(locale === 'en' ? 'New York' : '纽约');
    expect(text.when).toContain(i18n.m.f.date(instant, location.timezone));
    expect(text.when).not.toContain(i18n.m.f.date(instant, 'UTC'));
    expect(text.phase).toBe(moment.postcard.moon({ phase: i18n.m.phases.full, illumination: 98, up: false }));
    expect(text.facts).toContain(i18n.m.f.number(384400));
    expect(text.facts).toContain(i18n.m.f.number(-12, 1) + '°');
    expect(text.credit).toContain('NASA LROC');
    expect(text.credit).toContain(locale === 'en' ? 'Lunar north up' : '月球北极朝上');
    expect(text.site).toBe('example.test');
  });

  it('never prints a device location name, country or coordinates', async () => {
    const [i18n, moment] = await Promise.all([loadLanguage('en'), loadNamespace('moment', 'en')]);
    const device: MomentSnapshot = {
      ...snapshot,
      location: { ...location, source: 'device', name: 'Private address', country: 'Private country' },
    };
    const text = moonCardText(device, DEFAULT_MOON_SETTINGS, i18n, 'example.test', moment);
    expect(text.title).toBe(moment.postcard.devicePlace);
    expect(text.credit).toContain('Observer view');
    expect(Object.values(text).join(' ')).not.toMatch(/Private address|Private country|40\.7128|-74\.006/);
  });

  it("does not claim the sender's position from a link as the visitor's own", async () => {
    const [i18n, moment] = await Promise.all([loadLanguage('en'), loadNamespace('moment', 'en')]);
    const received: MomentSnapshot = {
      ...snapshot,
      location: receivedLocation({ ...location, source: 'device' }),
    };
    const text = moonCardText(received, DEFAULT_MOON_SETTINGS, i18n, 'example.test', moment);
    expect(text.title).toBe('Shared location');
    expect(Object.values(text).join(' ')).not.toMatch(/40\.7128|-74\.006/);
  });
});

describe('Moon card dimensions', () => {
  it.each([
    [512, 410],
    [1024, 819],
    [2048, 1638],
    [4096, 3277],
  ])('uses a 4:5 portrait at long edge %i', (height, width) => {
    expect(moonCardWidth(height)).toBe(width);
    expect(Math.abs(width - (height * 4) / 5)).toBeLessThanOrEqual(0.5);
    expect(Math.max(width, height)).toBeLessThanOrEqual(4096);
  });
});
