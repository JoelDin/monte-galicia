// @vitest-environment node
import { readFileSync } from 'node:fs';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Aspect, MultiPolygon, TerrainGrid, XY } from '../../src/domain/types';
import { toUtm30 } from '../../src/lib/crs';
import {
  elevationProfile,
  loadTerrain,
  longestProfileLine,
  readTerrainFile,
  sampleElevation,
  terrainMetrics,
} from '../../src/services/terrain';
import { planGrid } from '../../src/services/terrain/load';
import { resolveZeros } from '../../src/services/terrain/sea';
import crop from '../fixtures/terrain/xunta-crop.json';
import { buildTiff } from '../fixtures/terrain/tiff';

const X = 617_000;
const Y = 4_837_000;

/** Grid of z = f(x, y) with x, y relative to (X, Y), which is its north-west cell centre. */
function gridOf(f: (dx: number, dy: number) => number, size = 60, cell = 2): TerrainGrid {
  const data = new Float32Array(size * size);
  for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) data[r * size + c] = f(c * cell, -r * cell);
  return {
    x0: X,
    y0: Y,
    cell,
    width: size,
    height: size,
    data,
    source: 'xunta-mdt2',
    date: null,
    nativeCell: cell,
  };
}

const box = (x0: number, y0: number, x1: number, y1: number): MultiPolygon => [
  [
    [
      [X + x0, Y + y0],
      [X + x1, Y + y0],
      [X + x1, Y + y1],
      [X + x0, Y + y1],
      [X + x0, Y + y0],
    ],
  ],
];
const middle = box(21, -81, 81, -21);

describe('sampleElevation', () => {
  const g = gridOf((x, y) => 100 + 0.3 * x - 0.2 * y);
  it('is exact on a plane between cell centres', () => {
    expect(sampleElevation(g, [X + 33.7, Y - 51.2])).toBeCloseTo(100 + 0.3 * 33.7 + 0.2 * 51.2, 3);
  });
  it('is NaN outside the grid', () => {
    expect(sampleElevation(g, [X - 1, Y - 10])).toBeNaN();
    expect(sampleElevation(g, [X + 10, Y - 119])).toBeNaN();
  });
  it('does not spread a missing cell further than half a cell', () => {
    const h = gridOf(() => 50);
    h.data[10 * 60 + 10] = NaN;
    expect(sampleElevation(h, [X + 20, Y - 20])).toBeNaN();
    expect(sampleElevation(h, [X + 22, Y - 20])).toBe(50);
    expect(sampleElevation(h, [X + 21.5, Y - 20])).toBe(50);
  });
});

describe('terrainMetrics', () => {
  it('has the known slope and mean of a plane that descends to the south', () => {
    const m = terrainMetrics(
      gridOf((_, y) => 200 + 0.1 * y),
      middle,
    )!;
    expect(m.slopeMean).toBeCloseTo(10, 2);
    expect(m.slopeMax).toBeCloseTo(10, 2);
    expect(m.slopeMeanDegrees).toBeCloseTo(5.7106, 3);
    expect(m.mean).toBeCloseTo(200 - 5.1, 1);
    expect(m.dominantAspect).toBe('S');
    expect(m.aspectShares.S).toBe(1);
    expect(m.coverage).toBe(1);
  });

  // Plane that descends towards each compass direction.
  it.each<[Aspect, number, number]>([
    ['N', 0, 1],
    ['NE', 1, 1],
    ['E', 1, 0],
    ['SE', 1, -1],
    ['S', 0, -1],
    ['SW', -1, -1],
    ['W', -1, 0],
    ['NW', -1, 1],
  ])('aspect %s', (aspect, dx, dy) => {
    const m = terrainMetrics(
      gridOf((x, y) => 500 - 0.2 * (dx * x + dy * y)),
      middle,
    )!;
    expect(m.dominantAspect).toBe(aspect);
    expect(m.slopeMean).toBeCloseTo(20 * Math.hypot(dx, dy), 2);
  });

  it('calls a slope under 2 % flat', () => {
    const m = terrainMetrics(
      gridOf((x) => 10 + 0.015 * x),
      middle,
    )!;
    expect(m.dominantAspect).toBe('flat');
    expect(m.aspectShares.flat).toBe(1);
  });

  it('samples a tiny plot finely and works against the edge of the grid', () => {
    const m = terrainMetrics(
      gridOf((x) => 100 + 0.5 * x),
      box(0, -3, 3, 0),
    )!;
    expect(m.min).toBeLessThan(100.2);
    expect(m.max).toBeGreaterThan(101.3);
    expect(m.mean).toBeCloseTo(100.75, 1);
    expect(m.slopeMean).toBeCloseTo(50, 2);
  });

  it('reports the share of the plot with data', () => {
    const half = gridOf((x) => (x < 51 ? 100 : NaN));
    expect(terrainMetrics(half, middle)!.coverage).toBeCloseTo(0.5, 1);
    expect(
      terrainMetrics(
        gridOf(() => 5),
        box(60, -60, 180, -20),
      )!.coverage,
    ).toBeCloseTo(0.49, 1);
    expect(
      terrainMetrics(
        gridOf(() => NaN),
        middle,
      ),
    ).toBeNull();
    expect(
      terrainMetrics(
        gridOf(() => 1),
        box(1000, 1000, 1100, 1100),
      ),
    ).toBeNull();
  });

  it('matches numpy and rasterio on real terrain, in a plot with a hole', () => {
    const bytes = readFileSync(new URL('../fixtures/terrain/xunta-crop.bin', import.meta.url));
    const data = new Float32Array(new Uint8Array(bytes).buffer);
    const { plot, expected, ...shape } = crop;
    const g: TerrainGrid = { ...shape, data, source: 'xunta-mdt2', date: '2009/2010', nativeCell: 2 };
    const m = terrainMetrics(g, plot as unknown as MultiPolygon)!;
    expect(expected.cells).toBeGreaterThan(400);
    expect(m.min).toBeCloseTo(expected.min, 4);
    expect(m.max).toBeCloseTo(expected.max, 4);
    expect(m.mean).toBeCloseTo(expected.mean, 4);
    expect(m.slopeMean).toBeCloseTo(expected.slopeMean, 3);
    expect(m.slopeMax).toBeCloseTo(expected.slopeMax, 3);
    for (const [k, v] of Object.entries(expected.aspectShares)) {
      expect(m.aspectShares[k as Aspect]).toBeCloseTo(v, 6);
    }
  });
});

