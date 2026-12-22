import type { BBox } from '../domain/types';
import { FONT_MONO, INK, WHITE } from './palette';

export interface FrameSides {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

/** Round grid interval in metres whose lines are at least `minPx` apart. */
export function gridInterval(resolution: number, minPx: number): number {
  const wanted = resolution * minPx;
  const magnitude = 10 ** Math.floor(Math.log10(wanted));
  const step = [1, 2, 5, 10].find((s) => s * magnitude >= wanted) ?? 10;
  return step * magnitude;
}

/** Minimum distance between labelled grid lines, pixels. */
export const LINE_SPACING = 130;

export function gridLines(min: number, max: number, step: number): number[] {
  const lines: number[] = [];
  for (let v = Math.floor(min / step) * step; v < max + step; v += step) lines.push(v);
  return lines;
}

/** UTM coordinate as printed on the edge of a map sheet: thousands apart, no separators. */
function gridLabel(value: number): string {
  const text = String(Math.round(value));
  return `${text.slice(0, -3)} ${text.slice(-3)}`;
}

/**
 * Draws the neatline of a topographic sheet: a ladder border whose black and white segments, labels
 * follow the real EPSG:25829 grid.
 */
export function drawFrame(canvas: HTMLCanvasElement, bbox: BBox, sides: FrameSides): void {
  const ratio = window.devicePixelRatio || 1;
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, width, height);

  const inner = {
    x: sides.left,
    y: sides.top,
    w: width - sides.left - sides.right,
    h: height - sides.top - sides.bottom,
  };
  const [minX, minY, maxX, maxY] = bbox;
  const resolution = (maxX - minX) / inner.w;
  if (!(resolution > 0)) return;
  const step = gridInterval(resolution, LINE_SPACING);
  const px = (x: number) => inner.x + (x - minX) / resolution;
  const py = (y: number) => inner.y + (maxY - y) / resolution;

  ctx.fillStyle = WHITE;
  ctx.fillRect(0, 0, width, sides.top);
  ctx.fillRect(0, height - sides.bottom, width, sides.bottom);
  ctx.fillRect(0, 0, sides.left, height);
  ctx.fillRect(width - sides.right, 0, sides.right, height);

  const xs = gridLines(minX, maxX, step);
  const ys = gridLines(minY, maxY, step);
  drawLadder(ctx, { xs, ys, step, px, py, inner, sides, width, height });
}

interface Inner {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface Ladder {
  xs: number[];
  ys: number[];
  step: number;
  px: (x: number) => number;
  py: (y: number) => number;
  inner: Inner;
  sides: FrameSides;
  width: number;
  height: number;
}

const BAR = 4;

function drawLadder(ctx: CanvasRenderingContext2D, ladder: Ladder): void {
  const { xs, ys, step, px, py, inner, sides, width, height } = ladder;
  const right = inner.x + inner.w;
  const bottom = inner.y + inner.h;
  ctx.fillStyle = INK;
  const clampX = (v: number) => Math.min(right, Math.max(inner.x, v));
  const clampY = (v: number) => Math.min(bottom, Math.max(inner.y, v));
  for (const x of xs) {
    if (Math.round(x / step) % 2 !== 0) continue;
    const a = clampX(px(x));
    const w = clampX(px(x + step)) - a;
    if (sides.top) ctx.fillRect(a, inner.y - BAR, w, BAR);
    if (sides.bottom) ctx.fillRect(a, bottom, w, BAR);
  }
  for (const y of ys) {
    if (Math.round(y / step) % 2 !== 0) continue;
    const a = clampY(py(y + step));
    const h = clampY(py(y)) - a;
    if (sides.left) ctx.fillRect(inner.x - BAR, a, BAR, h);
    if (sides.right) ctx.fillRect(right, a, BAR, h);
  }
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1;
  ctx.strokeRect(inner.x - 0.5, inner.y - 0.5, inner.w + 1, inner.h + 1);
  ctx.strokeRect(inner.x - BAR - 0.5, inner.y - BAR - 0.5, inner.w + 2 * BAR + 1, inner.h + 2 * BAR + 1);

  ctx.font = `450 10.5px ${FONT_MONO}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const topMiddle = (inner.y - BAR) / 2 + 0.5;
  const leftMiddle = (inner.x - BAR) / 2 + 0.5;
  for (const x of xs) {
    const at = px(x);
    if (at < inner.x + 30 || at > right - 30) continue;
    if (sides.top) ctx.fillText(gridLabel(x), at, topMiddle);
    if (sides.bottom) ctx.fillText(gridLabel(x), at, height - topMiddle);
  }
  for (const y of ys) {
    const at = py(y);
    if (at < inner.y + 34 || at > bottom - 34) continue;
    if (sides.left) drawVertical(ctx, gridLabel(y), leftMiddle, at);
    if (sides.right) drawVertical(ctx, gridLabel(y), width - leftMiddle, at);
  }
}

function drawVertical(ctx: CanvasRenderingContext2D, text: string, x: number, y: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-Math.PI / 2);
  ctx.fillText(text, 0, 0);
  ctx.restore();
}
