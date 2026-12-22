import { ServiceError } from '../../domain/errors';
import type { ContextItem, MultiPolygon, SourceId, Sourced, XY } from '../../domain/types';
import {
  bboxOf,
  clipShare,
  distanceToBoundary,
  expandBBox,
  nearestPointOnSegment,
  pointInMultiPolygon,
} from '../../lib/geometry';
import { DAY, type FetchOptions, fetchJson } from '../../lib/http';
import { realProvince, splitRusticRef } from '../../lib/refcat';
import { sourced } from '../catastro/sourced';
import {
  fromEsriRings,
  fromGeoJson,
  fromWkt,
  type GeoJsonGeometry,
  linesFromGeoJson,
  lonLatBBox,
} from './convert';
import { loadMontes } from './mvmc';

type Items = Promise<Sourced<ContextItem[]>>;

/**
 * Official layers never line up exactly, so a neighbouring area may "cover" a strip along the boundary.
 * Overlaps under 0.5 % of the plot are treated as that and left out.
 */
const MIN_SHARE = 0.005;
/** Watercourses further than this are not reported, metres. */
const WATER_RADIUS = 100;

/** Rejects XML exceptions and {"error": ...} bodies sent with HTTP 200, so they are never cached. */
function validateJson(source: SourceId): (body: ArrayBuffer) => void {
  return (body) => {
    const head = new TextDecoder().decode(body.slice(0, 200)).trimStart();
    if (!/^[[{]/.test(head) || /^\{\s*"error"/.test(head))
      throw new ServiceError('bad-response', source, head);
  };
}

function getJson<T>(url: string, source: SourceId, signal?: AbortSignal, extra: Partial<FetchOptions> = {}) {
  return fetchJson<T>(url, { source, signal, ttlMs: 30 * DAY, validate: validateJson(source), ...extra });
}

/** Fills in the share of the plot, drops what does not cover it and sorts by importance. */
function overlapping(plot: MultiPolygon, items: ContextItem[]): ContextItem[] {
  return items
    .map((item) => ({ ...item, share: item.geometry ? clipShare(plot, item.geometry) : null }))
    .filter((item) => item.share !== null && item.share >= MIN_SHARE)
    .sort((p, q) => (q.share ?? 0) - (p.share ?? 0));
}

function uniqueBy<T>(items: T[], key: (item: T) => string): T[] {
  return [...new Map(items.map((item) => [key(item), item])).values()];
}

/* ---------- SIGPAC ---------- */

const SIGPAC = 'https://sigpac-hubcloud.es';

interface Recinto {
  uso_sigpac: string | null;
  wkt: string | null;
}

/** Land use of the plot, one item per SIGPAC use. `detail` is the official use code (FO, PS, PA...). */
export function fetchSigpac(ref14: string, plot: MultiPolygon, signal?: AbortSignal): Items {
  return sourced('sigpac', async () => {
    const ref = splitRusticRef(ref14);
    if (!ref) return { value: null };
    // Same municipality codes as the Catastro (they are not the INE ones).
    const path = [realProvince(ref.province), ref.municipality, 0, 0, ref.polygon, ref.parcel]
      .map(Number)
      .join('/');
    const [answer, names] = await Promise.all([
      getJson<Recinto[]>(
        `${SIGPAC}/servicioconsultassigpac/query/recinfoparc/${path}.json`,
        'sigpac',
        signal,
      ),
      getJson<{ codigos: { codigo: string; descripcion: string }[] }>(
        `${SIGPAC}/codigossigpac/cod_uso_sigpac.json`,
        'sigpac',
        signal,
        { ttlMs: 90 * DAY },
      ),
    ]);
    const byUse = new Map<string, MultiPolygon>();
    for (const { uso_sigpac: use, wkt } of answer.data) {
      if (use && wkt) byUse.set(use, [...(byUse.get(use) ?? []), ...fromWkt(wkt)]);
    }
    const items = [...byUse].map(([code, geometry]): ContextItem => ({
      kind: 'sigpac',
      title: names.data.codigos.find((c) => c.codigo === code)?.descripcion ?? code,
      detail: code,
      date: null,
      share: null,
      geometry,
    }));
    // The numbering may differ from the current Catastro: only what really lies on the plot counts.
    const value = overlapping(plot, items);
    return { ...answer, value: value.length > 0 ? value : null };
  });
}

/* ---------- Montes veciñais en man común ---------- */

export function fetchMvmc(plot: MultiPolygon, signal?: AbortSignal, base?: string): Items {
  return sourced('xunta-mvmc', async () => {
    const { montes, date } = await loadMontes(plot, signal, base);
    return { value: overlapping(plot, montes), date };
  });
}

/* ---------- Protected areas (EEA) ---------- */

const EEA = 'https://bio.discomap.eea.europa.eu/arcgis/rest/services/ProtectedSites';

interface EsriAnswer<A> {
  features: { attributes: A; geometry?: { rings?: number[][][] } }[];
}

function eeaQuery<A>(
  layer: string,
  fields: string[],
  source: SourceId,
  plot: MultiPolygon,
  signal?: AbortSignal,
) {
  const params = [
    `geometry=${bboxOf(plot).map(Math.round).join(',')}`,
    'geometryType=esriGeometryEnvelope',
    'inSR=25829',
    'outSR=25829',
    'spatialRel=esriSpatialRelIntersects',
    `outFields=${fields.join(',')}`,
    'returnGeometry=true',
    // Coastal and marine sites have tens of thousands of vertices.
    'geometryPrecision=1',
    'maxAllowableOffset=1',
    'f=json',
  ];
  const url = `${EEA}/${layer}/query?${params.join('&')}`;
  return getJson<EsriAnswer<A>>(url, source, signal, { timeoutMs: 40_000 });
}

interface NaturaSite {
  SITECODE: string;
  SITENAME: string;
  /** A: birds directive, B: habitats directive, C: both. */
  SITETYPE: string;
  RELEASE_DATE: number | null;
}

const NATURA_TYPES: Record<string, string> = { A: 'ZEPA', B: 'ZEC', C: 'ZEC/ZEPA' };

export function fetchNatura(plot: MultiPolygon, signal?: AbortSignal): Items {
  return sourced('eea-natura', async () => {
    // Layer 2 holds the sites of both directives; layers 0 and 1 are subsets of it.
    const fields = ['SITECODE', 'SITENAME', 'SITETYPE', 'RELEASE_DATE'];
    const layer = 'Natura2000Sites/MapServer/2';
    const r = await eeaQuery<NaturaSite>(layer, fields, 'eea-natura', plot, signal);
    const release = r.data.features[0]?.attributes.RELEASE_DATE;
    const items = uniqueBy(r.data.features, (f) => f.attributes.SITECODE).map((f): ContextItem => ({
      kind: 'natura',
      title: f.attributes.SITENAME,
      detail: `${NATURA_TYPES[f.attributes.SITETYPE] ?? ''} ${f.attributes.SITECODE}`.trim(),
      date: null,
      share: null,
      geometry: fromEsriRings(f.geometry?.rings ?? []),
    }));
    return {
      ...r,
      value: overlapping(plot, items),
      date: release ? new Date(release).toISOString().slice(0, 10) : null,
    };
  });
}

interface DesignatedSite {
  siteName: string;
  nationalId: string | null;
  designationTypeCode: string | null;
  legalFoundationDate: number | null;
  siteArea: number | null;
}

export function fetchProtected(plot: MultiPolygon, signal?: AbortSignal): Items {
  return sourced('eea-cdda', async () => {
    const fields = ['siteName', 'nationalId', 'designationTypeCode', 'legalFoundationDate'];
    // Layer 4 has the full geometry; layer 3 is simplified for small scales.
    const layer = 'CDDA_Dyna_WM/MapServer/4';
    const r = await eeaQuery<DesignatedSite>(layer, fields, 'eea-cdda', plot, signal);
    const key = (a: DesignatedSite) => `${a.nationalId ?? a.siteName}|${a.designationTypeCode ?? ''}`;
    const items = uniqueBy(r.data.features, (f) => key(f.attributes)).map((f): ContextItem => ({
      kind: 'protected',
      title: f.attributes.siteName,
      detail: f.attributes.nationalId,
      date: f.attributes.legalFoundationDate ? String(f.attributes.legalFoundationDate) : null,
      share: null,
      geometry: fromEsriRings(f.geometry?.rings ?? []),
    }));
    return { ...r, value: overlapping(plot, items) };
  });
}

/* ---------- Fires (EFFIS) ---------- */

interface Features<P> {
  features: { properties: P; geometry: GeoJsonGeometry | null }[];
}

interface BurntArea {
  id: string;
  FIREDATE: string | null;
  COMMUNE: string | null;
  AREA_HA: string | null;
}

/** Burnt areas mapped from satellite. Only fires of roughly 30 ha or more are in the source. */
export function fetchFires(plot: MultiPolygon, signal?: AbortSignal): Items {
  return sourced('effis', async () => {
    const [west, south, east, north] = lonLatBBox(bboxOf(plot)).map((v) => v.toFixed(5));
    const params = [
      'service=WFS&version=2.0.0&request=GetFeature&typenames=ms:modis.ba.poly&srsname=EPSG:4326',
      // The box is latitude first; the GeoJSON answer is longitude first.
      `bbox=${south},${west},${north},${east},urn:ogc:def:crs:EPSG::4326`,
      'outputFormat=geojson',
    ];
    const url = `https://maps.effis.emergency.copernicus.eu/effis?${params.join('&')}`;
    const r = await getJson<Features<BurntArea>>(url, 'effis', signal, { ttlMs: 7 * DAY, timeoutMs: 30_000 });
    const items = uniqueBy(r.data.features, (f) => f.properties.id).map((f): ContextItem => ({
      kind: 'fire',
      title: f.properties.COMMUNE ?? '',
      detail: f.properties.AREA_HA ? `${f.properties.AREA_HA} ha` : null,
      date: f.properties.FIREDATE?.slice(0, 10) ?? null,
      share: null,
      geometry: fromGeoJson(f.geometry),
    }));
    const value = overlapping(plot, items).sort((p, q) => (q.date ?? '').localeCompare(p.date ?? ''));
    return { ...r, value };
  });
}

/* ---------- Geology (IGME) ---------- */

interface IdentifyAnswer {
  results: { attributes: Record<string, string>; geometry?: { rings?: number[][][] } }[];
}

const GEODE = 'https://mapas.igme.es/gis/rest/services/Cartografia_Geologica/IGME_Geode_50/MapServer';

/** Geological units under the plot. `detail` is their age. */
export function fetchGeology(plot: MultiPolygon, signal?: AbortSignal): Items {
  return sourced('igme-geode', async () => {
    const box = bboxOf(plot).map(Math.round).join(',');
    const params = [
      `geometry=${box}&geometryType=esriGeometryEnvelope&sr=25829&mapExtent=${box}`,
      // Layer 8: "Recintos geología".
      'layers=all:8&tolerance=0&imageDisplay=1000,1000,96',
      'returnGeometry=true&geometryPrecision=1&maxAllowableOffset=1&f=json',
    ];
    const url = `${GEODE}/identify?${params.join('&')}`;
    const r = await getJson<IdentifyAnswer>(url, 'igme-geode', signal);
    const byUnit = new Map<string, ContextItem & { geometry: MultiPolygon }>();
    for (const { attributes: a, geometry } of r.data.results) {
      const title = a['Descripción Unidad Geológica'];
      if (!title) continue;
      const ages = [...new Set([a['Edad Inferior'], a['Edad Superior']])].filter((s) => s && s !== 'Null');
      const shape = fromEsriRings(geometry?.rings ?? []);
      const known = byUnit.get(title);
      if (known) known.geometry.push(...shape);
      else {
        const detail = ages.join(' - ') || null;
        byUnit.set(title, { kind: 'geology', title, detail, date: null, share: null, geometry: shape });
      }
    }
    const value = overlapping(plot, [...byUnit.values()]);
    return { ...r, value: value.length > 0 ? value : null };
  });
}

/* ---------- Watercourses (IGN) ---------- */

function crosses(a: XY, b: XY, c: XY, d: XY): boolean {
  const side = (p: XY, q: XY, r: XY) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  return side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;
}

/** Distance from a line to the plot, metres; 0 if it crosses or runs inside. */
export function lineDistance(line: XY[], plot: MultiPolygon): number {
  if (line.some((p) => pointInMultiPolygon(p, plot))) return 0;
  let best = Math.min(Infinity, ...line.map((p) => distanceToBoundary(p, plot).distance));
  for (const ring of plot.flat()) {
    for (let j = 1; j < line.length; j++) {
      const [c, d] = [line[j - 1]!, line[j]!];
      for (let i = 1; i < ring.length; i++) {
        const p = ring[i]!;
        if (crosses(ring[i - 1]!, p, c, d)) return 0;
        const q = nearestPointOnSegment(p, c, d);
        best = Math.min(best, Math.hypot(q[0] - p[0], q[1] - p[1]));
      }
    }
  }
  return best;
}

/**
 * Watercourses that cross the plot or run within 100 m. `detail` is the distance ("0 m" when it touches
 * the plot) and `title` is empty for courses without a name in the source.
 */
export function fetchWater(plot: MultiPolygon, signal?: AbortSignal): Items {
  return sourced('ign-hidrografia', async () => {
    const box = lonLatBBox(expandBBox(bboxOf(plot), WATER_RADIUS)).map((v) => v.toFixed(5));
    const url = `https://api-features.idee.es/collections/watercourselink/items?f=json&limit=1000&bbox=${box.join(',')}`;
    const r = await getJson<Features<{ nombre: string | null }>>(url, 'ign-hidrografia', signal);
    const nearest = new Map<string, number>();
    for (const { properties, geometry } of r.data.features) {
      const name = properties.nombre?.trim() ?? '';
      for (const line of linesFromGeoJson(geometry)) {
        const distance = lineDistance(line, plot);
        if (distance <= WATER_RADIUS) nearest.set(name, Math.min(distance, nearest.get(name) ?? Infinity));
      }
    }
    const value = [...nearest]
      .sort((p, q) => p[1] - q[1])
      .map(([title, distance]): ContextItem => ({
        kind: 'water',
        title,
        detail: `${Math.round(distance)} m`,
        date: null,
        share: null,
        geometry: null,
      }));
    return { ...r, value };
  });
}
