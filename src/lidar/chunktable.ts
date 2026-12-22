import { LidarError } from '../domain/errors';

/*
 * The table of chunks of a LAZ file is itself compressed with the arithmetic coder of LASzip. laz-perf does not expose
 * it, and without it the whole file would have to be copied into WASM memory. This is a port of the decoding side of
 * ArithmeticDecoder, ArithmeticModel, ArithmeticBitModel and IntegerCompressor (32 bits, 2 contexts).
 */

const MIN_LENGTH = 0x01000000;

class SymbolModel {
  readonly distribution: Uint32Array;
  private readonly counts: Uint32Array;
  private total = 0;
  private cycle: number;
  private left: number;

  constructor(readonly symbols: number) {
    this.distribution = new Uint32Array(symbols);
    this.counts = new Uint32Array(symbols).fill(1);
    this.cycle = symbols;
    this.update();
    this.cycle = this.left = (symbols + 6) >> 1;
  }

  add(symbol: number): void {
    this.counts[symbol]++;
    if (--this.left === 0) {
      this.update();
      this.left = this.cycle;
    }
  }

  private update(): void {
    this.total += this.cycle;
    if (this.total > 32768) {
      this.total = 0;
      for (let i = 0; i < this.symbols; i++) this.total += this.counts[i] = (this.counts[i] + 1) >> 1;
    }
    const scale = Math.floor(0x80000000 / this.total);
    let sum = 0;
    for (let i = 0; i < this.symbols; i++) {
      this.distribution[i] = Math.floor((scale * sum) / 65536);
      sum += this.counts[i];
    }
    this.cycle = Math.min((5 * this.cycle) >> 2, (this.symbols + 6) << 3);
  }
}

class BitModel {
  probability = 4096;
  private zeros = 1;
  private total = 2;
  private cycle = 4;
  private left = 4;

  add(bit: number): void {
    if (bit === 0) this.zeros++;
    if (--this.left > 0) return;
    this.total += this.cycle;
    if (this.total > 8192) {
      this.total = (this.total + 1) >> 1;
      this.zeros = (this.zeros + 1) >> 1;
      if (this.zeros === this.total) this.total++;
    }
    const scale = Math.floor(0x80000000 / this.total);
    this.probability = Math.floor((this.zeros * scale) / 262144);
    this.cycle = Math.min((5 * this.cycle) >> 2, 64);
    this.left = this.cycle;
  }
}

class Decoder {
  private value: number;
  private length = 0xffffffff;
  private at = 4;

  constructor(private readonly bytes: Uint8Array) {
    this.value = new DataView(bytes.buffer, bytes.byteOffset).getUint32(0);
  }

  private renormalise(): void {
    while (this.length < MIN_LENGTH) {
      this.value = ((this.value << 8) | (this.bytes[this.at++] ?? 0)) >>> 0;
      this.length = (this.length << 8) >>> 0;
    }
  }

  symbol(m: SymbolModel): number {
    let low = 0;
    let high = this.length;
    this.length >>>= 15;
    let found = 0;
    let n = m.symbols;
    for (let k = n >> 1; k !== found; k = (found + n) >> 1) {
      const z = this.length * m.distribution[k];
      if (z > this.value) [n, high] = [k, z];
      else [found, low] = [k, z];
    }
    this.value -= low;
    this.length = high - low;
    this.renormalise();
    m.add(found);
    return found;
  }

  bit(m: BitModel): number {
    const x = m.probability * (this.length >>> 13);
    const bit = this.value >= x ? 1 : 0;
    if (bit) {
      this.value -= x;
      this.length -= x;
    } else this.length = x;
    this.renormalise();
    m.add(bit);
    return bit;
  }

  bits(n: number): number {
    if (n > 19) {
      const low = this.bits(16);
      return low + this.bits(n - 16) * 65536;
    }
    this.length >>>= n;
    const v = Math.floor(this.value / this.length);
    this.value -= this.length * v;
    this.renormalise();
    return v;
  }
}

class IntegerDecoder {
  private readonly sizes = [new SymbolModel(33), new SymbolModel(33)];
  private readonly first = new BitModel();
  private readonly correctors: SymbolModel[] = [];

  constructor(private readonly decoder: Decoder) {}

  next(predicted: number, context: 0 | 1): number {
    return (predicted + this.corrector(this.sizes[context])) | 0;
  }

  private corrector(sizes: SymbolModel): number {
    const k = this.decoder.symbol(sizes);
    if (k === 0) return this.decoder.bit(this.first);
    if (k === 32) return -0x80000000;
    const model = (this.correctors[k] ??= new SymbolModel(1 << Math.min(k, 8)));
    let c = this.decoder.symbol(model);
    if (k > 8) c = c * 2 ** (k - 8) + this.decoder.bits(k - 8);
    return c >= 2 ** (k - 1) ? c + 1 : c - (2 ** k - 1);
  }
}

export interface Chunk {
  points: number;
  offset: number;
  bytes: number;
}

/** Chunk size marker of files with chunks of varying point count (COPC). */
const VARIABLE = 0xffffffff;

/**
 * Chunks from the table at the end of the point data. `table` starts at the position given by the first 8 bytes of the
 * point data, and `start` is where the first chunk begins.
 */
export function parseChunkTable(
  table: Uint8Array,
  chunkSize: number,
  totalPoints: number,
  start: number,
): Chunk[] {
  if (table.length < 8) throw new LidarError('corrupt', 'truncated chunk table');
  const v = new DataView(table.buffer, table.byteOffset, table.byteLength);
  const count = v.getUint32(4, true);
  if (v.getUint32(0, true) !== 0) throw new LidarError('unsupported-format', 'chunk table version');
  if (count === 0) return [];
  if (table.length < 12 || count > 50_000_000) throw new LidarError('corrupt', 'bad chunk table');
  const integers = new IntegerDecoder(new Decoder(table.subarray(8)));
  const chunks: Chunk[] = [];
  let points = 0;
  let bytes = 0;
  let offset = start;
  let left = totalPoints;
  for (let i = 0; i < count; i++) {
    if (chunkSize === VARIABLE) points = integers.next(points, 0);
    else points = Math.min(chunkSize, left);
    bytes = integers.next(bytes, 1);
    if (bytes < 0 || points < 0) throw new LidarError('corrupt', 'bad chunk table');
    chunks.push({ points, offset, bytes });
    offset += bytes;
    left -= points;
  }
  if (left !== 0) throw new LidarError('corrupt', 'chunk table does not match the point count');
  return chunks;
}
