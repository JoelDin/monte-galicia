import type { BBox, MultiPolygon, XY } from '../domain/types';
import { pointInMultiPolygon } from '../lib/geometry';

/** Pure geometry of the sheet, in pixels from the top-left corner. */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type Pixel = readonly [x: number, y: number];

export const overlapArea = (a: Rect, b: Rect): number =>
  Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) *
  Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

export const inflate = (r: Rect, m: number): Rect => ({
  x: r.x - m,
  y: r.y - m,
  w: r.w + 2 * m,
  h: r.h + 2 * m,
});

const contains = (outer: Rect, r: Rect): boolean =>
  r.x >= outer.x && r.y >= outer.y && r.x + r.w <= outer.x + outer.w && r.y + r.h <= outer.y + outer.h;

/* ---------- View of a map frame ---------- */

/** Exact relation between a frame of the sheet and the ground. */
export interface View {
  rect: Rect;
  bbox: BBox;
  /** Metres per pixel. */
  resolution: number;
  /** Denominator of the numeric scale; null when the size on paper is unknown. */
  scale: number | null;
}

const SCALE_STEPS = [1, 1.25, 1.5, 2, 2.5, 3, 4, 5, 6, 7.5, 10];

/** Smallest round denominator that is not under `value`. */
export function roundScale(value: number): number {
  const base = 10 ** Math.floor(Math.log10(value));
  return (SCALE_STEPS.find((s) => s * base >= value * (1 - 1e-9)) ?? 10) * base;
}

/** Centres `bbox` in the frame with `padding` pixels around, at a round scale if the paper size is known. */
export function fitView(
  bbox: BBox,
  rect: Rect,
  opts: { padding: number; minResolution: number; dpi?: number },
): View {
  const [x0, y0, x1, y1] = bbox;
  let resolution = Math.max(
    (x1 - x0) / (rect.w - 2 * opts.padding),
    (y1 - y0) / (rect.h - 2 * opts.padding),
    opts.minResolution,
  );
  let scale: number | null = null;
  if (opts.dpi) {
    const metresOnPaper = 0.0254 / opts.dpi;
    scale = roundScale(resolution / metresOnPaper);
    resolution = scale * metresOnPaper;
  }
  const [cx, cy] = [(x0 + x1) / 2, (y0 + y1) / 2];
  const [dx, dy] = [(rect.w * resolution) / 2, (rect.h * resolution) / 2];
  return { rect, bbox: [cx - dx, cy - dy, cx + dx, cy + dy], resolution, scale };
}

export const toPixel = ({ rect, bbox, resolution }: View, [e, n]: XY): Pixel => [
  rect.x + (e - bbox[0]) / resolution,
  rect.y + (bbox[3] - n) / resolution,
];

export const toGround = ({ rect, bbox, resolution }: View, [x, y]: Pixel): XY => [
  bbox[0] + (x - rect.x) * resolution,
  bbox[3] - (y - rect.y) * resolution,
];

/** Largest of 1, 2 or 5 times a power of ten that is not over `max`. */
export function roundLength(max: number): number {
  const base = 10 ** Math.floor(Math.log10(max));
  return ([5, 2, 1].find((s) => s * base <= max * (1 + 1e-9)) ?? 1) * base;
}

/* ---------- Grid of frames ---------- */

/** Frames of the same size, in the arrangement that makes them largest. `caption` is the height under each. */
export function gridCells(area: Rect, n: number, gap: number, caption: number): Rect[] {
  let best = { size: -Infinity, columns: 1 };
  for (let columns = 1; columns <= n; columns++) {
    const rows = Math.ceil(n / columns);
    const w = (area.w - (columns - 1) * gap) / columns;
    const h = (area.h - (rows - 1) * gap) / rows - caption;
    // Frames slightly wider than tall look best; empty places in the last row are a waste.
    const size = Math.min(w / 1.2, h) * (1 - 0.1 * ((columns * rows - n) / (columns * rows)));
    if (size > best.size) best = { size, columns };
  }
  const { columns } = best;
  const rows = Math.ceil(n / columns);
  const w = (area.w - (columns - 1) * gap) / columns;
  const h = (area.h - (rows - 1) * gap) / rows;
  return Array.from({ length: n }, (_, i) => ({
    x: area.x + (i % columns) * (w + gap),
    y: area.y + Math.floor(i / columns) * (h + gap),
    w,
    h,
  }));
}

