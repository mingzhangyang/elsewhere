import { useEffect } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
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

function MockExplorer({ initialLocation, onCreate, onReturnToCreator }: AppProps) {
  return (
    <div data-testid="explorer">
      <output data-testid="explorer-initial">{initialLocation?.id ?? 'default'}</output>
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
