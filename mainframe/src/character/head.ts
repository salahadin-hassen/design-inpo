import * as THREE from 'three'

/**
 * The head is a sphere bent into a long puppet face: an egg with a narrower,
 * forward chin and a rounder back of the skull. Features are placed by angle
 * on that surface (yaw left/right, pitch up/down, in degrees), so they always
 * sit on the face whatever the shape.
 */

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

const CHEEKS = [-1, 1].map((side) => {
  const yaw = THREE.MathUtils.degToRad(31 * side)
  const pitch = THREE.MathUtils.degToRad(-19)
  return [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)] as const
})

export function deformHead(p: THREE.Vector3, out = new THREE.Vector3()): THREE.Vector3 {
  const { x, y, z } = p
  // a rounder puppet head: full cheeks down to the jaw, then a broad rounded chin
  let X = x * 0.56
  let Y = y * (y > 0 ? 0.76 : 0.7)
  let Z = z * 0.62
  const low = smooth(-0.15, -1, y) // 0 above the jaw, 1 at the chin
  X *= 1 - 0.2 * low * low
  Z *= 1 - 0.1 * low
  Z += 0.05 * low * Math.max(z, 0) // chin sits a touch forward
  const crown = smooth(0.25, 1, y)
  X *= 1 - 0.05 * crown
  if (z < 0) Z *= 1.08 // fuller back of the skull
  // round smiling cheeks, sculpted into the surface so there is no seam
  let push = 0
  for (const cx of CHEEKS) {
    const d = 1 - (x * cx[0] + y * cx[1] + z * cx[2]) // 0 at the cheek centre
    push += 0.045 * Math.exp(-d * d * 260)
  }
  const len = Math.hypot(X, Y, Z)
  return out.set(X, Y, Z).multiplyScalar((len + push) / len)
}

export const dirFromAngles = (yawDeg: number, pitchDeg: number, out = new THREE.Vector3()) => {
  const yaw = THREE.MathUtils.degToRad(yawDeg)
  const pitch = THREE.MathUtils.degToRad(pitchDeg)
  return out.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch))
}

export interface SurfacePoint {
  point: THREE.Vector3
  normal: THREE.Vector3
}

/** Point and outward normal on the head surface at the given angles. */
export function surf(yawDeg: number, pitchDeg: number, lift = 0): SurfacePoint {
  const e = 0.6
  const p = deformHead(dirFromAngles(yawDeg, pitchDeg))
  const pu = deformHead(dirFromAngles(yawDeg + e, pitchDeg))
  const pv = deformHead(dirFromAngles(yawDeg, pitchDeg + e))
  const normal = new THREE.Vector3().subVectors(pu, p).cross(new THREE.Vector3().subVectors(pv, p)).normalize()
  if (normal.dot(p) < 0) normal.negate()
  return { point: p.addScaledVector(normal, lift), normal }
}

export function headGeometry(): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(1, 72, 54)
  const pos = g.attributes.position as THREE.BufferAttribute
  const v = new THREE.Vector3()
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i)
    deformHead(v, v)
    pos.setXYZ(i, v.x, v.y, v.z)
  }
  g.deleteAttribute('uv')
  g.computeVertexNormals()
  return g
}

/**
 * A copy of the head surface, lifted slightly, keeping only the triangles
 * whose direction passes `keep`. Used for the felted scalp under the curls.
 */
