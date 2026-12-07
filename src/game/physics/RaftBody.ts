import RAPIER from '@dimforge/rapier3d-compat';
import { Quaternion, Vector3 } from 'three';
import type { Pose } from '../course';
import type { Blast, Crew } from './crew';
import { blastImpulse, computeWaterForces, seatPushForces, type BodyState, type Inertia } from './raftForces';
import { RAFT } from './raftTuning';

const _q = new Quaternion();

/** The raft's Rapier rigid body plus the arcade force model that drives it. */
/** Solid-disc inertia for the ring alone, so the crew's wider bumper collider doesn't make it sluggish. */
function ringInertia(): { x: number; y: number; z: number } {
  const m = RAFT.mass;
  const r = RAFT.inertiaRadius;
  const h = RAFT.halfHeight * 2;
  const tilt = (m * (3 * r * r + h * h)) / 12;
  return { x: tilt, y: (m * r * r) / 2, z: tilt };
}

export class RaftBody {
  readonly body: RAPIER.RigidBody;
  readonly collider: RAPIER.Collider;
  readonly state: BodyState = {
    position: new Vector3(),
    rotation: new Quaternion(),
    linvel: new Vector3(),
    angvel: new Vector3(),
  };
  submerged = 1;
  private readonly inertia: Inertia;

  constructor(world: RAPIER.World, spawn: Pose) {
    this.body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setLinearDamping(RAFT.linearDamping)
        .setAngularDamping(RAFT.angularDamping)
        .setCcdEnabled(true)
        .setCanSleep(false),
    );
    this.collider = world.createCollider(
      RAPIER.ColliderDesc.roundCylinder(RAFT.halfHeight - RAFT.borderRadius, RAFT.radius - RAFT.borderRadius, RAFT.borderRadius)
        .setMassProperties(RAFT.mass, { x: 0, y: 0, z: 0 }, ringInertia(), { x: 0, y: 0, z: 0, w: 1 })
        .setFriction(0.25)
        .setRestitution(0.45)
        .setActiveEvents(RAPIER.ActiveEvents.CONTACT_FORCE_EVENTS)
        .setContactForceEventThreshold(1500),
      this.body,
    );
    const pi = this.body.principalInertia();
    this.inertia = { x: pi.x, y: pi.y, z: pi.z };
    this.place(spawn);
  }

  /** Teleport to a pose, at rest. */
  place(pose: Pose): void {
    _q.setFromAxisAngle(new Vector3(0, 1, 0), pose.yaw);
    this.body.setTranslation({ x: pose.position.x, y: 0.15, z: pose.position.z }, true);
    this.body.setRotation({ x: _q.x, y: _q.y, z: _q.z, w: _q.w }, true);
    this.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.body.resetForces(true);
    this.body.resetTorques(true);
    this.readState();
  }

  /**
   * Apply one fixed step: water forces, every seat's push at its own corner,
   * and blast impulses at the blasting seats.
   */
  applyCrew(crew: Crew, blasts: readonly Blast[], frameYaw: number): void {
    this.readState();
    const w = computeWaterForces(this.state, this.inertia);
    this.submerged = w.submerged;

    const b = this.body;
    b.resetForces(false);
    b.resetTorques(false);
    for (const pf of w.pointForces) b.addForceAtPoint(pf.force, pf.point, true);
    b.addForce(w.force, true);
    b.addTorque(w.torque, true);
    for (const pf of seatPushForces(this.state, crew.seats, crew.activeCount, w.submerged, frameYaw)) {
      b.addForceAtPoint(pf.force, pf.point, true);
    }
    for (const blast of blasts) {
      const j = blastImpulse(this.state, blast, crew.activeCount, frameYaw);
      b.applyImpulseAtPoint(j.force, j.point, true);
    }

    // Safety net against runaway velocities (keeps CCD and the camera sane).
    const v = b.linvel();
    const speed = Math.hypot(v.x, v.y, v.z);
    if (speed > RAFT.maxSpeed) {
      const k = RAFT.maxSpeed / speed;
      b.setLinvel({ x: v.x * k, y: v.y * k, z: v.z * k }, true);
    }
  }

  /**
   * Moving water: an acceleration (m/s², horizontal) and a yaw acceleration
   * (rad/s²) from currents and whirlpools, scaled by how much of the raft is
   * in the water. Call after applyCrew in the same step.
   */
  applyWater(accel: { x: number; z: number }, yawAccel: number): void {
    const k = RAFT.mass * this.submerged;
    if (accel.x !== 0 || accel.z !== 0) this.body.addForce({ x: accel.x * k, y: 0, z: accel.z * k }, true);
    if (yawAccel !== 0) this.body.addTorque({ x: 0, y: this.inertia.y * yawAccel * this.submerged, z: 0 }, true);
  }

  readState(): void {
    const t = this.body.translation();
    const r = this.body.rotation();
    const lv = this.body.linvel();
    const av = this.body.angvel();
    this.state.position.set(t.x, t.y, t.z);
    this.state.rotation.set(r.x, r.y, r.z, r.w);
    this.state.linvel.set(lv.x, lv.y, lv.z);
    this.state.angvel.set(av.x, av.y, av.z);
  }

  /** World-space up-vector y component: 1 upright, <0 upside down. */
  get uprightness(): number {
    const q = this.state.rotation;
    return 1 - 2 * (q.x * q.x + q.z * q.z);
  }

  /** Heading of the ring's front, radians (0 = +z). */
  get yaw(): number {
    const q = this.state.rotation;
    return Math.atan2(2 * (q.x * q.z + q.w * q.y), 1 - 2 * (q.x * q.x + q.y * q.y));
  }

  /** Yaw rate, rad/s, positive = turning left (counter-clockwise from above). */
  get yawRate(): number {
    return this.state.angvel.y;
  }

  get horizontalSpeed(): number {
    const v = this.state.linvel;
    return Math.hypot(v.x, v.z);
  }
}
