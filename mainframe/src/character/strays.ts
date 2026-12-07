import * as THREE from 'three'
import { LIGHT } from './felt'
import { rng } from './head'

/**
 * Loose wool fibres: thin curly strands rooted on a felt surface. They are
 * what makes felt read as felt at the edges, where they catch the backlight
 * as a soft halo. Each strand is a camera-facing ribbon, lit like hair
 * (Kajiya-Kay), never thinner than a fraction of a pixel so it doesn't flicker.
 */

/** world size of one pixel at distance 1; set by the renderer on resize */
export const pixelAngle = { value: 0.001 }

export interface StrayOptions {
  count: number
  length: [number, number]
  /** ribbon width at the root, world units */
  width: number
  color: string
  alpha: number
  seed: number
  /** how much the strands leave the normal (0 straight out, 1 lying flat-ish) */
  splay?: number
  /** curl per segment, radians */
  curl?: number
  keep?: (p: THREE.Vector3, n: THREE.Vector3) => boolean
  /** no MSAA: blend instead of alpha-to-coverage */
  hardAlpha?: boolean
}

const SEGMENTS = 6

const vertexShader = /* glsl */ `
  attribute vec3 aTan;
  attribute float aSide;
  attribute float aU;
  uniform float uWidth;
  uniform float uPixel;
  varying float vU;
  varying float vFade;
  varying vec3 vT;
  varying vec3 vWorld;
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    vec3 t = normalize(mat3(modelMatrix) * aTan);
    vec3 v = normalize(cameraPosition - w.xyz);
    vec3 side = normalize(cross(t, v) + 1e-5);
    float px = length(cameraPosition - w.xyz) * uPixel;
    float want = uWidth * (1.0 - aU * 0.65);
    float width = max(want, px * 0.75);
    vFade = clamp(want / (px * 0.75), 0.25, 1.0);
    w.xyz += side * aSide * width * 0.5;
    vU = aU;
    vT = t;
    vWorld = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`

