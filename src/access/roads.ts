import { ServiceError } from '../domain/errors';
import type { BBox, LonLat, RoadKind, RoadSegment, XY } from '../domain/types';
import { fromLonLat, toLonLat } from '../lib/crs';
import { fetchJson } from '../lib/http';
import type { Fetched } from '../lib/http';

export interface RoadsResult {
  /** Segments useful to reach a plot. Roads where a car cannot stop or enter are left out. */
  roads: RoadSegment[];
  source: 'ign-transportes' | 'osm';
  fetchedAt: string;
  stale: boolean;
}

/** [west, south, east, north], degrees. */
type GeoBox = readonly [number, number, number, number];

/**
 * Geographic box that contains the whole UTM box: its sides are slightly rotated and curved in degrees,
 * hence the intermediate points and the ~10 m margin. Rounded outwards so that URLs are cacheable.
 */
export function geographicBox([a, b, c, d]: BBox): GeoBox {
  const points: LonLat[] = [];
  for (let i = 0; i <= 4; i++) {
    const x = a + ((c - a) * i) / 4;
    const y = b + ((d - b) * i) / 4;
    points.push(toLonLat([x, b]), toLonLat([x, d]), toLonLat([a, y]), toLonLat([c, y]));
  }
  const lons = points.map((p) => p[0]);
  const lats = points.map((p) => p[1]);
  const down = (v: number) => Math.floor((v - 1e-4) * 1e4) / 1e4;
  const up = (v: number) => Math.ceil((v + 1e-4) * 1e4) / 1e4;
  return [down(Math.min(...lons)), down(Math.min(...lats)), up(Math.max(...lons)), up(Math.max(...lats))];
}

const project = (lon: number, lat: number): XY => fromLonLat([lon, lat]);

function parseBody(body: ArrayBuffer): unknown {
  return JSON.parse(new TextDecoder().decode(body));
}

/* ---------- IGN, Redes de Transporte ---------- */

interface IgnProperties {
  formofway_href: string | null;
  functionalclass: string | null;
  surfacecategory: string | null;
}
interface IgnFeature {
  id: string | number;
  properties: IgnProperties;
  geometry:
    | { type: 'LineString'; coordinates: number[][] }
    | { type: 'MultiLineString'; coordinates: number[][][] }
    | null;
}
export interface IgnPage {
  type: 'FeatureCollection';
  features: IgnFeature[];
  links?: { rel: string; href: string }[];
}

/**
 * IGN class to RoadKind; null = never offered as access.
 *
 * `formofway_href` is an INSPIRE FormOfWayValue. Values found in the box of Galicia (December 2026):
 * - singleCarriageway, roundabout, serviceRoad: ordinary roads and streets.
 * - dualCarriageway: avenues and split stretches; with functionalclass mainRoad it is a trunk road.
 * - slipRoad: junction branches; those of mainRoad belong to motorways and trunk roads.
 * - motorway (autopista), freeway (autovía): stopping is forbidden.
 * - tractorRoad: "camino".
 * - walkway, bicycleRoad: coded explicitly, never drivable.
 * - null + unpaved: also "camino". The IGN model has two kinds, camino and senda, but the API does not say
 *   which. Compared with OpenStreetMap by length: around Xove, of 99 km, 65 % are tracks, 19 % minor roads,
 *   0 % footpaths and 16 % unmapped; in Os Ancares 38 % tracks, 19 % footpaths and 41 % unmapped. There
 *   tractorRoad is no better (11 % tracks, 12 % footpaths). The orthophoto shows forest and farm tracks.
 *   So it is a track, and nothing in the source guarantees the state of any track.
 * - null + paved: a handful, among them promenades of the Cíes islands: treated as footpaths.
 * Any other or future value is treated as a footpath, so it is drawn but never used as access.
 */
