/**
 * Colours by ASPRS class. Vegetation goes from light to dark with height and the hues that are
 * confused with red-green colour blindness always differ in lightness.
 */
export const CLASS_COLORS: Record<number, string> = {
  0: '#9aa0a6',
  1: '#c3c7cb',
  2: '#a9743f',
  3: '#dcea9a',
  4: '#7cc47f',
  5: '#17705c',
  6: '#e2600f',
  7: '#e0218a',
  8: '#c79a6b',
  9: '#2f7fd6',
  10: '#5b4636',
  11: '#54585d',
  12: '#9484cf',
  17: '#f0b000',
  18: '#e0218a',
};
/** Classes without an entry in CLASS_COLORS. */
export const OTHER_CLASS_COLOR = '#85898e';

/** Height above ground in metres and its colour, dark to light (viridis). */
export const HEIGHT_RAMP: [number, string][] = [
  [0, '#440154'],
  [2, '#46327e'],
  [5, '#365c8d'],
  [10, '#277f8e'],
  [15, '#1fa187'],
  [20, '#4ac16d'],
  [30, '#a0da39'],
  [40, '#fde725'],
];
/** Points whose height above ground is unknown. */
export const UNKNOWN_HEIGHT_COLOR = '#9aa0a6';

/** Terrain tint from the lowest to the highest elevation when there is no orthophoto. */
export const HYPSOMETRIC = ['#8fa58a', '#b3bd97', '#d6cfa9', '#d8bd93', '#efe9dd'] as const;

export const SCENE_COLORS = {
  studioTop: '#f1f3f2',
  studioHorizon: '#e3e7e5',
  studioBottom: '#c9cfcc',
  skyTop: '#6fa3cf',
  skyHorizon: '#dbe6ea',
  skyBottom: '#c3ccc4',
  layerLight: '#dadfdc',
  layerDark: '#c0c8c4',
  layerLine: '#74807b',
  plinth: '#17362b',
  lineCasing: '#1c211a',
  accessPin: '#a23b72',
  centralPin: '#1c211a',
  pinFace: '#ffffff',
  centralFace: '#ffd400',
} as const;

export function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Linear interpolation in the ramp, clamped at both ends. */
export function rampColor(
  ramp: readonly (readonly [number, string])[],
  value: number,
): [number, number, number] {
  const first = ramp[0];
  const last = ramp[ramp.length - 1];
  if (value <= first[0]) return hexToRgb(first[1]);
  if (value >= last[0]) return hexToRgb(last[1]);
  const i = ramp.findIndex(([v]) => v > value);
  const [v0, c0] = ramp[i - 1];
  const [v1, c1] = ramp[i];
  const t = (value - v0) / (v1 - v0);
  const a = hexToRgb(c0);
  const b = hexToRgb(c1);
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}
