import { describe, expect, it } from 'vitest';
import type { MultiPolygon } from '../../src/domain/types';
import { withDensity } from '../../src/export/imageDensity';
import {
  fitView,
  gridCells,
  type LabelItem,
  locators,
  overlapArea,
  placeLabels,
  type Rect,
  roundLength,
  roundScale,
  toGround,
  toPixel,
  type View,
} from '../../src/export/imageLayout';
import { fillMissingSea, planRaster, RASTERS } from '../../src/export/imageRaster';

const FRAME: Rect = { x: 0, y: 0, w: 1000, h: 800 };

describe('scale and position', () => {
  it('uses round scales that never cut the plots', () => {
    expect([1, 1234, 1250, 5001, 74_000, 99_999].map(roundScale)).toEqual([
      1, 1250, 1250, 6000, 75_000, 100_000,
    ]);
    expect([1, 7, 49.9, 50, 999].map(roundLength)).toEqual([1, 5, 20, 50, 500]);
  });

  it('keeps the plot inside the padding, centred, with square pixels', () => {
    const view = fitView(
      [600_000, 4_800_000, 602_000, 4_801_000],
      { ...FRAME, x: 50, y: 20 },
      { padding: 100, minResolution: 0.1 },
    );
    expect(view.resolution).toBe(2.5);
    expect(view.scale).toBeNull();
    expect(toPixel(view, [600_000, 4_801_000])).toEqual([150, 220]);
    expect(toPixel(view, [602_000, 4_800_000])).toEqual([950, 620]);
    expect(toGround(view, [150, 220])).toEqual([600_000, 4_801_000]);
    expect((view.bbox[2] - view.bbox[0]) / view.rect.w).toBeCloseTo(
      (view.bbox[3] - view.bbox[1]) / view.rect.h,
      9,
    );
  });

  it('prints at the scale it says', () => {
    const view = fitView([0, 0, 2000, 1000], FRAME, { padding: 0, minResolution: 0.1, dpi: 300 });
    expect(view.scale).toBe(25_000);
    // One inch of paper, 300 pixels, is 0.0254 m at that scale.
    expect(300 * view.resolution).toBeCloseTo(0.0254 * 25_000, 9);
  });

  it('makes frames for any number of plots without overlaps', () => {
    for (const n of [1, 2, 5, 13, 60]) {
      const cells = gridCells(FRAME, n, 10, 30);
      expect(cells).toHaveLength(n);
      cells.forEach((a, i) => {
        expect(a.x + a.w).toBeLessThanOrEqual(FRAME.w + 1e-6);
        expect(a.y + a.h).toBeLessThanOrEqual(FRAME.h + 1e-6);
        for (const b of cells.slice(i + 1)) expect(overlapArea(a, b)).toBeLessThan(1e-6);
      });
    }
  });
});

