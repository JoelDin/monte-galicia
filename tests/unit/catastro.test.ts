import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { multiPolygonArea } from '../../src/lib/geometry';
import {
  fetchAttributes,
  fetchBuildings,
  fetchNeighbours,
  fetchParcel,
  findByPoint,
  findByPolygonParcel,
  listMunicipalities,
  sedeUrl,
  tileBBox,
} from '../../src/services/catastro';
import { parseSurfaces } from '../../src/services/catastro/gml';

// Every fixture is an unmodified answer of the real services.
const fixture = (name: string) => readFileSync(`tests/fixtures/catastro/${name}`);
const requests: string[] = [];
let answer: (url: string) => string | Error = () => new Error('unexpected request');

beforeEach(() => {
  requests.length = 0;
  vi.stubGlobal('fetch', async (url: string) => {
    requests.push(url);
    const file = answer(url);
    if (file instanceof Error) throw file;
    return new Response(new Uint8Array(fixture(file)));
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('fetchParcel', () => {
  it('reads a parcel', async () => {
    answer = () => 'parcel-27025A04100006.xml';
    const p = await fetchParcel('27025A04100006');
    expect(p).toMatchObject({
      ref14: '27025A04100006',
      officialArea: 264246,
      validFrom: '2011-07-29',
      referencePoint: [616717.84, 4836218.64],
    });
    expect(p.geometry[0]![0]).toHaveLength(255);
    expect(p.geometry[0]![0]![0]).toEqual([616336.73, 4836219.15]);
    expect(requests).toEqual([
      'https://ovc.catastro.meh.es/INSPIRE/wfsCP.aspx?service=WFS&version=2.0.0&request=GetFeature&SRSNAME=EPSG:25829&STOREDQUERIE_ID=GetParcel&REFCAT=27025A04100006',
    ]);
  });

  it('keeps holes', async () => {
    answer = () => 'parcel-27025A00100155.xml';
    const p = await fetchParcel('27025A00100155');
    expect(p.geometry.map((rings) => rings.length)).toEqual([2]);
    expect(Math.abs(multiPolygonArea(p.geometry) - p.officialArea!)).toBeLessThan(1);
  });

  it('takes the area of multi-part parcels from the data service', async () => {
    answer = (url) => (url.includes('wfsCP') ? 'parcel-27025A02900001.xml' : 'dnprc-multipart.json');
    const p = await fetchParcel('27025A02900001');
    expect(p.geometry).toHaveLength(4);
    // The WFS says 2840, which is only the last part.
    expect(p.officialArea).toBe(19802);
  });

  it('still returns a multi-part parcel when the data service fails', async () => {
    answer = (url) => (url.includes('wfsCP') ? 'parcel-27025A02900001.xml' : 'bbox-too-large.xml');
    expect((await fetchParcel('27025A02900001')).officialArea).toBeNull();
  });

  it('distinguishes a missing parcel from other exceptions', async () => {
    answer = () => 'parcel-not-found.xml';
    await expect(fetchParcel('27025A04109999')).rejects.toMatchObject({ code: 'not-found' });
    expect(requests).toHaveLength(1);
    answer = () => 'bbox-too-large.xml';
    await expect(fetchParcel('27025A04100006')).rejects.toMatchObject({ code: 'bad-response' });
    answer = () => new TypeError('Failed to fetch');
    await expect(fetchParcel('27025A04100006')).rejects.toMatchObject({ code: 'network' });
  });
});

describe('fetchNeighbours', () => {
  it('splits large boxes', () => {
    expect(tileBBox([0, 0, 800, 900])).toEqual([[0, 0, 800, 900]]);
    const tiles = tileBBox([0, 0, 1500, 2500]);
    expect(tiles).toHaveLength(6);
    for (const [a, b, c, d] of tiles) expect(Math.max(c - a, d - b)).toBeLessThanOrEqual(1000);
    const many = tileBBox([0, 0, 5000, 5000]);
    expect(many).toHaveLength(9);
    expect(many[0]).toEqual([2000, 2000, 3000, 3000]);
  });

  it('removes duplicates and accepts empty areas', async () => {
    answer = () => 'parcel-27025A04100006.xml';
    expect(await fetchNeighbours([616000, 4835000, 617800, 4836000])).toHaveLength(1);
    expect(requests).toHaveLength(2);
    answer = () => 'bbox-empty.xml';
    expect(await fetchNeighbours([610000, 4860000, 610500, 4860500])).toEqual([]);
  });
});

describe('fetchBuildings', () => {
  const plot = parseSurfaces(fixture('parcel-27025A04100006.xml').toString('latin1'));

  it('keeps only the buildings of the plot when searching by area', async () => {
    answer = () => 'buildings-bbox.xml';
    const byArea = await fetchBuildings(plot);
    expect(byArea.value?.map((b) => b.id)).toEqual(['27025A04100006']);
    answer = () => 'building.xml';
    const byRef = await fetchBuildings(plot, undefined, '27025A04100006');
    expect(byRef.value).toEqual(byArea.value);
    expect(byRef).toMatchObject({ status: 'ok', source: 'catastro-edificios' });
    expect(byRef.value?.[0]).toMatchObject({ use: '3_industrial', floors: null, builtArea: 543, year: 1977 });
  });

  it('answers an empty list when there are none', async () => {
    answer = () => 'buildings-empty.xml';
    expect(await fetchBuildings(plot, undefined, '27025A05600002')).toMatchObject({
      status: 'ok',
      value: [],
    });
  });

  it('reports a failure without throwing', async () => {
    answer = () => new TypeError('Failed to fetch');
    expect(await fetchBuildings(plot, undefined, '27025A04100006')).toMatchObject({
      status: 'error',
      value: null,
    });
  });
});

describe('fetchAttributes', () => {
  it('reads a parcel with one unit', async () => {
    answer = () => 'dnprc-single.json';
    const a = await fetchAttributes('27025A00400386');
    expect(requests).toHaveLength(1);
    expect(a.value).toEqual({
      municipality: 'XOVE',
      province: 'LUGO',
      polygon: '4',
      parcel: '386',
      placeName: 'SOBRE MUIÑO',
      address: 'Polígono 4 Parcela 386 SOBRE MUIÑO. XOVE (LUGO)',
      class: 'RU',
      use: 'Agrario',
      crops: [{ code: '0', cropCode: 'PD', crop: 'PRADOS O PRADERAS', intensity: '02', area: 301 }],
      units: [
        {
          ref20: '27025A004003860000JO',
          class: 'RU',
          use: 'Agrario',
          builtArea: 0,
          year: null,
          address: 'Polígono 4 Parcela 386 SOBRE MUIÑO. XOVE (LUGO)',
        },
      ],
    });
  });

  it('asks for each unit to get the crops', async () => {
    answer = (url) =>
      url.endsWith('0000JY')
        ? 'dnprc-unit-rustic.json'
        : url.endsWith('0001KU')
          ? 'dnprc-unit-urban.json'
          : 'dnprc-list.json';
    const a = await fetchAttributes('27025A04100006');
    expect(requests).toHaveLength(3);
    expect(a.value?.crops.map((c) => [c.code, c.crop, c.area])).toEqual([
      ['a', 'EUCALIPTUS', 108664],
      ['b', 'IMPRODUCTIVO', 151630],
      ['c', 'PASTOS', 1454],
      ['d', 'EUCALIPTUS', 1958],
    ]);
    expect(a.value).toMatchObject({ class: 'RU', use: 'Agrario', placeName: 'ABELLEIRA' });
    expect(a.value?.units.map((u) => [u.class, u.use, u.builtArea, u.year])).toEqual([
      ['RU', 'Agrario', 0, null],
      ['UR', 'Industrial', 543, 1977],
    ]);
  });

  it('separates missing data from failures', async () => {
    answer = () => 'dnppp-not-found.json';
    expect(await fetchAttributes('27025A04109999')).toMatchObject({ status: 'missing', value: null });
    answer = () => 'parcel-not-found.xml';
    expect(await fetchAttributes('27025A04100006')).toMatchObject({ status: 'error', value: null });
  });

  it('rejects when aborted', async () => {
    await expect(fetchAttributes('27025A04100006', AbortSignal.abort())).rejects.toMatchObject({
      code: 'aborted',
    });
  });
});

describe('searches', () => {
  const xove = { name: 'Xove', province: 'LUGO', provinceCode: '27', code: '025' };

  it('finds by polygon and parcel', async () => {
    answer = () => 'dnppp-list.json';
    expect((await findByPolygonParcel(xove, '41', ' 6 ')).map((p) => p.ref14)).toEqual(['27025A04100006']);
    expect(requests[0]).toContain(
      'CodigoProvincia=27&CodigoMunicipio=25&CodigoMunicipioINE=&Poligono=41&Parcela=6',
    );
    answer = () => 'dnppp-not-found.json';
    await expect(findByPolygonParcel(xove, '41', '9999')).rejects.toMatchObject({ code: 'not-found' });
  });

  it('asks for Pontevedra in the towns of the Vigo office', async () => {
    answer = () => 'dnppp-list.json';
    await findByPolygonParcel({ ...xove, name: 'Baiona', provinceCode: '54', code: '003' }, '34', '5');
    expect(requests[0]).toContain('CodigoProvincia=36&CodigoMunicipio=3&');
  });

  it('finds by point', async () => {
    answer = () => 'rccoor.json';
    expect(await findByPoint([616717.84, 4836218.64])).toBe('27025A04100006');
    expect(requests[0]).toContain('SRS=EPSG:25829&CoorX=616717.84&CoorY=4836218.64');
    answer = () => 'rccoor-none.json';
    await expect(findByPoint([610000, 4860000])).rejects.toMatchObject({ code: 'not-found' });
  });

  it('lists municipalities with their official names', async () => {
    answer = () => 'municipalities-36.json';
    const list = await listMunicipalities('36');
    expect(list).toHaveLength(63);
    expect(list).toContainEqual({
      name: 'A Cañiza',
      province: 'PONTEVEDRA',
      provinceCode: '36',
      code: '009',
    });
  });

  it('links to the Sede Electrónica', () => {
    expect(sedeUrl('27025A05600002')).toBe(
      'https://www1.sedecatastro.gob.es/CYCBienInmueble/OVCListaBienes.aspx?rc1=27025A0&rc2=5600002',
    );
  });
});
