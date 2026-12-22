import type { BBox, TerrainGrid, XY } from '../domain/types';

export interface SurfaceOptions {
  /** Mesh vertices above which grid lines are skipped. */
  maxVertices?: number;
  /** Area kept at full resolution while the budget allows it. */
  focus?: BBox | null;
}

export interface MeshArrays {
  /** World xyz relative to the origin: east, up, -north. */
  positions: Float32Array;
  normals: Float32Array;
  indices: Uint32Array;
}

export interface WallArrays {
  positions: Float32Array;
  normals: Float32Array;
  /** Terrain height above each wall vertex, relative to the origin. */
  tops: Float32Array;
  indices: Uint32Array;
}

const DEFAULT_MAX_VERTICES = 600_000;

/** Indices of the grid lines kept: every `inner` cells within [lo, hi] and every `outer` elsewhere. */
export function pickLines(n: number, lo: number, hi: number, inner: number, outer: number): Int32Array {
  const lines: number[] = [];
  let i = 0;
  while (i < n - 1) {
    lines.push(i);
    if (i < lo) i = Math.min(i + outer, lo);
    else if (i < hi) i = Math.min(i + inner, hi);
    else i += outer;
  }
  lines.push(n - 1);
  return Int32Array.from(lines);
}

/** The cell is split by its NW-SE diagonal (true) or by the NE-SW one (false). */
function splitsNwSe(nw: number, ne: number, sw: number, se: number): boolean {
  if (Number.isNaN(nw) || Number.isNaN(se)) return false;
  if (Number.isNaN(ne) || Number.isNaN(sw)) return true;
  return Math.abs(nw - se) <= Math.abs(ne - sw);
}

/**
 * The triangulated terrain exactly as it is rendered. Everything placed on the ground (boundary,
 * markers, camera) samples these triangles, not the source grid, so nothing sinks or floats.
 */
export class TerrainSurface {
  readonly cols: Int32Array;
  readonly rows: Int32Array;
  /** Mesh cell that contains each source column / row interval. */
  private readonly colCell: Int32Array;
  private readonly rowCell: Int32Array;
  readonly min: number;
  readonly max: number;
  /** Extent of the vertices, i.e. half a cell inside the raster edge. */
  readonly bbox: BBox;

  constructor(
    readonly grid: TerrainGrid,
    options: SurfaceOptions = {},
  ) {
    const { width: w, height: h, x0, y0, cell } = grid;
    [this.cols, this.rows] = chooseLines(grid, options);
    this.colCell = cellLookup(this.cols, w);
    this.rowCell = cellLookup(this.rows, h);
    this.bbox = [x0, y0 - (h - 1) * cell, x0 + (w - 1) * cell, y0];
    let min = Infinity;
    let max = -Infinity;
    for (const z of grid.data) {
      if (z < min) min = z;
      if (z > max) max = z;
    }
    this.min = min;
    this.max = max;
  }

  get empty(): boolean {
    return !(this.min <= this.max) || this.cols.length < 2 || this.rows.length < 2;
  }

  private z(i: number, j: number): number {
    return this.grid.data[this.rows[j] * this.grid.width + this.cols[i]];
  }

  /** Orthometric elevation of the rendered surface; NaN outside or in holes. */
  elevationAt([x, y]: XY): number {
    const { x0, y0, cell, width, height } = this.grid;
    const c = (x - x0) / cell;
    const r = (y0 - y) / cell;
    const eps = 1e-6;
    if (!(c >= -eps && r >= -eps && c <= width - 1 + eps && r <= height - 1 + eps)) return NaN;
    return this.interpolate(c, r);
  }