export function headPatch(
  keep: (yawDeg: number, pitchDeg: number) => boolean,
  lift: number,
  detail = 64,
  /** width in degrees of a soft border: triangles reach this far past the edge and carry aEdge */
  soft = 0,
  /** scales aEdge by position: below ~0.6 the patch turns sparse and patchy, like stubble */
  weight?: (yawDeg: number, pitchDeg: number) => number,
): THREE.BufferGeometry {
  const src = new THREE.SphereGeometry(1, detail, Math.round(detail * 0.75)).toNonIndexed()
  const pos = src.attributes.position as THREE.BufferAttribute
  const out: number[] = []
  const normals: number[] = []
  const edges: number[] = []
  // how much of a small disc around the point is inside: 1 deep in, 0.5 on the line, 0 outside
  const RING = 10
  const coverage = (yaw: number, pitch: number) => {
    if (soft <= 0) return 1
    let n = keep(yaw, pitch) ? 2 : 0
    let total = 2
    const cosP = Math.max(Math.cos(THREE.MathUtils.degToRad(pitch)), 0.2)
    for (const rr of [soft * 0.5, soft]) {
      for (let k = 0; k < RING; k++) {
        const a = (k / RING) * Math.PI * 2 + rr
        if (keep(yaw + (Math.cos(a) * rr) / cosP, pitch + Math.sin(a) * rr)) n++
        total++
      }
    }
    return n / total
  }
  const nearPatch = (yaw: number, pitch: number) => {
    if (keep(yaw, pitch)) return true
    if (soft <= 0) return false
    const cosP = Math.max(Math.cos(THREE.MathUtils.degToRad(pitch)), 0.2)
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2
      if (keep(yaw + (Math.cos(a) * soft) / cosP, pitch + Math.sin(a) * soft)) return true
    }
    return false
  }
  const a = new THREE.Vector3()
  const c = new THREE.Vector3()
  for (let i = 0; i < pos.count; i += 3) {
    c.set(0, 0, 0)
    for (let k = 0; k < 3; k++) c.add(a.fromBufferAttribute(pos, i + k))
    c.normalize()
    const yaw = THREE.MathUtils.radToDeg(Math.atan2(c.x, c.z))
    const pitch = THREE.MathUtils.radToDeg(Math.asin(c.y))
    if (!nearPatch(yaw, pitch)) continue
    for (let k = 0; k < 3; k++) {
      a.fromBufferAttribute(pos, i + k).normalize()
      const vy = THREE.MathUtils.radToDeg(Math.atan2(a.x, a.z))
      const vp = THREE.MathUtils.radToDeg(Math.asin(THREE.MathUtils.clamp(a.y, -1, 1)))
      edges.push(coverage(vy, vp) * (weight ? weight(vy, vp) : 1))
      const s = surf(vy, vp)
      deformHead(a, a).multiplyScalar(1 + lift)
      out.push(a.x, a.y, a.z)
      normals.push(s.normal.x, s.normal.y, s.normal.z)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(out, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
  g.setAttribute('aEdge', new THREE.Float32BufferAttribute(edges, 1))
  return g
}

/** Felt blobs (squashed spheres) merged into one geometry. */
export function blobs(
  items: { at: THREE.Vector3; r: number; normal?: THREE.Vector3; flat?: number; stretch?: THREE.Vector3 }[],
  detail = 12,
): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = []
  const up = new THREE.Vector3(0, 0, 1)
  const tone = rng(99)
  const n = new THREE.Vector3()
  for (const b of items) {
    // icosphere: no poles, so no pinched highlights on the curls
    const g = new THREE.IcosahedronGeometry(b.r, detail >= 14 ? 3 : detail >= 9 ? 2 : 1)
    g.deleteAttribute('uv')
    const s = b.stretch ?? new THREE.Vector3(1, 1, 1)
    g.scale(s.x, s.y, s.z * (b.flat ?? 1))
    if (b.normal) g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, b.normal))
    g.translate(b.at.x, b.at.y, b.at.z)
    // baked occlusion: the underside of each blob (facing what it sits on) is darker,
    // so packed curls read as separate clumps; each clump also gets its own tone
    const facing = (b.normal ?? b.at.clone().normalize()).clone()
    const shade = 0.88 + tone() * 0.22
    const nor = g.attributes.normal as THREE.BufferAttribute
    const ao = new Float32Array(nor.count)
    for (let i = 0; i < nor.count; i++) {
      n.fromBufferAttribute(nor, i)
      const t = THREE.MathUtils.smoothstep(n.dot(facing), -0.75, 0.55)
      ao[i] = (0.42 + 0.58 * t) * shade
    }
    g.setAttribute('aAO', new THREE.BufferAttribute(ao, 1))
    parts.push(g)
  }
  return mergeAll(parts)
}

export function mergeAll(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const nonIdx = parts.map((p) => {
    const q = p.index ? p.toNonIndexed() : p
    for (const name of Object.keys(q.attributes)) if (name !== 'position' && name !== 'normal' && name !== 'aAO') q.deleteAttribute(name)
    return q
  })
  let count = 0
  for (const p of nonIdx) count += p.attributes.position.count
  const position = new Float32Array(count * 3)
  const normal = new Float32Array(count * 3)
  const ao = new Float32Array(count).fill(1)
  let o = 0
  for (const p of nonIdx) {
    position.set(p.attributes.position.array as Float32Array, o * 3)
    if (!p.attributes.normal) p.computeVertexNormals()
    normal.set(p.attributes.normal.array as Float32Array, o * 3)
    if (p.attributes.aAO) ao.set(p.attributes.aAO.array as Float32Array, o)
    o += p.attributes.position.count
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(position, 3))
  g.setAttribute('normal', new THREE.BufferAttribute(normal, 3))
  g.setAttribute('aAO', new THREE.BufferAttribute(ao, 1))
  return g
}

/** Small seeded random so the curls land in the same place every load. */
export function rng(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
