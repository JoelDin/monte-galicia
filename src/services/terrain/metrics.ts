import type { Aspect, MultiPolygon, TerrainGrid, TerrainMetrics } from '../../domain/types';
import { bboxOf, multiPolygonArea } from '../../lib/geometry';
import { bilinear, forEachCellInside, type GridShape } from './raster';

const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const;
/** Below this slope (percent) the aspect is noise. */
const FLAT = 2;
/** Tiny plots hold few cells: sample them finer so the outline is well represented. */
const MIN_SAMPLES = 400;
const MAX_SPLIT = 8;

/** Horn (1981) gradient of every cell, as [dz/dx east, dz/dy north]. */
function hornGradient(g: TerrainGrid): [Float32Array, Float32Array] {
  const { data, width, height, cell } = g;
  const gx = new Float32Array(data.length).fill(NaN);
  const gy = new Float32Array(data.length).fill(NaN);
  const raw = (c: number, r: number) =>
    c < 0 || r < 0 || c >= width || r >= height ? NaN : data[r * width + c];
  for (let r = 0; r < height; r++) {
    for (let c = 0; c < width; c++) {
      const z = raw(c, r);
      if (Number.isNaN(z)) continue;
      // Missing neighbours are extrapolated through the centre, which keeps planes exact at the edges.
      const at = (dc: number, dr: number): number => {
        const v = raw(c + dc, r + dr);
        if (!Number.isNaN(v)) return v;
        const w = raw(c - dc, r - dr);
        if (!Number.isNaN(w)) return 2 * z - w;
        return dc !== 0 && dr !== 0 ? at(dc, 0) + at(0, dr) - z : z;
      };
      const nw = at(-1, -1);
      const ne = at(1, -1);
      const sw = at(-1, 1);
      const se = at(1, 1);
      const i = r * width + c;
      gx[i] = (ne + 2 * at(1, 0) + se - nw - 2 * at(-1, 0) - sw) / (8 * cell);
      gy[i] = (nw + 2 * at(0, -1) + ne - sw - 2 * at(0, 1) - se) / (8 * cell);
    }
  }
  return [gx, gy];
}

/** Part of the grid around the plot, so a large grid does not cost time on cells that are not used. */
function crop(g: TerrainGrid, plot: MultiPolygon): TerrainGrid {
  const [x0, y0, x1, y1] = bboxOf(plot);
  const c0 = Math.max(0, Math.floor((x0 - g.x0) / g.cell) - 2);
  const c1 = Math.min(g.width - 1, Math.ceil((x1 - g.x0) / g.cell) + 2);
  const r0 = Math.max(0, Math.floor((g.y0 - y1) / g.cell) - 2);
  const r1 = Math.min(g.height - 1, Math.ceil((g.y0 - y0) / g.cell) + 2);
  const width = Math.max(0, c1 - c0 + 1);
  const height = Math.max(0, r1 - r0 + 1);
  const data = new Float32Array(width * height);
  for (let r = 0; r < height; r++) {
    const from = (r0 + r) * g.width + c0;
    data.set(g.data.subarray(from, from + width), r * width);
  }
  return { ...g, x0: g.x0 + c0 * g.cell, y0: g.y0 - r0 * g.cell, width, height, data };
}

/**
 * Elevation, slope and aspect of the samples inside the plot. Slope uses Horn's method at the cell size of the grid,
 * so a coarser grid gives gentler slopes. Null if the grid has no data inside the plot.
 */
export function terrainMetrics(grid: TerrainGrid, plot: MultiPolygon): TerrainMetrics | null {
  const g = crop(grid, plot);
  if (g.width === 0 || g.height === 0) return null;
  const [gx, gy] = hornGradient(g);

  let split = 1;
  let shape: GridShape = g;
  let total = 0;
  for (; ; split *= 2) {
    const cell = g.cell / split;
    // Sub-cells share the outline of the original cells.
    const shift = (g.cell - cell) / 2;
    shape = {
      x0: g.x0 - shift,
      y0: g.y0 + shift,
      cell,
      width: g.width * split,
      height: g.height * split,
    };
    total = 0;
    forEachCellInside(shape, plot, () => total++);
    if (total >= MIN_SAMPLES || split >= MAX_SPLIT) break;
  }

  // The part of the plot outside the grid also counts as not covered.
  const [px0, py0, px1, py1] = bboxOf(plot);
  const half = grid.cell / 2;
  const enclosed =
    px0 >= grid.x0 - half &&
    py1 <= grid.y0 + half &&
    px1 <= grid.x0 + (grid.width - 0.5) * grid.cell &&
    py0 >= grid.y0 - (grid.height - 0.5) * grid.cell;
  const wanted = enclosed ? total : Math.max(total, multiPolygonArea(plot) / shape.cell ** 2);
  let n = 0;
  let min = Infinity;
  let max = -Infinity;
  let sum = 0;
  let slopeSum = 0;
  let slopeMax = 0;
  const counts = new Float64Array(9);
  forEachCellInside(shape, plot, (c, r) => {
    const col = (shape.x0 + c * shape.cell - g.x0) / g.cell;
    const row = (g.y0 - (shape.y0 - r * shape.cell)) / g.cell;
    const z = bilinear(g.data, g.width, g.height, col, row);
    if (Number.isNaN(z)) return;
    const dx = bilinear(gx, g.width, g.height, col, row);
    const dy = bilinear(gy, g.width, g.height, col, row);
    const slope = Math.hypot(dx, dy) * 100;
    n++;
    sum += z;
    min = Math.min(min, z);
    max = Math.max(max, z);
    slopeSum += slope;
    slopeMax = Math.max(slopeMax, slope);
    if (slope < FLAT) counts[8]++;
    else {
      // Direction the slope faces: downhill, clockwise from north.
      const azimuth = (Math.atan2(-dx, -dy) * 180) / Math.PI;
      counts[Math.round((azimuth + 360) / 45) % 8]++;
    }
  });
  if (n === 0) return null;

  const aspectShares = { flat: counts[8] / n } as Record<Aspect, number>;
  let dominantAspect: Aspect = 'flat';
  let best = 0;
  COMPASS.forEach((a, i) => {
    aspectShares[a] = counts[i] / n;
    if (counts[i] > best) {
      best = counts[i];
      dominantAspect = a;
    }
  });
  if (counts[8] > best) dominantAspect = 'flat';

  const slopeMean = slopeSum / n;
  return {
    min,
    mean: sum / n,
    max,
    slopeMean,
    slopeMax,
    slopeMeanDegrees: (Math.atan(slopeMean / 100) * 180) / Math.PI,
    dominantAspect,
    aspectShares,
    coverage: Math.min(1, n / wanted),
    cell: grid.cell,
  };
}