  private interpolate(c: number, r: number): number {
    const { width, height } = this.grid;
    const i = this.colCell[Math.max(0, Math.min(width - 2, Math.floor(c)))];
    const j = this.rowCell[Math.max(0, Math.min(height - 2, Math.floor(r)))];
    const u = clamp01((c - this.cols[i]) / (this.cols[i + 1] - this.cols[i]));
    const v = clamp01((r - this.rows[j]) / (this.rows[j + 1] - this.rows[j]));
    const nw = this.z(i, j);
    const ne = this.z(i + 1, j);
    const sw = this.z(i, j + 1);
    const se = this.z(i + 1, j + 1);
    if (splitsNwSe(nw, ne, sw, se)) {
      return u >= v ? nw + (ne - nw) * u + (se - ne) * v : nw + (sw - nw) * v + (se - sw) * u;
    }
    return u + v <= 1 ? nw + (ne - nw) * u + (sw - nw) * v : se + (sw - se) * (1 - u) + (ne - se) * (1 - v);
  }

  /**
   * Drapes a polyline: adds a vertex wherever it crosses a triangle edge, so every piece lies on a
   * single triangle. Returns x, y, elevation triplets (NaN elevation outside the terrain).
   */
  drape(line: readonly XY[]): Float64Array {
    const { x0, y0, cell } = this.grid;
    const out: number[] = [];
    const push = (x: number, y: number) => out.push(x, y, this.elevationAt([x, y]));
    for (let k = 0; k + 1 < line.length; k++) {
      const [ax, ay] = line[k];
      const [bx, by] = line[k + 1];
      const c0 = (ax - x0) / cell;
      const r0 = (y0 - ay) / cell;
      const dc = (bx - ax) / cell;
      const dr = (ay - by) / cell;
      const ts = [0, ...crossings(this.cols, c0, dc), ...crossings(this.rows, r0, dr), 1].sort(
        (p, q) => p - q,
      );
      push(ax, ay);
      for (let m = 0; m + 1 < ts.length; m++) {
        if (m > 0 && ts[m] - ts[m - 1] > 1e-9) push(ax + (bx - ax) * ts[m], ay + (by - ay) * ts[m]);
        const t = this.diagonalCrossing(c0, r0, dc, dr, ts[m], ts[m + 1]);
        if (t !== null) push(ax + (bx - ax) * t, ay + (by - ay) * t);
      }
    }
    const last = line[line.length - 1];
    push(last[0], last[1]);
    return Float64Array.from(out);
  }

  /** Parameter where the piece [t0, t1], contained in one cell, crosses the diagonal of that cell. */
  private diagonalCrossing(
    c0: number,
    r0: number,
    dc: number,
    dr: number,
    t0: number,
    t1: number,
  ): number | null {
    const { width, height } = this.grid;
    const mid = (t0 + t1) / 2;
    const c = c0 + dc * mid;
    const r = r0 + dr * mid;
    if (c < 0 || r < 0 || c > width - 1 || r > height - 1) return null;
    const i = this.colCell[Math.min(width - 2, Math.floor(c))];
    const j = this.rowCell[Math.min(height - 2, Math.floor(r))];
    const nwSe = splitsNwSe(this.z(i, j), this.z(i + 1, j), this.z(i, j + 1), this.z(i + 1, j + 1));
    const side = (t: number) => {
      const u = (c0 + dc * t - this.cols[i]) / (this.cols[i + 1] - this.cols[i]);
      const v = (r0 + dr * t - this.rows[j]) / (this.rows[j + 1] - this.rows[j]);
      return nwSe ? u - v : u + v - 1;
    };
    const s0 = side(t0);
    const s1 = side(t1);
    if (s0 * s1 >= 0) return null;
    const t = t0 + ((t1 - t0) * s0) / (s0 - s1);
    return t - t0 > 1e-9 && t1 - t > 1e-9 ? t : null;
  }

