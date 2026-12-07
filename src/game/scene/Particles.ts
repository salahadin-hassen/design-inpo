import {
  AdditiveBlending,
  BufferGeometry,
  Color,
  DynamicDrawUsage,
  BufferAttribute,
  NormalBlending,
  Points,
  ShaderMaterial,
  type ColorRepresentation,
  type Scene,
  type Vector3,
} from 'three';

/**
 * Pooled GPU point particles for thrust bubbles, wake spray and splashes.
 * One draw call; dead particles are simply hidden (size 0).
 */
export class Particles {
  readonly points: Points;
  private readonly max: number;
  private readonly pos: Float32Array;
  private readonly vel: Float32Array;
  private readonly col: Float32Array;
  private readonly size: Float32Array;
  private readonly baseSize: Float32Array;
  private readonly alpha: Float32Array;
  private readonly life: Float32Array;
  private readonly maxLife: Float32Array;
  private readonly gravity: Float32Array;
  private readonly grow: Float32Array;
  private readonly drag: Float32Array;
  private cursor = 0;
  private readonly geo = new BufferGeometry();
  private readonly _c = new Color();

  /** `soft`: fuzzy clouds (gas) instead of glossy droplets. */
  constructor(scene: Scene, max = 900, additive = false, soft = false) {
    this.max = max;
    this.pos = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3);
    this.col = new Float32Array(max * 3);
    this.size = new Float32Array(max);
    this.baseSize = new Float32Array(max);
    this.alpha = new Float32Array(max);
    this.life = new Float32Array(max);
    this.maxLife = new Float32Array(max);
    this.gravity = new Float32Array(max);
    this.grow = new Float32Array(max);
    this.drag = new Float32Array(max);
    // BufferAttribute keeps a reference to the array (Float32BufferAttribute would
    // copy it, and later writes would never reach the GPU).
    const attr = (a: Float32Array, n: number) => new BufferAttribute(a, n).setUsage(DynamicDrawUsage);
    this.geo.setAttribute('position', attr(this.pos, 3));
    this.geo.setAttribute('color', attr(this.col, 3));
    this.geo.setAttribute('size', attr(this.size, 1));
    this.geo.setAttribute('alpha', attr(this.alpha, 1));
    const mat = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: additive ? AdditiveBlending : NormalBlending,
      uniforms: { scale: { value: 600 } },
      vertexShader: /* glsl */ `
        attribute float size;
        attribute float alpha;
        uniform float scale;
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          vColor = color;
          vAlpha = alpha;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = size * scale / max(-mv.z, 0.1);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          vec2 d = gl_PointCoord - 0.5;
          float r = length(d);
          if (r > 0.5) discard;
          #ifdef SOFT
          // Billowy toxic puff: glowing bright core, darker murky rim, a lit top-left lobe.
          float a = smoothstep(0.5, 0.08, r);
          float core = 1.0 - smoothstep(0.0, 0.42, r);
          float lit = 1.0 - smoothstep(0.0, 0.32, length(d - vec2(-0.12, -0.15)));
          vec3 c = mix(vColor * 0.55, vColor * 1.12, core) + vec3(0.12, 0.2, 0.04) * lit;
          gl_FragColor = vec4(c, vAlpha * a * 0.92);
          #else
          float rim = smoothstep(0.5, 0.36, r);
          float highlight = smoothstep(0.22, 0.0, length(d - vec2(-0.14, -0.14)));
          gl_FragColor = vec4(vColor + highlight * 0.35, vAlpha * rim);
          #endif
          #include <colorspace_fragment>
        }`,
      vertexColors: true,
      defines: soft ? { SOFT: '' } : {},
    });
    this.points = new Points(this.geo, mat);
    this.points.frustumCulled = false;
    // Draw after the (transparent) water: these never write depth, so anything
    // transparent drawn later would paint over them.
    this.points.renderOrder = soft ? 11 : 10;
    scene.add(this.points);
  }

  /** Viewport height in pixels drives point size so particles scale with the window. */
  setViewportHeight(px: number): void {
    (this.points.material as ShaderMaterial).uniforms.scale.value = px * 0.9;
  }

  emit(
    p: Vector3,
    vx: number,
    vy: number,
    vz: number,
    opts: { life: number; size: number; color: ColorRepresentation; gravity?: number; grow?: number; drag?: number },
  ): void {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.max;
    this.pos.set([p.x, p.y, p.z], i * 3);
    this.vel.set([vx, vy, vz], i * 3);
    this._c.set(opts.color);
    this.col.set([this._c.r, this._c.g, this._c.b], i * 3);
    this.baseSize[i] = opts.size;
    this.life[i] = opts.life;
    this.maxLife[i] = opts.life;
    this.gravity[i] = opts.gravity ?? -9;
    this.grow[i] = opts.grow ?? 0;
    this.drag[i] = opts.drag ?? 1.8;
  }

  update(dt: number): void {
    for (let i = 0; i < this.max; i++) {
      if (this.life[i] <= 0) {
        this.size[i] = 0;
        this.alpha[i] = 0;
        continue;
      }
      this.life[i] -= dt;
      const t = Math.max(0, this.life[i] / this.maxLife[i]);
      const k = i * 3;
      this.vel[k + 1] += this.gravity[i] * dt;
      const drag = Math.exp(-this.drag[i] * dt);
      this.vel[k] *= drag;
      this.vel[k + 2] *= drag;
      this.pos[k] += this.vel[k] * dt;
      this.pos[k + 1] += this.vel[k + 1] * dt;
      this.pos[k + 2] += this.vel[k + 2] * dt;
      // Settle on the water as foam instead of sinking out of sight.
      if (this.pos[k + 1] < 0.04) {
        this.pos[k + 1] = 0.04;
        this.vel[k + 1] = 0;
      }
      if (this.grow[i] > 0) {
        // Clouds puff up and fade as they age.
        this.size[i] = this.baseSize[i] * (0.6 + this.grow[i] * (1 - t) + 0.4 * Math.min(1, (1 - t) * 8));
        this.alpha[i] = Math.min(1, t * 1.6) * 0.62;
      } else {
        this.size[i] = this.baseSize[i] * (0.55 + 0.45 * Math.sin(t * Math.PI));
        this.alpha[i] = Math.min(1, t * 2.5) * 0.9;
      }
    }
    for (const name of ['position', 'color', 'size', 'alpha']) this.geo.attributes[name].needsUpdate = true;
  }

  clear(): void {
    this.life.fill(0);
  }
}
