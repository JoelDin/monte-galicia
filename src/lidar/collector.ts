import type { RawPoint } from './las';

const GROUND = 2;
/** Ground keeps at least this share of the thinned cloud, if there are enough points. */
const GROUND_SHARE = 0.25;

/** Repeatable pseudo-random integer in [0, n). */
function pick(seed: number, n: number): number {
  let h = Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) % n;
}

/**
 * Keeps an even sample of a stream of points of unknown length. It stores up to twice the target; when full, it drops
 * one of each pair and from then on keeps one of each 2, 4, 8... The one kept in each group is picked at random (with a
 * fixed seed): returns are stored in cycles (first, last, first...), and a constant step could miss all of a kind.
 */
export class PointCollector {
  /** Points offered, before thinning. */
  total = 0;
  /** Points offered of each class: the sample has more ground than the file. */
  readonly classCounts = new Uint32Array(256);
  private stored = 0;
  private stride = 1;
  private readonly cap: number;
  private capacity: number;
  private positions: Float32Array;
  private classes: Uint8Array;
  /** 16-bit colour: whether the file really uses 16 bits is only known at the end. */
  private rgb: Uint16Array;
  private files: Uint8Array;

  constructor(
    private readonly origin: readonly [number, number, number],
    private readonly maxPoints: number,
  ) {
    this.cap = Math.max(2, 2 * maxPoints);
    this.capacity = Math.min(this.cap, 1 << 18);
    this.positions = new Float32Array(3 * this.capacity);
    this.classes = new Uint8Array(this.capacity);
    this.rgb = new Uint16Array(3 * this.capacity);
    this.files = new Uint8Array(this.capacity);
  }

  add(x: number, y: number, p: RawPoint, file: number): void {
    const at = this.total++;
    this.classCounts[p.class]++;
    if (!this.selected(at)) return;
    if (this.stored === this.capacity) {
      if (this.capacity < this.cap) this.grow();
      else {
        this.halve();
        if (!this.selected(at)) return;
      }
    }
    const i = this.stored++;
    this.positions[3 * i] = x - this.origin[0];
    this.positions[3 * i + 1] = y - this.origin[1];
    this.positions[3 * i + 2] = p.z - this.origin[2];
    this.classes[i] = p.class;
    this.rgb[3 * i] = p.r;
    this.rgb[3 * i + 1] = p.g;
    this.rgb[3 * i + 2] = p.b;
    this.files[i] = file;
  }

  /** `depth[file]`: bits per channel of that file (8 or 16), or 0 if it has no colour. */
  finish(depth: number[]): { positions: Float32Array; classes: Uint8Array; colors: Uint8Array | null } {
    const keep = this.select();
    const n = keep.length;
    const positions = new Float32Array(3 * n);
    const classes = new Uint8Array(n);
    let coloured = n > 0;
    for (let i = 0; i < n && coloured; i++) coloured = depth[this.files[keep[i]]] > 0;
    const colors = coloured ? new Uint8Array(3 * n) : null;
    for (let i = 0; i < n; i++) {
      const j = keep[i];
      classes[i] = this.classes[j];
      const shift = depth[this.files[j]] === 16 ? 8 : 0;
      for (let k = 0; k < 3; k++) {
        positions[3 * i + k] = this.positions[3 * j + k];
        if (colors) colors[3 * i + k] = this.rgb[3 * j + k] >> shift;
      }
    }
    return { positions, classes, colors };
  }

  private select(): Uint32Array {
    const n = this.stored;
    if (n <= this.maxPoints) return Uint32Array.from({ length: n }, (_, i) => i);
    let ground = 0;
    for (let i = 0; i < n; i++) if (this.classes[i] === GROUND) ground++;
    const rest = n - ground;
    let groundQuota = Math.max(
      Math.round((this.maxPoints * ground) / n),
      Math.min(ground, Math.floor(this.maxPoints * GROUND_SHARE)),
    );
    const restQuota = Math.min(rest, this.maxPoints - groundQuota);
    groundQuota = Math.min(ground, this.maxPoints - restQuota);
    const out = new Uint32Array(groundQuota + restQuota);
    const seen = [0, 0];
    const quota = [restQuota, groundQuota];
    const size = [rest, ground];
    let k = 0;
    for (let i = 0; i < n; i++) {
      const s = this.classes[i] === GROUND ? 1 : 0;
      const at = seen[s]++;
      // Even spacing: takes the point whenever the running quota reaches the next integer.
      if (Math.floor(((at + 1) * quota[s]) / size[s]) > Math.floor((at * quota[s]) / size[s])) out[k++] = i;
    }
    return out.subarray(0, k);
  }

  private grow(): void {
    this.capacity = Math.min(this.cap, this.capacity * 2);
    const bigger = <T extends Float32Array | Uint8Array | Uint16Array>(next: T, old: T): T => {
      next.set(old);
      return next;
    };
    this.positions = bigger(new Float32Array(3 * this.capacity), this.positions);
    this.classes = bigger(new Uint8Array(this.capacity), this.classes);
    this.rgb = bigger(new Uint16Array(3 * this.capacity), this.rgb);
    this.files = bigger(new Uint8Array(this.capacity), this.files);
  }

  private selected(at: number): boolean {
    if (this.stride === 1) return true;
    return at % this.stride === pick(Math.floor(at / this.stride), this.stride);
  }

  private halve(): void {
    const n = Math.floor(this.stored / 2);
    for (let i = 0; i < n; i++) {
      const j = 2 * i + pick(i + this.stride * 7919, 2);
      this.positions.copyWithin(3 * i, 3 * j, 3 * j + 3);
      this.rgb.copyWithin(3 * i, 3 * j, 3 * j + 3);
      this.classes[i] = this.classes[j];
      this.files[i] = this.files[j];
    }
    this.stored = n;
    this.stride *= 2;
  }
}
