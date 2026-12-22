import type { BBox, LonLat, MultiPolygon, Ring, XY } from '../../domain/types';
import { bboxIntersects, bboxOf, pointInMultiPolygon, ringArea } from '../../lib/geometry';
import { fromLonLat, toLonLat } from '../../lib/crs';

function close(ring: Ring): Ring {
  const [a, b] = [ring[0], ring[ring.length - 1]];
  return a && b && (a[0] !== b[0] || a[1] !== b[1]) ? [...ring, a] : ring;
}

function clockwise(ring: Ring): boolean {
  const [ox, oy] = ring[0]!;
  let s = 0;
  for (let i = 1; i < ring.length; i++) {
    s += (ring[i - 1]![0] - ox) * (ring[i]![1] - oy) - (ring[i]![0] - ox) * (ring[i - 1]![1] - oy);
  }
  return s < 0;
}

/** ArcGIS polygons are a flat list of rings: clockwise ones are exteriors, the rest holes. */
export function fromEsriRings(rings: number[][][]): MultiPolygon {
  const closed = rings
    .map((r) => close(r.map(([x, y]): XY => [x!, y!])))
    .filter((r) => r.length >= 4 && ringArea(r) > 0);
  const parts = closed.filter(clockwise).map((ring) => ({ rings: [ring], bbox: bboxOf([[ring]]) }));
  for (const hole of closed.filter((r) => !clockwise(r))) {
    const box = bboxOf([[hole]]);
    const parent = parts.find(
      (p) => bboxIntersects(p.bbox, box) && pointInMultiPolygon(hole[0]!, [[p.rings[0]!]]),
    );
    if (parent) parent.rings.push(hole);
    else parts.push({ rings: [hole], bbox: box });
  }
  return parts.map((p) => p.rings);
}

/** POLYGON or MULTIPOLYGON in [longitude, latitude]. */
export function fromWkt(wkt: string): MultiPolygon {
  const out: MultiPolygon = [];
  for (const polygon of wkt.matchAll(/\(\s*(\([^()]*\)(?:\s*,\s*\([^()]*\))*)\s*\)/g)) {
    const rings = [...polygon[1]!.matchAll(/\(([^()]*)\)/g)].map((m) =>
      close(
        m[1]!.split(',').map((pair) => {
          const [lon, lat] = pair.trim().split(/\s+/).map(Number);
          return fromLonLat([lon!, lat!]);
        }),
      ),
    );
    out.push(rings);
  }
  return out;
}

export interface GeoJsonGeometry {
  type: string;
  coordinates: unknown;
}

/** GeoJSON Polygon or MultiPolygon in [longitude, latitude]; empty for other types. */
export function fromGeoJson(g: GeoJsonGeometry | null): MultiPolygon {
  if (!g || (g.type !== 'Polygon' && g.type !== 'MultiPolygon')) return [];
  const polygons = (g.type === 'Polygon' ? [g.coordinates] : g.coordinates) as number[][][][];
  return polygons.map((rings) => rings.map((r) => close(r.map(([lon, lat]) => fromLonLat([lon!, lat!])))));
}

/** GeoJSON LineString or MultiLineString in [longitude, latitude, elevation?]. */
export function linesFromGeoJson(g: GeoJsonGeometry | null): XY[][] {
  if (!g || (g.type !== 'LineString' && g.type !== 'MultiLineString')) return [];
  const lines = (g.type === 'LineString' ? [g.coordinates] : g.coordinates) as number[][][];
  return lines.map((line) => line.map(([lon, lat]) => fromLonLat([lon!, lat!])));
}

/** Geographic box that contains a projected one: [west, south, east, north]. */
export function lonLatBBox([a, b, c, d]: BBox): [number, number, number, number] {
  const corners: LonLat[] = [toLonLat([a, b]), toLonLat([a, d]), toLonLat([c, b]), toLonLat([c, d])];
  const lon = corners.map((p) => p[0]);
  const lat = corners.map((p) => p[1]);
  return [Math.min(...lon), Math.min(...lat), Math.max(...lon), Math.max(...lat)];
}
