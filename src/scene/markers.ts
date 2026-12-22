import {
  CanvasTexture,
  Group,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  Vector3,
  type PerspectiveCamera,
} from 'three';
import { SCENE_COLORS } from './palette';

export type MarkerKind = 'access' | 'central';

const WIDTH = 128;
const HEIGHT = 208;
/** Height of the pin on screen, CSS pixels. */
const PIN_PIXELS = 58;

/** Pin with a stem; the tip is the bottom centre of the image. Shape and colour tell the kinds apart. */
function drawPin(kind: MarkerKind): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const c = canvas.getContext('2d');
  if (!c) return canvas;
  const cx = WIDTH / 2;
  const cy = 60;
  c.lineCap = 'round';
  const stem = (width: number, color: string) => {
    c.strokeStyle = color;
    c.lineWidth = width;
    c.beginPath();
    c.moveTo(cx, cy);
    c.lineTo(cx, HEIGHT - 8);
    c.stroke();
  };
  stem(14, 'rgba(255,255,255,0.95)');
  stem(7, SCENE_COLORS.centralPin);
  const head = (path: () => void, fill: string) => {
    c.beginPath();
    path();
    c.fillStyle = fill;
    c.strokeStyle = SCENE_COLORS.pinFace;
    c.lineWidth = 9;
    c.lineJoin = 'round';
    c.shadowColor = 'rgba(0,0,0,0.35)';
    c.shadowBlur = 8;
    c.stroke();
    c.shadowBlur = 0;
    c.fill();
  };
  if (kind === 'access') {
    head(() => c.roundRect(cx - 42, cy - 42, 84, 84, 20), SCENE_COLORS.accessPin);
    // Arrow entering the plot.
    c.strokeStyle = SCENE_COLORS.pinFace;
    c.lineWidth = 11;
    c.beginPath();
    c.moveTo(cx - 24, cy);
    c.lineTo(cx + 22, cy);
    c.moveTo(cx + 3, cy - 20);
    c.lineTo(cx + 23, cy);
    c.lineTo(cx + 3, cy + 20);
    c.stroke();
  } else {
    head(() => c.arc(cx, cy, 44, 0, Math.PI * 2), SCENE_COLORS.centralPin);
    c.fillStyle = SCENE_COLORS.centralFace;
    c.beginPath();
    c.arc(cx, cy, 17, 0, Math.PI * 2);
    c.fill();
  }
  return canvas;
}

/** Pins of constant size on screen, always facing the camera. */
export class Markers {
  readonly group = new Group();
  private readonly sprites: Record<MarkerKind, Sprite>;
  private readonly ground: Record<MarkerKind, Vector3 | null> = { access: null, central: null };
  private readonly view = new Vector3();

  constructor() {
    const make = (kind: MarkerKind) => {
      const map = new CanvasTexture(drawPin(kind));
      map.colorSpace = SRGBColorSpace;
      const sprite = new Sprite(new SpriteMaterial({ map, depthTest: false, depthWrite: false, fog: false }));
      sprite.center.set(0.5, 8 / HEIGHT);
      sprite.renderOrder = kind === 'access' ? 21 : 20;
      sprite.visible = false;
      this.group.add(sprite);
      return sprite;
    };
    this.sprites = { access: make('access'), central: make('central') };
  }

  /** `p` is relative to the origin and not exaggerated; null hides the marker. */
  set(kind: MarkerKind, p: Vector3 | null): void {
    this.ground[kind] = p;
    this.sprites[kind].visible = p !== null;
  }

  update(camera: PerspectiveCamera, viewportHeight: number, exaggeration: number): void {
    const pixel = (2 * Math.tan((camera.fov * Math.PI) / 360)) / viewportHeight;
    for (const kind of ['access', 'central'] as const) {
      const p = this.ground[kind];
      if (!p) continue;
      const s = this.sprites[kind];
      s.position.set(p.x, p.y * exaggeration, p.z);
      const depth = Math.max(0.5, -this.view.copy(s.position).applyMatrix4(camera.matrixWorldInverse).z);
      const height = PIN_PIXELS * pixel * depth;
      s.scale.set((height * WIDTH) / HEIGHT, height, 1);
    }
  }

  dispose(): void {
    for (const s of Object.values(this.sprites)) {
      s.material.map?.dispose();
      s.material.dispose();
    }
    this.group.removeFromParent();
  }
}
