import { ServiceError } from '../domain/errors';
import type {
  AccessPoint,
  AccessResult,
  BBox,
  MultiPolygon,
  RoadKind,
  RoadSegment,
  Sourced,
  XY,
} from '../domain/types';
import { bboxOf, expandBBox, nearestPointOnSegment, plotMetrics, pointInMultiPolygon } from '../lib/geometry';
import { trueBearing } from './bearing';
import { fetchRoads } from './roads';
import type { RoadsResult } from './roads';

/** Buffers around the plot tried in turn, metres. */
export const SEARCH_RADII = [300, 800, 1500, 3000] as const;

/** Below this distance the road is considered to touch the plot. */
const TOUCH = 0.01;
/** Closer than this a direction is meaningless on the ground. */
const MIN_BEARING_DISTANCE = 0.5;

export const isDrivable = (kind: RoadKind): boolean => kind !== 'path';

const dist = (p: XY, q: XY): number => Math.hypot(p[0] - q[0], p[1] - q[1]);

/** Point where segments a-b and c-d cross, or null (also when parallel: the end points cover that case). */
function crossing(a: XY, b: XY, c: XY, d: XY): XY | null {
  const [rx, ry] = [b[0] - a[0], b[1] - a[1]];
  const [sx, sy] = [d[0] - c[0], d[1] - c[1]];
  const den = rx * sy - ry * sx;
  if (den === 0) return null;
  const t = ((c[0] - a[0]) * sy - (c[1] - a[1]) * sx) / den;
  const u = ((c[0] - a[0]) * ry - (c[1] - a[1]) * rx) / den;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? [a[0] + t * rx, a[1] + t * ry] : null;
}

interface Approach {
  road: RoadSegment;
  /** On the road. */
  point: XY;
  /** On the plot. */
  boundary: XY;
  distance: number;
}

function lineBox(line: XY[]): BBox {
  let [a, b, c, d] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of line) {
    a = Math.min(a, x);
    b = Math.min(b, y);
    c = Math.max(c, x);
    d = Math.max(d, y);
  }
  return [a, b, c, d];
}

function boxDistance(p: BBox, q: BBox): number {
  return Math.hypot(Math.max(0, p[0] - q[2], q[0] - p[2]), Math.max(0, p[1] - q[3], q[1] - p[3]));
}

/** Shortest approach between a road and the plot, or null if it is further than `limit`. */
function approach(
  road: RoadSegment,
  plot: MultiPolygon,
  plotBox: BBox,
  centre: () => XY,
  limit: number,
): Approach | null {
  const { line } = road;
  const roadBox = lineBox(line);
  if (boxDistance(roadBox, plotBox) > limit) return null;
  let best: Approach | null = null;
  let bestDistance = limit;
  let touching: XY[] = [];
  const consider = (point: XY, boundary: XY) => {
    const distance = dist(point, boundary);
    if (distance <= TOUCH) touching.push(point);
    if (distance < bestDistance || (!best && distance <= bestDistance)) {
      best = { road, point, boundary, distance };
      bestDistance = distance;
    }
  };
  for (const ring of plot.flat()) {
    for (let j = 1; j < ring.length; j++) {
      const c = ring[j - 1]!;
      const d = ring[j]!;
      const edge: BBox = [
        Math.min(c[0], d[0]),
        Math.min(c[1], d[1]),
        Math.max(c[0], d[0]),
        Math.max(c[1], d[1]),
      ];
      if (boxDistance(edge, roadBox) > Math.max(bestDistance, TOUCH)) continue;
      for (let i = 1; i < line.length; i++) {
        const a = line[i - 1]!;
        const b = line[i]!;
        const cross = crossing(a, b, c, d);
        if (cross) {
          consider(cross, cross);
          continue;
        }
        // Without a crossing, the minimum is always at an end of one of the two segments.
        consider(a, nearestPointOnSegment(a, c, d));
        consider(b, nearestPointOnSegment(b, c, d));
        consider(nearestPointOnSegment(c, a, b), c);
        consider(nearestPointOnSegment(d, a, b), d);
      }
    }
  }
  if (touching.length === 0 && pointInMultiPolygon(line[0]!, plot)) {
    // The whole road lies inside the plot: any of its points is already there.
    touching = line.slice(1).map((b, i) => nearestPointOnSegment(centre(), line[i]!, b));
  }
  if (touching.length > 0) {
    const goal = centre();
    const point = touching.reduce((p, q) => (dist(q, goal) < dist(p, goal) ? q : p));
    return { road, point, boundary: point, distance: 0 };
  }
  return best;
}