  buildMesh(origin: readonly [number, number, number]): MeshArrays {
    const { grid, cols, rows } = this;
    const nx = cols.length;
    const ny = rows.length;
    const positions = new Float32Array(nx * ny * 3);
    const normals = new Float32Array(nx * ny * 3);
    const { data, width: w, height: h, cell } = grid;
    for (let j = 0, p = 0; j < ny; j++) {
      const r = rows[j];
      for (let i = 0; i < nx; i++, p += 3) {
        const c = cols[i];
        const at = r * w + c;
        const z = data[at];
        positions[p] = grid.x0 + c * cell - origin[0];
        // Vertices without data are never indexed; a finite value keeps bounding boxes valid.
        positions[p + 1] = Number.isNaN(z) ? 0 : z - origin[2];
        positions[p + 2] = origin[1] - (grid.y0 - r * cell);
        const west = c > 0 ? data[at - 1] : NaN;
        const east = c < w - 1 ? data[at + 1] : NaN;
        const north = r > 0 ? data[at - w] : NaN;
        const south = r < h - 1 ? data[at + w] : NaN;
        const sx = slope(west, z, east) / cell;
        const sz = slope(north, z, south) / cell;
        const len = Math.hypot(sx, 1, sz);
        normals[p] = -sx / len;
        normals[p + 1] = 1 / len;
        normals[p + 2] = -sz / len;
      }
    }
    const indices = new Uint32Array((nx - 1) * (ny - 1) * 6);
    let n = 0;
    for (let j = 0; j < ny - 1; j++) {
      for (let i = 0; i < nx - 1; i++) {
        const nw = this.z(i, j);
        const ne = this.z(i + 1, j);
        const sw = this.z(i, j + 1);
        const se = this.z(i + 1, j + 1);
        const a = j * nx + i;
        const b = a + 1;
        const c = a + nx;
        const d = c + 1;
        const add = (p: number, q: number, r: number, zs: number) => {
          if (Number.isNaN(zs)) return;
          indices[n++] = p;
          indices[n++] = q;
          indices[n++] = r;
        };
        if (splitsNwSe(nw, ne, sw, se)) {
          add(a, d, b, nw + se + ne);
          add(a, c, d, nw + sw + se);
        } else {
          add(a, c, b, nw + sw + ne);
          add(b, c, d, ne + sw + se);
        }
      }
    }
    return { positions, normals, indices: indices.slice(0, n) };
  }

