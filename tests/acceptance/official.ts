/** Independent arithmetic on the official answers: nothing here comes from the code of the app. */
type XY = [number, number];

export interface OfficialPlot {
  /** Rings of every part, exterior and holes, in EPSG:25829. */
  rings: XY[][];
  /** Shoelace sum of the exteriors minus the holes, m². */
  area: number;
  /** areaValue of the drawing service; of one of the parts when there are several. */
  areaValue: number | null;
}

async function text(url: string): Promise<string> {
  const response = await fetch(url, { signal: AbortSignal.timeout(40_000) });
  if (!response.ok) throw new Error(`${response.status} ${url}`);
  return response.text();
}

const shoelace = (ring: XY[]) =>
  Math.abs(
    ring.reduce(
      (sum, [x, y], i) => sum + x * ring[(i + 1) % ring.length][1] - ring[(i + 1) % ring.length][0] * y,
      0,
    ),
  ) / 2;

export async function officialPlot(ref14: string): Promise<OfficialPlot> {
  const gml = await text(
    'https://ovc.catastro.meh.es/INSPIRE/wfsCP.aspx?service=wfs&version=2&request=getfeature&STOREDQUERIE_ID=GetParcel' +
      `&refcat=${ref14}&srsname=EPSG:25829`,
  );
  const read = (tag: string) =>
    [...gml.matchAll(new RegExp(`<gml:${tag}>[\\s\\S]*?<gml:posList[^>]*>([^<]+)<`, 'g'))].map((m) => {
      const n = m[1].trim().split(/\s+/).map(Number);
      return Array.from({ length: n.length / 2 }, (_, i): XY => [n[2 * i], n[2 * i + 1]]);
    });
  const exteriors = read('exterior');
  const holes = read('interior');
  const sum = (rings: XY[][]) => rings.reduce((total, ring) => total + shoelace(ring), 0);
  const areaValue = /<cp:areaValue[^>]*>([\d.]+)</.exec(gml);
  return {
    rings: [...exteriors, ...holes],
    area: sum(exteriors) - sum(holes),
    areaValue: areaValue ? Number(areaValue[1]) : null,
  };
}

/** Even-odd rule over all the rings, so holes count as outside. */
export function inside([x, y]: XY, rings: XY[][]): boolean {
  let odd = false;
  for (const ring of rings) {
    ring.forEach(([x1, y1], i) => {
      const [x2, y2] = ring[(i + 1) % ring.length];
      if (y1 > y !== y2 > y && x < ((x2 - x1) * (y - y1)) / (y2 - y1) + x1) odd = !odd;
    });
  }
  return odd;
}

export function distanceToLine([x, y]: XY, line: XY[]): number {
  let best = Infinity;
  for (let i = 1; i < line.length; i++) {
    const [ax, ay] = line[i - 1];
    const [dx, dy] = [line[i][0] - ax, line[i][1] - ay];
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
    best = Math.min(best, Math.hypot(x - ax - t * dx, y - ay - t * dy));
  }
  return best;
}

/** Metres from a point (longitude, latitude) to the nearest road of the official network. */
export async function distanceToRoad([lon, lat]: XY): Promise<number> {
  const d = 0.0005;
  const roads = JSON.parse(
    await text(
      'https://api-features.idee.es/collections/roadlink/items?f=json&limit=200' +
        `&bbox=${lon - d},${lat - d},${lon + d},${lat + d}`,
    ),
  ) as { features: { geometry: { type: string; coordinates: unknown } }[] };
  const scale: XY = [111_320 * Math.cos((lat * Math.PI) / 180), 111_133];
  const lines = roads.features.flatMap(({ geometry }) =>
    geometry.type === 'LineString'
      ? [geometry.coordinates as number[][]]
      : (geometry.coordinates as number[][][]),
  );
  return Math.min(
    ...lines.map((line) =>
      distanceToLine(
        [0, 0],
        line.map(([x, y]): XY => [(x - lon) * scale[0], (y - lat) * scale[1]]),
      ),
    ),
  );
}

/** Heights of the 2 m model of the Xunta, asked to its server point by point. */
export async function officialHeights(points: XY[]): Promise<(number | null)[]> {
  const geometry = JSON.stringify({ points, spatialReference: { wkid: 25829 } });
  const { samples } = JSON.parse(
    await text(
      'https://ideg.xunta.gal/servizos/rest/services/Elevacions/Mdt2_PNOA09_10/ImageServer/getSamples' +
        `?geometry=${encodeURIComponent(geometry)}&geometryType=esriGeometryMultipoint&returnFirstValueOnly=true&f=json`,
    ),
  ) as { samples: { locationId: number; value: string }[] };
  return points.map((_, i) => {
    const sample = samples.find((s) => s.locationId === i);
    return sample && Number.isFinite(Number(sample.value)) ? Number(sample.value) : null;
  });
}
