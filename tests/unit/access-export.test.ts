import { afterEach, describe, expect, it, vi } from 'vitest';
import { downloadText, toGeoJson, toGpx, toKml } from '../../src/access';
import type { ExportData } from '../../src/access';
import type { XY } from '../../src/domain/types';

// Corners with their WGS84 position from pyproj: [617000, 4837000] is 43.6767974 N, 7.5485395 W.
const box = (x: number, y: number, size: number): XY[] => [
  [x, y],
  [x + size, y],
  [x + size, y + size],
  [x, y + size],
  [x, y],
];
const E = 617000;
const N = 4837000;

const data: ExportData = {
  plots: [
    // Clockwise exterior and counter-clockwise hole: the wrong way round for GeoJSON.
    {
      ref14: '27025A00000001',
      name: 'Monte <A> & "B"',
      geometry: [[box(E, N, 100).toReversed(), box(E + 30, N + 30, 40)], [box(E + 500, N, 50)]],
    },
    { ref14: '27025A00000002', name: 'Simple', geometry: [[box(E, N + 500, 50)]] },
  ],
  access: {
    point: [E, N],
    boundaryPoint: [E, N],
    walkDistance: 0,
    bearing: null,
    road: { id: 'r', line: [], kind: 'road', paved: true, name: null, source: 'osm' },
  },
  central: [E + 10, N + 10],
  generatedAt: '2026-12-22T10:00:00.000Z',
  notes: 'Lindes do Catastro & non topográficos\u0001',
  labels: { access: 'Acceso', central: 'Punto central' },
};

function parseXml(text: string): Document {
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  expect(doc.getElementsByTagName('parsererror')).toHaveLength(0);
  return doc;
}

const signedArea = (ring: number[][]) =>
  ring.slice(1).reduce((s, [x, y], i) => s + (ring[i]![0]! * y! - x! * ring[i]![1]!), 0) / 2;

describe('GPX', () => {
  const doc = parseXml(toGpx(data));

  it('has the order required by the schema', () => {
    const names = [...doc.documentElement.children].map((e) => e.nodeName);
    expect(names).toEqual(['metadata', 'wpt', 'wpt', 'trk', 'trk', 'trk', 'trk']);
    expect([...doc.querySelector('metadata')!.children].map((e) => e.nodeName)).toEqual([
      'name',
      'desc',
      'copyright',
      'time',
    ]);
    expect(doc.documentElement.namespaceURI).toBe('http://www.topografix.com/GPX/1/1');
  });

  it('writes latitude and longitude in their attributes', () => {
    const wpt = doc.querySelector('wpt')!;
    expect(wpt.getAttribute('lat')).toBe('43.6767974');
    expect(wpt.getAttribute('lon')).toBe('-7.5485395');
    expect(wpt.querySelector('name')!.textContent).toBe('Acceso');
  });

  it('writes every ring as a closed track', () => {
    for (const trk of doc.querySelectorAll('trk')) {
      const pts = [...trk.querySelectorAll('trkpt')].map(
        (p) => `${p.getAttribute('lat')} ${p.getAttribute('lon')}`,
      );
      expect(pts).toHaveLength(5);
      expect(pts[0]).toBe(pts[4]);
    }
  });

  it('escapes text, drops illegal characters and credits the sources', () => {
    expect(doc.querySelector('trk > name')!.textContent).toBe('Monte <A> & "B"');
    expect(doc.querySelector('metadata > desc')!.textContent).toBe('Lindes do Catastro & non topográficos');
    const credit = doc.querySelector('copyright')!.getAttribute('author');
    expect(credit).toContain('Dirección General del Catastro');
    expect(credit).toContain('OpenStreetMap');
  });
});

describe('KML', () => {
  const doc = parseXml(toKml(data));
  const placemarks = [...doc.querySelectorAll('Placemark')];

  it('writes parts and holes', () => {
    expect(placemarks).toHaveLength(4);
    expect(placemarks[0]!.querySelectorAll('MultiGeometry > Polygon')).toHaveLength(2);
    expect(placemarks[0]!.querySelectorAll('innerBoundaryIs')).toHaveLength(1);
    expect(placemarks[1]!.querySelectorAll('MultiGeometry')).toHaveLength(0);
  });

  it('writes lon,lat,altitude', () => {
    expect(placemarks[2]!.querySelector('coordinates')!.textContent).toBe('-7.5485395,43.6767974,0');
    for (const c of doc.querySelectorAll('coordinates')) {
      for (const [lon, lat, z] of c.textContent!.split(' ').map((t) => t.split(',').map(Number))) {
        expect([Math.round(lon! * 10), Math.round(lat! * 10), z]).toEqual([-75, 437, 0]);
      }
    }
  });

  it('only refers to styles that exist and uses eight-digit colours', () => {
    const ids = [...doc.querySelectorAll('Style')].map((s) => `#${s.getAttribute('id')}`);
    for (const s of doc.querySelectorAll('styleUrl')) expect(ids).toContain(s.textContent);
    for (const c of doc.querySelectorAll('color')) expect(c.textContent).toMatch(/^[0-9a-f]{8}$/);
  });
});

describe('GeoJSON', () => {
  interface Feature {
    id?: string;
    properties: { kind: string };
    geometry: { type: string; coordinates: unknown };
  }
  const json = JSON.parse(toGeoJson(data)) as { type: string; notes: string; features: Feature[] };

  it('follows the right-hand rule and closes the rings', () => {
    const multi = json.features[0]!.geometry.coordinates as number[][][][];
    expect(json.features[0]!.geometry.type).toBe('MultiPolygon');
    expect(signedArea(multi[0]![0]!)).toBeGreaterThan(0);
    expect(signedArea(multi[0]![1]!)).toBeLessThan(0);
    for (const ring of multi.flat()) expect(ring[0]).toEqual(ring[ring.length - 1]);
    expect(json.features[1]!.geometry.type).toBe('Polygon');
  });

  it('writes [longitude, latitude] with seven decimals', () => {
    const access = json.features.find((f) => f.properties.kind === 'access')!;
    expect(access.geometry.coordinates).toEqual([-7.5485395, 43.6767974]);
  });

  it('leaves out absent points', () => {
    const bare = JSON.parse(
      toGeoJson({ ...data, access: null, central: null, notes: undefined }),
    ) as typeof json;
    expect(bare.features).toHaveLength(2);
    expect(bare).not.toHaveProperty('notes');
  });
});

describe('downloadText', () => {
  afterEach(() => vi.restoreAllMocks());

  it('clicks a temporary link with the file name', async () => {
    let blob: Blob | null = null;
    URL.createObjectURL = (b: Blob) => ((blob = b), 'blob:test');
    URL.revokeObjectURL = () => undefined;
    let clicked = '';
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      clicked = `${this.download} ${this.href}`;
    });
    downloadText('monte.gpx', 'application/gpx+xml', '<gpx/>');
    expect(clicked).toBe('monte.gpx blob:test');
    expect(blob!.type).toBe('application/gpx+xml;charset=utf-8');
    expect(document.querySelector('a')).toBeNull();
  });
});
