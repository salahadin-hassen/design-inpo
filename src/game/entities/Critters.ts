import {
  BackSide,
  BoxGeometry,
  CapsuleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  Euler,
  Group,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Quaternion,
  SphereGeometry,
  TorusGeometry,
  Vector3,
  type BufferGeometry,
} from 'three';
import { CREW, type CrewMember, type CritterKind } from '../crewRoster';
import type { SeatRole } from '../physics/crew';
import { PALETTE, merge, paint } from '../scene/geometry';

export { CREW };
export type { CritterKind };

/**
 * Splash Squad's four original river critters in a soft "vinyl toy" style:
 * chunky rounded bodies, stubby limbs, big glossy eyes, smooth shading and an
 * ink outline. They hang on to the swim ring perfectly still, both hands
 * planted on the tube. The one thing that changes is the butt: a pair of
 * round cheeks that heat up red the longer that critter keeps tooting, and
 * cool back down when it stops. All models face +z.
 */

/** A smooth, high-detail ellipsoid. */
const blob = (r: number, color: string, sx = 1, sy = 1, sz = 1, w = 22, h = 16) => {
  const g = paint(new SphereGeometry(r, w, h), color);
  g.scale(sx, sy, sz);
  return g;
};
const at = (g: BufferGeometry, x: number, y: number, z: number) => g.translate(x, y, z);

interface Look {
  fur: string;
  belly: string;
  dark: string;
  /** body radius & proportions (x, y, z) */
  bodyR: number;
  body: [number, number, number];
  headR: number;
  head: [number, number, number];
  headY: number;
}

const LOOKS: Record<CritterKind, Look> = {
  otter: { fur: '#7b5038', belly: '#f6e0bd', dark: '#3a2218', bodyR: 0.36, body: [1, 1.15, 0.95], headR: 0.32, head: [1.08, 0.96, 1], headY: 0.86 },
  beaver: { fur: '#c0702f', belly: '#efbb7c', dark: '#4e2a12', bodyR: 0.42, body: [1.12, 1.02, 1.02], headR: 0.33, head: [1.08, 1, 1], headY: 0.88 },
  raccoon: { fur: '#9095a6', belly: '#efece6', dark: '#2b2c36', bodyR: 0.39, body: [1.06, 1.08, 1], headR: 0.33, head: [1.16, 0.95, 1], headY: 0.88 },
  frog: { fur: '#62c447', belly: '#e2f6b0', dark: '#2c6b22', bodyR: 0.44, body: [1.22, 0.86, 1.05], headR: 0.36, head: [1.32, 0.74, 1.05], headY: 0.7 },
};

/** Eyes built by the current buildHead() call, so the critter can give them eyelids. */
interface EyeSpot {
  x: number;
  y: number;
  z: number;
  size: number;
}
let eyeLog: EyeSpot[] = [];

function eye(x: number, y: number, z: number, size: number, look = 0.62): BufferGeometry[] {
  eyeLog.push({ x, y, z, size });
  const white = at(blob(size, PALETTE.white, 1, 1.12, 0.8, 16, 12), x, y, z);
  const pupil = at(blob(size * 0.6, '#14161f', 1, 1.15, 0.6, 14, 10), x, y - size * 0.05, z + size * look);
  const glint = at(blob(size * 0.2, PALETTE.white, 1, 1, 1, 8, 6), x - size * 0.2, y + size * 0.28, z + size * 0.86);
  return [white, pupil, glint];
}

function smile(width: number, y: number, z: number, color: string, tilt = 0.35): BufferGeometry {
  const m = paint(new TorusGeometry(width, 0.022, 6, 18, Math.PI * 0.7), color);
  m.rotateZ(Math.PI + Math.PI * 0.15);
  m.rotateX(-tilt);
  return at(m, 0, y, z);
}

