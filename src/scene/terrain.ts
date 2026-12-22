import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  Group,
  LinearFilter,
  LinearMipmapLinearFilter,
  Matrix3,
  Mesh,
  MeshLambertMaterial,
  PlaneGeometry,
  ShaderMaterial,
  SRGBColorSpace,
  Texture,
  UniformsLib,
  UniformsUtils,
} from 'three';
import type { BBox } from '../domain/types';
import { HYPSOMETRIC, SCENE_COLORS } from './palette';
import type { TerrainSurface } from './surface';

export interface TerrainTexture {
  image: ImageBitmap | HTMLCanvasElement;
  /** Outer pixel edges, EPSG:25829. */
  bbox: BBox;
}

/**
 * Affine transform from local (x, z) to texture coordinates. The bbox is measured at the outer pixel
 * edges, which is what 0 and 1 mean in texture space, so no half-pixel shift is needed. The image is
 * uploaded without flipping (ImageBitmap cannot be flipped), so v = 0 is the northern edge.
 */
export function orthoTransform(bbox: BBox, origin: readonly [number, number, number]): Matrix3 {
  const w = bbox[2] - bbox[0];
  const h = bbox[3] - bbox[1];
  // northing = origin[1] - z, hence v = (bbox[3] - northing) / h = z / h + (bbox[3] - origin[1]) / h
  return new Matrix3().set(1 / w, 0, (origin[0] - bbox[0]) / w, 0, 1 / h, (bbox[3] - origin[1]) / h, 0, 0, 1);
}

/** Round elevation interval that gives about a dozen layers over the relief. */
export function layerInterval(relief: number): number {
  return [1, 2, 5, 10, 20, 50].find((v) => relief / v <= 14) ?? 100;
}

const color = (hex: string) => ({ value: new Color(hex) });

/** Terrain skin, layered side walls and soft contact shadow: a cut-out block of the land. */
export class TerrainBlock {
  /** Scaled with the vertical exaggeration by the owner. */
  readonly scaled = new Group();
  readonly shadow: Mesh<PlaneGeometry, ShaderMaterial>;
  readonly thickness: number;
  private readonly geometry = new BufferGeometry();
  private readonly wallGeometry = new BufferGeometry();
  private readonly material: MeshLambertMaterial;
  private readonly wallMaterial: ShaderMaterial;
  private texture: Texture | null = null;
  private readonly exaggeration = { value: 1 };

