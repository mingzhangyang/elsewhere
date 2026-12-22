import { describe, expect, it, vi } from 'vitest';

describe('on-demand per-language i18n namespaces', () => {
  it('keeps feature namespaces unloaded at startup, loads one locale on demand, and switches atomically', async () => {
    vi.resetModules();
    const i18n = await import('../src/i18n');

    await i18n.setLanguage('en');
    expect(i18n.peekNamespace('creator')).toBeNull();
    expect(i18n.peekNamespace('moment')).toBeNull();
    expect(() => i18n.requireNamespace('creator')).toThrow(/creator/);

    // Explicit locale loads into cache without activating automatic reloading on language switch.
    const zhMoment = await i18n.loadNamespace('moment', 'zh-Hans');
    expect(zhMoment.share.title).toBe('分享这片天空');
    expect(i18n.peekNamespace('moment', 'en')).toBeNull();

    // Active-locale load fetches only English and activates the namespace for future switches.
    const enCreator = await i18n.loadNamespace('creator');
    expect(enCreator.creatorHeading).toBe('The sky remembers');
    expect(i18n.peekNamespace('creator', 'en')).toBe(enCreator);
    expect(i18n.peekNamespace('creator', 'zh-Hans')).toBeNull();

    // Switching language atomically loads the activated `creator` namespace for zh-Hans,
    // while keeping non-activated `moment` untouched for en.
    await i18n.setLanguage('zh-Hans');
    expect(i18n.currentLanguage().locale).toBe('zh-Hans');
    expect(i18n.peekNamespace('creator')?.creatorHeading).toBe('星光记得这一刻');
    expect(i18n.peekNamespace('moment', 'en')).toBeNull();
  });
});
