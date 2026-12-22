import { gridConvergence } from '../access';
import type { BBox } from '../domain/types';
import { bboxOf, plotMetrics } from '../lib/geometry';
import { gridInterval, gridLines } from '../map/frame';
import { FONT_MONO, FONT_SANS, INK, WHITE } from '../map/palette';
import type { ImageBackground, ImageOptions, ImagePlot } from './image';
import {
  inflate,
  type LabelItem,
  type Locator,
  locators,
  placeLabels,
  type Rect,
  roundLength,
  segmentHits,
  toPixel,
  type View,
} from './imageLayout';

export const GRANITE = '#E9ECEA';
export const GRANITE_DARK = '#C9CFCC';
const HALO_INK = 'rgba(15, 36, 28, 0.88)';
const PLATE = 'rgba(255, 255, 255, 0.9)';

export type Context2D = CanvasRenderingContext2D;

export const sans = (px: number, weight = 450) => `${weight} ${px}px ${FONT_SANS}`;
export const mono = (px: number, weight = 450) => `${weight} ${px}px ${FONT_MONO}`;

/** Longest beginning of the text that fits, with an ellipsis if it had to be cut. */
export function fitText(ctx: Context2D, text: string, width: number): string {
  if (ctx.measureText(text).width <= width) return text;
  let end = text.length;
  while (end > 1 && ctx.measureText(`${text.slice(0, end).trimEnd()}…`).width > width) end--;
  return `${text.slice(0, end).trimEnd()}…`;
}

export function wrapText(ctx: Context2D, text: string, width: number, maxLines = Infinity): string[] {
  const lines: string[] = [];
  let line = '';
  const words = text.split(/ +/);
  for (const [i, word] of words.entries()) {
    const longer = line ? `${line} ${word}` : word;
    if (!line || ctx.measureText(longer).width <= width) {
      line = longer;
      continue;
    }
    if (lines.length === maxLines - 1) {
      line = [line, ...words.slice(i)].join(' ');
      break;
    }
    lines.push(line);
    line = word;
  }
  return [...lines, line].map((l) => fitText(ctx, l, width));
}

export interface FrameStyle {
  /** Pixels of the sheet per design pixel: every size below is multiplied by it. */
  u: number;
  background: ImageBackground;
  labels: ImageOptions['labels'];
  number: (value: number, digits: number) => string;
  north: string;
  scale: (denominator: string) => string;
  plotCount: (n: number) => string;
}

/** On the photograph, light over dark; on the drawn maps, dark over light. */
const isPhoto = (s: FrameStyle) => s.background === 'ortho';

/* ---------- Plots ---------- */

const pixelBox = (view: View, [a, b, c, d]: BBox): Rect => {
  const [x, y] = toPixel(view, [a, d]);
  return { x, y, w: (c - a) / view.resolution, h: (d - b) / view.resolution };
};

