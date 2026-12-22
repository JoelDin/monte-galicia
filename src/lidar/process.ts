import type { LazPerf } from 'laz-perf';
import { LidarError } from '../domain/errors';
import type { BBox, MultiPolygon, PointCloud, TerrainGrid } from '../domain/types';
import { bboxIntersects } from '../lib/geometry';
import { fromUtm30, toUtm30 } from '../lib/crs';
import { latticeTransform, transformBBox } from '../services/terrain/raster';
import { ClipArea } from './clip';
import { PointCollector } from './collector';
import { inferZone } from './crs';
import { GroundModel } from './ground';
import {
  gpsDate,
  hasColour,
  headerSize,
  isLas,
  LAS_MIN_HEADER,
  parseHeader,
  readPoints,
  type LasHeader,
} from './las';
import { readLaz } from './laz';
import { isZip, listZip, openEntry } from './zip';

export const DEFAULT_BUFFER = 25;
export const DEFAULT_MAX_POINTS = 3_000_000;
/** Bytes of plain LAS handled at a time. */
const BLOCK = 8 << 20;
const GROUND = 2;

export interface ProcessInput {
  files: File[];
  plot: MultiPolygon;
  buffer?: number;
  maxPoints?: number;
  terrain?: TerrainGrid | null;
}

export interface ProcessDeps {
  /** Loaded only if there is a LAZ file. */
  loadLaz: () => Promise<LazPerf>;
  onProgress?: (fraction: number, file: string) => void;
}

interface Item {
  name: string;
  size: number;
  blob: Blob | null;
  open: () => ReadableStream<Uint8Array>;
}

async function listItems(files: File[]): Promise<Item[]> {
  const items: Item[] = [];
  for (const file of files) {
    const magic = new Uint8Array(await file.slice(0, 4).arrayBuffer());
    const plain = (blob: Blob, name: string): Item => ({
      name,
      size: blob.size,
      blob,
      open: () => blob.stream() as ReadableStream<Uint8Array>,
    });
    if (isLas(magic)) items.push(plain(file, file.name));
    else if (isZip(magic)) {
      const entries = await listZip(file, (n) => /\.la[sz]$/i.test(n) && !/(^|\/)(__MACOSX\/|\._)/.test(n));
      if (entries.length === 0) throw new LidarError('not-las', `${file.name}: no LAS inside`);
      for (const e of entries) {
        const name = e.name.split('/').at(-1) ?? e.name;
        items.push(
          e.method === 0 ? plain(e.data, name) : { name, size: e.size, blob: null, open: () => openEntry(e) },
        );
      }
    } else throw new LidarError('not-las', file.name);
  }
  return items;
}

/** Sequential reader over a stream that hands out blocks of an exact size. */
class BlockReader {
  private readonly reader: ReadableStreamDefaultReader<Uint8Array>;
  private pending: Uint8Array = new Uint8Array(0);

  constructor(stream: ReadableStream<Uint8Array>) {
    this.reader = stream.getReader();
  }

  /** Next `n` bytes, or fewer at the end. */
  async take(n: number): Promise<Uint8Array> {
    const out = new Uint8Array(n);
    let filled = 0;
    while (filled < n) {
      if (this.pending.length === 0) {
        let next;
        try {
          next = await this.reader.read();
        } catch (e) {
          throw new LidarError('corrupt', String(e));
        }
        if (next.done) return out.subarray(0, filled);
        this.pending = next.value;
      }
      const part = this.pending.subarray(0, n - filled);
      out.set(part, filled);
      filled += part.length;
      this.pending = this.pending.subarray(part.length);
    }
    return out;
  }

  close(): void {
    this.reader.cancel().catch(() => undefined);
  }
}

async function readHeader(reader: BlockReader): Promise<LasHeader> {
  const head = await reader.take(LAS_MIN_HEADER);
  if (!isLas(head)) throw new LidarError('not-las');
  const size = headerSize(head);
  if (size < LAS_MIN_HEADER || size > 64 << 20) throw new LidarError('corrupt', 'bad point offset');
  const rest = await reader.take(size - LAS_MIN_HEADER);
  const all = new Uint8Array(LAS_MIN_HEADER + rest.length);
  all.set(head);
  all.set(rest, LAS_MIN_HEADER);
  return parseHeader(all);
}

async function readLas(
  item: Item,
  reader: BlockReader,
  header: LasHeader,
  visit: (records: Uint8Array) => void,
  onProgress: (fraction: number) => void,
): Promise<void> {
  const perBlock = Math.max(1, Math.floor(BLOCK / header.recordLength));
  for (let done = 0; done < header.count;) {
    const n = Math.min(perBlock, header.count - done);
    const length = n * header.recordLength;
    let bytes: Uint8Array;
    if (item.blob) {
      const from = header.pointOffset + done * header.recordLength;
      bytes = new Uint8Array(await item.blob.slice(from, from + length).arrayBuffer());
    } else bytes = await reader.take(length);
    if (bytes.length < length) throw new LidarError('corrupt', 'fewer points than declared');
    visit(bytes);
    done += n;
    onProgress(done / header.count);
  }
}

