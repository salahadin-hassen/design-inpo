import * as THREE from 'three'
import { feltMaterial, feltMesh, type FeltOptions } from './felt'
import { strays, type StrayOptions } from './strays'
import { blobs, headGeometry, headPatch, mergeAll, rng, surf } from './head'

/**
 * The felt character: a needle-felted puppet with short coily black hair,
 * medium-brown wool skin, a thin moustache and chin beard, round glasses and
 * a black hoodie. Built from primitives at load time, no model files.
 */

const COLORS = {
  skin: { color: '#73503a', color2: '#7c5640', sss: '#9c4632' },
  hair: { color: '#121010', color2: '#2a201b', sss: '#2a0e0c' },
  hoodie: { color: '#1b1b1e', color2: '#2b2a2f', sss: '#2a0c10' },
}

const deg = THREE.MathUtils.degToRad

/** Pitch of the hairline at a given |yaw|, in degrees: a neat line-up with short sideburns. */
function hairline(absYaw: number): number {
  const pts: [number, number][] = [
    [0, 37], [30, 38], [48, 33], [62, 18], [72, -6], [80, -12], [86, 12], [100, 10], [125, -18], [150, -30], [180, -34],
  ]
  for (let i = 1; i < pts.length; i++) {
    const [y1, p1] = pts[i]
    const [y0, p0] = pts[i - 1]
    if (absYaw <= y1) return p0 + ((p1 - p0) * (absYaw - y0)) / (y1 - y0)
  }
  return -34
}
const inHair = (yaw: number, pitch: number) => pitch > hairline(Math.abs(yaw))

function eyeTexture(): THREE.CanvasTexture {
  // Equirectangular: the top rows wrap the front pole, where the iris sits.
  const w = 512
  const h = 256
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const g = c.getContext('2d')!
  const white = g.createLinearGradient(0, 0, 0, h)
  white.addColorStop(0, '#efe8df')
  white.addColorStop(0.22, '#e6dccf')
  white.addColorStop(0.4, '#c9b0a3')
  white.addColorStop(1, '#9e7f74')
  g.fillStyle = white
  g.fillRect(0, 0, w, h)
  const irisRow = h * (36 / 180)
  const pupilRow = h * (15 / 180)
  const iris = g.createLinearGradient(0, 0, 0, irisRow)
  iris.addColorStop(0, '#1d0f07')
  iris.addColorStop(0.45, '#4a2a15')
  iris.addColorStop(0.8, '#6b3d1d')
  iris.addColorStop(1, '#2a160b')
  g.fillStyle = iris
  g.fillRect(0, 0, w, irisRow)
  // radial striations become vertical strokes in this projection
  const r = rng(7)
  for (let i = 0; i < 260; i++) {
    const x = r() * w
    g.strokeStyle = r() > 0.5 ? 'rgba(140,85,40,0.35)' : 'rgba(20,10,4,0.35)'
    g.lineWidth = 1 + r() * 2
    g.beginPath()
    g.moveTo(x, pupilRow * (0.6 + r() * 0.5))
    g.lineTo(x + (r() - 0.5) * 6, irisRow * (0.7 + r() * 0.3))
    g.stroke()
  }
  g.fillStyle = '#050302'
  g.fillRect(0, 0, w, pupilRow)
  const limbus = g.createLinearGradient(0, irisRow - 8, 0, irisRow + 6)
  limbus.addColorStop(0, 'rgba(15,8,4,0)')
  limbus.addColorStop(0.5, 'rgba(15,8,4,0.9)')
  limbus.addColorStop(1, 'rgba(15,8,4,0)')
  g.fillStyle = limbus
  g.fillRect(0, irisRow - 8, w, 14)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 4
  return t
}

export interface CharacterRig {
  root: THREE.Group
  head: THREE.Object3D
  /** loose fibres: alpha-to-coverage with MSAA, plain blending without */
  setMsaa(on: boolean): void
  update(dt: number, t: number, input: RigInput): void
  dispose(): void
}

export interface RigInput {
  /** world point to look at */
  target: THREE.Vector3
  joy: number
  /** seconds since the last nod was requested */
  nodAge: number
  /** seconds since the last wink was requested */
  winkAge: number
  calm: boolean
}

