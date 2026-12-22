import { ServiceError } from '../domain/errors';
import { SOURCES } from '../domain/sources';
import type { BBox, MultiPolygon, SourceId } from '../domain/types';
import { bboxOf, mergeBBox } from '../lib/geometry';
import { INK, WHITE } from '../map/palette';
import { withDensity } from './imageDensity';
import {
  BORDER,
  COMPACT_FOOT,
  type Context2D,
  drawFrame,
  fitText,
  type FrameStyle,
  GRANITE_DARK,
  mono,
  sans,
  wrapText,
} from './imageFrame';
import { fitView, gridCells, inflate, type Rect, type View } from './imageLayout';
import { createCanvas, ImageError, loadRaster, RASTERS, releaseCanvas } from './imageRaster';

export { ImageError } from './imageRaster';

export type ImageBackground = 'ortho' | 'topo' | 'hillshade' | 'plain';

export interface ImagePlot {
  ref14: string;
  /** Shown on the map and in the table; the reference replaces it when null. */
  name: string | null;
  geometry: MultiPolygon;
  /** Square metres, already chosen by the caller (registered or calculated). */
  area: number;
  /** Null or absent when the ferrado of the municipality is unknown. */
  ferrados?: number | null;
  /** CSS colour of the outline. */
  color: string;
}

/** Every visible text of the image, already translated. */
export interface ImageTexts {
  /** Number in the format of the language, with a fixed number of decimals. */
  number: (value: number, digits: number) => string;
  /** Day of the image, e.g. "22/12/2026". */
  date: string;
  /** Letter of the north arrow, which points to true north. */
  north: string;
  /** "Escala 1:5.000"; `denominator` is already formatted. Only used when `dpi` is set. */
  scale: (denominator: string) => string;
  /** "6 montes". */
  plotCount: (n: number) => string;
  table: {
    name: string;
    ref: string;
    /** Column of square metres, e.g. "m²". */
    m2: string;
    ha: string;
    ferrados: string;
    total: string;
    /** Last row when the plots do not fit: "e 12 máis, incluídos no total". */
    more: (n: number) => string;
    /** Cell of a plot without a value. */
    missing: string;
  };
  /** Before the attributions, e.g. "Fontes:". */
  sources: string;
  /** "Sen valor legal: non é un deslinde." */
  notice: string;
  /** "Coordenadas ETRS89 / UTM 29N (EPSG:25829)". */
  projection: string;
  /** Printed when the cadastral map was asked for but the scale is too small for its service to draw it. */
  cadastreTooFar: string;
  /** The same when it is missing only in some frames of a grid. Nothing is printed without it. */
  cadastrePartly?: string;
}

export interface ImageOptions {
  /** One map with all the plots, or one frame per plot (for plots far apart). */
  layout: 'together' | 'grid';
  background: ImageBackground;
  /** Overlay with the official map of the Catastro. */
  cadastre: boolean;
  labels: 'name' | 'ref' | 'none';
  size: { width: number; height: number };
  /** Set it for sizes meant for paper (300 for A4 and A3): adds a round numeric scale and stores it in the file. */
  dpi?: number;
  format: 'png' | 'jpeg';
  /** Table of areas with their total. */
  table: boolean;
  title: string | null;
  texts: ImageTexts;
}

type SheetPlot = ImagePlot & { bbox: BBox };

/** Design size of the sheet: every length of the layout is given for a side of 1080 px and then scaled. */
const DESIGN_SIDE = 1080;
const MARGIN = 30;
/** Same limit as the interactive map: further away the boundaries of the Catastro are a black smudge. */
const CADASTRE_MAX_RESOLUTION = 6;
/** Pixels of the closest zoom, metres: enough to enlarge the orthophoto without making it a blur. */
const CLOSEST = 0.09;
/** Frames of a grid prepared at the same time, to keep both the memory and the services in check. */
const PARALLEL_FRAMES = 3;

const FONTS = [sans(20, 450), sans(20, 700), mono(20, 450), mono(20, 600)];

