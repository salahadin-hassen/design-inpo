import type { Vector3 } from 'three';
import type { Course } from '../course';
import type { Simulation } from '../Simulation';
import { BUMPER_RADIUS, PILLAR_RADIUS, URCHIN_RADIUS } from '../entities/obstacleBodies';
import { RAFT } from '../physics/raftTuning';

/** Something to steer round: where it sits along the course (u), how far off the centreline, how wide, how bad. */
interface Hazard {
  u: number;
  lateral: number;
  radius: number;
  weight: number;
}

const hazardCache = new WeakMap<Course, Hazard[]>();

function lateralAt(course: Course, u: number, p: Vector3): number {
  const f = course.frameAt(u);
  return (p.x - f.position.x) * f.right.x + (p.z - f.position.z) * f.right.z;
}

/** The fixed hazards of a course, measured once. */
function staticHazards(course: Course): Hazard[] {
  let list = hazardCache.get(course);
  if (list) return list;
  list = [];
  for (const o of course.obstacles) {
    const lateral = lateralAt(course, o.u, o.position);
    if (o.kind === 'pillar') list.push({ u: o.u, lateral, radius: PILLAR_RADIUS, weight: 3 });
    else if (o.kind === 'bumper') list.push({ u: o.u, lateral, radius: BUMPER_RADIUS, weight: 2 });
    else if (o.kind === 'urchin') list.push({ u: o.u, lateral, radius: URCHIN_RADIUS + 0.4, weight: 5 });
    // Spinners sweep most of the channel; the hub is the one part you can always miss.
    else if (o.kind === 'sweeper' || o.kind === 'turnstile') list.push({ u: o.u, lateral, radius: 1.7, weight: 3 });
  }
  for (const s of course.islandSpine) {
    const near = course.nearest(s.position);
    list.push({ u: course.samples[near.index].u, lateral: near.lateral, radius: s.radius, weight: 6 });
  }
  for (const w of course.whirlpools) list.push({ u: w.u, lateral: lateralAt(course, w.u, w.position), radius: w.radius * 0.75, weight: 2.5 });
  hazardCache.set(course, list);
  return list;
}

/**
 * Score lanes across the channel ahead and return the cheapest: hazards the
 * raft would touch cost more the nearer they are, and changing lane costs a
 * little so the pilot doesn't dither.
 */
export function chooseLane(sim: Simulation, from: { u: number; lateral: number }, prevLane: number): number {
  const course = sim.course;
  const hazards: Hazard[] = [...staticHazards(course)];
  for (const log of sim.obstacles.logs) {
    const pos = log.body.translation() as Vector3;
    const near = course.nearest(pos);
    hazards.push({ u: course.samples[near.index].u, lateral: near.lateral, radius: 1.6, weight: 2 });
  }
  const hw = course.frameAt(from.u + 8 / course.length).halfWidth;
  const edge = Math.max(0, hw - RAFT.radius - 0.4);
  let best = 0;
  let bestCost = Infinity;
  for (let lane = -edge; lane <= edge + 1e-6; lane += Math.max(0.25, edge / 8)) {
    let cost = 0.08 * Math.abs(lane - from.lateral) + 0.05 * Math.abs(lane - prevLane) + 0.01 * Math.abs(lane);
    for (const h of hazards) {
      const du = (h.u - from.u) * course.length;
      if (du < -3 || du > 22) continue;
      const clear = h.radius + RAFT.radius + 0.6 - Math.abs(lane - h.lateral);
      if (clear > 0) cost += clear * h.weight * (1 - Math.max(0, du) / 26);
    }
    if (cost < bestCost) {
      bestCost = cost;
      best = lane;
    }
  }
  return best;
}