function bandana(look: Look, color: string, y: number): BufferGeometry[] {
  const r = look.bodyR * look.body[0] * 0.8;
  const ring = paint(new TorusGeometry(r, 0.075, 10, 24), color);
  ring.rotateX(Math.PI / 2);
  ring.translate(0, y, 0);
  const knot = at(blob(0.09, color, 1.3, 0.8, 0.8, 12, 8), 0.08, y - 0.03, -r * 0.95);
  const tailA = paint(new ConeGeometry(0.08, 0.2, 10), color);
  tailA.rotateX(-Math.PI / 2 - 0.7);
  tailA.translate(0.12, y - 0.12, -r * 1.02);
  return [ring, knot, tailA];
}

function buildBody(kind: CritterKind, look: Look, color: string): BufferGeometry {
  const parts: BufferGeometry[] = [];
  const [bx, by, bz] = look.body;
  const r = look.bodyR;
  // Chunky pear: wider at the bottom where the critter sits.
  parts.push(at(blob(r, look.fur, bx, by, bz), 0, r * by * 0.92, 0));
  parts.push(at(blob(r * 0.98, look.fur, bx * 1.08, by * 0.62, bz * 1.04), 0, r * 0.45, 0));
  // Belly patch.
  parts.push(at(blob(r * 0.74, look.belly, bx * 0.95, by * 0.95, 0.55), 0, r * by * 0.88, r * bz * 0.5));
  // Stubby feet poking forward over the seat.
  for (const s of [-1, 1]) {
    const footColor = kind === 'frog' ? '#57b43d' : look.dark;
    parts.push(at(blob(0.12, footColor, 1.15, 0.6, 1.45, 14, 10), s * r * 0.55, 0.06, r * 0.82));
    if (kind === 'frog') {
      for (const t of [-1, 0, 1]) parts.push(at(blob(0.04, '#7fdc5c', 1, 0.7, 1, 8, 6), s * r * 0.55 + t * 0.07, 0.05, r * 0.82 + 0.17));
    }
  }
  const neckY = Math.min(r * by * 1.72, look.headY - look.headR * 0.62);
  parts.push(...bandana(look, color, neckY));
  return merge(parts);
}

