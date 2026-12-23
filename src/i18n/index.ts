import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import type { Messages } from './en';
import type { CreatorMessages } from './creator.en';
import type { MomentMessages } from './moment.en';
import type { Locale } from './locale';

export type { Messages } from './en';
export type { CreatorMessages } from './creator.en';
export type { MomentMessages } from './moment.en';
export * from './locale';
// Shared by every catalog; exported here so it is part of the startup chunk, not a separate request.
export { formatters, type Formatters } from './format';

/** One loaded core language: its messages and formatters. */
export interface I18n {
  locale: Locale;
  m: Messages;
}

/** On-demand feature namespaces, each split into one chunk per language. */
export interface NamespaceCatalogs {
  creator: CreatorMessages;
  moment: MomentMessages;
}
export type I18nNamespace = keyof NamespaceCatalogs;

/**
 * Each language is its own chunk, so startup downloads only the one being shown. The catalogs are
 * typed against the English one (`Messages`), and tests/i18n.test.ts compares their keys.
 */
const loaders: Record<Locale, () => Promise<{ default: Messages }>> = {
  en: () => import('./en'),
  'zh-Hans': () => import('./zh-Hans'),
};
const namespaceLoaders: {
  [K in I18nNamespace]: Record<Locale, () => Promise<{ default: NamespaceCatalogs[K] }>>;
} = {
  creator: {
    en: () => import('./creator.en'),
    'zh-Hans': () => import('./creator.zh-Hans'),
  },
  moment: {
    en: () => import('./moment.en'),
    'zh-Hans': () => import('./moment.zh-Hans'),
  },
};

const loaded = new Map<Locale, Promise<I18n>>();
const namespacePromises = new Map<string, Promise<unknown>>();
const resolvedNamespaces = new Map<string, unknown>();
const activatedNamespaces = new Set<I18nNamespace>();
const pendingNotifications = new Set<string>();

const nsKey = (namespace: I18nNamespace, locale: Locale) => `${namespace}:${locale}`;

let active: I18n | null = null;
let request = 0;
const listeners = new Set<() => void>();

function notify() {
  for (const listener of listeners) listener();
}

export function loadLanguage(locale: Locale): Promise<I18n> {
  let pending = loaded.get(locale);
  if (!pending) {
    pending = loaders[locale]().then(({ default: m }) => ({ locale, m }));
    // A failed download (offline, a stale deployment) may be retried later.
    pending.catch(() => loaded.delete(locale));
    loaded.set(locale, pending);
  }
  return pending;
}

function fetchNamespace<K extends I18nNamespace>(
  namespace: K,
  locale: Locale,
  emitIfActive: boolean,
): Promise<NamespaceCatalogs[K]> {
  const key = nsKey(namespace, locale);
  if (emitIfActive && !resolvedNamespaces.has(key)) pendingNotifications.add(key);
  let pending = namespacePromises.get(key) as Promise<NamespaceCatalogs[K]> | undefined;
  if (!pending) {
    pending = namespaceLoaders[namespace][locale]().then(({ default: catalog }) => {
      const had = resolvedNamespaces.has(key);
      resolvedNamespaces.set(key, catalog);
      const shouldNotify = pendingNotifications.delete(key);
      if (shouldNotify && !had && active?.locale === locale) notify();
      return catalog;
    });
    pending.catch(() => {
      namespacePromises.delete(key);
      pendingNotifications.delete(key);
    });
    namespacePromises.set(key, pending);
  }
  return pending;
}

/**
 * Loads one feature namespace for a single language. Without an explicit `locale`, uses the active
 * language and remembers the namespace so future `setLanguage()` calls load it atomically.
 */
export function loadNamespace<K extends I18nNamespace>(
  namespace: K,
  locale?: Locale,
): Promise<NamespaceCatalogs[K]> {
  if (locale === undefined) {
    const target = currentLanguage().locale;
    activatedNamespaces.add(namespace);
    return fetchNamespace(namespace, target, true);
  }
  return fetchNamespace(namespace, locale, false);
}

/** Reads an already-loaded namespace synchronously, or null before its chunk has arrived. */
export function peekNamespace<K extends I18nNamespace>(
  namespace: K,
  locale?: Locale,
): NamespaceCatalogs[K] | null {
  const target = locale ?? active?.locale;
  if (!target) return null;
  return (resolvedNamespaces.get(nsKey(namespace, target)) as NamespaceCatalogs[K] | undefined) ?? null;
}

/** Reads an already-loaded namespace synchronously, throwing if the caller forgot to load it first. */
export function requireNamespace<K extends I18nNamespace>(
  namespace: K,
  locale?: Locale,
): NamespaceCatalogs[K] {
  const catalog = peekNamespace(namespace, locale);
  if (!catalog) {
    const target = locale ?? active?.locale ?? 'none';
    throw new Error(`Namespace "${namespace}" is not loaded for locale "${target}".`);
  }
  return catalog;
}

/**
 * Loads a language (and every activated feature namespace for it) and makes it current atomically.
 * If several switches overlap, the last one asked for wins, whichever download finishes first.
 */
export async function setLanguage(locale: Locale): Promise<I18n> {
  const ticket = ++request;
  let next!: I18n;
  // Re-check activated namespaces in case a feature opened while the core language was downloading.
  while (true) {
    const missing = [...activatedNamespaces].filter((ns) => !resolvedNamespaces.has(nsKey(ns, locale)));
    const [core] = await Promise.all([
      loadLanguage(locale),
      ...missing.map((ns) => fetchNamespace(ns, locale, false)),
    ]);
    next = core;
    if (ticket !== request) return next;
    const stillMissing = [...activatedNamespaces].some((ns) => !resolvedNamespaces.has(nsKey(ns, locale)));
    if (!stillMissing) break;
  }
  if (ticket === request && active !== next) {
    active = next;
    applyToDocument(next);
    notify();
  }
  return next;
}

export function currentLanguage(): I18n {
  if (!active) throw new Error('No interface language is loaded; call setLanguage first.');
  return active;
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** The current language; components re-render when it changes. */
export function useI18n(): I18n {
  return useSyncExternalStore(subscribe, currentLanguage);
}

/**
 * Subscribes to an on-demand feature namespace in the active language. When `enabled` is false,
 * nothing is downloaded; once loaded, language switches keep the namespace updated atomically.
 */
export function useI18nNamespace<K extends I18nNamespace>(
  namespace: K,
  enabled = true,
): { messages: NamespaceCatalogs[K] | null; failed: boolean; retry: () => void } {
  const { locale } = useI18n();
  const messages = useSyncExternalStore(subscribe, () => peekNamespace(namespace, locale));
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!enabled) {
      setFailed(false);
      return;
    }
    activatedNamespaces.add(namespace);
    if (messages) {
      setFailed(false);
      return;
    }
    let current = true;
    setFailed(false);
    loadNamespace(namespace).catch(() => {
      if (current) setFailed(true);
    });
    return () => {
      current = false;
    };
  }, [namespace, enabled, locale, messages, attempt]);
  const retry = useCallback(() => setAttempt((count) => count + 1), []);
  return { messages, failed, retry };
}

/** `lang`, title and description follow the interface, so screen readers and search use the right language. */
function applyToDocument({ locale, m }: I18n) {
  if (typeof document === 'undefined') return;
  document.documentElement.lang = locale;
  document.title = m.document.title;
  document.querySelector('meta[name="description"]')?.setAttribute('content', m.document.description);
}
