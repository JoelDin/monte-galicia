import { ServiceError } from '../../domain/errors';
import type {
  BBox,
  Building,
  MultiPolygon,
  Municipality,
  Parcel,
  ParcelAttributes,
  Sourced,
  XY,
} from '../../domain/types';
import { bboxOf, interiorPoint, pointInMultiPolygon } from '../../lib/geometry';
import { DAY, fetchJson, fetchText } from '../../lib/http';
import { realProvince } from '../../lib/refcat';
import { municipalityName } from '../ferrado';
import {
  type DnpAnswer,
  type FoundPlot,
  type Json,
  parseDnp,
  parseMunicipalities,
  refAtPoint,
  plotsOf,
  toAttributes,
  validateDnp,
} from './dnp';
import { type ParsedBuilding, parseBuildings, parseParcels, validateGml } from './gml';
import { sourced } from './sourced';

const HOST = 'https://ovc.catastro.meh.es';
const WFS = { service: 'WFS', version: '2.0.0', request: 'GetFeature', SRSNAME: 'EPSG:25829' };
const DATA = `${HOST}/OVCServWeb/OVCWcfCallejero`;

/** The WFS rejects larger boxes ("Area of extension out of limits"). */
const MAX_TILE = 1000;
/** Tiles per query, to be polite with the service: 3 x 3 km. */
const MAX_TILES = 9;
/** Unit queries per parcel (a parcel with houses may have dozens of units). */
const MAX_UNITS = 12;

const PROVINCES = { '15': 'A CORUÑA', '27': 'LUGO', '32': 'OURENSE', '36': 'PONTEVEDRA' } as const;

const query = (params: Record<string, string>) =>
  Object.entries(params)
    .map(([k, v]) => `${k}=${encodeURIComponent(v).replaceAll('%3A', ':').replaceAll('%2C', ',')}`)
    .join('&');

function wfsUrl(service: 'wfsCP' | 'wfsBU', params: Record<string, string>): string {
  // "STOREDQUERIE_ID" is the spelling the service expects.
  return `${HOST}/INSPIRE/${service}.aspx?${query({ ...WFS, ...params })}`;
}

export async function fetchParcel(ref14: string, signal?: AbortSignal): Promise<Parcel> {
  const url = wfsUrl('wfsCP', { STOREDQUERIE_ID: 'GetParcel', REFCAT: ref14 });
  const r = await fetchText(url, { source: 'catastro-wfs', signal, validate: validateGml('catastro-wfs') });
  const parcel = parseParcels(r.data, r.fetchedAt).find((p) => p.ref14 === ref14);
  if (!parcel) throw new ServiceError('not-found', 'catastro-wfs');
  if (parcel.officialArea === null) {
    const officialArea = await registeredArea(ref14, signal);
    return { ...parcel, officialArea, areaSource: 'catastro-datos', ...(r.stale ? { stale: true } : {}) };
  }
  return { ...parcel, ...(r.stale ? { stale: true } : {}) };
}

/** Area of the whole parcel in the data service, for the multi-part ones. Null if it is not available. */
async function registeredArea(ref14: string, signal?: AbortSignal): Promise<number | null> {
  try {
    const main = await fetchDnp(ref14, signal);
    const unit = main.units[0];
    if (main.parcelArea !== null || !unit) return main.parcelArea;
    return (await fetchDnp(unit.ref20, signal)).parcelArea;
  } catch (e) {
    if (e instanceof ServiceError && e.code === 'aborted') throw e;
    return null;
  }
}

/** Boxes of up to 1 km that cover `bbox`; only the most central ones when there are too many. */
export function tileBBox([a, b, c, d]: BBox): BBox[] {
  const nx = Math.max(1, Math.ceil((c - a) / MAX_TILE));
  const ny = Math.max(1, Math.ceil((d - b) / MAX_TILE));
  const [w, h] = [(c - a) / nx, (d - b) / ny];
  const tiles: { box: BBox; distance: number }[] = [];
  for (let i = 0; i < nx; i++) {
    for (let j = 0; j < ny; j++) {
      // Whole metres: identical requests for nearly identical views hit the cache.
      const box = [a + i * w, b + j * h, a + (i + 1) * w, b + (j + 1) * h].map(Math.round) as [
        number,
        number,
        number,
        number,
      ];
      tiles.push({ box, distance: Math.hypot((i + 0.5 - nx / 2) * w, (j + 0.5 - ny / 2) * h) });
    }
  }
  tiles.sort((p, q) => p.distance - q.distance);
  return tiles.slice(0, MAX_TILES).map((t) => t.box);
}

/** Fetches every tile. Some may fail; it only throws when none answered. */
async function fetchTiles(
  service: 'wfsCP' | 'wfsBU',
  typenames: string,
  bbox: BBox,
  signal?: AbortSignal,
): Promise<{ xml: string; fetchedAt: string; stale: boolean }[]> {
  const source = service === 'wfsCP' ? 'catastro-wfs' : 'catastro-edificios';
  const results = await Promise.allSettled(
    tileBBox(bbox).map((box) =>
      fetchText(wfsUrl(service, { typenames, bbox: box.join(',') }), {
        source,
        signal,
        // Areas with very small plots take up to 20 s.
        timeoutMs: 45_000,
        retries: 0,
        validate: validateGml(source),
      }),
    ),
  );
  if (signal?.aborted) throw new ServiceError('aborted', source);
  const ok = results.filter((r) => r.status === 'fulfilled').map((r) => r.value);
  const failed = results.find((r) => r.status === 'rejected');
  if (ok.length === 0 && failed) throw failed.reason;
  return ok.map(({ data, fetchedAt, stale }) => ({ xml: data, fetchedAt, stale }));
}