function buildHead(kind: CritterKind, look: Look): BufferGeometry {
  eyeLog = [];
  const parts: BufferGeometry[] = [];
  const r = look.headR;
  parts.push(blob(r, look.fur, ...look.head));
  const cheeks = (y: number, z: number, spread: number, size = 0.07) => {
    for (const s of [-1, 1]) parts.push(at(blob(size, '#ff9aa8', 1.3, 0.75, 0.5, 10, 8), s * spread, y, z));
  };
  switch (kind) {
    case 'otter': {
      // Puffy whisker pads and a fat button nose.
      for (const s of [-1, 1]) parts.push(at(blob(r * 0.3, look.belly, 1.1, 0.9, 0.9), s * r * 0.22, -r * 0.3, r * 0.78));
      parts.push(at(blob(r * 0.4, look.belly, 1.4, 0.6, 0.8), 0, -r * 0.46, r * 0.62));
      parts.push(at(blob(r * 0.17, look.dark, 1.4, 0.95, 1), 0, -r * 0.14, r * 1.02));
      parts.push(...eye(-r * 0.4, r * 0.18, r * 0.78, r * 0.22), ...eye(r * 0.4, r * 0.18, r * 0.78, r * 0.22));
      cheeks(-r * 0.12, r * 0.82, r * 0.6);
      for (const s of [-1, 1]) parts.push(at(blob(r * 0.2, look.fur, 1, 0.85, 0.6, 12, 8), s * r * 0.8, r * 0.6, -r * 0.05));
      // Swim goggles pushed up on the forehead, strap round the back.
      const strap = paint(new TorusGeometry(r * 1.02, 0.035, 8, 28), '#2a6fdb');
      strap.rotateX(Math.PI / 2 - 0.35);
      parts.push(at(strap, 0, r * 0.5, 0));
      for (const s of [-1, 1]) {
        const lens = paint(new CylinderGeometry(r * 0.22, r * 0.22, 0.07, 18), '#a6ecff');
        lens.rotateX(Math.PI / 2 - 0.5);
        parts.push(at(lens, s * r * 0.3, r * 0.68, r * 0.72));
        const rim = paint(new TorusGeometry(r * 0.22, 0.03, 8, 18), '#2a6fdb');
        rim.rotateX(-0.5);
        parts.push(at(rim, s * r * 0.3, r * 0.68, r * 0.76));
      }
      break;
    }
    case 'beaver': {
      parts.push(at(blob(r * 0.56, look.belly, 1.25, 0.85, 0.85), 0, -r * 0.3, r * 0.64));
      parts.push(at(blob(r * 0.17, look.dark, 1.5, 0.95, 1), 0, -r * 0.08, r * 1.08));
      const teeth = paint(new BoxGeometry(r * 0.44, r * 0.4, r * 0.12, 1, 1, 1), PALETTE.white);
      parts.push(at(teeth, 0, -r * 0.64, r * 0.98));
      parts.push(at(paint(new BoxGeometry(0.014, r * 0.4, r * 0.14), '#cbbfae'), 0, -r * 0.64, r * 0.99));
      parts.push(...eye(-r * 0.42, r * 0.22, r * 0.76, r * 0.2), ...eye(r * 0.42, r * 0.22, r * 0.76, r * 0.2));
      cheeks(-r * 0.2, r * 0.8, r * 0.62);
      for (const s of [-1, 1]) parts.push(at(blob(r * 0.19, look.dark, 1, 1, 0.6, 12, 8), s * r * 0.74, r * 0.66, 0));
      // A builder's hard hat: the dam engineer.
      parts.push(at(paint(new SphereGeometry(r * 0.94, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), '#ffcf1f'), 0, r * 0.42, -r * 0.02));
      parts.push(at(paint(new CylinderGeometry(r * 1.14, r * 1.14, 0.04, 28), '#f2b600'), 0, r * 0.43, r * 0.08));
      parts.push(at(blob(r * 0.12, '#f2b600', 0.5, 1, 6.2, 10, 8), 0, r * 1.22, -r * 0.02));
      break;
    }
    case 'raccoon': {
      // Bandit mask band and a pale brow, pointed snout.
      parts.push(at(blob(r * 0.8, look.belly, 1.05, 0.28, 0.6), 0, r * 0.56, r * 0.5));
      parts.push(at(blob(r * 0.92, look.dark, 1.12, 0.36, 0.62), 0, r * 0.18, r * 0.52));
      parts.push(at(blob(r * 0.46, look.belly, 1, 0.75, 1.15), 0, -r * 0.3, r * 0.82));
      parts.push(at(blob(r * 0.15, look.dark, 1.2, 0.95, 1), 0, -r * 0.2, r * 1.3));
      parts.push(...eye(-r * 0.4, r * 0.2, r * 0.86, r * 0.18), ...eye(r * 0.4, r * 0.2, r * 0.86, r * 0.18));
      parts.push(smile(r * 0.2, -r * 0.5, r * 1.12, look.dark, 0.6));
      for (const s of [-1, 1]) {
        const ear = paint(new ConeGeometry(r * 0.3, r * 0.58, 16), look.fur);
        ear.scale(1, 1, 0.65);
        ear.rotateZ(-s * 0.35);
        parts.push(at(ear, s * r * 0.66, r * 0.86, -r * 0.05));
        const inner = paint(new ConeGeometry(r * 0.16, r * 0.32, 12), look.belly);
        inner.scale(1, 1, 0.5);
        inner.rotateZ(-s * 0.35);
        parts.push(at(inner, s * r * 0.64, r * 0.82, r * 0.08));
      }
      break;
    }
    case 'frog': {
      parts.push(at(blob(r * 0.88, look.belly, 1.38, 0.45, 0.95), 0, -r * 0.3, r * 0.2));
      parts.push(smile(r * 0.82, -r * 0.06, r * 0.18, look.dark, 1.2));
      for (const s of [-1, 1]) {
        parts.push(at(blob(r * 0.38, look.fur), s * r * 0.58, r * 0.5, r * 0.22));
        parts.push(...eye(s * r * 0.58, r * 0.56, r * 0.42, r * 0.29, 0.55));
        parts.push(at(blob(r * 0.06, look.dark, 1, 0.6, 1, 8, 6), s * r * 0.18, r * 0.12, r * 0.98));
      }
      cheeks(-r * 0.1, r * 0.7, r * 0.92, 0.08);
      // A lily-pad cap with a notch and a little flower.
      const pad = paint(new CylinderGeometry(r * 0.62, r * 0.62, 0.03, 28, 1, false, 0.4, Math.PI * 2 - 0.8), '#2e9e5b');
      pad.rotateZ(0.22);
      parts.push(at(pad, 0, r * 0.62, -r * 0.2));
      parts.push(at(blob(r * 0.15, '#ff8fc7', 1, 0.8, 1, 12, 8), r * 0.22, r * 0.72, -r * 0.2));
      break;
    }
  }
  return merge(parts);
}

