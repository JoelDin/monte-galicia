import { CatmullRomCurve3, Vector3 } from 'three';

const KNOTS = 12;
/** Duration of a lap, whatever the size of the plot. */
const LAP_SECONDS = 48;

export interface FlyoverSubject {
  center: Vector3;
  /** Half the diagonal of the plot. */
  radius: number;
  /** Highest point near the plot, scene units. */
  top: number;
}

/**
 * Closed loop around the plot that swings in over it twice per lap. `ground` returns the scene height
 * (NaN outside the terrain).
 */
export function flyoverPath(s: FlyoverSubject, ground: (x: number, z: number) => number): CatmullRomCurve3 {
  const r = Math.max(60, s.radius);
  const knots: Vector3[] = [];
  for (let k = 0; k < KNOTS; k++) {
    const a = (k / KNOTS) * Math.PI * 2;
    const near = (1 - Math.cos(2 * a)) / 2;
    const reach = r * (1.75 - 0.85 * near);
    const x = s.center.x + Math.sin(a) * reach;
    const z = s.center.z + Math.cos(a) * reach;
    const floor = ground(x, z);
    const base = Number.isNaN(floor) ? s.top : Math.max(floor, (floor + s.top) / 2);
    knots.push(new Vector3(x, base + r * (0.55 + 0.2 * near), z));
  }
  return new CatmullRomCurve3(knots, true, 'centripetal');
}

/** Position along a closed path, advanced at constant speed. */
export class Flyover {
  private u: number;

  constructor(
    private readonly path: CatmullRomCurve3,
    readonly target: Vector3,
    start: Vector3,
  ) {
    // Join the loop at its closest point.
    let best = Infinity;
    this.u = 0;
    for (let i = 0; i < 64; i++) {
      const d = path.getPointAt(i / 64).distanceToSquared(start);
      if (d < best) {
        best = d;
        this.u = i / 64;
      }
    }
  }

  advance(dt: number, out: Vector3): Vector3 {
    this.u = (this.u + dt / LAP_SECONDS) % 1;
    return this.path.getPointAt(this.u, out);
  }
}
