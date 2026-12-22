import { ServiceError } from '../domain/errors';
import type { BBox } from '../domain/types';
import { DAY, fetchBuffer } from '../lib/http';

const WMS = 'https://www.ign.es/wms-inspire/pnoa-ma';
/** The service answers 2048 px in about 5 s; larger images are requested as tiles. */
const MAX_TILE = 2048;
const MAX_IMAGE = 4096;
/** PNOA ground resolution: asking for more pixels only interpolates. */
const NATIVE_PIXEL = 0.25;

export interface OrthoTile {
  /** Position and size in the final image, pixels from the top-left corner. */
  x: number;
  y: number;
  width: number;
  height: number;
  bbox: BBox;
}

/** Image size for a bbox (same scale on both axes) and the WMS requests that compose it. */
export function planOrtho(
  bbox: BBox,
  maxSize: number,
): { width: number; height: number; tiles: OrthoTile[] } {
  const [x0, y0, x1, y1] = bbox;
  const w = x1 - x0;
  const h = y1 - y0;
  const longest = Math.max(w, h);
  const size = Math.max(64, Math.min(maxSize, MAX_IMAGE, Math.ceil(longest / NATIVE_PIXEL)));
  const width = Math.max(1, Math.round((w / longest) * size));
  const height = Math.max(1, Math.round((h / longest) * size));
  const nx = Math.ceil(width / MAX_TILE);
  const ny = Math.ceil(height / MAX_TILE);
  const tiles: OrthoTile[] = [];
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const left = Math.round((i * width) / nx);
      const right = Math.round(((i + 1) * width) / nx);
      const top = Math.round((j * height) / ny);
      const bottom = Math.round(((j + 1) * height) / ny);
      tiles.push({
        x: left,
        y: top,
        width: right - left,
        height: bottom - top,
        bbox: [
          x0 + (left / width) * w,
          y1 - (bottom / height) * h,
          x0 + (right / width) * w,
          y1 - (top / height) * h,
        ],
      });
    }
  }
  return { width, height, tiles };
}

export function orthoUrl(t: OrthoTile): string {
  const params = new URLSearchParams({
    service: 'WMS',
    version: '1.3.0',
    request: 'GetMap',
    layers: 'OI.OrthoimageCoverage',
    styles: '',
    crs: 'EPSG:25829',
    // EPSG:25829 is easting, northing also in WMS 1.3.0.
    bbox: t.bbox.map((v) => v.toFixed(3)).join(','),
    width: String(t.width),
    height: String(t.height),
    format: 'image/jpeg',
  });
  return `${WMS}?${params}`;
}

async function requestTile(t: OrthoTile, signal?: AbortSignal): Promise<ImageBitmap> {
  const { data } = await fetchBuffer(orthoUrl(t), {
    source: 'ign-pnoa',
    timeoutMs: 45_000,
    ttlMs: 30 * DAY,
    signal,
  });
  const head = new Uint8Array(data, 0, Math.min(2, data.byteLength));
  // WMS errors arrive as XML with status 200.
  if (head[0] !== 0xff || head[1] !== 0xd8) throw new ServiceError('bad-response', 'ign-pnoa');
  try {
    return await createImageBitmap(new Blob([data], { type: 'image/jpeg' }));
  } catch {
    throw new ServiceError('bad-response', 'ign-pnoa');
  }
}

/** The service sometimes fails for a while on one large image: the same place with half the detail still serves. */
export async function loadTile(t: OrthoTile, signal?: AbortSignal): Promise<ImageBitmap> {
  try {
    return await requestTile(t, signal);
  } catch (error) {
    if (signal?.aborted || t.width < 512 || t.height < 512) throw error;
    return requestTile({ ...t, width: Math.round(t.width / 2), height: Math.round(t.height / 2) }, signal);
  }
}

/** PNOA orthophoto covering exactly `bbox` (outer pixel edges). `maxSize` limits the longest side in pixels. */
export async function loadOrthophoto(
  bbox: BBox,
  maxSize: number,
  signal?: AbortSignal,
): Promise<{ image: ImageBitmap; bbox: BBox }> {
  const { width, height, tiles } = planOrtho(bbox, maxSize);
  const images = await Promise.all(tiles.map((t) => loadTile(t, signal)));
  if (images.length === 1) return { image: images[0], bbox };
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new ServiceError('bad-response', 'ign-pnoa');
  images.forEach((img, i) => {
    ctx.drawImage(img, tiles[i].x, tiles[i].y, tiles[i].width, tiles[i].height);
    img.close();
  });
  const image = await createImageBitmap(canvas);
  canvas.width = canvas.height = 0;
  return { image, bbox };
}
