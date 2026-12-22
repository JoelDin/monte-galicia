import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DataTexture,
  Points,
  RGBAFormat,
  ShaderMaterial,
  Sphere,
  UniformsLib,
  UniformsUtils,
  UnsignedByteType,
  Vector3,
} from 'three';
import type { PointCloud } from '../domain/types';
import {
  CLASS_COLORS,
  HEIGHT_RAMP,
  hexToRgb,
  OTHER_CLASS_COLOR,
  rampColor,
  UNKNOWN_HEIGHT_COLOR,
} from './palette';

export type CloudMode = 'class' | 'height' | 'rgb';
export interface CloudStyle {
  mode: CloudMode;
  visible: boolean;
  /** Point diameter in metres; far points never get smaller than about 1.5 pixels. */
  size: number;
  hiddenClasses: number[];
}

const PHASES = [0, 4, 2, 6, 1, 5, 3, 7];
const RAMP_MAX = HEIGHT_RAMP[HEIGHT_RAMP.length - 1][0];

/**
 * Order of drawing: one point out of every 8 first, then the next eighth... Any prefix is an even
 * sample of the whole cloud, so detail can be lowered while moving with the draw range alone.
 */
export function progressiveOrder(count: number): Uint32Array {
  const order = new Uint32Array(count);
  let n = 0;
  for (const phase of PHASES) for (let i = phase; i < count; i += 8) order[n++] = i;
  return order;
}

function lookup(rgba: (i: number) => [number, number, number, number]): DataTexture {
  const data = new Uint8Array(256 * 4);
  for (let i = 0; i < 256; i++) data.set(rgba(i), i * 4);
  const t = new DataTexture(data, 256, 1, RGBAFormat, UnsignedByteType);
  t.needsUpdate = true;
  return t;
}

export function classRgba(code: number, hidden: ReadonlySet<number>): [number, number, number, number] {
  const [r, g, b] = hexToRgb(CLASS_COLORS[code] ?? OTHER_CLASS_COLOR);
  return [r, g, b, hidden.has(code) ? 0 : 255];
}

export class CloudLayer {
  readonly points: Points<BufferGeometry, ShaderMaterial>;
  /** Origin of the point coordinates, EPSG:25829. */
  readonly origin: readonly [number, number, number];
  private readonly count: number;
  private readonly hasColor: boolean;
  private classes: DataTexture;
  private readonly ramp: DataTexture;

