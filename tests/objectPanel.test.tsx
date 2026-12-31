import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import ObjectPanel from '../src/components/ObjectPanel';
import { calculateSky } from '@orangely/sky-engine/internal/domain/astronomy';
import { aboveHorizon, skyObjects } from '../src/lib/exploration';
import type { Preferences } from '../src/lib/persistence';
import { defaultWeatherValues } from '../src/domain/weather';
import { NEW_YORK } from './fixtures/locations';

const preferences: Preferences = {
  version: 1,
  layers: { stars: true, lines: false, labels: true },
  saved: [],
  recent: [],
  hintDismissed: false,
  reducedMotion: false,
  quality: 'auto',
  horizon: 'flat',
  skyBrightness: 'dark',
  language: 'auto',
  moonDisplayAid: true,
};
const panel = (sky: ReturnType<typeof calculateSky>) => (
  <ObjectPanel
    sky={sky}
    timeZone={NEW_YORK.timezone}
    selectedId={null}
    preferences={preferences}
    weather={defaultWeatherValues()}
    clearSky={false}
    onSelect={() => {}}
    onFocus={() => {}}
    onRise={() => {}}
    onClearSky={() => {}}
  />
);
const upCount = (sky: ReturnType<typeof calculateSky>) => skyObjects(sky).filter(aboveHorizon).length;

it('announces the object count when the reader filters, not when playback moves the sky', () => {
  const dusk = calculateSky(NEW_YORK, new Date('2026-11-13T00:00Z'));
  const later = calculateSky(NEW_YORK, new Date('2026-11-13T03:00Z'));
  expect(upCount(dusk)).not.toBe(upCount(later));

  const { rerender } = render(panel(dusk));
  const status = screen.getByRole('status');
  expect(status).toBeEmptyDOMElement();
  rerender(panel(later));
  expect(status).toBeEmptyDOMElement();

  fireEvent.change(screen.getByRole('searchbox', { name: 'Find an object' }), {
    target: { value: 'Sirius' },
  });
  expect(status).toHaveTextContent('1 matching object.');
  rerender(panel(dusk));
  expect(status).toHaveTextContent('1 matching object.');

  fireEvent.click(screen.getByRole('button', { name: 'All objects' }));
  expect(status).toHaveTextContent(`Showing 40 of ${skyObjects(dusk).length}.`);
});

it('lists the Sun and Moon while stars load, and offers a retry if the catalog fails', () => {
  const sky = { ...calculateSky(NEW_YORK, new Date('2026-11-13T04:00Z')), stars: [] };
  let retried = 0;
  const props = {
    sky,
    timeZone: NEW_YORK.timezone,
    selectedId: null,
    preferences,
    weather: defaultWeatherValues(),
    clearSky: false,
    onSelect: () => {},
    onFocus: () => {},
    onRise: () => {},
    onClearSky: () => {},
    onRetryStars: () => retried++,
  };
  const { rerender } = render(<ObjectPanel {...props} stars="loading" />);
  expect(screen.getByText('Stars are still loading…')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'All objects' }));
  expect(screen.getByRole('group', { name: 'Celestial objects' })).toHaveTextContent(/Sun.*Moon/);
  rerender(<ObjectPanel {...props} stars="error" />);
  expect(screen.queryByText('Stars are still loading…')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(retried).toBe(1);
});

it('uses effective layers rather than saved preferences when explaining star visibility', () => {
  const sky = calculateSky(NEW_YORK, new Date('2026-11-13T04:00Z'));
  const star =
    sky.stars.find((entry) => entry.name === 'Sirius' && entry.altitude > 10) ??
    sky.stars.find((entry) => entry.altitude > 15 && entry.magnitude < 1.5)!;
  const hiddenLayers = { ...preferences.layers, stars: false };
  const view = render(
    <ObjectPanel
      sky={sky}
      timeZone={NEW_YORK.timezone}
      selectedId={null}
      preferences={preferences}
      layers={hiddenLayers}
      weather={defaultWeatherValues()}
      clearSky={false}
      onSelect={() => {}}
      onFocus={() => {}}
      onRise={() => {}}
      onClearSky={() => {}}
    />,
  );
  fireEvent.change(screen.getByRole('searchbox', { name: 'Find an object' }), {
    target: { value: star.name || star.id },
  });
  expect(screen.getByRole('group', { name: 'Celestial objects' })).toHaveTextContent(
    'Stars are switched off',
  );
  view.rerender(
    <ObjectPanel
      sky={sky}
      timeZone={NEW_YORK.timezone}
      selectedId={star.id}
      preferences={preferences}
      layers={hiddenLayers}
      weather={defaultWeatherValues()}
      clearSky={false}
      onSelect={() => {}}
      onFocus={() => {}}
      onRise={() => {}}
      onClearSky={() => {}}
    />,
  );
  expect(screen.getByText('Stars are switched off')).toBeInTheDocument();
});
