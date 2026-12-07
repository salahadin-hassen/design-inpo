import * as THREE from 'three'
import { feltMaterial, feltMesh, type FeltOptions } from './felt'
import { blobs, headGeometry, headPatch, mergeAll, rng, surf } from './head'

/**
 * The felt character: a needle-felted puppet with short coily black hair,
 * medium-brown wool skin, a thin moustache and chin beard, round glasses and
 * a black hoodie. Built from primitives at load time, no model files.
 */

const COLORS = {
  skin: { color: '#664330', color2: '#6f4a36', sss: '#94402e' },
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
  white.addColorStop(0, '#f6f1ea')
  white.addColorStop(0.55, '#efe6dc')
  white.addColorStop(1, '#d9b9ae')
  g.fillStyle = white
  g.fillRect(0, 0, w, h)
  const irisRow = h * (30 / 180)
  const pupilRow = h * (13 / 180)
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
  update(dt: number, t: number, input: RigInput): void
  dispose(): void
}

export interface RigInput {
  /** world point to look at */
  target: THREE.Vector3
  talk: number
  joy: number
  /** seconds since the last nod was requested */
  nodAge: number
  calm: boolean
}

export function buildCharacter(hardAlpha: boolean): CharacterRig {
  const disposables: { dispose(): void }[] = []
  const felt = (o: FeltOptions) => {
    const m = feltMaterial(o, hardAlpha)
    disposables.push(m)
    return m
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
    fuzz: 0.01,
    fiberScale: 120,
    bump: 0.22,
    rim: 0.8,
    shells: 9,
    spots: [
      { at: surf(-34, -16).point, radius: 0.16, color: '#b0503c', strength: 0.32 },
      { at: surf(34, -16).point, radius: 0.16, color: '#b0503c', strength: 0.32 },
      { at: eyeCenter(eyeL), radius: 0.14, color: '#583422', strength: 0.3 },
      { at: eyeCenter(eyeR), radius: 0.14, color: '#583422', strength: 0.3 },
      { at: surf(-90, -4).point, radius: 0.09, color: '#5a3220', strength: 0.45 },
      { at: surf(90, -4).point, radius: 0.09, color: '#5a3220', strength: 0.45 },
      { at: noseBulb, radius: 0.1, color: '#a35a40', strength: 0.35 },
      { at: surf(0, -38).point, radius: 0.08, color: '#6e3326', strength: 0.4 },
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
  noseParts.push(
    blobs(
      [-1, 1].map((s) => {
        const w = surf(8 * s, -15)
        return { at: w.point.clone().addScaledVector(w.normal, 0.02), r: 0.05, normal: w.normal, flat: 0.8 }
      }),
      18,
    ),
  )
  const ears = [-1, 1].map((s) => {
    const e = surf(89 * s, -4)
    const g = new THREE.SphereGeometry(0.14, 28, 20)
    g.scale(0.42, 1, 0.7)
    g.rotateY(deg(-12 * s))
    const at = e.point.clone().addScaledVector(e.normal, 0.025)
    at.z -= 0.03
    g.translate(at.x, at.y, at.z)
    return g
  })
  const headSkin = mesh(mergeAll([headGeometry(), ...noseParts, ...ears]), skin)
  face.add(headSkin)

  const neckGeo = new THREE.CylinderGeometry(0.15, 0.16, 0.62, 40, 8, true)
  neckGeo.translate(0, 0.4, -0.06)
  neckGeo.deleteAttribute('uv')
  const neckSkin = felt({ ...COLORS.skin, fuzz: 0.01, fiberScale: 120, bump: 0.22, rim: 0.7, shells: 6, yShade: [0.3, 0.7, 0.45] })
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
  const lidMat = felt({ ...COLORS.skin, fuzz: 0.008, fiberScale: 120, bump: 0.22, rim: 0.7, shells: 6 })

  const eyes = [eyeL, eyeR].map((s, i) => {
    const side = i === 0 ? -1 : 1
    const socket = new THREE.Group()
    socket.position.copy(eyeCenter(s))
    socket.rotation.y = deg(7 * side)
    const ball = new THREE.Mesh(eyeGeo, eyeMat)
    socket.add(ball)
    const lid = mesh(lidGeo.clone(), lidMat)
    socket.add(lid)
    face.add(socket)
    return { ball, lid }
  })
  disposables.push(lidGeo)

  // ---------- brows ----------
  const hair = felt({ ...COLORS.hair, fuzz: 0.028, fiberScale: 95, curly: 1, bump: 1.3, rim: 1.25, shells: 8 })
  const fineHair = felt({ ...COLORS.hair, fuzz: 0.012, fiberScale: 110, curly: 0.6, bump: 1.1, rim: 1.1, shells: 6 })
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
    g.add(mesh(blobs(items, 6), fineHair))
    face.add(g)
    return g
  })

  // ---------- hair: felted scalp + coily curls ----------
  face.add(mesh(headPatch(inHair, 0.012), hair))
  const r = rng(42)
  const curls = []
  const N = 1400
  for (let i = 0; i < N; i++) {
    // Fibonacci sphere, thinned to the hair region
    const y = 1 - (2 * (i + 0.5)) / N
    const rad = Math.sqrt(1 - y * y)
    const th = i * 2.399963
    const dir = new THREE.Vector3(Math.sin(th) * rad, y, Math.cos(th) * rad)
    const yaw = THREE.MathUtils.radToDeg(Math.atan2(dir.x, dir.z))
    const pitch = THREE.MathUtils.radToDeg(Math.asin(y))
    const edge = pitch - hairline(Math.abs(yaw))
    if (edge < 1.5) continue
    if (r() < 0.62) continue
    const s = surf(yaw, pitch)
    const top = THREE.MathUtils.smoothstep(dir.y, 0.25, 1)
    const nearEdge = THREE.MathUtils.smoothstep(edge, 1.5, 9)
    const lift = (0.008 + 0.075 * top + r() * 0.014) * nearEdge + 0.004
    curls.push({
      at: s.point.clone().addScaledVector(s.normal, lift),
      r: (0.038 + r() * 0.024) * (0.6 + 0.4 * nearEdge) * (1 + 0.25 * top),
      normal: s.normal,
      flat: 0.75,
    })
  }
  face.add(mesh(blobs(curls, 6), hair))

  // ---------- moustache + beard ----------
  const facial: { at: THREE.Vector3; r: number; normal: THREE.Vector3; flat: number; stretch?: THREE.Vector3 }[] = []
  const put = (yaw: number, pitch: number, rr: number, lift = 0.006, stretch?: THREE.Vector3) => {
    const s = surf(yaw, pitch)
    facial.push({ at: s.point.clone().addScaledVector(s.normal, lift), r: rr, normal: s.normal, flat: 0.5, stretch })
  }
  for (let k = 0; k <= 14; k++) {
    const yaw = -18 + (36 * k) / 14
    put(yaw, -29.5 - 1.2 * (yaw / 18) ** 2, 0.017 * (1 - 0.35 * Math.abs(yaw / 18)), 0.008, new THREE.Vector3(1.6, 1, 1))
  }
  for (let yaw = -13; yaw <= 13; yaw += 3.8) {
    for (let pitch = -46; pitch >= -76; pitch -= 4.2) {
      const wide = 13 - Math.max(0, (-pitch - 64) * 0.35)
      if (Math.abs(yaw) > wide) continue
      if (pitch > -50 && Math.abs(yaw) > 6) continue // soul patch is narrow
      put(yaw + (r() - 0.5) * 1.5, pitch + (r() - 0.5) * 1.5, 0.028 + r() * 0.012, 0.01)
    }
  }
  for (const side of [-1, 1]) {
    for (let k = 0; k <= 26; k++) {
      const t = k / 26
      const yaw = side * (13 + 66 * t)
      const pitch = -64 + 54 * Math.pow(t, 1.25)
      put(yaw, pitch, 0.024 + 0.008 * (1 - t), 0.005)
      put(yaw - side * 1.2, pitch + 3.2, 0.02 + 0.004 * (1 - t), 0.004)
    }
  }
  face.add(mesh(blobs(facial, 6), fineHair))

  // ---------- mouth ----------
  const mouth = new THREE.Group()
  const mouthAt = surf(0, -37)
  mouth.position.copy(mouthAt.point)
  face.add(mouth)
  const smilePts: THREE.Vector3[] = []
  for (let k = 0; k <= 10; k++) {
    const yaw = -21 + (42 * k) / 10
    smilePts.push(surf(yaw, -37 + 7.5 * (yaw / 21) ** 2, 0.004).point.sub(mouthAt.point))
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
  const mouthOpen = new THREE.Group()
  mouthOpen.position.copy(mouthAt.normal).multiplyScalar(-0.012)
  mouthOpen.position.y -= 0.012
  mouth.add(mouthOpen)
  const cavity = new THREE.Mesh(
    new THREE.SphereGeometry(1, 32, 16),
    new THREE.MeshStandardMaterial({ color: '#2a0a0c', roughness: 0.85 }),
  )
  cavity.scale.set(0.085, 0.05, 0.035)
  const teeth = new THREE.Mesh(
    new THREE.SphereGeometry(1, 24, 12),
    new THREE.MeshStandardMaterial({ color: '#efe8dc', roughness: 0.35 }),
  )
  teeth.scale.set(0.062, 0.017, 0.03)
  teeth.position.set(0, 0.03, 0.008)
  mouthOpen.add(cavity, teeth)
  mouthOpen.scale.y = 0.001
  disposables.push(cavity.geometry, cavity.material as THREE.Material, teeth.geometry, teeth.material as THREE.Material)

  // ---------- glasses ----------
  const frameMat = new THREE.MeshStandardMaterial({ color: '#121212', metalness: 0.75, roughness: 0.26, envMapIntensity: 1.2 })
  const lensMat = new THREE.MeshPhysicalMaterial({
    color: '#dfeaf5',
    transparent: true,
    opacity: 0.1,
    roughness: 0.03,
    metalness: 0,
    envMapIntensity: 1.6,
    depthWrite: false,
  })
  disposables.push(frameMat, lensMat)
  const glasses = new THREE.Group()
  face.add(glasses)
  const rimR = 0.152
  const rimCenters = [eyeL, eyeR].map((s, i) => {
    const c = eyeCenter(s)
    c.z += 0.152
    c.x += i === 0 ? 0.008 : -0.008
    c.y += 0.004
    return c
  })
  for (const c of rimCenters) {
    const rimGeo = new THREE.TorusGeometry(rimR, 0.0105, 12, 72)
    rimGeo.translate(c.x, c.y, c.z)
    glasses.add(new THREE.Mesh(rimGeo, frameMat))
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
    0.009,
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
    const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 48, 0.0085, 8)
    glasses.add(new THREE.Mesh(g, frameMat))
    disposables.push(g)
  }

  // ---------- hoodie ----------
  const cloth = felt({ ...COLORS.hoodie, fuzz: 0.02, fiberScale: 58, bump: 1, rim: 1.5, shells: 9 })
  const profile = [
    [0.19, 0.06], [0.24, 0.0], [0.42, -0.06], [0.66, -0.15], [0.9, -0.3], [1.08, -0.52], [1.18, -0.85], [1.22, -1.4], [1.22, -3.2], [1.22, -6],
  ].map(([x, y]) => new THREE.Vector2(x, y))
  const torso = new THREE.LatheGeometry(profile, 72)
  torso.scale(1, 1, 0.6)
  torso.deleteAttribute('uv')
  torso.computeVertexNormals()
  const hood = new THREE.TorusGeometry(0.3, 0.115, 24, 72)
  hood.rotateX(Math.PI / 2)
  hood.scale(1.18, 0.9, 1.0)
  hood.translate(0, 0.05, -0.05)
  const hoodBack = new THREE.SphereGeometry(0.42, 40, 24)
  hoodBack.scale(1.05, 0.55, 0.52)
  hoodBack.translate(0, 0.1, -0.3)
  body.add(mesh(mergeAll([torso, hood, hoodBack]), cloth))

  const ribMat = felt({ color: '#141416', color2: '#232327', sss: '#200a0c', fuzz: 0.008, fiberScale: 140, bump: 1.4, rim: 1.1, shells: 6 })
  const rib = new THREE.TorusGeometry(0.19, 0.028, 12, 56)
  rib.rotateX(Math.PI / 2)
  rib.scale(1.06, 1, 0.78)
  rib.translate(0, 0.08, -0.02)
  body.add(mesh(rib, ribMat))

  const stringMat = felt({ color: '#d6d0c6', color2: '#c4bdb1', sss: '#5a3a30', fuzz: 0.005, fiberScale: 160, bump: 0.8, rim: 0.6, shells: 4 })
  const metal = new THREE.MeshStandardMaterial({ color: '#b9b4ab', metalness: 0.9, roughness: 0.3 })
  disposables.push(metal)
  for (const side of [-1, 1]) {
    const pts = [
      new THREE.Vector3(side * 0.1, 0.02, 0.27),
      new THREE.Vector3(side * 0.115, -0.18, 0.4),
      new THREE.Vector3(side * 0.13, -0.42, 0.5),
      new THREE.Vector3(side * 0.14, -0.66, 0.55),
    ]
    const curve = new THREE.CatmullRomCurve3(pts)
    const g = new THREE.TubeGeometry(curve, 32, 0.013, 8)
    g.deleteAttribute('uv')
    body.add(mesh(g, stringMat))
    const tip = new THREE.CylinderGeometry(0.016, 0.016, 0.07, 12)
    const end = curve.getPoint(1)
    tip.translate(end.x, end.y - 0.03, end.z + 0.005)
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
    open: 0,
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
    s.open += (input.talk - s.open) * ease(26, dt)

    const breathe = input.calm ? 0 : Math.sin(t * 1.25)
    const nod = input.nodAge < 0.8 ? Math.sin((input.nodAge / 0.8) * Math.PI * 2) * 0.16 * (1 - input.nodAge / 0.8) : 0
    const talkBob = s.open * 0.03 * Math.sin(t * 17)

    body.rotation.y = s.headYaw * 0.14
    body.position.y = breathe * 0.008
    body.scale.set(1 + breathe * 0.004, 1, 1 + breathe * 0.006)
    neck.rotation.y = s.headYaw * 0.3
    neck.rotation.x = -s.headPitch * 0.25
    head.rotation.y = s.headYaw * 0.56
    head.rotation.x = -s.headPitch * 0.75 + nod + talkBob + (input.calm ? 0 : Math.sin(t * 0.9) * 0.012)
    head.rotation.z = -s.headYaw * 0.1 + (input.calm ? 0 : Math.sin(t * 0.63) * 0.02) + s.joy * 0.05

    for (const e of eyes) {
      e.ball.rotation.set(-s.eyePitch, s.eyeYaw, 0)
      // happy eyes squint a little; the lid follows the gaze down, but never hides the iris
      const rest = Math.min(deg(-30 + 9 * s.joy) - s.eyePitch * 0.35, deg(-14))
      e.lid.rotation.x = THREE.MathUtils.lerp(rest, deg(72), s.blink)
    }
    for (const b of brows) b.position.y = 0.022 * s.joy + 0.008 * s.open + (s.eyePitch > 0 ? s.eyePitch * 0.04 : 0)

    mouth.scale.set(1 + 0.14 * s.joy - 0.12 * s.open, 1 + 0.1 * s.joy, 1)
    mouth.position.copy(mouthAt.point).y += 0.008 * s.joy
    mouthOpen.scale.y = Math.max(0.001, s.open)
  }

  return {
    root,
    head,
    update,
    dispose() {
      root.traverse((o) => {
        if (o instanceof THREE.Mesh) o.geometry.dispose()
      })
      for (const d of disposables) d.dispose()
    },
  }
}

