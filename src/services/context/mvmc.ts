import type { ContextItem, MultiPolygon, Ring } from '../../domain/types';
import { bboxIntersects, bboxOf } from '../../lib/geometry';
import { DAY, fetchJson } from '../../lib/http';

/** Static files made by scripts/build-mvmc.py from the Xunta shapefile. */
interface Index {
  date: string;
  /** Units per metre of the ring coordinates. */
  scale: number;
  tiles: { id: string; bbox: [number, number, number, number]; count: number }[];
}

interface Monte {
  id: number;
  name: string | null;
  municipality: string | null;
  community: string | null;
  date: string | null;
  hectares: number | null;
  /** Parts, rings, and [x0, y0, dx, dy, dx, dy...] without the closing vertex. */
  rings: number[][][];
}

export function decodeRing(values: number[], scale: number): Ring {
  const ring: Ring = [];
  let [x, y] = [0, 0];
  for (let i = 0; i + 1 < values.length; i += 2) {
    x += values[i]!;
    y += values[i + 1]!;
    ring.push([x / scale, y / scale]);
  }
  if (ring[0]) ring.push(ring[0]);
  return ring;
}

/** The site may live in a subfolder (GitHub Pages), so the path is relative to the document. */
function defaultBase(): string {
  return new URL('data/mvmc/', document.baseURI).href;
}

export async function loadMontes(
  plot: MultiPolygon,
  signal?: AbortSignal,
  base = defaultBase(),
): Promise<{ montes: ContextItem[]; date: string }> {
  const options = { source: 'xunta-mvmc', signal } as const;
  const index = (await fetchJson<Index>(new URL('index.json', base).href, { ...options, ttlMs: DAY })).data;
  const box = bboxOf(plot);
  const tiles = await Promise.all(
    index.tiles
      .filter((t) => bboxIntersects(t.bbox, box))
      .map((t) => {
        // The version in the URL avoids mixing cached tiles of different editions.
        const url = new URL(`tiles/${t.id}.json?v=${index.date}`, base).href;
        return fetchJson<Monte[]>(url, { ...options, ttlMs: 90 * DAY });
      }),
  );
  const montes = tiles
    .flatMap((t) => t.data)
    .map((m): ContextItem => ({
      kind: 'mvmc',
      title: m.name ?? m.community ?? String(m.id),
      detail: [m.community, m.municipality].filter((s) => s !== null).join(' · ') || null,
      date: m.date,
      share: null,
      geometry: m.rings.map((part) => part.map((r) => decodeRing(r, index.scale))),
    }));
  return { montes, date: index.date };
}