/** Parcels that touch the box, including the plot itself. */
export async function fetchNeighbours(bbox: BBox, signal?: AbortSignal): Promise<Parcel[]> {
  const byRef = new Map<string, Parcel>();
  for (const { xml, fetchedAt } of await fetchTiles('wfsCP', 'cp:CadastralParcel', bbox, signal)) {
    for (const parcel of parseParcels(xml, fetchedAt)) byRef.set(parcel.ref14, parcel);
  }
  return [...byRef.values()];
}

const publicBuilding = ({ id, geometry, use, floors, builtArea, year }: ParsedBuilding): Building => ({
  id,
  geometry,
  use,
  floors,
  builtArea,
  year,
});

/**
 * Buildings of a plot. With its reference it takes a single exact request; without it, buildings are
 * searched by area and kept when they stand inside the plot.
 */
export function fetchBuildings(
  plot: MultiPolygon,
  signal?: AbortSignal,
  ref14?: string,
): Promise<Sourced<Building[]>> {
  return sourced('catastro-edificios', async () => {
    if (ref14) {
      const url = wfsUrl('wfsBU', { STOREDQUERIE_ID: 'GetBuildingByParcel', REFCAT: ref14 });
      const validate = validateGml('catastro-edificios');
      const r = await fetchText(url, { source: 'catastro-edificios', signal, validate });
      return { ...r, value: parseBuildings(r.data).map(publicBuilding) };
    }
    const answers = await fetchTiles('wfsBU', 'bu:Building', bboxOf(plot), signal);
    const byId = new Map<string, Building>();
    for (const b of answers.flatMap((r) => parseBuildings(r.xml))) {
      if (pointInMultiPolygon(interiorPoint(b.geometry), plot)) byId.set(b.id, publicBuilding(b));
    }
    return {
      value: [...byId.values()],
      fetchedAt: answers[0]?.fetchedAt,
      stale: answers.some((r) => r.stale),
    };
  });
}

function fetchData(path: string, params: Record<string, string>, signal?: AbortSignal, ttlMs = 7 * DAY) {
  const url = `${DATA}/${path}?${query(params)}`;
  return fetchJson<Json>(url, { source: 'catastro-datos', signal, ttlMs, validate: validateDnp });
}

type Dated<T> = T & { fetchedAt: string; stale: boolean };

async function fetchDnp(ref: string, signal?: AbortSignal): Promise<Dated<DnpAnswer>> {
  const r = await fetchData('COVCCallejero.svc/json/Consulta_DNPRC', { RefCat: ref }, signal);
  return { ...parseDnp(r.data), fetchedAt: r.fetchedAt, stale: r.stale };
}

export function fetchAttributes(ref14: string, signal?: AbortSignal): Promise<Sourced<ParcelAttributes>> {
  return sourced('catastro-datos', async () => {
    const main = await fetchDnp(ref14, signal);
    // Lists of units do not include the crops: each unit, also the urban ones, has its own.
    const pending = main.units.length > 1 ? main.units.toSorted((p, q) => +q.rustic - +p.rustic) : [];
    const details = await Promise.all(pending.slice(0, MAX_UNITS).map((u) => fetchDnp(u.ref20, signal)));
    return {
      value: toAttributes(main, details),
      fetchedAt: main.fetchedAt,
      stale: main.stale || details.some((d) => d.stale),
    };
  });
}

/** Usually one plot. After land consolidation several may share the numbers, each in its own zone. */
export async function findByPolygonParcel(
  m: Municipality,
  polygon: string,
  parcel: string,
  signal?: AbortSignal,
): Promise<FoundPlot[]> {
  const { data } = await fetchData(
    'COVCCallejeroCodigos.svc/json/Consulta_DNPPP_Codigos',
    {
      CodigoProvincia: String(Number(realProvince(m.provinceCode))),
      CodigoMunicipio: String(Number(m.code)),
      CodigoMunicipioINE: '',
      Poligono: String(Number(polygon)),
      Parcela: String(Number(parcel)),
    },
    signal,
  );
  const plots = plotsOf(data);
  if (plots.length === 0) throw new ServiceError('not-found', 'catastro-datos');
  return plots;
}

export async function findByPoint([x, y]: XY, signal?: AbortSignal): Promise<string> {
  const { data } = await fetchData(
    'COVCCoordenadas.svc/json/Consulta_RCCOOR',
    { SRS: 'EPSG:25829', CoorX: x.toFixed(2), CoorY: y.toFixed(2) },
    signal,
  );
  const ref = refAtPoint(data);
  if (!ref) throw new ServiceError('not-found', 'catastro-datos');
  return ref;
}

export async function listMunicipalities(
  provinceCode: keyof typeof PROVINCES,
  signal?: AbortSignal,
): Promise<Municipality[]> {
  const province = PROVINCES[provinceCode];
  const { data } = await fetchData(
    'COVCCallejero.svc/json/ObtenerMunicipios',
    { Provincia: province, Municipio: '' },
    signal,
    30 * DAY,
  );
  return parseMunicipalities(data)
    .map((m) => ({ ...m, name: municipalityName(m.name), province }))
    .sort((p, q) => p.name.localeCompare(q.name, 'gl'));
}

export type { FoundPlot };

/** Official page of the parcel, with its non-protected data and certificates. */
export function sedeUrl(ref14: string): string {
  const [rc1, rc2] = [ref14.slice(0, 7), ref14.slice(7, 14)];
  return `https://www1.sedecatastro.gob.es/CYCBienInmueble/OVCListaBienes.aspx?rc1=${rc1}&rc2=${rc2}`;
}
