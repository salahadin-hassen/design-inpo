import {
  BackSide,
  Color,
  Group,
  IcosahedronGeometry,
  Mesh,
  ShaderMaterial,
  SphereGeometry,
  type Scene,
} from 'three';
import { mulberry32 } from '../course';
import { flatMaterial, merge, paint } from './geometry';

export const HORIZON = new Color('#bfe9ff');
const ZENITH = new Color('#3d9cf5');

/** Gradient sky dome with a soft sun, plus slow drifting low-poly clouds. */
export class Sky {
  readonly group = new Group();
  private readonly clouds = new Group();

  constructor(scene: Scene, sunDirection: { x: number; y: number; z: number }) {
    const dome = new Mesh(
      new SphereGeometry(900, 32, 16),
      new ShaderMaterial({
        side: BackSide,
        depthWrite: false,
        fog: false,
        uniforms: {
          zenith: { value: ZENITH },
          horizon: { value: HORIZON },
          sunDir: { value: [sunDirection.x, sunDirection.y, sunDirection.z] },
        },
        vertexShader: /* glsl */ `
          varying vec3 vDir;
          void main() {
            vDir = normalize(position);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }`,
        fragmentShader: /* glsl */ `
          uniform vec3 zenith;
          uniform vec3 horizon;
          uniform vec3 sunDir;
          varying vec3 vDir;
          void main() {
            float h = clamp(vDir.y, 0.0, 1.0);
            vec3 col = mix(horizon, zenith, pow(h, 0.55));
            float s = max(dot(normalize(vDir), normalize(sunDir)), 0.0);
            col += vec3(1.0, 0.93, 0.75) * (pow(s, 400.0) * 1.2 + pow(s, 12.0) * 0.22);
            gl_FragColor = vec4(col, 1.0);
            #include <colorspace_fragment>
          }`,
      }),
    );
    dome.renderOrder = -1;
    dome.frustumCulled = false;
    this.group.add(dome);

    const rand = mulberry32(42);
    const cloudMat = flatMaterial({ emissive: '#ffffff', emissiveIntensity: 0.35 });
    for (let i = 0; i < 16; i++) {
      const puffs = [];
      const n = 4 + Math.floor(rand() * 4);
      for (let k = 0; k < n; k++) {
        const r = 6 + rand() * 7;
        const g = paint(new IcosahedronGeometry(r, 1), '#ffffff');
        g.translate((k - n / 2) * 7 + rand() * 4, rand() * 4, rand() * 6);
        g.scale(1, 0.62, 1);
        puffs.push(g);
      }
      const cloud = new Mesh(merge(puffs), cloudMat);
      const angle = (i / 16) * Math.PI * 2 + rand() * 0.3;
      const dist = 260 + rand() * 260;
      cloud.position.set(Math.cos(angle) * dist + 100, 70 + rand() * 50, Math.sin(angle) * dist + 150);
      cloud.rotation.y = rand() * Math.PI;
      this.clouds.add(cloud);
    }
    this.group.add(this.clouds);
    scene.add(this.group);
  }

  update(dt: number, focusX: number, focusZ: number): void {
    // Dome follows the camera focus so it never clips.
    this.group.children[0].position.set(focusX, 0, focusZ);
    this.clouds.rotation.y += dt * 0.004;
  }
}