function tracePlot(ctx: Context2D, view: View, plot: ImagePlot): void {
  ctx.beginPath();
  for (const ring of plot.geometry.flat()) {
    ring.forEach((p, i) => {
      const [x, y] = toPixel(view, p);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.closePath();
  }
}

function drawPlots(ctx: Context2D, view: View, plots: ImagePlot[], s: FrameStyle): void {
  ctx.lineJoin = 'round';
  const widths = plots.map((plot) => {
    const box = pixelBox(view, bboxOf(plot.geometry));
    // A thick line would fill a tiny plot completely.
    return Math.min(2.6 * s.u, Math.max(1.1 * s.u, Math.max(box.w, box.h) * 0.1));
  });
  plots.forEach((plot, i) => {
    tracePlot(ctx, view, plot);
    ctx.globalAlpha = isPhoto(s) ? 0.07 : 0.2;
    ctx.fillStyle = plot.color;
    ctx.fill('evenodd');
    ctx.globalAlpha = 1;
    ctx.strokeStyle = INK;
    ctx.lineWidth = widths[i] * 2;
    ctx.stroke();
  });
  // Every casing goes under every colour: adjacent plots share a boundary.
  plots.forEach((plot, i) => {
    tracePlot(ctx, view, plot);
    ctx.strokeStyle = plot.color;
    ctx.lineWidth = widths[i];
    ctx.stroke();
  });
}

function drawLocators(ctx: Context2D, circles: Locator[], u: number): void {
  for (const { centre, radius } of circles) {
    for (const [color, width] of [
      [WHITE, 5],
      [INK, 2],
    ] as const) {
      ctx.beginPath();
      ctx.arc(centre[0], centre[1], radius, 0, 2 * Math.PI);
      ctx.strokeStyle = color;
      ctx.lineWidth = width * u;
      ctx.stroke();
    }
  }
}

/* ---------- Labels ---------- */

/** Name or reference of the plot; null when the sheet carries no labels. */
export function labelText(plot: ImagePlot, labels: ImageOptions['labels']): string | null {
  if (labels === 'none') return null;
  return labels === 'name' ? (plot.name ?? plot.ref14) : plot.ref14;
}

interface Label extends LabelItem {
  font: string;
  lines: string[];
}

function drawLabels(
  ctx: Context2D,
  view: View,
  plots: ImagePlot[],
  furniture: Rect[],
  circles: Locator[],
  s: FrameStyle,
): void {
  if (s.labels === 'none') return;
  const { u } = s;
  const size = 17 * u;
  const lineHeight = size * 1.15;
  const maxWidth = Math.min(view.rect.w * 0.3, 210 * u);
  const measured = (label: Pick<Label, 'font' | 'lines'>) => {
    ctx.font = label.font;
    const width = Math.max(...label.lines.map((l) => ctx.measureText(l).width));
    return { ...label, w: width + 6 * u, h: label.lines.length * lineHeight + 4 * u };
  };
  const fontOf = (plot: ImagePlot) =>
    s.labels === 'ref' || !plot.name ? mono(size * 0.9, 600) : sans(size, 650);

  const centreOf = (plot: ImagePlot) => toPixel(view, plotMetrics(plot.geometry).centralPoint);
  const grouped = new Map<Locator, ImagePlot[]>(circles.map((c) => [c, []]));
  const labels: Label[] = [];
  for (const plot of plots) {
    const box = pixelBox(view, bboxOf(plot.geometry));
    const anchor = centreOf(plot);
    const middle = [box.x + box.w / 2, box.y + box.h / 2];
    const circle =
      Math.max(box.w, box.h) < TINY * u &&
      circles.find(
        ({ centre, radius }) => Math.hypot(centre[0] - middle[0], centre[1] - middle[1]) <= radius,
      );
    if (circle) {
      grouped.get(circle)!.push(plot);
      continue;
    }
    ctx.font = fontOf(plot);
    const lines = wrapText(ctx, labelText(plot, s.labels) ?? '', maxWidth, 2);
    const shape = { geometry: plot.geometry, view };
    labels.push({ ...measured({ font: ctx.font, lines }), anchor, rim: 0, box, shape });
  }
  // The plots that share a circle share its label too: one line each, or how many there are.
  for (const [{ centre, radius }, inside] of grouped) {
    if (inside.length === 0) continue;
    const named = inside.length <= 3 && new Set(inside.map(fontOf)).size === 1;
    ctx.font = named ? fontOf(inside[0]) : sans(size, 650);
    const { font } = ctx;
    const lines = named
      ? inside.map((p) => fitText(ctx, labelText(p, s.labels) ?? '', maxWidth))
      : [s.plotCount(inside.length)];
    const box = inflate({ x: centre[0], y: centre[1], w: 0, h: 0 }, radius);
    labels.push({ ...measured({ font, lines }), anchor: centre, rim: radius, box, shape: null });
  }
  const placed = placeLabels(labels, inflate(view.rect, -5 * u), furniture, 7 * u);

  const [fill, halo] = isPhoto(s) ? [WHITE, HALO_INK] : [INK, 'rgba(255, 255, 255, 0.92)'];
  ctx.lineCap = 'round';
  placed.forEach(({ leader }, i) => {
    if (!leader) return;
    for (const [color, width] of [
      [halo, 4],
      [fill, 1.4],
    ] as const) {
      ctx.beginPath();
      ctx.moveTo(...leader[0]);
      ctx.lineTo(...leader[1]);
      ctx.strokeStyle = color;
      ctx.lineWidth = width * u;
      ctx.stroke();
    }
    if (labels[i].rim > 0) return;
    ctx.beginPath();
    ctx.arc(leader[1][0], leader[1][1], 2.6 * u, 0, 2 * Math.PI);
    ctx.fillStyle = fill;
    ctx.fill();
  });
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  placed.forEach(({ rect }, i) => {
    const { font, lines } = labels[i];
    ctx.font = font;
    lines.forEach((line, k) => {
      const x = rect.x + rect.w / 2;
      const y = rect.y + rect.h / 2 + (k - (lines.length - 1) / 2) * lineHeight;
      ctx.strokeStyle = halo;
      ctx.lineWidth = 4 * u;
      ctx.strokeText(line, x, y);
      ctx.fillStyle = fill;
      ctx.fillText(line, x, y);
    });
  });
}

/* ---------- Furniture: scale bar and north arrow ---------- */

/** Whether a plot reaches the rectangle, to keep the furniture away from the plots. */
function plotsReach(rect: Rect, view: View, plots: ImagePlot[]): number {
  let hits = 0;
  for (const ring of plots.flatMap((p) => p.geometry.flat())) {
    const pixels = ring.map((p) => toPixel(view, p));
    for (let i = 1; i < pixels.length; i++) if (segmentHits(pixels[i - 1], pixels[i], rect)) hits++;
  }
  return hits;
}

/** First corner of the list that touches the fewest boundaries. */
function freeCorner(options: Rect[], view: View, plots: ImagePlot[]): Rect {
  const cost = (r: Rect) => plotsReach(r, view, plots);
  return options.reduce((best, r) => (cost(r) < cost(best) ? r : best));
}

interface ScaleBar {
  /** Pixels. */
  width: number;
  labels: { text: string; at: number }[];
  scaleText: string | null;
  rect: { w: number; h: number };
}

function measureScaleBar(ctx: Context2D, view: View, s: FrameStyle, compact: boolean): ScaleBar {
  const { u } = s;
  const length = roundLength(view.rect.w * view.resolution * (compact ? 0.4 : 0.26));
  const width = length / view.resolution;
  const km = length >= 1000;
  const value = (metres: number) => {
    const v = km ? metres / 1000 : metres;
    return s.number(v, Number.isInteger(v) ? 0 : Number.isInteger(v * 10) ? 1 : 2);
  };
  const unit = km ? 'km' : 'm';
  const end = { text: `${value(length)} ${unit}`, at: 1 };
  const labels = compact ? [end] : [{ text: '0', at: 0 }, { text: value(length / 2), at: 0.5 }, end];
  const scaleText = view.scale && !compact ? s.scale(s.number(view.scale, 0)) : null;
  ctx.font = mono(11 * u, 500);
  const endWidth = ctx.measureText(end.text).width;
  ctx.font = sans(11 * u, 500);
  const scaleWidth = scaleText ? ctx.measureText(scaleText).width : 0;
  return {
    width,
    labels,
    scaleText,
    rect: compact
      ? { w: Math.max(width, endWidth) + 12 * u, h: 25 * u }
      : { w: Math.max(width + endWidth / 2 + 6 * u, scaleWidth) + 18 * u, h: (scaleText ? 48 : 33) * u },
  };
}

function drawPlate(ctx: Context2D, r: Rect): void {
  ctx.fillStyle = PLATE;
  ctx.fillRect(r.x, r.y, r.w, r.h);
}

function drawScaleBar(ctx: Context2D, bar: ScaleBar, rect: Rect, u: number, compact: boolean): void {
  drawPlate(ctx, rect);
  const left = rect.x + (compact ? (rect.w - bar.width) / 2 : 9 * u);
  const top = rect.y + (compact ? 16 : 20) * u;
  const height = (compact ? 3.5 : 5) * u;
  ctx.fillStyle = WHITE;
  ctx.fillRect(left, top, bar.width, height);
  ctx.fillStyle = INK;
  const parts = compact ? 2 : 4;
  for (let i = 0; i < parts; i += 2)
    ctx.fillRect(left + (i * bar.width) / parts, top, bar.width / parts, height);
  ctx.strokeStyle = INK;
  ctx.lineWidth = u;
  ctx.strokeRect(left, top, bar.width, height);
  ctx.font = mono(11 * u, 500);
  ctx.textBaseline = 'alphabetic';
  for (const { text, at } of bar.labels) {
    ctx.textAlign = compact ? 'center' : at === 0 ? 'left' : 'center';
    ctx.fillText(text, compact ? rect.x + rect.w / 2 : left + at * bar.width, top - 4.5 * u);
  }
  if (bar.scaleText) {
    ctx.font = sans(11 * u, 500);
    ctx.textAlign = 'left';
    ctx.fillText(bar.scaleText, left, top + height + 14 * u);
  }
}

/**
 * Points to true north. The map is aligned with the UTM grid, whose north is up to 1.6° to the east of the true
 * one in Galicia, so the arrow leans slightly to the left instead of claiming that the top of the map is north.
 */
function drawNorth(ctx: Context2D, rect: Rect, view: View, letter: string, u: number): void {
  drawPlate(ctx, rect);
  const [a, b, c, d] = view.bbox;
  ctx.save();
  ctx.translate(rect.x + rect.w / 2, rect.y + rect.h / 2);
  ctx.rotate((-gridConvergence([(a + c) / 2, (b + d) / 2]) * Math.PI) / 180);
  const k = rect.h / 48;
  const half = (side: 1 | -1, fill: string) => {
    ctx.beginPath();
    ctx.moveTo(0, -5 * k);
    ctx.lineTo(side * 7.5 * k, 19 * k);
    ctx.lineTo(0, 14 * k);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = u;
    ctx.stroke();
  };
  ctx.lineJoin = 'miter';
  half(-1, INK);
  half(1, WHITE);
  ctx.font = sans(14 * k, 700);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = INK;
  ctx.fillText(letter, 0, -9 * k);
  ctx.restore();
}

/* ---------- Border ---------- */

/** Crosses where the grid lines meet, as on printed maps. */
function drawCrosses(ctx: Context2D, view: View, s: FrameStyle): void {
  const { u } = s;
  const [minX, minY, maxX, maxY] = view.bbox;
  const step = gridInterval(view.resolution, GRID_SPACING * u);
  const arm = 5 * u;
  ctx.save();
  for (const [color, width] of isPhoto(s)
    ? ([
        [HALO_INK, 2.6],
        [WHITE, 1.1],
      ] as const)
    : ([[INK, 1]] as const)) {
    ctx.beginPath();
    for (const e of gridLines(minX, maxX, step)) {
      for (const n of gridLines(minY, maxY, step)) {
        const [x, y] = toPixel(view, [e, n]);
        ctx.moveTo(x - arm, y);
        ctx.lineTo(x + arm, y);
        ctx.moveTo(x, y - arm);
        ctx.lineTo(x, y + arm);
      }
    }
    ctx.globalAlpha = 0.6;
    ctx.strokeStyle = color;
    ctx.lineWidth = width * u;
    ctx.lineCap = 'butt';
    ctx.stroke();
  }
  ctx.restore();
}

/** Pixels between grid lines, at least. */
const GRID_SPACING = 130;

/** Ladder border of the topographic sheets, as in the interactive map. Its blocks follow the UTM grid. */
export const BORDER = 22;
const LADDER = 4;

function drawBorder(ctx: Context2D, view: View, s: FrameStyle): void {
  const { u } = s;
  const { x, y, w, h } = view.rect;
  const [right, bottom] = [x + w, y + h];
  const [minX, minY, maxX, maxY] = view.bbox;
  const step = gridInterval(view.resolution, GRID_SPACING * u);
  const bar = LADDER * u;
  const px = (e: number) => toPixel(view, [e, minY])[0];
  const py = (n: number) => toPixel(view, [minX, n])[1];
  const clampX = (v: number) => Math.min(right, Math.max(x, v));
  const clampY = (v: number) => Math.min(bottom, Math.max(y, v));
  const eastings = gridLines(minX, maxX, step);
  const northings = gridLines(minY, maxY, step);

  ctx.fillStyle = INK;
  for (const e of eastings) {
    if (Math.round(e / step) % 2 !== 0) continue;
    const [a, b] = [clampX(px(e)), clampX(px(e + step))];
    ctx.fillRect(a, y - bar, b - a, bar);
    ctx.fillRect(a, bottom, b - a, bar);
  }
  for (const n of northings) {
    if (Math.round(n / step) % 2 !== 0) continue;
    const [a, b] = [clampY(py(n + step)), clampY(py(n))];
    ctx.fillRect(x - bar, a, bar, b - a);
    ctx.fillRect(right, a, bar, b - a);
  }
  ctx.strokeStyle = INK;
  ctx.lineWidth = u;
  ctx.lineJoin = 'miter';
  ctx.strokeRect(x, y, w, h);
  ctx.strokeRect(x - bar, y - bar, w + 2 * bar, h + 2 * bar);

  const digits = step < 1 ? 1 : 0;
  const coordinate = (v: number) => {
    const [whole, decimals] = v.toFixed(digits).split('.');
    return `${whole.slice(0, -3)} ${whole.slice(-3)}${decimals ? `.${decimals}` : ''}`;
  };
  ctx.font = mono(10.5 * u);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const middle = bar + (BORDER * u - bar) / 2;
  for (const e of eastings) {
    if (px(e) < x + 34 * u || px(e) > right - 34 * u) continue;
    ctx.fillText(coordinate(e), px(e), y - middle);
    ctx.fillText(coordinate(e), px(e), bottom + middle);
  }
  for (const n of northings) {
    if (py(n) < y + 38 * u || py(n) > bottom - 38 * u) continue;
    for (const at of [x - middle, right + middle]) {
      ctx.save();
      ctx.translate(at, py(n));
      ctx.rotate(-Math.PI / 2);
      ctx.fillText(coordinate(n), 0, 0);
      ctx.restore();
    }
  }
}

/* ---------- Whole frame ---------- */

/** Under this size, in design pixels, a plot gets a circle around it so that it can be found. */
export const TINY = 24;

export interface FrameMaps {
  background: HTMLCanvasElement | null;
  cadastre: HTMLCanvasElement | null;
}

/** Height at the bottom of a compact frame kept free for the scale bar, in design pixels. */
export const COMPACT_FOOT = 30;

/** `compact`: one of the many frames of a grid, with a plain border, a small scale bar and no labels. */
export function drawFrame(
  ctx: Context2D,
  view: View,
  plots: ImagePlot[],
  maps: FrameMaps,
  s: FrameStyle,
  compact: boolean,
): void {
  const { rect } = view;
  const { u } = s;
  ctx.save();
  ctx.beginPath();
  ctx.rect(rect.x, rect.y, rect.w, rect.h);
  ctx.clip();
  ctx.fillStyle = GRANITE;
  ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  if (maps.background) ctx.drawImage(maps.background, rect.x, rect.y, rect.w, rect.h);
  if (maps.cadastre) {
    // Boundaries drawn at a coarse scale are so dense that they would hide the map.
    ctx.globalAlpha = view.resolution * u > 2.5 ? 0.35 : isPhoto(s) ? 0.8 : 0.65;
    ctx.drawImage(maps.cadastre, rect.x, rect.y, rect.w, rect.h);
    ctx.globalAlpha = 1;
  }
  if (!compact) drawCrosses(ctx, view, s);
  drawPlots(ctx, view, plots, s);
  const boxes = plots.map((p) => pixelBox(view, bboxOf(p.geometry)));
  const circles = locators(boxes, TINY * u, 19 * u);
  drawLocators(ctx, circles, u);

  const gap = (compact ? 5 : 10) * u;
  const corners = ({ w, h }: { w: number; h: number }) => {
    const [left, right] = [rect.x + gap, rect.x + rect.w - gap - w];
    const [top, bottom] = [rect.y + gap, rect.y + rect.h - gap - h];
    const at = (x: number, y: number): Rect => ({ x, y, w, h });
    return { tl: at(left, top), tr: at(right, top), bl: at(left, bottom), br: at(right, bottom) };
  };
  const bar = measureScaleBar(ctx, view, s, compact);
  const b = corners(bar.rect);
  const barRect = freeCorner([b.bl, b.br], view, plots);
  const n = corners(compact ? { w: 20 * u, h: 28 * u } : { w: 34 * u, h: 52 * u });
  const northRect = freeCorner([n.tr, n.tl], view, plots);
  if (!compact) drawLabels(ctx, view, plots, [barRect, northRect], circles, s);
  drawScaleBar(ctx, bar, barRect, u, compact);
  drawNorth(ctx, northRect, view, s.north, u);
  ctx.restore();

  if (!compact) {
    drawBorder(ctx, view, s);
    return;
  }
  ctx.strokeStyle = INK;
  ctx.lineWidth = u;
  ctx.lineJoin = 'miter';
  ctx.strokeRect(rect.x, rect.y, rect.w, rect.h);
}
