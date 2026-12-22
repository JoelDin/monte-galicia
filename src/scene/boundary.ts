import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  Group,
  Mesh,
  NotEqualStencilFunc,
  ReplaceStencilOp,
  ShaderMaterial,
} from 'three';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import type { MultiPolygon } from '../domain/types';
import { SCENE_COLORS } from './palette';
import type { TerrainSurface } from './surface';

const CURTAIN_HEIGHT = 3;
export const GHOST_OPACITY = 0.45;

/** Every ring (holes and parts included) draped on the terrain, as world xyz relative to `origin`. */
export function drapeRings(
  surface: TerrainSurface,
  geometry: MultiPolygon,
  origin: readonly [number, number, number],
): Float32Array[] {
  return geometry.flat().map((ring) => {
    const draped = surface.drape(ring);
    const out = new Float32Array(draped.length);
    for (let i = 0; i < draped.length; i += 3) {
      out[i] = draped[i] - origin[0];
      out[i + 1] = draped[i + 2] - origin[2];
      out[i + 2] = origin[1] - draped[i + 1];
    }
    return out;
  });
}

/** Pairs of consecutive vertices, without the pieces that fall outside the terrain. */
export function ringSegments(rings: readonly Float32Array[]): Float32Array {
  const out: number[] = [];
  for (const r of rings) {
    for (let i = 0; i + 5 < r.length; i += 3) {
      if (Number.isNaN(r[i + 1]) || Number.isNaN(r[i + 4])) continue;
      out.push(r[i], r[i + 1], r[i + 2], r[i + 3], r[i + 4], r[i + 5]);
    }
  }
  return Float32Array.from(out);
}

function lineMaterial(color: string, width: number): LineMaterial {
  const m = new LineMaterial({ color, linewidth: width, transparent: true, depthWrite: false, fog: true });
  // A screen-facing ribbon centred on the ground is half buried on slopes: its depth is moved a
  // little towards the camera, in proportion to the distance, without changing where it is drawn.
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      'gl_Position = clip;',
      `float pulled = clip.w - clamp( clip.w * 0.008, 0.05, 12.0 );
       clip.z = ( projectionMatrix[ 2 ][ 2 ] * - pulled + projectionMatrix[ 3 ][ 2 ] ) / pulled * clip.w;
       gl_Position = clip;`,
    );
  };
  return m;
}

/** One plot: dark-cased line on the ground, faint line through obstacles and a translucent curtain. */
export class PlotOutline {
  readonly group = new Group();
  private ghost: LineMaterial | null = null;
  private readonly disposables: { dispose(): void }[] = [];

  constructor(rings: readonly Float32Array[], color: string) {
    const segments = ringSegments(rings);
    if (segments.length === 0) return;
    const lines = new LineSegmentsGeometry();
    lines.setPositions(segments);
    this.disposables.push(lines);

    const addLine = (material: LineMaterial, order: number) => {
      const line = new LineSegments2(lines, material);
      line.renderOrder = order;
      line.frustumCulled = false;
      this.group.add(line);
      this.disposables.push(material);
    };
    const ghost = lineMaterial(color, 2.5);
    this.ghost = ghost;
    this.setGhost(GHOST_OPACITY);
    ghost.depthTest = false;
    // Segment joints overlap: the stencil paints each pixel once, so the opacity stays even.
    ghost.stencilWrite = true;
    ghost.stencilRef = 1;
    ghost.stencilFunc = NotEqualStencilFunc;
    ghost.stencilZPass = ReplaceStencilOp;
    addLine(ghost, 11);
    addLine(lineMaterial(SCENE_COLORS.lineCasing, 6.5), 12);
    addLine(lineMaterial(color, 3.5), 13);

    this.addCurtain(segments, color);
  }

  /** Opacity of the parts of the line hidden behind terrain or vegetation. */
  setGhost(opacity: number): void {
    if (this.ghost) this.ghost.opacity = opacity;
  }

  private addCurtain(segments: Float32Array, color: string): void {
    const n = segments.length / 6;
    const positions = new Float32Array(n * 12);
    const heights = new Float32Array(n * 4);
    const indices = new Uint32Array(n * 6);
    for (let i = 0; i < n; i++) {
      const s = segments.subarray(i * 6, i * 6 + 6);
      positions.set(s, i * 12);
      positions.set(s, i * 12 + 6);
      positions[i * 12 + 7] += CURTAIN_HEIGHT;
      positions[i * 12 + 10] += CURTAIN_HEIGHT;
      heights.set([0, 0, 1, 1], i * 4);
      const b = i * 4;
      indices.set([b, b + 1, b + 2, b + 2, b + 1, b + 3], i * 6);
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(positions, 3));
    geometry.setAttribute('aHeight', new BufferAttribute(heights, 1));
    geometry.setIndex(new BufferAttribute(indices, 1));
    const material = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      uniforms: { uColor: { value: new Color(color) } },
      vertexShader: /* glsl */ `
        attribute float aHeight;
        varying float vHeight;
        void main() {
          vHeight = aHeight;
          gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        varying float vHeight;
        void main() {
          float edge = smoothstep( 1.0 - 1.5 * fwidth( vHeight ), 1.0, vHeight );
          gl_FragColor = vec4( uColor, mix( 0.42, 0.10, vHeight ) + 0.25 * edge );
          #include <colorspace_fragment>
        }`,
    });
    const curtain = new Mesh(geometry, material);
    curtain.renderOrder = 10;
    this.group.add(curtain);
    this.disposables.push(geometry, material);
  }

  dispose(): void {
    this.group.removeFromParent();
    this.disposables.forEach((d) => d.dispose());
  }
}
