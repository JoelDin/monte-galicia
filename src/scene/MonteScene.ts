import {
  Box3,
  DirectionalLight,
  Fog,
  Group,
  HemisphereLight,
  type Material,
  MathUtils,
  Mesh,
  PerspectiveCamera,
  Points,
  Quaternion,
  Scene,
  Sprite,
  type Texture,
  Vector3,
  WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { BBox, MultiPolygon, PointCloud, TerrainGrid, XY } from '../domain/types';
import { Backdrop } from './backdrop';
import { drapeRings, GHOST_OPACITY, PlotOutline } from './boundary';
import { CloudLayer, type CloudStyle } from './cloud';
import { SceneError } from './errors';
import { Flyover, flyoverPath } from './flyover';
import { frameBox } from './framing';
import { Markers } from './markers';
import { TerrainSurface } from './surface';
import { TerrainBlock, type TerrainTexture } from './terrain';
import { WalkControls } from './walk';

export type { CloudStyle } from './cloud';
export type { TerrainTexture } from './terrain';
export type SceneMode = 'orbit' | 'walk' | 'flyover';

export interface ScenePlot {
  ref14: string;
  geometry: MultiPolygon;
  color: string;
}

export interface SceneCallbacks {
  onError(e: unknown): void;
  /** Direction the camera looks at, degrees clockwise from north. */
  onHeading?(deg: number): void;
  /** The engine changed the mode by itself (the user took control during the flyover). */
  onModeChange?(mode: SceneMode): void;
}

const ORBIT_FOV = 40;
const WALK_FOV = 65;
const BLEND_SECONDS = 1.3;
const MIN_CLEARANCE = 2.5;

/** Lights that leave flat ground at its natural brightness (their sum on it is PI). */
const LIGHT = { ortho: { sun: 1.7, sky: 1.94 }, tint: { sun: 2.75, sky: 1.2 } } as const;

function bboxOf(geometries: readonly MultiPolygon[]): BBox | null {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of geometries.flatMap((g) => g.flat(2))) {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  }
  return x0 <= x1 ? [x0, y0, x1, y1] : null;
}

const overlaps = (a: BBox, b: BBox) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];

/**
 * 3D engine. World axes: x = east, y = up, z = -north, metres relative to `origin`. Exaggeration
 * scales the height above the lowest point of everything that belongs to the landscape.
 */