/** Order among roads that all touch the plot: road before track, paved before unpaved. */
const quality = ({ kind, paved }: RoadSegment): number => (kind === 'road' ? 0 : 2) + (paved ? 0 : 1);

function nearestOf(plot: MultiPolygon, roads: RoadSegment[]): AccessPoint | null {
  const plotBox = bboxOf(plot);
  let cached: XY | null = null;
  const centre = () => (cached ??= plotMetrics(plot).centralPoint);
  let best: Approach | null = null;
  for (const road of roads) {
    const a = approach(road, plot, plotBox, centre, best?.distance ?? Infinity);
    if (!a) continue;
    const better =
      !best ||
      a.distance < best.distance ||
      (a.distance === best.distance &&
        (quality(road) - quality(best.road) || dist(a.point, centre()) - dist(best.point, centre())) < 0);
    if (better) best = a;
  }
  if (!best) return null;
  return {
    point: best.point,
    boundaryPoint: best.boundary,
    walkDistance: best.distance,
    bearing: best.distance < MIN_BEARING_DISTANCE ? null : trueBearing(best.point, best.boundary),
    road: best.road,
  };
}

/** Nearest drivable road or track to the plot (paths are ignored) and nearest paved one if different. */
export function computeAccess(
  plot: MultiPolygon,
  roads: RoadSegment[],
): { nearest: AccessPoint | null; nearestPaved: AccessPoint | null } {
  const drivable = roads.filter((r) => isDrivable(r.kind) && r.line.length > 1);
  const nearest = nearestOf(plot, drivable);
  if (!nearest || nearest.road.paved) return { nearest, nearestPaved: null };
  return {
    nearest,
    nearestPaved: nearestOf(
      plot,
      drivable.filter((r) => r.paved),
    ),
  };
}

/**
 * Widens the search until the results are provably the nearest ones: every road closer than the radius is
 * in the downloaded box, so a road found further away than the radius may not be the nearest.
 */
export async function findAccess(plot: MultiPolygon, signal?: AbortSignal): Promise<Sourced<AccessResult>> {
  const box = bboxOf(plot);
  let found: { data: RoadsResult; value: AccessResult } | null = null;
  let last: RoadsResult | null = null;
  for (const radius of SEARCH_RADII) {
    let data: RoadsResult;
    try {
      data = await fetchRoads(expandBBox(box, radius), signal);
    } catch (e) {
      if (signal?.aborted) throw new ServiceError('aborted', 'ign-transportes');
      if (found) break; // Only the paved alternative was missing.
      const source = e instanceof ServiceError ? e.source : 'ign-transportes';
      return { value: null, source, date: null, status: 'error' };
    }
    // Two sources are never mixed: the paved alternative must come from the same network.
    if (found && data.source !== found.data.source) break;
    last = data;
    const proven = (a: AccessPoint | null) => (a && a.walkDistance <= radius ? a : null);
    const { nearest, nearestPaved } = computeAccess(plot, data.roads);
    if (!proven(nearest)) continue;
    found = {
      data,
      value: { nearest, nearestPaved: proven(nearestPaved), source: data.source, searchedRadius: radius },
    };
    if (nearest?.road.paved || found.value.nearestPaved) break;
  }
  const data = found?.data ?? last;
  return {
    value: found?.value ?? null,
    source: data?.source ?? 'ign-transportes',
    date: null, // The services do not publish the date of the dataset.
    fetchedAt: data?.fetchedAt,
    status: found ? 'ok' : 'missing',
    ...(data?.stale ? { stale: true } : {}),
  };
}
