import { describe, expect, it } from 'vitest';
import { LOCALES } from '../src/i18n/locale';
import { loadNamespace } from '../src/i18n';
import { latinWords } from './fixtures/latin';

describe('on-demand per-language moment translations', () => {
  it('covers every supported language without losing the weather disclosure', async () => {
    const entries = await Promise.all(
      LOCALES.map(async (locale) => [locale, await loadNamespace('moment', locale)] as const),
    );
    const catalogs = Object.fromEntries(entries);
    for (const locale of LOCALES) {
      expect(catalogs[locale].postcard.section.length).toBeGreaterThan(3);
      expect(catalogs[locale].postcard.clearSkyImage.length).toBeGreaterThan(8);
    }
    expect(catalogs['zh-Hans'].postcard.section).toContain('图片');
    expect(catalogs.en.postcard.clearSkyImage).toContain('live sky or shared link');
    expect(catalogs['zh-Hans'].postcard.clearSkyImage).toContain('分享链接');
    expect(catalogs.en.postcard.clearSkyBadge).toContain('Clear Sky');
    expect(catalogs.en.postcard.clearSkyBadge).toContain('clouds removed');
    expect(catalogs['zh-Hans'].postcard.clearSkyBadge).toContain('晴空');
    expect(catalogs['zh-Hans'].postcard.clearSkyBadge).toContain('已移除云层');
    for (const [key, value] of Object.entries(catalogs['zh-Hans'].moon)) {
      expect(latinWords(value), `moment.moon.${key}`).toEqual([]);
    }
  });
});
