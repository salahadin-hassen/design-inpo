import * as THREE from 'three'

/**
 * Needle-felt wool material.
 *
 * Every felted mesh is drawn as a stack of shells (instanced, one draw call):
 * shell 0 is the solid surface, the rest are pushed out along the normal and
 * keep only the pixels where a fibre pattern is dense enough. That gives the
 * fuzzy silhouette and soft, matted look of wool. Lighting is hand-rolled:
 * wrapped diffuse with a warm subsurface band, a red bounce from the backdrop,
 * and a fibre-lit rim.
 */

export const LIGHT = {
  key: new THREE.Vector3(-0.55, 0.62, 0.9).normalize(),
  keyColor: new THREE.Color('#fff1e2'),
  fill: new THREE.Vector3(0.85, 0.1, -0.35).normalize(),
  fillColor: new THREE.Color('#ff2a3a'),
  skyColor: new THREE.Color('#8c7270'),
  groundColor: new THREE.Color('#40141a'),
}

export interface FeltOptions {
  color: string
  /** second wool colour mixed in by the fibre noise */
  color2?: string
  /** colour of the light scattered under the surface */
  sss?: string
  /** how far the outer shell sits from the surface, in world units */
  fuzz?: number
  /** fibre size: higher is finer */
  fiberScale?: number
  /** how strongly fibres bend the shading normal */
  bump?: number
  /** rim intensity */
  rim?: number
  /** curly hair: tighter, more ridged fibres */
  curly?: number
  /** soft tint spots in object space: [x, y, z, radius] + colour + strength */
  spots?: { at: THREE.Vector3; radius: number; color: string; strength: number }[]
  /** darken toward the top of the mesh (object y range), e.g. a neck under the chin */
  yShade?: [from: number, to: number, strength: number]
  shells?: number
}

const MAX_SPOTS = 8

/** fibre-space units covered by one tile of the baked texture */
const TILE = 8
const RES = 64

function periodicNoise(seed: number) {
  const hash = (i: number, j: number, k: number) => {
    let h = (i * 374761393 + j * 668265263 + k * 2147483647 + seed * 144269504) | 0
    h = Math.imul(h ^ (h >>> 13), 1274126177)
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296
  }
  const fade = (t: number) => t * t * (3 - 2 * t)
  const mod = (a: number, n: number) => ((a % n) + n) % n
  return (x: number, y: number, z: number, period: number) => {
    const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z)
    const u = fade(x - xi), v = fade(y - yi), w = fade(z - zi)
    const x0 = mod(xi, period), x1 = mod(xi + 1, period)
    const y0 = mod(yi, period), y1 = mod(yi + 1, period)
    const z0 = mod(zi, period), z1 = mod(zi + 1, period)
    const l = (a: number, b: number, t: number) => a + (b - a) * t
    return l(
      l(l(hash(x0, y0, z0), hash(x1, y0, z0), u), l(hash(x0, y1, z0), hash(x1, y1, z0), u), v),
      l(l(hash(x0, y0, z1), hash(x1, y0, z1), u), l(hash(x0, y1, z1), hash(x1, y1, z1), u), v),
      w,
    )
  }
}

let fibreTex: THREE.Data3DTexture | null = null

/**
 * Bakes the wool fibre pattern once (about 0.1 s) so the shader does a few
 * texture reads per pixel instead of dozens of noise evaluations. Every noise
 * frequency divides the tile, so the texture repeats without seams.
 */
function fibreTexture(): THREE.Data3DTexture {
  if (fibreTex) return fibreTex
  const n = periodicNoise(1)
  const data = new Uint8Array(RES * RES * RES * 4)
  const ridge = (x: number, y: number, z: number, p: number) => 1 - Math.abs(n(x, y, z, p) * 2 - 1)
  let o = 0
  for (let k = 0; k < RES; k++) {
    for (let j = 0; j < RES; j++) {
      for (let i = 0; i < RES; i++) {
        const x = (i / RES) * TILE, y = (j / RES) * TILE, z = (k / RES) * TILE
        const wx = n(x * 0.25, y * 0.25, z * 0.25, 2)
        const wy = n(x * 0.25 + 7, y * 0.25, z * 0.25, 2)
        const wz = n(x * 0.25, y * 0.25 + 3, z * 0.25, 2)
        const r = ridge(x + wx * 2, y + wy * 2, z + wz * 2, TILE)
        const a = ridge(x + wx * 6, y + wy * 6, z + wz * 6, TILE)
        const g = ridge(z * 2 + wx * 2.6 + 11, x * 2 + wy * 2.6, y * 2 + wz * 2.6, TILE * 2)
        const b = n(x * 4 + 5, y * 4, z * 4, TILE * 4)
        data[o++] = r * 255
        data[o++] = g * 255
        data[o++] = b * 255
        data[o++] = a * 255
      }
    }
  }
  const t = new THREE.Data3DTexture(data, RES, RES, RES)
  t.format = THREE.RGBAFormat
  t.type = THREE.UnsignedByteType
  t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping
  t.minFilter = THREE.LinearFilter
  t.magFilter = THREE.LinearFilter
  t.unpackAlignment = 1
  t.needsUpdate = true
  fibreTex = t
  return t
}

