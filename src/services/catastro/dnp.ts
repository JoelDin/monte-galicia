import { ServiceError } from '../../domain/errors';
import type { CropSubplot, ParcelAttributes, PropertyUnit } from '../../domain/types';

/** JSON of the "Consulta de datos no protegidos" services. Every field may be missing. */
export type Json = string | number | boolean | null | undefined | Json[] | { [key: string]: Json };

function get(value: Json, ...path: string[]): Json {
  let v = value;
  for (const key of path) {
    if (v === null || typeof v !== 'object' || Array.isArray(v)) return undefined;
    v = v[key];
  }
  return v;
}

/** The service sends an object instead of a list when there is a single element. */
function list(value: Json): Json[] {
  if (value === undefined || value === null) return [];
  return Array.isArray(value) ? value : [value];
}

function str(value: Json): string | null {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  return String(value).replace(/\s+/g, ' ').trim() || null;
}

/** Spanish number format: "1.234,50". */
function num(value: Json): number | null {
  if (typeof value === 'number') return value;
  const s = str(value);
  if (s === null) return null;
  const n = Number(s.includes(',') ? s.replaceAll('.', '').replace(',', '.') : s);
  return Number.isFinite(n) ? n : null;
}

/** The answer is wrapped in a single key whose name changes with the operation. */
export function unwrap(json: Json): Json {
  return json !== null && typeof json === 'object' && !Array.isArray(json)
    ? Object.values(json)[0]
    : undefined;
}

/** Errors come with HTTP 200 in `lerr`, as a list or as { err: [...] }. */
export function validateDnp(body: ArrayBuffer): void {
  let result: Json;
  try {
    result = unwrap(JSON.parse(new TextDecoder().decode(body)) as Json);
  } catch {
    throw new ServiceError('bad-response', 'catastro-datos');
  }
  if (result === undefined || result === null) throw new ServiceError('bad-response', 'catastro-datos');
  const lerr = get(result, 'lerr');
  const error = list(get(lerr, 'err') ?? lerr)[0];
  if (error === undefined) return;
  const message = str(get(error, 'des')) ?? '';
  throw new ServiceError(
    // An unknown province is a mistake of the request, not a missing plot.
    /NO EXISTE|NO HAY/i.test(message) && !/PROVINCIA/i.test(message) ? 'not-found' : 'bad-response',
    'catastro-datos',
    message,
  );
}

function ref20Of(rc: Json): string | null {
  const parts = ['pc1', 'pc2', 'car', 'cc1', 'cc2'].map((k) => str(get(rc, k)));
  return parts.every((p) => p !== null) ? parts.join('') : null;
}

export function ref14Of(rc: Json): string | null {
  const ref = `${str(get(rc, 'pc1')) ?? ''}${str(get(rc, 'pc2')) ?? ''}`;
  return ref.length === 14 ? ref : null;
}

interface Unit extends PropertyUnit {
  rustic: boolean;
  /** `dt` block: location of the unit. */
  location: Json;
}

/** `item` is an element of lrcdnp.rcdnp or the `bi` block of a single unit. */
function parseUnit(item: Json): Unit | null {
  const rc = get(item, 'rc') ?? get(item, 'idbi', 'rc');
  const ref20 = ref20Of(rc);
  if (!ref20) return null;
  const location = get(item, 'dt');
  const rustic = get(location, 'locs', 'lors') !== undefined;
  const urban = get(location, 'locs', 'lous') !== undefined;
  return {
    ref20,
    class: str(get(item, 'idbi', 'cn')) ?? (rustic ? 'RU' : urban ? 'UR' : null),
    use: str(get(item, 'debi', 'luso')),
    builtArea: num(get(item, 'debi', 'sfc')),
    // "0" means unknown.
    year: num(get(item, 'debi', 'ant')) || null,
    address: str(get(item, 'ldt')),
    rustic,
    location,
  };
}

