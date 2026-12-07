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
  key: new THREE.Vector3(-0.38, 0.5, 1.0).normalize(),
  keyColor: new THREE.Color('#fff1e2'),
  fill: new THREE.Vector3(0.85, 0.1, -0.35).normalize(),
  fillColor: new THREE.Color('#ff2a3a'),
  skyColor: new THREE.Color('#8c7270'),
  groundColor: new THREE.Color('#40141a'),
}

/**
 * Shadow from the key light, shared by every felt material. The renderer's
 * shadow pass fills the map; `bindShadow` points these uniforms at it.
 */
export const SHADOW = {
  map: { value: null as THREE.Texture | null },
  matrix: { value: new THREE.Matrix4() },
  texel: { value: 1 / 1024 },
  on: { value: 0 },
}

export function bindShadow(light: THREE.DirectionalLight) {
  SHADOW.matrix.value = light.shadow.matrix
  SHADOW.texel.value = 1 / light.shadow.mapSize.x
  Object.defineProperty(SHADOW.map, 'value', { get: () => light.shadow.map?.depthTexture ?? null, configurable: true })
  SHADOW.on.value = 1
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
  /** how strongly the fibre pattern shows in the colour (0 velvet-smooth, 1 coarse) */
  grain?: number
  /** how much loose fibre shows face-on (silhouette fuzz is always full) */
  faceFuzz?: number
  /** soft velvet glow where the felt turns away from you */
  sheen?: number
  /** red glow where backlight passes through thin parts (ears, nose) */
  translucency?: number
  /** this part casts a shadow from the key light */
  castShadow?: boolean
  /** the geometry carries aEdge (1 inside, 0 at the border): fibres thin out toward it */
  edge?: boolean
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
  attribute float aAO;
  attribute float aEdge;
  varying float vAO;
  varying float vEdge;
  uniform mat4 uShadowMatrix;
  uniform highp sampler2DShadow uShadowMap;
  uniform float uShadowOn;
  uniform float uTexelV;
  varying vec4 vShadow;
  varying float vShellShadow;
  varying vec3 vObj;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying float vLayer;

  void main() {
    #ifdef SHELLS
      float layer = float(gl_InstanceID + 1) / max(uShells - 1.0, 1.0);
    #else
      float layer = 0.0;
    #endif
    vec3 n = normalize(normal);
    // outer shells droop very slightly, like loose fibres
    vec3 pos = position + n * (layer * uFuzz) + vec3(0.0, -0.15, 0.0) * layer * layer * uFuzz;
    vObj = position;
    vLayer = layer;
    vAO = aAO;
    vEdge = aEdge;
    vec4 world = modelMatrix * vec4(pos, 1.0);
    vWorldPos = world.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * n);
    vShadow = uShadowMatrix * vec4(world.xyz + vWorldNormal * 0.012, 1.0);
    // loose fibres take their shadow per vertex (one tap); the solid layer does it per pixel
    vShellShadow = 1.0;
    if (layer > 0.0 && uShadowOn > 0.5) {
      vec3 c = vShadow.xyz / vShadow.w;
      if (c.x > 0.0 && c.x < 1.0 && c.y > 0.0 && c.y < 1.0 && c.z < 1.0) {
        float r = uTexelV * 3.5;
        float z = c.z - 0.0006;
        vShellShadow = 0.25 * (
          texture(uShadowMap, vec3(c.xy + vec2(-r, -0.4 * r), z)) + texture(uShadowMap, vec3(c.xy + vec2(0.4 * r, -r), z)) +
          texture(uShadowMap, vec3(c.xy + vec2(r, 0.4 * r), z)) + texture(uShadowMap, vec3(c.xy + vec2(-0.4 * r, r), z)));
      }
    }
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
  uniform highp sampler2DShadow uShadowMap;
  uniform float uShadowOn;
  uniform float uTexel;
  uniform float uTrans;
  uniform float uGrain;
  uniform float uFaceFuzz;

  varying vec4 vShadow;
  varying float vShellShadow;
  varying vec3 vObj;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying float vLayer;
  varying float vAO;
  varying float vEdge;
  uniform float uSheen;

  // Fibre field baked into a tiling 3D texture (see fibreTexture):
  // r = gently warped ridges, a = strongly warped (curly), g = cross ridges, b = fine noise
  float fibresAt(vec3 q) {
    vec4 t = texture(uFibres, q * ${(1 / TILE).toFixed(6)});
    float a = mix(t.r, t.a, uCurly);
    float f = pow(a, 3.0 + uCurly * 3.0) * 0.65 + pow(t.g, 4.0) * 0.45 + t.b * 0.18;
    return clamp(f, 0.0, 1.0);
  }

  // soft key-light shadow: 4 hardware-filtered taps
  float keyShadow() {
    if (uShadowOn < 0.5) return 1.0;
    vec3 c = vShadow.xyz / vShadow.w;
    if (c.x < 0.0 || c.x > 1.0 || c.y < 0.0 || c.y > 1.0 || c.z > 1.0) return 1.0;
    float r = uTexel * 3.5;
    float z = c.z - 0.0006;
    return 0.25 * (
      texture(uShadowMap, vec3(c.xy + vec2(-r, -0.4 * r), z)) +
      texture(uShadowMap, vec3(c.xy + vec2(0.4 * r, -r), z)) +
      texture(uShadowMap, vec3(c.xy + vec2(r, 0.4 * r), z)) +
      texture(uShadowMap, vec3(c.xy + vec2(-0.4 * r, r), z)));
  }

  void main() {
    vec3 q = vObj * uFiberScale;
    float f = fibresAt(q);

    // patches (hair cap, beard) end in a ragged felted border, not a cut line:
    // the solid layer stops where the fibres get sparse, the shells reach a little past it
    float cut = 0.0;
    float alpha = 1.0;
    #ifdef EDGE
      cut = vEdge - (0.1 + 0.5 * (1.0 - f));
      #ifndef SHELLS
        // blended over about a pixel, so the border and any patchiness don't crawl as the head turns
        float aa = max(fwidth(cut), 0.03);
        alpha = smoothstep(-aa, aa, cut);
        if (alpha < 0.02) discard;
      #endif
    #endif

    // shells: keep only dense fibres, thinning toward the tips
    #ifdef SHELLS
    if (vLayer > 0.0) {
      float threshold = 0.18 + vLayer * 0.62;
      alpha = smoothstep(threshold - 0.06, threshold + 0.06, f);
      // felt reads smooth face-on and fuzzy at the silhouette
      float facing = abs(dot(normalize(vWorldNormal), normalize(cameraPosition - vWorldPos)));
      alpha *= mix(1.0, uFaceFuzz, smoothstep(0.15, 0.95, facing));
      // soft fibre edges, blended (alpha-to-coverage dithered into a visible grain)
      alpha *= 0.85;
      #ifdef EDGE
        alpha *= smoothstep(-0.16, 0.06, cut + 0.04);
      #endif
      if (alpha < 0.03) discard;
    }
    #endif

    // albedo: two wools blended by a slow and a fine noise, plus tint spots
    float slow = texture(uFibres, q * 0.004).b;
    vec3 albedo = mix(uColor, uColor2, smoothstep(0.25, 0.85, slow * 0.75 + f * 0.5 * uGrain));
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
    float wrap = clamp((ndl + 0.35) / 1.35, 0.0, 1.0);
    float sssBand = clamp(pow(wrap, 0.5) - wrap, 0.0, 1.0) * 1.3;
    float fillW = clamp((dot(N, uFill) + 0.3) / 1.3, 0.0, 1.0);
    vec3 ambient = mix(uGround, uSky, N.y * 0.5 + 0.5);
    float rim = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 2.6);

    // fibre occlusion: deep shells and dense mats are darker
    float matted = texture(uFibres, q * 0.021).r;
    float ao = mix(vAO, 1.0, vLayer * 0.5) * mix(0.86, 1.0, vLayer) * mix(1.0 - 0.12 * uGrain, 1.0 + 0.05 * uGrain, f) * mix(1.0 - 0.07 * uGrain, 1.0, matted);

    float sh = vLayer > 0.0 ? vShellShadow : keyShadow();
    vec3 col = albedo * (ambient * 0.42 + uKeyColor * wrap * 2.0 * mix(0.4, 1.0, sh) + uFillColor * fillW * 0.16) * ao;
    col += albedo * uSss * sssBand * 0.9 * mix(0.45, 1.0, sh);
    // light bleeding through thin felt at the silhouette (ears, nose, fingers of wool)
    float through = pow(clamp(dot(-N, uFill) * 0.5 + 0.5, 0.0, 1.0), 2.0);
    col += uSss * uFillColor * through * rim * uTrans * 1.6;
    col += mix(uFillColor, uKeyColor, 0.25) * rim * uRim * (0.45 + 0.55 * f) * albedo * 2.2;
    // tiny sheen on fibre tips facing the key
    col += uKeyColor * pow(clamp(dot(reflect(-uKey, N), V), 0.0, 1.0), 10.0) * 0.05 * f * sh;
    // velvet sheen: loose surface fibres catch the key light where the felt turns away
    float grazing = 1.0 - clamp(dot(N, V), 0.0, 1.0);
    col += mix(albedo, vec3(1.0), 0.4) * uKeyColor * pow(grazing, 2.2) * wrap * mix(0.5, 1.0, sh) * uSheen;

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
  const uniforms = {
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
    uShadowMap: SHADOW.map,
    uShadowMatrix: SHADOW.matrix,
    uShadowOn: SHADOW.on,
    uTexel: SHADOW.texel,
    uTexelV: SHADOW.texel,
    uTrans: { value: o.translucency ?? 0 },
    uGrain: { value: o.grain ?? 1 },
    uSheen: { value: o.sheen ?? 0.35 },
    uFaceFuzz: { value: o.faceFuzz ?? 0.18 },
  }
  // two programs over the same uniforms: the solid layer has no discard, so the GPU
  // can reject hidden pixels early; the shells (with discard) are drawn after it
  const edge: Record<string, string> = o.edge ? { EDGE: '' } : {}
  const m = new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms, defines: { SHELLS: '', ...edge }, transparent: true, depthWrite: true })
  // a patch's solid layer blends at its ragged border, so it draws with the transparent pass
  const base = new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms, defines: edge, transparent: Boolean(o.edge), depthWrite: true })
  m.userData.base = base
  void hardAlpha // fibres are solid-or-nothing now, so no alpha-to-coverage either way
  m.userData.shells = shells
  m.userData.castShadow = o.castShadow ?? false
  return m
}

/** Wraps a geometry so it draws once per shell. */
export function feltMesh(geometry: THREE.BufferGeometry, material: THREE.ShaderMaterial): THREE.Mesh {
  for (const name of ['aAO', 'aEdge']) {
    if (!geometry.attributes[name]) {
      geometry.setAttribute(name, new THREE.BufferAttribute(new Float32Array(geometry.attributes.position.count).fill(1), 1))
    }
  }
  const base = new THREE.Mesh(geometry, material.userData.base as THREE.ShaderMaterial)
  base.castShadow = Boolean(material.userData.castShadow)
  const g = new THREE.InstancedBufferGeometry()
  g.index = geometry.index
  for (const [name, attr] of Object.entries(geometry.attributes)) g.setAttribute(name, attr)
  g.instanceCount = (material.userData.shells as number) - 1
  geometry.computeBoundingSphere()
  g.boundingSphere = geometry.boundingSphere!.clone()
  g.boundingSphere.radius += (material.uniforms.uFuzz.value as number) * 2
  const shells = new THREE.Mesh(g, material)
  shells.renderOrder = 1
  base.add(shells)
  return base
}
