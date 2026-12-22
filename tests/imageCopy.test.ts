import { describe, expect, it } from 'vitest';
import { LOCALES } from '../src/i18n/locale';
import { momentImageCopy, sdkImageCopy } from '../src/moment/imageCopy';
import { latinWords } from './fixtures/latin';

describe('lazy postcard-only translations', () => {
  it('covers every supported language without losing the weather disclosure', () => {
    expect(Object.keys(momentImageCopy).sort()).toEqual([...LOCALES].sort());
    expect(Object.keys(sdkImageCopy).sort()).toEqual([...LOCALES].sort());
    for (const locale of LOCALES) {
      expect(momentImageCopy[locale].section.length).toBeGreaterThan(3);
      expect(momentImageCopy[locale].clearSkyImage.length).toBeGreaterThan(8);
    }
    expect(momentImageCopy['zh-Hans'].section).toContain('图片');
    expect(momentImageCopy.en.clearSkyImage).toContain('live sky or shared link');
    expect(momentImageCopy['zh-Hans'].clearSkyImage).toContain('分享链接');
    expect(momentImageCopy.en.clearSkyBadge).toContain('Clear Sky');
    expect(momentImageCopy.en.clearSkyBadge).toContain('clouds removed');
    expect(momentImageCopy['zh-Hans'].clearSkyBadge).toContain('晴空');
    expect(momentImageCopy['zh-Hans'].clearSkyBadge).toContain('已移除云层');
    for (const [key, value] of Object.entries(momentImageCopy['zh-Hans'])) {
      expect(latinWords(value), `momentImageCopy.${key}`).toEqual([]);
    }
    for (const [key, value] of Object.entries(sdkImageCopy['zh-Hans'])) {
      expect(latinWords(value), `sdkImageCopy.${key}`).toEqual([]);
    }
  });
});
