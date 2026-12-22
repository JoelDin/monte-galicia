import type { BBox, TerrainGrid } from '../domain/types';
import { sampleElevation } from '../services/terrain/grid';
import { bilinear } from '../services/terrain/raster';

const MAX_CELLS = 4_000_000;
/** Gaps are filled from coarser averages up to 2^6 = 64 cells wide (dense canopy, buildings, water). */
const LEVELS = 6;

/** Fills NaN cells from an average pyramid, in place. */
export function fillGaps(data: Float32Array, width: number, height: number, levels = LEVELS): void {
  if (levels === 0 || (width < 2 && height < 2) || !data.some(Number.isNaN)) return;
  const w = Math.ceil(width / 2);
  const h = Math.ceil(height / 2);
  const coarse = new Float32Array(w * h);
  for (let r = 0; r < h; r++) {
    for (let c = 0; c < w; c++) {
      let sum = 0;
      let n = 0;
      for (let j = 2 * r; j < Math.min(height, 2 * r + 2); j++) {
        for (let i = 2 * c; i < Math.min(width, 2 * c + 2); i++) {
          const v = data[j * width + i];
          if (!Number.isNaN(v)) {
            sum += v;
            n++;
          }
        }
      }
      coarse[r * w + c] = n ? sum / n : NaN;
    }
  }
  fillGaps(coarse, w, h, levels - 1);
  for (let r = 0; r < height; r++) {
    for (let c = 0; c < width; c++) {
      if (!Number.isNaN(data[r * width + c])) continue;
      const cc = Math.min(w - 1, Math.max(0, (c - 0.5) / 2));
      const cr = Math.min(h - 1, Math.max(0, (r - 0.5) / 2));
      data[r * width + c] = bilinear(coarse, w, h, cc, cr);
    }
  }
}

/** Ground surface built from the ground returns (class 2) of the point cloud itself. */
export class GroundModel {
  private readonly cell: number;
  private readonly width: number;
  private readonly height: number;
  private readonly mean: Float32Array;
  private readonly count: Uint16Array;
  private readonly x0: number;
  private readonly y0: number;
  /** Elevation subtracted from every cell before filling gaps. */
  private base: Float32Array | null = null;
  private points = 0;

  constructor(
    bbox: BBox,
    private readonly terrain: TerrainGrid | null,
  ) {
    const w = bbox[2] - bbox[0];
    const h = bbox[3] - bbox[1];
    this.cell = Math.max(1, Math.ceil(Math.sqrt((w * h) / MAX_CELLS)));
    this.width = Math.ceil(w / this.cell) + 1;
    this.height = Math.ceil(h / this.cell) + 1;
    this.x0 = bbox[0];
    this.y0 = bbox[3];
    this.mean = new Float32Array(this.width * this.height);
    this.count = new Uint16Array(this.width * this.height);
  }

  add(x: number, y: number, z: number): void {
    // Cell centres sit on the lattice points, so the nearest one is a rounding.
    const c = Math.round((x - this.x0) / this.cell);
    const r = Math.round((this.y0 - y) / this.cell);
    const i = r * this.width + c;
    const n = Math.min(65_535, this.count[i] + 1);
    this.count[i] = n;
    this.mean[i] += (z - this.mean[i]) / n;
    this.points++;
  }

  /**
   * To be called once after the last `add`. When a terrain model covers the area, gaps are filled on the difference
   * with it, which is smooth even on steep slopes; otherwise directly on the elevations.
   */
  finish(): void {
    const { mean, count, width, height, terrain } = this;
    for (let i = 0; i < mean.length; i++) if (count[i] === 0) mean[i] = NaN;
    if (terrain) {
      const base = new Float32Array(mean.length);
      let missing = 0;
      for (let r = 0; r < height; r++) {
        for (let c = 0; c < width; c++) {
          const z = sampleElevation(terrain, [this.x0 + c * this.cell, this.y0 - r * this.cell]);
          base[r * width + c] = z;
          if (Number.isNaN(z)) missing++;
        }
      }
      if (missing < 0.01 * base.length) {
        fillGaps(base, width, height);
        this.base = base;
        for (let i = 0; i < mean.length; i++) mean[i] -= base[i];
      }
    }
    if (this.points > 0) fillGaps(mean, width, height);
  }

  /** Ground elevation; the terrain model where there are no ground returns nearby; NaN if there is neither. */
  at(x: number, y: number): number {
    const c = (x - this.x0) / this.cell;
    const r = (this.y0 - y) / this.cell;
    const z = bilinear(this.mean, this.width, this.height, c, r);
    if (!Number.isNaN(z)) return this.base ? z + bilinear(this.base, this.width, this.height, c, r) : z;
    return this.terrain ? sampleElevation(this.terrain, [x, y]) : NaN;
  }
}
