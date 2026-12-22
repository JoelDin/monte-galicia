import type { XY } from '../domain/types';
import { toLonLat } from '../lib/crs';

const RAD = Math.PI / 180;
const CENTRAL_MERIDIAN = -9;

const normalize = (degrees: number): number => ((degrees % 360) + 360) % 360;

/**
 * Meridian convergence of UTM 29N, degrees: angle from true north to grid north, positive clockwise
 * (east of 9° W). About +1.0° in Xove and up to 1.6° in eastern Galicia. Spherical formula: the
 * neglected ellipsoidal term is under 0.001° in the zone.
 */
export function gridConvergence(p: XY): number {
  const [lon, lat] = toLonLat(p);
  return Math.atan(Math.tan((lon - CENTRAL_MERIDIAN) * RAD) * Math.sin(lat * RAD)) / RAD;
}

/** Bearing from `a` to `b`, degrees clockwise from true (geographic) north, not from the UTM grid. */
export function trueBearing(a: XY, b: XY): number {
  const grid = Math.atan2(b[0] - a[0], b[1] - a[1]) / RAD;
  return normalize(grid + gridConvergence(a));
}
