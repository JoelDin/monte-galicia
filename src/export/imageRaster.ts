import { ServiceError } from '../domain/errors';
import type { BBox, SourceId } from '../domain/types';
import { DAY, fetchBuffer } from '../lib/http';

/** Official maps drawn under the plots. All of them are asked in EPSG:25829, so nothing is reprojected here. */
export type RasterId = 'ortho' | 'topo' | 'hillshade' | 'cadastre';

interface RasterService {
  source: SourceId;
  /** Metres per pixel below which the service only enlarges its pixels. */
  native: number;
  type: 'image/jpeg' | 'image/png';
  /** Pixels asked below the tile and thrown away: the Catastro stamps its name there, in every tile. */
  stamp: number;
  /** Colour under the transparent parts. */
  backdrop?: string;
  url: (bbox: string, width: number, height: number, resolution: number) => string;
}

const wms = (base: string, layers: string, styles: string, format: string) =>
  `${base}?service=WMS&version=1.3.0&request=GetMap&layers=${layers}&styles=${styles}&crs=EPSG:25829&format=${format}`;

/** Coarser than this the parcel numbers of the Catastro pile up into a smudge, metres per pixel. */
const NUMBERS_RESOLUTION = 0.9;

export const RASTERS: Record<RasterId, RasterService> = {
  // 'fondo' is the satellite image the IGN puts under the photograph: at sea there are squares without photo.
  ortho: {
    source: 'ign-pnoa',
    native: 0.25,
    type: 'image/jpeg',
    stamp: 0,
    url: (bbox, w, h) =>
      `${wms('https://www.ign.es/wms-inspire/pnoa-ma', 'fondo,OI.OrthoimageCoverage', ',', 'image/jpeg')}&bbox=${bbox}&width=${w}&height=${h}`,
  },
  topo: {
    source: 'ign-mtn',
    native: 0.5,
    type: 'image/jpeg',
    stamp: 0,
    url: (bbox, w, h) =>
      `${wms('https://www.ign.es/wms-inspire/mapa-raster', 'mtn_rasterizado', '', 'image/jpeg')}&bbox=${bbox}&width=${w}&height=${h}`,
  },
  // The same service as the hillshade of the interactive map. The flight ends at sea with ragged edges, which are
  // transparent in PNG and take the grey of the flat sea.
  hillshade: {
    source: 'xunta-sombreado',
    native: 0.5,
    type: 'image/png',
    stamp: 0,
    backdrop: '#9E9E9E',
    url: (bbox, w, h) =>
      'https://ideg.xunta.gal/servizos/rest/services/Elevacions/Sombreado_Mdt1_PNOA15_16/MapServer/export' +
      `?bbox=${bbox}&bboxSR=25829&imageSR=25829&size=${w},${h}&format=png8&transparent=true&f=image`,
  },
  cadastre: {
    source: 'catastro-wms',
    native: 0,
    type: 'image/png',
    stamp: 16,
    url: (bbox, w, h, resolution) => {
      const style = resolution > NUMBERS_RESOLUTION ? 'BoundariesOnly' : 'Default';
      const base = 'https://ovc.catastro.meh.es/cartografia/INSPIRE/spadgcwms.aspx';
      const layer = 'CP.CadastralParcel';
      return `${wms(base, layer, `${layer}.${style}`, 'image/png')}&transparent=true&bbox=${bbox}&width=${w}&height=${h}`;
    },
  },
};

/** The services accept 4000 to 4096 px, but answer much sooner with half of that. */
const MAX_TILE = 2048;
const MAX_IMAGE = 4096;

export interface RasterTile {
  /** Position and size in the whole raster, pixels from the top-left corner. */
  x: number;
  y: number;
  width: number;
  height: number;
  /** Outer pixel edges. */
  bbox: BBox;
}

