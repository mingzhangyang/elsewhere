import { readFileSync } from 'node:fs';
import { createRef } from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ShareDialogHandle, ShareRequest } from '../src/components/ShareDialog';
import { PRESETS } from '../src/lib/locations';

afterEach(() => {
  vi.doUnmock('../src/i18n/moment.en');
  vi.doUnmock('../src/components/MomentImage');
  vi.resetModules();
});

describe('useI18nNamespace concurrency, activation, and retry UI', () => {
  it('notifies subscribers when an explicit in-flight load is joined by an active hook', async () => {
    vi.resetModules();
    const actualMomentEn =
      await vi.importActual<typeof import('../src/i18n/moment.en')>('../src/i18n/moment.en');
    let resolveChunk!: (mod: typeof actualMomentEn) => void;
    const chunkPromise = new Promise<typeof actualMomentEn>((resolve) => {
      resolveChunk = resolve;
    });
    vi.doMock('../src/i18n/moment.en', () => chunkPromise);

    const i18n = await import('../src/i18n');
    await i18n.setLanguage('en');

    // Start an explicit-locale prefetch (emitIfActive = false) while `en` is already active.
    const prefetch = i18n.loadNamespace('moment', 'en');

    function Probe() {
      const { messages } = i18n.useI18nNamespace('moment', true);
      return <output data-testid="probe">{messages ? messages.share.title : 'loading'}</output>;
    }

    render(<Probe />);
    expect(screen.getByTestId('probe')).toHaveTextContent('loading');

    await act(async () => {
      resolveChunk(actualMomentEn);
      await prefetch;
    });
    expect(screen.getByTestId('probe')).toHaveTextContent('Share this sky');
  });

  it('activates a pre-cached namespace for atomic switching when a hook mounts with it', async () => {
    vi.resetModules();
    const i18n = await import('../src/i18n');
    await i18n.setLanguage('en');
    await i18n.loadNamespace('moment', 'en');

    const observed: (string | null)[] = [];
    function Probe() {
      const { messages } = i18n.useI18nNamespace('moment', true);
      observed.push(messages?.share.title ?? null);
      return <output data-testid="probe">{messages ? messages.share.title : 'loading'}</output>;
    }

    render(<Probe />);
    expect(screen.getByTestId('probe')).toHaveTextContent('Share this sky');

    await act(() => i18n.setLanguage('zh-Hans'));
    expect(screen.getByTestId('probe')).toHaveTextContent('分享这片天空');
    expect(observed).not.toContain(null);
  });

  it('renders a pointer-interactive retry button when ShareDialog moment copy fails and recovers on click', async () => {
    vi.resetModules();
    const actualMomentEn =
      await vi.importActual<typeof import('../src/i18n/moment.en')>('../src/i18n/moment.en');
    let attempts = 0;
    vi.doMock('../src/i18n/moment.en', async () => {
      attempts += 1;
      if (attempts === 1) throw new Error('Simulated offline chunk failure');
      return actualMomentEn;
    });
    vi.doMock('../src/components/MomentImage', () => ({
      default: () => <div data-testid="mock-moment-image" />,
    }));

    const i18n = await import('../src/i18n');
    await i18n.setLanguage('en');
    const { default: ShareDialog } = await import('../src/components/ShareDialog');

    const style = document.createElement('style');
    style.textContent = readFileSync('src/styles/share.css', 'utf8');
    document.head.appendChild(style);
    try {
      const ref = createRef<ShareDialogHandle>();
      const request = {
        exploration: {
          version: 1,
          location: PRESETS[0],
          instant: '2026-11-15T12:00:00.000Z',
          camera: { heading: 0, altitude: 18, fov: 66 },
          layers: { stars: true, lines: false, labels: true },
          custom: null,
        },
        snapshot: {},
      } as unknown as ShareRequest;
      render(
        <ShareDialog ref={ref} includesCustomWeather={false} onNotice={() => {}} capture={() => null} />,
      );
      act(() => ref.current!.open(request));

      const retry = await screen.findByRole('button', { name: 'Try again' });
      expect(retry).toHaveAttribute('type', 'button');
      expect(getComputedStyle(retry).pointerEvents).toBe('auto');

      fireEvent.click(retry);
      await waitFor(() => expect(screen.getByRole('textbox', { name: 'Sky link' })).toBeInTheDocument());
      expect(attempts).toBe(2);
    } finally {
      style.remove();
    }
  });
});
