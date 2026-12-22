// @vitest-environment node
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { create } from 'laz-perf';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MultiPolygon, TerrainGrid } from '../../src/domain/types';
import { toUtm30 } from '../../src/lib/crs';
import { cnigTiles, findLidarTiles, importLidar } from '../../src/lidar';
import { parseChunkTable } from '../../src/lidar/chunktable';
import { ClipArea } from '../../src/lidar/clip';
import { inferZone, zoneFromGeoKeys, zoneFromWkt } from '../../src/lidar/crs';
import { fillGaps } from '../../src/lidar/ground';
import { mergeDates, processLidar, type ProcessInput } from '../../src/lidar/process';
import { plotTouchesBox } from '../../src/lidar/tiles';
import chunkTable from '../fixtures/lidar/chunk-table.json';
import { buildLas, buildZip, toZip64, type TestPoint } from '../fixtures/lidar/las';
import lazExpected from '../fixtures/lidar/laz.json';

const X = 617_000;
const Y = 4_837_000;
const square = (x: number, y: number, s: number): MultiPolygon => [
  [
    [
      [x, y],
      [x + s, y],
      [x + s, y + s],
      [x, y + s],
      [x, y],
    ],
  ],
];
const plot = square(X, Y, 100);

const loadLaz = () => {
  const path = createRequire(import.meta.url).resolve('laz-perf/lib/node/laz-perf.wasm');
  return create({ wasmBinary: new Uint8Array(readFileSync(path)).buffer });
};
const run = (files: File[], input: Partial<ProcessInput> = {}) =>
  processLidar({ files, plot, buffer: 0, ...input }, { loadLaz });
const file = (bytes: Uint8Array<ArrayBuffer>, name = 'a.las') => new File([bytes], name);

/** One ground point per metre on a 20 % slope and a 15 m high tree top every 10 m. */
function forest(zone30 = false): TestPoint[] {
  const out: TestPoint[] = [];
  for (let i = -30; i < 130; i++) {
    for (let j = -30; j < 130; j++) {
      const at = [X + i + 0.5, Y + j + 0.5] as const;
      const [x, y] = zone30 ? toUtm30(at) : at;
      const z = 300 + 0.2 * i;
      const tree = i % 10 === 0 && j % 10 === 0;
      out.push({ x, y, z: tree ? z + 15 : z, class: tree ? 5 : 2, rgb: [512, 25_600, 65_535] });
    }
  }
  return out;
}

describe('point formats', () => {
  it.each([0, 1, 2, 3, 6, 7, 8])('reads format %i', async (format) => {
    const points: TestPoint[] = [
      { x: X + 10, y: Y + 20, z: 301.25, class: 2, rgb: [65_535, 256, 0] },
      { x: X + 11, y: Y + 21, z: 312.5, class: 5, rgb: [0, 32_768, 511] },
      { x: X + 12, y: Y + 22, z: 900, class: 7 },
      { x: X + 13, y: Y + 23, z: 305, class: 5, withheld: true },
      { x: X + 200, y: Y + 20, z: 300, class: 2 },
    ];
    const c = await run([file(buildLas(points, { format, extraBytes: 3 }))]);
    expect(c.count).toBe(2);
    expect([...c.classes]).toEqual([2, 5]);
    expect(c.positions[0] + c.origin[0]).toBeCloseTo(X + 10, 3);
    expect(c.positions[4] + c.origin[1]).toBeCloseTo(Y + 21, 3);
    expect(c.positions[5] + c.origin[2]).toBeCloseTo(312.5, 3);
    if ([2, 3, 7, 8].includes(format)) expect([...c.colors!]).toEqual([255, 1, 0, 0, 128, 1]);
    else expect(c.colors).toBeNull();
  });

  it('detects files that store 8-bit colour, and files without colour', async () => {
    const p = { x: X + 10, y: Y + 20, z: 1, class: 2 };
    const c = await run([file(buildLas([{ ...p, rgb: [200, 100, 50] }]))]);
    expect([...c.colors!]).toEqual([200, 100, 50]);
    expect((await run([file(buildLas([p]))])).colors).toBeNull();
  });

  it('takes the date from absolute GPS time, or else the year from the name', async () => {
    // 2024-06-01T00:00:00Z
    const time = Date.UTC(2024, 5, 1) / 1000 - 315_964_800 + 18 - 1e9;
    const p = { x: X + 10, y: Y + 20, z: 1, class: 2, time };
    const abs = await run([file(buildLas([p], { format: 6, absoluteTime: true }))]);
    expect(abs.date).toBe('2024-06-01');
    const named = await run([file(buildLas([p], { format: 6 }), 'PNOA_2016_GAL_E_616-4838.las')]);
    expect(named.date).toBe('2016');
    expect(mergeDates(['2024-06-01', '2024-06-19'])).toBe('2024-06');
    expect(mergeDates(['2016', '2024-06-19'])).toBe('2016/2024');
    expect(mergeDates([])).toBeNull();
  });
});

