import { existsSync, readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MultiPolygon, XY } from '../../src/domain/types';
import { multiPolygonArea } from '../../src/lib/geometry';
import { parseSurfaces } from '../../src/services/catastro/gml';
import {
  fetchFires,
  fetchGeology,
  fetchMvmc,
  fetchNatura,
  fetchProtected,
  fetchSigpac,
  fetchWater,
  lineDistance,
} from '../../src/services/context';
import { fromEsriRings, fromGeoJson, fromWkt } from '../../src/services/context/convert';

const plotOf = (ref: string) =>
  parseSurfaces(readFileSync(`tests/fixtures/catastro/parcel-${ref}.xml`, 'latin1'));
const box = (a: number, b: number, c: number, d: number): MultiPolygon => [
  [
    [
      [a, b],
      [c, b],
      [c, d],
      [a, d],
      [a, b],
    ],
  ],
];

const requests: string[] = [];
let answer: (url: string) => string = () => '';

beforeEach(() => {
  requests.length = 0;
  vi.stubGlobal('fetch', async (url: string) => {
    requests.push(url);
    const file = answer(url);
    if (!existsSync(file)) return new Response('', { status: 404 });
    return new Response(new Uint8Array(readFileSync(file)));
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
});
const context = (name: string) => `tests/fixtures/context/${name}`;

describe('SIGPAC', () => {
  const plot = plotOf('27025A04100006');

  it('groups the land uses of the plot', async () => {
    answer = (url) => context(url.includes('codigossigpac') ? 'sigpac-codes.json' : 'sigpac.json');
    const r = await fetchSigpac('27025A04100006', plot);
    expect(requests[0]).toMatch(/recinfoparc\/27\/25\/0\/0\/41\/6\.json$/);
    expect(r.value?.map((i) => [i.detail, i.title])).toEqual([
      ['IM', 'IMPRODUCTIVOS'],
      ['FO', 'FORESTAL'],
    ]);
    // Shapely: 0.69573 and 0.30286.
    expect(r.value![0]!.share).toBeCloseTo(0.6957, 3);
    expect(r.value![1]!.share).toBeCloseTo(0.3029, 3);
  });

  it('has nothing for urban or renumbered parcels', async () => {
    expect(await fetchSigpac('3398077PJ2339N', plot)).toMatchObject({ status: 'missing', value: null });
    expect(requests).toEqual([]);
    answer = (url) => context(url.includes('codigossigpac') ? 'sigpac-codes.json' : 'sigpac.json');
    const elsewhere = await fetchSigpac('27025A04100006', plotOf('27025A05600002'));
    expect(elsewhere).toMatchObject({ status: 'missing', value: null });
  });
});

describe('montes veciñais (real static tiles)', () => {
  const base = 'https://example.org/monte-galicia/data/mvmc/';
  beforeEach(() => {
    answer = (url) => `public/data/mvmc/${url.replace(base, '').replace(/\?.*/, '')}`;
  });

  it('finds the monte that covers a plot', async () => {
    const r = await fetchMvmc(plotOf('27025A05600002'), undefined, base);
    expect(r).toMatchObject({ status: 'ok', date: '2025-12', source: 'xunta-mvmc' });
    expect(r.value).toHaveLength(1);
    expect(r.value![0]).toMatchObject({
      title: 'COSTA DE LAXA MOURA',
      detail: 'MONTE · Xove',
      date: '1981-11-16',
    });
    // 1.0 with the original shapefile, before simplifying.
    expect(r.value![0]!.share).toBeGreaterThan(0.995);
    expect(requests.length).toBeLessThan(8);
  });

  it('answers an empty list elsewhere, and an error if the files are missing', async () => {
    const plot = plotOf('27025A04100006');
    expect(await fetchMvmc(plot, undefined, base)).toMatchObject({ status: 'ok', value: [] });
    answer = () => 'missing';
    expect((await fetchMvmc(plot, undefined, `${base}other/`)).value).toBeNull();
  });
});

describe('protected areas', () => {
  const area = box(612000, 4826000, 614000, 4829000);

  it('reads Natura 2000 and national designations', async () => {
    answer = () => context('natura.json');
    const natura = await fetchNatura(area);
    expect(natura.date).toBe('2024-12-11');
    expect(natura.value).toHaveLength(1);
    expect(natura.value![0]).toMatchObject({ title: 'Río Landro', detail: 'ZEC ES1120012' });
    expect(natura.value![0]!.share).toBeCloseTo(0.018357, 3);
    answer = () => context('cdda.json');
    const cdda = await fetchProtected(area);
    expect(cdda.value![0]).toMatchObject({ title: 'Río Landro', detail: 'ES112012', date: '2004' });
    expect(cdda.value![0]!.share).toBeCloseTo(0.018357, 3);
  });

  it('treats an XML or ArcGIS error with HTTP 200 as a failure', async () => {
    answer = () => 'tests/fixtures/catastro/bbox-too-large.xml';
    expect(await fetchNatura(area)).toMatchObject({ status: 'error', value: null });
  });
});

describe('fires', () => {
  it('computes the burnt share and asks latitude first', async () => {
    answer = () => context('fires.json');
    const r = await fetchFires(box(648410, 4769576, 649410, 4769976));
    expect(requests[0]).toMatch(/bbox=43\.\d+,-7\.\d+,43\.\d+,-7\.\d+,urn/);
    expect(r.value).toHaveLength(1);
    expect(r.value![0]).toMatchObject({ title: 'Baleira', detail: '39 ha', date: '2016-09-07' });
    expect(r.value![0]!.share).toBeCloseTo(0.26778, 3);
  });

  it('answers an empty list, not "missing", when there are none', async () => {
    answer = () => context('fires-none.json');
    expect(await fetchFires(plotOf('27025A04100006'))).toMatchObject({ status: 'ok', value: [] });
  });
});

describe('geology', () => {
  it('names the unit and its age', async () => {
    answer = () => context('geology.json');
    const r = await fetchGeology(plotOf('27025A04100006'));
    expect(r.value).toHaveLength(1);
    expect(r.value![0]!.title).toMatch(/^Filitas con cloritoide/);
    expect(r.value![0]!.detail).toBe('NEOPROTEROZOICO');
    expect(r.value![0]!.share).toBeCloseTo(1, 3);
  });
});

describe('water', () => {
  it('lists the courses within 100 m', async () => {
    answer = () => context('water.json');
    const r = await fetchWater(plotOf('27025A00400386'));
    expect(r.value?.map((i) => [i.title, i.detail])).toEqual([
      ['Rego dos Esparaños', '57 m'],
      ['', '87 m'],
    ]);
  });

  it('measures the distance from a line to a plot', () => {
    const plot = box(0, 0, 100, 100);
    const line = (...points: XY[]) => lineDistance(points, plot);
    expect(line([-50, 50], [150, 50])).toBe(0);
    expect(line([10, 10], [20, 20])).toBe(0);
    expect(line([-500, 130], [500, 130])).toBe(30);
    expect(line([140, 0], [140, 10])).toBe(40);
  });
});

describe('conversions', () => {
  it('assigns ArcGIS holes to their exterior', () => {
    const cw = (x: number, y: number, s: number) => [
      [x, y],
      [x, y + s],
      [x + s, y + s],
      [x + s, y],
      [x, y],
    ];
    const shape = fromEsriRings([cw(0, 0, 10), cw(100, 0, 10), cw(102, 2, 4).reverse()]);
    expect(shape.map((p) => p.length)).toEqual([1, 2]);
    expect(multiPolygonArea(shape)).toBe(184);
  });

  it('reads WKT and GeoJSON polygons', () => {
    const wkt =
      'MULTIPOLYGON(((-7 43,-6.9 43,-6.9 43.1,-7 43),(-6.95 43.02,-6.94 43.02,-6.94 43.03,-6.95 43.02)),((-8 43,-7.9 43,-7.9 43.1,-8 43)))';
    expect(fromWkt(wkt).map((p) => p.map((r) => r.length))).toEqual([[4, 4], [4]]);
    expect(fromWkt('POLYGON((-7 43,-6.9 43,-6.9 43.1,-7 43))')).toHaveLength(1);
    expect(fromGeoJson({ type: 'Point', coordinates: [0, 0] })).toEqual([]);
    expect(fromGeoJson(null)).toEqual([]);
  });
});
