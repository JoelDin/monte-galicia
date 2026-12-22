import type { GridShape } from './raster';

/** Lower quartile of the shore (m) under which a patch of zeros is taken as sea. */
const SHORE = 3;

/**
 * Both elevation services write exactly 0 where they have no data, sea included. A patch of zeros whose edge is close
 * to sea level is the sea (or an estuary) and keeps its 0; any other patch is a hole and becomes NaN.
 * A grid with nothing but zeros gives no clue, so it is all NaN. Works in place and returns the share with data.
 */
export function resolveZeros(
  data: Float32Array,
  { width, height }: Pick<GridShape, 'width' | 'height'>,
): number {
  const seen = new Uint8Array(data.length);
  let valid = 0;
  for (let start = 0; start < data.length; start++) {
    if (data[start] !== 0) {
      if (!Number.isNaN(data[start])) valid++;
      continue;
    }
    if (seen[start]) continue;
    const patch = [start];
    const shore: number[] = [];
    seen[start] = 1;
    for (let k = 0; k < patch.length; k++) {
      const i = patch[k];
      const c = i % width;
      const near = [c > 0 ? i - 1 : -1, c < width - 1 ? i + 1 : -1, i - width, i + width];
      for (const j of near) {
        if (j < 0 || j >= width * height || seen[j]) continue;
        if (data[j] === 0) {
          seen[j] = 1;
          patch.push(j);
        } else if (!Number.isNaN(data[j])) shore.push(data[j]);
      }
    }
    shore.sort((a, b) => a - b);
    const sea = shore.length > 0 && shore[Math.floor(shore.length / 4)] < SHORE;
    if (sea) valid += patch.length;
    else for (const i of patch) data[i] = NaN;
  }
  return valid / data.length;
}