/** Pixels worth asking for a map drawn at `width` x `height`, and the requests that compose them. */
export function planRaster(
  bbox: BBox,
  width: number,
  height: number,
  native: number,
): { width: number; height: number; tiles: RasterTile[] } {
  const [x0, y0, x1, y1] = bbox;
  const useful = native > 0 ? (x1 - x0) / native / width : 1;
  const factor = Math.min(1, useful, MAX_IMAGE / Math.max(width, height));
  const w = Math.max(16, Math.round(width * factor));
  const h = Math.max(16, Math.round(height * factor));
  const nx = Math.ceil(w / MAX_TILE);
  const ny = Math.ceil(h / MAX_TILE);
  const edges = (n: number, size: number) =>
    Array.from({ length: n + 1 }, (_, i) => Math.round((i * size) / n));
  const [xs, ys] = [edges(nx, w), edges(ny, h)];
  const east = (px: number) => x0 + (px / w) * (x1 - x0);
  const north = (px: number) => y1 - (px / h) * (y1 - y0);
  const tiles = ys.slice(1).flatMap((bottom, j) =>
    xs.slice(1).map((right, i): RasterTile => {
      const [left, top] = [xs[i], ys[j]];
      return {
        x: left,
        y: top,
        width: right - left,
        height: bottom - top,
        bbox: [east(left), north(bottom), east(right), north(top)],
      };
    }),
  );
  return { width: w, height: h, tiles };
}

/** WMS errors arrive as XML with status 200, and a size over the limit as a smaller image. */
function validateImage(source: SourceId, type: string, width: number, height: number) {
  return (body: ArrayBuffer): void => {
    const view = new DataView(body);
    const png = type === 'image/png';
    const known =
      view.byteLength > 24 && (png ? view.getUint32(0) === 0x89504e47 : view.getUint16(0) === 0xffd8);
    if (!known || (png && (view.getUint32(16) !== width || view.getUint32(20) !== height))) {
      throw new ServiceError('bad-response', source, `${source}: the answer is not the requested image`);
    }
  };
}

/** Flat colours the IGN serves where there is neither photograph nor satellite image, which only happens at sea. */
const NO_PHOTO = [
  [0, 0, 0],
  [32, 26, 38],
];
/** Colour of the photographed sea of Galicia, for when there is none beside the squares. */
const SEA = [38, 83, 114];
const BLOCK = 16;
/** The compression blurs the edges of the squares; beside them, anything darker than the sea belongs to them. */
const DARK = 64;

/** Paints as sea the flat squares without photograph, which are black next to the real sea. `data` is RGBA. */
export function fillMissingSea(data: Uint8ClampedArray, width: number, height: number): boolean {
  const missing = (x: number, y: number) => {
    const i = 4 * (y * width + x);
    return NO_PHOTO.some((c) => c.every((v, k) => Math.abs(data[i + k] - v) <= 4));
  };
  const columns = Math.ceil(width / BLOCK);
  const rows = Math.ceil(height / BLOCK);
  // Only whole blocks count: a shadow in the woods has black pixels, but never a flat square of them.
  const flat = new Uint8Array(columns * rows);
  let any = false;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < columns; c++) {
      const [right, bottom] = [Math.min(width, (c + 1) * BLOCK), Math.min(height, (r + 1) * BLOCK)];
      let whole = true;
      for (let y = r * BLOCK; y < bottom && whole; y++) {
        for (let x = c * BLOCK; x < right && whole; x++) whole = missing(x, y);
      }
      if (!whole) continue;
      flat[r * columns + c] = 1;
      any = true;
    }
  }
  if (!any) return false;
  const near = (c: number, r: number) => {
    for (let j = Math.max(0, r - 2); j <= Math.min(rows - 1, r + 2); j++) {
      for (let i = Math.max(0, c - 2); i <= Math.min(columns - 1, c + 2); i++)
        if (flat[j * columns + i]) return true;
    }
    return false;
  };
  const beside: number[] = [];
  const around = [0, 1, 2].map(() => new Uint32Array(256));
  let count = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < columns; c++) {
      if (!near(c, r)) continue;
      const [right, bottom] = [Math.min(width, (c + 1) * BLOCK), Math.min(height, (r + 1) * BLOCK)];
      for (let y = r * BLOCK; y < bottom; y++) {
        for (let x = c * BLOCK; x < right; x++) {
          const i = 4 * (y * width + x);
          if (Math.max(data[i], data[i + 1], data[i + 2]) < DARK) beside.push(i);
          else {
            count++;
            around.forEach((h, k) => h[data[i + k]]++);
          }
        }
      }
    }
  }
  // Median of the sea around: the satellite image that replaces the photograph at small scales is not so blue.
  const median = (histogram: Uint32Array) => {
    let sum = 0;
    return histogram.findIndex((n) => (sum += n) >= count / 2);
  };
  const sea = count >= BLOCK * BLOCK ? around.map(median) : SEA;
  for (const i of beside) data.set(sea, i);
  return true;
}

