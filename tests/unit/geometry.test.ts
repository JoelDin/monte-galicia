import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { MultiPolygon, Ring, XY } from '../../src/domain/types';
import {
  bboxOf,
  centroidOf,
  clipShare,
  distanceToBoundary,
  expandBBox,
  interiorPoint,
  mergeBBox,
  multiPolygonArea,
  nearestPointOnSegment,
  plotMetrics,
  pointInMultiPolygon,
} from '../../src/lib/geometry';
import { parseSurfaces } from '../../src/services/catastro/gml';

const load = (ref: string): MultiPolygon =>
  parseSurfaces(readFileSync(`tests/fixtures/catastro/parcel-${ref}.xml`, 'latin1'));
const rect = (x: number, y: number, w: number, h: number): Ring => [
  [x, y],
  [x + w, y],
  [x + w, y + h],
  [x, y + h],
  [x, y],
];
const move = (mp: MultiPolygon, dx: number, dy: number): MultiPolygon =>
  mp.map((p) => p.map((r) => r.map(([x, y]): XY => [x + dx, y + dy])));

// Computed with Shapely 2 (GEOS) from the same official geometry.
const EXPECTED = [
  {
    ref: '27025A05600002',
    area: 1891388.735,
    perimeter: 7783.521,
    rect: [2536.55, 1345.38],
    centroid: [622067.25, 4828314.678],
    centroidInside: true,
    parts: 1,
    holes: 0,
    incircle: 457.555,
    shift: [300, 150, 0.592407],
  },
  {
    ref: '27025A07500172',
    area: 505319.265,
    perimeter: 6299.507,
    rect: [1511.19, 1063.21],
    centroid: [622905.952, 4830202.583],
    centroidInside: false,
    parts: 1,
    holes: 0,
    incircle: 156.367,
    shift: [-60, 40, 0.733264],
  },
  {
    ref: '27025A02900001',
    area: 19799.651,
    perimeter: 2463.027,
    rect: [1356.75, 493.72],
    centroid: [622433.676, 4839738.974],
    centroidInside: false,
    parts: 4,
    holes: 0,
    incircle: 28.108,
    shift: [15, -10, 0.317515],
  },
  {
    ref: '27025A00400386',
    area: 300.993,
    perimeter: 80.362,
    rect: [31.1, 10.41],
    centroid: [619680.639, 4841589.545],
    centroidInside: true,
    parts: 1,
    holes: 0,
    incircle: 5.13,
    shift: [3, 2, 0.729664],
  },
  {
    ref: '27025A00100155',
    area: 2525.884,
    perimeter: 275.152,
    rect: [77.53, 49.6],
    centroid: [618470.66, 4842490.051],
    centroidInside: true,
    parts: 1,
    holes: 1,
    incircle: 19.216,
    shift: [8, 5, 0.683865],
  },
  {
    ref: '27025A04100006',
    area: 264248.028,
    perimeter: 2427.059,
    rect: [770.74, 587.42],
    centroid: [616768.871, 4836217.002],
    centroidInside: true,
    parts: 1,
    holes: 0,
    incircle: 214.668,
    shift: null,
  },
] as const;

describe.each(EXPECTED)('real plot $ref', (e) => {
  const plot = load(e.ref);
  const m = plotMetrics(plot);

  it('matches the reference measurements', () => {
    expect(m.area).toBeCloseTo(e.area, 2);
    expect(m.perimeter).toBeCloseTo(e.perimeter, 2);
    expect(m.length).toBeCloseTo(e.rect[0], 1);
    expect(m.width).toBeCloseTo(e.rect[1], 1);
    expect(m.centroid[0]).toBeCloseTo(e.centroid[0], 2);
    expect(m.centroid[1]).toBeCloseTo(e.centroid[1], 2);
    expect(m).toMatchObject({ parts: e.parts, holes: e.holes, centroidInside: e.centroidInside });
  });

  it('gives a central point inside, away from the boundary', () => {
    expect(pointInMultiPolygon(m.centralPoint, plot)).toBe(true);
    expect(distanceToBoundary(m.centralPoint, plot).distance).toBeGreaterThan(2);
    if (e.centroidInside) expect(m.centralPoint).toEqual(m.centroid);
  });

  it('finds the pole of inaccessibility', () => {
    const p = interiorPoint(plot);
    expect(pointInMultiPolygon(p, plot)).toBe(true);
    // The multi-part plot has its widest circle in its largest part.
    expect(distanceToBoundary(p, plot).distance).toBeGreaterThan(e.incircle * 0.97);
  });

  it('measures overlaps', () => {
    expect(clipShare(plot, plot)).toBeCloseTo(1, 9);
    if (e.shift) {
      const [dx, dy, share] = e.shift;
      expect(Math.abs(clipShare(plot, move(plot, dx, dy)) - share)).toBeLessThan(0.001);
    }
  });
});