/** Common part of the dates of all files: a day, a month, a year or a range of years. */
export function mergeDates(dates: string[]): string | null {
  if (dates.length === 0) return null;
  const sorted = [...dates].sort();
  const a = sorted[0];
  const b = sorted[sorted.length - 1];
  for (const length of [10, 7, 4]) {
    if (a.length >= length && b.length >= length && a.slice(0, length) === b.slice(0, length)) {
      return a.slice(0, length);
    }
  }
  return `${a.slice(0, 4)}/${b.slice(0, 4)}`;
}

const yearInName = (name: string) => /(?:^|\D)(20[0-4]\d)(?=\D|$)/.exec(name)?.[1] ?? null;

/**
 * Reads the LiDAR files and returns the points of the plot plus a buffer. Runs inside the worker; it is independent
 * of it so it can be tested directly.
 */
export async function processLidar(input: ProcessInput, deps: ProcessDeps): Promise<PointCloud> {
  const { files, plot, terrain = null } = input;
  const maxPoints = input.maxPoints ?? DEFAULT_MAX_POINTS;
  const clip = new ClipArea(plot, input.buffer ?? DEFAULT_BUFFER);
  const [x0, y0, x1, y1] = clip.bbox;
  const origin = [Math.floor((x0 + x1) / 2), Math.floor((y0 + y1) / 2), 0] as const;
  const collector = new PointCollector(origin, maxPoints);
  const ground = new GroundModel(clip.bbox, terrain);

  const items = await listItems(files);
  const totalSize = items.reduce((s, i) => s + i.size, 0) || 1;
  const used: string[] = [];
  const dates: string[] = [];
  const depth: number[] = [];
  let doneSize = 0;

  for (const item of items) {
    const report = (f: number) => deps.onProgress?.((doneSize + f * item.size) / totalSize, item.name);
    report(0);
    const reader = new BlockReader(item.open());
    try {
      const header = await readHeader(reader);
      if (header.zone === 'other') throw new LidarError('unsupported-crs', item.name);
      const zone = header.zone ?? (header.extent ? inferZone(header.extent, clip.bbox) : 29);
      const area: BBox = zone === 30 ? transformBBox(toUtm30, clip.bbox) : clip.bbox;
      if (!zone || (header.extent && !bboxIntersects(header.extent, area))) continue;

      const index = depth.length;
      const before = collector.total;
      let maxColour = 0;
      let firstTime = Infinity;
      let lastTime = -Infinity;
      // A slightly larger area: the edges of the box are curved in the other zone.
      const wide: BBox = [area[0] - 1, area[1] - 1, area[2] + 1, area[3] + 1];
      const convert = zone === 30 ? latticeTransform(fromUtm30, wide) : null;
      const visit = (records: Uint8Array) =>
        readPoints(records, header, wide, (p) => {
          const [x, y] = convert ? convert(p.x, p.y) : [p.x, p.y];
          if (!clip.contains(x, y)) return;
          maxColour = Math.max(maxColour, p.r, p.g, p.b);
          if (p.time < firstTime) firstTime = p.time;
          if (p.time > lastTime) lastTime = p.time;
          if (p.class === GROUND) ground.add(x, y, p.z);
          collector.add(x, y, p, index);
        });
      if (header.compressed) {
        // A LAZ needs random access: one inside a compressed zip is first unpacked to a Blob.
        const blob = item.blob ?? (await unpack(item));
        await readLaz(blob, header, await deps.loadLaz(), visit, report);
      } else await readLas(item, reader, header, visit, report);

      // Some producers store 8-bit colour in the 16-bit fields.
      depth.push(!hasColour(header) || maxColour === 0 ? 0 : maxColour > 255 ? 16 : 8);
      if (collector.total > before) {
        used.push(item.name);
        const days = header.absoluteTime ? [gpsDate(firstTime), gpsDate(lastTime)] : [];
        const flown = days.filter((d) => d !== null);
        const year = yearInName(item.name);
        if (flown.length === 2) dates.push(...flown);
        else if (year) dates.push(year);
      }
    } finally {
      reader.close();
      doneSize += item.size;
    }
  }
  if (collector.total === 0) throw new LidarError('outside-plot');

  ground.finish();
  const { positions, classes, colors } = collector.finish(depth);
  const count = classes.length;
  const heights = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const x = positions[3 * i] + origin[0];
    const y = positions[3 * i + 1] + origin[1];
    heights[i] = positions[3 * i + 2] + origin[2] - ground.at(x, y);
  }
  deps.onProgress?.(1, items.at(-1)?.name ?? '');
  return {
    count,
    origin,
    positions,
    heights,
    classes,
    colors,
    fileNames: used,
    totalInClip: collector.total,
    classCounts: collector.classCounts,
    date: mergeDates(dates),
    bbox: clip.bbox,
  };
}

async function unpack(item: Item): Promise<Blob> {
  try {
    return await new Response(item.open() as ReadableStream<Uint8Array<ArrayBuffer>>).blob();
  } catch (e) {
    throw new LidarError('corrupt', String(e));
  }
}
