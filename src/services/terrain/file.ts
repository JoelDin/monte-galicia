import type { GeoTIFFImage, TypedArray } from 'geotiff';
import { LidarError } from '../../domain/errors';
import type { BBox, TerrainGrid } from '../../domain/types';
import { toUtm30 } from '../../lib/crs';
import { inferZone, zoneFromEpsg, zoneFromWkt, type DeclaredZone, type Zone } from '../../lidar/crs';
import { georeference, isTiff, loadGeotiff } from './geotiff';
import { bilinear, latticeTransform, transformBBox } from './raster';

/** 0.5 m data grows fast: above this the grid averages blocks of cells. */
const MAX_CELLS = 2_000_000;
/** Below this share the file is taken as belonging to another place. */
const MIN_COVERAGE = 0.1;

function declaredZone(image: GeoTIFFImage): DeclaredZone {
  const keys = image.getGeoKeys();
  const code = Number(keys?.ProjectedCSTypeGeoKey);
  if (code > 0 && code !== 32767) return zoneFromEpsg(code);
  const text = [keys?.GTCitationGeoKey, keys?.PCSCitationGeoKey].filter(Boolean).join(' ');
  const named = text ? zoneFromWkt(`PROJCS["${text}"]`) : null;
  if (named && named !== 'other') return named;
  return Number(keys?.GTModelTypeGeoKey) === 2 ? 'other' : null;
}

interface Window {
  /** Centre of the first cell. */
  x0: number;
  y0: number;
  cell: number;
  width: number;
  height: number;
  data: Float32Array;
}

/** Reads the part of the raster that covers `area`, averaging blocks of `k` by `k` cells. */
async function readWindow(image: GeoTIFFImage, area: BBox, maxCells: number): Promise<Window | null> {
  const g = georeference(image);
  const c0 = Math.max(0, Math.floor((area[0] - g.west) / g.cellX) - 1);
  const c1 = Math.min(g.width, Math.ceil((area[2] - g.west) / g.cellX) + 1);
  const r0 = Math.max(0, Math.floor((g.north - area[3]) / g.cellY) - 1);
  const r1 = Math.min(g.height, Math.ceil((g.north - area[1]) / g.cellY) + 1);
  if (c1 - c0 < 2 || r1 - r0 < 2) return null;
  const k = Math.max(1, Math.ceil(Math.sqrt(((c1 - c0) * (r1 - r0)) / maxCells)));
  const width = Math.floor((c1 - c0) / k);
  const height = Math.floor((r1 - r0) / k);
  if (width < 2 || height < 2) return null;
  const data = new Float32Array(width * height);
  const noData = image.getGDALNoData();
  const strip = Math.max(1, Math.floor(1024 / k));
  for (let row = 0; row < height; row += strip) {
    const rows = Math.min(strip, height - row);
    const window = [c0, r0 + row * k, c0 + width * k, r0 + (row + rows) * k];
    const raw = (await image.readRasters({ window, samples: [0], interleave: true })) as TypedArray;
    const w = width * k;
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < width; x++) {
        let sum = 0;
        let n = 0;
        for (let j = 0; j < k; j++) {
          for (let i = 0; i < k; i++) {
            const v = raw[(y * k + j) * w + x * k + i];
            if (v === noData || !(v > -100 && v < 4000)) continue;
            sum += v;
            n++;
          }
        }
        data[(row + y) * width + x] = n ? sum / n : NaN;
      }
    }
  }
  return {
    x0: g.west + (c0 + k / 2) * g.cellX,
    y0: g.north - (r0 + k / 2) * g.cellY,
    cell: g.cellX * k,
    width,
    height,
    data,
  };
}

/**
 * Elevation grid of `bbox` from a GeoTIFF chosen by the user (made for the CNIG 0.5 m model, zone 29 or 30). Reads
 * only the blocks it needs. Parts of the bbox outside the file are NaN: `terrainMetrics().coverage` tells how much
 * of the plot is covered.
 */
export async function readTerrainFile(file: File, bbox: BBox): Promise<TerrainGrid> {
  if (!isTiff(new Uint8Array(await file.slice(0, 4).arrayBuffer()))) {
    throw new LidarError('unsupported-format', 'not a TIFF');
  }
  const { fromBlob } = await loadGeotiff();
  try {
    const image = await (await fromBlob(file)).getImage();
    const g = georeference(image);
    const extent: BBox = [g.west, g.north - g.height * g.cellY, g.west + g.width * g.cellX, g.north];
    const declared = declaredZone(image);
    if (declared === 'other') throw new LidarError('unsupported-crs');
    const zone: Zone | null = declared ?? inferZone(extent, bbox);
    if (!zone) throw new LidarError('outside-plot');

    const square = Math.abs(g.cellX - g.cellY) < 1e-6 * g.cellX;
    if (!square) throw new LidarError('unsupported-format', 'cells are not square');
    const area = zone === 29 ? bbox : transformBBox(toUtm30, bbox);
    const w = await readWindow(image, area, MAX_CELLS);
    if (!w) throw new LidarError('outside-plot');

    // Zone 29 keeps the exact values of the file; zone 30 has to be resampled because its grid is rotated.
    const step = w.cell;
    const phaseX = zone === 29 ? w.x0 : 0;
    const phaseY = zone === 29 ? w.y0 : 0;
    const x0 = phaseX + Math.floor((bbox[0] - phaseX) / step) * step;
    const y0 = phaseY + Math.ceil((bbox[3] - phaseY) / step) * step;
    const width = Math.max(2, Math.ceil((bbox[2] - x0) / step) + 1);
    const height = Math.max(2, Math.ceil((y0 - bbox[1]) / step) + 1);
    const convert = zone === 29 ? null : latticeTransform(toUtm30, bbox);
    const data = new Float32Array(width * height);
    let valid = 0;
    for (let row = 0; row < height; row++) {
      for (let col = 0; col < width; col++) {
        const x = x0 + col * step;
        const y = y0 - row * step;
        let v: number;
        if (convert) {
          const [e, n] = convert(x, y);
          v = bilinear(w.data, w.width, w.height, (e - w.x0) / step, (w.y0 - n) / step);
        } else {
          const c = Math.round((x - w.x0) / step);
          const r = Math.round((w.y0 - y) / step);
          v = c < 0 || r < 0 || c >= w.width || r >= w.height ? NaN : w.data[r * w.width + c];
        }
        data[row * width + col] = v;
        if (!Number.isNaN(v)) valid++;
      }
    }
    if (valid < MIN_COVERAGE * data.length) throw new LidarError('outside-plot');
    return {
      x0,
      y0,
      cell: step,
      width,
      height,
      data,
      source: 'lidar-local',
      date: null,
      nativeCell: g.cellX,
    };
  } catch (e) {
    if (e instanceof LidarError) throw e;
    throw new LidarError('corrupt', String(e));
  }
}
