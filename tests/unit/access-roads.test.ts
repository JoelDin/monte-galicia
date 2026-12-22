import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { computeAccess, fetchRoads, findAccess } from '../../src/access';
import {
  classifyIgn,
  classifyOsm,
  geographicBox,
  parseIgnRoads,
  parseOverpass,
} from '../../src/access/roads';
import type { IgnPage } from '../../src/access/roads';
import type { BBox, MultiPolygon, RoadSegment, XY } from '../../src/domain/types';
import { toLonLat } from '../../src/lib/crs';

const fixture = (name: string) => readFileSync(`tests/fixtures/access/${name}`, 'utf8');
const page = JSON.parse(fixture('ign-roadlink.json')) as IgnPage;

interface Expected {
  id: string;
  distance: number;
  bearing: number | null;
  point: XY | null;
}
interface PlotFixture {
  ref14: string;
  geometry: MultiPolygon;
  /** Computed with shapely and the pyproj geodesic, independently of this code. */
  expected: { nearest: Expected; nearestPaved: Expected | null };
}
const plots = JSON.parse(fixture('plots.json')) as PlotFixture[];

const square = (x: number, y: number, size: number): XY[] => [
  [x, y],
  [x + size, y],
  [x + size, y + size],
  [x, y + size],
  [x, y],
];
const O: XY = [617000, 4837000];
const at = (x: number, y: number): XY => [O[0] + x, O[1] + y];
const road = (id: string, line: XY[], extra: Partial<RoadSegment> = {}): RoadSegment => ({
  id,
  line,
  kind: 'road',
  paved: true,
  name: null,
  source: 'ign-transportes',
  ...extra,
});
const plot: MultiPolygon = [[square(...at(0, 0), 100)]];

describe('nearest road on real data', () => {
  const roads = parseIgnRoads(page);

  it.each(plots)('$ref14 matches shapely', ({ geometry, expected }) => {
    const { nearest, nearestPaved } = computeAccess(geometry, roads);
    for (const [actual, wanted] of [
      [nearest, expected.nearest],
      [nearestPaved, expected.nearestPaved],
    ] as const) {
      if (!wanted) {
        expect(actual).toBeNull();
        continue;
      }
      expect(actual!.road.id).toBe(wanted.id);
      expect(actual!.walkDistance).toBeCloseTo(wanted.distance, 3);
      if (wanted.bearing === null) expect(actual!.bearing).toBeNull();
      else expect(Math.abs(actual!.bearing! - wanted.bearing)).toBeLessThan(0.05);
      if (wanted.point) {
        expect(actual!.point[0]).toBeCloseTo(wanted.point[0], 2);
        expect(actual!.point[1]).toBeCloseTo(wanted.point[1], 2);
      }
    }
  });
});

describe('computeAccess', () => {
  it('measures to the middle of a side and gives the direction to the plot', () => {
    const { nearest, nearestPaved } = computeAccess(plot, [road('a', [at(-30, 50), at(-80, 50)])]);
    expect(nearest).toMatchObject({ walkDistance: 30, point: at(-30, 50), boundaryPoint: at(0, 50) });
    expect(nearest!.bearing).toBeCloseTo(91.0, 1);
    expect(nearestPaved).toBeNull();
  });

  it('ignores footpaths and offers the paved road apart', () => {
    const { nearest, nearestPaved } = computeAccess(plot, [
      road('path', [at(-1, 0), at(-1, 100)], { kind: 'path', paved: false }),
      road('track', [at(-5, 0), at(-5, 100)], { kind: 'track', paved: false }),
      road('unknown', [at(-7, 0), at(-7, 100)], { paved: null }),
      road('road', [at(-40, 0), at(-40, 100)]),
    ]);
    expect(nearest).toMatchObject({ walkDistance: 5, road: { id: 'track' } });
    expect(nearestPaved).toMatchObject({ walkDistance: 40, road: { id: 'road' } });
  });

  it('returns nulls without drivable roads', () => {
    expect(computeAccess(plot, [])).toEqual({ nearest: null, nearestPaved: null });
    expect(computeAccess(plot, [road('p', [at(0, 0), at(1, 1)], { kind: 'path' })]).nearest).toBeNull();
  });

  it('uses the boundary point where a road crosses the plot', () => {
    const { nearest } = computeAccess(plot, [road('x', [at(-50, 50), at(150, 50)])]);
    expect(nearest).toMatchObject({ walkDistance: 0, bearing: null });
    expect(nearest!.boundaryPoint).toEqual(nearest!.point);
    expect([O[0], O[0] + 100]).toContain(nearest!.point[0]);
  });

  it('accepts a road that only touches a vertex and one that runs along the boundary', () => {
    expect(computeAccess(plot, [road('v', [at(100, 100), at(200, 200)])]).nearest).toMatchObject({
      walkDistance: 0,
      point: at(100, 100),
    });
    expect(computeAccess(plot, [road('e', [at(20, 0), at(60, 0)])]).nearest!.walkDistance).toBe(0);
  });

  it('uses the point nearest to the centre when the whole road is inside', () => {
    const { nearest } = computeAccess(plot, [road('in', [at(40, 20), at(40, 80)])]);
    expect(nearest).toMatchObject({ walkDistance: 0, bearing: null, point: at(40, 50) });
  });

  it('prefers a paved road among those that touch the plot', () => {
    const track = road('t', [at(-10, 50), at(10, 50)], { kind: 'track', paved: false });
    const paved = road('r', [at(90, 99), at(110, 99)]);
    expect(computeAccess(plot, [track, paved]).nearest!.road.id).toBe('r');
    expect(computeAccess(plot, [paved, track]).nearest!.road.id).toBe('r');
  });

  it('treats a hole as outside the plot', () => {
    const holed: MultiPolygon = [[square(...at(0, 0), 100), square(...at(30, 30), 40)]];
    const { nearest } = computeAccess(holed, [road('h', [at(45, 50), at(55, 50)])]);
    expect(nearest!.walkDistance).toBeCloseTo(15, 9);
  });

  it('considers every part of the plot', () => {
    const two: MultiPolygon = [...plot, [square(...at(500, 0), 50)]];
    const { nearest } = computeAccess(two, [road('m', [at(490, -10), at(490, 60)])]);
    expect(nearest).toMatchObject({ walkDistance: 10 });
    expect(nearest!.boundaryPoint[0]).toBe(O[0] + 500);
  });
});

