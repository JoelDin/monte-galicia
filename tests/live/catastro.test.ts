import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { ContextItem, MultiPolygon, Sourced } from '../../src/domain/types';
import { bboxOf, expandBBox, plotMetrics, pointInMultiPolygon } from '../../src/lib/geometry';
import {
  fetchAttributes,
  fetchBuildings,
  fetchNeighbours,
  fetchParcel,
  findByPoint,
  findByPolygonParcel,
  listMunicipalities,
} from '../../src/services/catastro';
import {
  fetchFires,
  fetchGeology,
  fetchMvmc,
  fetchNatura,
  fetchProtected,
  fetchSigpac,
  fetchWater,
} from '../../src/services/context';

const PLOTS = [
  '27025A05600002',
  '27025A07500172',
  '27025A02900001',
  '27025A00400386',
  '27025A00100155',
  '27025A04100006',
];

describe('Catastro, live', () => {
  it.each(PLOTS)('loads %s', async (ref) => {
    const parcel = await fetchParcel(ref);
    const m = plotMetrics(parcel.geometry);
    expect(parcel.officialArea).toBeGreaterThan(0);
    expect(Math.abs(m.area / parcel.officialArea! - 1)).toBeLessThan(0.01);
    expect(pointInMultiPolygon(m.centralPoint, parcel.geometry)).toBe(true);

    const a = await fetchAttributes(ref);
    expect(a.status).toBe('ok');
    expect(a.value).toMatchObject({ municipality: 'XOVE', province: 'LUGO' });
    expect(a.value?.crops.length).toBeGreaterThan(0);
    expect(Number(a.value?.polygon)).toBe(Number(ref.slice(6, 9)));
    expect(Number(a.value?.parcel)).toBe(Number(ref.slice(9)));
    expect(await findByPoint(m.centralPoint)).toBe(ref);
  });

  it('handles a multi-part parcel, whose areaValue is that of a single part', async () => {
    const parcel = await fetchParcel('27025A02900001');
    expect(parcel.geometry).toHaveLength(4);
    expect(parcel.officialArea).toBe(19802);
    const a = await fetchAttributes('27025A02900001');
    expect(a.value?.crops.map((c) => c.code).sort()).toEqual(['a', 'b', 'c', 'd']);
  });

  it('reports a parcel that does not exist', async () => {
    await expect(fetchParcel('27025A04109999')).rejects.toMatchObject({ code: 'not-found' });
    expect(await fetchAttributes('27025A04109999')).toMatchObject({ status: 'missing', value: null });
  });

  it('finds a parcel by polygon and number', async () => {
    const xove = (await listMunicipalities('27')).find((m) => m.name === 'Xove');
    expect(xove).toEqual({ name: 'Xove', province: 'LUGO', provinceCode: '27', code: '025' });
    expect((await findByPolygonParcel(xove!, '41', '6')).map((p) => p.ref14)).toEqual(['27025A04100006']);
    const pontevedra = await listMunicipalities('36');
    const baiona = pontevedra.find((m) => m.name === 'Baiona')!;
    expect((await findByPolygonParcel(baiona, '34', '5')).map((p) => p.ref14)).toEqual(['54003A03400005']);
    const ribadeo = (await listMunicipalities('27')).find((m) => m.name === 'Ribadeo')!;
    expect((await findByPolygonParcel(ribadeo, '3', '1')).length).toBeGreaterThan(1);
    await expect(findByPolygonParcel(xove!, '41', '9999')).rejects.toMatchObject({ code: 'not-found' });
  });

  it('lists the municipalities of the four provinces', async () => {
    const counts = await Promise.all((['15', '27', '32', '36'] as const).map((p) => listMunicipalities(p)));
    expect(counts.map((l) => l.length).every((n) => n > 60)).toBe(true);
  });

  it('gets the same buildings by reference and by area', async () => {
    const plot = (await fetchParcel('27025A04100006')).geometry;
    const byRef = await fetchBuildings(plot, undefined, '27025A04100006');
    const byArea = await fetchBuildings(plot);
    expect(byRef.value).toHaveLength(1);
    expect(byArea.value).toEqual(byRef.value);
    expect(byRef.value?.[0]).toMatchObject({ builtArea: 543, year: 1977 });
  });

  it('gets the neighbours of a plot larger than the service limit', async () => {
    const plot = (await fetchParcel('27025A05600002')).geometry;
    const all = await fetchNeighbours(expandBBox(bboxOf(plot), 50));
    expect(new Set(all.map((p) => p.ref14)).size).toBe(all.length);
    expect(all.some((p) => p.ref14 === '27025A05600002')).toBe(true);
    expect(all.length).toBeGreaterThan(10);
  });
});

/** The EEA server sends a malformed header name: browsers and curl ignore it, but Node refuses the answer. */
async function curl(url: string): Promise<Response> {
  const { stdout } = await promisify(execFile)('curl', ['-sf', '-m', '40', url], {
    encoding: 'buffer',
    maxBuffer: 50_000_000,
  });
  return new Response(new Uint8Array(stdout));
}

describe('Context, live', () => {
  let server: Server;
  let base = '';
  const realFetch = globalThis.fetch;
  beforeAll(async () => {
    vi.stubGlobal('fetch', (url: string, init?: RequestInit) =>
      url.includes('discomap.eea.europa.eu') ? curl(url) : realFetch(url, init),
    );
    const root = fileURLToPath(new URL('../../public/data/mvmc/', import.meta.url));
    server = createServer((request, response) => {
      const path = new URL(request.url ?? '/', 'http://localhost').pathname.slice(1);
      readFile(root + path).then(
        (body) => response.end(body),
        () => response.writeHead(404).end(),
      );
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
  });
  afterAll(() => {
    vi.unstubAllGlobals();
    server.close();
  });

  it('finds the Natura 2000 site of the river Landro', async () => {
    const [x, y] = [613000, 4827500];
    const box: MultiPolygon = [
      [
        [
          [x - 1000, y - 1500],
          [x + 1000, y - 1500],
          [x + 1000, y + 1500],
          [x - 1000, y + 1500],
          [x - 1000, y - 1500],
        ],
      ],
    ];
    const natura = await fetchNatura(box);
    expect(natura.value?.map((i) => i.detail)).toContain('ZEC ES1120012');
    expect((await fetchProtected(box)).value?.map((i) => i.title)).toContain('Río Landro');
  });

  it.each(['27025A05600002', '27025A04100006', '27025A00400386'])(
    'every source answers for %s',
    async (ref) => {
      const plot = (await fetchParcel(ref)).geometry;
      const results: Sourced<ContextItem[]>[] = await Promise.all([
        fetchSigpac(ref, plot),
        fetchMvmc(plot, undefined, base),
        fetchNatura(plot),
        fetchProtected(plot),
        fetchFires(plot),
        fetchGeology(plot),
        fetchWater(plot),
      ]);
      for (const r of results) {
        const items = r.value?.map((i) => `${i.title} | ${i.detail} | ${i.date} | ${i.share?.toFixed(3)}`);
        console.info(ref, r.source, r.status, r.date, items);
      }
      expect(results.filter((r) => r.status === 'error').map((r) => r.source)).toEqual([]);
      expect(results[0]?.value?.reduce((s, i) => s + (i.share ?? 0), 0)).toBeGreaterThan(0.9);
    },
  );
});
