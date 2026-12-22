import { LidarError } from '../domain/errors';
import type { BBox } from '../domain/types';
import { zoneFromGeoKeys, zoneFromWkt, type DeclaredZone } from './crs';

export interface LasHeader {
  /** Point data record format without the compression bit. */
  format: number;
  recordLength: number;
  count: number;
  pointOffset: number;
  scale: readonly [number, number, number];
  offset: readonly [number, number, number];
  /** Horizontal extent in the coordinates of the file; null if the header does not have a usable one. */
  extent: BBox | null;
  compressed: boolean;
  zone: DeclaredZone;
  /** GPS times are absolute (standard time minus 1e9 s), so they give the flight date. */
  absoluteTime: boolean;
  /** Payload of the LASzip record. */
  laszip: Uint8Array | null;
}

/** Minimum record length of formats 0 to 10. */
const RECORD_LENGTH = [20, 28, 26, 34, 57, 63, 30, 36, 38, 59, 67];
const RGB_OFFSET = [-1, -1, 20, 28, -1, 28, -1, 30, 30, -1, 30];
const TIME_OFFSET = [-1, 20, -1, 20, 20, 20, 22, 22, 22, 22, 22];

export const LAS_MIN_HEADER = 227;

const ascii = (b: Uint8Array) => new TextDecoder('latin1').decode(b).replace(/\0.*$/s, '');

export function isLas(b: Uint8Array): boolean {
  return b[0] === 0x4c && b[1] === 0x41 && b[2] === 0x53 && b[3] === 0x46;
}

/** Byte offset of the point data: how much of the file is needed to call `parseHeader`. */
export function headerSize(start: Uint8Array): number {
  if (start.length < LAS_MIN_HEADER) throw new LidarError('corrupt', 'truncated LAS header');
  return new DataView(start.buffer, start.byteOffset).getUint32(96, true);
}

/** Header and variable length records of LAS 1.0 to 1.4. `bytes` must reach the point data. */
export function parseHeader(bytes: Uint8Array): LasHeader {
  if (!isLas(bytes)) throw new LidarError('not-las');
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const pointOffset = headerSize(bytes);
  const size = v.getUint16(94, true);
  if (bytes.length < pointOffset || size < LAS_MIN_HEADER || pointOffset < size) {
    throw new LidarError('corrupt', 'truncated LAS header');
  }
  const minor = bytes[25];
  const rawFormat = bytes[104];
  const format = rawFormat & 0x3f;
  const recordLength = v.getUint16(105, true);
  if (bytes[24] !== 1 || RECORD_LENGTH[format] === undefined || recordLength < RECORD_LENGTH[format]) {
    throw new LidarError('unsupported-format', `point format ${format}, ${recordLength} bytes`);
  }
  const legacy = v.getUint32(107, true);
  const count = minor >= 4 && size >= 255 ? Number(v.getBigUint64(247, true)) || legacy : legacy;
  const f = (at: number) => v.getFloat64(at, true);
  const extent: BBox = [f(187), f(203), f(179), f(195)];
  const usable = extent.every(Number.isFinite) && extent[2] >= extent[0] && extent[3] >= extent[1];

  let wkt: string | null = null;
  let keys: Uint16Array | null = null;
  let keyText = '';
  let laszip: Uint8Array | null = null;
  let at = size;
  const records = v.getUint32(100, true);
  for (let i = 0; i < records && at + 54 <= pointOffset; i++) {
    const user = ascii(bytes.subarray(at + 2, at + 18));
    const id = v.getUint16(at + 18, true);
    const length = v.getUint16(at + 20, true);
    const body = bytes.slice(at + 54, Math.min(pointOffset, at + 54 + length));
    if (user === 'LASF_Projection' && id === 2112) wkt = ascii(body);
    if (user === 'LASF_Projection' && id === 34735) keys = new Uint16Array(body.buffer, 0, body.length >> 1);
    if (user === 'LASF_Projection' && id === 34737) keyText = ascii(body);
    if (user === 'laszip encoded' && id === 22204) laszip = body;
    at += 54 + length;
  }
  const zone = (wkt ? zoneFromWkt(wkt) : null) ?? (keys ? zoneFromGeoKeys(keys, keyText) : null);
  return {
    format,
    recordLength,
    count,
    pointOffset,
    scale: [f(131), f(139), f(147)],
    offset: [f(155), f(163), f(171)],
    extent: usable && (extent[0] !== 0 || extent[2] !== 0) ? extent : null,
    compressed: (rawFormat & 0xc0) !== 0 || laszip !== null,
    zone,
    absoluteTime: (v.getUint16(6, true) & 1) === 1,
    laszip,
  };
}

/** Point as read from the file: scaled coordinates, still in the projection of the file. */
export interface RawPoint {
  x: number;
  y: number;
  z: number;
  class: number;
  /** 16-bit values as stored; meaningless if the format has no colour. */
  r: number;
  g: number;
  b: number;
  /** NaN if the format has no time. */
  time: number;
}

/** Noise classes of ASPRS: low (7) and high (18). */
const isNoise = (c: number) => c === 7 || c === 18;

/**
 * Decodes whole records from `bytes` and calls `visit` (always with the same object) for the points inside `area`
 * (coordinates of the file). Withheld and noise points are left out.
 */
export function readPoints(
  bytes: Uint8Array,
  header: LasHeader,
  area: BBox,
  visit: (p: RawPoint) => void,
): void {
  const { recordLength: size, format, scale, offset } = header;
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const rgb = RGB_OFFSET[format];
  const time = TIME_OFFSET[format];
  const modern = format >= 6;
  // Compared as stored integers: most points of a tile are outside.
  const minX = Math.floor((area[0] - offset[0]) / scale[0]);
  const maxX = Math.ceil((area[2] - offset[0]) / scale[0]);
  const minY = Math.floor((area[1] - offset[1]) / scale[1]);
  const maxY = Math.ceil((area[3] - offset[1]) / scale[1]);
  const p: RawPoint = { x: 0, y: 0, z: 0, class: 0, r: 0, g: 0, b: 0, time: NaN };
  for (let at = 0; at + size <= bytes.length; at += size) {
    const x = v.getInt32(at, true);
    if (x < minX || x > maxX) continue;
    const y = v.getInt32(at + 4, true);
    if (y < minY || y > maxY) continue;
    // Formats 0-5 share the byte between a 5-bit class and flags; 6-10 have a full byte and separate flags.
    const c = modern ? bytes[at + 16] : bytes[at + 15] & 31;
    const withheld = modern ? (bytes[at + 15] & 4) !== 0 : (bytes[at + 15] & 128) !== 0;
    if (withheld || isNoise(c)) continue;
    p.x = x * scale[0] + offset[0];
    p.y = y * scale[1] + offset[1];
    p.z = v.getInt32(at + 8, true) * scale[2] + offset[2];
    p.class = c;
    if (rgb > 0) {
      p.r = v.getUint16(at + rgb, true);
      p.g = v.getUint16(at + rgb + 2, true);
      p.b = v.getUint16(at + rgb + 4, true);
    }
    if (time > 0) p.time = v.getFloat64(at + time, true);
    visit(p);
  }
}

export const hasColour = (h: LasHeader) => RGB_OFFSET[h.format] > 0;

/** Adjusted standard GPS time to a UTC date (18 leap seconds since 2017). */
export function gpsDate(time: number): string | null {
  const ms = (time + 1e9 + 315_964_800 - 18) * 1000;
  if (!(ms > Date.UTC(2004, 0) && ms < Date.now() + 86_400_000)) return null;
  return new Date(ms).toISOString().slice(0, 10);
}
