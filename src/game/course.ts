import { CatmullRomCurve3, Vector3 } from 'three';

/**
 * Course layout: pure data and geometry, shared by the simulation (walls,
 * gates, obstacle placement) and the renderer (banks, decorations).
 */

export const WATER_LEVEL = 0;

/** Centerline control points (x, z). The course starts heading +z. */
const CONTROL_POINTS: ReadonlyArray<readonly [number, number]> = [
  [0, -10],
  [0, 40],
  [10, 80],
  [35, 110],
  [70, 122],
  [102, 106],
  [118, 75],
  [142, 54],
  [176, 60],
  [196, 92],
  [190, 132],
  [160, 160],
  [120, 178],
  [82, 196],
  [58, 226],
  [62, 266],
  [92, 290],
  [128, 296],
];

const BASE_HALF_WIDTH = 9;
/** [u, how much narrower (negative = wider), spread] */
const NARROWS: ReadonlyArray<readonly [number, number, number]> = [
  [0.31, 2.4, 0.03],
  // The Fork: the river opens up around an island.
  [0.562, -4.6, 0.042],
  [0.7, 2.2, 0.03],
];

/**
 * Coral Run, in seven sections. Each one introduces or combines a mechanic:
 *  1 Warm-up Lagoon  (to CP1)  steering, a helpful tailwind lane
 *  2 First Lock      (to CP2)  a slow pop-up lock: timing, "push now!"
 *  3 Whirl Bend      (to CP3)  a whirlpool beside urchins, then a crosscurrent
 *  4 Spin Cycle      (to CP4)  sweeper, pinball bumpers, turnstile
 *  5 The Fork        (to CP5)  rapids lane (fast, urchins) or calm lane (logs)
 *  6 Lock Run        (to CP6)  two locks in a row in the narrows
 *  7 Finale                    crosscurrent, big whirlpool, last lock, turnstile
 */
export const CHECKPOINT_US = [0.12, 0.215, 0.345, 0.49, 0.635, 0.78] as const;
export const FINISH_U = 0.962;
export const SPAWN_U = 0.03;

export const SECTIONS = [
  { name: 'Warm-up Lagoon', u: 0 },
  { name: 'First Lock', u: 0.12 },
  { name: 'Whirl Bend', u: 0.215 },
  { name: 'Spin Cycle', u: 0.345 },
  { name: 'The Fork', u: 0.49 },
  { name: 'Lock Run', u: 0.635 },
  { name: 'Finale', u: 0.78 },
] as const;

export type ObstacleKind = 'buoy' | 'pillar' | 'bumper' | 'sweeper' | 'slider' | 'turnstile' | 'popGate' | 'urchin' | 'log';

/** Extra per-obstacle settings. */
export interface ObstacleParams {
  /** popGate: seconds per open/closed cycle */
  period?: number;
  /** popGate: fraction of the cycle it is down (passable) */
  open?: number;
  /** fixed phase (cycles for popGate, radians for spinners); random when omitted */
  phase?: number;
}

/** [kind, u along course, lateral offset in metres from the centreline (+ = right), params] */
type Spec = readonly [ObstacleKind, number, number, ObstacleParams?];

const OBSTACLE_LAYOUT: readonly Spec[] = [
  // 1 Warm-up Lagoon: a gentle slalom, then a pillar to steer round.
  ['buoy', 0.074, -4.5],
  ['buoy', 0.08, 0],
  ['buoy', 0.086, 4.5],
  ['pillar', 0.1, 4],
  ['bumper', 0.109, 1.2],
  // 2 First Lock: a slow, generous pop-up lock between two pillars.
  ['buoy', 0.135, -3],
  ['buoy', 0.14, 3],
  ['popGate', 0.168, 0, { period: 6.5, open: 0.6, phase: 0.1 }],
  ['pillar', 0.19, -4.5],
  ['pillar', 0.196, 4.5],
  // 3 Whirl Bend: urchins guard the safe side of the whirlpool; a crosscurrent shoves you at more.
  ['urchin', 0.248, 6.6],
  ['urchin', 0.258, 6.9],
  ['urchin', 0.268, 6.4],
  ['urchin', 0.298, 4.6],
  ['urchin', 0.308, 4.4],
  ['slider', 0.327, 0],
  // 4 Spin Cycle
  ['sweeper', 0.375, 0],
  ['bumper', 0.413, -4],
  ['bumper', 0.413, 4],
  ['turnstile', 0.447, 0],
  // 5 The Fork: rapids on the right (urchins), calm on the left (logs drift at you).
  ['urchin', 0.548, 7.4],
  ['urchin', 0.562, 11.6],
  ['urchin', 0.576, 7.6],
  ['buoy', 0.54, -7],
  ['log', 0.59, -9],
  ['log', 0.575, -4],
  ['log', 0.56, -10],
  // 6 Lock Run: two locks timed as a "green wave" at a good cruising speed.
  ['popGate', 0.665, 0, { period: 5, open: 0.55, phase: 0 }],
  ['popGate', 0.7, 0, { period: 5, open: 0.55, phase: 0.42 }],
  ['slider', 0.727, 0],
  ['urchin', 0.75, -4.2],
  ['urchin', 0.75, 4.2],
  // 7 Finale
  ['pillar', 0.818, 3],
  ['urchin', 0.808, -6.6],
  ['urchin', 0.822, -6.2],
  ['bumper', 0.893, -5],
  ['bumper', 0.893, 5],
  ['popGate', 0.912, 0, { period: 4.6, open: 0.5 }],
  ['turnstile', 0.937, 0],
];

