import { LidarError } from '../domain/errors';

export interface ZipEntry {
  name: string;
  size: number;
  /** 0 = stored, 8 = deflate. */
  method: number;
  /** Compressed bytes inside the archive. */
  data: Blob;
}

const EOCD = 0x06054b50;
const EOCD64 = 0x06064b50;
const LOCATOR64 = 0x07064b50;
const CENTRAL = 0x02014b50;
const LOCAL = 0x04034b50;
const MAX32 = 0xffffffff;

async function view(blob: Blob, from: number, to: number): Promise<DataView> {
  return new DataView(await blob.slice(Math.max(0, from), to).arrayBuffer());
}

export function isZip(b: Uint8Array): boolean {
  return b[0] === 0x50 && b[1] === 0x4b && (b[2] === 3 || b[2] === 5);
}

/** Entries from the central directory, ZIP64 included. Only reads the directory and the local headers. */
export async function listZip(file: Blob, wanted: (name: string) => boolean): Promise<ZipEntry[]> {
  const bad = (why: string) => new LidarError('corrupt', `zip: ${why}`);
  const tailStart = Math.max(0, file.size - 65_557);
  const tail = await view(file, tailStart, file.size);
  let end = tail.byteLength - 22;
  while (end >= 0 && tail.getUint32(end, true) !== EOCD) end--;
  if (end < 0) throw bad('no end of central directory (incomplete download?)');
  let count = tail.getUint16(end + 10, true);
  let size = tail.getUint32(end + 12, true);
  let start = tail.getUint32(end + 16, true);
  if (count === 0xffff || size === MAX32 || start === MAX32) {
    if (end < 20 || tail.getUint32(end - 20, true) !== LOCATOR64) throw bad('missing ZIP64 locator');
    const at = Number(tail.getBigUint64(end - 12, true));
    const record = await view(file, at, at + 56);
    if (record.byteLength < 56 || record.getUint32(0, true) !== EOCD64) throw bad('bad ZIP64 record');
    count = Number(record.getBigUint64(32, true));
    size = Number(record.getBigUint64(40, true));
    start = Number(record.getBigUint64(48, true));
  }
  if (start + size > file.size) throw bad('directory out of range');

  const dir = await view(file, start, start + size);
  const out: ZipEntry[] = [];
  let at = 0;
  for (let i = 0; i < count; i++) {
    if (at + 46 > dir.byteLength || dir.getUint32(at, true) !== CENTRAL) throw bad('bad directory entry');
    const flags = dir.getUint16(at + 8, true);
    const method = dir.getUint16(at + 10, true);
    let packed = dir.getUint32(at + 20, true);
    let full = dir.getUint32(at + 24, true);
    const nameLength = dir.getUint16(at + 28, true);
    const extraLength = dir.getUint16(at + 30, true);
    const commentLength = dir.getUint16(at + 32, true);
    let local = dir.getUint32(at + 42, true);
    const name = new TextDecoder().decode(new Uint8Array(dir.buffer, at + 46, nameLength));
    // ZIP64 extra field: only the values that did not fit, always in this order.
    let e = at + 46 + nameLength;
    const extraEnd = e + extraLength;
    while (e + 4 <= extraEnd) {
      const id = dir.getUint16(e, true);
      const length = dir.getUint16(e + 2, true);
      if (id === 1) {
        let q = e + 4;
        const next = () => {
          const n = Number(dir.getBigUint64(q, true));
          q += 8;
          return n;
        };
        if (full === MAX32) full = next();
        if (packed === MAX32) packed = next();
        if (local === MAX32) local = next();
      }
      e += 4 + length;
    }
    at = extraEnd + commentLength;
    if (!wanted(name)) continue;
    if (flags & 1) throw new LidarError('unsupported-format', 'encrypted zip');
    if (method !== 0 && method !== 8) throw new LidarError('unsupported-format', `zip method ${method}`);
    const head = await view(file, local, local + 30);
    if (head.byteLength < 30 || head.getUint32(0, true) !== LOCAL) throw bad('bad local header');
    const from = local + 30 + head.getUint16(26, true) + head.getUint16(28, true);
    if (from + packed > file.size) throw bad('entry out of range');
    out.push({ name, size: full, method, data: file.slice(from, from + packed) });
  }
  return out;
}

/** Decompressed contents as a stream, without holding them in memory. */
export function openEntry(entry: ZipEntry): ReadableStream<Uint8Array> {
  const packed = entry.data.stream() as ReadableStream<Uint8Array<ArrayBuffer>>;
  return entry.method === 0 ? packed : packed.pipeThrough(new DecompressionStream('deflate-raw'));
}