describe('heights above ground', () => {
  it('uses the ground points of the file', async () => {
    const c = await run([file(buildLas(forest()))]);
    expect(c.count).toBe(10_000);
    for (let i = 0; i < c.count; i++) {
      const expected = c.classes[i] === 5 ? 15 : 0;
      expect(Math.abs(c.heights[i] - expected)).toBeLessThan(0.25);
    }
  });
  it('falls back to the terrain model, and to NaN', async () => {
    const las = () => [file(buildLas([{ x: X + 50, y: Y + 50, z: 120, class: 5 }]))];
    const terrain: TerrainGrid = {
      x0: X - 50,
      y0: Y + 150,
      cell: 100,
      width: 3,
      height: 3,
      data: new Float32Array(9).fill(100),
      source: 'xunta-mdt2',
      date: null,
      nativeCell: 2,
    };
    expect((await run(las(), { terrain })).heights[0]).toBeCloseTo(20, 3);
    expect((await run(las())).heights[0]).toBeNaN();
  });
  it('fills gaps between ground points without leaving steps', () => {
    const data = new Float32Array(400).fill(NaN);
    for (let i = 0; i < 400; i++) if (i % 20 < 5 || i % 20 > 14) data[i] = 100;
    fillGaps(data, 20, 20);
    expect(data.every((z) => Math.abs(z - 100) < 1e-3)).toBe(true);
  });
});

describe('clip and thinning', () => {
  it('keeps the plot plus an exact buffer', async () => {
    const c = await run([file(buildLas(forest()))], { buffer: 10 });
    // Points of a square of side 100 widened by 10 m with round corners, counted directly.
    let expected = 0;
    for (const p of forest()) {
      const dx = Math.max(X - p.x, 0, p.x - X - 100);
      const dy = Math.max(Y - p.y, 0, p.y - Y - 100);
      if (Math.hypot(dx, dy) <= 10) expected++;
    }
    expect(c.totalInClip).toBe(expected);
    expect(c.bbox).toEqual([X - 10, Y - 10, X + 110, Y + 110]);
  });
  it('respects holes', () => {
    const hole = square(X + 40, Y + 40, 20)[0][0];
    const a = new ClipArea([[plot[0][0], hole]], 2);
    expect(a.contains(X + 50, Y + 50)).toBe(false);
    expect(a.contains(X + 41.5, Y + 50)).toBe(true);
    expect(a.contains(X + 42.5, Y + 50)).toBe(false);
    expect(a.contains(X + 20, Y + 20)).toBe(true);
  });
  it('thins evenly, repeatably and without losing the ground', async () => {
    const points = forest().map((p, i) => ({ ...p, class: i % 20 === 0 ? 2 : 5 }));
    const thin = () => run([file(buildLas(points))], { maxPoints: 1000 });
    const c = await thin();
    expect(c.totalInClip).toBe(10_000);
    expect(c.count).toBeLessThanOrEqual(1000);
    expect(c.count).toBeGreaterThan(900);
    expect(c.classes.filter((k) => k === 2).length).toBeGreaterThanOrEqual(60);
    const west = c.positions.filter((v, i) => i % 3 === 0 && v < 0).length;
    expect(west / c.count).toBeGreaterThan(0.45);
    expect(west / c.count).toBeLessThan(0.55);
    expect((await thin()).positions).toEqual(c.positions);
  });
});

