import { parseGpsString } from './photoForensics';

export interface GeoLatLng {
  lat: number;
  lng: number;
}

export const BHOPAL_CITY_CENTER: GeoLatLng = {
  lat: 23.2156,
  lng: 77.4305,
};

export const WARD_CENTROID_COORDS: Record<string, GeoLatLng> = {
  'W-01': { lat: 23.2718, lng: 77.3338 },
  'W-04': { lat: 23.2356, lng: 77.4018 },
  'W-08': { lat: 23.2044, lng: 77.4258 },
  'W-09': { lat: 23.2286, lng: 77.4366 },
  'W-10': { lat: 23.1765, lng: 77.4192 },
  'W-12': { lat: 23.2156, lng: 77.4305 },
  'W-14': { lat: 23.2298, lng: 77.4561 },
  'W-16': { lat: 23.1755, lng: 77.4608 },
};

export function resolveWardCoordinates(wardCodeOrLabel: string): GeoLatLng {
  const direct = WARD_CENTROID_COORDS[wardCodeOrLabel];
  if (direct) return direct;

  const match = wardCodeOrLabel.match(/(?:W-|Ward\s*)0*(\d{1,2})/i);
  if (match) {
    const padded = `W-${match[1].padStart(2, '0')}`;
    if (WARD_CENTROID_COORDS[padded]) {
      return WARD_CENTROID_COORDS[padded];
    }
  }
  return BHOPAL_CITY_CENTER;
}

export function resolveClusterCoordinates(
  gpsCoords: string,
  wardLabel: string
): GeoLatLng {
  const parsed = parseGpsString(gpsCoords);
  if (parsed) return parsed;
  return resolveWardCoordinates(wardLabel);
}