describe('profiles', () => {
  it('samples every step and always includes the end', () => {
    const g = gridOf((x) => x);
    const line: XY[] = [
      [X + 10, Y - 10],
      [X + 25, Y - 10],
      [X + 25, Y - 20],
    ];
    const p = elevationProfile(g, line, 10);
    expect(p.map((q) => q.d)).toEqual([0, 10, 20, 25]);
    expect(p.map((q) => Math.round(q.z))).toEqual([10, 20, 25, 25]);
    expect(p[2].xy[1]).toBeCloseTo(Y - 15);
  });
  it('uses the farthest corners of the largest part, from west to east', () => {
    const plot: MultiPolygon = [...box(500, 500, 510, 510), ...box(0, -40, 30, 0)];
    const [a, b] = longestProfileLine(plot);
    expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeCloseTo(50);
    expect(a[0]).toBeLessThan(b[0]);
  });
});

describe('grid planning and missing data', () => {
  it('keeps every centre on a centre of the model and encloses the area', () => {
    const bbox = [617_000.4, 4_836_000.2, 619_003.7, 4_838_001.9] as const;
    for (const max of [10_000_000, 300_000, 20_000]) {
      const g = planGrid(bbox, 2, 1, max);
      expect(g.width * g.height).toBeLessThanOrEqual(max);
      expect((g.x0 - 1) % 2).toBe(0);
      expect((g.y0 - 1) % 2).toBe(0);
      expect(g.cell % 2).toBe(0);
      expect(g.x0).toBeLessThanOrEqual(bbox[0]);
      expect(g.y0).toBeGreaterThanOrEqual(bbox[3]);
      expect(g.x0 + (g.width - 1) * g.cell).toBeGreaterThanOrEqual(bbox[2]);
      expect(g.y0 - (g.height - 1) * g.cell).toBeLessThanOrEqual(bbox[1]);
    }
  });
  it('keeps the sea at 0 and turns inland zeros into gaps', () => {
    const sea = Float32Array.from([0, 0, 1.2, 9, 0, 0, 0.8, 7, 0, 1, 2, 6]);
    expect(resolveZeros(sea, { width: 4, height: 3 })).toBe(1);
    expect(sea[0]).toBe(0);
    const hole = Float32Array.from([300, 301, 302, 303, 300, 0, 0, 305, 300, 301, 302, 303]);
    expect(resolveZeros(hole, { width: 4, height: 3 })).toBeCloseTo(10 / 12);
    expect(hole[5]).toBeNaN();
    const empty = new Float32Array(12);
    expect(resolveZeros(empty, { width: 4, height: 3 })).toBe(0);
    expect(empty[0]).toBeNaN();
  });
});