describe('coordinate systems', () => {
  const zone30 = 'PROJCS["ETRS89 / UTM zone 30N",GEOGCS["ETRS89"],PROJECTION["Transverse_Mercator"]]';
  it('converts zone 30 to zone 29', async () => {
    const at = toUtm30([X + 25, Y + 75]);
    const las = buildLas([{ x: at[0], y: at[1], z: 5, class: 2 }], {
      format: 6,
      wkt: zone30,
      offset: [100_000, 4_800_000],
    });
    const c = await run([file(las)]);
    expect(c.positions[0] + c.origin[0]).toBeCloseTo(X + 25, 1);
    expect(c.positions[1] + c.origin[1]).toBeCloseTo(Y + 75, 1);
  });
  it('infers the zone when the file does not say', async () => {
    const offset: [number, number] = [100_000, 4_800_000];
    expect((await run([file(buildLas(forest(true), { offset }))])).count).toBeGreaterThan(9_900);
    expect(inferZone([0, 0, 10, 10], [X, Y, X + 100, Y + 100])).toBeNull();
  });
  it('rejects systems it cannot use', async () => {
    const p = [{ x: X + 10, y: Y + 10, z: 5, class: 2 }];
    const ed50 = [
      [1024, 0, 1, 1],
      [3072, 0, 1, 23029],
    ];
    await expect(run([file(buildLas(p, { keys: ed50 }))])).rejects.toMatchObject({ code: 'unsupported-crs' });
    expect((await run([file(buildLas(p, { keys: [[3072, 0, 1, 25829]] }))])).count).toBe(1);
  });
  it('parses the ways in which the zone is written', () => {
    expect(zoneFromWkt(zone30)).toBe(30);
    expect(zoneFromWkt('PROJCS["ETRS_1989_UTM_Zone_29N",GEOGCS["GCS_ETRS_1989"]]')).toBe(29);
    expect(
      zoneFromWkt(
        'COMPD_CS["x + EVRF",PROJCS["custom",PROJECTION["Transverse_Mercator"],PARAMETER["central_meridian",-9]],VERT_CS["y"]]',
      ),
    ).toBe(29);
    expect(zoneFromWkt('PROJCS["ETRS89 / UTM zone 31N"]')).toBe('other');
    expect(zoneFromWkt('PROJCS["ED50 / UTM zone 29N",GEOGCS["ED50"]]')).toBe('other');
    expect(zoneFromWkt('GEOGCS["ETRS89"]')).toBe('other');
    expect(zoneFromWkt('')).toBeNull();
    const text = Uint16Array.from([1, 1, 0, 1, 1026, 34737, 24, 0]);
    expect(zoneFromGeoKeys(text, 'WGS 84 / UTM zone 29N|  ')).toBe(29);
  });
});

describe('zip files', () => {
  const las = buildLas(forest());
  it.each([0, 6] as const)('reads LAS inside a zip (level %i)', async (level) => {
    const zip = buildZip({ 'leme.txt': new Uint8Array(10), 'x/PNOA_2016_a.las': las }, level);
    const c = await run([file(zip, 'a.zip')]);
    expect(c.count).toBe(10_000);
    expect(c.fileNames).toEqual(['PNOA_2016_a.las']);
    expect(c.date).toBe('2016');
  });
  it('reads ZIP64 and LAZ inside a compressed zip', async () => {
    const zip = toZip64(buildZip({ 'a.las': las }, 6));
    expect((await run([file(zip, 'a.zip')])).count).toBe(10_000);
    const laz = new Uint8Array(readFileSync(new URL('../fixtures/lidar/laz-pdrf3.bin', import.meta.url)));
    expect((await run([file(buildZip({ 'a.laz': laz }, 6), 'a.zip')], { buffer: 1 })).count).toBe(3000);
  });
});

describe('LAZ', () => {
  it.each(['1', '3', '8'] as const)('matches laspy on format %s', async (format) => {
    const bytes = new Uint8Array(
      readFileSync(new URL(`../fixtures/lidar/laz-pdrf${format}.bin`, import.meta.url)),
    );
    const c = await run([file(bytes, 'a.laz')], { buffer: 1 });
    const expected = lazExpected[format];
    expect(c.count).toBe(expected.count);
    expect(c.classes.filter((k) => k === 2).length).toBe(expected.ground);
    let x = 0;
    let z = 0;
    for (let i = 0; i < c.count; i++) {
      x += c.positions[3 * i] + c.origin[0] - X;
      z += c.positions[3 * i + 2];
    }
    expect(Math.abs(x - expected.sumX)).toBeLessThan(0.5);
    expect(Math.abs(z - expected.sumZ)).toBeLessThan(0.5);
  });
  it('decodes the chunk table of a real tile like lazrs', () => {
    const table = new Uint8Array(Buffer.from(chunkTable.table, 'base64'));
    const chunks = parseChunkTable(table, chunkTable.chunkSize, chunkTable.points, chunkTable.start);
    expect(chunks.map((c) => c.bytes)).toEqual(chunkTable.bytes);
    expect(chunks[1].offset).toBe(chunkTable.start + chunkTable.bytes[0]);
    expect(chunks.at(-1)!.points).toBe(chunkTable.points % chunkTable.chunkSize);
  });
});

