import type { LocationInfo } from '../types';

export function isDeviceLocation(place: LocationInfo): boolean {
  return place.source === 'device' || place.id === 'device-location';
}

const OWN_ID = 'coordinates:';
const SHARED_ID = 'shared-coordinates:';

/**
 * A device position that arrived in a link. It stays as private as any device position (rounded when
 * shared, kept out of recent places and star maps) but is the sender's, not this visitor's.
 */
export function isSharedDeviceLocation(place: LocationInfo): boolean {
  return isDeviceLocation(place) && place.id.startsWith(SHARED_ID);
}

/** Marks a link's device position as the sender's. The id carries it, so a saved place keeps it. */
export function receivedLocation(place: LocationInfo): LocationInfo {
  return isDeviceLocation(place) ? normalizeLocation({ ...place, id: SHARED_ID, source: 'device' }) : place;
}

/** Migrate legacy device IDs while retaining their privacy classification. */
export function normalizeLocation(place: LocationInfo): LocationInfo {
  return isDeviceLocation(place)
    ? {
        ...place,
        id: `${isSharedDeviceLocation(place) ? SHARED_ID : OWN_ID}${place.latitude},${place.longitude},${place.elevation}`,
        source: 'device',
      }
    : place;
}

export const PRESETS: LocationInfo[] = [
  {
    id: 'new-york',
    name: 'New York',
    country: 'United States',
    latitude: 40.7128,
    longitude: -74.006,
    elevation: 10,
    timezone: 'America/New_York',
  },
  {
    id: 'beijing',
    name: 'Beijing',
    country: 'China',
    latitude: 39.9042,
    longitude: 116.4074,
    elevation: 44,
    timezone: 'Asia/Shanghai',
  },
  {
    id: 'tokyo',
    name: 'Tokyo',
    country: 'Japan',
    latitude: 35.6762,
    longitude: 139.6503,
    elevation: 40,
    timezone: 'Asia/Tokyo',
  },
  {
    id: 'london',
    name: 'London',
    country: 'United Kingdom',
    latitude: 51.5072,
    longitude: -0.1276,
    elevation: 11,
    timezone: 'Europe/London',
  },
  {
    id: 'reykjavik',
    name: 'Reykjavík',
    country: 'Iceland',
    latitude: 64.1466,
    longitude: -21.9426,
    elevation: 61,
    timezone: 'Atlantic/Reykjavik',
  },
  {
    id: 'sydney',
    name: 'Sydney',
    country: 'Australia',
    latitude: -33.8688,
    longitude: 151.2093,
    elevation: 58,
    timezone: 'Australia/Sydney',
  },
  {
    id: 'cairo',
    name: 'Cairo',
    country: 'Egypt',
    latitude: 30.0444,
    longitude: 31.2357,
    elevation: 23,
    timezone: 'Africa/Cairo',
  },
  {
    id: 'antarctica',
    name: 'McMurdo Station',
    country: 'Antarctica',
    latitude: -77.8419,
    longitude: 166.6863,
    elevation: 24,
    timezone: 'Antarctica/McMurdo',
  },
];