async function loadFonts(texts: string): Promise<void> {
  // The text decides which subsets of each font are downloaded. Without them the system fonts are used.
  await Promise.allSettled(FONTS.map((font) => document.fonts.load(font, texts)));
}

/** Runs the jobs a few at a time and rejects with the first failure. */
async function inTurns<T>(items: T[], limit: number, run: (item: T, index: number) => Promise<void>) {
  let next = 0;
  let failed = false;
  const worker = async () => {
    while (next < items.length && !failed) {
      const index = next++;
      try {
        await run(items[index], index);
      } catch (e) {
        failed = true;
        throw e;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
}

/* ---------- Table ---------- */

interface TablePlan {
  height: number;
  blocks: number;
  /** Rows per block, without the header. */
  rows: number;
  shown: number;
}

const ROW = 21;

function planTable(n: number, width: number, height: number, u: number, nameWidth: number): TablePlan {
  const row = ROW * u;
  const most = Math.max(1, Math.min(5, Math.floor(width / (330 * u + nameWidth))));
  const comfortable = Math.floor((height * 0.22) / row);
  let blocks = Math.min(most, Math.ceil(n / 4));
  while (blocks < most && Math.ceil(n / blocks) > comfortable) blocks++;
  const rows = Math.min(Math.ceil(n / blocks), Math.max(3, Math.floor((height * 0.4) / row)));
  // The last place says how many plots are left out.
  const shown = rows * blocks >= n ? n : rows * blocks - 1;
  return { height: (rows + 2) * row + 6 * u, blocks, rows, shown };
}

function drawTable(
  ctx: Context2D,
  area: Rect,
  plan: TablePlan,
  plots: ImagePlot[],
  { texts }: ImageOptions,
  u: number,
): void {
  const { table: t, number } = texts;
  const row = ROW * u;
  const gap = 26 * u;
  // Wider blocks would separate the names from their figures.
  const blockWidth = Math.min(640 * u, (area.w - (plan.blocks - 1) * gap) / plan.blocks);
  const width = plan.blocks * blockWidth + (plan.blocks - 1) * gap;
  const total = plots.reduce((sum, p) => sum + p.area, 0);
  const ferrados = plots.reduce<number | null>(
    (sum, p) => (sum === null || p.ferrados === null || p.ferrados === undefined ? null : sum + p.ferrados),
    0,
  );
  const cells = (area: number, f: number | null | undefined) => [
    number(area, 0),
    number(area / 10_000, 2),
    f === null || f === undefined ? t.missing : number(f, 1),
  ];
  const lines = [
    ...plots.map((p) => cells(p.area, p.ferrados)),
    cells(total, ferrados),
    [t.m2, t.ha, t.ferrados],
  ];
  ctx.font = mono(12.5 * u, 600);
  const widths = [0, 1, 2].map((i) => Math.max(...lines.map((l) => ctx.measureText(l[i]).width)) + 14 * u);
  const refWidth = ctx.measureText('0'.repeat(14)).width + 14 * u;
  const figures = widths.reduce((a, b) => a + b, 0);

  const write = (text: string, x: number, y: number, align: 'left' | 'right' = 'left') => {
    ctx.textAlign = align;
    ctx.fillText(text, x, y);
  };
  const writeFigures = (values: string[], right: number, y: number) => {
    let x = right - 4 * u;
    for (let i = 2; i >= 0; i--) {
      write(values[i], x, y, 'right');
      x -= widths[i];
    }
  };
  const rule = (x: number, y: number, w: number, color: string, width: number) => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y - (width * u) / 2, w, width * u);
  };

  ctx.textBaseline = 'middle';
  for (let b = 0; b < plan.blocks; b++) {
    const x = area.x + b * (blockWidth + gap);
    const right = x + blockWidth;
    const refX = right - figures - refWidth;
    const nameX = x + 20 * u;
    ctx.fillStyle = INK;
    ctx.font = sans(11.5 * u, 600);
    write(t.name, nameX, area.y + row / 2);
    write(t.ref, refX, area.y + row / 2);
    writeFigures([t.m2, t.ha, t.ferrados], right, area.y + row / 2);
    rule(x, area.y + row, blockWidth, INK, 1.2);
    for (let r = 0; r < plan.rows; r++) {
      const i = b * plan.rows + r;
      const plot = plots[i];
      const y = area.y + (r + 1.5) * row;
      if (i > plan.shown || !plot) break;
      if (r > 0) rule(x, y - row / 2, blockWidth, GRANITE_DARK, 0.8);
      ctx.fillStyle = INK;
      if (i === plan.shown) {
        ctx.font = sans(12.5 * u, 500);
        write(fitText(ctx, t.more(plots.length - plan.shown), blockWidth - 24 * u), nameX, y);
        break;
      }
      ctx.fillStyle = plot.color;
      ctx.fillRect(x + 2 * u, y - 5 * u, 10 * u, 10 * u);
      ctx.strokeStyle = INK;
      ctx.lineWidth = u;
      ctx.lineJoin = 'miter';
      ctx.strokeRect(x + 2 * u, y - 5 * u, 10 * u, 10 * u);
      ctx.fillStyle = INK;
      ctx.font = sans(12.5 * u, 500);
      if (plot.name) write(fitText(ctx, plot.name, refX - nameX - 10 * u), nameX, y);
      ctx.font = mono(12.5 * u);
      write(plot.ref14, refX, y);
      writeFigures(cells(plot.area, plot.ferrados), right, y);
    }
  }
  const y = area.y + (plan.rows + 1) * row;
  rule(area.x, y, width, INK, 1.2);
  ctx.fillStyle = INK;
  ctx.font = sans(12.5 * u, 700);
  write(t.total, area.x + 20 * u, y + row / 2 + u);
  ctx.font = mono(12.5 * u, 600);
  writeFigures(cells(total, ferrados), area.x + width, y + row / 2 + u);
}

/* ---------- Header and footer ---------- */

function drawHeader(ctx: Context2D, area: Rect, plots: ImagePlot[], o: ImageOptions, u: number): void {
  const total = plots.reduce((sum, p) => sum + p.area, 0) / 10_000;
  const summary = `${o.texts.plotCount(plots.length)}, ${o.texts.number(total, 2)} ha`;
  const baseline = area.y + 27 * u;
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = INK;
  ctx.font = sans(15 * u, 500);
  ctx.textAlign = 'right';
  ctx.fillText(summary, area.x + area.w, baseline);
  const room = area.w - ctx.measureText(summary).width - 24 * u;
  ctx.textAlign = 'left';
  ctx.font = sans(30 * u, 700);
  ctx.fillText(fitText(ctx, o.title ?? '', room), area.x, baseline);
}

function attributions(o: ImageOptions, cadastre: boolean): string[] {
  const sources: SourceId[] = ['catastro-wfs'];
  if (o.background !== 'plain') sources.unshift(RASTERS[o.background].source);
  if (cadastre) sources.push('catastro-wms');
  if (o.table) sources.push('ferrados');
  return [...new Set(sources.map((s) => SOURCES[s].attribution))];
}

function footerLines(
  ctx: Context2D,
  o: ImageOptions,
  width: number,
  u: number,
  drawn: 'all' | 'some' | 'none',
): string[] {
  const { texts } = o;
  const missing = drawn === 'none' ? texts.cadastreTooFar : texts.cadastrePartly;
  const sentences = [
    texts.notice,
    `${texts.sources} ${attributions(o, drawn !== 'none').join('; ')}.`,
    ...(o.cadastre && drawn !== 'all' && missing ? [missing] : []),
    `${texts.projection}. ${texts.date}`,
  ];
  ctx.font = sans(FOOTER_TEXT * u);
  return wrapText(ctx, sentences.join(' '), width);
}

const FOOTER_TEXT = 11.5;
const FOOTER_LINE = 16;

/* ---------- Sheet ---------- */

function encode(canvas: HTMLCanvasElement, format: ImageOptions['format']): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new ImageError())), `image/${format}`, 0.92);
  });
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw new ServiceError('aborted', 'catastro-wms');
}