/** Shoulder-to-hand distance the arm mesh is modelled at (it stretches a little to reach). */
const ARM_REACH = 0.36;

function buildArm(kind: CritterKind, look: Look): BufferGeometry {
  const radius = kind === 'beaver' || kind === 'frog' ? 0.085 : 0.075;
  const arm = paint(new CapsuleGeometry(radius, 0.26, 6, 12), look.fur);
  arm.translate(0, -0.18, 0); // pivot at the shoulder, hand end at -ARM_REACH
  return arm;
}

/** A chunky mitten with finger nubs, modelled palm-down with fingers along +z. */
function buildHand(kind: CritterKind, look: Look): BufferGeometry {
  const color = kind === 'frog' ? '#7fdc5c' : look.dark;
  const parts: BufferGeometry[] = [blob(0.095, color, 1.15, 0.55, 1.05, 14, 10)];
  if (kind === 'frog') {
    // Long toes with sticky round pads.
    for (const t of [-1, 0, 1]) {
      parts.push(at(blob(0.03, color, 1, 0.7, 2, 8, 6), t * 0.055, -0.005, 0.1));
      parts.push(at(blob(0.032, '#b6f27c', 1, 0.7, 1, 8, 6), t * 0.06, -0.01, 0.15));
    }
  } else {
    for (const t of [-1, 0, 1]) parts.push(at(blob(0.036, color, 1, 0.8, 1.3, 8, 6), t * 0.052, -0.01, 0.085));
    parts.push(at(blob(0.034, color, 1.2, 0.8, 1, 8, 6), 0.1, -0.005, 0.02)); // thumb
  }
  return merge(parts);
}

function buildTail(kind: CritterKind, look: Look): BufferGeometry {
  const parts: BufferGeometry[] = [];
  switch (kind) {
    case 'otter': {
      // A long tapered tail that curls up behind the seat.
      for (let i = 0; i < 6; i++) {
        const k = i / 5;
        parts.push(at(blob(0.12 - k * 0.07, look.fur, 1, 1, 1, 12, 8), 0, 0.16 + k * 0.42, -0.4 - Math.sin(k * 1.4) * 0.2));
      }
      break;
    }
    case 'beaver': {
      // A big paddle tail, flipped up behind like a backrest.
      const tail: BufferGeometry[] = [blob(0.27, '#5b3a26', 0.9, 0.16, 1.45)];
      for (const z of [0.12, -0.03, -0.18]) tail.push(at(paint(new BoxGeometry(0.34, 0.02, 0.02), '#3e271a'), 0, 0.045, z));
      const t = merge(tail);
      t.rotateX(-1.05);
      parts.push(at(t, 0, 0.45, -0.52));
      break;
    }
    case 'raccoon': {
      for (let i = 0; i < 6; i++) {
        parts.push(at(blob(0.15 - i * 0.012, i % 2 ? look.dark : look.fur, 1, 1, 0.9, 14, 10), 0, 0.18 + i * 0.1, -0.36 - i * 0.075));
      }
      break;
    }
    case 'frog': {
      // Frogs have no tail: a pair of big folded back legs instead.
      for (const s of [-1, 1]) parts.push(at(blob(0.17, look.fur, 0.85, 0.75, 1.4), s * 0.36, 0.14, -0.12));
      break;
    }
  }
  return merge(parts);
}

