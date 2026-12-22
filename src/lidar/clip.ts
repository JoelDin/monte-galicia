import type { BBox, MultiPolygon } from '../domain/types';
import { bboxOf, expandBBox, pointInMultiPolygon } from '../lib/geometry';

const OUT = 0;
const IN = 1;
const EDGE = 2;
const MAX_CELLS = 120_000;

/** Fast exact test for "inside the plot or closer than `buffer` metres to it". */
export class ClipArea {
  readonly bbox: BBox;
  private readonly segments: Float64Array;
  private readonly state: Uint8Array;
  private readonly cell: number;
  private readonly width: number;

  constructor(
    private readonly plot: MultiPolygon,
    private readonly buffer: number,
  ) {
    this.bbox = expandBBox(bboxOf(plot), buffer);
    const [x0, y0, x1, y1] = this.bbox;
    const list: number[] = [];
    for (const rings of plot) {
      for (const ring of rings) {
        for (let i = 1; i < ring.length; i++) list.push(...ring[i - 1], ...ring[i]);
      }
    }
    this.segments = Float64Array.from(list);
    this.cell = Math.max(2, Math.sqrt(((x1 - x0) * (y1 - y0)) / MAX_CELLS));
    this.width = Math.floor((x1 - x0) / this.cell) + 1;
    const height = Math.floor((y1 - y0) / this.cell) + 1;
    this.state = new Uint8Array(this.width * height);
    // Cells decided as a whole; only those near the limit need the exact test for each point.
    const reach = this.cell * Math.SQRT1_2;
    for (let r = 0; r < height; r++) {
      for (let c = 0; c < this.width; c++) {
        const x = x0 + (c + 0.5) * this.cell;
        const y = y0 + (r + 0.5) * this.cell;
        const d = this.distance(x, y);
        const inside = pointInMultiPolygon([x, y], plot);
        let state = EDGE;
        if (d <= buffer - reach || (inside && d > reach)) state = IN;
        else if (!inside && d > buffer + reach) state = OUT;
        this.state[r * this.width + c] = state;
      }
    }
  }

  contains(x: number, y: number): boolean {
    const [x0, y0, x1, y1] = this.bbox;
    if (!(x >= x0 && x <= x1 && y >= y0 && y <= y1)) return false;
    const c = Math.floor((x - x0) / this.cell);
    const r = Math.floor((y - y0) / this.cell);
    const state = this.state[r * this.width + c];
    if (state !== EDGE) return state === IN;
    return this.distance(x, y) <= this.buffer || pointInMultiPolygon([x, y], this.plot);
  }

  private distance(x: number, y: number): number {
    const s = this.segments;
    let best = Infinity;
    for (let i = 0; i < s.length; i += 4) {
      const dx = s[i + 2] - s[i];
      const dy = s[i + 3] - s[i + 1];
      const px = x - s[i];
      const py = y - s[i + 1];
      const l2 = dx * dx + dy * dy;
      const t = l2 > 0 ? Math.min(1, Math.max(0, (px * dx + py * dy) / l2)) : 0;
      const ex = px - t * dx;
      const ey = py - t * dy;
      const d2 = ex * ex + ey * ey;
      if (d2 < best) best = d2;
    }
    return Math.sqrt(best);
  }
}
