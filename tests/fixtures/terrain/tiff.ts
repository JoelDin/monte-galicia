/** Minimal uncompressed GeoTIFF, written by hand so the tests do not depend on the library under test. */
export function buildTiff(o: {
  data: Float32Array | Int16Array;
  width: number;
  height: number;
  west: number;
  north: number;
  cell: number;
  epsg: number | null;
  noData?: string;
}): ArrayBuffer {
  const float = o.data instanceof Float32Array;
  const tags: [tag: number, type: number, values: number[] | string][] = [
    [256, 3, [o.width]],
    [257, 3, [o.height]],
    [258, 3, [float ? 32 : 16]],
    [259, 3, [1]],
    [262, 3, [1]],
    [273, 4, [0]],
    [277, 3, [1]],
    [278, 3, [o.height]],
    [279, 4, [o.data.byteLength]],
    [339, 3, [float ? 3 : 2]],
    [33550, 12, [o.cell, o.cell, 0]],
    [33922, 12, [0, 0, 0, o.west, o.north, 0]],
  ];
  const keys = [1, 1, 0, 2, 1024, 0, 1, 1, 1025, 0, 1, 1];
  if (o.epsg) {
    keys[3] = 3;
    keys.push(3072, 0, 1, o.epsg);
  }
  tags.push([34735, 3, keys]);
  if (o.noData) tags.push([42113, 2, `${o.noData}\0`]);

  const size: Record<number, number> = { 2: 1, 3: 2, 4: 4, 12: 8 };
  const directory = 8 + 2 + tags.length * 12 + 4;
  const extra = tags.reduce((s, [, type, v]) => s + v.length * size[type], 0);
  const start = Math.ceil((directory + extra) / 4) * 4;
  const out = new ArrayBuffer(start + o.data.byteLength);
  const v = new DataView(out);
  v.setUint16(0, 0x4949, true);
  v.setUint16(2, 42, true);
  v.setUint32(4, 8, true);
  v.setUint16(8, tags.length, true);
  let heap = directory;
  tags.forEach(([tag, type, values], i) => {
    const at = 10 + i * 12;
    v.setUint16(at, tag, true);
    v.setUint16(at + 2, type, true);
    v.setUint32(at + 4, values.length, true);
    const bytes = values.length * size[type];
    let to = at + 8;
    if (bytes > 4) {
      v.setUint32(to, heap, true);
      to = heap;
      heap += bytes;
    }
    for (let k = 0; k < values.length; k++) {
      const p = to + k * size[type];
      if (typeof values === 'string') v.setUint8(p, values.charCodeAt(k));
      else if (type === 3) v.setUint16(p, values[k], true);
      else if (type === 4) v.setUint32(p, tag === 273 ? start : values[k], true);
      else v.setFloat64(p, values[k], true);
    }
  });
  new Uint8Array(out, start).set(new Uint8Array(o.data.buffer, o.data.byteOffset, o.data.byteLength));
  return out;
}
