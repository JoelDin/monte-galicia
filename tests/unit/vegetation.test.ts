// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { HeightClassGrid, MultiPolygon, PointCloud } from '../../src/domain/types';
import { vegetationFromCloud } from '../../src/lidar';
import { HEIGHT_CLASSES, vegetationFromClasses } from '../../src/services/terrain';
import { decodeHeightClasses } from '../../src/services/terrain/heights';
import crop from '../fixtures/terrain/heights-crop.json';

const X = 617_000;
const Y = 4_837_000;
const rectangle = (w: number, h: number): MultiPolygon => [
  [
    [
      [X, Y],
      [X + w, Y],
      [X + w, Y + h],
      [X, Y + h],
      [X, Y],
    ],
  ],
];

describe('decodeHeightClasses', () => {
  // Heights read with the /identify operation at the pixels that have each colour.
  it.each([
    [[253, 253, 253], 0.241577],
    [[252, 249, 25], 1.23999],
    [[252, 249, 25], 4.518921],
    [[255, 142, 61], 6.398895],
    [[255, 142, 61], 8.923492],
    [[255, 0, 0], 11.748596],
    [[255, 61, 236], 17.719086],
    [[255, 61, 236], 19.335114],
    [[168, 0, 132], 25.111603],
    [[13, 178, 255], 34.472046],
    [[0, 92, 230], 41.460022],
  ])('colour %j is the class of %f m', (rgb, metres) => {
    const [k] = decodeHeightClasses([...rgb, 255]);
    const { from, to } = HEIGHT_CLASSES[k];
    expect(metres).toBeGreaterThanOrEqual(from);
    expect(metres).toBeLessThanOrEqual(to ?? Infinity);
  });
  it('tolerates small colour changes and discards unknown and transparent pixels', () => {
    expect([
      ...decodeHeightClasses([250, 5, 3, 255, 0, 0, 0, 0, 0, 200, 0, 255, 255, 255, 255, 255]),
    ]).toEqual([3, 255, 255, 0]);
  });
  it('counts the same as Pillow on an official image', () => {
    const rgba = readFileSync(new URL('../fixtures/terrain/heights-crop.bin', import.meta.url));
    const counts = HEIGHT_CLASSES.map(() => 0);
    for (const k of decodeHeightClasses(rgba)) counts[k]++;
    expect(counts).toEqual(crop.counts);
  });
});

describe('vegetationFromClasses', () => {
  const grid = (f: (c: number, r: number) => number): HeightClassGrid => ({
    x0: X + 0.5,
    y0: Y + 9.5,
    cell: 1,
    width: 10,
    height: 10,
    data: Uint8Array.from({ length: 100 }, (_, i) => f(i % 10, Math.floor(i / 10))),
  });
  it('gives the share of each class and no exact heights', () => {
    const v = vegetationFromClasses(
      grid((c) => (c < 5 ? 0 : c < 8 ? 2 : 5)),
      rectangle(10, 10),
    )!;
    expect(v.cover).toBeCloseTo(0.5);
    expect(v.classes[2]).toEqual({ from: 5, to: 10, share: 0.3 });
    expect(v.classes[5].share).toBeCloseTo(0.2);
    expect(v.p95Height).toBeNull();
  });
  it('leaves cells without data out', () => {
    expect(
      vegetationFromClasses(
        grid((c) => (c < 5 ? 255 : 1)),
        rectangle(10, 10),
      )!.cover,
    ).toBe(1);
    expect(
      vegetationFromClasses(
        grid(() => 255),
        rectangle(10, 10),
      ),
    ).toBeNull();
  });
});

describe('vegetationFromCloud', () => {
  function cloud(points: [x: number, y: number, h: number, k: number][]): PointCloud {
    return {
      count: points.length,
      origin: [X, Y, 0],
      positions: Float32Array.from(points.flatMap(([x, y, h]) => [x, y, 100 + h])),
      heights: Float32Array.from(points.map((p) => p[2])),
      classes: Uint8Array.from(points.map((p) => p[3])),
      colors: null,
      fileNames: [],
      totalInClip: points.length,
      date: null,
      bbox: [X, Y, X + 20, Y + 20],
    };
  }
  /** Ground in every 2 m cell of a 20 x 20 m plot, plus the given points. */
  const withGround = (extra: [number, number, number, number][]) => {
    const all = [...extra];
    for (let x = 1; x < 20; x += 2) for (let y = 1; y < 20; y += 2) all.push([x, y, 0, 2]);
    return cloud(all);
  };
  const plot = rectangle(20, 20);

  it('measures cover and canopy heights by cell', () => {
    // 25 of the 100 cells have trees of 10 m, one of them 20 m; low returns under them do not count.
    const trees: [number, number, number, number][] = [];
    for (let i = 0; i < 25; i++) {
      const x = 1 + 2 * (i % 5);
      const y = 1 + 2 * Math.floor(i / 5);
      trees.push([x, y, i === 0 ? 20 : 10, 5], [x + 0.3, y, 1, 3]);
    }
    const v = vegetationFromCloud(withGround(trees), plot)!;
    expect(v.cover).toBeCloseTo(0.25);
    expect(v.threshold).toBe(2);
    expect(v.maxHeight).toBe(20);
    expect(v.meanHeight).toBeCloseTo(10.4);
    expect(v.p95Height).toBeCloseTo(10);
    expect(v.classes[0].share).toBeCloseTo(0.75);
    expect(v.classes[2].share).toBeCloseTo(0.24);
    expect(v.classes[4].share).toBeCloseTo(0.01);
  });
  it('ignores outliers, buildings, scrub under 2 m and points outside the plot', () => {
    const v = vegetationFromCloud(
      withGround([
        [1, 1, 200, 5],
        [3, 3, 8, 6],
        [5, 5, 1.5, 3],
        [25, 5, 30, 5],
        [7, 7, 12, 5],
      ]),
      plot,
    )!;
    expect(v.cover).toBeCloseTo(0.01);
    expect(v.maxHeight).toBe(12);
  });
  it('uses unclassified returns only if the file has no vegetation classes', () => {
    expect(vegetationFromCloud(withGround([[1, 1, 9, 1]]), plot)!.cover).toBeCloseTo(0.01);
    expect(
      vegetationFromCloud(
        withGround([
          [1, 1, 9, 1],
          [5, 5, 9, 4],
        ]),
        plot,
      )!.maxHeight,
    ).toBe(9);
    expect(
      vegetationFromCloud(
        withGround([
          [1, 1, 9, 1],
          [5, 5, 9, 4],
        ]),
        plot,
      )!.cover,
    ).toBeCloseTo(0.01);
  });
  it('has no canopy heights without trees, and is null without data', () => {
    expect(vegetationFromCloud(withGround([]), plot)).toMatchObject({
      cover: 0,
      meanHeight: null,
      maxHeight: null,
    });
    expect(vegetationFromCloud(cloud([[5, 5, NaN, 5]]), plot)).toBeNull();
  });
});