  constructor(
    surface: TerrainSurface,
    private readonly origin: readonly [number, number, number],
  ) {
    const [x0, y0, x1, y1] = surface.bbox;
    const sizeX = x1 - x0;
    const sizeZ = y1 - y0;
    this.thickness = Math.min(60, Math.max(8, Math.max(sizeX, sizeZ) * 0.035));
    const relief = surface.max - surface.min;
    const interval = { value: layerInterval(relief) };
    const base = { value: origin[2] };

    const mesh = surface.buildMesh(origin);
    this.geometry.setAttribute('position', new BufferAttribute(mesh.positions, 3));
    this.geometry.setAttribute('normal', new BufferAttribute(mesh.normals, 3));
    this.geometry.setIndex(new BufferAttribute(mesh.indices, 1));
    this.geometry.computeBoundingSphere();

    this.material = new MeshLambertMaterial({ color: 0xffffff });
    this.material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, {
        uBase: base,
        uInterval: interval,
        uRange: { value: [surface.min, Math.max(relief, 1)] },
        uRamp: { value: HYPSOMETRIC.map((c) => new Color(c)) },
      });
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          '#include <common>\nvarying float vElevation;\nvarying vec2 vGround;\nuniform float uBase;',
        )
        .replace(
          '#include <uv_vertex>',
          `#ifdef USE_MAP
            vMapUv = ( mapTransform * vec3( position.xz, 1.0 ) ).xy;
          #endif
          vElevation = position.y + uBase;
          vGround = position.xz;`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          varying float vElevation;
          varying vec2 vGround;
          uniform float uInterval;
          uniform float uRange[ 2 ];
          uniform vec3 uRamp[ 5 ];
          float noise( vec2 p ) {
            vec2 i = floor( p );
            vec2 f = fract( p );
            f = f * f * ( 3.0 - 2.0 * f );
            return mix( mix( rand( i ), rand( i + vec2( 1.0, 0.0 ) ), f.x ),
                        mix( rand( i + vec2( 0.0, 1.0 ) ), rand( i + 1.0 ), f.x ), f.y );
          }
          float contour( float step ) {
            float e = vElevation / step;
            float w = fwidth( e );
            float d = abs( fract( e - 0.5 ) - 0.5 );
            return ( 1.0 - smoothstep( w * 0.4, w * 1.3, d ) ) * ( 1.0 - smoothstep( 0.12, 0.35, w ) );
          }`,
        )
        .replace(
          '#include <map_fragment>',
          `#include <map_fragment>
          #ifndef USE_MAP
            float ramp = clamp( ( vElevation - uRange[ 0 ] ) / uRange[ 1 ], 0.0, 1.0 ) * 4.0;
            vec3 tint = uRamp[ 0 ];
            for ( int i = 0; i < 4; i ++ ) tint = mix( tint, uRamp[ i + 1 ], clamp( ramp - float( i ), 0.0, 1.0 ) );
            tint = mix( tint, tint * 0.45, 0.35 * contour( uInterval ) + 0.3 * contour( uInterval * 5.0 ) );
            diffuseColor.rgb = tint;
          #endif
          // Neutral grain at walking distance, where a photo pixel covers half the screen: it gives
          // a sense of scale and motion without changing the mean colour.
          float grain = 1.0 - smoothstep( 6.0, 45.0, vViewPosition.z );
          if ( grain > 0.0 ) {
            float n = noise( vGround * 1.7 ) * 0.45 + noise( vGround * 7.0 ) * 0.33 + noise( vGround * 29.0 ) * 0.22;
            diffuseColor.rgb *= 1.0 + ( n - 0.5 ) * 0.8 * grain;
          }`,
        );
    };

    const walls = surface.buildWalls(origin, -this.thickness);
    this.wallGeometry.setAttribute('position', new BufferAttribute(walls.positions, 3));
    this.wallGeometry.setAttribute('normal', new BufferAttribute(walls.normals, 3));
    this.wallGeometry.setAttribute('aTop', new BufferAttribute(walls.tops, 1));
    this.wallGeometry.setIndex(new BufferAttribute(walls.indices, 1));
    this.wallMaterial = new ShaderMaterial({
      side: DoubleSide,
      fog: true,
      uniforms: {
        ...UniformsUtils.clone(UniformsLib.fog),
        uBase: base,
        uInterval: interval,
        uExaggeration: this.exaggeration,
        uLight: color(SCENE_COLORS.layerLight),
        uDark: color(SCENE_COLORS.layerDark),
        uLine: color(SCENE_COLORS.layerLine),
        uPlinth: color(SCENE_COLORS.plinth),
      },
      vertexShader: /* glsl */ `
        #include <fog_pars_vertex>
        attribute float aTop;
        uniform float uExaggeration;
        varying float vY;
        varying float vTop;
        varying float vShade;
        void main() {
          vec3 p = position;
          // The plinth keeps its thickness whatever the exaggeration.
          if ( p.y < 0.0 ) p.y /= uExaggeration;
          vY = position.y;
          vTop = aTop;
          vShade = 0.9 - 0.09 * normal.x - 0.07 * normal.z;
          vec4 mvPosition = modelViewMatrix * vec4( p, 1.0 );
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: /* glsl */ `
        #include <common>
        #include <fog_pars_fragment>
        uniform float uBase, uInterval;
        uniform vec3 uLight, uDark, uLine, uPlinth;
        varying float vY;
        varying float vTop;
        varying float vShade;
        void main() {
          float e = ( vY + uBase ) / uInterval;
          float w = max( fwidth( e ), 1e-5 );
          float d = abs( fract( e - 0.5 ) - 0.5 );
          float visible = 1.0 - smoothstep( 0.15, 0.4, w );
          float odd = step( 1.0, mod( floor( e ), 2.0 ) );
          vec3 c = mix( mix( uLight, uDark, 0.5 ), mix( uLight, uDark, odd ), visible );
          c = mix( c, uLine, 0.55 * visible * ( 1.0 - smoothstep( w * 0.5, w * 1.4, d ) ) );
          float px = max( fwidth( vY ), 1e-5 );
          c = mix( c, uPlinth, smoothstep( px * 0.5, - px * 0.5, vY ) );
          // Light rim where the cut meets the ground.
          c = mix( vec3( 0.95, 0.92, 0.84 ), c, smoothstep( px * 1.2, px * 2.4, vTop - vY ) );
          gl_FragColor = vec4( c * vShade, 1.0 );
          #include <colorspace_fragment>
          #include <fog_fragment>
        }`,
    });

    this.scaled.add(new Mesh(this.geometry, this.material), new Mesh(this.wallGeometry, this.wallMaterial));

    const spread = Math.max(sizeX, sizeZ) * 0.16;
    const plane = new PlaneGeometry(sizeX + spread * 6, sizeZ + spread * 6).rotateX(-Math.PI / 2);
    this.shadow = new Mesh(
      plane,
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: { uHalf: { value: [sizeX / 2, sizeZ / 2] }, uSpread: { value: spread } },
        vertexShader: /* glsl */ `
          varying vec2 vP;
          void main() {
            vP = position.xz;
            gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
          }`,
        fragmentShader: /* glsl */ `
          uniform float uHalf[ 2 ];
          uniform float uSpread;
          varying vec2 vP;
          float box( vec2 p ) {
            vec2 q = abs( p ) - vec2( uHalf[ 0 ], uHalf[ 1 ] );
            return length( max( q, 0.0 ) ) + min( max( q.x, q.y ), 0.0 );
          }
          void main() {
            float contact = exp( - max( box( vP ), 0.0 ) / ( uSpread * 0.12 ) );
            // The sun is in the north-west: the cast shadow drifts to the south-east.
            float drift = 1.0 - smoothstep( - uSpread * 0.4, uSpread * 1.5, box( vP - uSpread * 0.35 ) );
            gl_FragColor = vec4( 0.10, 0.11, 0.08, 0.30 * contact + 0.26 * drift * drift );
          }`,
      }),
    );
    this.shadow.position.set((x0 + x1) / 2 - origin[0], -this.thickness, origin[1] - (y0 + y1) / 2);
  }

  setExaggeration(f: number): void {
    this.exaggeration.value = f;
  }

  setTexture(texture: TerrainTexture | null, anisotropy: number): void {
    const had = this.texture !== null;
    this.texture?.dispose();
    this.texture = null;
    if (texture) {
      const t = new Texture(texture.image);
      t.flipY = false;
      t.colorSpace = SRGBColorSpace;
      t.minFilter = LinearMipmapLinearFilter;
      t.magFilter = LinearFilter;
      t.anisotropy = anisotropy;
      t.matrixAutoUpdate = false;
      t.matrix.copy(orthoTransform(texture.bbox, this.origin));
      t.needsUpdate = true;
      this.texture = t;
    }
    this.material.map = this.texture;
    if (had !== (this.texture !== null)) this.material.needsUpdate = true;
  }

  dispose(): void {
    this.texture?.dispose();
    this.geometry.dispose();
    this.wallGeometry.dispose();
    this.material.dispose();
    this.wallMaterial.dispose();
    this.shadow.geometry.dispose();
    this.shadow.material.dispose();
  }
}