async function loadTile(id: RasterId, tile: RasterTile, signal?: AbortSignal): Promise<ImageBitmap> {
  const { source, stamp, type, url } = RASTERS[id];
  const resolution = (tile.bbox[2] - tile.bbox[0]) / tile.width;
  const [x0, y0, x1, y1] = tile.bbox;
  const height = tile.height + stamp;
  const box = [x0, y0 - stamp * ((y1 - y0) / tile.height), x1, y1].map((v) => v.toFixed(3)).join(',');
  const { data } = await fetchBuffer(url(box, tile.width, height, resolution), {
    source,
    signal,
    timeoutMs: 45_000,
    retries: 2,
    ttlMs: 30 * DAY,
    validate: validateImage(source, type, tile.width, height),
  });
  let image: ImageBitmap;
  try {
    image = await createImageBitmap(new Blob([data], { type }));
  } catch {
    throw new ServiceError('bad-response', source, `${source}: unreadable image`);
  }
  if (image.width !== tile.width || image.height !== height) {
    image.close();
    throw new ServiceError('bad-response', source, `${source}: unexpected image size`);
  }
  return image;
}

export class ImageError extends Error {
  /** The browser could not create or encode an image of this size. */
  readonly code = 'canvas';
  constructor() {
    super('The browser cannot create an image of this size');
    this.name = 'ImageError';
  }
}

export function createCanvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new ImageError();
  return [canvas, ctx];
}

/** Frees the pixels now; some browsers keep them until the next garbage collection and run out of memory. */
export function releaseCanvas(canvas: HTMLCanvasElement): void {
  canvas.width = canvas.height = 0;
}

/**
 * Map of `bbox` for a frame of `width` x `height` pixels. If a single tile fails the whole map fails: a sheet with
 * a hole would look finished. `tint` repaints every drawn pixel, for maps that are only lines.
 */
export async function loadRaster(
  id: RasterId,
  bbox: BBox,
  width: number,
  height: number,
  opts: { tint?: string; signal?: AbortSignal; onTile?: (done: number, total: number) => void } = {},
): Promise<HTMLCanvasElement> {
  const plan = planRaster(bbox, width, height, RASTERS[id].native);
  const [canvas, ctx] = createCanvas(plan.width, plan.height);
  const { backdrop } = RASTERS[id];
  if (backdrop) {
    ctx.fillStyle = backdrop;
    ctx.fillRect(0, 0, plan.width, plan.height);
  }
  let done = 0;
  try {
    await Promise.all(
      plan.tiles.map(async (tile) => {
        const image = await loadTile(id, tile, opts.signal);
        const { x, y, width: w, height: h } = tile;
        ctx.drawImage(image, 0, 0, w, h, x, y, w, h);
        image.close();
        opts.onTile?.(++done, plan.tiles.length);
      }),
    );
  } catch (e) {
    releaseCanvas(canvas);
    throw e;
  }
  if (id === 'ortho') {
    const pixels = ctx.getImageData(0, 0, plan.width, plan.height);
    if (fillMissingSea(pixels.data, plan.width, plan.height)) ctx.putImageData(pixels, 0, 0);
  }
  if (opts.tint) {
    ctx.globalCompositeOperation = 'source-in';
    ctx.fillStyle = opts.tint;
    ctx.fillRect(0, 0, plan.width, plan.height);
  }
  return canvas;
}