describe('clipShare', () => {
  const plot: MultiPolygon = [[rect(0, 0, 100, 100)]];

  it('handles simple overlaps, holes and disjoint shapes', () => {
    expect(clipShare(plot, [[rect(50, 0, 100, 100)]])).toBeCloseTo(0.5, 6);
    expect(clipShare(plot, [[rect(-50, -50, 300, 300), rect(0, 0, 50, 100)]])).toBeCloseTo(0.5, 6);
    expect(clipShare(plot, [[rect(200, 200, 10, 10)]])).toBe(0);
    expect(clipShare(plot, [])).toBe(0);
    expect(clipShare([], plot)).toBe(0);
  });

  it('counts overlapping parts once', () => {
    expect(clipShare(plot, [[rect(0, 0, 60, 100)], [rect(40, 0, 20, 100)]])).toBeCloseTo(0.6, 6);
  });

  it('leaves out the holes of the plot', () => {
    const ring: MultiPolygon = [[rect(0, 0, 100, 100), rect(25, 25, 50, 50)]];
    expect(clipShare(ring, [[rect(25, 25, 50, 50)]])).toBeCloseTo(0, 6);
    expect(clipShare(ring, [[rect(0, 0, 50, 100)]])).toBeCloseTo(0.5, 3);
  });

  it('is fast with the largest plot', () => {
    const large = load('27025A05600002');
    const start = performance.now();
    clipShare(large, move(large, 100, 100));
    expect(performance.now() - start).toBeLessThan(150);
  });
});

describe('interior points of difficult shapes', () => {
  it.each<[string, MultiPolygon]>([
    ['a frame', [[rect(0, 0, 100, 100), rect(5, 5, 90, 90)]]],
    ['two separate parts', [[rect(0, 0, 10, 10)], [rect(1000, 0, 20, 20)]]],
    ['a 40 cm sliver', [[rect(0, 0, 500, 0.4)]]],
    [
      'a thin diagonal strip',
      [
        [
          [
            [0, 0],
            [1000, 1000],
            [1000, 1001],
            [0, 1],
            [0, 0],
          ],
        ],
      ],
    ],
  ])('works with %s', (_, shape) => {
    const p = plotMetrics(shape).centralPoint;
    expect(pointInMultiPolygon(p, shape)).toBe(true);
    expect(distanceToBoundary(p, shape).distance).toBeGreaterThan(0.1);
  });
});

describe('basic helpers', () => {
  it('works with holes and parts', () => {
    const shape: MultiPolygon = [[rect(0, 0, 10, 10), rect(4, 4, 2, 2)], [rect(20, 0, 10, 10)]];
    expect(multiPolygonArea(shape)).toBe(196);
    expect(pointInMultiPolygon([5, 5], shape)).toBe(false);
    expect(pointInMultiPolygon([1, 1], shape)).toBe(true);
    expect(pointInMultiPolygon([25, 5], shape)).toBe(true);
    expect(pointInMultiPolygon([15, 5], shape)).toBe(false);
    expect(centroidOf([[rect(0, 0, 10, 10)], [rect(20, 0, 10, 10)]])).toEqual([15, 5]);
    expect(distanceToBoundary([5, 3], shape)).toEqual({ distance: 1, point: [5, 4] });
  });

  it('handles boxes and segments', () => {
    expect(bboxOf([[rect(1, 2, 3, 4)]])).toEqual([1, 2, 4, 6]);
    expect(expandBBox([1, 2, 4, 6], 1)).toEqual([0, 1, 5, 7]);
    expect(
      mergeBBox([
        [0, 0, 1, 1],
        [-5, 3, 0, 9],
      ]),
    ).toEqual([-5, 0, 1, 9]);
    expect(nearestPointOnSegment([5, 5], [0, 0], [10, 0])).toEqual([5, 0]);
    expect(nearestPointOnSegment([-5, 5], [0, 0], [10, 0])).toEqual([0, 0]);
    expect(nearestPointOnSegment([5, 5], [1, 1], [1, 1])).toEqual([1, 1]);
  });
});
