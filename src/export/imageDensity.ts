/** Writes the pixels per inch in a PNG or JPEG, so that it prints at the scale it declares. */

let table: Uint32Array | null = null;

function crc32(bytes: Uint8Array): number {
  table ??= Uint32Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c;
  });
  let crc = 0xffffffff;
  for (const b of bytes) crc = table[(crc ^ b) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

/** `pHYs` chunk: pixels per metre on both axes. */
function densityChunk(dpi: number): Uint8Array<ArrayBuffer> {
  const chunk = new Uint8Array(21);
  const view = new DataView(chunk.buffer);
  const perMetre = Math.round(dpi / 0.0254);
  view.setUint32(0, 9);
  chunk.set([0x70, 0x48, 0x59, 0x73], 4);
  view.setUint32(8, perMetre);
  view.setUint32(12, perMetre);
  chunk[16] = 1;
  view.setUint32(17, crc32(chunk.subarray(4, 17)));
  return chunk;
}

/** Signature and IHDR, which is always the first chunk and always this long. */
const PNG_HEAD = 33;

export async function withDensity(blob: Blob, dpi: number): Promise<Blob> {
  const { type } = blob;
  if (type === 'image/png') {
    return new Blob([blob.slice(0, PNG_HEAD), densityChunk(dpi), blob.slice(PNG_HEAD)], { type });
  }
  const head = new Uint8Array(await blob.slice(0, 18).arrayBuffer());
  const isJfif = String.fromCharCode(...head.subarray(6, 10)) === 'JFIF';
  if (type !== 'image/jpeg' || !isJfif) return blob;
  const view = new DataView(head.buffer);
  view.setUint8(13, 1); // Dots per inch
  view.setUint16(14, Math.round(dpi));
  view.setUint16(16, Math.round(dpi));
  return new Blob([head, blob.slice(18)], { type });
}
