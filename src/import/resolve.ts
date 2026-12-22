import { ServiceError } from '../domain/errors';
import type { Municipality } from '../domain/types';
import { DAY, fetchJson } from '../lib/http';
import { listMunicipalities } from '../services/catastro';
import { type Json, refsOf, validateDnp } from '../services/catastro/dnp';
import { municipalityKey } from '../services/ferrado';
import type { ImportOptions, RejectionCode } from './index';
import type { Location } from './table';

const PROVINCES = { '15': 'coruna', '27': 'lugo', '32': 'ourense', '36': 'pontevedra' } as const;
type ProvinceCode = keyof typeof PROVINCES;
/** Requests at the same time to the data service of the Catastro. */
const PARALLEL = 3;

export type Resolution = { ref14: string } | { code: RejectionCode };

function provinceCodes(name: string | null): ProvinceCode[] {
  const all = Object.keys(PROVINCES) as ProvinceCode[];
  if (!name) return all;
  const key = municipalityKey(name).replace('orense', 'ourense');
  const code = all.find((c) => c === name.trim() || PROVINCES[c] === key);
  return code ? [code] : all;
}

/** Like `findByPolygonParcel`, but without choosing one when several plots share the numbers (land consolidation). */
async function refsAt(
  m: Municipality,
  polygon: string,
  parcel: string,
  signal?: AbortSignal,
): Promise<string[]> {
  const query = new URLSearchParams({
    CodigoProvincia: String(Number(m.provinceCode)),
    CodigoMunicipio: String(Number(m.code)),
    CodigoMunicipioINE: '',
    Poligono: String(Number(polygon)),
    Parcela: String(Number(parcel)),
  });
  const url = `https://ovc.catastro.meh.es/OVCServWeb/OVCWcfCallejero/COVCCallejeroCodigos.svc/json/Consulta_DNPPP_Codigos?${query}`;
  const { data } = await fetchJson<Json>(url, {
    source: 'catastro-datos',
    signal,
    ttlMs: 7 * DAY,
    validate: validateDnp,
  });
  return refsOf(data);
}

async function resolveOne(place: Location, signal?: AbortSignal): Promise<Resolution> {
  try {
    const lists = await Promise.all(provinceCodes(place.province).map((c) => listMunicipalities(c, signal)));
    const key = municipalityKey(place.municipality);
    const towns = lists.flat().filter((m) => municipalityKey(m.name) === key);
    if (towns.length !== 1) return { code: towns.length > 1 ? 'ambiguous' : 'not-found' };
    const refs = await refsAt(towns[0], place.polygon, place.parcel, signal);
    if (refs.length !== 1) return { code: refs.length > 1 ? 'ambiguous' : 'not-found' };
    return { ref14: refs[0] };
  } catch (e) {
    if (signal?.aborted) throw e;
    return { code: e instanceof ServiceError && e.code === 'not-found' ? 'not-found' : 'service' };
  }
}

/** Asks the Catastro for the references of plots given by municipality, polygon and parcel. */
export async function resolveLocations(places: Location[], opts: ImportOptions): Promise<Resolution[]> {
  const results = new Array<Resolution>(places.length);
  let next = 0;
  let done = 0;
  opts.onProgress?.(0, places.length);
  const worker = async () => {
    while (next < places.length) {
      const i = next++;
      results[i] = await resolveOne(places[i], opts.signal);
      opts.onProgress?.(++done, places.length);
    }
  };
  await Promise.all(Array.from({ length: Math.min(PARALLEL, places.length) }, worker));
  return results;
}
