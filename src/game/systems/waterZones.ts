import { Vector3 } from 'three';
import type { Course, CourseSample, CurrentZone, Whirlpool } from '../course';

/**
 * Water that moves things: currents (course-aligned strips) and whirlpools.
 * Pure functions returning accelerations, so the simulation can apply them to
 * the raft and to floating debris alike, and tests can check the rules.
 */

/** Metres over which a current fades in at its edges, so you feel it build. */
const EDGE_LATERAL = 1.5;
const EDGE_ALONG = 4;

const smooth = (t: number) => {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
};

/**
 * Acceleration of one current at a point given by its course sample and
 * lateral offset. Adds into `out` (x, z) and returns the strength factor 0..1.
 */
export function addCurrent(z: CurrentZone, s: CourseSample, lateral: number, courseLength: number, scale: number, out: Vector3): number {
  const u = s.u;
  if (u < z.u0 || u > z.u1 || lateral < z.lat0 || lateral > z.lat1) return 0;
  const along = Math.min(u - z.u0, z.u1 - u) * courseLength;
  const side = Math.min(lateral - z.lat0, z.lat1 - lateral);
  const k = smooth(along / EDGE_ALONG) * smooth(side / EDGE_LATERAL);
  const a = z.accel * k * scale;
  switch (z.dir) {
    case 'along':
      out.x += s.tangent.x * a;
      out.z += s.tangent.z * a;
      break;
    case 'against':
      out.x -= s.tangent.x * a;
      out.z -= s.tangent.z * a;
      break;
    case 'right':
      out.x += s.right.x * a;
      out.z += s.right.z * a;
      break;
    case 'left':
      out.x -= s.right.x * a;
      out.z -= s.right.z * a;
      break;
  }
  return k;
}

/** All currents at a point on the course. */
export function currentsAt(course: Course, index: number, lateral: number, scale: number, out: Vector3): Vector3 {
  const s = course.samples[index];
  for (const z of course.currents) addCurrent(z, s, lateral, course.length, scale, out);
  return out;
}

/** Strength profile across a whirlpool: 0 at the centre and the rim, 1 halfway out. */
export const whirlBump = (k: number) => 4 * k * (1 - k);

/** How firmly whirlpool water drags a floating thing towards its own velocity (1/s). */
export const WHIRL_GRIP = 1.6;

/** Velocity (m/s) of a whirlpool's water at (x, z), into `out`; false outside it. */
export function whirlpoolFlow(w: Whirlpool, x: number, z: number, scale: number, out: Vector3): boolean {
  const dx = x - w.position.x;
  const dz = z - w.position.z;
  const r = Math.hypot(dx, dz);
  out.set(0, 0, 0);
  if (r >= w.radius || r < 1e-4) return r < w.radius;
  const k = r / w.radius;
  const bump = whirlBump(k);
  // Counter-clockwise from above is (dz, -dx)/r; the eye still churns a little.
  const swirl = w.sense * w.swirl * Math.max(bump, 0.3 * (1 - k)) * scale;
  const pull = w.pull * bump * scale;
  out.x = (dz * swirl - dx * pull) / r;
  out.z = (-dx * swirl - dz * pull) / r;
  return true;
}

const _flow = new Vector3();

/**
 * A whirlpool carries what floats in it along with its water: the acceleration
 * drags the body's velocity `vel` towards the water's (swirling, sucking in).
 * You can only escape by out-pushing that grip. Added into `out`; returns the
 * yaw acceleration (rad/s²) it puts on a raft there, strongest in the eye.
 */
export function addWhirlpool(w: Whirlpool, x: number, z: number, vel: { x: number; z: number }, scale: number, out: Vector3): number {
  if (!whirlpoolFlow(w, x, z, scale, _flow)) return 0;
  out.x += (_flow.x - vel.x) * WHIRL_GRIP;
  out.z += (_flow.z - vel.z) * WHIRL_GRIP;
  const k = Math.hypot(x - w.position.x, z - w.position.z) / w.radius;
  return w.sense * w.spin * (1 - k) * scale;
}

/** All whirlpools at a point; returns the summed yaw acceleration. */
export function whirlpoolsAt(course: Course, x: number, z: number, vel: { x: number; z: number }, scale: number, out: Vector3): number {
  let spin = 0;
  for (const w of course.whirlpools) spin += addWhirlpool(w, x, z, vel, scale, out);
  return spin;
}
