import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { loadNamespace, useI18n } from './i18n';
import type { MemorialTime } from './lib/memorialTime';
import type { ExplorerMomentHandoff, SkyCreatorDraft } from './lib/skyCreatorDraft';
import type { AppProps, ExplorerHandle, ExplorerSession } from './App';

// Route props are optional; an absent handoff must not erase dev scenario fixtures.
// Explicit creator handoffs still override any scenario location/time.
export function mergeExplorerProps(scenario: AppProps, route: AppProps): AppProps {
  return {
    ...scenario,
    ...route,
    initialLocation: route.initialLocation ?? scenario.initialLocation,
    initialTime: route.initialTime ?? scenario.initialTime,
    weatherLoader: route.weatherLoader ?? scenario.weatherLoader,
  };
}

const Creator = lazy(async () => {
  const [module] = await Promise.all([import('./components/SkyArtworkCreator'), loadNamespace('creator')]);
  return module;
});

// Neither App, Three.js, the renderer, the HYG catalog, nor weather enters #create's
// static import graph. Preserve the dev scenarios for existing explorer browser tests.
const Explorer = lazy(async () => {
  const [module, dev] = await Promise.all([
    import('./App'),
    import.meta.env.DEV ? import('./dev/scenarios') : Promise.resolve(null),
  ]);
  const scenario = dev?.scenarioProps(new URLSearchParams(window.location.search).get('scenario')) ?? {};
  return {
    default: (props: AppProps) => <module.default {...mergeExplorerProps(scenario, props)} />,
  };
});

type Route = 'create' | 'explore';
type ExplorerHandoff = Pick<MemorialTime, 'location' | 'utc'>;
type CreatorMomentSeed = ExplorerMomentHandoff & { readonly id: number };
type ExplorerReturn = {
  url: string;
  handoff: ExplorerHandoff | null;
  entry: number;
};

// Numbers an explorer's place in the browser history. It starts at the clock so that entries left by
// an earlier load of the page, whose sessions are gone, are never mistaken for this one's.
let nextEntry = Date.now();
const historyEntry = (): number | undefined => window.history.state?.elsewhereEntry;

export function routeForHash(hash: string): Route {
  return hash === '#create' ? 'create' : 'explore';
}

export default function RouteShell({ diagnostics = false }: { diagnostics?: boolean }) {
  const { m } = useI18n();
  const [route, setRoute] = useState<Route>(() => routeForHash(window.location.hash));
  const [handoff, setHandoff] = useState<ExplorerHandoff | null>(null);
  const [creatorSeed, setCreatorSeed] = useState<CreatorMomentSeed | null>(null);
  const creatorSeedId = useRef(0);
  const savedDraft = useRef<SkyCreatorDraft | null>(null);
  // Restoring the prior view must not serialize private creator details.
  const priorExplorer = useRef<ExplorerReturn | null>(null);
  // Each explorer left for the creator, by history entry, so that both Back to the sky and the
  // browser's Back resume it. History holds only the number; the session never leaves memory.
  const explorer = useRef<ExplorerHandle>(null);
  const sessions = useRef(new Map<number, ExplorerSession>());
  const entry = useRef(historyEntry());
  const keepSession = useCallback(() => {
    const session = explorer.current?.session();
    if (session && entry.current !== undefined) sessions.current.set(entry.current, session);
  }, []);
  const saveDraft = useCallback((value: SkyCreatorDraft) => {
    savedDraft.current = value;
  }, []);
  const [explorerVisit, setExplorerVisit] = useState(0);

  useEffect(() => {
    const navigate = () => {
      // One navigation can fire both events; the second finds the entry already current.
      if (historyEntry() !== entry.current) {
        keepSession();
        entry.current = historyEntry();
      }
      setCreatorSeed(null);
      setRoute(routeForHash(window.location.hash));
      setExplorerVisit((value) => value + 1);
    };
    window.addEventListener('popstate', navigate);
    window.addEventListener('hashchange', navigate);
    return () => {
      window.removeEventListener('popstate', navigate);
      window.removeEventListener('hashchange', navigate);
    };
  }, [keepSession]);

  const openCreator = useCallback(
    (moment?: ExplorerMomentHandoff) => {
      if (window.location.hash !== '#create') {
        const isCreatorExplorer = window.history.state?.elsewhereCreatorExplorer === true;
        const hasSharedLink = window.location.hash.startsWith('#sky=');
        const left = (entry.current ??= nextEntry++);
        window.history.replaceState({ ...window.history.state, elsewhereEntry: left }, '');
        keepSession();
        priorExplorer.current = {
          url: window.location.pathname + window.location.search + window.location.hash,
          handoff: isCreatorExplorer && !hasSharedLink ? handoff : null,
          entry: left,
        };
        window.history.pushState({ elsewhereCreator: true }, '', '#create');
        entry.current = undefined;
      }
      setCreatorSeed(
        moment
          ? {
              location: { ...moment.location },
              instant: new Date(moment.instant.getTime()),
              id: ++creatorSeedId.current,
            }
          : null,
      );
      setRoute('create');
    },
    [handoff, keepSession],
  );

  const openExplorer = useCallback((event?: MemorialTime) => {
    const previous = event ? null : priorExplorer.current;
    let nextHandoff: ExplorerHandoff | null = null;
    if (event) {
      nextHandoff = { location: event.location, utc: event.utc };
    } else if (previous) {
      nextHandoff = previous.handoff;
    }
    setHandoff(nextHandoff);
    // Restore an existing shared URL unchanged; a newly created moment remains
    // memory-only and is never serialized into history.state or the URL.
    let returnUrl = window.location.pathname + window.location.search;
    if (!event && previous) {
      returnUrl = previous.url;
    }
    entry.current = nextEntry++;
    const session = previous && sessions.current.get(previous.entry);
    if (session) sessions.current.set(entry.current, session);
    const nextState = { elsewhereCreatorExplorer: nextHandoff !== null, elsewhereEntry: entry.current };
    window.history.pushState(nextState, '', returnUrl);
    setExplorerVisit((value) => value + 1);
    setRoute('explore');
  }, []);

  const activeHandoff =
    window.history.state?.elsewhereCreatorExplorer === true && !window.location.hash.startsWith('#sky=')
      ? handoff
      : null;

  return (
    <Suspense
      fallback={
        <main className="creator-loading" role="status">
          {m.document.loading}
        </main>
      }
    >
      {route === 'create' ? (
        <Creator
          key={creatorSeed ? `moment-${creatorSeed.id}` : 'draft'}
          initialDraft={savedDraft.current}
          initialMoment={creatorSeed}
          onDraftChange={saveDraft}
          onExplore={openExplorer}
        />
      ) : (
        <Explorer
          key={activeHandoff ? `creator-${explorerVisit}` : `explorer-${explorerVisit}`}
          initialLocation={activeHandoff?.location}
          initialTime={activeHandoff ? new Date(activeHandoff.utc) : undefined}
          session={entry.current === undefined ? undefined : sessions.current.get(entry.current)}
          handle={explorer}
          diagnostics={diagnostics}
          onCreate={openCreator}
          onReturnToCreator={activeHandoff && savedDraft.current ? () => openCreator() : undefined}
        />
      )}
    </Suspense>
  );
}
