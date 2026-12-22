import { describe, expect, it } from 'vitest';
import type { BBox, MultiPolygon, XY } from '../../src/domain/types';
import { bboxOf, expandBBox, pointInMultiPolygon } from '../../src/lib/geometry';
import { findLidarTiles } from '../../src/lidar';
import { fetchParcel } from '../../src/services/catastro';
import { loadTerrain, sampleElevation, terrainMetrics } from '../../src/services/terrain';
import { loadIgn } from '../../src/services/terrain/load';

const REF = '27025A04100006';
const SERVICE = 'https://ideg.xunta.gal/servizos/rest/services/Elevacions/Mdt2_PNOA09_10/ImageServer';

/** Values that the service itself gives for the points, by a different operation from the one the app uses. */
async function officialSamples(points: XY[]): Promise<number[]> {
  const body = new URLSearchParams({
    geometry: JSON.stringify({ points, spatialReference: { wkid: 25829 } }),
    geometryType: 'esriGeometryMultipoint',
    returnFirstValueOnly: 'true',
    f: 'json',
  });
  const response = await fetch(`${SERVICE}/getSamples`, { method: 'POST', body });
  const { samples } = (await response.json()) as { samples: { locationId: number; value: string }[] };
  const out = new Array<number>(points.length).fill(NaN);
  for (const s of samples) out[s.locationId] = Number(s.value);
  return out;
}

describe('terrain from the official services', () => {
  it('matches the source model at 20 cell centres inside the plot', async () => {
    const plot: MultiPolygon = (await fetchParcel(REF)).geometry;
    const grid = await loadTerrain(expandBBox(bboxOf(plot), 50));
    expect(grid.source).toBe('xunta-mdt2');
    expect(grid.cell).toBe(2);

    const inside: XY[] = [];
    for (let r = 0; r < grid.height; r += 5) {
      for (let c = 0; c < grid.width; c += 5) {
        const p: XY = [grid.x0 + c * 2, grid.y0 - r * 2];
        if (pointInMultiPolygon(p, plot)) inside.push(p);
      }
    }
    const points = Array.from({ length: 20 }, (_, i) => inside[Math.floor(((i + 0.5) * inside.length) / 20)]);
    const official = await officialSamples(points);
    const differences = points.map((p, i) => Math.abs(sampleElevation(grid, p) - official[i]));
    console.info(
      `terrain: ${points.length} points, largest difference ${Math.max(...differences).toFixed(4)} m`,
    );
    expect(official.every((z) => z > 200)).toBe(true);
    expect(Math.max(...differences)).toBeLessThan(0.05);

    const m = terrainMetrics(grid, plot)!;
    expect(m.coverage).toBe(1);
    expect(m.min).toBeLessThan(m.mean);
    expect(m.mean).toBeLessThan(m.max);
  });

  it('gets a similar surface from the IGN fallback', async () => {
    const bbox: BBox = [616_500, 4_836_500, 617_500, 4_837_500];
    const [a, b] = await Promise.all([loadTerrain(bbox), loadIgn(bbox, 1_200_000)]);
    expect(b.source).toBe('ign-mdt5');
    const d: number[] = [];
    for (let x = bbox[0] + 5; x < bbox[2]; x += 20) {
      for (let y = bbox[1] + 5; y < bbox[3]; y += 20)
        d.push(sampleElevation(a, [x, y]) - sampleElevation(b, [x, y]));
    }
    const mean = d.reduce((s, v) => s + v, 0) / d.length;
    const sd = Math.sqrt(d.reduce((s, v) => s + (v - mean) ** 2, 0) / d.length);
    console.info(`Xunta - IGN: mean ${mean.toFixed(2)} m, sd ${sd.toFixed(2)} m, ${d.length} points`);
    expect(Math.abs(mean)).toBeLessThan(1);
    expect(sd).toBeLessThan(2.5);
  });

  it('resamples a large area within the limit and keeps the sea at 0', async () => {
    const grid = await loadTerrain([616_000, 4_840_000, 622_000, 4_846_000], undefined, {
      maxCells: 300_000,
    });
    expect(grid.width * grid.height).toBeLessThanOrEqual(300_000);
    expect(grid.nativeCell).toBe(2);
    expect(grid.cell).toBeGreaterThan(2);
    expect(sampleElevation(grid, [621_500, 4_845_500])).toBe(0);
    expect(grid.data.filter(Number.isNaN).length / grid.data.length).toBeLessThan(0.01);
  });

  it('finds the LiDAR tiles of the plot', async () => {
    const plot = (await fetchParcel(REF)).geometry;
    const tiles = await findLidarTiles(plot);
    const xunta = tiles.filter((t) => t.source === 'xunta-lidar');
    expect(xunta.map((t) => t.name)).toContain('PNOA_2016_GAL_E_616-4838_ORT-CLA-COL_edited.zip');
    expect(xunta.every((t) => t.url.startsWith('https://descargas.xunta.es/'))).toBe(true);
    expect(tiles.some((t) => t.source === 'cnig-lidar')).toBe(true);
  });
});
