import { ServiceError } from '../../domain/errors';
import type { BBox, TerrainGrid } from '../../domain/types';
import { toUtm30 } from '../../lib/crs';
import { DAY, fetchBuffer } from '../../lib/http';
import { decodeRaster, validateTiff } from './geotiff';
import { bilinear, latticeTransform, transformBBox, type GridShape } from './raster';
import { resolveZeros } from './sea';

const XUNTA =
  'https://ideg.xunta.gal/servizos/rest/services/Elevacions/Mdt2_PNOA09_10/ImageServer/exportImage';
const XUNTA_CELL = 2;
const XUNTA_EXTENT: BBox = [473_996, 4_626_898, 687_326, 4_850_342];
/** Largest side accepted by the service (maxImageHeight). */
const XUNTA_MAX_SIDE = 4100;

const IGN = 'https://servicios.idee.es/wcs-inspire/mdt';
const IGN_CELL = 5;

const DEFAULT_MAX_CELLS = 1_200_000;
const TTL = 60 * DAY;

/**
 * Smallest grid whose outer cell centres enclose the bbox. `origin` is a native cell centre and the step is a whole
 * number of native cells, so every centre of the grid is also a centre of the source model.
 */
export function planGrid(
  bbox: BBox,
  native: number,
  origin: number,
  maxCells: number,
  maxSide = 1e9,
): GridShape {
  for (let k = 1; ; k++) {
    const cell = native * k;
    const x0 = Math.floor((bbox[0] - origin) / native) * native + origin;
    const y0 = Math.ceil((bbox[3] - origin) / native) * native + origin;
    const width = Math.max(2, Math.ceil((bbox[2] - x0) / cell) + 1);
    const height = Math.max(2, Math.ceil((y0 - bbox[1]) / cell) + 1);
    if (width * height <= Math.max(4, maxCells) && Math.max(width, height) <= maxSide) {
      return { x0, y0, cell, width, height };
    }
  }
}

function validShare(data: Float32Array): number {
  let n = 0;
  for (const v of data) if (!Number.isNaN(v)) n++;
  return n / data.length;
}

async function loadXunta(bbox: BBox, maxCells: number, signal?: AbortSignal): Promise<TerrainGrid> {
  const source = 'xunta-mdt2';
  const [ex0, ey0, ex1, ey1] = XUNTA_EXTENT;
  if (bbox[0] > ex1 || bbox[2] < ex0 || bbox[1] > ey1 || bbox[3] < ey0) {
    throw new ServiceError('not-found', source);
  }
  // Native cell edges are at even coordinates, so centres are at odd ones.
  const g = planGrid(bbox, XUNTA_CELL, 1, maxCells, XUNTA_MAX_SIDE);
  const half = g.cell / 2;
  const box = [g.x0 - half, g.y0 + half - g.height * g.cell, g.x0 - half + g.width * g.cell, g.y0 + half];
  const url =
    `${XUNTA}?bbox=${box.join(',')}&bboxSR=25829&imageSR=25829&size=${g.width},${g.height}` +
    '&format=tiff&pixelType=F32&interpolation=RSP_NearestNeighbor&f=image';
  const r = await fetchBuffer(url, {
    source,
    signal,
    ttlMs: TTL,
    timeoutMs: 45_000,
    validate: validateTiff(source),
  });
  const raster = await decodeRaster(r.data, source);
  const aligned =
    raster.width === g.width &&
    raster.height === g.height &&
    Math.abs(raster.west - box[0]) < 0.01 &&
    Math.abs(raster.north - box[3]) < 0.01 &&
    Math.abs(raster.cellX - g.cell) < 1e-6 &&
    Math.abs(raster.cellY - g.cell) < 1e-6;
  if (!aligned) throw new ServiceError('bad-response', source, 'unexpected raster geometry');
  const data = Float32Array.from(raster.data, (v) => (v > -100 && v < 2500 ? v : NaN));
  resolveZeros(data, g);
  return { ...g, data, source, date: '2009/2010', nativeCell: XUNTA_CELL, stale: r.stale };
}

