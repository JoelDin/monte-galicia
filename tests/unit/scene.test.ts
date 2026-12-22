import { describe, expect, it, vi } from 'vitest';
import { Box3, PerspectiveCamera, Vector3 } from 'three';
import type { MultiPolygon, TerrainGrid, XY } from '../../src/domain/types';
import { drapeRings, ringSegments } from '../../src/scene/boundary';
import { classRgba, progressiveOrder } from '../../src/scene/cloud';
import { frameBox } from '../../src/scene/framing';
import { loadTile, orthoUrl, planOrtho } from '../../src/scene/ortho';
import { CLASS_COLORS, HEIGHT_RAMP, hexToRgb, rampColor } from '../../src/scene/palette';
import { pickLines, TerrainSurface } from '../../src/scene/surface';
import { layerInterval, orthoTransform } from '../../src/scene/terrain';

function makeGrid(width: number, height: number, z: (x: number, y: number) => number, cell = 2): TerrainGrid {
  const x0 = 616_001;
  const y0 = 4_837_999;
  const data = new Float32Array(width * height);
  for (let r = 0; r < height; r++)
    for (let c = 0; c < width; c++) data[r * width + c] = z(x0 + c * cell, y0 - r * cell);
  return { x0, y0, cell, width, height, data, source: 'xunta-mdt2', date: null, nativeCell: cell };
}