export class MonteScene {
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(ORBIT_FOV, 1, 0.5, 10_000);
  /** Camera driven by OrbitControls; it keeps the orbit view while walking or flying. */
  private readonly orbitCamera = new PerspectiveCamera(ORBIT_FOV, 1, 0.5, 10_000);
  private readonly controls: OrbitControls;
  private readonly walk: WalkControls;
  private readonly world = new Group();
  private readonly backdrop = new Backdrop();
  private readonly markers = new Markers();
  private readonly fog = new Fog(0xffffff, 1, 10_000);
  private readonly sun = new DirectionalLight(0xfffaf0, 1);
  private readonly sky = new HemisphereLight(0xffffff, 0xe4e0d6, 1);
  private readonly resizeObserver: ResizeObserver;
  private readonly reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)');

  private grid: TerrainGrid | null = null;
  private surface: TerrainSurface | null = null;
  private texture: TerrainTexture | null = null;
  private block: TerrainBlock | null = null;
  private plots: ScenePlot[] = [];
  private focus: BBox | null = null;
  private readonly vertices = new Map<string, Float32Array>();
  private outlines: PlotOutline[] = [];
  private access: { point: XY; central: XY } | null = null;
  private cloud: PointCloud | null = null;
  private cloudLayer: CloudLayer | null = null;
  private cloudStyle: CloudStyle = { mode: 'class', visible: true, size: 0.5, hiddenClasses: [] };
  private originValue: readonly [number, number, number] = [0, 0, 0];
  private exaggeration = 1;
  private mode: SceneMode = 'orbit';
  private flyover: Flyover | null = null;
  /** The camera has been placed for the current focus. */
  private framed = false;
  private blend: { position: Vector3; quaternion: Quaternion; fov: number; sky: number; t: number } | null =
    null;
  private skyAmount = 0;

  private raf = 0;
  private lastFrame = 0;
  private moving = false;
  private frameTime = 16;
  private detail = 1;
  private lastHeading = NaN;
  private lost = false;
  private disposed = false;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly callbacks: SceneCallbacks,
  ) {
    const context = canvas.getContext('webgl2', {
      alpha: false,
      antialias: true,
      depth: true,
      stencil: true,
      powerPreference: 'high-performance',
    });
    if (!context) throw new SceneError('no-webgl');
    // A canvas reused after dispose() (React strict mode mounts twice) keeps the state of its context.
    context.pixelStorei(context.UNPACK_FLIP_Y_WEBGL, false);
    context.pixelStorei(context.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    try {
      this.renderer = new WebGLRenderer({ canvas, context, antialias: true, stencil: true });
    } catch (e) {
      throw new SceneError('no-webgl', String(e));
    }
    this.renderer.resetState();
    this.renderer.autoClear = false;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

    // Cartographic hillshade: sun from the north-west, 45 degrees high.
    this.sun.position.set(-1, Math.SQRT2, -1);
    this.scene.fog = this.fog;
    this.scene.add(this.backdrop.mesh, this.sun, this.sky, this.world, this.markers.group);

    this.controls = new OrbitControls(this.orbitCamera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.09;
    this.controls.zoomToCursor = true;
    this.controls.screenSpacePanning = false;
    this.controls.minDistance = 6;
    this.controls.maxPolarAngle = MathUtils.degToRad(87);
    this.controls.listenToKeyEvents(canvas);
    this.controls.addEventListener('change', this.invalidate);
    this.controls.addEventListener('start', this.anchorTarget);
    this.walk = new WalkControls(canvas, this.groundY, this.invalidate);

    canvas.addEventListener('webglcontextlost', this.onLost);
    canvas.addEventListener('webglcontextrestored', this.onRestored);
    // Captured, so OrbitControls is already enabled when the same event reaches it.
    canvas.addEventListener('pointerdown', this.onTakeControl, { capture: true });
    canvas.addEventListener('wheel', this.onTakeControl, { capture: true, passive: true });
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(canvas);
    this.resize();
  }

  /** EPSG:25829 easting and northing plus the lowest elevation of the terrain. */
  get origin(): readonly [number, number, number] {
    return this.originValue;
  }

  /** Largest texture side this device accepts: upper limit for `loadOrthophoto`. */
  get maxTextureSize(): number {
    return this.renderer.capabilities.maxTextureSize;
  }

  setTerrain(grid: TerrainGrid, texture: TerrainTexture | null): void {
    this.texture = texture;
    if (grid === this.grid && this.block) {
      this.applyTexture();
      this.invalidate();
      return;
    }
    this.grid = grid;
    this.buildTerrain();
  }

  setPlots(plots: ScenePlot[], focus?: MultiPolygon): void {
    this.plots = plots;
    const next = bboxOf(focus ? [focus] : plots.map((p) => p.geometry));
    const moved = String(next) !== String(this.focus);
    this.focus = next;
    if (moved) this.framed = false;
    // Large terrains keep full detail only around the focus.
    if (
      moved &&
      this.grid &&
      this.surface &&
      this.surface.cols.length * this.surface.rows.length < this.grid.data.length
    )
      this.buildTerrain();
    else {
      this.buildOutlines();
      this.frameIfNeeded();
    }
    this.invalidate();
  }

  setAccess(a: { point: XY; central: XY } | null): void {
    this.access = a;
    this.placeMarkers();
    this.invalidate();
  }

  setPointCloud(cloud: PointCloud | null): void {
    if (cloud === this.cloud) return;
    this.cloud = cloud;
    this.cloudLayer?.dispose();
    this.cloudLayer = null;
    this.detail = 1;
    if (cloud && cloud.count > 0) {
      this.cloudLayer = new CloudLayer(cloud);
      this.cloudLayer.setStyle(this.cloudStyle);
      this.world.add(this.cloudLayer.points);
      this.placeCloud();
      this.updateViewport();
    }
    this.invalidate();
  }

  setCloudStyle(s: CloudStyle): void {
    this.cloudStyle = s;
    this.cloudLayer?.setStyle(s);
    this.invalidate();
  }

  setExaggeration(f: number): void {
    const next = MathUtils.clamp(f, 1, 5);
    if (!Number.isFinite(next) || next === this.exaggeration) return;
    const target = this.controls.target;
    const lift = target.y * (next / this.exaggeration) - target.y;
    this.exaggeration = next;
    this.world.scale.y = next;
    this.block?.setExaggeration(next);
    target.y += lift;
    this.orbitCamera.position.y += lift;
    this.walk.settle();
    if (this.mode === 'flyover') this.startFlyover();
    this.invalidate();
  }

  setMode(m: SceneMode): void {
    if (m === this.mode) return;
    this.startBlend();
    this.mode = m;
    this.controls.enabled = m === 'orbit';
    this.walk.enable(m === 'walk');
    this.flyover = null;
    if (m === 'walk') this.placeWalker();
    if (m === 'flyover') this.startFlyover();
    this.invalidate();
  }

  setWalkInput(forward: number, strafe: number): void {
    this.walk.setInput(forward, strafe);
  }

  /** Orbit: whole plot in view. Walk: back to the starting point. */
  resetView(): void {
    this.startBlend();
    if (this.mode === 'walk') this.placeWalker();
    else this.frame();
    this.invalidate();
  }

  elevationAt(p: XY): number {
    return this.surface?.elevationAt(p) ?? NaN;
  }

  boundaryVertices(ref14: string): Float32Array {
    return this.vertices.get(ref14)?.slice() ?? new Float32Array();
  }

  screenshot(): Promise<Blob> {
    if (this.lost) return Promise.reject(new SceneError('context-lost'));
    // toBlob must run in the same task as the render: the drawing buffer is not preserved.
    this.cloudLayer?.setDetail(1);
    this.draw();
    return new Promise((resolve, reject) => {
      this.canvas.toBlob((b) => (b ? resolve(b) : reject(new SceneError('context-lost'))), 'image/png');
    });
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.resizeObserver.disconnect();
    this.canvas.removeEventListener('webglcontextlost', this.onLost);
    this.canvas.removeEventListener('webglcontextrestored', this.onRestored);
    this.canvas.removeEventListener('pointerdown', this.onTakeControl, { capture: true });
    this.canvas.removeEventListener('wheel', this.onTakeControl, { capture: true });
    this.walk.enable(false);
    this.controls.removeEventListener('change', this.invalidate);
    this.controls.removeEventListener('start', this.anchorTarget);
    this.controls.dispose();
    this.outlines.forEach((o) => o.dispose());
    this.cloudLayer?.dispose();
    this.markers.dispose();
    this.disposeBlock();
    this.backdrop.dispose();
    this.renderer.dispose();
    this.grid = this.surface = this.cloud = this.texture = null;
    this.vertices.clear();
  }

  /* ---------- Content ---------- */

  private buildTerrain(): void {
    const { grid } = this;
    if (!grid) return;
    this.disposeBlock();
    const surface = new TerrainSurface(grid, { focus: this.focus });
    if (surface.empty) {
      this.surface = null;
      this.buildOutlines();
      this.placeMarkers();
      this.invalidate();
      return;
    }
    this.surface = surface;
    const [x0, y0, x1, y1] = surface.bbox;
    const previous = this.originValue;
    this.originValue = [Math.round((x0 + x1) / 2), Math.round((y0 + y1) / 2), surface.min];
    this.block = new TerrainBlock(surface, this.originValue);
    this.block.setExaggeration(this.exaggeration);
    this.world.add(this.block.scaled);
    this.scene.add(this.block.shadow);
    this.applyTexture();
    this.shiftOrigin(previous);

    const size = Math.hypot(x1 - x0, y1 - y0);
    this.controls.maxDistance = size * 2.2 + 200;
    this.placeCloud();
    this.buildOutlines();
    this.placeMarkers();
    this.frameIfNeeded();
    this.walk.settle();
    if (this.mode === 'flyover') this.startFlyover();
    this.invalidate();
  }

  /** Keeps the cameras over the same place when a new terrain moves the origin. */
  private shiftOrigin(previous: readonly [number, number, number]): void {
    const [ox, oy, oz] = this.originValue;
    const d = new Vector3(previous[0] - ox, (previous[2] - oz) * this.exaggeration, oy - previous[1]);
    const target = this.controls.target;
    target.add(d);
    this.orbitCamera.position.add(d);
    this.walk.x += d.x;
    this.walk.z += d.z;
    this.blend?.position.add(d);
    const { bbox } = this.surface!;
    const at: XY = [target.x + ox, oy - target.z];
    if (at[0] < bbox[0] || at[0] > bbox[2] || at[1] < bbox[1] || at[1] > bbox[3]) this.framed = false;
  }

  private disposeBlock(): void {
    this.block?.scaled.removeFromParent();
    this.block?.shadow.removeFromParent();
    this.block?.dispose();
    this.block = null;
  }

  private applyTexture(): void {
    this.block?.setTexture(this.texture, Math.min(8, this.renderer.capabilities.getMaxAnisotropy()));
    const light = this.texture ? LIGHT.ortho : LIGHT.tint;
    this.sun.intensity = light.sun;
    this.sky.intensity = light.sky;
  }

  private buildOutlines(): void {
    this.outlines.forEach((o) => o.dispose());
    this.outlines = [];
    this.vertices.clear();
    if (!this.surface) return;
    for (const p of this.plots) {
      const rings = drapeRings(this.surface, p.geometry, this.originValue);
      const all = new Float32Array(rings.reduce((n, r) => n + r.length, 0));
      let at = 0;
      for (const r of rings) {
        all.set(r, at);
        at += r.length;
      }
      this.vertices.set(p.ref14, all);
      const outline = new PlotOutline(rings, p.color);
      this.outlines.push(outline);
      this.world.add(outline.group);
    }
  }

  private placeMarkers(): void {
    const at = (p: XY | undefined): Vector3 | null => {
      if (!p || !this.surface) return null;
      const z = this.surface.elevationAt(p);
      return Number.isNaN(z) ? null : this.toLocal(p, z);
    };
    this.markers.set('access', at(this.access?.point));
    this.markers.set('central', at(this.access?.central));
  }

  private placeCloud(): void {
    const layer = this.cloudLayer;
    if (!layer) return;
    const [x, y, z] = layer.origin;
    layer.points.position.set(x - this.originValue[0], z - this.originValue[2], this.originValue[1] - y);
  }

  private toLocal([x, y]: XY, z: number): Vector3 {
    return new Vector3(x - this.originValue[0], z - this.originValue[2], this.originValue[1] - y);
  }

  private readonly groundY = (x: number, z: number): number => {
    const [ox, oy, oz] = this.originValue;
    return (this.elevationAt([x + ox, oy - z]) - oz) * this.exaggeration;
  };

  /** Exaggerated box around the focus (or the whole terrain). */
  private focusBox(): Box3 | null {
    if (!this.surface) return null;
    const terrain = this.surface.bbox;
    const f = this.focus && overlaps(this.focus, terrain) ? this.focus : terrain;
    const box = new Box3();
    const n = 12;
    for (let j = 0; j <= n; j++) {
      for (let i = 0; i <= n; i++) {
        const p: XY = [f[0] + ((f[2] - f[0]) * i) / n, f[1] + ((f[3] - f[1]) * j) / n];
        const z = this.surface.elevationAt(p);
        if (!Number.isNaN(z)) box.expandByPoint(this.toLocal(p, z));
      }
    }
    if (box.isEmpty()) return null;
    box.min.y *= this.exaggeration;
    box.max.y *= this.exaggeration;
    return box;
  }

  /* ---------- Cameras ---------- */

  private frameIfNeeded(): void {
    if (this.framed || !this.surface) return;
    const first = Number.isNaN(this.lastHeading);
    if (!first) this.startBlend();
    this.frame();
    if (this.mode === 'walk') this.placeWalker();
    if (this.mode === 'flyover') this.startFlyover();
  }

  /** Whole focus in view, with the orbit centre on the ground. */
  private frame(): void {
    const box = this.focusBox();
    if (!box) return;
    this.framed = true;
    const { target, position } = frameBox(box, ORBIT_FOV, this.camera.aspect);
    this.controls.target.copy(target);
    this.orbitCamera.position.copy(position);
    this.controls.update();
    this.anchorTarget();
  }

  /** Starts at the access point looking at the plot, or at its southern side when there is none. */
  private placeWalker(): void {
    const box = this.focusBox();
    if (!box) return;
    const [ox, oy] = this.originValue;
    const local = (p: XY): [number, number] => [p[0] - ox, oy - p[1]];
    const center: [number, number] = this.access
      ? local(this.access.central)
      : [(box.min.x + box.max.x) / 2, (box.min.z + box.max.z) / 2];
    const candidates: [number, number][] = [
      ...(this.access ? [local(this.access.point)] : []),
      [center[0], box.max.z + 15],
      [center[0], box.max.z],
      center,
    ];
    const start = candidates.find(([x, z]) => !Number.isNaN(this.groundY(x, z))) ?? center;
    this.walk.place(start[0], start[1], center[0], center[1]);
  }

  private startFlyover(): void {
    const box = this.focusBox();
    if (!box) return;
    const center = box.getCenter(new Vector3());
    const ground = this.groundY(center.x, center.z);
    if (!Number.isNaN(ground)) center.y = ground;
    const size = box.getSize(new Vector3());
    const radius = Math.hypot(size.x, size.z) / 2;
    const path = flyoverPath({ center, radius, top: box.max.y }, this.groundY);
    this.flyover = new Flyover(path, center, this.camera.position);
  }

  private startBlend(): void {
    if (this.reducedMotion?.matches || Number.isNaN(this.lastHeading)) {
      this.blend = null;
      return;
    }
    const { position, quaternion, fov } = this.camera;
    this.blend = {
      position: position.clone(),
      quaternion: quaternion.clone(),
      fov,
      sky: this.skyAmount,
      t: 0,
    };
  }

  private readonly onTakeControl = () => {
    if (this.mode !== 'flyover') return;
    // Orbit goes on from where the flight was.
    if (this.flyover) this.controls.target.copy(this.flyover.target);
    this.orbitCamera.position.copy(this.camera.position);
    this.setMode('orbit');
    this.blend = null;
    this.callbacks.onModeChange?.('orbit');
  };

  /**
   * Moves the orbit centre along the view axis onto the ground, which does not change the image but
   * makes the rotation turn around what is in the middle of the screen, also after panning over hills.
   */
  private readonly anchorTarget = () => {
    const { position } = this.orbitCamera;
    const direction = this.controls.target.clone().sub(position);
    const reach = direction.length();
    direction.normalize();
    const step = Math.max(1, reach / 150);
    const p = new Vector3();
    for (let d = step; d < reach * 2; d += step) {
      p.copy(position).addScaledVector(direction, d);
      if (p.y > this.groundY(p.x, p.z) || Number.isNaN(this.groundY(p.x, p.z))) continue;
      if (d >= this.controls.minDistance) this.controls.target.copy(p);
      return;
    }
  };

  private updateOrbit(): boolean {
    const moving = this.controls.update();
    const { position } = this.orbitCamera;
    const { target } = this.controls;
    if (this.surface) {
      // The orbit centre stays over the block.
      const [x0, y0, x1, y1] = this.surface.bbox;
      const [ox, oy] = this.originValue;
      const dx = MathUtils.clamp(target.x, x0 - ox, x1 - ox) - target.x;
      const dz = MathUtils.clamp(target.z, oy - y1, oy - y0) - target.z;
      target.x += dx;
      target.z += dz;
      position.x += dx;
      position.z += dz;
    }
    const ground = this.groundY(position.x, position.z);
    const floor = Number.isNaN(ground) ? 1 : ground + MIN_CLEARANCE;
    if (position.y < floor) {
      position.y = floor;
      this.orbitCamera.lookAt(target);
    }
    return moving;
  }

  /** Poses the render camera for this frame. Returns true if another frame is needed. */
  private updateCamera(dt: number): boolean {
    const { camera } = this;
    let more: boolean;
    let fov = ORBIT_FOV;
    let sky = 0;
    if (this.mode === 'walk') {
      more = this.walk.update(dt);
      this.walk.apply(camera);
      fov = WALK_FOV;
      sky = 1;
    } else if (this.mode === 'flyover' && this.flyover) {
      more = true;
      this.flyover.advance(dt, camera.position);
      camera.lookAt(this.flyover.target);
      sky = 0.75;
    } else {
      more = this.updateOrbit();
      camera.position.copy(this.orbitCamera.position);
      camera.quaternion.copy(this.orbitCamera.quaternion);
    }
    if (this.blend) {
      const b = this.blend;
      b.t = Math.min(1, b.t + dt / BLEND_SECONDS);
      const e = MathUtils.smootherstep(b.t, 0, 1);
      camera.position.lerpVectors(b.position, camera.position, e);
      camera.quaternion.slerpQuaternions(b.quaternion, camera.quaternion, e);
      fov = MathUtils.lerp(b.fov, fov, e);
      sky = MathUtils.lerp(b.sky, sky, e);
      if (b.t >= 1) this.blend = null;
      more = true;
    }
    this.skyAmount = sky;
    camera.fov = fov;
    return more;
  }

  /** Depth range, fog and sky for the current camera. */
  private updateAtmosphere(): void {
    const { camera, surface } = this;
    const [x0, y0, x1, y1] = surface?.bbox ?? [0, 0, 1000, 1000];
    const size = Math.hypot(x1 - x0, y1 - y0);
    const distance = camera.position.length();
    const ground = this.groundY(camera.position.x, camera.position.z);
    const clearance = camera.position.y - (Number.isNaN(ground) ? 0 : ground);
    camera.near = MathUtils.clamp(clearance * 0.15, 0.25, 40);
    camera.far = distance + size * 3 + 500;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    this.backdrop.setSky(this.skyAmount);
    this.backdrop.update(camera);
    this.fog.color.copy(this.backdrop.horizon);
    this.fog.near = MathUtils.lerp(distance + size * 0.1, size * 0.08, this.skyAmount);
    this.fog.far = MathUtils.lerp(distance + size * 2.4, size * 1.6, this.skyAmount);
    // On foot, lines seen through the hills would be confusing.
    const ghost = GHOST_OPACITY * (1 - 0.6 * this.skyAmount);
    this.outlines.forEach((o) => o.setGhost(ghost));
    if (this.block) this.block.shadow.visible = this.skyAmount < 0.9;
  }

  /* ---------- Rendering ---------- */

  private readonly invalidate = () => {
    if (this.raf || this.disposed || this.lost) return;
    this.raf = requestAnimationFrame(this.onFrame);
  };

  private readonly onFrame = (now: number) => {
    this.raf = 0;
    const elapsed = now - this.lastFrame;
    this.lastFrame = now;
    // After an idle period the time since the last frame means nothing.
    const more = this.updateCamera(this.moving ? Math.min(elapsed / 1000, 0.25) : 1 / 60);
    this.adaptDetail(this.moving ? elapsed : null, more);
    this.moving = more;
    if (more) this.invalidate();
    this.draw();
  };

  /** Heavy clouds draw fewer points while moving if the device cannot keep up; all of them when still. */
  private adaptDetail(elapsed: number | null, moving: boolean): void {
    if (!this.cloudLayer) return;
    if (!moving || !this.cloudLayer.heavy) {
      this.cloudLayer.setDetail(1);
      return;
    }
    if (elapsed === null) {
      this.frameTime = 16;
      this.detail = Math.min(1, this.detail * 1.5);
    } else {
      this.frameTime += (elapsed - this.frameTime) * 0.2;
      if (this.frameTime > 36) {
        this.detail = Math.max(1 / 8, this.detail * 0.7);
        this.frameTime = 20;
      }
    }
    this.cloudLayer.setDetail(this.detail);
  }

  private draw(): void {
    if (this.lost || this.disposed) return;
    this.updateAtmosphere();
    this.markers.update(this.camera, this.canvas.clientHeight || 1, this.exaggeration);
    this.updateViewport();
    this.renderer.clear();
    this.renderer.render(this.scene, this.camera);
    this.reportHeading();
  }

  private reportHeading(): void {
    // The camera's right vector is horizontal, so the heading is defined even looking straight down.
    const e = this.camera.matrixWorld.elements;
    const deg = (MathUtils.radToDeg(Math.atan2(e[2], e[0])) + 360) % 360;
    if (Math.abs(deg - this.lastHeading) < 0.05) return;
    this.lastHeading = deg;
    this.callbacks.onHeading?.(deg);
  }

  private updateViewport(): void {
    const pixels = this.canvas.height / (2 * Math.tan(MathUtils.degToRad(this.camera.fov / 2)));
    this.cloudLayer?.setViewport(pixels, this.renderer.getPixelRatio());
  }

  private resize(): void {
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    if (w === 0 || h === 0) return;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h, false);
    for (const c of [this.camera, this.orbitCamera]) {
      c.aspect = w / h;
      c.updateProjectionMatrix();
    }
    // Resizing clears the canvas: draw now instead of waiting for the next frame.
    if (!Number.isNaN(this.lastHeading)) this.draw();
    this.invalidate();
  }

  private readonly onLost = (e: Event) => {
    e.preventDefault();
    this.lost = true;
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    // Forget the GPU copies now: everything is uploaded again if the context comes back.
    this.scene.traverse((o) => {
      if (!(o instanceof Mesh || o instanceof Points || o instanceof Sprite)) return;
      o.geometry.dispose();
      for (const m of [o.material].flat() as (Material & { map?: Texture | null })[]) {
        m.map?.dispose();
        m.dispose();
      }
    });
    this.cloudLayer?.setStyle(this.cloudStyle);
    this.callbacks.onError(new SceneError('context-lost'));
  };

  private readonly onRestored = () => {
    this.lost = false;
    this.invalidate();
  };
}