export function classifyIgn(p: IgnProperties): RoadKind | null {
  const form = p.formofway_href?.split('/').pop() ?? null;
  const main = p.functionalclass === 'mainRoad';
  switch (form) {
    case 'singleCarriageway':
    case 'roundabout':
    case 'serviceRoad':
      return 'road';
    case 'dualCarriageway':
    case 'slipRoad':
      return main ? null : 'road';
    case 'motorway':
    case 'freeway':
      return null;
    case 'tractorRoad':
      return 'track';
    case null:
      return p.surfacecategory === 'unpaved' ? 'track' : 'path';
    default:
      return 'path';
  }
}

const IGN_PAVED: Record<string, boolean> = { paved: true, unpaved: false };

export function parseIgnRoads(page: IgnPage): RoadSegment[] {
  return page.features.flatMap((f) => {
    const kind = classifyIgn(f.properties);
    if (!f.geometry || !kind) return [];
    const lines = f.geometry.type === 'LineString' ? [f.geometry.coordinates] : f.geometry.coordinates;
    return lines
      .filter((line) => line.length > 1)
      .map((line, i): RoadSegment => ({
        id: lines.length > 1 ? `${f.id}/${i}` : String(f.id),
        line: line.map(([lon, lat]) => project(lon!, lat!)),
        kind,
        paved: IGN_PAVED[f.properties.surfacecategory ?? ''] ?? null,
        name: null, // Not published by this service.
        source: 'ign-transportes',
      }));
  });
}

const IGN_ITEMS = 'https://api-features.idee.es/collections/roadlink/items';
const IGN_PAGE_SIZE = 1000;
/** 10,000 segments: a 6 x 6 km area around Xove has about 1,500. */
const IGN_MAX_PAGES = 10;

function validateIgn(body: ArrayBuffer): void {
  let page: Partial<IgnPage> | null = null;
  try {
    page = parseBody(body) as Partial<IgnPage> | null;
  } catch {
    // Reported below.
  }
  if (!Array.isArray(page?.features)) throw new ServiceError('bad-response', 'ign-transportes');
}

async function fetchIgn(box: GeoBox, signal?: AbortSignal): Promise<RoadsResult> {
  let url: string | undefined = `${IGN_ITEMS}?f=json&bbox=${box.join(',')}&limit=${IGN_PAGE_SIZE}`;
  const roads = new Map<string, RoadSegment>();
  let fetchedAt = '';
  let stale = false;
  for (let i = 0; url; i++) {
    // A truncated list could hide the nearest road, so it is an error and not a partial answer.
    if (i === IGN_MAX_PAGES || !url.startsWith(IGN_ITEMS)) {
      throw new ServiceError('bad-response', 'ign-transportes');
    }
    const page: Fetched<IgnPage> = await fetchJson<IgnPage>(url, {
      source: 'ign-transportes',
      signal,
      validate: validateIgn,
    });
    for (const road of parseIgnRoads(page.data)) roads.set(road.id, road);
    if (!fetchedAt || page.fetchedAt < fetchedAt) fetchedAt = page.fetchedAt;
    stale ||= page.stale;
    url = page.data.links?.find((l) => l.rel === 'next')?.href;
  }
  return { roads: [...roads.values()], source: 'ign-transportes', fetchedAt, stale };
}

/* ---------- OpenStreetMap, Overpass ---------- */

export interface OverpassResponse {
  elements: {
    type: string;
    id: number;
    tags?: Record<string, string>;
    geometry?: ({ lat: number; lon: number } | null)[];
  }[];
  remark?: string;
}

const OSM_KIND: Record<string, RoadKind> = {
  trunk: 'road',
  trunk_link: 'road',
  primary: 'road',
  primary_link: 'road',
  secondary: 'road',
  secondary_link: 'road',
  tertiary: 'road',
  tertiary_link: 'road',
  unclassified: 'road',
  residential: 'road',
  living_street: 'road',
  service: 'road',
  track: 'track',
  path: 'path',
  footway: 'path',
  steps: 'path',
  bridleway: 'path',
  cycleway: 'path',
  pedestrian: 'path',
};
const NO_ENTRY = new Set(['no', 'private']);
const PAVED = /^(paved|asphalt|concrete|concrete:.*|paving_stones|sett|cobblestone|chipseal)$/;
const UNPAVED =
  /^(unpaved|compacted|fine_gravel|gravel|pebblestone|ground|dirt|earth|grass|grass_paver|mud|sand|rock|stone)$/;