describe('loadTerrain when the first service fails', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('ignores an error with HTTP 200 and resamples the IGN model from zone 30', async () => {
    const urls: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => {
      urls.push(url);
      if (url.includes('xunta')) return new Response('{"error":{"code":500}}');
      const [x0, x1] = /x\((-?[\d.]+),(-?[\d.]+)\)/.exec(url)!.slice(1).map(Number);
      const [y0, y1] = /y\((-?[\d.]+),(-?[\d.]+)\)/.exec(url)!.slice(1).map(Number);
      const width = (x1 - x0) / 5;
      const height = (y1 - y0) / 5;
      // Whole metres: 1 m per 5 m cell to the east of zone 30.
      const data = Int16Array.from({ length: width * height }, (_, i) => 100 + (i % width));
      return new Response(buildTiff({ data, width, height, west: x0, north: y1, cell: 5, epsg: 25830 }));
    });
    const g = await loadTerrain([X, Y, X + 200, Y + 150]);
    expect(g.source).toBe('ign-mdt5');
    expect(g.cell).toBe(5);
    expect(g.date).toBeNull();
    const west = Number(/x\((-?[\d.]+)/.exec(urls.at(-1)!)![1]);
    for (const p of [
      [X + 10, Y + 10],
      [X + 133, Y + 77],
    ] as XY[]) {
      const east30 = toUtm30(p)[0];
      expect(sampleElevation(g, p)).toBeCloseTo(100 + (east30 - west) / 5 - 0.5, 2);
    }
  });

  it('fails with a service error when both are down', async () => {
    vi.stubGlobal('fetch', async () => new Response('down', { status: 404 }));
    await expect(loadTerrain([X, Y, X + 100, Y + 100])).rejects.toMatchObject({ name: 'ServiceError' });
  });
});

describe('readTerrainFile', () => {
  // geotiff.js reads files with FileReader, which Node does not have.
  class NodeFileReader {
    result: ArrayBuffer | null = null;
    onload: (() => void) | null = null;
    readAsArrayBuffer(blob: Blob) {
      void blob.arrayBuffer().then((bytes) => {
        this.result = bytes;
        this.onload?.();
      });
    }
  }
  beforeAll(() => vi.stubGlobal('FileReader', NodeFileReader));
  afterAll(() => vi.unstubAllGlobals());

  const width = 400;
  const height = 300;
  const file = (epsg: number | null, west: number, north: number, noData = false) => {
    const data = new Float32Array(width * height);
    for (let r = 0; r < height; r++) {
      for (let c = 0; c < width; c++) data[r * width + c] = 100 + 0.1 * c * 0.5 - 0.2 * r * 0.5;
    }
    if (noData) data.fill(-9999, 0, width * 10);
    const bytes = buildTiff({ data, width, height, west, north, cell: 0.5, epsg, noData: '-9999' });
    return new File([bytes], 'mdt.tif');
  };

  it('reads only the window, with the exact cells of the file', async () => {
    const g = await readTerrainFile(file(25829, X, Y, true), [X + 50, Y - 100, X + 80, Y - 60]);
    expect(g.cell).toBe(0.5);
    expect(g.width).toBeLessThan(70);
    expect(g.source).toBe('lidar-local');
    expect(sampleElevation(g, [X + 60.25, Y - 70.25])).toBeCloseTo(100 + 6 - 14, 3);
  });
  it('gives NaN for "no data" and outside the file', async () => {
    const g = await readTerrainFile(file(25829, X, Y, true), [X - 20, Y - 60, X + 40, Y + 5]);
    expect(sampleElevation(g, [X + 10, Y - 2])).toBeNaN();
    expect(sampleElevation(g, [X - 10, Y - 30])).toBeNaN();
    expect(sampleElevation(g, [X + 10.25, Y - 30.25])).toBeCloseTo(100 + 1 - 6, 3);
  });
  it('converts zone 30', async () => {
    const [e, n] = toUtm30([X + 60, Y - 60]);
    const west = Math.round(e) - 100;
    const north = Math.round(n) + 75;
    const g = await readTerrainFile(file(25830, west, north), [X + 40, Y - 80, X + 80, Y - 40]);
    const [pe, pn] = toUtm30([X + 55, Y - 63]);
    const expected = 100 + 0.1 * (pe - west - 0.25) - 0.2 * (north - pn - 0.25);
    expect(sampleElevation(g, [X + 55, Y - 63])).toBeCloseTo(expected, 2);
  });
  it('rejects other places, other systems and other files', async () => {
    const bbox = [X + 50, Y - 100, X + 80, Y - 60] as const;
    await expect(readTerrainFile(file(25829, X + 5000, Y), bbox)).rejects.toMatchObject({
      code: 'outside-plot',
    });
    await expect(readTerrainFile(file(23029, X, Y), bbox)).rejects.toMatchObject({ code: 'unsupported-crs' });
    await expect(readTerrainFile(new File(['LASF'], 'a.tif'), bbox)).rejects.toMatchObject({
      code: 'unsupported-format',
    });
  });
});