function parseCrops(result: Json): CropSubplot[] {
  return list(get(result, 'bico', 'lspr')).flatMap((s) => {
    const crop = str(get(s, 'dspr', 'dcc'));
    if (!crop) return [];
    return {
      code: str(get(s, 'cspr')) ?? '',
      cropCode: str(get(s, 'dspr', 'ccc')) ?? '',
      crop,
      intensity: str(get(s, 'dspr', 'ip')),
      area: num(get(s, 'dspr', 'ssp')),
    };
  });
}

export interface DnpAnswer {
  units: Unit[];
  crops: CropSubplot[];
  /** Description and registered area (m²) of the whole parcel, only in single-unit answers. */
  parcelAddress: string | null;
  parcelArea: number | null;
}

export function parseDnp(json: Json): DnpAnswer {
  const result = unwrap(json);
  const single = get(result, 'bico', 'bi');
  const items = single === undefined ? list(get(result, 'lrcdnp', 'rcdnp')) : [single];
  return {
    units: items.map(parseUnit).filter((u) => u !== null),
    crops: parseCrops(result),
    parcelAddress: str(get(result, 'bico', 'finca', 'ldt')),
    parcelArea: num(get(result, 'bico', 'finca', 'dff', 'ss')),
  };
}

/** Joins the first answer with the details of the units that needed their own query. */
export function toAttributes(main: DnpAnswer, details: DnpAnswer[]): ParcelAttributes | null {
  const known = new Map(details.flatMap((d) => d.units).map((u) => [u.ref20, u]));
  const units = main.units.map((u) => known.get(u.ref20) ?? u);
  const first = units.find((u) => u.rustic) ?? units[0];
  if (!first) return null;

  const crops = new Map<string, CropSubplot>();
  // Units of the same parcel may repeat the same subplots.
  for (const c of [main, ...details].flatMap((d) => d.crops))
    crops.set(`${c.code}|${c.cropCode}|${c.area}`, c);

  const locs = get(first.location, 'locs');
  const rural = get(locs, 'lors', 'lorus') ?? get(locs, 'lous', 'lorus');
  return {
    municipality: str(get(first.location, 'nm')),
    province: str(get(first.location, 'np')),
    polygon: str(get(rural, 'cpp', 'cpo')),
    parcel: str(get(rural, 'cpp', 'cpa')),
    placeName: str(get(rural, 'npa')),
    address: [main, ...details].find((d) => d.parcelAddress)?.parcelAddress ?? first.address,
    class: first.class,
    use: first.use,
    crops: [...crops.values()],
    units: units.map(({ ref20, class: c, use, builtArea, year, address }) => ({
      ref20,
      class: c,
      use,
      builtArea,
      year,
      address,
    })),
  };
}

export interface FoundPlot {
  ref14: string;
  placeName: string | null;
}

/** Plots in a DNP answer (list or single unit). */
export function plotsOf(json: Json): FoundPlot[] {
  const plots = new Map<string, FoundPlot>();
  for (const { ref20, location } of parseDnp(json).units) {
    const ref14 = ref20.slice(0, 14);
    const locs = get(location, 'locs');
    const rural = get(locs, 'lors', 'lorus') ?? get(locs, 'lous', 'lorus');
    if (!plots.has(ref14)) plots.set(ref14, { ref14, placeName: str(get(rural, 'npa')) });
  }
  return [...plots.values()];
}

/** Reference in a RCCOOR (coordinates) answer. */
export function refAtPoint(json: Json): string | null {
  return ref14Of(get(list(get(unwrap(json), 'coordenadas', 'coord'))[0], 'pc'));
}

export function parseMunicipalities(json: Json): { name: string; provinceCode: string; code: string }[] {
  return list(get(unwrap(json), 'municipiero', 'muni')).flatMap((m) => {
    const name = str(get(m, 'nm'));
    const province = str(get(m, 'locat', 'cd'));
    const code = str(get(m, 'locat', 'cmc'));
    if (!name || !province || !code) return [];
    return { name, provinceCode: province.padStart(2, '0'), code: code.padStart(3, '0') };
  });
}
