import { zipSync, type Zippable } from 'fflate';

export interface TestPoint {
  x: number;
  y: number;
  z: number;
  class: number;
  rgb?: [number, number, number];
  time?: number;
  withheld?: boolean;
}

const LENGTH: Record<number, number> = { 0: 20, 1: 28, 2: 26, 3: 34, 6: 30, 7: 36, 8: 38 };
const RGB: Record<number, number> = { 2: 20, 3: 28, 7: 30, 8: 30 };
const TIME: Record<number, number> = { 1: 20, 3: 20, 6: 22, 7: 22, 8: 22 };

/** LAS bytes following the ASPRS specification: 1.2 for formats 0-3, 1.4 for 6-8. */
export function buildLas(
  points: TestPoint[],
  o: {
    format?: number;
    wkt?: string;
    /** GeoKeys entries [id, location, count, value]. */
    keys?: number[][];
    absoluteTime?: boolean;
    offset?: [number, number];
    extraBytes?: number;
  } = {},
): Uint8Array<ArrayBuffer> {
  const format = o.format ?? 3;
  const modern = format >= 6;
  const size = LENGTH[format] + (o.extraBytes ?? 0);
  const header = modern ? 375 : 227;
  const records: { id: number; body: Uint8Array }[] = [];
  if (o.wkt) records.push({ id: 2112, body: new TextEncoder().encode(o.wkt + '\0') });
  if (o.keys) {
    const flat = Uint16Array.from([1, 1, 0, o.keys.length, ...o.keys.flat()]);
    records.push({ id: 34735, body: new Uint8Array(flat.buffer) });
  }
  const start = header + records.reduce((s, r) => s + 54 + r.body.length, 0);
  const out = new Uint8Array(start + points.length * size);
  const v = new DataView(out.buffer);
  out.set(new TextEncoder().encode('LASF'));
  v.setUint16(6, (o.absoluteTime ? 1 : 0) | (modern ? 16 : 0), true);
  out[24] = 1;
  out[25] = modern ? 4 : 2;
  v.setUint16(94, header, true);
  v.setUint32(96, start, true);
  v.setUint32(100, records.length, true);
  out[104] = format;
  v.setUint16(105, size, true);
  v.setUint32(107, modern ? 0 : points.length, true);
  if (modern) v.setBigUint64(247, BigInt(points.length), true);
  const [ox, oy] = o.offset ?? [600_000, 4_800_000];
  [0.01, 0.01, 0.01, ox, oy, 0].forEach((n, i) => v.setFloat64(131 + 8 * i, n, true));
  const range = (k: 'x' | 'y' | 'z') => [
    Math.max(...points.map((p) => p[k])),
    Math.min(...points.map((p) => p[k])),
  ];
  [...range('x'), ...range('y'), ...range('z')].forEach((n, i) => v.setFloat64(179 + 8 * i, n, true));
  let at = header;
  for (const r of records) {
    out.set(new TextEncoder().encode('LASF_Projection'), at + 2);
    v.setUint16(at + 18, r.id, true);
    v.setUint16(at + 20, r.body.length, true);
    out.set(r.body, at + 54);
    at += 54 + r.body.length;
  }
  points.forEach((p, i) => {
    const q = start + i * size;
    v.setInt32(q, Math.round((p.x - ox) * 100), true);
    v.setInt32(q + 4, Math.round((p.y - oy) * 100), true);
    v.setInt32(q + 8, Math.round(p.z * 100), true);
    if (modern) {
      out[q + 15] = p.withheld ? 4 : 0;
      out[q + 16] = p.class;
    } else out[q + 15] = (p.class & 31) | (p.withheld ? 128 : 0);
    if (RGB[format]) p.rgb?.forEach((c, k) => v.setUint16(q + RGB[format] + 2 * k, c, true));
    if (TIME[format]) v.setFloat64(q + TIME[format], p.time ?? 0, true);
  });
  return out;
}

export function buildZip(entries: Record<string, Uint8Array>, level: 0 | 6): Uint8Array<ArrayBuffer> {
  const files: Zippable = {};
  for (const [name, bytes] of Object.entries(entries)) files[name] = [bytes, { level }];
  return zipSync(files) as Uint8Array<ArrayBuffer>;
}

/** Rewrites the directory of a zip with a single entry using ZIP64 fields, as tools do for files over 4 GB. */
export function toZip64(zip: Uint8Array): Uint8Array<ArrayBuffer> {
  const v = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  const end = zip.length - 22;
  const start = v.getUint32(end + 16, true);
  const nameLength = v.getUint16(start + 28, true);
  const directory = 46 + nameLength + 28;
  const out = new Uint8Array(start + directory + 56 + 20 + 22);
  out.set(zip.subarray(0, start + 46 + nameLength));
  const w = new DataView(out.buffer);
  const extra = start + 46 + nameLength;
  w.setUint16(extra, 1, true);
  w.setUint16(extra + 2, 24, true);
  w.setBigUint64(extra + 4, BigInt(v.getUint32(start + 24, true)), true);
  w.setBigUint64(extra + 12, BigInt(v.getUint32(start + 20, true)), true);
  w.setBigUint64(extra + 20, BigInt(v.getUint32(start + 42, true)), true);
  w.setUint32(start + 20, 0xffffffff, true);
  w.setUint32(start + 24, 0xffffffff, true);
  w.setUint16(start + 30, 28, true);
  w.setUint16(start + 32, 0, true);
  w.setUint32(start + 42, 0xffffffff, true);
  const record = start + directory;
  w.setUint32(record, 0x06064b50, true);
  w.setBigUint64(record + 4, 44n, true);
  w.setBigUint64(record + 24, 1n, true);
  w.setBigUint64(record + 32, 1n, true);
  w.setBigUint64(record + 40, BigInt(directory), true);
  w.setBigUint64(record + 48, BigInt(start), true);
  w.setUint32(record + 56, 0x07064b50, true);
  w.setBigUint64(record + 64, BigInt(record), true);
  w.setUint32(record + 72, 1, true);
  w.setUint32(record + 76, 0x06054b50, true);
  w.setUint16(record + 84, 0xffff, true);
  w.setUint16(record + 86, 0xffff, true);
  w.setUint32(record + 88, 0xffffffff, true);
  w.setUint32(record + 92, 0xffffffff, true);
  return out;
}
