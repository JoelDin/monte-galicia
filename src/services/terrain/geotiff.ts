import type { GeoTIFF, GeoTIFFImage, TypedArray } from 'geotiff';
import { ServiceError } from '../../domain/errors';
import type { SourceId } from '../../domain/types';

/** geotiff.js is large and only needed for terrain, so it stays out of the main bundle. */
export const loadGeotiff = () => import('geotiff');

/** Classic TIFF and BigTIFF, both byte orders. */
export function isTiff(b: Uint8Array): boolean {
  const little = b[0] === 0x49 && b[1] === 0x49 && (b[2] === 42 || b[2] === 43);
  const big = b[0] === 0x4d && b[1] === 0x4d && (b[3] === 42 || b[3] === 43);
  return little || big;
}

export function validateTiff(source: SourceId) {
  return (body: ArrayBuffer) => {
    if (!isTiff(new Uint8Array(body, 0, Math.min(4, body.byteLength)))) {
      throw new ServiceError('bad-response', source, `${source}: the answer is not a TIFF`);
    }
  };
}

export interface Raster {
  /** Outer corner (west, north) of the first cell. */
  west: number;
  north: number;
  cellX: number;
  cellY: number;
  width: number;
  height: number;
  data: TypedArray;
}

export function georeference(image: GeoTIFFImage): Omit<Raster, 'data'> {
  const [west, north] = image.getOrigin();
  const [rx, ry] = image.getResolution();
  if (!(rx > 0 && ry < 0)) throw new Error('raster is not north-up');
  return { west, north, cellX: rx, cellY: -ry, width: image.getWidth(), height: image.getHeight() };
}

export async function decodeRaster(body: ArrayBuffer, source: SourceId): Promise<Raster> {
  try {
    const { fromArrayBuffer } = await loadGeotiff();
    const tiff: GeoTIFF = await fromArrayBuffer(body);
    const image = await tiff.getImage();
    const data = await image.readRasters({ interleave: true, samples: [0] });
    return { ...georeference(image), data: data as TypedArray };
  } catch (e) {
    throw new ServiceError('bad-response', source, String(e));
  }
}