export function buildCharacter(hardAlpha: boolean): CharacterRig {
  const disposables: { dispose(): void }[] = []
  const felt = (o: FeltOptions) => {
    const m = feltMaterial(o, hardAlpha)
    disposables.push(m, m.userData.base as THREE.Material)
    return m
  }
  const strayMaterials: THREE.ShaderMaterial[] = []
  const fuzz = (g: THREE.BufferGeometry, o: StrayOptions) => {
    const f = strays(g, { ...o, hardAlpha })
    disposables.push(f.material as THREE.Material)
    strayMaterials.push(f.material as THREE.ShaderMaterial)
    return f
  }
  const mesh = (g: THREE.BufferGeometry, m: THREE.ShaderMaterial) => {
    disposables.push(g)
    return feltMesh(g, m)
  }

  const root = new THREE.Group()
  const body = new THREE.Group()
  const neck = new THREE.Group()
  const head = new THREE.Group()
  const face = new THREE.Group()
  root.add(body)
  body.add(neck)
  neck.add(head)
  head.position.set(0, 0.45, -0.04)
  head.add(face)
  face.position.set(0, 0.55, 0.06)

  // ---------- skin ----------
  const eyeL = surf(-22, 6)
  const eyeR = surf(22, 6)
  const eyeCenter = (s: typeof eyeL) => s.point.clone().addScaledVector(s.normal, -0.055)
  const nose = surf(0, -10)
  const noseBulb = nose.point.clone().addScaledVector(nose.normal, 0.068)
  const skin = felt({
    ...COLORS.skin,
    fuzz: 0.012,
    fiberScale: 120,
    bump: 0.07,
    rim: 0.45,
    shells: 9,
    grain: 0.55,
    faceFuzz: 0.07,
    sheen: 0.55,
    castShadow: true,
    translucency: 0.2,
    spots: [
      { at: surf(-34, -16).point, radius: 0.16, color: '#b0503c', strength: 0.32 },
      { at: surf(34, -16).point, radius: 0.16, color: '#b0503c', strength: 0.32 },
      { at: eyeCenter(eyeL), radius: 0.14, color: '#583422', strength: 0.3 },
      { at: eyeCenter(eyeR), radius: 0.14, color: '#583422', strength: 0.3 },
      { at: surf(-90, -4).point, radius: 0.09, color: '#5a3220', strength: 0.45 },
      { at: surf(90, -4).point, radius: 0.09, color: '#5a3220', strength: 0.45 },
      { at: noseBulb, radius: 0.1, color: '#a35a40', strength: 0.35 },
    ],
  })

  const noseParts: THREE.BufferGeometry[] = []
  const bulb = new THREE.SphereGeometry(0.108, 32, 24)
  bulb.scale(1, 0.86, 1.08)
  bulb.translate(noseBulb.x, noseBulb.y, noseBulb.z)
  noseParts.push(bulb)
  const bridgeItems = []
  for (let p = 10; p >= -6; p -= 2) {
    const s = surf(0, p)
    bridgeItems.push({ at: s.point.clone().addScaledVector(s.normal, 0.008 + (10 - p) * 0.0022), r: 0.045 - (10 - p) * 0.0006 })
  }
  noseParts.push(blobs(bridgeItems, 16))
  // soft nostril wings, tucked into the bulb so the nose stays one round shape
  noseParts.push(
    blobs(
      [-1, 1].map((s) => {
        const w = surf(6.5 * s, -14)
        return { at: w.point.clone().addScaledVector(w.normal, 0.018), r: 0.042, normal: w.normal, flat: 0.7 }
      }),
      18,
    ),
  )
  const ears = [-1, 1].map((s) => {
    const e = surf(89 * s, -4)
    const g = new THREE.SphereGeometry(0.165, 28, 20)
    g.scale(0.42, 1, 0.72)
    g.rotateY(deg(-12 * s))
    const at = e.point.clone().addScaledVector(e.normal, 0.025)
    at.z -= 0.03
    g.translate(at.x, at.y, at.z)
    return g
  })
  const headGeo = mergeAll([headGeometry(), ...noseParts, ...ears])
  const headSkin = mesh(headGeo, skin)
  face.add(headSkin)

  const neckGeo = new THREE.CylinderGeometry(0.15, 0.16, 0.62, 40, 8, true)
  neckGeo.translate(0, 0.4, -0.06)
  neckGeo.deleteAttribute('uv')
  const neckSkin = felt({ ...COLORS.skin, fuzz: 0.01, fiberScale: 120, bump: 0.07, grain: 0.55, faceFuzz: 0.07, rim: 0.7, shells: 6, castShadow: true, translucency: 0.4, yShade: [0.3, 0.7, 0.45] })
  neck.add(mesh(neckGeo, neckSkin))

  // ---------- eyes ----------
  const eyeTex = eyeTexture()
  disposables.push(eyeTex)
  const eyeMat = new THREE.MeshPhysicalMaterial({
    map: eyeTex,
    roughness: 0.12,
    clearcoat: 1,
    clearcoatRoughness: 0.04,
    envMapIntensity: 0.9,
  })
  disposables.push(eyeMat)
  const eyeGeo = new THREE.SphereGeometry(0.122, 48, 32)
  eyeGeo.rotateX(Math.PI / 2) // texture's top pole (iris) now faces +z
  disposables.push(eyeGeo)
  const lidGeo = new THREE.SphereGeometry(0.13, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2)
  lidGeo.deleteAttribute('uv')
  const lidMat = felt({ ...COLORS.skin, fuzz: 0.008, fiberScale: 120, bump: 0.07, grain: 0.55, faceFuzz: 0.07, rim: 0.7, shells: 6, castShadow: true })

  const eyes = [eyeL, eyeR].map((s, i) => {
    const side = i === 0 ? -1 : 1
    const socket = new THREE.Group()
    socket.position.copy(eyeCenter(s))
    socket.rotation.y = deg(7 * side)
    const ball = new THREE.Mesh(eyeGeo, eyeMat)
    ball.receiveShadow = true
    socket.add(ball)
    const lid = mesh(lidGeo.clone(), lidMat)
    socket.add(lid)
    face.add(socket)
    return { ball, lid }
  })
  disposables.push(lidGeo)

  // ---------- brows ----------
  // matted wool: broad curly swirls with a soft sheen, not a bristle brush
  const hair = felt({ ...COLORS.hair, color: '#17110d', color2: '#45311f', sss: '#1c0f09', fuzz: 0.018, fiberScale: 52, curly: 1, bump: 1.15, grain: 0.7, faceFuzz: 0.35, sheen: 0.65, rim: 1.2, shells: 8, castShadow: true, edge: true })
  const browMat = felt({ ...COLORS.hair, color: '#1c1410', color2: '#33241b', fuzz: 0.01, fiberScale: 110, curly: 0.4, bump: 0.8, grain: 0.7, faceFuzz: 0.4, rim: 1, shells: 6, castShadow: true })
  const brows = [-1, 1].map((side) => {
    const items = []
    for (let k = 0; k <= 12; k++) {
      const t = k / 12
      const yaw = side * (7 + 30 * t)
      const pitch = 21.5 + 3.2 * Math.sin(Math.PI * t) - 2.5 * t
      const s = surf(yaw, pitch)
      items.push({ at: s.point.clone().addScaledVector(s.normal, 0.012), r: 0.034 * (1 - 0.4 * t), normal: s.normal, flat: 0.55 })
    }
    const g = new THREE.Group()
    const browGeo = blobs(items, 6)
    g.add(mesh(browGeo, browMat))
    g.add(fuzz(browGeo, { count: 140, length: [0.008, 0.022], width: 0.0016, color: '#2a1d17', alpha: 0.85, seed: 30 + side }))
    face.add(g)
    return g
  })

  // ---------- hair: felted scalp + long swept locks ----------
  // Like the reference: thick rolled locks of matted wool sweeping across the top
  // from a side part, more volume up front, the ends tucked and tapered.
  face.add(mesh(headPatch(inHair, 0.03, 96, 3), hair))
  const r = rng(42)
  const toAngles = (d: THREE.Vector3) => [
    THREE.MathUtils.radToDeg(Math.atan2(d.x, d.z)),
    Math.min(THREE.MathUtils.radToDeg(Math.asin(THREE.MathUtils.clamp(d.y, -1, 1))), 86),
  ] as const
  const lockGeos: THREE.BufferGeometry[] = []
  /** a tapered roll of wool along directions on the head, `lift(t)` above the scalp */
  const lock = (dirs: THREE.Vector3[], radius: number, lift: (t: number) => number) => {
    const pts: THREE.Vector3[] = []
    const normals: THREE.Vector3[] = []
    dirs.forEach((d, k) => {
      const t = k / (dirs.length - 1)
      const [yaw, pitch] = toAngles(d)
      const sp = surf(yaw, pitch)
      pts.push(sp.point.addScaledVector(sp.normal, lift(t)))
      normals.push(sp.normal)
    })
    const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal')
    const SEG = 48
    const RAD = 12
    const g = new THREE.TubeGeometry(curve, SEG, 1, RAD)
    g.deleteAttribute('uv')
    const pos = g.attributes.position as THREE.BufferAttribute
    const nrm = g.attributes.normal as THREE.BufferAttribute
    const ao = new Float32Array(pos.count)
    const c = new THREE.Vector3()
    const v = new THREE.Vector3()
    const n = new THREE.Vector3()
    const phase = r() * 6.28
    for (let a = 0; a <= SEG; a++) {
      const t = a / SEG
      curve.getPointAt(t, c)
      // full in the middle, rounded at the root, a soft point at the tip; slightly lumpy
      const taper = Math.min(1, Math.sqrt(t / 0.12)) * (1 - Math.pow(t, 2.2) * 0.75)
      const lumpy = 1 + 0.12 * Math.sin(t * 17 + phase) + 0.06 * Math.sin(t * 41 + phase * 2)
      const head = normals[Math.min(Math.round(t * (normals.length - 1)), normals.length - 1)]
      for (let b = 0; b <= RAD; b++) {
        const k = a * (RAD + 1) + b
        v.fromBufferAttribute(pos, k).sub(c)
        n.fromBufferAttribute(nrm, k)
        // a bit flattened against the head, like pressed felt
        const out = n.dot(head)
        v.addScaledVector(head, -out * 0.22 * v.length())
        v.multiplyScalar(radius * Math.max(taper, 0.08) * lumpy)
        pos.setXYZ(k, c.x + v.x, c.y + v.y, c.z + v.z)
        // the underside, pressed into the hair beneath, stays in shadow
        ao[k] = 0.5 + 0.5 * THREE.MathUtils.smoothstep(out, -0.6, 0.5)
      }
    }
    g.setAttribute('aAO', new THREE.BufferAttribute(ao, 1))
    g.computeVertexNormals()
    lockGeos.push(g)
  }
  const keepDir = (d: THREE.Vector3) => {
    const [yaw, pitch] = toAngles(d)
    return pitch - hairline(Math.abs(yaw)) > -3
  }
  /** samples an arc, keeping only the run that lies inside the hair */
  const arc = (f: (u: number) => THREE.Vector3, u0: number, u1: number, n = 14) => {
    const out: THREE.Vector3[] = []
    for (let k = 0; k <= n; k++) {
      const d = f(u0 + ((u1 - u0) * k) / n).normalize()
      if (keepDir(d)) out.push(d)
      else if (out.length) break
    }
    return out
  }
  // rows over the top, front to back, each sweeping from his right (the part) to his left
  const ROWS = 9
  for (let row = 0; row < ROWS; row++) {
    const z0 = 0.8 - (1.7 * row) / (ROWS - 1)
    const front = THREE.MathUtils.smoothstep(z0, 0.1, 0.75)
    const ring = Math.sqrt(Math.max(1 - z0 * z0, 0.05))
    for (const [u0, u1] of [[-0.95, 0.15], [-0.15, 1.0]] as const) {
      const jit = (r() - 0.5) * 0.12
      const wob = r() * 6.28
      const dirs = arc((u) => {
        const x = u * ring
        const y = Math.sqrt(Math.max(ring * ring - x * x, 0))
        return new THREE.Vector3(x, y, z0 + jit + 0.05 * Math.sin(u * 5 + wob))
      }, u0 + jit, u1 + jit)
      if (dirs.length < 4) continue
      const top = 0.09 + 0.1 * front
      lock(dirs, 0.1 + 0.035 * front + r() * 0.02, (t) => 0.035 + top * Math.sin(Math.PI * Math.min(1, t * 1.15)) + 0.025 * front * (1 - t))
    }
  }
  // the back and the sides below the crown: rows that wrap around, going down
  for (let row = 0; row < 5; row++) {
    const y0 = 0.32 - row * 0.16
    const rr = Math.sqrt(1 - y0 * y0)
    for (const side of [-1, 1]) {
      const dirs = arc((u) => new THREE.Vector3(Math.sin(u) * rr * side, y0 - 0.12 * Math.sin(u * 1.3), Math.cos(u) * rr), Math.PI * 0.98, Math.PI * 0.35 + r() * 0.15, 12)
      if (dirs.length < 4) continue
      lock(dirs, 0.085 + r() * 0.015, (t) => 0.04 + 0.04 * Math.sin(Math.PI * t))
    }
  }
  // the sweep at the front: a couple of locks rolling up off the forehead and over
  for (const [x, len] of [[-0.12, 1], [0.12, 0.85], [0.32, 0.7]] as const) {
    const dirs = arc((u) => new THREE.Vector3(x + u * 0.55, 0.55 + u * 0.4, 0.82 - u * 0.9), 0, len, 12)
    if (dirs.length >= 4) lock(dirs, 0.12, (t) => 0.07 + 0.18 * Math.sin(Math.PI * Math.min(1, t * 1.25)))
  }
  const curlGeo = mergeAll(lockGeos)
  face.add(mesh(curlGeo, hair))
  face.add(fuzz(curlGeo, { count: 3400, length: [0.025, 0.1], width: 0.0012, color: '#5a4131', alpha: 0.65, seed: 11, curl: 1.6, splay: 1.1 }))

  // ---------- moustache + beard ----------
  // Like the photo: a short full chin beard joined to a thin soul patch, a light
  // moustache, and patchy stubble that thins out up the jaw (no hard chinstrap).
  const wobble = (yaw: number, pitch: number) =>
    Math.sin(yaw * 0.83 + pitch * 0.31) * 0.6 + Math.sin(yaw * 2.1 - pitch * 1.7) * 0.45 + Math.sin(pitch * 3.3 + yaw) * 0.3
  const inBeard = (yaw: number, pitch: number) => {
    const a = Math.abs(yaw)
    const w = wobble(yaw, pitch)
    // soul patch under the lip, widening into a rounded chin beard that wraps under the chin
    if (pitch < -45.5 + w * 0.5 && pitch > -90) {
      const grow = THREE.MathUtils.smoothstep(-pitch, 49.5, 58)
      const half = 3.5 + 16 * grow - Math.max(0, -pitch - 82) * 0.8
      if (a < half + w) return true
    }
    // moustache: thin, a little sparser at the corners
    if (a < 15 + w * 0.5) {
      const c = -30.2 + 5.5 * (yaw / 16) ** 2
      if (Math.abs(pitch - c) < 2 - 0.7 * (a / 16) + w * 0.08) return true
    }
    return false
  }
  // stubble: lower cheeks and jaw, from beside the chin up to the sideburns
  const stubbleTop = (a: number) => -47 + 37 * THREE.MathUtils.smoothstep(a, 15, 80)
  const inStubble = (yaw: number, pitch: number) => {
    const a = Math.abs(yaw)
    // never under the beard itself: two layers that close together fight when he turns
    return a < 84 && pitch < stubbleTop(a) + wobble(yaw, pitch) && pitch > -88 && !inBeard(yaw, pitch)
  }
  const stubbleWeight = (yaw: number, pitch: number) => {
    const a = Math.abs(yaw)
    // patchy (well under 0.6): fullest along the jaw line, thinning up the cheek and toward the ear
    const up = THREE.MathUtils.smoothstep(stubbleTop(a) - pitch, 0, 12)
    const side = 1 - 0.4 * THREE.MathUtils.smoothstep(a, 30, 82)
    return 0.47 * up * side + 0.04
  }
  const beardMat = felt({ ...COLORS.hair, color: '#140e0b', color2: '#2e2119', fuzz: 0.016, fiberScale: 105, curly: 0.9, bump: 1.1, grain: 0.9, faceFuzz: 0.8, sheen: 0.45, rim: 1, shells: 7, castShadow: true, edge: true })
  const stubbleMat = felt({ ...COLORS.hair, color: '#1d1410', color2: '#33251c', fuzz: 0.009, fiberScale: 95, curly: 0.6, bump: 0.8, grain: 0.9, faceFuzz: 0.9, sheen: 0.3, rim: 0.8, shells: 5, edge: true })
  // lifted clear of the skin's own fuzz (0.012) so the beard sits on top of it
  const beardGeo = headPatch(inBeard, 0.03, 200, 1.2)
  face.add(mesh(beardGeo, beardMat))
  face.add(fuzz(beardGeo, { count: 1100, length: [0.008, 0.03], width: 0.0012, color: '#3d2c22', alpha: 0.75, seed: 12, curl: 1.3 }))
  const stubbleGeo = headPatch(inStubble, 0.024, 200, 3, stubbleWeight)
  face.add(mesh(stubbleGeo, stubbleMat))
  // a light down of loose fibres over the skin, densest where it turns away (cheeks, jaw, ears)
  face.add(
    fuzz(headGeo, {
      count: 1600, length: [0.006, 0.02], width: 0.0014, color: '#9a6a4c', alpha: 0.55, seed: 13, curl: 0.7, splay: 1.1,
      keep: (p, n) => n.z < 0.75 || Math.sin(p.x * 913.1 + p.y * 377.7) > 0.3,
    }),
  )

  // ---------- mouth ----------
  const mouth = new THREE.Group()
  const mouthAt = surf(0, -37)
  mouth.position.copy(mouthAt.point)
  face.add(mouth)
  const smilePts: THREE.Vector3[] = []
  for (let k = 0; k <= 10; k++) {
    const yaw = -21 + (42 * k) / 10
    smilePts.push(surf(yaw, -37 + 11 * (yaw / 21) ** 2, 0.004).point.sub(mouthAt.point))
  }
  const smileCurve = new THREE.CatmullRomCurve3(smilePts)
  const lipLine = new THREE.TubeGeometry(smileCurve, 48, 0.011, 10)
  lipLine.deleteAttribute('uv')
  const ends = [smilePts[0], smilePts[smilePts.length - 1]].map((p) => {
    const g = new THREE.SphereGeometry(0.013, 12, 8)
    g.translate(p.x, p.y, p.z)
    return g
  })
  const lipMat = felt({ color: '#3a1912', color2: '#4a2219', sss: '#6a1a12', fuzz: 0.006, fiberScale: 90, bump: 0.5, rim: 0.4, shells: 5 })
  mouth.add(mesh(mergeAll([lipLine, ...ends]), lipMat))

  // ---------- glasses ----------
  const frameMat = new THREE.MeshStandardMaterial({ color: '#121212', metalness: 0.75, roughness: 0.26, envMapIntensity: 1.2 })
  // Clear lenses: no tint over the eyes, just a faint diagonal glint added on top.
  const lensMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    // add light to the colour only; leave coverage (alpha) untouched for the composite
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneFactor,
    blendSrcAlpha: THREE.ZeroFactor,
    blendDstAlpha: THREE.OneFactor,
    uniforms: { uTilt: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying float vFacing;
      void main() {
        vUv = uv;
        vec4 w = modelMatrix * vec4(position, 1.0);
        vec3 n = normalize(mat3(modelMatrix) * vec3(0.0, 0.0, 1.0));
        vFacing = abs(dot(n, normalize(cameraPosition - w.xyz)));
        gl_Position = projectionMatrix * viewMatrix * w;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTilt;
      varying vec2 vUv;
      varying float vFacing;
      void main() {
        vec2 p = vUv - 0.5;
        float d = p.x + p.y * 1.1 + uTilt;
        float streak = smoothstep(0.1, 0.0, abs(d - 0.18)) * 0.07 + smoothstep(0.035, 0.0, abs(d - 0.3)) * 0.05;
        float edge = smoothstep(0.38, 0.5, length(p)) * 0.05;
        float a = (streak + edge) * (1.15 - vFacing * 0.5);
        gl_FragColor = vec4(vec3(a), 0.0);
      }
    `,
  })
  disposables.push(frameMat, lensMat)
  const glasses = new THREE.Group()
  face.add(glasses)
  const rimR = 0.16
  const rimCenters = [eyeL, eyeR].map((s, i) => {
    const c = eyeCenter(s)
    c.z += 0.152
    c.x += i === 0 ? 0.008 : -0.008
    c.y += 0.004
    return c
  })
  for (const c of rimCenters) {
    const rimGeo = new THREE.TorusGeometry(rimR, 0.0072, 10, 72)
    rimGeo.translate(c.x, c.y, c.z)
    const rimMesh = new THREE.Mesh(rimGeo, frameMat)
    rimMesh.castShadow = true
    glasses.add(rimMesh)
    const lens = new THREE.Mesh(new THREE.CircleGeometry(rimR, 48), lensMat)
    lens.position.copy(c)
    glasses.add(lens)
    disposables.push(rimGeo, lens.geometry)
  }
  const [cl, cr] = rimCenters
  const bridge = new THREE.TubeGeometry(
    new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(cl.x + rimR * 0.94, cl.y + 0.04, cl.z),
      new THREE.Vector3(0, cl.y + 0.085, cl.z + 0.03),
      new THREE.Vector3(cr.x - rimR * 0.94, cr.y + 0.04, cr.z),
    ),
    24,
    0.0065,
    8,
  )
  glasses.add(new THREE.Mesh(bridge, frameMat))
  disposables.push(bridge)
  for (const [side, c] of [[-1, cl], [1, cr]] as const) {
    const pts = [
      new THREE.Vector3(c.x + side * rimR * 0.98, c.y + 0.03, c.z - 0.004),
      surf(side * 52, 9, 0.05).point,
      surf(side * 72, 6, 0.04).point,
      surf(side * 86, 2, 0.05).point,
      surf(side * 100, -6, 0.03).point,
    ]
    const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 48, 0.0062, 8)
    glasses.add(new THREE.Mesh(g, frameMat))
    disposables.push(g)
  }

  // ---------- hoodie ----------
  // A pullover hoodie: rounded shoulders with hanging sleeves and soft folds,
  // the hood folded down behind the neck with its rolled edges crossing at the
  // front, seams, and drawstrings coming out of metal eyelets.
  const cloth = felt({ ...COLORS.hoodie, color: '#18181b', color2: '#24232a', fuzz: 0.018, fiberScale: 58, bump: 0.6, grain: 0.6, faceFuzz: 0.05, rim: 1.3, sheen: 0.14, shells: 9, castShadow: true })
  const seamMat = felt({ color: '#0c0c0e', color2: '#141417', sss: '#100406', fuzz: 0.005, fiberScale: 140, bump: 0.6, grain: 0.4, faceFuzz: 0.2, rim: 0.6, sheen: 0.05, shells: 4 })

  // torso silhouette (radius by height), smoothed into a lookup so seams and strings can sit on it
  const profilePts = [
    [0.2, 0.06], [0.3, 0.0], [0.5, -0.07], [0.74, -0.16], [0.94, -0.3], [1.08, -0.47], [1.15, -0.7], [1.17, -1.0], [1.15, -1.6], [1.13, -3], [1.13, -6],
  ].map(([x, y]) => new THREE.Vector3(x, y, 0))
  const profileCurve = new THREE.CatmullRomCurve3(profilePts, false, 'centripetal')
  const profile = profileCurve.getSpacedPoints(80).map((v) => new THREE.Vector2(v.x, v.y))
  const DEPTH = 0.6 // front-to-back squash of the round lathe
  const radiusAt = (y: number) => {
    for (let k = 1; k < profile.length; k++) {
      const a = profile[k - 1]
      const b = profile[k]
      if (y <= a.y && y >= b.y) return a.x + ((b.x - a.x) * (y - a.y)) / (b.y - a.y || 1)
    }
    return profile[profile.length - 1].x
  }
  const fold = (phi: number, y: number) =>
    (0.014 * Math.sin(phi * 7 + y * 2.1) + 0.009 * Math.sin(phi * 13 - y * 3.7)) * THREE.MathUtils.smoothstep(-y, 0.25, 0.9)
  /** a point on the hoodie front/sides: phi 0 is centre front, positive to his left */
  const torsoAt = (phi: number, y: number, lift = 0) => {
    const r = radiusAt(y) + fold(phi, y) + lift
    return new THREE.Vector3(r * Math.sin(phi), y, r * Math.cos(phi) * DEPTH)
  }

  // seam of the lathe goes at the back (phiStart = pi), where it is never seen
  const torso = new THREE.LatheGeometry(profile, 96, Math.PI)
  torso.deleteAttribute('uv')
  {
    const pos = torso.attributes.position as THREE.BufferAttribute
    const v = new THREE.Vector3()
    for (let k = 0; k < pos.count; k++) {
      v.fromBufferAttribute(pos, k)
      const phi = Math.atan2(v.x, v.z)
      const r = Math.hypot(v.x, v.z)
      const rr = r + fold(phi, v.y)
      pos.setXYZ(k, rr * Math.sin(phi), v.y, rr * Math.cos(phi) * DEPTH)
    }
    torso.computeVertexNormals()
  }
  const sleeves = [-1, 1].map((side) => {
    const g = new THREE.CapsuleGeometry(0.26, 1.8, 10, 28)
    g.deleteAttribute('uv')
    g.rotateZ(side * 0.08)
    g.translate(side * 0.95, -1.5, -0.04)
    return g
  })
  // the hood, folded down: a soft mass behind the neck
  const hoodMass = new THREE.SphereGeometry(0.5, 40, 24)
  hoodMass.deleteAttribute('uv')
  hoodMass.scale(0.95, 0.48, 0.44)
  hoodMass.translate(0, 0.1, -0.34)
  // its rolled edges wrap the neck and cross over at the front (his right over his left)
  const hoodEdges = [-1, 1].map((side) => {
    const over = side > 0 ? 0.014 : 0
    const pts = [
      new THREE.Vector3(0, 0.15, -0.31),
      new THREE.Vector3(side * 0.2, 0.14, -0.24),
      new THREE.Vector3(side * 0.28, 0.1, -0.06),
      new THREE.Vector3(side * 0.22, 0.03, 0.12),
      new THREE.Vector3(side * 0.09, -0.05, 0.22 + over),
      new THREE.Vector3(-side * 0.04, -0.11, 0.25 + over),
      new THREE.Vector3(-side * 0.08, -0.22, 0.2),
    ]
    const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 64, 0.048, 16)
    g.deleteAttribute('uv')
    return g
  })
  const clothGeo = mergeAll([torso, ...sleeves, hoodMass, ...hoodEdges])
  body.add(mesh(clothGeo, cloth))
  body.add(fuzz(clothGeo, { count: 2600, length: [0.01, 0.035], width: 0.0016, color: '#38373e', alpha: 0.55, seed: 14, curl: 0.7, keep: (p) => p.y > -1.15 && Math.abs(p.x) < 0.8 }))

  // seams: shoulders, armholes and the top of the front pocket
  const seam = (pts: THREE.Vector3[], closed = false) => {
    const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, closed), pts.length * 6, 0.0075, 6, closed)
    g.deleteAttribute('uv')
    body.add(mesh(g, seamMat))
  }
  const deg2 = THREE.MathUtils.degToRad
  for (const side of [-1, 1]) {
    seam(Array.from({ length: 8 }, (_, k) => {
      const t = k / 7
      return torsoAt(side * deg2(60 + 30 * t), -0.1 - 0.36 * t, 0.004)
    }))
    seam(Array.from({ length: 14 }, (_, k) => {
      const t = k / 13
      return torsoAt(side * deg2(90 - 34 * Math.sin(t * Math.PI)), -0.46 - 0.62 * t, 0.004)
    }))
  }
  seam(Array.from({ length: 16 }, (_, k) => {
    const t = k / 15
    const phi = deg2(-46 + 92 * t)
    return torsoAt(phi, -1.55 - 0.18 * Math.abs(Math.sin(phi * 2.2)), 0.004)
  }))

  // drawstrings out of eyelets on the hood edge, lying on the chest
  const stringMat = felt({ color: '#d6d0c6', color2: '#c4bdb1', sss: '#5a3a30', fuzz: 0.005, fiberScale: 160, bump: 0.8, rim: 0.6, shells: 4 })
  const metal = new THREE.MeshStandardMaterial({ color: '#b9b4ab', metalness: 0.9, roughness: 0.3 })
  disposables.push(metal)
  for (const side of [-1, 1]) {
    const eyelet = new THREE.Vector3(side * 0.12, -0.035, 0.235 + (side > 0 ? 0.014 : 0) + 0.05)
    const ring = new THREE.TorusGeometry(0.019, 0.006, 8, 20)
    ring.translate(eyelet.x, eyelet.y, eyelet.z)
    body.add(new THREE.Mesh(ring, metal))
    disposables.push(ring)
    const pts = [eyelet.clone().add(new THREE.Vector3(0, -0.01, -0.01))]
    for (const [y, sway] of [[-0.16, 0.004], [-0.32, -0.006], [-0.48, 0.004]] as const) {
      const x = side * (0.12 + 0.03 * -y) + sway
      const r = radiusAt(y)
      pts.push(new THREE.Vector3(x, y, Math.sqrt(Math.max(r * r - x * x, 0)) * DEPTH + fold(Math.asin(x / r), y) + 0.022))
    }
    const curve = new THREE.CatmullRomCurve3(pts)
    const g = new THREE.TubeGeometry(curve, 40, 0.012, 8)
    g.deleteAttribute('uv')
    body.add(mesh(g, stringMat))
    const end = curve.getPoint(1)
    const tip = new THREE.CylinderGeometry(0.015, 0.015, 0.07, 12)
    tip.translate(end.x, end.y - 0.03, end.z)
    body.add(new THREE.Mesh(tip, metal))
    disposables.push(tip)
  }

  // ---------- animation state ----------
  const s = {
    headYaw: 0,
    headPitch: 0,
    eyeYaw: 0,
    eyePitch: 0,
    blink: 0,
    nextBlink: 1.5,
    blinkT: -1,
    joy: 0,
    lastTargetYaw: 0,
  }
  const headWorld = new THREE.Vector3()
  const ease = (k: number, dt: number) => 1 - Math.exp(-k * dt)

  function update(dt: number, t: number, input: RigInput) {
    head.getWorldPosition(headWorld)
    headWorld.y += 0.55
    const to = input.target.clone().sub(headWorld)
    const wantYaw = Math.atan2(to.x, to.z)
    const wantPitch = Math.atan2(to.y, Math.hypot(to.x, to.z))
    const yaw = THREE.MathUtils.clamp(wantYaw, -0.8, 0.8)
    const pitch = THREE.MathUtils.clamp(wantPitch, -0.32, 0.38)

    // eyes snap ahead, the head follows, the body barely turns
    s.headYaw += (yaw * 0.78 - s.headYaw) * ease(4.2, dt)
    s.headPitch += (pitch * 0.7 - s.headPitch) * ease(4.2, dt)
    const eyeYaw = THREE.MathUtils.clamp(wantYaw - s.headYaw - neck.rotation.y - body.rotation.y, -0.42, 0.42)
    const eyePitch = THREE.MathUtils.clamp(wantPitch - s.headPitch, -0.3, 0.3)
    s.eyeYaw += (eyeYaw - s.eyeYaw) * ease(22, dt)
    s.eyePitch += (eyePitch - s.eyePitch) * ease(22, dt)

    // a big glance gets a blink, like the eyes are refocusing
    if (Math.abs(yaw - s.lastTargetYaw) > 0.35 && s.blinkT < 0) s.nextBlink = Math.min(s.nextBlink, t + 0.05)
    s.lastTargetYaw += (yaw - s.lastTargetYaw) * ease(3, dt)

    // no blinking over a wink, or it reads as a squeeze
    if (input.winkAge < 0.7) s.nextBlink = Math.max(s.nextBlink, t + 0.6)
    if (s.blinkT < 0 && t >= s.nextBlink) s.blinkT = 0
    if (s.blinkT >= 0) {
      s.blinkT += dt
      const d = 0.16
      s.blink = s.blinkT < d ? Math.sin((s.blinkT / d) * Math.PI) : 0
      if (s.blinkT >= d) {
        s.blinkT = -1
        s.blink = 0
        s.nextBlink = t + (Math.random() < 0.18 ? 0.22 : 2 + Math.random() * 3.5)
      }
    }

    s.joy += (input.joy - s.joy) * ease(6, dt)

    const breathe = input.calm ? 0 : Math.sin(t * 1.25)
    const nod = input.nodAge < 0.8 ? Math.sin((input.nodAge / 0.8) * Math.PI * 2) * 0.16 * (1 - input.nodAge / 0.8) : 0

    body.rotation.y = s.headYaw * 0.14
    body.position.y = breathe * 0.008
    body.scale.set(1 + breathe * 0.004, 1, 1 + breathe * 0.006)
    neck.rotation.y = s.headYaw * 0.3
    neck.rotation.x = -s.headPitch * 0.25
    head.rotation.y = s.headYaw * 0.56
    head.rotation.x = -s.headPitch * 0.75 + nod + (input.calm ? 0 : Math.sin(t * 0.9) * 0.012)
    head.rotation.z = -s.headYaw * 0.1 + (input.calm ? 0 : Math.sin(t * 0.63) * 0.02) + s.joy * 0.05

    const wink = input.winkAge < 0.5 ? Math.sin((input.winkAge / 0.5) * Math.PI) : 0
    for (const [i, e] of eyes.entries()) {
      e.ball.rotation.set(-s.eyePitch, s.eyeYaw, 0)
      // happy eyes squint a little; the lid follows the gaze down, but never hides the iris
      const rest = Math.min(deg(-44 + 10 * s.joy) - s.eyePitch * 0.3, deg(-22))
      e.lid.rotation.x = THREE.MathUtils.lerp(rest, deg(72), Math.max(s.blink, i === 1 ? wink : wink * 0.18))
    }
    for (const b of brows) b.position.y = 0.022 * s.joy + (s.eyePitch > 0 ? s.eyePitch * 0.04 : 0)

    mouth.scale.set(1 + 0.14 * s.joy, 1 + 0.1 * s.joy, 1)
    mouth.position.copy(mouthAt.point).y += 0.008 * s.joy
  }

  return {
    root,
    head,
    update,
    setMsaa(on: boolean) {
      for (const m of strayMaterials) {
        m.alphaToCoverage = on
        m.transparent = !on
        m.depthWrite = on
        m.needsUpdate = true
      }
    },
    dispose() {
      root.traverse((o) => {
        if (o instanceof THREE.Mesh) o.geometry.dispose()
      })
      for (const d of disposables) d.dispose()
    },
  }
}