export async function loadIgn(bbox: BBox, maxCells: number, signal?: AbortSignal): Promise<TerrainGrid> {
  const source = 'ign-mdt5';
  const g = planGrid(bbox, IGN_CELL, IGN_CELL / 2, maxCells);
  const covered: BBox = [g.x0, g.y0 - (g.height - 1) * g.cell, g.x0 + (g.width - 1) * g.cell, g.y0];
  // Asked in its own zone (30): the reprojection of the server is nearest-neighbour onto uneven pixels.
  const b = transformBBox(toUtm30, covered);
  const lo = (v: number) => Math.floor((v - 2 * g.cell) / IGN_CELL) * IGN_CELL - 2.5;
  const hi = (v: number) => Math.ceil((v + 2 * g.cell) / IGN_CELL) * IGN_CELL + 2.5;
  const [x0, y0, x1, y1] = [lo(b[0]), lo(b[1]), hi(b[2]), hi(b[3])];
  const k = g.cell / IGN_CELL;
  const size =
    k > 1 ? `&scaleSize=x(${Math.round((x1 - x0) / g.cell)}),y(${Math.round((y1 - y0) / g.cell)})` : '';
  const url =
    `${IGN}?service=WCS&version=2.0.1&request=GetCoverage&coverageId=Elevacion25830_5` +
    `&subset=x(${x0},${x1})&subset=y(${y0},${y1})${size}&format=image/tiff`;
  const r = await fetchBuffer(url, {
    source,
    signal,
    ttlMs: TTL,
    timeoutMs: 45_000,
    validate: validateTiff(source),
  });
  const raster = await decodeRaster(r.data, source);
  const values = Float32Array.from(raster.data, (v) => (v > -100 && v < 4000 ? v : NaN));
  resolveZeros(values, raster);
  const toZone30 = latticeTransform(toUtm30, covered);
  const data = new Float32Array(g.width * g.height);
  for (let row = 0; row < g.height; row++) {
    for (let col = 0; col < g.width; col++) {
      const [x, y] = toZone30(g.x0 + col * g.cell, g.y0 - row * g.cell);
      data[row * g.width + col] = bilinear(
        values,
        raster.width,
        raster.height,
        (x - raster.west) / raster.cellX - 0.5,
        (raster.north - y) / raster.cellY - 0.5,
      );
    }
  }
  // The service does not publish the flight date of each area.
  return { ...g, data, source, date: null, nativeCell: IGN_CELL, stale: r.stale };
}

/**
 * Elevation grid whose cell centres enclose `bbox`. Xunta 2 m model; the IGN 5 m one replaces it when the service
 * fails or has data for less than half of the area (and the IGN has more).
 */
export async function loadTerrain(
  bbox: BBox,
  signal?: AbortSignal,
  opts: { maxCells?: number } = {},
): Promise<TerrainGrid> {
  const maxCells = opts.maxCells ?? DEFAULT_MAX_CELLS;
  let first: TerrainGrid | null = null;
  let failure: unknown = null;
  try {
    first = await loadXunta(bbox, maxCells, signal);
    if (validShare(first.data) >= 0.5) return first;
  } catch (e) {
    if (signal?.aborted) throw e;
    failure = e;
  }
  let second: TerrainGrid | null = null;
  try {
    second = await loadIgn(bbox, maxCells, signal);
  } catch (e) {
    if (signal?.aborted || !first) throw e;
  }
  const a = first ? validShare(first.data) : 0;
  const b = second ? validShare(second.data) : 0;
  if (second && b > a) return second;
  if (first && a > 0) return first;
  throw failure instanceof ServiceError && failure.code !== 'not-found'
    ? failure
    : new ServiceError('not-found', 'ign-mdt5', 'no elevation data in this area');
}