/* ---------- Plots too small to be seen ---------- */

export interface Locator {
  centre: Pixel;
  radius: number;
}

/** Circles around the plots smaller than `threshold` pixels; those that would overlap share one. */
export function locators(boxes: Rect[], threshold: number, radius: number): Locator[] {
  const groups = boxes.filter((b) => Math.max(b.w, b.h) < threshold).map((b) => ({ ...b }));
  const circle = (b: Rect): Locator => ({
    centre: [b.x + b.w / 2, b.y + b.h / 2],
    radius: Math.max(radius, Math.hypot(b.w, b.h) / 2 + radius * 0.4),
  });
  for (let merged = true; merged;) {
    merged = false;
    for (let i = 0; i < groups.length && !merged; i++) {
      for (let j = i + 1; j < groups.length && !merged; j++) {
        const [a, b] = [groups[i], groups[j]];
        const [p, q] = [circle(a), circle(b)];
        const distance = Math.hypot(p.centre[0] - q.centre[0], p.centre[1] - q.centre[1]);
        if (distance >= p.radius + q.radius) continue;
        const [x, y] = [Math.min(a.x, b.x), Math.min(a.y, b.y)];
        const w = Math.max(a.x + a.w, b.x + b.w) - x;
        const h = Math.max(a.y + a.h, b.y + b.h) - y;
        groups.splice(j, 1);
        groups[i] = { x, y, w, h };
        merged = true;
      }
    }
  }
  return groups.map(circle);
}

/* ---------- Labels ---------- */

export interface LabelItem {
  w: number;
  h: number;
  /** Point of the plot the label refers to. */
  anchor: Pixel;
  /** What the label should not hide when it is outside: the plot, or its locating circle. */
  box: Rect;
  /** Pixels around the anchor where the leader line stops short. */
  rim: number;
  /** Null for plots without room for a label. */
  shape: { geometry: MultiPolygon; view: View } | null;
}

export interface PlacedLabel {
  rect: Rect;
  /** Line from the label to its plot when the label is outside. */
  leader: [Pixel, Pixel] | null;
}

const centred = ([x, y]: Pixel, { w, h }: { w: number; h: number }): Rect => ({
  x: x - w / 2,
  y: y - h / 2,
  w,
  h,
});

function insidePlot(rect: Rect, { geometry, view }: NonNullable<LabelItem['shape']>): boolean {
  const steps = [0, 0.25, 0.5, 0.75, 1];
  return steps.every((i) =>
    [0, 0.5, 1].every((j) =>
      pointInMultiPolygon(toGround(view, [rect.x + i * rect.w, rect.y + j * rect.h]), geometry),
    ),
  );
}

/** Place inside the plot nearest to its anchor, if there is one. */
function placeInside(item: LabelItem, blocked: (r: Rect) => boolean): Rect | null {
  const { shape, box, anchor } = item;
  if (!shape || box.w < item.w || box.h < item.h) return null;
  const steps = 14;
  const points: Pixel[] = [anchor];
  for (let i = 1; i < steps; i++) {
    for (let j = 1; j < steps; j++) points.push([box.x + (i * box.w) / steps, box.y + (j * box.h) / steps]);
  }
  const distance = (p: Pixel) => Math.hypot(p[0] - anchor[0], p[1] - anchor[1]);
  points.sort((p, q) => distance(p) - distance(q));
  for (const p of points) {
    const rect = centred(p, item);
    if (!blocked(rect) && insidePlot(rect, shape)) return rect;
  }
  return null;
}

/** Whether the segment p-q enters the rectangle. */
export function segmentHits(p: Pixel, q: Pixel, r: Rect): boolean {
  let [from, to] = [0, 1];
  for (const [a, d, lo, hi] of [
    [p[0], q[0] - p[0], r.x, r.x + r.w],
    [p[1], q[1] - p[1], r.y, r.y + r.h],
  ]) {
    if (d === 0) {
      if (a < lo || a > hi) return false;
      continue;
    }
    const [t0, t1] = [(lo - a) / d, (hi - a) / d];
    from = Math.max(from, Math.min(t0, t1));
    to = Math.min(to, Math.max(t0, t1));
  }
  return from < to;
}

