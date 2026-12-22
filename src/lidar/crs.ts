import type { BBox } from '../domain/types';
import { toUtm30 } from '../lib/crs';
import { transformBBox } from '../services/terrain/raster';

export type Zone = 29 | 30;
/** Zone found in the metadata; 'other' = declared but not usable here; null = nothing declared. */
export type DeclaredZone = Zone | 'other' | null;

/**
 * ETRS89 and WGS 84 / UTM north. Both datums differ by less than a metre in Spain. ED50 (230xx) is off by about
 * 200 m, so it is rejected instead of being drawn in the wrong place.
 */
const EPSG_ZONES: Record<number, Zone> = {
  25829: 29,
  25830: 30,
  3041: 29,
  3042: 30,
  32629: 29,
  32630: 30,
};

export function zoneFromEpsg(code: number): DeclaredZone {
  return EPSG_ZONES[code] ?? 'other';
}

/** Zone from a free text such as "ETRS89 / UTM zone 30N". */
function zoneFromName(name: string): DeclaredZone {
  const m = /UTM[\s_/-]*(?:zone|huso|h)?[\s_/-]*(\d{1,2})\s*([NS])?/i.exec(name);
  if (!m) return null;
  if (/ED[\s_]?50|European[\s_]Datum[\s_]1950|ED_1950/i.test(name) || m[2]?.toUpperCase() === 'S')
    return 'other';
  const zone = Number(m[1]);
  return zone === 29 || zone === 30 ? zone : 'other';
}

/** Works without an EPSG code at the root: the regional PNOA files of 2020 only carry the name. */
export function zoneFromWkt(wkt: string): DeclaredZone {
  const start = wkt.search(/PROJ(CS|CRS)\s*\[/i);
  if (start < 0) return /GEOG(CS|CRS)|GEODCRS/i.test(wkt) ? 'other' : null;
  // Drop the vertical part of compound systems.
  const vertical = wkt.slice(start).search(/VERT(_CS|CS|CRS)\s*\[/i);
  const text = vertical > 0 ? wkt.slice(start, start + vertical) : wkt.slice(start);
  if (/European[\s_]Datum[\s_]1950|"ED50/i.test(text)) return 'other';
  const named = zoneFromName(/\[\s*"([^"]*)"/.exec(text)?.[1] ?? '');
  if (named) return named;
  const code = [...text.matchAll(/(?:AUTHORITY|ID)\s*\[\s*"EPSG"\s*,\s*"?(\d+)"?\s*\]/gi)]
    .map((m) => EPSG_ZONES[Number(m[1])])
    .find((z) => z);
  if (code) return code;
  const meridian = /(?:central_meridian|Longitude of natural origin)"\s*,\s*(-?[\d.]+)/i.exec(text);
  const transverse = /Transverse[\s_]Mercator/i.test(text);
  if (transverse && meridian && Number(meridian[1]) === -9) return 29;
  if (transverse && meridian && Number(meridian[1]) === -3) return 30;
  return 'other';
}

/** GeoTIFF keys as stored in LAS record 34735, with the text of record 34737. */
export function zoneFromGeoKeys(keys: Uint16Array, ascii: string): DeclaredZone {
  let model = 0;
  let projected = 0;
  let citation = '';
  for (let i = 4; i + 3 < keys.length; i += 4) {
    const [id, location, count, value] = keys.subarray(i, i + 4);
    if (id === 1024 && location === 0) model = value;
    if (id === 3072 && location === 0) projected = value;
    if ((id === 1026 || id === 3073) && location === 34737)
      citation += ascii.slice(value, value + count) + ' ';
  }
  if (projected > 0 && projected !== 32767) return zoneFromEpsg(projected);
  const named = zoneFromName(citation);
  if (named) return named;
  return model === 2 ? 'other' : null;
}

const overlaps = (a: BBox, b: BBox) => a[0] <= b[2] && b[0] <= a[2] && a[1] <= b[3] && b[1] <= a[3];

/** For files without a declared system: the zone in which the data falls on the area; null if in none. */
export function inferZone(data: BBox, area: BBox): Zone | null {
  if (overlaps(data, area)) return 29;
  return overlaps(data, transformBBox(toUtm30, area)) ? 30 : null;
}