describe('road classes', () => {
  const ign = (form: string | null, surfacecategory = 'paved', functionalclass: string | null = null) =>
    classifyIgn({
      formofway_href: form && `http://inspire.ec.europa.eu/codelist/FormOfWayValue/${form}`,
      surfacecategory,
      functionalclass,
    });

  it('maps the IGN classes', () => {
    expect(ign('singleCarriageway')).toBe('road');
    expect(ign('dualCarriageway')).toBe('road');
    expect(ign('tractorRoad', 'unpaved')).toBe('track');
    expect(ign(null, 'unpaved')).toBe('track');
  });

  it('never offers motorways, their branches or non-motorised ways', () => {
    expect([ign('motorway'), ign('freeway')]).toEqual([null, null]);
    expect([ign('slipRoad', 'paved', 'mainRoad'), ign('dualCarriageway', 'paved', 'mainRoad')]).toEqual([
      null,
      null,
    ]);
    expect(['walkway', 'bicycleRoad', 'pedestrianZone', 'somethingNew'].map((f) => ign(f))).toEqual(
      Array(4).fill('path'),
    );
    expect(ign(null, 'paved')).toBe('path');
  });

  it('maps the OSM classes and respects access restrictions', () => {
    expect(classifyOsm({ highway: 'track' })).toBe('track');
    expect(classifyOsm({ highway: 'residential' })).toBe('road');
    expect(classifyOsm({ highway: 'steps' })).toBe('path');
    for (const tags of [
      { highway: 'motorway' },
      { highway: 'proposed' },
      { highway: 'trunk', motorroad: 'yes' },
      { highway: 'service', access: 'private' },
      { highway: 'track', motor_vehicle: 'no' },
      { highway: 'primary', tunnel: 'yes' },
    ] as Record<string, string>[]) {
      expect(classifyOsm(tags)).toBeNull();
    }
    expect(classifyOsm({ highway: 'track', access: 'no', motor_vehicle: 'yes' })).toBe('track');
  });

  it('reads Overpass ways as lon, lat and leaves unknown surfaces as null', () => {
    const [lon, lat] = toLonLat(O);
    const way = (id: number, tags: Record<string, string>) => ({
      type: 'way',
      id,
      tags,
      geometry: [{ lat, lon }, null, { lat: lat + 0.001, lon }],
    });
    const roads = parseOverpass({
      elements: [
        way(1, { highway: 'unclassified', name: 'Rúa' }),
        way(2, { highway: 'track', surface: 'gravel' }),
        way(3, { highway: 'secondary', ref: 'LU-1' }),
      ],
    });
    expect(roads.map((r) => [r.id, r.paved, r.name])).toEqual([
      ['osm/way/1', null, 'Rúa'],
      ['osm/way/2', false, null],
      ['osm/way/3', true, 'LU-1'],
    ]);
    expect(roads[0]!.line[0]![0]).toBeCloseTo(O[0], 3);
    expect(roads[0]!.line[0]![1]).toBeCloseTo(O[1], 3);
  });
});