const nearestOf = (r: Rect, [x, y]: Pixel): Pixel => [
  Math.min(r.x + r.w, Math.max(r.x, x)),
  Math.min(r.y + r.h, Math.max(r.y, y)),
];

/**
 * Labels inside their plot when they fit; otherwise around it with a leader line, trying further and further places.
 * They never overlap each other nor the furniture of the map unless there is no free place in the frame.
 */
export function placeLabels(items: LabelItem[], frame: Rect, furniture: Rect[], gap: number): PlacedLabel[] {
  const taken = [...furniture];
  const leaders: [Pixel, Pixel][] = [];
  const placed = new Array<PlacedLabel>(items.length);
  const blocked = (r: Rect) =>
    !contains(frame, r) || taken.some((t) => overlapArea(inflate(r, gap / 2), t) > 0);

  const outside: number[] = [];
  items.forEach((item, i) => {
    const rect = placeInside(item, blocked);
    if (!rect) {
      outside.push(i);
      return;
    }
    placed[i] = { rect, leader: null };
    taken.push(rect);
  });

  // The most surrounded plots choose first: they have fewer places left.
  const crowding = (i: number) =>
    items.reduce(
      (n, other) =>
        n +
        1 /
          (1 + Math.hypot(other.anchor[0] - items[i].anchor[0], other.anchor[1] - items[i].anchor[1]) / 100),
      0,
    );
  outside.sort((a, b) => crowding(b) - crowding(a));

  for (const i of outside) {
    const item = items[i];
    const { box, anchor } = item;
    const centre: Pixel = [box.x + box.w / 2, box.y + box.h / 2];
    let best: PlacedLabel & { cost: number } = { rect: centred(anchor, item), leader: null, cost: Infinity };
    for (let ring = 0; ring < 14; ring++) {
      const away = gap + (ring * item.h) / 1.5;
      for (let k = 0; k < 24; k++) {
        const angle = (k * Math.PI) / 12;
        const [dx, dy] = [Math.cos(angle), Math.sin(angle)];
        // Distance along this direction at which the label is just clear of the box.
        const reach = Math.min(
          Math.abs(dx) < 1e-6 ? Infinity : (box.w / 2 + item.w / 2 + away) / Math.abs(dx),
          Math.abs(dy) < 1e-6 ? Infinity : (box.h / 2 + item.h / 2 + away) / Math.abs(dy),
        );
        const rect = centred([centre[0] + dx * reach, centre[1] + dy * reach], item);
        if (!contains(frame, rect)) continue;
        const from = nearestOf(rect, anchor);
        const length = Math.hypot(from[0] - anchor[0], from[1] - anchor[1]);
        // The leader stops at the circle that surrounds a tiny plot, not to cover the plot.
        const stop = Math.min(1, item.rim / Math.max(length, 1e-6));
        const leader: [Pixel, Pixel] = [
          from,
          [anchor[0] + (from[0] - anchor[0]) * stop, anchor[1] + (from[1] - anchor[1]) * stop],
        ];
        const collision = taken.reduce((sum, t) => sum + overlapArea(inflate(rect, gap / 2), t), 0);
        const crossed = taken.filter((t) => segmentHits(leader[0], leader[1], t)).length;
        const crossing = leaders.filter((l) => segmentHits(l[0], l[1], rect)).length;
        const hidden = items.reduce(
          (sum, other) => sum + overlapArea(inflate(rect, gap / 2), other.box) / (item.w * item.h),
          0,
        );
        // Between places equally near, the one that looks aligned with the plot.
        const aside = Math.min(Math.abs(dx), Math.abs(dy)) * reach;
        const cost =
          length +
          0.3 * aside +
          80 * collision +
          6 * item.h * (crossed + crossing) +
          5 * item.h * Math.min(3, hidden);
        if (cost < best.cost) best = { rect, leader, cost };
      }
    }
    placed[i] = { rect: best.rect, leader: best.leader };
    taken.push(best.rect);
    if (best.leader) leaders.push(best.leader);
  }
  return placed;
}
