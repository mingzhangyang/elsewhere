import { useEffect, useImperativeHandle, useState } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppProps } from '../src/App';
import { PRESETS } from '../src/lib/locations';
import type { MemorialTime } from '../src/lib/memorialTime';
import type { ExplorerMomentHandoff, SkyCreatorDraft } from '../src/lib/skyCreatorDraft';

const newYork = PRESETS[0];
const tokyo = PRESETS[2];
const exploreEvent: MemorialTime = {
  state: 'resolved',
  kind: 'exact',
  location: newYork,
  localDate: '2026-06-21',
  localTime: '21:15',
  utc: '2026-06-22T01:15:00.000Z',
  offset: '-04:00',
  disambiguation: null,
};

function MockExplorer({ initialLocation, session, handle, onCreate, onReturnToCreator }: AppProps) {
  // Stands in for everything a visitor can change; the heading makes each change recognisable.
  const [heading, setHeading] = useState(session?.exploration.camera.heading ?? 0);
  useImperativeHandle(handle, () => ({
    session: () => ({
      exploration: {
        version: 1,
        location: newYork,
        instant: '1999-08-11T10:00:00.000Z',
        camera: { heading, altitude: 18, fov: 66 },
        layers: { stars: true, lines: false, labels: true },
        custom: null,
      },
      following: false,
    }),
  }));
  return (
    <div data-testid="explorer">
      <output data-testid="explorer-initial">{initialLocation?.id ?? 'default'}</output>
      <output data-testid="explorer-heading">{heading}</output>
      <button type="button" onClick={() => setHeading(heading + 50)}>
        Look around
      </button>
      {onReturnToCreator ? (
        <button type="button" onClick={onReturnToCreator}>
          Back to my star map
        </button>
      ) : (
        <>
          <button
            type="button"
            onClick={() => onCreate?.({ location: newYork, instant: new Date('2026-01-10T05:00:00.000Z') })}
          >
            Make my sky (New York)
          </button>
          <button
            type="button"
            onClick={() => onCreate?.({ location: tokyo, instant: new Date('2026-08-15T12:30:00.000Z') })}
          >
            Make my sky (Tokyo)
          </button>
        </>
      )}
    </div>
  );
}

function MockCreator({
  initialDraft,
  initialMoment,
  onDraftChange,
  onExplore,
}: {
  initialDraft: SkyCreatorDraft | null;
  initialMoment?: ExplorerMomentHandoff | null;
  onDraftChange: (draft: SkyCreatorDraft) => void;
  onExplore: (event?: MemorialTime) => void;
}) {
  useEffect(() => {
    onDraftChange(initialDraft ?? { title: 'Saved title', phrase: '', theme: 'midnight' });
  }, [initialDraft, onDraftChange]);
  return (
    <div data-testid="creator">
      <output data-testid="creator-moment">{initialMoment?.location.id ?? 'none'}</output>
      <output data-testid="creator-draft-title">{initialDraft?.title ?? 'none'}</output>
      <button type="button" onClick={() => onExplore()}>
        Back to the sky
      </button>
      <button type="button" onClick={() => onExplore(exploreEvent)}>
        Explore this sky
      </button>
    </div>
  );
}

vi.mock('../src/App', () => ({ default: MockExplorer }));
vi.mock('../src/components/SkyArtworkCreator', () => ({ default: MockCreator }));

const { default: RouteShell } = await import('../src/RouteShell');

beforeEach(() => {
  window.history.replaceState(null, '', '/');
});

afterEach(() => {
  window.history.replaceState(null, '', '/');
});

describe('RouteShell creator/explorer handoff contracts', () => {
  it('keeps Make my sky in the HUD after Back to the sky so later cities still hand off', async () => {
    render(<RouteShell />);
    fireEvent.click(await screen.findByRole('button', { name: 'Make my sky (New York)' }));
    expect(await screen.findByTestId('creator-moment')).toHaveTextContent('new-york');

    fireEvent.click(screen.getByRole('button', { name: 'Back to the sky' }));
    expect(await screen.findByTestId('explorer')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Back to my star map' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Make my sky (Tokyo)' }));
    expect(await screen.findByTestId('creator-moment')).toHaveTextContent('tokyo');
    expect(screen.getByTestId('creator-draft-title')).toHaveTextContent('Saved title');
  });

  it('offers Back to my star map while exploring a creator event and restores the draft without re-seeding', async () => {
    window.history.replaceState(null, '', '/#create');
    render(<RouteShell />);
    expect(await screen.findByTestId('creator')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Explore this sky' }));
    expect(await screen.findByTestId('explorer-initial')).toHaveTextContent('new-york');
    fireEvent.click(screen.getByRole('button', { name: 'Back to my star map' }));
    expect(await screen.findByTestId('creator-moment')).toHaveTextContent('none');
    expect(screen.getByTestId('creator-draft-title')).toHaveTextContent('Saved title');
  });

  it('does not show Back to my star map when leaving direct #create via Back to the sky', async () => {
    window.history.replaceState(null, '', '/#create');
    render(<RouteShell />);
    fireEvent.click(await screen.findByRole('button', { name: 'Back to the sky' }));
    expect(await screen.findByTestId('explorer')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Back to my star map' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Make my sky (New York)' })).toBeInTheDocument();
  });
});

describe('RouteShell resumes the explorer left for the creator', () => {
  const heading = () => screen.findByTestId('explorer-heading');
  const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

  it('after Back to the sky, each time with the latest changes', async () => {
    window.history.replaceState(null, '', '/#sky=shared');
    render(<RouteShell />);
    expect(await heading()).toHaveTextContent('0');
    click('Look around');
    click('Make my sky (New York)');
    await screen.findByTestId('creator');
    click('Back to the sky');
    expect(await heading()).toHaveTextContent('50');
    expect(window.location.hash).toBe('#sky=shared');
    click('Look around');
    click('Make my sky (New York)');
    await screen.findByTestId('creator');
    click('Back to the sky');
    expect(await heading()).toHaveTextContent('100');
  });

  it("after the browser's Back and Forward, without putting the session in history", async () => {
    render(<RouteShell />);
    expect(await heading()).toHaveTextContent('0');
    click('Look around');
    click('Make my sky (New York)');
    await screen.findByTestId('creator');
    window.history.back();
    expect(await heading()).toHaveTextContent('50');
    expect(Object.keys(window.history.state as object)).toEqual(['elsewhereEntry']);
    click('Look around');
    window.history.forward();
    await screen.findByTestId('creator');
    window.history.back();
    expect(await heading()).toHaveTextContent('100');
  });

  it('but opens a creator event or a new link afresh, and still finds the earlier explorer', async () => {
    render(<RouteShell />);
    await heading();
    click('Look around');
    click('Make my sky (New York)');
    await screen.findByTestId('creator');
    click('Explore this sky');
    expect(await heading()).toHaveTextContent('0');
    expect(screen.getByTestId('explorer-initial')).toHaveTextContent('new-york');
    click('Look around');
    click('Look around');
    click('Back to my star map');
    await screen.findByTestId('creator');
    // The event's own explorer resumes, and still leads back to the star map.
    click('Back to the sky');
    expect(await heading()).toHaveTextContent('100');
    expect(screen.getByRole('button', { name: 'Back to my star map' })).toBeInTheDocument();

    window.location.hash = '#sky=another';
    await waitFor(async () => expect(await heading()).toHaveTextContent(/^0$/));

    // Past the event and both visits to the creator, to the first explorer.
    window.history.go(-5);
    await waitFor(async () => expect(await heading()).toHaveTextContent(/^50$/));
  });
});