describe('tiny plots and labels', () => {
  it('gives a circle to each tiny plot and shares it between neighbours', () => {
    const at = (x: number, y: number, size = 4): Rect => ({ x, y, w: size, h: size });
    expect(locators([at(100, 100), at(300, 100), at(500, 100, 60)], 24, 19)).toHaveLength(2);
    const [shared] = locators([at(100, 100), at(110, 108)], 24, 19);
    expect(shared.centre).toEqual([107, 106]);
    expect(locators([at(100, 100), at(110, 108)], 24, 19)).toHaveLength(1);
  });

  it('puts the label inside a large plot, out of its holes, and the others around it without overlaps', () => {
    const view: View = { rect: FRAME, bbox: [0, 0, 1000, 800], resolution: 1, scale: null };
    const square = (x: number, y: number, s: number) =>
      [
        [x, y],
        [x + s, y],
        [x + s, y + s],
        [x, y + s],
        [x, y],
      ] as [number, number][];
    const geometry: MultiPolygon = [[square(100, 100, 400), square(250, 250, 100)]];
    const large: LabelItem = {
      w: 90,
      h: 20,
      anchor: [300, 500],
      rim: 0,
      box: { x: 100, y: 300, w: 400, h: 400 },
      shape: { geometry, view },
    };
    const small = (x: number, y: number): LabelItem => ({
      w: 90,
      h: 20,
      anchor: [x, y],
      rim: 19,
      box: { x: x - 19, y: y - 19, w: 38, h: 38 },
      shape: null,
    });
    const items = [large, small(700, 200), small(745, 200), small(720, 245), small(990, 790)];
    const corner: Rect = { x: 900, y: 700, w: 90, h: 60 };
    const placed = placeLabels(items, FRAME, [corner], 6);
    expect(placed[0].leader).toBeNull();
    // The hole of the plot, in pixels.
    expect(overlapArea(placed[0].rect, { x: 250, y: 450, w: 100, h: 100 })).toBe(0);
    const all = [corner, ...placed.map((p) => p.rect)];
    all.forEach((a, i) => {
      for (const b of all.slice(i + 1)) expect(overlapArea(a, b)).toBe(0);
    });
    for (const { rect, leader } of placed.slice(1)) {
      expect(leader).not.toBeNull();
      expect(rect.x + rect.w).toBeLessThanOrEqual(1000);
      for (const item of items.slice(1)) expect(overlapArea(rect, item.box)).toBe(0);
    }
  });
});

describe('background maps', () => {
  it('splits large maps in tiles that match exactly', () => {
    const plan = planRaster([0, 0, 5000, 3000], 5000, 3000, 0);
    expect([plan.width, plan.height]).toEqual([4096, 2458]);
    expect(plan.tiles).toHaveLength(4);
    expect(plan.tiles.every((t) => t.width <= 2048 && t.height <= 2048)).toBe(true);
    expect(plan.tiles.reduce((sum, t) => sum + t.width * t.height, 0)).toBe(4096 * 2458);
    for (const t of plan.tiles) {
      expect((t.bbox[2] - t.bbox[0]) / t.width).toBeCloseTo(5000 / 4096, 9);
      expect(t.bbox[3]).toBeCloseTo(3000 - (t.y / 2458) * 3000, 6);
    }
  });

  it('does not ask for more detail than the map has', () => {
    const plan = planRaster([0, 0, 100, 100], 2000, 2000, RASTERS.ortho.native);
    expect([plan.width, plan.height]).toEqual([400, 400]);
  });

  it('paints the squares of sea without photograph like the sea beside them', () => {
    const [w, h] = [96, 48];
    const data = new Uint8ClampedArray(w * h * 4).fill(255);
    const paint = (x: number, y: number, rgb: number[]) => data.set(rgb, 4 * (y * w + x));
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) paint(x, y, x < 40 ? [0, 0, 0] : [30, 90, 120]);
    paint(90, 20, [0, 0, 0]);
    expect(fillMissingSea(data, w, h)).toBe(true);
    expect([...data.slice(0, 4)]).toEqual([30, 90, 120, 255]);
    expect([...data.slice(4 * 39, 4 * 39 + 3)]).toEqual([30, 90, 120]);
    // A lonely black pixel is part of the photograph.
    expect([...data.slice(4 * (20 * w + 90), 4 * (20 * w + 90) + 3)]).toEqual([0, 0, 0]);
    expect(fillMissingSea(new Uint8ClampedArray(64 * 64 * 4).fill(90), 64, 64)).toBe(false);
  });
});

describe('resolution stored in the file', () => {
  it('writes the pHYs chunk of a PNG', async () => {
    const ihdr = [0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0, 0x1f, 0x15, 0xc4, 0x89];
    const png = new Blob([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, ...ihdr, 1, 2, 3])], {
      type: 'image/png',
    });
    const out = new Uint8Array(await (await withDensity(png, 300)).arrayBuffer());
    expect(new TextDecoder().decode(out.slice(37, 41))).toBe('pHYs');
    expect(new DataView(out.buffer).getUint32(41)).toBe(11_811);
    expect([...out.slice(-3)]).toEqual([1, 2, 3]);
  });
});
