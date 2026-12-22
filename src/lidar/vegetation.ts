import type { MultiPolygon, PointCloud, VegetationStats } from '../domain/types';
import { bboxOf, pointInMultiPolygon } from '../lib/geometry';
import { HEIGHT_CLASSES } from '../services/terrain/heights';
import { gridOver } from '../services/terrain/raster';

const CELL = 2;
/** Canopy threshold, metres. */
const CANOPY = 2;
/** Higher returns are birds, power lines or errors. */
const MAX_HEIGHT = 60;
const VEGETATION = new Set([3, 4, 5]);

/**
 * Method: the plot is divided into 2 m cells and each one takes the highest vegetation return (classes 3, 4 and 5;
 * also class 1 when the file has no vegetation classes) above the ground.
 * - cover: cells higher than 2 m / cells with any return, counting only returns inside the plot.
 * - mean, p95 and maximum height: over the canopy cells, i.e. heights of the canopy surface, not of all returns.
 * - classes: share of the cells with data in each height class.
 * Null if no return with a known height falls inside the plot.
 */
export function vegetationFromCloud(c: PointCloud, plot: MultiPolygon): VegetationStats | null {
  const classified = c.classes.some((k) => VEGETATION.has(k));
  const bbox = bboxOf(plot);
  const g = gridOver(bbox, CELL);
  const top = new Float32Array(g.width * g.height).fill(-1);
  for (let i = 0; i < c.count; i++) {
    const h = c.heights[i];
    if (Number.isNaN(h) || h > MAX_HEIGHT) continue;
    const x = c.positions[3 * i] + c.origin[0];
    const y = c.positions[3 * i + 1] + c.origin[1];
    if (x < bbox[0] || x > bbox[2] || y < bbox[1] || y > bbox[3]) continue;
    const cell = Math.round((g.y0 - y) / CELL) * g.width + Math.round((x - g.x0) / CELL);
    const k = c.classes[i];
    const height = VEGETATION.has(k) || (!classified && k === 1) ? Math.max(0, h) : 0;
    // The polygon test is the expensive part: skip it when the point would not change the cell.
    if (height <= top[cell] || !pointInMultiPolygon([x, y], plot)) continue;
    top[cell] = height;
  }
  const data = top.filter((h) => h >= 0);
  if (data.length === 0) return null;
  const canopy = data.filter((h) => h > CANOPY).sort();
  const n = canopy.length;
  const quantile = (q: number) => {
    const at = q * (n - 1);
    const i = Math.floor(at);
    return canopy[i] + (at - i) * (canopy[Math.min(n - 1, i + 1)] - canopy[i]);
  };
  return {
    cover: n / data.length,
    threshold: CANOPY,
    meanHeight: n ? canopy.reduce((s, h) => s + h, 0) / n : null,
    p95Height: n ? quantile(0.95) : null,
    maxHeight: n ? canopy[n - 1] : null,
    classes: HEIGHT_CLASSES.map(({ from, to }) => ({
      from,
      to,
      share:
        data.filter((h) => (h > from || (from === 0 && h === 0)) && (to === null || h <= to)).length /
        data.length,
    })),
  };
}
