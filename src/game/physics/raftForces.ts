import { Quaternion, Vector3 } from 'three';
import { WATER_LEVEL } from '../course';
import type { Blast, SeatState } from './crew';
import { CREW_TUNING, RAFT } from './raftTuning';

/**
 * Pure raft force model. No Rapier, no rendering: the same functions run in
 * the browser, in tests, and later on a server.
 *
 * There is no steering controller. The water only floats, drags and rights
 * the round ring. Every bit of propulsion and spin comes from crew pushes
 * applied at their seats, so off-centre pushes spin the ring through real torque.
 *
 * Push directions live in the "push frame": +z is up the course (up the
 * screen), +x is left. The frame's yaw comes from the simulation.
 */

export interface BodyState {
  position: Vector3;
  rotation: Quaternion;
  linvel: Vector3;
  angvel: Vector3;
}

export interface PointForce {
  force: Vector3;
  point: Vector3;
}

export interface WaterForces {
  /** buoyancy, applied at the float points (so it also levels the raft) */
  pointForces: PointForce[];
  /** drag, applied at the centre of mass */
  force: Vector3;
  torque: Vector3;
  /** 0..1, share of float points that are in the water */
  submerged: number;
}

export interface Inertia {
  /** principal inertia about local x, y, z */
  x: number;
  y: number;
  z: number;
}

const _p = new Vector3();
const _r = new Vector3();
const _v = new Vector3();
const _up = new Vector3();
const _axis = new Vector3();
const WORLD_UP = new Vector3(0, 1, 0);

export function computeWaterForces(s: BodyState, inertia: Inertia, mass: number = RAFT.mass): WaterForces {
  const pointForces: PointForce[] = [];
  let wet = 0;

  // Buoyancy: a damped spring at each float point.
  for (const [lx, ly, lz] of RAFT.floatPoints) {
    _p.set(lx, ly, lz).applyQuaternion(s.rotation).add(s.position);
    const depth = WATER_LEVEL - _p.y;
    if (depth <= 0) continue;
    wet++;
    _r.subVectors(_p, s.position);
    _v.crossVectors(s.angvel, _r).add(s.linvel);
    const d = Math.min(depth, RAFT.maxSubmersion);
    const fy = Math.max(0, RAFT.buoyancyStiffness * d - RAFT.buoyancyDamping * _v.y);
    pointForces.push({ force: new Vector3(0, fy, 0), point: _p.clone() });
  }
  const submerged = wet / RAFT.floatPoints.length;

  const force = new Vector3();
  const torque = new Vector3();
  // Water drag: a round ring has no keel, so it is the same in every direction.
  const speed = Math.hypot(s.linvel.x, s.linvel.z);
  if (speed > 1e-6) {
    const drag = (RAFT.dragLinear * speed + RAFT.dragQuadratic * speed * speed) * mass * submerged;
    force.x -= (s.linvel.x / speed) * drag;
    force.z -= (s.linvel.z / speed) * drag;
  }
  // Water resists spinning.
  torque.y -= inertia.y * RAFT.yawDrag * s.angvel.y * submerged;

  // Self-righting: spring the hull's up vector toward world up, damp roll/pitch.
  _up.set(0, 1, 0).applyQuaternion(s.rotation);
  _axis.crossVectors(_up, WORLD_UP);
  const tilt = (inertia.x + inertia.z) / 2;
  torque.x += tilt * (RAFT.rightingStiffness * _axis.x - RAFT.rightingDamping * s.angvel.x);
  torque.z += tilt * (RAFT.rightingStiffness * _axis.z - RAFT.rightingDamping * s.angvel.z);

  return { pointForces, force, torque, submerged };
}

/** World-space point of a seat's push. */
export function seatPoint(s: BodyState, seat: number, out = new Vector3()): Vector3 {
  const [x, z] = CREW_TUNING.seats[seat];
  return out.set(x, CREW_TUNING.pushHeight, z).applyQuaternion(s.rotation).add(s.position);
}

/** A push-frame direction (x left, z up the course) in the world, horizontal. */
export function frameDir(frameYaw: number, lx: number, lz: number, out = new Vector3()): Vector3 {
  const sin = Math.sin(frameYaw);
  const cos = Math.cos(frameYaw);
  // forward = (sin, cos); left = (cos, -sin)
  return out.set(sin * lz + cos * lx, 0, cos * lz - sin * lx);
}

/**
 * Continuous pushes. Each active seat gets an equal share of the crew's
 * total acceleration and applies it at its own corner. Only works in the water.
 */
export function seatPushForces(
  s: BodyState,
  seats: readonly SeatState[],
  activeCount: number,
  submerged: number,
  frameYaw = 0,
  mass: number = RAFT.mass,
): PointForce[] {
  const out: PointForce[] = [];
  if (activeCount === 0 || submerged === 0) return out;
  const perSeat = (mass * CREW_TUNING.tootAccel * submerged) / activeCount;
  seats.forEach((seat, i) => {
    if (seat.pushX === 0 && seat.pushZ === 0) return;
    const f = frameDir(frameYaw, seat.pushX, seat.pushZ).multiplyScalar(perSeat);
    out.push({ force: f, point: seatPoint(s, i) });
  });
  return out;
}

/** Impulse for one blast, applied at the blasting seat. Works a little in the air too. */
export function blastImpulse(s: BodyState, b: Blast, activeCount: number, frameYaw = 0, mass: number = RAFT.mass): PointForce {
  const magnitude = (mass * CREW_TUNING.blast.kick * b.multiplier) / Math.max(1, activeCount);
  const j = frameDir(frameYaw, b.dirX, b.dirZ).multiplyScalar(magnitude);
  j.y += magnitude * CREW_TUNING.blast.lift;
  return { force: j, point: seatPoint(s, b.seat) };
}
