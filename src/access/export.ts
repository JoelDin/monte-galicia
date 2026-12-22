import { SOURCES } from '../domain/sources';
import type { AccessPoint, MultiPolygon, PolygonRings, Ring, XY } from '../domain/types';
import { toLonLat } from '../lib/crs';

export interface ExportData {
  plots: { ref14: string; geometry: MultiPolygon; name: string }[];
  access: AccessPoint | null;
  central: XY | null;
  /** ISO timestamp. */
  generatedAt: string;
  /** Translated note: origin and date of the boundaries, and that they are not a survey. */
  notes?: string;
  /** Translated names of the two waypoints. */
  labels?: { access: string; central: string };
}

interface Waypoint {
  id: 'access' | 'central';
  name: string;
  point: XY;
}

function waypoints(d: ExportData): Waypoint[] {
  const out: Waypoint[] = [];
  if (d.access) out.push({ id: 'access', name: d.labels?.access ?? 'access', point: d.access.point });
  if (d.central) out.push({ id: 'central', name: d.labels?.central ?? 'central', point: d.central });
  return out;
}

function attribution(d: ExportData): string {
  const parts = [SOURCES['catastro-wfs'].attribution];
  if (d.access) parts.push(SOURCES[d.access.road.source].attribution);
  return parts.join(' · ');
}

const title = (d: ExportData): string => d.plots.map((p) => p.name).join(', ');

const ENTITIES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&apos;',
};

function escapeXml(text: string): string {
  return (
    text
      // Control characters are illegal in XML 1.0 even when escaped.
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '')
      .replace(/[&<>"']/g, (c) => ENTITIES[c]!)
  );
}

const element = (name: string, text: string | undefined): string =>
  text ? `<${name}>${escapeXml(text)}</${name}>` : '';

/** GPX 1.1. The schema fixes the order: metadata, wpt, trk; and name before desc. */
export function toGpx(d: ExportData): string {
  const at = (p: XY) => {
    const [lon, lat] = toLonLat(p);
    return `lat="${lat.toFixed(7)}" lon="${lon.toFixed(7)}"`;
  };
  const lines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<gpx version="1.1" creator="Monte" xmlns="http://www.topografix.com/GPX/1/1" ' +
      'xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" ' +
      'xsi:schemaLocation="http://www.topografix.com/GPX/1/1 http://www.topografix.com/GPX/1/1/gpx.xsd">',
    `<metadata>${element('name', title(d))}${element('desc', d.notes)}` +
      `<copyright author="${escapeXml(attribution(d))}"/>${element('time', d.generatedAt)}</metadata>`,
    ...waypoints(d).map((w) => `<wpt ${at(w.point)}>${element('name', w.name)}</wpt>`),
  ];
  for (const plot of d.plots) {
    for (const ring of plot.geometry.flat()) {
      const points = ring.map((p) => `<trkpt ${at(p)}/>`).join('');
      lines.push(
        `<trk>${element('name', plot.name)}${element('desc', plot.ref14)}<trkseg>${points}</trkseg></trk>`,
      );
    }
  }
  return [...lines, '</gpx>', ''].join('\n');
}

/** Rounded [lon, lat]; the last point repeats the first exactly, also after rounding. */
function lonLatRing(ring: Ring, direction: 'ccw' | 'cw'): [number, number][] {
  let twiceArea = 0;
  const [ox, oy] = ring[0] ?? [0, 0];
  for (let i = 1; i < ring.length; i++) {
    const [x1, y1] = ring[i - 1]!;
    const [x2, y2] = ring[i]!;
    twiceArea += (x1 - ox) * (y2 - oy) - (x2 - ox) * (y1 - oy);
  }
  const ordered = twiceArea > 0 === (direction === 'ccw') ? ring : ring.toReversed();
  return ordered.map(lonLat7);
}

function lonLat7(p: XY): [number, number] {
  const [lon, lat] = toLonLat(p);
  return [Number(lon.toFixed(7)), Number(lat.toFixed(7))];
}

const orient = (rings: PolygonRings) => rings.map((ring, i) => lonLatRing(ring, i === 0 ? 'ccw' : 'cw'));

/** KML 2.2. Coordinates are lon,lat,altitude and colours aabbggrr. */
export function toKml(d: ExportData): string {
  const coordinates = (ring: [number, number][]) =>
    `<LinearRing><coordinates>${ring.map(([lon, lat]) => `${lon},${lat},0`).join(' ')}</coordinates></LinearRing>`;
  const polygon = (rings: PolygonRings) => {
    const [outer = [], ...holes] = orient(rings);
    const inner = holes.map((h) => `<innerBoundaryIs>${coordinates(h)}</innerBoundaryIs>`).join('');
    return `<Polygon><tessellate>1</tessellate><outerBoundaryIs>${coordinates(outer)}</outerBoundaryIs>${inner}</Polygon>`;
  };
  const icon = (id: string, color: string) =>
    `<Style id="${id}"><IconStyle><color>${color}</color><Icon>` +
    '<href>https://maps.google.com/mapfiles/kml/paddle/wht-blank.png</href></Icon></IconStyle></Style>';
  const plots = d.plots.map(({ name, ref14, geometry }) => {
    const parts = geometry.map(polygon).join('');
    const shape = geometry.length > 1 ? `<MultiGeometry>${parts}</MultiGeometry>` : parts;
    return `<Placemark>${element('name', name)}${element('description', ref14)}<styleUrl>#plot</styleUrl>${shape}</Placemark>`;
  });
  const points = waypoints(d).map(({ id, name, point }) => {
    const [lon, lat] = lonLat7(point);
    return (
      `<Placemark>${element('name', name)}<styleUrl>#${id}</styleUrl>` +
      `<Point><coordinates>${lon},${lat},0</coordinates></Point></Placemark>`
    );
  });
  const description = [d.notes, attribution(d), d.generatedAt].filter(Boolean).join('\n');
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<kml xmlns="http://www.opengis.net/kml/2.2"><Document>',
    `${element('name', title(d))}${element('description', description)}`,
    '<Style id="plot"><LineStyle><color>ff2a8cff</color><width>3</width></LineStyle>' +
      '<PolyStyle><color>402a8cff</color></PolyStyle></Style>',
    icon('access', 'ffd08a1e'),
    icon('central', 'ff2a8cff'),
    ...plots,
    ...points,
    '</Document></kml>',
    '',
  ].join('\n');
}

/** RFC 7946: WGS84, exterior rings counter-clockwise, holes clockwise. */
export function toGeoJson(d: ExportData): string {
  const plots = d.plots.map(({ ref14, name, geometry }) => {
    const parts = geometry.map(orient);
    return {
      type: 'Feature',
      id: ref14,
      properties: { kind: 'plot', ref14, name },
      geometry:
        parts.length === 1
          ? { type: 'Polygon', coordinates: parts[0] }
          : { type: 'MultiPolygon', coordinates: parts },
    };
  });
  const points = waypoints(d).map(({ id, name, point }) => ({
    type: 'Feature',
    properties: { kind: id, name },
    geometry: { type: 'Point', coordinates: lonLat7(point) },
  }));
  const collection = {
    type: 'FeatureCollection',
    generatedAt: d.generatedAt,
    attribution: attribution(d),
    ...(d.notes ? { notes: d.notes } : {}),
    features: [...plots, ...points],
  };
  return `${JSON.stringify(collection)}\n`;
}

export function downloadText(name: string, mime: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: `${mime};charset=utf-8` }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  // Safari cancels the download if the URL is revoked at once.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