/**
 * Composes a map sheet with the plots over the official maps. Rejects with the `ServiceError` of the map that failed,
 * never leaving a gap, or with `ImageError` if the browser cannot handle the size. `onProgress` goes from 0 to 1.
 *
 * With layout 'grid' the text under each frame follows `labels`: name and reference, only the reference, or none.
 */
export async function renderImage(
  plots: ImagePlot[],
  options: ImageOptions,
  signal?: AbortSignal,
  onProgress?: (fraction: number) => void,
): Promise<Blob> {
  if (plots.length === 0) throw new RangeError('no plots to draw');
  throwIfAborted(signal);
  const { size, texts, dpi, background } = options;
  const u = Math.min(size.width, size.height) / DESIGN_SIDE;
  await loadFonts([options.title, ...plots.map((p) => p.name), texts.notice, texts.projection].join(''));
  const [canvas, ctx] = createCanvas(size.width, size.height);
  try {
    ctx.fillStyle = WHITE;
    ctx.fillRect(0, 0, size.width, size.height);

    const margin = MARGIN * u;
    const page: Rect = { x: margin, y: margin, w: size.width - 2 * margin, h: size.height - 2 * margin };
    const header = options.title === null ? 0 : 42 * u;
    ctx.font = sans(12.5 * u, 500);
    const longest = Math.max(...plots.map((p) => ctx.measureText(p.name ?? '').width));
    const nameWidth = Math.min(230 * u, Math.max(100 * u, longest));
    const table = options.table ? planTable(plots.length, page.w, page.h, u, nameWidth) : null;
    // The longest possible footer reserves the space; which maps are drawn depends on the frames.
    const footerSize = Math.max(
      ...(['all', 'some', 'none'] as const).map((d) => footerLines(ctx, options, page.w, u, d).length),
    );
    const footer = footerSize * FOOTER_LINE * u + 12 * u;
    const body: Rect = {
      x: page.x,
      y: page.y + header,
      w: page.w,
      h: page.h - header - footer - (table ? table.height + 12 * u : 0),
    };

    const sheet: SheetPlot[] = plots.map((p) => ({ ...p, bbox: bboxOf(p.geometry) }));
    const together = options.layout === 'together';
    const caption = (options.labels === 'name' ? 50 : options.labels === 'ref' ? 34 : 20) * u;
    const cells = together ? [body] : gridCells(body, plots.length, 14 * u, caption);
    // With many plots the frames are small and so is everything in them, down to what can still be read.
    const cu = together ? u : u * Math.min(1, Math.max(0.62, cells[0].w / (230 * u)));
    const frames = cells.map((cell, i): { view: View; plots: SheetPlot[]; cell: Rect } => {
      const inside = together ? sheet : [sheet[i]];
      const rect = together ? inflate(cell, -BORDER * u) : { ...cell, h: cell.h - caption * (cu / u) };
      const side = Math.min(rect.w, rect.h);
      const padding = together ? Math.min(70 * u, side * 0.12) : (side - COMPACT_FOOT * cu) * 0.1;
      const foot = together ? 0 : COMPACT_FOOT * cu;
      const fitted = fitView(
        mergeBBox(inside.map((p) => p.bbox)),
        { ...rect, h: rect.h - foot },
        { padding, minResolution: CLOSEST / u, dpi },
      );
      const [x0, y0, x1, y1] = fitted.bbox;
      const view: View = { ...fitted, rect, bbox: [x0, y0 - foot * fitted.resolution, x1, y1] };
      return { view, plots: inside, cell };
    });

    /* Lines of one or two pixels would vanish on paper, so they are asked for at a lower resolution. */
    const lines = Math.max(1, u / 1.5);
    const seesCadastre = ({ resolution }: View) =>
      options.cadastre && resolution * lines <= CADASTRE_MAX_RESOLUTION;
    const fractions = frames.map(() => 0);
    const progress = (frame: number, fraction: number) => {
      fractions[frame] = fraction;
      onProgress?.((0.95 * fractions.reduce((a, b) => a + b, 0)) / frames.length);
    };
    // The first failure stops the frames that have not started yet.
    const style: FrameStyle = {
      u: cu,
      background,
      labels: options.labels,
      number: texts.number,
      north: texts.north,
      scale: texts.scale,
      plotCount: texts.plotCount,
    };
    await inTurns(frames, PARALLEL_FRAMES, async ({ view, plots: inside, cell }, index) => {
      const { rect, bbox } = view;
      const drawn = seesCadastre(view);
      const parts = [background !== 'plain', drawn].filter(Boolean).length;
      const shares = [0, 0];
      const onTile = (part: number) => (done: number, all: number) => {
        shares[part] = done / all;
        progress(index, (shares[0] + shares[1]) / parts);
      };
      const [base, boundaries] = await Promise.all([
        background === 'plain'
          ? null
          : loadRaster(background, bbox, rect.w, rect.h, { signal, onTile: onTile(0) }),
        drawn
          ? loadRaster('cadastre', bbox, rect.w / lines, rect.h / lines, {
              signal,
              onTile: onTile(1),
              tint: background === 'ortho' ? WHITE : INK,
            })
          : null,
      ]);
      throwIfAborted(signal);
      drawFrame(ctx, view, inside, { background: base, cadastre: boundaries }, style, !together);
      if (base) releaseCanvas(base);
      if (boundaries) releaseCanvas(boundaries);
      if (!together) drawCaption(ctx, inside[0], view, cell, options, cu);
      progress(index, 1);
    });

    if (options.title !== null) drawHeader(ctx, { ...page, h: header }, plots, options, u);
    if (table) {
      drawTable(ctx, { ...page, y: body.y + body.h + 12 * u, h: table.height }, table, plots, options, u);
    }
    ctx.fillStyle = INK;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    const seen = frames.filter((f) => seesCadastre(f.view)).length;
    const drawn = seen === frames.length ? 'all' : seen > 0 ? 'some' : 'none';
    const text = footerLines(ctx, options, page.w, u, drawn);
    text.forEach((line, i) =>
      ctx.fillText(line, page.x, page.y + page.h - (text.length - 1 - i) * FOOTER_LINE * u - 2 * u),
    );

    const blob = await encode(canvas, options.format);
    throwIfAborted(signal);
    onProgress?.(1);
    return dpi ? await withDensity(blob, dpi) : blob;
  } finally {
    releaseCanvas(canvas);
  }
}

function drawCaption(
  ctx: Context2D,
  plot: ImagePlot,
  view: View,
  cell: Rect,
  { labels, texts }: ImageOptions,
  u: number,
): void {
  const { rect } = view;
  let y = rect.y + rect.h + 15 * u;
  ctx.fillStyle = INK;
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  if (labels === 'name') {
    ctx.font = sans(13.5 * u, 650);
    ctx.fillText(fitText(ctx, plot.name ?? '', cell.w), rect.x, y);
    y += 16 * u;
  }
  if (labels !== 'none') {
    ctx.font = mono(12 * u);
    ctx.fillText(plot.ref14, rect.x, y);
    y += 15 * u;
  }
  ctx.font = sans(12 * u);
  const area = `${texts.number(plot.area, 0)} m², ${texts.number(plot.area / 10_000, 2)} ha`;
  ctx.fillText(fitText(ctx, area, cell.w), rect.x, y);
  if (view.scale) {
    const scale = `1:${texts.number(view.scale, 0)}`;
    const free = cell.w - ctx.measureText(area).width - 10 * u;
    if (ctx.measureText(scale).width <= free) {
      ctx.textAlign = 'right';
      ctx.fillText(scale, cell.x + cell.w, y);
    }
  }
}
