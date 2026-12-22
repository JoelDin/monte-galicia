import type { XY } from '../domain/types';
import { toLonLat } from '../lib/crs';

const COMPASS = [
  'N',
  'NNE',
  'NE',
  'ENE',
  'E',
  'ESE',
  'SE',
  'SSE',
  'S',
  'SSW',
  'SW',
  'WSW',
  'W',
  'WNW',
  'NW',
  'NNW',
] as const;
export type CompassPoint = (typeof COMPASS)[number];

/** "43.676797, -7.548539": latitude first, always with decimal points. */
export function formatDecimal(p: XY): string {
  const [lon, lat] = toLonLat(p);
  return `${lat.toFixed(6)}, ${lon.toFixed(6)}`;
}

/** Works in integer hundredths of a second so that 59.999″ carries into the minutes and degrees. */
export function degreesToDms(value: number, positive: string, negative: string): string {
  const total = Math.round(Math.abs(value) * 360_000);
  const degrees = Math.floor(total / 360_000);
  const minutes = Math.floor((total % 360_000) / 6000);
  const seconds = ((total % 6000) / 100).toFixed(2).padStart(5, '0');
  return `${degrees}° ${String(minutes).padStart(2, '0')}′ ${seconds}″ ${value < 0 ? negative : positive}`;
}

/** 43° 40′ 36.47″ N, 7° 32′ 54.74″ W */
export function formatDms(p: XY): string {
  const [lon, lat] = toLonLat(p);
  return `${degreesToDms(lat, 'N', 'S')}, ${degreesToDms(lon, 'E', 'W')}`;
}

export interface UtmParts {
  /** Zone and latitude band; all of Galicia is in band T (40° to 48° N). */
  zone: '29T';
  epsg: 25829;
  easting: string;
  northing: string;
}

export function utmParts([x, y]: XY): UtmParts {
  return { zone: '29T', epsg: 25829, easting: x.toFixed(2), northing: y.toFixed(2) };
}

/** "617000.00, 4837000.00" (easting, northing) in EPSG:25829. */
export function formatUtm(p: XY): string {
  const { easting, northing } = utmParts(p);
  return `${easting}, ${northing}`;
}

/** Nearest of the 16 compass points; accepts any angle in degrees. */
export function compassPoint(bearing: number): CompassPoint {
  const index = ((Math.round(bearing / 22.5) % 16) + 16) % 16;
  return COMPASS[index]!;
}
