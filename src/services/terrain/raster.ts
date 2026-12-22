import type { BBox, MultiPolygon, XY } from '../../domain/types';

/** Regular north-up raster; `x0`,`y0` are the centre of the north-west cell. */
export interface GridShape {
  x0: number;
  y0: number;
  cell: number;
  width: number;
  height: number;
}

/**
 * Sorted x positions where the horizontal line at `y` crosses the rings. Consecutive pairs are the inside spans
 * (even-odd rule, so holes and separate parts need no special case).
 */
export function crossings(plot: MultiPolygon, y: number): number[] {
  const xs: number[] = [];
  for (const rings of plot) {
    for (const ring of rings) {
      for (let i = 1; i < ring.length; i++) {
        const [ax, ay] = ring[i - 1];
        const [bx, by] = ring[i];
        if (ay > y !== by > y) xs.push(ax + ((y - ay) / (by - ay)) * (bx - ax));
      }
    }
  }
  return xs.sort((a, b) => a - b);
}

/** Calls `visit` for every cell whose centre is inside the plot. */
export function forEachCellInside(
  g: GridShape,
  plot: MultiPolygon,
  visit: (col: number, row: number) => void,
): void {
  for (let row = 0; row < g.height; row++) {
    const xs = crossings(plot, g.y0 - row * g.cell);
    for (let i = 0; i + 1 < xs.length; i += 2) {
      const from = Math.max(0, Math.ceil((xs[i] - g.x0) / g.cell));
      const to = Math.min(g.width - 1, Math.ceil((xs[i + 1] - g.x0) / g.cell) - 1);
      for (let col = from; col <= to; col++) visit(col, row);
    }
  }
}

/** Grid with cell centres at multiples of `cell` that covers the plot. */
export function gridOver(bbox: BBox, cell: number): GridShape {
  const x0 = Math.floor(bbox[0] / cell) * cell + cell / 2;
  const y0 = Math.ceil(bbox[3] / cell) * cell - cell / 2;
  return {
    x0,
    y0,
    cell,
    width: Math.max(1, Math.ceil((bbox[2] - x0) / cell + 0.5)),
    height: Math.max(1, Math.ceil((y0 - bbox[1]) / cell + 0.5)),
  };
}

/**
 * Bilinear value at fractional column/row; NaN outside. Cells without data are left out (the rest are reweighted)
 * as long as the nearest cell has data.
 */
export function bilinear(
  data: ArrayLike<number>,
  width: number,
  height: number,
  col: number,
  row: number,
): number {
  const eps = 1e-6;
  if (!(col >= -eps && row >= -eps && col <= width - 1 + eps && row <= height - 1 + eps)) return NaN;
  const c = Math.min(Math.max(col, 0), width - 1);
  const r = Math.min(Math.max(row, 0), height - 1);
  const c0 = Math.min(Math.floor(c), Math.max(0, width - 2));
  const r0 = Math.min(Math.floor(r), Math.max(0, height - 2));
  const fc = c - c0;
  const fr = r - r0;
  let sum = 0;
  let weight = 0;
  let nearest = 0;
  let nearestValid = false;
  for (let j = 0; j < 2; j++) {
    for (let i = 0; i < 2; i++) {
      const w = (i ? fc : 1 - fc) * (j ? fr : 1 - fr);
      if (w <= 0) continue;
      const v = data[(r0 + j) * width + c0 + i];
      const valid = !Number.isNaN(v);
      if (w > nearest) {
        nearest = w;
        nearestValid = valid;
      }
      if (valid) {
        sum += w * v;
        weight += w;
      }
    }
  }
  return nearestValid ? sum / weight : NaN;
}

/**
 * Fast version of a smooth coordinate transform inside `bbox`: exact on a 100 m lattice, bilinear in between.
 * Between UTM zones 29 and 30 the interpolation error stays under 1 mm.
 */
export function latticeTransform(fn: (p: XY) => XY, bbox: BBox, step = 100): (x: number, y: number) => XY {
  const nx = Math.ceil((bbox[2] - bbox[0]) / step) + 2;
  const ny = Math.ceil((bbox[3] - bbox[1]) / step) + 2;
  const ex = new Float64Array(nx * ny);
  const ey = new Float64Array(nx * ny);
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const p = fn([bbox[0] + i * step, bbox[1] + j * step]);
      ex[j * nx + i] = p[0];
      ey[j * nx + i] = p[1];
    }
  }
  return (x, y) => {
    const u = (x - bbox[0]) / step;
    const v = (y - bbox[1]) / step;
    const i = Math.min(Math.max(Math.floor(u), 0), nx - 2);
    const j = Math.min(Math.max(Math.floor(v), 0), ny - 2);
    const s = u - i;
    const t = v - j;
    const k = j * nx + i;
    const mix = (a: Float64Array) =>
      (a[k] * (1 - s) + a[k + 1] * s) * (1 - t) + (a[k + nx] * (1 - s) + a[k + nx + 1] * s) * t;
    return [mix(ex), mix(ey)];
  };
}

/** Bounding box of a transformed box, following its edges (they are curves in the other zone). */
export function transformBBox(fn: (p: XY) => XY, b: BBox): BBox {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  const n = 8;
  for (let i = 0; i <= n; i++) {
    const x = b[0] + ((b[2] - b[0]) * i) / n;
    const y = b[1] + ((b[3] - b[1]) * i) / n;
    for (const p of [fn([x, b[1]]), fn([x, b[3]]), fn([b[0], y]), fn([b[2], y])]) {
      x0 = Math.min(x0, p[0]);
      y0 = Math.min(y0, p[1]);
      x1 = Math.max(x1, p[0]);
      y1 = Math.max(y1, p[1]);
    }
  }
  return [x0, y0, x1, y1];
}
