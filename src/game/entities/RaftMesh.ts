import {
  BufferGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
  TorusGeometry,
} from 'three';
import { CREW } from '../crewRoster';
import type { SeatState } from '../physics/crew';
import { CREW_TUNING } from '../physics/raftTuning';
import { PALETTE, merge, paint, paintFaces } from '../scene/geometry';
import { Critter } from './Critters';

/** The swim ring: centre-line radius of the tube and its thickness. */
export const RING_RADIUS = 1.22;
export const TUBE_RADIUS = 0.36;
/** Where the crew float: in the water just outside the tube, chest-deep, arms over it. */
const HOLD_RADIUS = RING_RADIUS + TUBE_RADIUS + 0.28;
const HOLD_Y = -0.12;
/** Hands rest on top of the tube, this far round either side of the critter (radians). */
const HAND_SPREAD = 0.2;
const HAND_RADIUS = RING_RADIUS + 0.06;

const STRIPES = ['#ff6b5e', '#fff6e6'];

function buildRing(): BufferGeometry {
  const parts: BufferGeometry[] = [];
  // The inflatable tube, in eight bold stripes so you can see it spin.
  const tube = new TorusGeometry(RING_RADIUS, TUBE_RADIUS, 24, 64);
  tube.rotateX(Math.PI / 2);
  parts.push(
    paintFaces(tube, (c) => {
      const a = Math.atan2(c.x, c.z) + Math.PI + Math.PI / 8;
      return STRIPES[Math.floor((a / (Math.PI * 2)) * 8) % 2];
    }),
  );
  // Grab rope around the outside, clipped on at eight points.
  const rope = paint(new TorusGeometry(RING_RADIUS + TUBE_RADIUS + 0.02, 0.028, 6, 72), '#f4e3b5');
  rope.rotateX(Math.PI / 2);
  rope.translate(0, 0.02, 0);
  parts.push(rope);
  for (let i = 0; i < 8; i++) {
    const a = ((i + 0.5) / 8) * Math.PI * 2;
    const clip = paint(new SphereGeometry(0.06, 10, 8), '#2d4a6b');
    clip.scale(1, 1.6, 1);
    clip.translate(Math.sin(a) * (RING_RADIUS + TUBE_RADIUS), 0.04, Math.cos(a) * (RING_RADIUS + TUBE_RADIUS));
    parts.push(clip);
  }
  // A woven net floor stretched across the middle.
  const floor = paintFaces(new CylinderGeometry(RING_RADIUS - 0.05, RING_RADIUS - 0.05, 0.05, 48, 1), (_c, n) => (n.y > 0.5 ? '#3fb6c4' : '#2a8794'));
  floor.translate(0, -0.08, 0);
  parts.push(floor);
  for (let i = -3; i <= 3; i++) {
    for (const rot of [0, Math.PI / 2]) {
      const len = 2 * Math.sqrt(Math.max(0, (RING_RADIUS - 0.05) ** 2 - (i * 0.3) ** 2));
      const strand = paint(new CylinderGeometry(0.014, 0.014, len, 4), '#e8fbff');
      strand.rotateX(Math.PI / 2);
      strand.translate(i * 0.3, -0.05, 0);
      strand.rotateY(rot);
      parts.push(strand);
    }
  }
  // Front marker: a valve and a short pennant pole on the tube.
  const valve = paint(new CylinderGeometry(0.06, 0.08, 0.12, 12), '#2d4a6b');
  valve.translate(0, TUBE_RADIUS + 0.02, RING_RADIUS);
  const pole = paint(new CylinderGeometry(0.035, 0.04, 1.3, 8), '#2d4a6b');
  pole.translate(0, TUBE_RADIUS + 0.65, RING_RADIUS);
  const knob = paint(new SphereGeometry(0.08, 12, 8), PALETTE.sun);
  knob.translate(0, TUBE_RADIUS + 1.32, RING_RADIUS);
  parts.push(valve, pole, knob);
  return merge(parts);
}