/** Ink outline: the same shape pushed out along its normals, drawn inside-out. */
function outlineMaterial(thickness: number): MeshBasicMaterial {
  const m = new MeshBasicMaterial({ color: '#1d2433', side: BackSide });
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>\ntransformed += normalize(normal) * ${thickness.toFixed(4)};`,
    );
  };
  return m;
}


export interface CritterPose {
  role: SeatRole;
  /** ring-local push direction (x left, z front), length 0..1 */
  pushX: number;
  pushZ: number;
  charge: number;
  distracted: boolean;
  cheering: boolean;
  /** raft acceleration feel: + = surging forward */
  lean: number;
  /** -1..1 roll feel */
  sway: number;
  /** 0..1 butt heat from the simulation */
  heat: number;
  overheated: boolean;
}

/** One seated crew member, animated from its seat state. */
const DOWN = new Vector3(0, -1, 0);
const _inv = new Matrix4();
const _t = new Vector3();
const _d = new Vector3();
const _qa = new Quaternion();
const _qb = new Quaternion();
const _euler = new Euler(0, 0, 0, 'YXZ');

/** Eyelids sit half-up, as a fixed brow over each eye. */
const LID_OPEN = -0.72;
/** How far each critter leans in over the tube. */
const LEAN = 0.4;
const HOT = new Color('#ff2414');

/** Two round cheeks on the back of the body, modelled as separate geometry so they can change colour. */
function buildButt(look: Look): BufferGeometry {
  const r = look.bodyR;
  const [bx, by, bz] = look.body;
  const y = r * by * 0.88;
  const z = -r * bz * 0.6;
  const parts: BufferGeometry[] = [];
  // Big round cheeks with a clear crease between them.
  for (const s of [-1, 1]) parts.push(at(blob(r * 0.56, '#ffffff', 0.95, 1.05, 0.95, 24, 16), s * r * bx * 0.34, y, z));
  return merge(parts);
}

export class Critter {
  readonly group = new Group();
  readonly info: CrewMember;
  /** world-space point the gas comes out of is computed from this */
  readonly rump = new Group();
  /** ring-local yaw the critter faces: set to look inward across the ring */
  restYaw = 0;
  /** where each hand (left, right) holds the tube, in this critter's group space; set by the raft */
  readonly handTargets = [new Vector3(-0.2, 0.5, 0.4), new Vector3(0.2, 0.5, 0.4)];
  private readonly spin = new Group();
  private readonly head: Mesh;
  private readonly arms: Mesh[];
  private readonly hands: Mesh[];
  private readonly shoulders: Vector3[];
  private readonly butt: Mesh;
  private readonly buttMaterial: MeshStandardMaterial;
  private readonly fur: Color;
  private readonly material: MeshStandardMaterial;
  private readonly outline: MeshBasicMaterial;
  private readonly look: Look;

  constructor(info: CrewMember, _phase: number) {
    this.info = info;
    this.look = LOOKS[info.kind];
    this.material = new MeshStandardMaterial({ vertexColors: true, roughness: 0.48, metalness: 0 });
    this.outline = outlineMaterial(0.016);
    this.fur = new Color(this.look.fur);
    this.buttMaterial = new MeshStandardMaterial({ color: this.fur.clone(), roughness: 0.4, metalness: 0, emissive: HOT.clone(), emissiveIntensity: 0 });

    const bodyMesh = new Mesh(buildBody(info.kind, this.look, info.color), this.material);
    this.head = new Mesh(buildHead(info.kind, this.look), this.material);
    this.head.position.y = this.look.headY;
    this.head.rotation.x = -LEAN * 0.6; // look up across the ring, not down into the water
    const lidColor = info.kind === 'raccoon' ? this.look.dark : this.look.fur;
    for (const e of eyeLog) {
      const pivot = new Group();
      pivot.position.set(e.x, e.y, e.z);
      pivot.scale.set(1.14, 1.24, 1.22);
      const lid = new Mesh(paint(new SphereGeometry(e.size, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2), lidColor), this.material);
      lid.rotation.x = LID_OPEN;
      pivot.add(lid);
      this.head.add(pivot);
    }
    const tail = new Mesh(buildTail(info.kind, this.look), this.material);
    // Tails trail along the waterline so the butt is in clear view.
    if (info.kind !== 'frog') tail.position.set(0, -0.24, -0.08);
    this.butt = new Mesh(buildButt(this.look), this.buttMaterial);

    const armGeo = buildArm(info.kind, this.look);
    const handGeo = buildHand(info.kind, this.look);
    const shoulderY = this.look.bodyR * this.look.body[1] * 1.35;
    this.shoulders = [-1, 1].map((side) => new Vector3(side * this.look.bodyR * this.look.body[0] * 0.95, shoulderY, 0.08));
    this.arms = this.shoulders.map((p) => {
      const a = new Mesh(armGeo, this.material);
      a.position.copy(p);
      return a;
    });
    this.hands = this.shoulders.map(() => new Mesh(handGeo, this.material));
    for (const m of [bodyMesh, this.head, tail, this.butt, ...this.arms, ...this.hands]) {
      m.castShadow = true;
      const ink = new Mesh(m.geometry, this.outline);
      ink.raycast = () => {};
      m.add(ink);
      this.spin.add(m);
    }
    // Gas comes out from between the cheeks.
    const r = this.look.bodyR;
    this.rump.position.set(0, r * this.look.body[1] * 0.85, -r * this.look.body[2] * 1.12);
    this.spin.add(this.rump);
    this.spin.rotation.x = LEAN;
    this.group.add(this.spin);
  }

  /** Impacts and checkpoints: the crew stay put. */
  bounce(_strength: number): void {}

  /** Blasts don't move the crew (their heat is tracked by the simulation). */
  blast(_power: number): void {}

  update(_dt: number, time: number, s: CritterPose): void {
    this.spin.rotation.y = this.restYaw;

    // The butt reddens with heat; overheated, it glows and throbs.
    const h = s.heat * s.heat * (3 - 2 * s.heat); // smoothstep: stays fur-coloured for a moment
    this.buttMaterial.color.copy(this.fur).lerp(HOT, h);
    this.buttMaterial.emissiveIntensity = s.overheated ? 0.55 + 0.35 * Math.sin(time * 10) : Math.max(0, h - 0.5) * 0.9;

    // Hands planted on the tube; arms reach to them.
    this.spin.updateMatrix();
    _inv.copy(this.spin.matrix).invert();
    _qa.copy(this.spin.quaternion).invert();
    for (let i = 0; i < 2; i++) {
      const sideSign = i === 0 ? -1 : 1;
      const hand = this.hands[i];
      _t.copy(this.handTargets[i]).applyMatrix4(_inv);
      // Palm down on the tube, fingers curling over it, splayed slightly outward.
      _euler.set(0.45, this.restYaw - sideSign * 0.3, 0);
      _qb.setFromEuler(_euler);
      hand.quaternion.copy(_qa).multiply(_qb);
      hand.position.copy(_t);
      _d.copy(_t).sub(this.shoulders[i]);
      const len = Math.max(0.05, _d.length());
      this.arms[i].quaternion.setFromUnitVectors(DOWN, _d.divideScalar(len));
      this.arms[i].scale.set(1, len / ARM_REACH, 1);
    }
  }

  dispose(): void {
    this.material.dispose();
    this.buttMaterial.dispose();
    this.outline.dispose();
  }
}
