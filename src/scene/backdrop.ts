import { BufferGeometry, Color, Float32BufferAttribute, Matrix4, Mesh, ShaderMaterial, Vector3 } from 'three';
import type { PerspectiveCamera } from 'three';
import { SCENE_COLORS } from './palette';

const pair = (studio: string, sky: string): [Color, Color] => [new Color(studio), new Color(sky)];
const TOP = pair(SCENE_COLORS.studioTop, SCENE_COLORS.skyTop);
const HORIZON = pair(SCENE_COLORS.studioHorizon, SCENE_COLORS.skyHorizon);
const BOTTOM = pair(SCENE_COLORS.studioBottom, SCENE_COLORS.skyBottom);

/** Gradient by view direction: neutral studio in orbit, sky when the camera is inside the landscape. */
export class Backdrop {
  readonly mesh: Mesh<BufferGeometry, ShaderMaterial>;
  /** Horizon colour, shared with the fog so that both match. */
  readonly horizon = new Color();
  private readonly top = new Color();
  private readonly bottom = new Color();
  private readonly toWorld = { value: new Matrix4() };

  constructor() {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    this.mesh = new Mesh(
      geometry,
      new ShaderMaterial({
        depthTest: false,
        depthWrite: false,
        uniforms: {
          uToWorld: this.toWorld,
          uEye: { value: new Vector3() },
          uTop: { value: this.top },
          uHorizon: { value: this.horizon },
          uBottom: { value: this.bottom },
        },
        vertexShader: /* glsl */ `
          uniform mat4 uToWorld;
          uniform vec3 uEye;
          varying vec3 vRay;
          void main() {
            vec4 p = uToWorld * vec4( position.xy, 1.0, 1.0 );
            vRay = p.xyz / p.w - uEye;
            gl_Position = vec4( position.xy, 1.0, 1.0 );
          }`,
        fragmentShader: /* glsl */ `
          uniform vec3 uTop, uHorizon, uBottom;
          varying vec3 vRay;
          void main() {
            float h = normalize( vRay ).y;
            vec3 c = h > 0.0 ? mix( uHorizon, uTop, smoothstep( 0.0, 0.55, h ) )
                             : mix( uHorizon, uBottom, smoothstep( 0.0, 0.9, - h ) );
            gl_FragColor = vec4( c, 1.0 );
            #include <colorspace_fragment>
            // Dithering avoids visible bands in such a long gradient.
            float n = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) );
            gl_FragColor.rgb += ( n - 0.5 ) / 255.0;
          }`,
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -10;
    this.setSky(0);
  }

  /** 0 = studio, 1 = sky. */
  setSky(t: number): void {
    this.top.lerpColors(TOP[0], TOP[1], t);
    this.horizon.lerpColors(HORIZON[0], HORIZON[1], t);
    this.bottom.lerpColors(BOTTOM[0], BOTTOM[1], t);
  }

  update(camera: PerspectiveCamera): void {
    this.toWorld.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse);
    (this.mesh.material.uniforms.uEye.value as Vector3).copy(camera.position);
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