function buildFlag(): BufferGeometry {
  // A pennant made of strips so it can be bent in update().
  const g = new BufferGeometry();
  const segs = 6;
  const verts: number[] = [];
  const colors: number[] = [];
  const c1 = new Color(PALETTE.sun);
  const c2 = new Color('#2a6fdb');
  for (let i = 0; i < segs; i++) {
    const x0 = (i / segs) * 0.8;
    const x1 = ((i + 1) / segs) * 0.8;
    const h0 = 0.24 * (1 - i / segs);
    const h1 = 0.24 * (1 - (i + 1) / segs);
    verts.push(0, h0, x0, 0, -h0, x0, 0, h1, x1, 0, -h0, x0, 0, -h1, x1, 0, h1, x1);
    const c = i % 2 ? c2 : c1;
    for (let k = 0; k < 6; k++) colors.push(c.r, c.g, c.b);
  }
  g.setAttribute('position', new Float32BufferAttribute(verts, 3));
  g.setAttribute('color', new Float32BufferAttribute(colors, 3));
  g.computeVertexNormals();
  return g;
}

export interface RaftViewState {
  seats: readonly SeatState[];
  /** push-frame yaw minus the ring's rendered yaw: turns push-frame vectors into ring-local ones */
  frameToLocal: number;
  lean: number;
  sway: number;
  speed: number;
  cheering: boolean;
}

/** The inflatable swim ring with its crew sitting around the rim. */
export class RaftMesh {
  readonly group = new Group();
  readonly critters: Critter[];
  private readonly flag: Mesh;
  private readonly flagBase: Float32Array;
  private readonly ringMaterial: MeshStandardMaterial;

  constructor() {
    // Glossy inflatable vinyl.
    this.ringMaterial = new MeshStandardMaterial({ vertexColors: true, roughness: 0.32, metalness: 0 });
    const ring = new Mesh(buildRing(), this.ringMaterial);
    ring.castShadow = true;
    ring.receiveShadow = true;
    this.group.add(ring);

    this.flag = new Mesh(
      buildFlag(),
      new MeshStandardMaterial({ vertexColors: true, side: DoubleSide, roughness: 0.7 }),
    );
    this.flag.position.set(0, TUBE_RADIUS + 1.18, RING_RADIUS);
    this.flag.rotation.y = Math.PI; // trails toward the middle
    this.flag.castShadow = true;
    this.group.add(this.flag);
    this.flagBase = (this.flag.geometry.attributes.position.array as Float32Array).slice();

    this.critters = CREW.map((info, i) => {
      const c = new Critter(info, i * 1.7);
      const [x, z] = CREW_TUNING.seats[i];
      // In the water outside the tube, facing in and holding on (gas bubbles out behind).
      const a = Math.atan2(x, z);
      const gx = Math.sin(a) * HOLD_RADIUS;
      const gz = Math.cos(a) * HOLD_RADIUS;
      c.group.position.set(gx, HOLD_Y, gz);
      c.restYaw = a + Math.PI;
      // Both hands planted on top of the tube, either side of where the critter hangs on.
      c.handTargets.forEach((t, k) => {
        const ha = a + (k === 0 ? 1 : -1) * HAND_SPREAD;
        t.set(Math.sin(ha) * HAND_RADIUS - gx, TUBE_RADIUS + 0.035 - HOLD_Y, Math.cos(ha) * HAND_RADIUS - gz);
      });
      this.group.add(c.group);
      return c;
    });
  }

  update(dt: number, time: number, s: RaftViewState): void {
    const cos = Math.cos(s.frameToLocal);
    const sin = Math.sin(s.frameToLocal);
    s.seats.forEach((seat, i) => {
      // Push-frame vector into ring-local (rotation about +y by frameToLocal).
      const lx = seat.pushX * cos + seat.pushZ * sin;
      const lz = -seat.pushX * sin + seat.pushZ * cos;
      this.critters[i].update(dt, time, {
        role: seat.role,
        pushX: lx,
        pushZ: lz,
        charge: seat.charge,
        heat: seat.heat,
        overheated: seat.overheated,
        distracted: seat.distracted,
        cheering: s.cheering,
        lean: s.lean,
        sway: s.sway,
      });
    });

    // Pennant flutters harder with speed.
    const pos = this.flag.geometry.attributes.position;
    const arr = pos.array as Float32Array;
    const flap = 0.05 + Math.min(1, s.speed / 12) * 0.12;
    for (let i = 0; i < arr.length; i += 3) {
      const along = this.flagBase[i + 2];
      arr[i] = this.flagBase[i] + Math.sin(time * 9 - along * 7) * flap * along * 1.4;
    }
    pos.needsUpdate = true;
  }

  cheer(strength = 0.6): void {
    this.critters.forEach((c) => c.bounce(strength));
  }

  dispose(): void {
    this.critters.forEach((c) => c.dispose());
  }
}