describe('errors', () => {
  const las = buildLas(forest());
  const code = (files: File[]) =>
    run(files).then(
      () => 'ok',
      (e: { code?: string }) => e.code,
    );
  it('says what is wrong with the file', async () => {
    expect(await code([file(new TextEncoder().encode('hello'), 'a.txt')])).toBe('not-las');
    expect(await code([file(buildZip({ 'a.txt': new Uint8Array(5) }, 6), 'a.zip')])).toBe('not-las');
    expect(await code([file(las.slice(0, 100))])).toBe('corrupt');
    expect(await code([file(las.slice(0, las.length - 500))])).toBe('corrupt');
    const zip = buildZip({ 'a.las': las }, 6);
    expect(await code([file(zip.slice(0, zip.length >> 1), 'a.zip')])).toBe('corrupt');
    const laz = new Uint8Array(readFileSync(new URL('../fixtures/lidar/laz-pdrf8.bin', import.meta.url)));
    expect(await code([file(laz.slice(0, 5000), 'a.laz')])).toBe('corrupt');
    const odd = las.slice();
    odd[104] = 44;
    expect(await code([file(odd)])).toBe('unsupported-format');
  });
  it('skips tiles of other places and fails only if none covers the plot', async () => {
    const far = buildLas([{ x: X + 5000, y: Y, z: 1, class: 2 }]);
    expect(await code([file(far)])).toBe('outside-plot');
    const both = await run([file(far, 'far.las'), file(las, 'near.las')]);
    expect(both.fileNames).toEqual(['near.las']);
  });
});

describe('importLidar', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('terminates the worker when aborted', async () => {
    const terminate = vi.fn();
    vi.stubGlobal(
      'Worker',
      class {
        postMessage() {}
        terminate = terminate;
      },
    );
    const abort = new AbortController();
    const result = importLidar([file(new Uint8Array(4))], plot, { signal: abort.signal });
    abort.abort();
    await expect(result).rejects.toMatchObject({ name: 'LidarError', code: 'aborted' });
    expect(terminate).toHaveBeenCalledOnce();
  });
});

describe('tiles', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('checks the real shape, not only its box', () => {
    const triangle: MultiPolygon = [
      [
        [
          [X, Y],
          [X + 100, Y],
          [X, Y + 100],
          [X, Y],
        ],
      ],
    ];
    expect(plotTouchesBox(triangle, [X + 60, Y + 60, X + 200, Y + 200])).toBe(false);
    expect(plotTouchesBox(triangle, [X + 40, Y + 40, X + 200, Y + 200])).toBe(true);
    expect(plotTouchesBox(triangle, [X + 10, Y + 10, X + 11, Y + 11])).toBe(true);
    expect(plotTouchesBox(triangle, [X - 50, Y - 50, X + 500, Y + 500])).toBe(true);
    expect(plotTouchesBox(triangle, [X + 100.01, Y - 10, X + 500, Y + 500])).toBe(false);
  });
  it('names CNIG tiles after their upper-left corner', () => {
    expect(cnigTiles(square(616_950, 4_836_950, 20)).map((t) => t.name)).toEqual(['616-4837']);
    expect(cnigTiles(square(X - 50, Y - 50, 100)).map((t) => t.name)).toEqual([
      '616-4838',
      '617-4838',
      '616-4837',
      '617-4837',
    ]);
    expect(cnigTiles(square(616_950, 4_836_950, 20))[0].bbox).toEqual([
      616_000, 4_836_000, 617_000, 4_837_000,
    ]);
  });
  it('lists the Xunta tiles of the index and links to the official page', async () => {
    const tile = (x: number, link: string) => ({
      attributes: { HOJA: `${x / 1000}-4838`, ARQUIVO_CENDES: `PNOA_${x / 1000}.zip`, PERMALINK: link },
      geometry: { rings: [square(x, 4_836_000, 2000)[0][0]] },
    });
    vi.stubGlobal('fetch', async () =>
      Response.json({ features: [tile(616_000, 'abc'), tile(618_000, 'def')] }),
    );
    const tiles = (await findLidarTiles(plot)).filter((t) => t.source === 'xunta-lidar');
    expect(tiles).toHaveLength(1);
    expect(tiles[0]).toMatchObject({
      name: 'PNOA_616.zip',
      url: 'https://descargas.xunta.es/abc',
      bbox: [616_000, 4_836_000, 618_000, 4_838_000],
    });
  });
});
