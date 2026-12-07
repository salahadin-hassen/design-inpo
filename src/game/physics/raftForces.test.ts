import { describe, expect, it } from 'vitest';
import { Quaternion, Vector3 } from 'three';
import { blastImpulse, computeWaterForces, seatPoint, seatPushForces, type BodyState } from './raftForces';
import { CREW_TUNING, GRAVITY, RAFT } from './raftTuning';
import type { SeatState } from './crew';

const inertia = { x: 30, y: 60, z: 30 };
const state = (o: Partial<BodyState> = {}): BodyState => ({
  position: new Vector3(0, 0.12, 0),
  rotation: new Quaternion(),
  linvel: new Vector3(),
  angvel: new Vector3(),
  ...o,
});
const seat = (pushX: number, pushZ: number): SeatState => ({
  role: 'player',
  pushX,
  pushZ,
  charge: 0,
  charging: false,
  cooldown: 0,
  lastBlastAt: -Infinity,
  lastBlastPower: 0,
  lastBlastX: 0,
  lastBlastZ: 1,
  distracted: false,
  heat: 0,
  overheated: false,
});
const idle = () => seat(0, 0);

/** Net yaw torque (about +y through the body origin) of point forces. */
const yawTorque = (s: BodyState, forces: { force: Vector3; point: Vector3 }[]) =>
  forces.reduce((t, { force, point }) => {
    const r = point.clone().sub(s.position);
    return t + (r.z * force.x - r.x * force.z);
  }, 0);

describe('computeWaterForces', () => {
  it('buoyancy roughly balances weight at the resting height', () => {
    const f = computeWaterForces(state(), inertia);
    const lift = f.pointForces.reduce((s, pf) => s + pf.force.y, 0);
    expect(f.submerged).toBe(1);
    expect(lift / (RAFT.mass * -GRAVITY)).toBeGreaterThan(0.9);
    expect(lift / (RAFT.mass * -GRAVITY)).toBeLessThan(1.1);
  });

  it('gives no lift out of the water', () => {
    const f = computeWaterForces(state({ position: new Vector3(0, 5, 0) }), inertia);
    expect(f.pointForces).toHaveLength(0);
    expect(f.force.length()).toBe(0);
  });

  it('drags the round ring the same in every direction (no keel)', () => {
    const fwd = computeWaterForces(state({ linvel: new Vector3(0, 0, 5) }), inertia);
    const side = computeWaterForces(state({ linvel: new Vector3(5, 0, 0) }), inertia);
    expect(fwd.force.z).toBeLessThan(0);
    expect(side.force.x).toBeCloseTo(fwd.force.z);
  });

  it('has no steering of its own, only resistance to spinning', () => {
    expect(computeWaterForces(state(), inertia).torque.y).toBe(0);
    expect(computeWaterForces(state({ angvel: new Vector3(0, 2, 0) }), inertia).torque.y).toBeLessThan(0);
  });

  it('applies a righting torque when tilted', () => {
    const rolled = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), 0.5);
    expect(computeWaterForces(state({ rotation: rolled }), inertia).torque.z).toBeLessThan(0);
  });
});

describe('seat pushes', () => {
  it('act at each seat around the ring, above the water', () => {
    const s = state();
    CREW_TUNING.seats.forEach(([x, z], i) => {
      const pt = seatPoint(s, i);
      expect(pt.x).toBeCloseTo(x);
      expect(pt.z).toBeCloseTo(z);
      expect(pt.y).toBeGreaterThan(s.position.y);
    });
  });

  it('four seats pushing forward give pure forward force and no yaw torque', () => {
    const s = state();
    const forces = seatPushForces(s, [seat(0, 1), seat(0, 1), seat(0, 1), seat(0, 1)], 4, 1);
    const total = forces.reduce((v, f) => v.add(f.force), new Vector3());
    expect(total.z).toBeCloseTo(RAFT.mass * CREW_TUNING.tootAccel);
    expect(Math.abs(total.x)).toBeLessThan(1e-6);
    expect(Math.abs(yawTorque(s, forces))).toBeLessThan(1e-6);
  });

  it('a lone port-side pusher produces clockwise (right) yaw torque', () => {
    const s = state();
    const forces = seatPushForces(s, [seat(0, 1), idle(), idle(), idle()], 4, 1);
    expect(yawTorque(s, forces)).toBeLessThan(0);
  });

  it('each seat gets an equal share of the crew total, so team size does not change top speed', () => {
    const s = state();
    const two = seatPushForces(s, [seat(0, 1), seat(0, 1)], 2, 1).reduce((v, f) => v + f.force.z, 0);
    const four = seatPushForces(s, [seat(0, 1), seat(0, 1), seat(0, 1), seat(0, 1)], 4, 1).reduce((v, f) => v + f.force.z, 0);
    expect(two).toBeCloseTo(four);
  });

  it('pushes follow the push frame (the course direction), not the spinning ring', () => {
    const spun = state({ rotation: new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), 2.1) });
    const [up] = seatPushForces(spun, [seat(0, 1)], 1, 1, 0);
    expect(up.force.z).toBeGreaterThan(0);
    expect(Math.abs(up.force.x)).toBeLessThan(1e-6);
    const [alongX] = seatPushForces(state(), [seat(0, 1)], 1, 1, Math.PI / 2);
    expect(alongX.force.x).toBeGreaterThan(0);
    const [left] = seatPushForces(state(), [seat(1, 0)], 1, 1, 0);
    expect(left.force.x).toBeGreaterThan(0); // +x is left when the course runs +z
  });

  it('pushes need water', () => {
    expect(seatPushForces(state(), [seat(0, 1)], 1, 0)).toHaveLength(0);
  });
});

describe('blast impulse', () => {
  it('scales with power and sync, lifts a little, and acts at the seat', () => {
    const s = state();
    const weak = blastImpulse(s, { seat: 2, dirX: 0, dirZ: 1, power: 0.35, sync: 1, multiplier: 0.35, topUp: false }, 4);
    const strong = blastImpulse(s, { seat: 2, dirX: 0, dirZ: 1, power: 1, sync: 3, multiplier: 1.6, topUp: false }, 4);
    expect(strong.force.z).toBeGreaterThan(weak.force.z * 4);
    expect(strong.force.y).toBeGreaterThan(0);
    expect(strong.point.z).toBeLessThan(0); // back-left seat
    expect(strong.point.x).toBeGreaterThan(0);
  });
});