/** Water currents, in course coordinates (lateral metres from the centreline, + = right). */
export type CurrentDir = 'along' | 'against' | 'right' | 'left';
export interface CurrentZone {
  id: number;
  u0: number;
  u1: number;
  lat0: number;
  lat1: number;
  dir: CurrentDir;
  /** m/s² of push on anything floating in it */
  accel: number;
}

const CURRENTS: ReadonlyArray<Omit<CurrentZone, 'id'>> = [
  { u0: 0.09, u1: 0.118, lat0: -9, lat1: -2.5, dir: 'along', accel: 2.6 }, // tailwind lane
  { u0: 0.284, u1: 0.312, lat0: -7, lat1: 7, dir: 'right', accel: 2.2 }, // crosscurrent into urchins
  { u0: 0.528, u1: 0.598, lat0: 5.9, lat1: 14, dir: 'along', accel: 6 }, // the rapids
  { u0: 0.525, u1: 0.602, lat0: -14, lat1: 1.2, dir: 'against', accel: 1.6 }, // calm lane, carries logs at you
  { u0: 0.798, u1: 0.836, lat0: -9, lat1: 9, dir: 'left', accel: 2.4 }, // finale crosscurrent
];

export interface Whirlpool {
  id: number;
  u: number;
  position: Vector3;
  radius: number;
  /** m/s the water circles at, at its strongest ring */
  swirl: number;
  /** m/s the water flows inward, at its strongest ring */
  pull: number;
  /** rad/s² of spin it puts on a raft at its centre */
  spin: number;
  /** +1 counter-clockwise from above, -1 clockwise */
  sense: number;
}

/** [u, lateral metres, radius, swirl, pull, spin, sense] */
const WHIRLPOOLS: ReadonlyArray<readonly [number, number, number, number, number, number, number]> = [
  [0.258, -2.2, 5, 4.5, 2.6, 2.2, 1],
  [0.864, 0, 6, 5.5, 3.2, 2.8, -1],
];

/** The island at the Fork: a rocky spine from u0 to u1 at a lateral offset, up to `radius` thick. */
export interface Island {
  u0: number;
  u1: number;
  lateral: number;
  radius: number;
}
const ISLAND: Island = { u0: 0.524, u1: 0.6, lateral: 3.6, radius: 2.3 };

export interface CourseSample {
  u: number;
  position: Vector3;
  /** unit, horizontal */
  tangent: Vector3;
  /** unit, horizontal; screen-right when looking along the tangent */
  right: Vector3;
  halfWidth: number;
}

export interface Gate {
  index: number;
  u: number;
  position: Vector3;
  forward: Vector3;
  right: Vector3;
  halfWidth: number;
  isFinish: boolean;
}

export interface ObstaclePlacement {
  id: number;
  kind: ObstacleKind;
  params: ObstacleParams;
  u: number;
  position: Vector3;
  /** yaw of the course tangent at this point */
  yaw: number;
  right: Vector3;
  halfWidth: number;
  /** deterministic per-obstacle phase for animated obstacles */
  phase: number;
}

export interface Pose {
  position: Vector3;
  yaw: number;
}

export interface Course {
  length: number;
  samples: CourseSample[];
  gates: Gate[];
  obstacles: ObstaclePlacement[];
  currents: CurrentZone[];
  whirlpools: Whirlpool[];
  island: Island;
  /** Island spine points (centre, radius) for its collider and mesh. */
  islandSpine: { position: Vector3; radius: number }[];
  spawn: Pose;
  /** Respawn pose after passing `gateIndex` (-1 = start). */
  respawnPose(gateIndex: number): Pose;
  frameAt(u: number): CourseSample;
  /** Closest centerline sample; `hint` speeds up the search for a moving object. */
  nearest(p: Vector3, hint?: number): { index: number; lateral: number };
}

