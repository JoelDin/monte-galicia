import { MathUtils, type PerspectiveCamera } from 'three';

const EYE_HEIGHT = 1.7;
/** Metres per second. */
const WALK_SPEED = 4;
const RUN_SPEED = 14;
const TURN_SPEED = 1.6;
const MAX_PITCH = 1.35;

/** Scene height of the ground at local x, z (exaggeration included); NaN where one cannot walk. */
export type Ground = (x: number, z: number) => number;

const MOVE_KEYS: Record<string, readonly [forward: number, strafe: number, turn: number]> = {
  KeyW: [1, 0, 0],
  ArrowUp: [1, 0, 0],
  KeyS: [-1, 0, 0],
  ArrowDown: [-1, 0, 0],
  KeyA: [0, -1, 0],
  KeyD: [0, 1, 0],
  ArrowLeft: [0, 0, -1],
  ArrowRight: [0, 0, 1],
  KeyQ: [0, 0, -1],
  KeyE: [0, 0, 1],
};

function isTyping(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement && target.closest('input, textarea, select, [contenteditable]') !== null
  );
}

/** First person movement: drag to look, WASD or arrows to move (Shift runs), plus an external joystick. */
export class WalkControls {
  x = 0;
  z = 0;
  /** Radians clockwise from north. */
  heading = 0;
  pitch = 0;
  private eyeY = NaN;
  private enabled = false;
  private forward = 0;
  private strafe = 0;
  private readonly keys = new Set<string>();
  private running = false;
  private pointer: { id: number; x: number; y: number } | null = null;

  constructor(
    private readonly element: HTMLElement,
    private readonly ground: Ground,
    private readonly invalidate: () => void,
  ) {}

  enable(on: boolean): void {
    if (on === this.enabled) return;
    this.enabled = on;
    const { element: e } = this;
    if (on) {
      e.addEventListener('pointerdown', this.onDown);
      e.addEventListener('pointermove', this.onMove);
      e.addEventListener('pointerup', this.onUp);
      e.addEventListener('pointercancel', this.onUp);
      window.addEventListener('keydown', this.onKey);
      window.addEventListener('keyup', this.onKey);
      window.addEventListener('blur', this.release);
    } else {
      e.removeEventListener('pointerdown', this.onDown);
      e.removeEventListener('pointermove', this.onMove);
      e.removeEventListener('pointerup', this.onUp);
      e.removeEventListener('pointercancel', this.onUp);
      window.removeEventListener('keydown', this.onKey);
      window.removeEventListener('keyup', this.onKey);
      window.removeEventListener('blur', this.release);
      this.release();
      this.setInput(0, 0);
    }
  }

  setInput(forward: number, strafe: number): void {
    this.forward = MathUtils.clamp(forward, -1, 1) || 0;
    this.strafe = MathUtils.clamp(strafe, -1, 1) || 0;
    this.invalidate();
  }

  /** Stands at x, z looking towards another point. */
  place(x: number, z: number, lookX: number, lookZ: number): void {
    this.x = x;
    this.z = z;
    if (Math.hypot(lookX - x, lookZ - z) > 0.5) this.heading = Math.atan2(lookX - x, z - lookZ);
    this.pitch = -0.05;
    this.settle();
  }

  /** Puts the eyes at their height at once, e.g. after the terrain changes. */
  settle(): void {
    this.eyeY = this.ground(this.x, this.z) + EYE_HEIGHT;
  }

  /** Advances the simulation. Returns true while something is still moving. */
  update(dt: number): boolean {
    let forward = this.forward;
    let strafe = this.strafe;
    let turn = 0;
    for (const k of this.keys) {
      const [f, s, t] = MOVE_KEYS[k];
      forward += f;
      strafe += s;
      turn += t;
    }
    this.heading += turn * TURN_SPEED * dt;
    const amount = Math.hypot(forward, strafe);
    if (amount > 0.02) {
      const speed = ((this.running ? RUN_SPEED : WALK_SPEED) * dt) / Math.max(1, amount);
      const sin = Math.sin(this.heading);
      const cos = Math.cos(this.heading);
      this.moveBy((forward * sin + strafe * cos) * speed, (-forward * cos + strafe * sin) * speed);
    }
    const goal = this.ground(this.x, this.z) + EYE_HEIGHT;
    if (Number.isNaN(goal)) return turn !== 0;
    if (Number.isNaN(this.eyeY)) this.eyeY = goal;
    // Smooths the facets of the terrain without ever going below 1 m over the ground.
    this.eyeY = Math.max(goal - 0.7, this.eyeY + (goal - this.eyeY) * (1 - Math.exp(-10 * dt)));
    const settled = Math.abs(goal - this.eyeY) < 0.005;
    if (settled) this.eyeY = goal;
    return amount > 0.02 || turn !== 0 || !settled;
  }

  apply(camera: PerspectiveCamera): void {
    camera.position.set(this.x, this.eyeY, this.z);
    camera.rotation.set(this.pitch, -this.heading, 0, 'YXZ');
  }

  /** Blocked by the edge of the terrain, sliding along it. */
  private moveBy(dx: number, dz: number): void {
    const steps: [number, number][] = [
      [dx, dz],
      [dx, 0],
      [0, dz],
    ];
    for (const [sx, sz] of steps) {
      if (Number.isNaN(this.ground(this.x + sx, this.z + sz))) continue;
      this.x += sx;
      this.z += sz;
      return;
    }
  }

  private readonly release = () => {
    this.keys.clear();
    this.running = false;
    this.pointer = null;
  };

  private readonly onKey = (e: KeyboardEvent) => {
    this.running = e.shiftKey;
    if (!(e.code in MOVE_KEYS)) return;
    if (e.type === 'keyup') {
      this.keys.delete(e.code);
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target)) return;
    e.preventDefault();
    this.keys.add(e.code);
    this.invalidate();
  };

  private readonly onDown = (e: PointerEvent) => {
    if (this.pointer) return;
    this.pointer = { id: e.pointerId, x: e.clientX, y: e.clientY };
    this.element.setPointerCapture(e.pointerId);
  };

  private readonly onMove = (e: PointerEvent) => {
    const p = this.pointer;
    if (!p || p.id !== e.pointerId) return;
    // The landscape follows the finger, as in street-level imagery.
    const k = 0.0042;
    this.heading -= (e.clientX - p.x) * k;
    this.pitch = MathUtils.clamp(this.pitch + (e.clientY - p.y) * k, -MAX_PITCH, MAX_PITCH);
    p.x = e.clientX;
    p.y = e.clientY;
    this.invalidate();
  };

  private readonly onUp = (e: PointerEvent) => {
    if (this.pointer?.id === e.pointerId) this.pointer = null;
  };
}
