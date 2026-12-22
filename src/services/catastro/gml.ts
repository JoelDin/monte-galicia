import { ServiceError } from '../../domain/errors';
import type { Building, MultiPolygon, Parcel, Ring, SourceId, XY } from '../../domain/types';

// The Catastro GML is flat and regular, so regular expressions are enough. They also work in Node and in
// workers, where DOMParser does not exist, and are much faster with 1.5 MB neighbour tiles.

/** Text of the first element with that local name; null when absent or empty (xsi:nil). */
function text(xml: string, name: string): string | null {
  return (
    new RegExp(`<(?:[\\w-]+:)?${name}(?:\\s[^>]*)?>([^<]*)</(?:[\\w-]+:)?${name}>`).exec(xml)?.[1]?.trim() ||
    null
  );
}

function numeric(xml: string, name: string): number | null {
  const value = text(xml, name);
  const n = value === null ? NaN : Number(value);
  return Number.isFinite(n) ? n : null;
}

function parseRing(list: string): Ring {
  const n = list.trim().split(/\s+/).map(Number);
  const ring: Ring = [];
  for (let i = 0; i + 1 < n.length; i += 2) ring.push([n[i]!, n[i + 1]!]);
  const [first, last] = [ring[0], ring[ring.length - 1]];
  if (first && last && (first[0] !== last[0] || first[1] !== last[1])) ring.push(first);
  return ring;
}

export function parseSurfaces(xml: string): MultiPolygon {
  const out: MultiPolygon = [];
  let hole = false;
  for (const m of xml.matchAll(/<(?:\w+:)?(exterior|interior|posList)\b[^>]*>([^<]*)/g)) {
    if (m[1] !== 'posList') {
      hole = m[1] === 'interior';
      continue;
    }
    const ring = parseRing(m[2]!);
    if (ring.length < 4 || ring.some(([x, y]) => !Number.isFinite(x) || !Number.isFinite(y))) continue;
    if (hole) out[out.length - 1]?.push(ring);
    else out.push([ring]);
  }
  return out;
}

function members(xml: string, element: string): string[] {
  const pattern = new RegExp(`<(?:[\\w-]+:)?${element} [^]*?</(?:[\\w-]+:)?${element}>`, 'g');
  return [...xml.matchAll(pattern)].map((m) => m[0]);
}

export function parseParcels(xml: string, fetchedAt: string): Parcel[] {
  const out: Parcel[] = [];
  for (const member of members(xml, 'CadastralParcel')) {
    const ref14 = text(member, 'nationalCadastralReference') ?? text(member, 'localId');
    const geometry = parseSurfaces(member);
    if (!ref14 || geometry.length === 0) continue;
    const point = text(member, 'pos')?.split(/\s+/).map(Number);
    const referencePoint: XY | null =
      point?.length === 2 && point.every(Number.isFinite) ? [point[0]!, point[1]!] : null;
    out.push({
      ref14: ref14.slice(0, 14),
      geometry,
      // In multi-part parcels the service only gives the area of one of the parts.
      officialArea: geometry.length === 1 ? numeric(member, 'areaValue') : null,
      validFrom: text(member, 'beginLifespanVersion')?.slice(0, 10) ?? null,
      referencePoint,
      fetchedAt,
    });
  }
  return out;
}

export interface ParsedBuilding extends Building {
  /** Parcel the building belongs to. */
  ref14: string | null;
}

export function parseBuildings(xml: string): ParsedBuilding[] {
  const out: ParsedBuilding[] = [];
  for (const member of members(xml, 'Building')) {
    const id = text(member, 'localId');
    const geometry = parseSurfaces(member);
    if (!id || geometry.length === 0) continue;
    const year = Number(text(member, 'beginning')?.slice(0, 4) ?? NaN);
    out.push({
      id,
      ref14: text(member, 'reference')?.slice(0, 14) ?? null,
      geometry,
      use: text(member, 'currentUse'),
      floors: numeric(member, 'numberOfFloorsAboveGround'),
      builtArea: numeric(member, 'value'),
      year: year > 1000 ? year : null,
    });
  }
  return out;
}

/** The WFS answers its errors with HTTP 200. An empty area is also an "error", but a valid answer. */
export function validateGml(source: SourceId): (body: ArrayBuffer) => void {
  return (body) => {
    const head = new TextDecoder('latin1').decode(body.slice(0, 2000));
    if (!head.includes('ExceptionReport')) {
      if (!head.includes('FeatureCollection')) throw new ServiceError('bad-response', source);
      return;
    }
    const message = /<(?:\w+:)?ExceptionText>(?:<!\[CDATA\[)?([^\]<]*)/.exec(head)?.[1] ?? '';
    if (/^No records found/i.test(message)) return;
    throw new ServiceError(
      /no se ha encontrado/i.test(message) ? 'not-found' : 'bad-response',
      source,
      message,
    );
  };
}