const fragmentShader = /* glsl */ `
  uniform vec3 uColor;
  uniform float uAlpha;
  uniform vec3 uKey; uniform vec3 uKeyColor;
  uniform vec3 uFill; uniform vec3 uFillColor;
  uniform vec3 uSky; uniform vec3 uGround;
  varying float vU;
  varying float vFade;
  varying vec3 vT;
  varying vec3 vWorld;
  void main() {
    vec3 T = normalize(vT);
    vec3 V = normalize(cameraPosition - vWorld);
    float tl = dot(T, uKey);
    float diffuse = sqrt(max(0.0, 1.0 - tl * tl));
    vec3 H = normalize(uKey + V);
    float th = dot(T, H);
    float spec = pow(sqrt(max(0.0, 1.0 - th * th)), 60.0);
    // backlight: fibres glow when the backdrop light comes through them
    float back = pow(clamp(dot(-V, uFill) * 0.5 + 0.5, 0.0, 1.0), 2.0) * (1.0 - abs(dot(T, V)));
    vec3 col = uColor * (mix(uGround, uSky, 0.6) * 0.5 + uKeyColor * diffuse * 1.2)
             + uFillColor * uColor * back * 2.2
             + uKeyColor * spec * 0.12;
    float a = uAlpha * vFade * (1.0 - vU * vU);
    gl_FragColor = vec4(col, a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

/** Area-weighted random points (with normals) on a triangle mesh. */
function sampler(geo: THREE.BufferGeometry) {
  const g = geo.index ? geo.toNonIndexed() : geo
  const pos = g.attributes.position as THREE.BufferAttribute
  const nor = g.attributes.normal as THREE.BufferAttribute
  const tris = pos.count / 3
  const cdf = new Float32Array(tris)
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3()
  let total = 0
  for (let i = 0; i < tris; i++) {
    a.fromBufferAttribute(pos, i * 3)
    b.fromBufferAttribute(pos, i * 3 + 1)
    c.fromBufferAttribute(pos, i * 3 + 2)
    total += b.sub(a).cross(c.sub(a)).length() * 0.5
    cdf[i] = total
  }
  const na = new THREE.Vector3(), nb = new THREE.Vector3(), nc = new THREE.Vector3()
  return (r: () => number, p: THREE.Vector3, n: THREE.Vector3) => {
    const x = r() * total
    let lo = 0, hi = tris - 1
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (cdf[mid] < x) lo = mid + 1
      else hi = mid
    }
    let u = r(), v = r()
    if (u + v > 1) { u = 1 - u; v = 1 - v }
    const w = 1 - u - v
    a.fromBufferAttribute(pos, lo * 3); b.fromBufferAttribute(pos, lo * 3 + 1); c.fromBufferAttribute(pos, lo * 3 + 2)
    p.set(0, 0, 0).addScaledVector(a, w).addScaledVector(b, u).addScaledVector(c, v)
    na.fromBufferAttribute(nor, lo * 3); nb.fromBufferAttribute(nor, lo * 3 + 1); nc.fromBufferAttribute(nor, lo * 3 + 2)
    n.set(0, 0, 0).addScaledVector(na, w).addScaledVector(nb, u).addScaledVector(nc, v).normalize()
  }
}

export function strays(source: THREE.BufferGeometry, o: StrayOptions): THREE.Mesh {
  const r = rng(o.seed)
  const sample = sampler(source)
  const verts = (SEGMENTS + 1) * 2
  const position = new Float32Array(o.count * verts * 3)
  const tangent = new Float32Array(o.count * verts * 3)
  const side = new Float32Array(o.count * verts)
  const along = new Float32Array(o.count * verts)
  const index: number[] = []
  const p = new THREE.Vector3(), n = new THREE.Vector3(), d = new THREE.Vector3(), axis = new THREE.Vector3()
  const pts = Array.from({ length: SEGMENTS + 1 }, () => new THREE.Vector3())
  const rand = new THREE.Vector3()
  const splay = o.splay ?? 0.8
  const curl = o.curl ?? 0.5
  let made = 0
  let tries = 0
  while (made < o.count && tries < o.count * 6) {
    tries++
    sample(r, p, n)
    if (o.keep && !o.keep(p, n)) continue
    rand.set(r() - 0.5, r() - 0.5, r() - 0.5).normalize()
    d.copy(n).addScaledVector(rand, splay).normalize()
    axis.crossVectors(d, rand).normalize()
    const len = o.length[0] + (o.length[1] - o.length[0]) * Math.pow(r(), 1.6)
    const seg = len / SEGMENTS
    const bend = (r() - 0.5) * 2 * curl
    pts[0].copy(p)
    for (let k = 1; k <= SEGMENTS; k++) {
      d.applyAxisAngle(axis, bend + (r() - 0.5) * curl * 0.6).normalize()
      pts[k].copy(pts[k - 1]).addScaledVector(d, seg)
    }
    const base = made * verts
    for (let k = 0; k <= SEGMENTS; k++) {
      const t = (k < SEGMENTS ? rand.subVectors(pts[k + 1], pts[k]) : rand.subVectors(pts[k], pts[k - 1])).normalize()
      for (let s = 0; s < 2; s++) {
        const vi = base + k * 2 + s
        position.set([pts[k].x, pts[k].y, pts[k].z], vi * 3)
        tangent.set([t.x, t.y, t.z], vi * 3)
        side[vi] = s === 0 ? -1 : 1
        along[vi] = k / SEGMENTS
      }
      if (k < SEGMENTS) {
        const i0 = base + k * 2
        index.push(i0, i0 + 1, i0 + 2, i0 + 1, i0 + 3, i0 + 2)
      }
    }
    made++
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(position.subarray(0, made * verts * 3), 3))
  g.setAttribute('aTan', new THREE.BufferAttribute(tangent.subarray(0, made * verts * 3), 3))
  g.setAttribute('aSide', new THREE.BufferAttribute(side.subarray(0, made * verts), 1))
  g.setAttribute('aU', new THREE.BufferAttribute(along.subarray(0, made * verts), 1))
  g.setIndex(index)
  g.computeBoundingSphere()

  const m = new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    side: THREE.DoubleSide,
    uniforms: {
      uColor: { value: new THREE.Color(o.color) },
      uAlpha: { value: o.alpha },
      uWidth: { value: o.width },
      uPixel: pixelAngle,
      uKey: { value: LIGHT.key },
      uKeyColor: { value: LIGHT.keyColor },
      uFill: { value: LIGHT.fill },
      uFillColor: { value: LIGHT.fillColor },
      uSky: { value: LIGHT.skyColor },
      uGround: { value: LIGHT.groundColor },
    },
  })
  if (o.hardAlpha) {
    m.transparent = true
    m.depthWrite = false
  } else m.alphaToCoverage = true
  const mesh = new THREE.Mesh(g, m)
  mesh.frustumCulled = false
  return mesh
}
