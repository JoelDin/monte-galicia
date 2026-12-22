import type { MultiPolygon, ProfilePoint, TerrainGrid, XY } from '../../domain/types';
import { ringArea } from '../../lib/geometry';
import { bilinear } from './raster';

/** Bilinear elevation; NaN outside the grid or where the model has no data. */
export function sampleElevation(g: TerrainGrid, p: XY): number {
  return bilinear(g.data, g.width, g.height, (p[0] - g.x0) / g.cell, (g.y0 - p[1]) / g.cell);
}

/** Elevation every `step` metres (default: one cell) along the line, both ends included. NaN `z` marks a gap. */
export function elevationProfile(g: TerrainGrid, line: XY[], step = g.cell): ProfilePoint[] {
  const out: ProfilePoint[] = [];
  const add = (d: number, xy: XY) => out.push({ d, z: sampleElevation(g, xy), xy });
  let start = 0;
  let next = 0;
  for (let i = 1; i < line.length; i++) {
    const [ax, ay] = line[i - 1];
    const [bx, by] = line[i];
    const length = Math.hypot(bx - ax, by - ay);
    if (length === 0) continue;
    for (; next < start + length - 1e-9; next += step) {
      const t = (next - start) / length;
      add(next, [ax + (bx - ax) * t, ay + (by - ay) * t]);
    }
    start += length;
  }
  const end = line.at(-1);
  if (end) add(start, end);
  return out;
}

function convexHull(points: XY[]): XY[] {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (list: XY[]) => {
    const h: XY[] = [];
    for (const p of list) {
      while (h.length > 1) {
        const a = h[h.length - 2];
        const b = h[h.length - 1];
        if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 0) break;
        h.pop();
      }
      h.push(p);
    }
    return h.slice(0, -1);
  };
  return [...half(sorted), ...half(sorted.reverse())];
}

/** The two farthest vertices of the largest part, from west to east. */
export function longestProfileLine(plot: MultiPolygon): [XY, XY] {
  let ring: XY[] = [];
  let area = -1;
  for (const rings of plot) {
    const a = ringArea(rings[0]);
    if (a > area) [ring, area] = [rings[0], a];
  }
  const hull = convexHull(ring);
  let best: [XY, XY] = [ring[0], ring[0]];
  let longest = -1;
  for (let i = 0; i < hull.length; i++) {
    for (let j = i + 1; j < hull.length; j++) {
      const d = Math.hypot(hull[i][0] - hull[j][0], hull[i][1] - hull[j][1]);
      if (d > longest) [best, longest] = [[hull[i], hull[j]], d];
    }
  }
  return best[0][0] <= best[1][0] ? best : [best[1], best[0]];
}