/** Metres to the nearest lock ahead that is not showing green, or null. */
export function lockAhead(sim: Simulation, u: number): { distance: number; up: boolean } | null {
  for (const g of sim.obstacles.gates) {
    const d = (g.placement.u - u) * sim.course.length;
    if (d < -1 || d > 11) continue;
    if (g.signal && g.signal !== 'open') return { distance: d, up: g.signal === 'closed' };
  }
  return null;
}

/**
 * A test pilot that looks down the course, picks the cheapest lane round
 * what's ahead, and returns the push that heads there. Pushes are in the
 * push frame (`push` up the course, `side` + = right), exactly what a
 * player's keys produce. Used by headless tests; never shipped in gameplay.
 */
export function autopilot(sim: Simulation, lane = 0, lookAhead = 6): { push: number; side: number } {
  const s = sim.raft.state;
  const course = sim.course;
  const near = course.nearest(s.position);
  const sample = course.samples[Math.min(course.samples.length - 1, near.index + lookAhead)];
  const tx = sample.position.x + sample.right.x * lane - s.position.x;
  const tz = sample.position.z + sample.right.z * lane - s.position.z;
  // Into the push frame: forward = (sin φ, cos φ), left = (cos φ, −sin φ).
  const f = sim.frameYaw;
  const up = tx * Math.sin(f) + tz * Math.cos(f);
  const left = tx * Math.cos(f) - tz * Math.sin(f);
  // Bleed off sideways drift: aim against the current lateral velocity a little.
  const v = s.linvel;
  const vLeft = v.x * Math.cos(f) - v.z * Math.sin(f);
  const a = Math.atan2(left - vLeft * 0.25, up);
  return { push: Math.cos(a), side: -Math.sin(a) };
}

/**
 * Stateful test pilot: steers round hazards with `chooseLane`, waits for
 * locks to drop, backs off when pinned, rests an overheated crew, and calls
 * a reset if it stops making progress. Everything it does is something a
 * human crew can do.
 */
export class TestPilot {
  private slowFor = 0;
  private reverseFor = 0;
  private sinceProgress = 0;
  private lastGate = 0;
  private lane = 0;
  /** seconds spent waiting at locks (for benchmarks) */
  waited = 0;

  step(sim: Simulation, dt: number): { push: number; side: number; reset: boolean } {
    const course = sim.course;
    const near = course.nearest(sim.raft.state.position);
    const here = { u: course.samples[near.index].u, lateral: near.lateral };
    this.lane = chooseLane(sim, here, this.lane);
    const aim = autopilot(sim, this.lane);
    if (sim.race.nextGate !== this.lastGate) {
      this.lastGate = sim.race.nextGate;
      this.sinceProgress = 0;
    }
    this.sinceProgress += dt;
    if (this.sinceProgress > 30) {
      this.sinceProgress = 0;
      return { push: 0, side: 0, reset: true };
    }
    // Overheated: let go and rest until the butts cool down.
    if (sim.crew.seats.some((s) => s.role !== 'passenger' && s.overheated)) {
      this.slowFor = 0;
      return { push: 0, side: 0, reset: false };
    }
    // A lock ahead is up or about to rise: hold station short of it (but never stop on top of it).
    const lock = lockAhead(sim, here.u);
    if (lock && lock.distance > 1.2) {
      this.slowFor = 0;
      this.waited += dt;
      const fwd = sim.raft.state.linvel.dot(course.samples[near.index].tangent);
      const brake = lock.distance < 6 ? Math.max(-1, Math.min(0.3, -fwd * 0.6 - (6 - lock.distance) * 0.15)) : 0.25;
      return { push: brake, side: aim.side * 0.5, reset: false };
    }
    if (this.reverseFor > 0) {
      this.reverseFor -= dt;
      return { push: -1, side: -aim.side, reset: false };
    }
    this.slowFor = sim.raft.horizontalSpeed < 2.5 ? this.slowFor + dt : 0;
    if (this.slowFor > 1.5) {
      this.slowFor = 0;
      this.reverseFor = 0.9;
    }
    return { ...aim, reset: false };
  }
}
