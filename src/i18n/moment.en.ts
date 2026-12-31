import type { MomentProvenance } from '../lib/moment';
import { formatters } from './format';

const f = formatters('en-US', 'id');

/**
 * English copy for sharing and keepsake images (postcards and realistic Moon cards).
 * Loaded on demand as its own per-language chunk (`moment.en`), keeping startup language packs small.
 */
const en = {
  share: {
    eyebrow: 'Keep a moment',
    title: 'Share this sky',
    close: 'Close sharing',
    includes: ({ focus, customWeather }: { focus?: string; customWeather: boolean }) =>
      `This link includes the place, exact time, camera view${focus ? ` centered on ${focus}` : ''}, layers${customWeather ? ', and custom weather' : ''}.`,
    /** `received`: the position came in someone's link, so it is not "yours". */
    device: ({
      latitude,
      longitude,
      received = false,
    }: {
      latitude: number;
      longitude: number;
      received?: boolean;
    }) =>
      `It includes ${received ? 'the' : 'your'} exact device coordinates: ${f.number(latitude, 5)}, ${f.number(longitude, 5)}. Share only if you want the recipient to see this location.`,
    /** Device locations are shared rounded unless the person chooses otherwise. */
    deviceRounded: ({
      latitude,
      longitude,
      received = false,
    }: {
      latitude: number;
      longitude: number;
      received?: boolean;
    }) =>
      `${received ? 'The shared' : 'Your'} location is rounded to about 10 km in this link (${f.number(latitude, 1)}, ${f.number(longitude, 1)}).`,
    precise: 'Share my exact location',
    preciseReceived: 'Share the exact location',
    arrival: ({ subject }: { subject: string }) => `When opened, the view turns to ${subject}.`,
    field: 'Sky link',
    copied: 'Copied',
    copy: 'Copy link',
    starMapNote: 'Want a custom circular star map with a title and note for this moment?',
    starMapAction: 'Make a star map of this moment',
  },
  postcard: {
    section: 'Keepsake image',
    drawing: 'Drawing the image…',
    failed: 'The image could not be drawn. Try another style.',
    style: 'Style',
    styles: { realistic: 'Realistic', illustrated: 'Illustrated' },
    horizon: 'Horizon',
    horizons: { ridge: 'Ridge', mountains: 'Mountains', sea: 'Sea', city: 'City' },
    framing: 'Image framing',
    autoFraming: 'Smart framing',
    currentFraming: 'Current view',
    clearSkyImage: 'Clear Sky for image (default; does not change the live sky or shared link)',
    clearSkyBadge: 'Clear Sky mode · clouds removed',
    nocturne: 'Nocturne',
    nocturneDaylight: 'Nocturne is for twilight and night: choose a time after sunset.',
    nocturneMethod: 'The town, its trees and lamps are illustrative.',
    alt: ({ place }: { place: string }) => `Keepsake image of the sky over ${place}`,
    save: 'Save image',
    send: 'Send image',
    downloadRequested:
      'PNG download requested. Check your browser downloads or Files app; this does not confirm a Photos save.',
    imageOpened: 'The PNG was opened for saving. Use your browser or system save action.',
    downloadError: 'The browser could not start the PNG save. Try again.',
    shareCompleted: 'The system share sheet finished. Delivery to another app is not confirmed.',
    shareError: 'Image sharing was not available. You can still save the PNG.',
    // On the image itself, in the sender's language.
    devicePlace: 'My location',
    illustration: 'Illustration',
    when: ({ date, time, zone }: { date: string; time: string; zone: string }) =>
      `${date} · ${time} · ${zone}`,
    subject: ({ name, direction, degrees }: { name: string; direction: string; degrees: number }) =>
      `Looking at ${name}, facing ${direction} ${f.number(degrees)}°`,
    facing: ({ direction, degrees }: { direction: string; degrees: number }) =>
      `Facing ${direction} ${f.number(degrees)}°`,
    moon: ({ phase, illumination, up }: { phase: string; illumination: number; up: boolean }) =>
      `Moon: ${phase}, ${f.number(illumination)}% lit${up ? '' : ', below the horizon'}`,
    conditions: ({ condition, cloud }: { condition: string; cloud: number }) =>
      `${condition}, ${f.number(cloud)}% cloud cover`,
    noWeather: 'No weather data for this moment',
    provenance: (provenance: MomentProvenance) => {
      switch (provenance.kind) {
        case 'source':
          return {
            current: 'Clouds based on the current model estimate for this area.',
            forecast: 'Clouds based on the forecast for this area.',
            recent: 'Clouds based on a recent weather model for this area.',
            historical: 'Clouds based on reanalysis for this area.',
          }[provenance.source];
        case 'custom':
          return 'Weather chosen by the sender, not measured.';
        case 'clear':
          return 'Clear-sky preview: the sender removed the clouds.';
        case 'none':
          return 'No weather data: a neutral sky.';
      }
    },
    method: ({ illustrated }: { illustrated: boolean }) =>
      'Positions calculated with Astronomy Engine; the horizon and cloud shapes are illustrative.' +
      (illustrated ? ' Drawn as an illustration, with the Moon and planets enlarged.' : ''),
    attribution: 'Weather: Open-Meteo (CC BY 4.0) · Star catalog: HYG (CC BY-SA 4.0)',
    /** Joins whole sentences into one paragraph. */
    sentences: (parts: string[]) => parts.join(' '),
  },
  moon: {
    moon: 'Realistic Moon',
    moonStyle: 'Moon',
    distance: 'Distance from observer',
    km: 'km',
    orientation: 'Moon orientation',
    observer: 'Observer view',
    northUp: 'Lunar north up',
    earthshine: 'Earthshine',
    background: 'Moon background',
    transparent: 'Transparent',
    dark: 'Dark',
    light: 'Light',
    resolution: 'PNG resolution',
    prepare: 'Prepare PNG',
    retry: 'Retry image',
    credit: 'NASA LROC lunar map · rendered for this sky moment',
  },
};

export type MomentMessages = typeof en;
export default en;