  constructor(cloud: PointCloud) {
    const n = cloud.count;
    this.count = n;
    this.origin = cloud.origin;
    this.hasColor = cloud.colors !== null;
    const order = progressiveOrder(n);
    const positions = new Float32Array(n * 3);
    const heights = new Float32Array(n);
    const packed = new Uint8Array(n * 4);
    for (let k = 0; k < n; k++) {
      const i = order[k];
      positions[k * 3] = cloud.positions[i * 3];
      positions[k * 3 + 1] = cloud.positions[i * 3 + 1];
      positions[k * 3 + 2] = cloud.positions[i * 3 + 2];
      const h = cloud.heights[i];
      // NaN comparisons are not reliable on every GPU.
      heights[k] = Number.isNaN(h) ? -1000 : h;
      if (cloud.colors) {
        packed[k * 4] = cloud.colors[i * 3];
        packed[k * 4 + 1] = cloud.colors[i * 3 + 1];
        packed[k * 4 + 2] = cloud.colors[i * 3 + 2];
      }
      packed[k * 4 + 3] = cloud.classes[i];
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(positions, 3));
    geometry.setAttribute('aHeight', new BufferAttribute(heights, 1));
    geometry.setAttribute('aPacked', new BufferAttribute(packed, 4));
    geometry.boundingSphere = new Sphere(new Vector3(), Infinity);

    this.classes = lookup((i) => classRgba(i, new Set()));
    this.ramp = lookup((i) => {
      const [r, g, b] = rampColor(HEIGHT_RAMP, (i / 255) * RAMP_MAX);
      return [Math.round(r), Math.round(g), Math.round(b), 255];
    });
    const material = new ShaderMaterial({
      fog: true,
      uniforms: {
        ...UniformsUtils.clone(UniformsLib.fog),
        uClasses: { value: this.classes },
        uRamp: { value: this.ramp },
        // Display colours: the shader skips the linear workflow.
        uUnknown: { value: new Color().setRGB(...unit(UNKNOWN_HEIGHT_COLOR)) },
        uMode: { value: 0 },
        uSize: { value: 0.5 },
        uPixels: { value: 1 },
        uMinSize: { value: 1.5 },
        uMaxSize: { value: 48 },
      },
      vertexShader: /* glsl */ `
        #include <fog_pars_vertex>
        attribute float aHeight;
        attribute vec4 aPacked;
        uniform highp sampler2D uClasses;
        uniform highp sampler2D uRamp;
        uniform vec3 uUnknown;
        uniform int uMode;
        uniform float uSize, uPixels, uMinSize, uMaxSize;
        varying vec3 vTint;
        void main() {
          vec4 cls = texelFetch( uClasses, ivec2( int( aPacked.a + 0.5 ), 0 ), 0 );
          if ( cls.a < 0.5 ) {
            gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 );
            gl_PointSize = 0.0;
            return;
          }
          bool known = aHeight > - 900.0;
          if ( uMode == 1 ) {
            float t = clamp( aHeight / ${RAMP_MAX.toFixed(1)}, 0.0, 1.0 ) * 255.0;
            vTint = known ? texelFetch( uRamp, ivec2( int( t + 0.5 ), 0 ), 0 ).rgb : uUnknown;
          } else if ( uMode == 2 ) {
            vTint = aPacked.rgb / 255.0;
          } else {
            // Lower branches darker than the crown: gives volume to a flat class colour.
            vTint = cls.rgb * ( known ? mix( 0.72, 1.06, smoothstep( 0.0, 14.0, aHeight ) ) : 1.0 );
          }
          vec4 mvPosition = modelViewMatrix * vec4( position, 1.0 );
          gl_Position = projectionMatrix * mvPosition;
          float depth = max( - mvPosition.z, 0.01 );
          gl_PointSize = clamp( uSize * uPixels / depth, uMinSize, uMaxSize );
          // Ground returns lie on the terrain: draw them slightly in front of it.
          float pulled = max( depth - 0.4 - depth * 0.002, 0.01 );
          gl_Position.z = ( projectionMatrix[ 2 ][ 2 ] * - pulled + projectionMatrix[ 3 ][ 2 ] ) / pulled * gl_Position.w;
          #include <fog_vertex>
        }`,
      fragmentShader: /* glsl */ `
        #include <fog_pars_fragment>
        varying vec3 vTint;
        void main() {
          vec2 q = gl_PointCoord * 2.0 - 1.0;
          float r = dot( q, q );
          if ( r > 1.0 ) discard;
          gl_FragColor = vec4( vTint * ( 1.08 - 0.32 * r ), 1.0 );
          #include <fog_fragment>
        }`,
    });
    this.points = new Points(geometry, material);
    // Point coordinates are z-up.
    this.points.rotation.x = -Math.PI / 2;
    this.points.frustumCulled = false;
  }

  get heavy(): boolean {
    return this.count > 400_000 && this.points.visible;
  }

  setStyle(s: CloudStyle): void {
    const u = this.points.material.uniforms;
    this.points.visible = s.visible;
    u.uSize.value = s.size;
    // Files without colour fall back to the class palette.
    u.uMode.value = s.mode === 'height' ? 1 : s.mode === 'rgb' && this.hasColor ? 2 : 0;
    const hidden = new Set(s.hiddenClasses);
    this.classes.dispose();
    this.classes = lookup((i) => classRgba(i, hidden));
    u.uClasses.value = this.classes;
  }

  setViewport(pixelsPerMetreAtOne: number, pixelRatio: number): void {
    const u = this.points.material.uniforms;
    u.uPixels.value = pixelsPerMetreAtOne;
    u.uMinSize.value = 1.5 * pixelRatio;
    u.uMaxSize.value = 28 * pixelRatio;
  }

  /** Share of the points drawn, 0..1. */
  setDetail(f: number): void {
    this.points.geometry.setDrawRange(0, f >= 1 ? Infinity : Math.ceil(this.count * f));
  }

  dispose(): void {
    this.points.removeFromParent();
    this.points.geometry.dispose();
    this.points.material.dispose();
    this.classes.dispose();
    this.ramp.dispose();
  }
}

function unit(hex: string): [number, number, number] {
  const [r, g, b] = hexToRgb(hex);
  return [r / 255, g / 255, b / 255];
}
