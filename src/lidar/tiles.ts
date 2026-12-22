import { ServiceError } from '../domain/errors';
import { SOURCES } from '../domain/sources';
import type { BBox, LidarTile, MultiPolygon } from '../domain/types';
import { bboxOf } from '../lib/geometry';
import { DAY, fetchJson } from '../lib/http';
import { crossings } from '../services/terrain/raster';

/** Index of the 2015-2016 LiDAR of the Xunta, in tiles of 2 by 2 km. */
const INDEX = 'https://ideg.xunta.gal/servizos/rest/services/Cendes/Mallas/MapServer/69/query';
const DOWNLOADS = 'https://descargas.xunta.es/';
const KM = 1000;

/** True if the plot shares some area with the box, not just the bounding boxes. */
export function plotTouchesBox(plot: MultiPolygon, [x0, y0, x1, y1]: BBox): boolean {
  // The vertical extent of each piece inside the box includes a vertex, an edge crossing a side, or a corner.
  const ys = new Set<number>();
  const e = 1e-6;
  const addY = (y: number) => {
    for (const v of [y - e, y + e]) if (v > y0 && v < y1) ys.add(v);
  };
  addY(y0 + 2 * e);
  addY(y1 - 2 * e);
  for (const rings of plot) {
    for (const ring of rings) {
      for (let i = 1; i < ring.length; i++) {
        const [ax, ay] = ring[i - 1];
        const [bx, by] = ring[i];
        addY(ay);
        for (const side of [x0, x1]) {
          if (ax > side !== bx > side) addY(ay + ((side - ax) / (bx - ax)) * (by - ay));
        }
      }
    }
  }
  for (const y of ys) {
    const xs = crossings(plot, y);
    for (let i = 0; i + 1 < xs.length; i += 2) if (xs[i] < x1 && xs[i + 1] > x0) return true;
  }
  return false;
}

/**
 * Tiles of the CNIG 3rd coverage, computed from the plot: 1 by 1 km, named with the kilometres of the upper-left
 * corner. The download centre has no index service, so the exact file name could not be checked; the user has to
 * look for these coordinates on the product page.
 */
export function cnigTiles(plot: MultiPolygon): LidarTile[] {
  const [x0, y0, x1, y1] = bboxOf(plot);
  const out: LidarTile[] = [];
  for (let n = Math.ceil(y1 / KM); (n - 1) * KM < y1 && n * KM > y0; n--) {
    for (let e = Math.floor(x0 / KM); e * KM < x1; e++) {
      const bbox: BBox = [e * KM, (n - 1) * KM, (e + 1) * KM, n * KM];
      if (!plotTouchesBox(plot, bbox)) continue;
      out.push({
        name: `${e}-${n}`,
        bbox,
        source: 'cnig-lidar',
        date: '2024/2026',
        url: SOURCES['cnig-lidar'].url,
        sizeHint: null,
      });
    }
  }
  return out;
}

interface IndexAnswer {
  features?: {
    attributes: { HOJA: string; ARQUIVO_CENDES: string; PERMALINK: string };
    geometry?: { rings: [number, number][][] };
  }[];
}

export async function xuntaTiles(plot: MultiPolygon, signal?: AbortSignal): Promise<LidarTile[]> {
  const source = 'xunta-lidar';
  const query = new URLSearchParams({
    geometry: bboxOf(plot).join(','),
    geometryType: 'esriGeometryEnvelope',
    inSR: '25829',
    outSR: '25829',
    spatialRel: 'esriSpatialRelIntersects',
    outFields: 'HOJA,ARQUIVO_CENDES,PERMALINK',
    returnGeometry: 'true',
    f: 'json',
  });
  const { data } = await fetchJson<IndexAnswer>(`${INDEX}?${query}`, {
    source,
    signal,
    ttlMs: 30 * DAY,
    validate: (body) => {
      if (!new TextDecoder().decode(body).includes('"features"'))
        throw new ServiceError('bad-response', source);
    },
  });
  if (!Array.isArray(data.features)) throw new ServiceError('bad-response', source);
  return data.features.flatMap(({ attributes: a, geometry }): LidarTile[] => {
    if (!geometry || !a.PERMALINK) return [];
    const bbox = bboxOf([geometry.rings]);
    if (!plotTouchesBox(plot, bbox)) return [];
    return [
      {
        name: a.ARQUIVO_CENDES || a.HOJA,
        bbox,
        source,
        date: '2015/2016',
        url: DOWNLOADS + encodeURIComponent(a.PERMALINK),
        sizeHint: '~170 MB',
      },
    ];
  });
}

/** Tiles that cover the plot: Xunta 2015-2016 (direct links) and CNIG 3rd coverage (only names, see `cnigTiles`). */
export async function findLidarTiles(plot: MultiPolygon, signal?: AbortSignal): Promise<LidarTile[]> {
  return [...(await xuntaTiles(plot, signal)), ...cnigTiles(plot)];
}
