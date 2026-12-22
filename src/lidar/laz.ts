import type { LazPerf } from 'laz-perf';
import { LidarError } from '../domain/errors';
import { parseChunkTable, type Chunk } from './chunktable';
import type { LasHeader } from './las';

/** Point formats that laz-perf can decompress. */
const SUPPORTED = new Set([0, 1, 2, 3, 6, 7, 8]);
/** Compressed bytes read from disk at a time. */
const BATCH = 4 << 20;
/** Points decompressed before handing them over. */
const BLOCK = 8192;

async function bytesOf(blob: Blob, from: number, to: number): Promise<Uint8Array> {
  return new Uint8Array(await blob.slice(from, to).arrayBuffer());
}

async function chunksOf(blob: Blob, header: LasHeader): Promise<Chunk[]> {
  const info = header.laszip;
  if (!info || info.length < 16) throw new LidarError('corrupt', 'missing LASzip record');
  const v = new DataView(info.buffer, info.byteOffset, info.byteLength);
  const compressor = v.getUint16(0, true);
  if (compressor !== 2 && compressor !== 3) throw new LidarError('unsupported-format', 'LAZ without chunks');
  const pointer = async (at: number) => {
    const b = await bytesOf(blob, at, at + 8);
    if (b.length < 8) throw new LidarError('corrupt', 'truncated LAZ');
    return Number(new DataView(b.buffer).getBigInt64(0, true));
  };
  let table = await pointer(header.pointOffset);
  // Written by a program that could not seek back: the position is at the end of the file.
  if (table <= 0) table = await pointer(blob.size - 8);
  if (table < header.pointOffset + 8 || table >= blob.size) throw new LidarError('corrupt', 'truncated LAZ');
  const bytes = await bytesOf(blob, table, Math.min(blob.size, table + (16 << 20)));
  return parseChunkTable(bytes, v.getUint32(12, true), header.count, header.pointOffset + 8);
}

/**
 * Decompresses a LAZ chunk by chunk, so neither the file nor the points are ever whole in memory. `visit` receives
 * blocks of plain LAS records that are only valid during the call.
 */
export async function readLaz(
  blob: Blob,
  header: LasHeader,
  laz: LazPerf,
  visit: (records: Uint8Array) => void,
  onProgress: (fraction: number) => void,
): Promise<void> {
  if (!SUPPORTED.has(header.format)) {
    throw new LidarError('unsupported-format', `compressed point format ${header.format}`);
  }
  const chunks = await chunksOf(blob, header);
  const size = header.recordLength;
  const output = laz._malloc(BLOCK * size);
  let input = 0;
  let capacity = 0;
  try {
    for (let i = 0; i < chunks.length;) {
      let last = i + 1;
      const from = chunks[i].offset;
      while (last < chunks.length && chunks[last].offset + chunks[last].bytes - from <= BATCH) last++;
      const to = chunks[last - 1].offset + chunks[last - 1].bytes;
      const bytes = await bytesOf(blob, from, to);
      if (bytes.length < to - from) throw new LidarError('corrupt', 'truncated LAZ');
      if (bytes.length > capacity) {
        if (input) laz._free(input);
        capacity = bytes.length;
        input = laz._malloc(capacity);
      }
      laz.HEAPU8.set(bytes, input);
      for (; i < last; i++) {
        const decoder = new laz.ChunkDecoder();
        try {
          decoder.open(header.format, size, input + chunks[i].offset - from);
          for (let left = chunks[i].points; left > 0;) {
            const n = Math.min(BLOCK, left);
            for (let k = 0; k < n; k++) decoder.getPoint(output + k * size);
            // The heap view changes when the WASM memory grows, so it is taken again each time.
            visit(laz.HEAPU8.subarray(output, output + n * size));
            left -= n;
          }
        } finally {
          decoder.delete();
        }
      }
      onProgress(i / chunks.length);
    }
  } finally {
    laz._free(output);
    if (input) laz._free(input);
  }
}