export function halfWidthAt(u: number): number {
  let hw = BASE_HALF_WIDTH;
  for (const [c, depth, spread] of NARROWS) hw -= depth * Math.exp(-(((u - c) / spread) ** 2));
  return hw;
}

export const yawOf = (dir: Vector3) => Math.atan2(dir.x, dir.z);

export function createCourse(): Course {
  const curve = new CatmullRomCurve3(
    CONTROL_POINTS.map(([x, z]) => new Vector3(x, WATER_LEVEL, z)),
    false,
    'centripetal',
  );
  const length = curve.getLength();

  const frameAt = (u: number): CourseSample => {
    const uu = Math.min(1, Math.max(0, u));
    const position = curve.getPointAt(uu);
    position.y = WATER_LEVEL;
    const tangent = curve.getTangentAt(uu);
    tangent.y = 0;
    tangent.normalize();
    const right = new Vector3(-tangent.z, 0, tangent.x);
    return { u: uu, position, tangent, right, halfWidth: halfWidthAt(uu) };
  };

  const count = Math.ceil(length / 2.5);
  const samples: CourseSample[] = [];
  for (let i = 0; i <= count; i++) samples.push(frameAt(i / count));

  const gateUs = [...CHECKPOINT_US, FINISH_U];
  const gates: Gate[] = gateUs.map((u, index) => {
    const f = frameAt(u);
    return {
      index,
      u,
      position: f.position,
      forward: f.tangent,
      right: f.right,
      halfWidth: f.halfWidth,
      isFinish: index === gateUs.length - 1,
    };
  });

  const rand = mulberry32(1337);
  const obstacles: ObstaclePlacement[] = OBSTACLE_LAYOUT.map(([kind, u, lateral, params = {}], id) => {
    const f = frameAt(u);
    return {
      id,
      kind,
      params,
      u,
      position: f.position.clone().addScaledVector(f.right, lateral),
      yaw: yawOf(f.tangent),
      right: f.right,
      halfWidth: f.halfWidth,
      phase: rand() * Math.PI * 2,
    };
  });

  const currents: CurrentZone[] = CURRENTS.map((c, id) => ({ ...c, id }));
  const whirlpools: Whirlpool[] = WHIRLPOOLS.map(([u, lateral, radius, swirl, pull, spin, sense], id) => {
    const f = frameAt(u);
    return { id, u, position: f.position.clone().addScaledVector(f.right, lateral), radius, swirl, pull, spin, sense };
  });
  const islandSpine: { position: Vector3; radius: number }[] = [];
  {
    const steps = Math.max(2, Math.round(((ISLAND.u1 - ISLAND.u0) * length) / 2.2));
    for (let k = 0; k <= steps; k++) {
      const t = k / steps;
      const f = frameAt(ISLAND.u0 + (ISLAND.u1 - ISLAND.u0) * t);
      // Pointed at both ends so the raft glances off instead of hitting a flat face.
      const r = ISLAND.radius * Math.min(1, Math.sin(t * Math.PI) * 1.6 + 0.25);
      islandSpine.push({ position: f.position.clone().addScaledVector(f.right, ISLAND.lateral), radius: r });
    }
  }

  const poseAt = (u: number): Pose => {
    const f = frameAt(u);
    return { position: f.position, yaw: yawOf(f.tangent) };
  };

  const spawn = poseAt(SPAWN_U);

  const respawnPose = (gateIndex: number): Pose => {
    if (gateIndex < 0 || gateIndex >= gates.length) return poseAt(SPAWN_U);
    // A little past the gate so the respawn does not count as a crossing.
    return poseAt(gates[gateIndex].u + 4 / length);
  };

  const nearest = (p: Vector3, hint?: number) => {
    const search = (from: number, to: number) => {
      let best = -1;
      let bestD = Infinity;
      for (let i = Math.max(0, from); i <= Math.min(samples.length - 1, to); i++) {
        const s = samples[i].position;
        const d = (p.x - s.x) ** 2 + (p.z - s.z) ** 2;
        if (d < bestD) {
          bestD = d;
          best = i;
        }
      }
      return { best, bestD };
    };
    let r = hint === undefined ? search(0, samples.length - 1) : search(hint - 16, hint + 16);
    // If the windowed result is far off, fall back to a full scan.
    if (hint !== undefined && r.bestD > (BASE_HALF_WIDTH * 2.5) ** 2) r = search(0, samples.length - 1);
    const s = samples[r.best];
    const lateral = (p.x - s.position.x) * s.right.x + (p.z - s.position.z) * s.right.z;
    return { index: r.best, lateral };
  };

  return { length, samples, gates, obstacles, currents, whirlpools, island: ISLAND, islandSpine, spawn, respawnPose, frameAt, nearest };
}

/** Small deterministic PRNG so the layout is identical on every machine. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