  /** Vertical walls under every free edge of the mesh (outer border and holes), down to `bottom`. */
  buildWalls(origin: readonly [number, number, number], bottom: number): WallArrays {
    const nx = this.cols.length;
    const ny = this.rows.length;
    const positions: number[] = [];
    const normals: number[] = [];
    const tops: number[] = [];
    const indices: number[] = [];
    const { x0, y0, cell } = this.grid;
    const wall = (i0: number, j0: number, i1: number, j1: number, nxw: number, nzw: number) => {
      const base = positions.length / 3;
      for (const [i, j] of [
        [i0, j0],
        [i1, j1],
      ]) {
        const x = x0 + this.cols[i] * cell - origin[0];
        const zw = origin[1] - (y0 - this.rows[j] * cell);
        const top = this.z(i, j) - origin[2];
        positions.push(x, top, zw, x, bottom, zw);
        normals.push(nxw, 0, nzw, nxw, 0, nzw);
        tops.push(top, top);
      }
      indices.push(base, base + 1, base + 2, base + 2, base + 1, base + 3);
    };
    // Which sides of each cell belong to a rendered triangle: bits N=1, E=2, S=4, W=8.
    const sides = new Uint8Array((nx - 1) * (ny - 1));
    for (let j = 0; j < ny - 1; j++) {
      for (let i = 0; i < nx - 1; i++) {
        const nw = this.z(i, j);
        const ne = this.z(i + 1, j);
        const sw = this.z(i, j + 1);
        const se = this.z(i + 1, j + 1);
        const nwSe = splitsNwSe(nw, ne, sw, se);
        const first = !Number.isNaN(nwSe ? nw + ne + se : nw + ne + sw);
        const second = !Number.isNaN(nwSe ? nw + sw + se : ne + sw + se);
        sides[j * (nx - 1) + i] =
          (first ? 1 : 0) |
          ((nwSe ? first : second) ? 2 : 0) |
          (second ? 4 : 0) |
          ((nwSe ? second : first) ? 8 : 0);
        if (first === second) continue;
        const s = Math.SQRT1_2 * (first ? 1 : -1);
        if (nwSe) wall(i, j, i + 1, j + 1, -s, s);
        else wall(i + 1, j, i, j + 1, s, s);
      }
    }
    const has = (i: number, j: number, bit: number) =>
      i >= 0 && j >= 0 && i < nx - 1 && j < ny - 1 && (sides[j * (nx - 1) + i] & bit) !== 0;
    for (let j = 0; j < ny - 1; j++) {
      for (let i = 0; i < nx - 1; i++) {
        if (has(i, j, 1) && !has(i, j - 1, 4)) wall(i, j, i + 1, j, 0, -1);
        if (has(i, j, 4) && !has(i, j + 1, 1)) wall(i, j + 1, i + 1, j + 1, 0, 1);
        if (has(i, j, 8) && !has(i - 1, j, 2)) wall(i, j, i, j + 1, -1, 0);
        if (has(i, j, 2) && !has(i + 1, j, 8)) wall(i + 1, j, i + 1, j + 1, 1, 0);
      }
    }
    return {
      positions: Float32Array.from(positions),
      normals: Float32Array.from(normals),
      tops: Float32Array.from(tops),
      indices: Uint32Array.from(indices),
    };
  }
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/** Height difference per cell, central when both neighbours exist. */
function slope(before: number, here: number, after: number): number {
  if (!Number.isNaN(before) && !Number.isNaN(after)) return (after - before) / 2;
  if (!Number.isNaN(after) && !Number.isNaN(here)) return after - here;
  if (!Number.isNaN(before) && !Number.isNaN(here)) return here - before;
  return 0;
}

function cellLookup(lines: Int32Array, n: number): Int32Array {
  const lookup = new Int32Array(Math.max(1, n - 1));
  for (let k = 0; k + 1 < lines.length; k++) lookup.fill(k, lines[k], lines[k + 1]);
  return lookup;
}

/** Parameters in (0, 1) where start + delta * t meets one of the sorted grid lines. */
function crossings(lines: Int32Array, start: number, delta: number): number[] {
  if (delta === 0) return [];
  const lo = Math.min(start, start + delta);
  const hi = Math.max(start, start + delta);
  let a = 0;
  let b = lines.length;
  while (a < b) {
    const m = (a + b) >> 1;
    if (lines[m] <= lo) a = m + 1;
    else b = m;
  }
  const out: number[] = [];
  for (let k = a; k < lines.length && lines[k] < hi; k++) out.push((lines[k] - start) / delta);
  return out;
}

function chooseLines(grid: TerrainGrid, options: SurfaceOptions): [Int32Array, Int32Array] {
  const { width: w, height: h, x0, y0, cell } = grid;
  const max = options.maxVertices ?? DEFAULT_MAX_VERTICES;
  const f = options.focus;
  const margin = 6;
  const clampLine = (v: number, n: number) => Math.max(0, Math.min(n - 1, v));
  const lo = f ? clampLine(Math.floor((f[0] - x0) / cell) - margin, w) : 0;
  const hi = f ? clampLine(Math.ceil((f[2] - x0) / cell) + margin, w) : 0;
  const top = f ? clampLine(Math.floor((y0 - f[3]) / cell) - margin, h) : 0;
  const bottom = f ? clampLine(Math.ceil((y0 - f[1]) / cell) + margin, h) : 0;
  for (let inner = 1; ; inner++) {
    for (let outer = inner; outer <= inner * 6; outer++) {
      const cols = pickLines(w, lo, hi, inner, outer);
      const rows = pickLines(h, top, bottom, inner, outer);
      if (cols.length * rows.length <= max) return [cols, rows];
    }
  }
}