describe('searching the services', () => {
  afterEach(() => vi.unstubAllGlobals());

  /** Serves a synthetic network and records the URLs. */
  function serve(handler: (url: URL) => { status?: number; body: string }) {
    const urls: URL[] = [];
    vi.stubGlobal('fetch', async (input: string) => {
      const url = new URL(input);
      urls.push(url);
      const { status = 200, body } = handler(url);
      return new Response(body, { status });
    });
    return urls;
  }
  const feature = (id: string, line: XY[], form = 'singleCarriageway', surface = 'paved') => ({
    id,
    properties: {
      formofway_href: `http://inspire.ec.europa.eu/codelist/FormOfWayValue/${form}`,
      surfacecategory: surface,
      functionalclass: null,
    },
    geometry: { type: 'LineString', coordinates: line.map((p) => [...toLonLat(p)]) },
  });
  const collection = (features: unknown[], next?: string) =>
    JSON.stringify({ type: 'FeatureCollection', features, links: next ? [{ rel: 'next', href: next }] : [] });
  // Each test uses its own plot because simultaneous equal URLs are shared.
  const plotAt = (x: number): MultiPolygon => [[square(...at(x, 0), 100)]];

  it('asks for a box that contains the whole UTM rectangle', () => {
    const bbox: BBox = [617000, 4837000, 623000, 4843000];
    const [w, s, e, n] = geographicBox(bbox);
    for (let i = 0; i <= 100; i++) {
      const t = (i / 100) * 6000;
      for (const p of [at(t, 0), at(t, 6000), at(0, t), at(6000, t)]) {
        const [lon, lat] = toLonLat(p);
        expect(lon > w && lon < e && lat > s && lat < n).toBe(true);
      }
    }
  });

  it('widens the search when the road found is further than the radius', async () => {
    // The service may return roads beyond the 300 m asked for; one at 350 m is not proven until 800 m.
    const urls = serve(() => ({ body: collection([feature('far', [at(450, 0), at(450, 100)])]) }));
    const r = await findAccess(plotAt(0));
    expect(urls).toHaveLength(2);
    expect(r).toMatchObject({ status: 'ok', source: 'ign-transportes', value: { searchedRadius: 800 } });
    expect(r.value!.nearest!.walkDistance).toBeCloseTo(350, 2);
  });

  it('keeps looking for a paved road after finding a track', async () => {
    const track = feature('t', [at(1110, 0), at(1110, 100)], 'tractorRoad', 'unpaved');
    const paved = feature('r', [at(1600, 0), at(1600, 100)]);
    const urls = serve((url) => {
      const width =
        Number(url.searchParams.get('bbox')!.split(',')[2]) -
        Number(url.searchParams.get('bbox')!.split(',')[0]);
      return { body: collection(width > 0.015 ? [track, paved] : [track]) };
    });
    const { value } = await findAccess(plotAt(1000));
    expect(urls).toHaveLength(2);
    expect(value!.nearest!.road.id).toBe('t');
    expect(value!.nearestPaved!.walkDistance).toBeCloseTo(500, 2);
  });

  it('is "missing" when there is no road within 3 km', async () => {
    const urls = serve(() => ({ body: collection([]) }));
    const r = await findAccess(plotAt(2000));
    expect(r).toMatchObject({ value: null, status: 'missing' });
    expect(urls).toHaveLength(4);
  });

  it('follows the pages and rejects a list that never ends', async () => {
    const next = 'https://api-features.idee.es/collections/roadlink/items?f=json&offset=1000&t=';
    const urls = serve((url) =>
      url.searchParams.has('offset')
        ? { body: collection([feature('b', [at(3101, 0), at(3101, 9)])]) }
        : { body: collection([feature('a', [at(3150, 0), at(3150, 9)])], `${next}1`) },
    );
    const { roads } = await fetchRoads([...at(3000, 0), ...at(3100, 100)] as unknown as BBox);
    expect(roads.map((r) => r.id)).toEqual(['a', 'b']);
    expect(urls).toHaveLength(2);

    serve((url) =>
      url.host === 'overpass-api.de'
        ? { status: 400, body: '' }
        : { body: collection([], `${next}${Math.random()}`) },
    );
    await expect(fetchRoads([...at(3200, 0), ...at(3300, 100)] as unknown as BBox)).rejects.toMatchObject({
      code: 'bad-response',
      source: 'ign-transportes',
    });
  }, 15_000);

  it('falls back to OpenStreetMap when IGN fails', async () => {
    const [lon, lat] = toLonLat(at(4110, 50));
    serve((url) =>
      url.host === 'overpass-api.de'
        ? {
            body: JSON.stringify({
              elements: [
                {
                  type: 'way',
                  id: 7,
                  tags: { highway: 'residential', surface: 'asphalt' },
                  geometry: [
                    { lon, lat },
                    { lon: lon + 0.001, lat },
                  ],
                },
              ],
            }),
          }
        : { status: 503, body: '' },
    );
    const r = await findAccess(plotAt(4000));
    expect(r).toMatchObject({ status: 'ok', source: 'osm', value: { source: 'osm' } });
    expect(r.value!.nearest!.walkDistance).toBeCloseTo(10, 1);
  }, 15_000);

  it('reports an error, not a missing value, when both services answer with errors in disguise', async () => {
    serve((url) => ({
      body: url.host === 'overpass-api.de' ? '<html>Error: too busy</html>' : '{"code":"NoApplicableCode"}',
    }));
    const r = await findAccess(plotAt(5000));
    expect(r).toMatchObject({ value: null, status: 'error', source: 'ign-transportes' });
  }, 15_000);

  it('rejects when aborted', async () => {
    serve(() => ({ body: collection([]) }));
    const controller = new AbortController();
    controller.abort();
    await expect(findAccess(plotAt(6000), controller.signal)).rejects.toMatchObject({ code: 'aborted' });
  });
});
