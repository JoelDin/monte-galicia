import { ServiceError } from '../domain/errors';
import { findByPolygonParcel, listMunicipalities } from '../services/catastro';
import { municipalityKey } from '../services/ferrado';
import type { ImportOptions, RejectionCode } from './index';
import type { Location } from './table';

const PROVINCES = { '15': 'coruna', '27': 'lugo', '32': 'ourense', '36': 'pontevedra' } as const;
type ProvinceCode = keyof typeof PROVINCES;
/** Requests at the same time to the data service of the Catastro. */
const PARALLEL = 3;

export type Resolution =
  { ref14: string } | { code: RejectionCode; candidates?: string[]; places?: Record<string, string> };

function provinceCodes(name: string | null): ProvinceCode[] {
  const all = Object.keys(PROVINCES) as ProvinceCode[];
  if (!name) return all;
  const key = municipalityKey(name).replace('orense', 'ourense');
  const code = all.find((c) => c === name.trim() || PROVINCES[c] === key);
  return code ? [code] : all;
}

async function resolveOne(place: Location, signal?: AbortSignal): Promise<Resolution> {
  try {
    const lists = await Promise.all(provinceCodes(place.province).map((c) => listMunicipalities(c, signal)));
    const key = municipalityKey(place.municipality);
    const towns = lists.flat().filter((m) => municipalityKey(m.name) === key);
    if (towns.length !== 1) return { code: towns.length > 1 ? 'ambiguous' : 'not-found' };
    const plots = await findByPolygonParcel(towns[0], place.polygon, place.parcel, signal);
    if (plots.length !== 1) {
      const places = Object.fromEntries(plots.map((p) => [p.ref14, p.placeName ?? '']));
      return { code: 'ambiguous', candidates: plots.map((p) => p.ref14), places };
    }
    return { ref14: plots[0].ref14 };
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