const hills = (x: number, y: number) => 300 + 40 * Math.sin(x / 60) + 25 * Math.cos(y / 45);
const bilinear = (g: TerrainGrid, [x, y]: XY): number => {
  const c = (x - g.x0) / g.cell;
  const r = (g.y0 - y) / g.cell;
  const i = Math.min(g.width - 2, Math.floor(c));
  const j = Math.min(g.height - 2, Math.floor(r));
  const [u, v] = [c - i, r - j];
  const at = (a: number, b: number) => g.data[b * g.width + a];
  return (
    (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v
  );
};

/** Height of the mesh triangles at a point, by brute force: independent from the lookup under test. */
function meshHeight(surface: TerrainSurface, x: number, z: number): number {
  const { positions: p, indices } = surface.buildMesh([0, 0, 0]);
  for (let t = 0; t < indices.length; t += 3) {
    const [a, b, c] = [indices[t] * 3, indices[t + 1] * 3, indices[t + 2] * 3];
    const det = (p[b] - p[a]) * (p[c + 2] - p[a + 2]) - (p[c] - p[a]) * (p[b + 2] - p[a + 2]);
    const u = ((x - p[a]) * (p[c + 2] - p[a + 2]) - (p[c] - p[a]) * (z - p[a + 2])) / det;
    const v = ((p[b] - p[a]) * (z - p[a + 2]) - (x - p[a]) * (p[b + 2] - p[a + 2])) / det;
    if (u >= -1e-9 && v >= -1e-9 && u + v <= 1 + 1e-9)
      return p[a + 1] + u * (p[b + 1] - p[a + 1]) + v * (p[c + 1] - p[a + 1]);
  }
  return NaN;
}

describe('terrain surface', () => {
  it('reproduces the grid at cell centres and stays close to bilinear in between', () => {
    const g = makeGrid(60, 50, hills);
    const s = new TerrainSurface(g);
    expect(s.elevationAt([g.x0 + 10 * 2, g.y0 - 7 * 2])).toBeCloseTo(g.data[7 * 60 + 10], 4);
    expect(s.elevationAt([g.x0 + 59 * 2, g.y0 - 49 * 2])).toBeCloseTo(g.data[49 * 60 + 59], 4);
    for (let k = 0; k < 50; k++) {
      const p: XY = [g.x0 + ((k * 37) % 117) + 0.37, g.y0 - ((k * 23) % 97) - 0.71];
      expect(Math.abs(s.elevationAt(p) - bilinear(g, p))).toBeLessThan(0.05);
    }
  });

  it('is NaN outside the terrain', () => {
    const s = new TerrainSurface(makeGrid(5, 5, hills));
    expect(s.elevationAt([616_000, 4_837_998])).toBeNaN();
    expect(s.elevationAt([616_010, 4_837_998])).toBeNaN();
    expect(s.bbox).toEqual([616_001, 4_837_991, 616_009, 4_837_999]);
  });

  it('samples the rendered triangles, also when grid lines are skipped', () => {
    const g = makeGrid(40, 40, (x, y) => hills(x * 9, y * 7));
    const s = new TerrainSurface(g, { maxVertices: 900, focus: [616_030, 4_837_950, 616_050, 4_837_970] });
    expect(s.cols.length * s.rows.length).toBeLessThanOrEqual(900);
    expect(s.cols[0]).toBe(0);
    expect(s.cols[s.cols.length - 1]).toBe(39);
    // Full resolution inside the focus.
    expect([...s.cols]).toEqual(expect.arrayContaining([15, 16, 17, 18, 19, 20, 21, 22, 23, 24]));
    const { positions } = s.buildMesh([0, 0, 0]);
    const vertex = s.cols.length * 3 + 2;
    expect(s.elevationAt([positions[vertex * 3], -positions[vertex * 3 + 2]])).toBeCloseTo(
      positions[vertex * 3 + 1],
      3,
    );
    // Small coordinates: float32 positions cannot hold UTM northings with precision.
    const near = new TerrainSurface({ ...g, x0: 0, y0: 0 }, { maxVertices: 300 });
    for (let k = 0; k < 25; k++) {
      const x = ((k * 7.31) % 77) + 0.11;
      const z = ((k * 13.7) % 77) + 0.23;
      expect(near.elevationAt([x, -z])).toBeCloseTo(meshHeight(near, x, z), 2);
    }
  });

  it('leaves holes where there is no data and walls around them', () => {
    const g = makeGrid(6, 6, () => 10);
    const whole = new TerrainSurface(g);
    expect(whole.buildMesh([0, 0, 0]).indices.length).toBe(5 * 5 * 6);
    // 4 sides of 5 cells, two triangles each.
    expect(whole.buildWalls([0, 0, 0], -1).indices.length).toBe(20 * 6);
    g.data[2 * 6 + 2] = NaN;
    const s = new TerrainSurface(g);
    // The 4 cells around the vertex keep only the triangle that does not touch it.
    expect(s.buildMesh([0, 0, 0]).indices.length).toBe((21 * 2 + 4) * 3);
    expect(s.buildWalls([0, 0, 0], -1).indices.length).toBe((20 + 4) * 6);
    expect(s.elevationAt([g.x0 + 4.2, g.y0 - 4.2])).toBeNaN();
    expect(s.elevationAt([g.x0 + 3 * 2 + 0.5, g.y0 - 3.9 * 2])).toBeCloseTo(10);
  });

  it('is empty without data', () => {
    expect(new TerrainSurface(makeGrid(4, 4, () => NaN)).empty).toBe(true);
    expect(new TerrainSurface(makeGrid(4, 4, hills)).empty).toBe(false);
  });

  it('keeps the last grid line whatever the stride', () => {
    expect([...pickLines(10, 0, 0, 1, 4)]).toEqual([0, 4, 8, 9]);
    expect([...pickLines(10, 3, 5, 1, 4)]).toEqual([0, 3, 4, 5, 9]);
  });

  it('gives upward normals tilted downhill', () => {
    const { normals } = new TerrainSurface(makeGrid(5, 5, (x) => x - 616_000)).buildMesh([0, 0, 0]);
    const n = normals.subarray(12 * 3, 12 * 3 + 3);
    expect(n[0]).toBeCloseTo(-Math.SQRT1_2);
    expect(n[1]).toBeCloseTo(Math.SQRT1_2);
    expect(n[2]).toBeCloseTo(0);
  });
});

describe('boundary', () => {
  const g = makeGrid(60, 60, hills);
  const surface = new TerrainSurface(g);
  const origin = [616_060, 4_837_940, 235] as const;
  const plot: MultiPolygon = [
    [
      [
        [616_020, 4_837_900],
        [616_020, 4_837_980],
        [616_090.4, 4_837_975.3],
        [616_020, 4_837_900],
      ],
      [
        [616_030, 4_837_940],
        [616_040, 4_837_960],
        [616_045, 4_837_950],
        [616_030, 4_837_940],
      ],
    ],
    [
      [
        [616_095, 4_837_900],
        [616_105, 4_837_900],
        [616_105, 4_837_910],
        [616_095, 4_837_900],
      ],
    ],
  ];
  const rings = drapeRings(surface, plot, origin);

  it('drapes parts and holes, exactly on the surface along the whole line', () => {
    expect(rings).toHaveLength(3);
    for (const r of rings) {
      for (let i = 0; i + 5 < r.length; i += 3) {
        const a: XY = [r[i] + origin[0], origin[1] - r[i + 2]];
        const b: XY = [r[i + 3] + origin[0], origin[1] - r[i + 5]];
        expect(Math.hypot(b[0] - a[0], b[1] - a[1])).toBeLessThanOrEqual(2 * Math.SQRT2 + 1e-3);
        const mid: XY = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        // Between two vertices the line is straight: only true on the surface if no edge is crossed.
        expect((r[i + 1] + r[i + 4]) / 2 + origin[2]).toBeCloseTo(surface.elevationAt(mid), 2);
      }
    }
  });

  it('keeps the original corners and closes the rings', () => {
    const [r] = rings;
    expect([...r.subarray(0, 3)]).toEqual([...r.subarray(r.length - 3)]);
    expect(r[0]).toBeCloseTo(616_020 - origin[0]);
    expect(r[2]).toBeCloseTo(origin[1] - 4_837_900);
  });

  it('skips the pieces outside the terrain', () => {
    const outside = drapeRings(
      surface,
      [
        [
          [
            [615_900, 4_837_950],
            [616_010, 4_837_950],
          ],
        ],
      ],
      origin,
    );
    const segments = ringSegments(outside);
    expect(segments.length).toBeGreaterThan(0);
    expect(segments.every(Number.isFinite)).toBe(true);
    expect(Math.min(...segments.filter((_, i) => i % 3 === 0))).toBeCloseTo(616_001 - origin[0]);
  });
});

describe('orthophoto', () => {
  it('asks for half the detail when the service fails on a large image', async () => {
    const sizes: string[] = [];
    vi.stubGlobal('createImageBitmap', () => Promise.resolve({}));
    vi.stubGlobal('fetch', (url: string) => {
      const width = new URL(url).searchParams.get('width')!;
      sizes.push(width);
      const ok = width === '1000';
      return Promise.resolve(
        new Response(ok ? new Uint8Array([0xff, 0xd8]) : 'x', { status: ok ? 200 : 500 }),
      );
    });
    await loadTile({ x: 0, y: 0, width: 2000, height: 2000, bbox: [0, 0, 500, 500] });
    expect(sizes.at(0)).toBe('2000');
    expect(sizes.at(-1)).toBe('1000');
    vi.unstubAllGlobals();
  });

  const bbox = [616_000, 4_836_000, 618_000, 4_837_000] as const;

  it('maps pixel edges to texture edges and cell centres to pixel centres', () => {
    const origin = [616_900, 4_836_400, 0] as const;
    const uv = ([x, y]: XY) => {
      const v = new Vector3(x - origin[0], origin[1] - y, 1).applyMatrix3(orthoTransform(bbox, origin));
      return [v.x, v.y];
    };
    expect(uv([616_000, 4_837_000])).toEqual([expect.closeTo(0), expect.closeTo(0)]);
    expect(uv([618_000, 4_836_000])).toEqual([expect.closeTo(1), expect.closeTo(1)]);
    // Centre of the first 2 m cell = centre of the first texel of a 1000 x 500 image.
    const [u, v] = uv([616_001, 4_836_999]);
    expect(u * 1000).toBeCloseTo(0.5);
    expect(v * 500).toBeCloseTo(0.5);
  });

  it('keeps the aspect ratio and splits big images into adjacent tiles', () => {
    const plan = planOrtho(bbox, 8192);
    expect([plan.width, plan.height]).toEqual([4096, 2048]);
    expect(plan.tiles).toHaveLength(2);
    expect(plan.tiles.map((t) => t.bbox)).toEqual([
      [616_000, 4_836_000, 617_000, 4_837_000],
      [617_000, 4_836_000, 618_000, 4_837_000],
    ]);
    expect(planOrtho(bbox, 1024).tiles).toHaveLength(1);
    // No more pixels than the 25 cm of the source.
    expect(planOrtho([0, 0, 100, 50], 4096)).toMatchObject({ width: 400, height: 200 });
  });

  it('asks the WMS for easting, northing in EPSG:25829', () => {
    const url = new URL(orthoUrl(planOrtho(bbox, 1024).tiles[0]));
    expect(url.searchParams.get('bbox')).toBe('616000.000,4836000.000,618000.000,4837000.000');
    expect(url.searchParams.get('crs')).toBe('EPSG:25829');
    expect(url.searchParams.get('width')).toBe('1024');
  });
});

describe('camera framing', () => {
  it.each([16 / 9, 390 / 844])('shows the whole box at aspect %f', (aspect) => {
    const box = new Box3(new Vector3(-380, 40, -300), new Vector3(390, 160, 310));
    const { position, target } = frameBox(box, 40, aspect);
    const camera = new PerspectiveCamera(40, aspect, 1, 10_000);
    camera.position.copy(position);
    camera.lookAt(target);
    camera.updateMatrixWorld();
    let reach = 0;
    for (let i = 0; i < 8; i++) {
      const p = new Vector3(i & 1 ? 390 : -380, i & 2 ? 160 : 40, i & 4 ? 310 : -300).project(camera);
      reach = Math.max(reach, Math.abs(p.x), Math.abs(p.y));
    }
    expect(reach).toBeGreaterThan(0.65);
    expect(reach).toBeLessThan(0.85);
  });
});

describe('point cloud', () => {
  it('draws every point once and any prefix is an even sample', () => {
    const order = progressiveOrder(1003);
    expect(new Set(order).size).toBe(1003);
    const first = [...order.subarray(0, 126)];
    expect(first.every((i) => i % 8 === 0)).toBe(true);
  });

  it('hides classes through the alpha of the palette', () => {
    expect(classRgba(5, new Set([5]))[3]).toBe(0);
    expect(classRgba(5, new Set([2]))[3]).toBe(255);
    expect(classRgba(77, new Set()).slice(0, 3)).toEqual(hexToRgb('#85898e'));
  });
});

describe('palettes', () => {
  const linear = (c: number) => (c / 255 <= 0.04045 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4);
  type Rgb = [number, number, number];
  const multiply = (m: number[][], v: number[]) =>
    m.map((r) => r[0] * v[0] + r[1] * v[1] + r[2] * v[2]) as Rgb;
  /** CIE L*a*b* (D65) from linear RGB. */
  const lab = (rgb: number[]): Rgb => {
    const xyz = multiply(
      [
        [0.4124 / 0.9505, 0.3576 / 0.9505, 0.1805 / 0.9505],
        [0.2126, 0.7152, 0.0722],
        [0.0193 / 1.089, 0.1192 / 1.089, 0.9505 / 1.089],
      ],
      rgb,
    ).map((t) => (t > 0.008856 ? Math.cbrt(Math.max(t, 0)) : 7.787 * t + 16 / 116));
    return [116 * xyz[1] - 16, 500 * (xyz[0] - xyz[1]), 200 * (xyz[1] - xyz[2])];
  };
  // Machado et al. (2009), severity 1.
  const VISION = {
    normal: [
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
    ],
    deuteranopia: [
      [0.367322, 0.860646, -0.227968],
      [0.280085, 0.672501, 0.047413],
      [-0.01182, 0.04294, 0.968881],
    ],
    protanopia: [
      [0.152286, 1.052583, -0.204868],
      [0.114503, 0.786281, 0.099216],
      [-0.003882, -0.048116, 1.051998],
    ],
  };

  it.each(Object.entries(VISION))('keeps the main classes apart with %s', (_, matrix) => {
    const codes = [1, 2, 3, 4, 5, 6, 9];
    const labs = codes.map((c) => lab(multiply(matrix, hexToRgb(CLASS_COLORS[c]).map(linear))));
    for (let i = 0; i < codes.length; i++)
      for (let j = i + 1; j < codes.length; j++) {
        const d = Math.hypot(...labs[i].map((v, k) => v - labs[j][k]));
        expect(d, `${codes[i]} vs ${codes[j]}`).toBeGreaterThan(12);
      }
  });

  it('gets steadily lighter with height', () => {
    const lightness = HEIGHT_RAMP.map(([, c]) => lab(hexToRgb(c).map(linear))[0]);
    for (let i = 1; i < lightness.length; i++) expect(lightness[i]).toBeGreaterThan(lightness[i - 1]);
    expect(rampColor(HEIGHT_RAMP, -3)).toEqual(hexToRgb('#440154'));
    expect(rampColor(HEIGHT_RAMP, 99)).toEqual(hexToRgb('#fde725'));
  });

  it('chooses a readable number of layers', () => {
    expect(layerInterval(8)).toBe(1);
    expect(layerInterval(130)).toBe(10);
    expect(layerInterval(5000)).toBe(100);
  });
});