const vertexShader = /* glsl */ `
  uniform float uShells;
  uniform float uFuzz;
  varying vec3 vObj;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying float vLayer;

  void main() {
    float layer = float(gl_InstanceID) / max(uShells - 1.0, 1.0);
    vec3 n = normalize(normal);
    // outer shells droop very slightly, like loose fibres
    vec3 pos = position + n * (layer * uFuzz) + vec3(0.0, -0.15, 0.0) * layer * layer * uFuzz;
    vObj = position;
    vLayer = layer;
    vec4 world = modelMatrix * vec4(pos, 1.0);
    vWorldPos = world.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * n);
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`

const fragmentShader = /* glsl */ `
  uniform vec3 uColor;
  uniform vec3 uColor2;
  uniform vec3 uSss;
  uniform float uFiberScale;
  uniform float uBump;
  uniform float uRim;
  uniform float uCurly;
  uniform float uHardAlpha;
  uniform vec3 uKey; uniform vec3 uKeyColor;
  uniform vec3 uFill; uniform vec3 uFillColor;
  uniform vec3 uSky; uniform vec3 uGround;
  uniform vec4 uSpots[${MAX_SPOTS}];
  uniform vec4 uSpotColors[${MAX_SPOTS}];
  uniform int uSpotCount;
  uniform vec3 uYShade;
  uniform highp sampler3D uFibres;

  varying vec3 vObj;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying float vLayer;

  // Fibre field baked into a tiling 3D texture (see fibreTexture):
  // r = gently warped ridges, a = strongly warped (curly), g = cross ridges, b = fine noise
  float fibresAt(vec3 q) {
    vec4 t = texture(uFibres, q * ${(1 / TILE).toFixed(6)});
    float a = mix(t.r, t.a, uCurly);
    float f = pow(a, 3.0 + uCurly * 3.0) * 0.65 + pow(t.g, 4.0) * 0.45 + t.b * 0.18;
    return clamp(f, 0.0, 1.0);
  }

  void main() {
    vec3 q = vObj * uFiberScale;
    float f = fibresAt(q);

    // shells: keep only dense fibres, thinning toward the tips
    float alpha = 1.0;
    if (vLayer > 0.0) {
      float threshold = 0.18 + vLayer * 0.62;
      alpha = smoothstep(threshold - 0.06, threshold + 0.06, f);
      // felt reads smooth face-on and fuzzy at the silhouette
      float facing = abs(dot(normalize(vWorldNormal), normalize(cameraPosition - vWorldPos)));
      alpha *= mix(1.0, 0.18, facing * facing);
      if (uHardAlpha > 0.5) alpha = step(0.5, alpha);
      if (alpha < 0.02) discard;
    }

    // albedo: two wools blended by a slow and a fine noise, plus tint spots
    float slow = texture(uFibres, q * 0.004).b;
    vec3 albedo = mix(uColor, uColor2, smoothstep(0.25, 0.85, slow * 0.6 + f * 0.5));
    for (int i = 0; i < ${MAX_SPOTS}; i++) {
      if (i >= uSpotCount) break;
      float d = length(vObj - uSpots[i].xyz) / uSpots[i].w;
      float w = exp(-d * d * 2.2) * uSpotColors[i].a;
      albedo = mix(albedo, uSpotColors[i].rgb, clamp(w, 0.0, 1.0));
    }
    if (uYShade.z > 0.0) albedo *= 1.0 - uYShade.z * smoothstep(uYShade.x, uYShade.y, vObj.y);

    // fibre bump: tilt the normal with the noise gradient
    // only the solid layer gets the full fibre bump; loose fibres use a cheap tilt
    vec3 grad = vec3(f - 0.5) * 0.25;
    if (vLayer == 0.0) {
      float e = 0.35;
      grad = vec3(fibresAt(q + vec3(e,0,0)), fibresAt(q + vec3(0,e,0)), fibresAt(q + vec3(0,0,e))) - f;
    }
    vec3 N = normalize(normalize(vWorldNormal) - grad * uBump);
    vec3 V = normalize(cameraPosition - vWorldPos);

    float ndl = dot(N, uKey);
    float wrap = clamp((ndl + 0.25) / 1.25, 0.0, 1.0);
    float sssBand = clamp(pow(wrap, 0.5) - wrap, 0.0, 1.0) * 1.3;
    float fillW = clamp((dot(N, uFill) + 0.3) / 1.3, 0.0, 1.0);
    vec3 ambient = mix(uGround, uSky, N.y * 0.5 + 0.5);
    float rim = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 2.6);

    // fibre occlusion: deep shells and dense mats are darker
    float ao = mix(0.7, 1.0, vLayer) * mix(0.9, 1.04, f);

    vec3 col = albedo * (ambient * 0.42 + uKeyColor * wrap * 1.75 + uFillColor * fillW * 0.16) * ao;
    col += albedo * uSss * sssBand * 0.9;
    col += mix(uFillColor, uKeyColor, 0.25) * rim * uRim * (0.45 + 0.55 * f) * albedo * 2.2;
    // tiny sheen on fibre tips facing the key
    col += uKeyColor * pow(clamp(dot(reflect(-uKey, N), V), 0.0, 1.0), 10.0) * 0.05 * f;

    gl_FragColor = vec4(col, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

export function feltMaterial(o: FeltOptions, hardAlpha: boolean): THREE.ShaderMaterial {
  const spots = (o.spots ?? []).slice(0, MAX_SPOTS)
  const spotVecs = Array.from({ length: MAX_SPOTS }, (_, i) =>
    spots[i] ? new THREE.Vector4(spots[i].at.x, spots[i].at.y, spots[i].at.z, spots[i].radius) : new THREE.Vector4(),
  )
  const spotCols = Array.from({ length: MAX_SPOTS }, (_, i) => {
    if (!spots[i]) return new THREE.Vector4()
    const c = new THREE.Color(spots[i].color)
    return new THREE.Vector4(c.r, c.g, c.b, spots[i].strength)
  })
  const shells = o.shells ?? 16
  const m = new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms: {
      uShells: { value: shells },
      uFuzz: { value: o.fuzz ?? 0.014 },
      uColor: { value: new THREE.Color(o.color) },
      uColor2: { value: new THREE.Color(o.color2 ?? o.color) },
      uSss: { value: new THREE.Color(o.sss ?? '#000000') },
      uFiberScale: { value: o.fiberScale ?? 60 },
      uBump: { value: o.bump ?? 0.9 },
      uRim: { value: o.rim ?? 1 },
      uCurly: { value: o.curly ?? 0 },
      uHardAlpha: { value: hardAlpha ? 1 : 0 },
      uKey: { value: LIGHT.key },
      uKeyColor: { value: LIGHT.keyColor },
      uFill: { value: LIGHT.fill },
      uFillColor: { value: LIGHT.fillColor },
      uSky: { value: LIGHT.skyColor },
      uGround: { value: LIGHT.groundColor },
      uSpots: { value: spotVecs },
      uSpotColors: { value: spotCols },
      uSpotCount: { value: spots.length },
      uYShade: { value: new THREE.Vector3(...(o.yShade ?? [0, 1, 0])) },
      uFibres: { value: fibreTexture() },
    },
  })
  m.alphaToCoverage = !hardAlpha
  m.userData.shells = shells
  return m
}

/** Wraps a geometry so it draws once per shell. */
export function feltMesh(geometry: THREE.BufferGeometry, material: THREE.ShaderMaterial): THREE.Mesh {
  const g = new THREE.InstancedBufferGeometry()
  g.index = geometry.index
  for (const [name, attr] of Object.entries(geometry.attributes)) g.setAttribute(name, attr)
  g.instanceCount = material.userData.shells as number
  geometry.computeBoundingSphere()
  g.boundingSphere = geometry.boundingSphere!.clone()
  g.boundingSphere.radius += (material.uniforms.uFuzz.value as number) * 2
  return new THREE.Mesh(g, material)
}
