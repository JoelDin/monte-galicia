import proj4 from 'proj4';
import type { LonLat, XY } from '../domain/types';

export const EPSG_PLOT = 'EPSG:25829';

proj4.defs(
  'EPSG:25829',
  '+proj=utm +zone=29 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs +type=crs',
);
proj4.defs(
  'EPSG:25830',
  '+proj=utm +zone=30 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs +type=crs',
);

const toWgs = proj4('EPSG:25829', 'EPSG:4326');
const zone30 = proj4('EPSG:25830', 'EPSG:25829');

/** ETRS89 / UTM 29N to WGS84. Always [longitude, latitude]; proj4js ignores EPSG axis order. */
export function toLonLat([x, y]: XY): LonLat {
  const [lon, lat] = toWgs.forward([x, y]);
  return [lon, lat];
}

/** WGS84 [longitude, latitude] to ETRS89 / UTM 29N. */
export function fromLonLat([lon, lat]: LonLat): XY {
  const [x, y] = toWgs.inverse([lon, lat]);
  return [x, y];
}

/** UTM 30N to UTM 29N (IGN distributes some national products in zone 30). */
export function fromUtm30([x, y]: XY): XY {
  const [e, n] = zone30.forward([x, y]);
  return [e, n];
}

export function toUtm30([x, y]: XY): XY {
  const [e, n] = zone30.inverse([x, y]);
  return [e, n];
}

/** Rough limits of Galicia in EPSG:25829, used only to warn about points outside. */
export const GALICIA_BBOX = [470_000, 4_620_000, 692_000, 4_856_000] as const;

export function inGalicia([x, y]: XY): boolean {
  const [a, b, c, d] = GALICIA_BBOX;
  return x >= a && x <= c && y >= b && y <= d;
}