/** RoadKind of an OSM way; null = never offered (motorways, private roads, tunnels, projects). */
export function classifyOsm(tags: Record<string, string>): RoadKind | null {
  const kind = OSM_KIND[tags.highway ?? ''];
  // motorroad=yes is the autovía regime on roads not tagged as motorway.
  if (!kind || tags.area === 'yes' || tags.motorroad === 'yes') return null;
  if (tags.tunnel && tags.tunnel !== 'no') return null;
  if (kind === 'path') return kind;
  // The most specific access tag wins.
  const access = tags.motorcar ?? tags.motor_vehicle ?? tags.vehicle ?? tags.access;
  return access !== undefined && NO_ENTRY.has(access) ? null : kind;
}

function osmPaved(tags: Record<string, string>): boolean | null {
  const surface = tags.surface ?? '';
  if (PAVED.test(surface)) return true;
  if (UNPAVED.test(surface)) return false;
  // Main and numbered roads are always paved in Spain; for the rest an absent tag means unknown.
  return /^(trunk|primary|secondary)(_link)?$/.test(tags.highway ?? '') ? true : null;
}

export function parseOverpass(data: OverpassResponse): RoadSegment[] {
  return data.elements.flatMap((e): RoadSegment[] => {
    const kind = e.tags ? classifyOsm(e.tags) : null;
    const line = (e.geometry ?? []).filter((g) => g !== null).map((g) => project(g.lon, g.lat));
    if (!e.tags || !kind || line.length < 2) return [];
    return [
      {
        id: `osm/way/${e.id}`,
        line,
        kind,
        paved: osmPaved(e.tags),
        name: e.tags.name ?? e.tags.ref ?? null,
        source: 'osm',
      },
    ];
  });
}

/** Overpass reports overload and timeouts with HTTP 200, as HTML, a `remark` or a body cut short. */
function validateOverpass(body: ArrayBuffer): void {
  let data: Partial<OverpassResponse> | null = null;
  try {
    data = parseBody(body) as Partial<OverpassResponse> | null;
  } catch {
    // Reported below.
  }
  if (!Array.isArray(data?.elements)) throw new ServiceError('bad-response', 'osm');
  if (/error|timed out/i.test(data.remark ?? '')) throw new ServiceError('timeout', 'osm', data.remark);
}

async function fetchOsm([west, south, east, north]: GeoBox, signal?: AbortSignal): Promise<RoadsResult> {
  const query = `[out:json][timeout:25];way[highway](${south},${west},${north},${east});out tags geom;`;
  const url = `https://overpass-api.de/api/interpreter?data=${encodeURIComponent(query)}`;
  const r = await fetchJson<OverpassResponse>(url, {
    source: 'osm',
    signal,
    timeoutMs: 30_000,
    retries: 2,
    validate: validateOverpass,
  });
  return { roads: parseOverpass(r.data), source: 'osm', fetchedAt: r.fetchedAt, stale: r.stale };
}

/** All mapped roads, tracks and paths that touch the box: IGN first, OpenStreetMap if it fails. */
export async function fetchRoads(bbox: BBox, signal?: AbortSignal): Promise<RoadsResult> {
  const box = geographicBox(bbox);
  try {
    return await fetchIgn(box, signal);
  } catch (error) {
    if (signal?.aborted) throw new ServiceError('aborted', 'ign-transportes');
    try {
      return await fetchOsm(box, signal);
    } catch {
      if (signal?.aborted) throw new ServiceError('aborted', 'osm');
      throw error; // The failure of the main source is the relevant one.
    }
  }
}
