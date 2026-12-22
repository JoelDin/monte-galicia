import { ServiceError } from '../../domain/errors';
import type { BBox, HeightClassGrid, MultiPolygon, VegetationStats } from '../../domain/types';
import { fetchBuffer, fetchJson, DAY } from '../../lib/http';
import { forEachCellInside } from './raster';

const SERVICE = 'https://ideg.xunta.gal/servizos/rest/services/Elevacions/AlturaObxectos_PNOA09_10/MapServer';
const SOURCE = 'xunta-alturas';
/** The renderer of the service depends on the scale: coarser than 1 m per pixel it returns a blank image. */
const CELL = 1;
const TILE = 1024;
const MAX_TILES = 16;
const NO_DATA = 255;

/** Classes and exact colours of the official legend. Heights are of any object: trees, scrub or buildings. */
export const HEIGHT_CLASSES: { from: number; to: number | null; color: string }[] = [
  { from: 0, to: 1, color: '#fdfdfd' },
  { from: 1, to: 5, color: '#fcf919' },
  { from: 5, to: 10, color: '#ff8e3d' },
  { from: 10, to: 15, color: '#ff0000' },
  { from: 15, to: 20, color: '#ff3dec' },
  { from: 20, to: 30, color: '#a80084' },
  { from: 30, to: 40, color: '#0db2ff' },
  { from: 40, to: 50, color: '#005ce6' },
  { from: 50, to: null, color: '#0000ff' },
];

const PALETTE = HEIGHT_CLASSES.map(({ color }) =>
  [1, 3, 5].map((i) => Number.parseInt(color.slice(i, i + 2), 16)),
);
/** Maximum RGB distance to accept a colour; the two closest classes are more than 90 apart. */
const TOLERANCE = 40;

/** RGBA pixels to class indexes. Transparent or unknown colours are "no data". */
export function decodeHeightClasses(rgba: ArrayLike<number>): Uint8Array {
  const out = new Uint8Array(rgba.length / 4);
  const known = new Map<number, number>();
  for (let i = 0; i < out.length; i++) {
    const [r, g, b, a] = [rgba[4 * i], rgba[4 * i + 1], rgba[4 * i + 2], rgba[4 * i + 3]];
    if (a < 128) {
      out[i] = NO_DATA;
      continue;
    }
    const key = (r << 16) | (g << 8) | b;
    let index = known.get(key);
    if (index === undefined) {
      index = NO_DATA;
      let best = TOLERANCE;
      PALETTE.forEach((p, k) => {
        const d = Math.hypot(p[0] - r, p[1] - g, p[2] - b);
        if (d <= best) [best, index] = [d, k];
      });
      known.set(key, index);
    }
    out[i] = index;
  }
  return out;
}

async function decodePng(body: ArrayBuffer): Promise<Uint8Array> {
  const image = await createImageBitmap(new Blob([body], { type: 'image/png' }), {
    colorSpaceConversion: 'none',
    premultiplyAlpha: 'none',
  });
  try {
    const ctx = new OffscreenCanvas(image.width, image.height).getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new ServiceError('bad-response', SOURCE, 'no 2D canvas');
    ctx.drawImage(image, 0, 0);
    return decodeHeightClasses(ctx.getImageData(0, 0, image.width, image.height).data);
  } finally {
    image.close();
  }
}

function validatePng(body: ArrayBuffer): void {
  const b = new Uint8Array(body, 0, Math.min(4, body.byteLength));
  if (b[0] !== 0x89 || b[1] !== 0x50 || b[2] !== 0x4e || b[3] !== 0x47) {
    throw new ServiceError('bad-response', SOURCE, 'the answer is not a PNG');
  }
}

/** The image paints "no data" and "<1 m" with the same white; only /identify tells them apart. */
async function hasData(x: number, y: number, signal?: AbortSignal): Promise<boolean> {
  const url =
    `${SERVICE}/identify?geometry=${x},${y}&geometryType=esriGeometryPoint&sr=25829&layers=all:0&tolerance=0` +
    `&mapExtent=${x - 100},${y - 100},${x + 100},${y + 100}&imageDisplay=200,200,96&returnGeometry=false&f=json`;
  const { data } = await fetchJson<{ results?: { attributes?: Record<string, string> }[] }>(url, {
    source: SOURCE,
    signal,
    ttlMs: 60 * DAY,
    validate: (body) => {
      if (!new TextDecoder().decode(body).includes('"results"'))
        throw new ServiceError('bad-response', SOURCE);
    },
  });
  const value = data.results?.[0]?.attributes?.['Pixel Value'];
  return value !== undefined && value !== 'NoData';
}

/**
 * Object height classes at 1 m. Above 16 requests (about 16 km²) it gives up with 'not-found' instead of hammering
 * the service. A completely blank area is checked at its centre, since blank also means "no data".
 */
export async function loadHeightClasses(bbox: BBox, signal?: AbortSignal): Promise<HeightClassGrid> {
  const west = Math.floor(bbox[0]);
  const north = Math.ceil(bbox[3]);
  const width = Math.max(1, Math.ceil(bbox[2]) - west);
  const height = Math.max(1, north - Math.floor(bbox[1]));
  const cols = Math.ceil(width / TILE);
  const rows = Math.ceil(height / TILE);
  if (cols * rows > MAX_TILES) {
    throw new ServiceError('not-found', SOURCE, `area too large: ${cols * rows} tiles`);
  }
  const data = new Uint8Array(width * height);
  const jobs = Array.from({ length: cols * rows }, async (_, i) => {
    const left = (i % cols) * TILE;
    const top = Math.floor(i / cols) * TILE;
    const w = Math.min(TILE, width - left);
    const h = Math.min(TILE, height - top);
    const box = [west + left, north - top - h, west + left + w, north - top];
    const url =
      `${SERVICE}/export?bbox=${box.join(',')}&bboxSR=25829&imageSR=25829&size=${w},${h}` +
      '&format=png&transparent=false&f=image';
    const r = await fetchBuffer(url, {
      source: SOURCE,
      signal,
      ttlMs: 60 * DAY,
      timeoutMs: 30_000,
      validate: validatePng,
    });
    const tile = await decodePng(r.data);
    if (tile.length !== w * h) throw new ServiceError('bad-response', SOURCE, 'unexpected image size');
    for (let y = 0; y < h; y++) data.set(tile.subarray(y * w, (y + 1) * w), (top + y) * width + left);
  });
  await Promise.all(jobs);
  if (data.every((c) => c === 0)) {
    const ok = await hasData(
      west + Math.floor(width / 2) + 0.5,
      north - Math.floor(height / 2) - 0.5,
      signal,
    );
    if (!ok) data.fill(NO_DATA);
  }
  return { x0: west + CELL / 2, y0: north - CELL / 2, cell: CELL, width, height, data };
}

/** Share of the plot per height class. The raster includes buildings, so this is "vegetation or objects". */
export function vegetationFromClasses(g: HeightClassGrid, plot: MultiPolygon): VegetationStats | null {
  const counts = new Float64Array(HEIGHT_CLASSES.length);
  let n = 0;
  forEachCellInside(g, plot, (c, r) => {
    const k = g.data[r * g.width + c];
    if (k === NO_DATA) return;
    counts[k]++;
    n++;
  });
  if (n === 0) return null;
  return {
    cover: 1 - counts[0] / n,
    threshold: HEIGHT_CLASSES[1].from,
    meanHeight: null,
    p95Height: null,
    maxHeight: null,
    classes: HEIGHT_CLASSES.map(({ from, to }, i) => ({ from, to, share: counts[i] / n })),
  };
}
