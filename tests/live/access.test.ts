import { describe, expect, it } from 'vitest';
import { directionsUrl, fetchRoads, findAccess, formatDecimal } from '../../src/access';
import type { AccessPoint, RoadSegment, XY } from '../../src/domain/types';
import { bboxOf, distanceToBoundary, expandBBox, pointInMultiPolygon } from '../../src/lib/geometry';
import { fetchParcel } from '../../src/services/catastro';

const PLOTS = [
  '27025A05600002',
  '27025A07500172',
  '27025A02900001',
  '27025A00400386',
  '27025A00100155',
  '27025A04100006',
];

/** Points along a line every `step` metres, a deliberately different method from the one under test. */
function* walk(line: XY[], step: number): Generator<XY> {
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1]!, line[i]!];
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
    for (let k = 0; k <= n; k++) yield [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n];
  }
}

function distanceToLine(p: XY, line: XY[]): number {
  let best = Infinity;
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1]!, line[i]!];
    const l2 = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2;
    const t =
      l2 && Math.min(1, Math.max(0, ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / l2));
    best = Math.min(best, Math.hypot(a[0] + t * (b[0] - a[0]) - p[0], a[1] + t * (b[1] - a[1]) - p[1]));
  }
  return best;
}

describe.concurrent('access to the example plots', () => {
  it.each(PLOTS)('%s', async (ref) => {
    const { geometry } = await fetchParcel(ref);
    const { value, status, source } = await findAccess(geometry);
    expect(status).toBe('ok');
    const { nearest, nearestPaved, searchedRadius } = value!;
    const { roads } = await fetchRoads(expandBBox(bboxOf(geometry), searchedRadius));
    const drivable = roads.filter((r) => r.kind !== 'path');

    const sampled = (list: RoadSegment[]) => {
      let best = Infinity;
      for (const r of list) {
        for (const p of walk(r.line, 1)) {
          best = Math.min(
            best,
            pointInMultiPolygon(p, geometry) ? 0 : distanceToBoundary(p, geometry).distance,
          );
        }
      }
      return best;
    };
    const check = (a: AccessPoint, list: RoadSegment[]) => {
      const mapped = list.find((r) => r.id === a.road.id)!;
      expect(distanceToLine(a.point, mapped.line)).toBeLessThan(0.01);
      const d = distanceToBoundary(a.point, geometry).distance;
      if (a.walkDistance > 0) expect(d).toBeCloseTo(a.walkDistance, 6);
      else expect(d < 0.02 || pointInMultiPolygon(a.point, geometry)).toBe(true);
      // Sampling every metre can only overestimate the minimum, by less than half a metre.
      const minimum = sampled(list);
      expect(minimum).toBeGreaterThanOrEqual(a.walkDistance - 1e-6);
      expect(minimum - a.walkDistance).toBeLessThan(0.5);
    };
    check(nearest!, drivable);
    if (nearestPaved)
      check(
        nearestPaved,
        drivable.filter((r) => r.paved),
      );

    const show = (a: AccessPoint | null) =>
      a &&
      `${a.road.id} ${a.road.kind} ${a.walkDistance.toFixed(4)} m @ ${formatDecimal(a.point)} ${a.bearing?.toFixed(2)}`;
    console.info(`${ref} [${source}, ${searchedRadius} m] ${show(nearest)} | paved: ${show(nearestPaved)}`);
    expect(decodeURIComponent(directionsUrl(nearest!.point))).toContain(
      formatDecimal(nearest!.point).replace(' ', ''),
    );
  });
});
