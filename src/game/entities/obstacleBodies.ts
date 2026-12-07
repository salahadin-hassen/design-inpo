import RAPIER from '@dimforge/rapier3d-compat';
import { Quaternion, Vector3 } from 'three';
import { WATER_LEVEL, mulberry32, type Course, type ObstaclePlacement } from '../course';

/**
 * Simulation side of the obstacles: Rapier bodies plus their per-step
 * behaviour (buoy flotation, sweeper and turnstile rotation, slider motion,
 * pop-up locks, drifting logs) and the island at the Fork.
 * The matching meshes live in ObstacleMeshes.ts.
 *
 * Moving obstacles run on their own clock, which difficulty can speed up or
 * slow down, and each run can re-roll their phases (Chaos).
 */

export const BUOY_RADIUS = 0.75;
const BUOY_MASS = 25;
export const PILLAR_RADIUS = 1.1;
export const BUMPER_RADIUS = 1.3;
export const SWEEPER_HUB_RADIUS = 0.9;
export const SWEEPER_SPEED = 0.85;
export const SLIDER_HALF = { x: 2.6, y: 0.4, z: 0.6 };
export const SLIDER_SPEED = 0.75;
const ARM_HALF_THICKNESS = 0.42;
export const TURNSTILE_SPEED = 0.55;
export const TURNSTILE_HUB_RADIUS = 0.75;
export const turnstileArmHalfLength = (halfWidth: number) => halfWidth * 0.52;
export const URCHIN_RADIUS = 1.0;
export const LOG_RADIUS = 0.42;
export const LOG_HALF_LENGTH = 1.5;
const LOG_MASS = 70;
/** Pop-up lock: a barrier spanning the channel that rises out of the water. */
export const GATE_HALF = { y: 0.9, z: 0.35 };
export const GATE_DOWN_TOP = -1.1;
export const GATE_UP_TOP = 1.05;
/** fractions of the cycle spent rising and sinking */
const GATE_RISE = 0.08;
const GATE_FALL = 0.08;
/** fraction of the cycle before rising when its lights warn */
export const GATE_WARN = 0.2;

export const sweeperArmHalfLength = (halfWidth: number) => halfWidth - 1.5;
export const gateHalfLength = (halfWidth: number) => halfWidth + 0.6;

const smoothstep = (t: number) => {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
};

/** Pop-up lock height (0 sunk and passable, 1 fully up) at cycle position `c` in [0, 1). */
export function popGateHeight(c: number, open: number): number {
  if (c < open) return 0;
  if (c < open + GATE_RISE) return smoothstep((c - open) / GATE_RISE);
  if (c < 1 - GATE_FALL) return 1;
  return 1 - smoothstep((c - (1 - GATE_FALL)) / GATE_FALL);
}

export type GateSignal = 'open' | 'warn' | 'closed';

/** What a lock's lights show at cycle position `c`. */
export function popGateSignal(c: number, open: number): GateSignal {
  if (c < open - GATE_WARN * Math.min(1, open)) return 'open';
  if (c < open) return 'warn';
  return 'closed';
}

export interface RunSettings {
  /** multiplier on the obstacle clock */
  speed: number;
  /** added to each lock's open fraction */
  gateOpen: number;
  /** re-roll phases with this seed; null keeps the designed phases */
  shuffleSeed: number | null;
}

export interface GateEvent {
  id: number;
  signal: GateSignal;
}
export const sliderAmplitude = (halfWidth: number) => Math.max(0, halfWidth - SLIDER_HALF.x - 0.8);

export interface ObstacleBody {
  placement: ObstaclePlacement;
  body: RAPIER.RigidBody;
  colliders: RAPIER.Collider[];
  /** this run's phase (radians for spinners and sliders, cycles for locks) */
  phase: number;
  /** locks: current lights; logs: metres it may drift before it is put back */
  signal?: GateSignal;
  drift?: number;
}

const Y = new Vector3(0, 1, 0);
const _q = new Quaternion();
const _q2 = new Quaternion();

export class ObstacleBodies {
  readonly items: ObstacleBody[] = [];
  /** collider handle -> obstacle, for collision feedback */
  readonly byCollider = new Map<number, ObstacleBody>();
  readonly logs: ObstacleBody[] = [];
  readonly gates: ObstacleBody[] = [];
  /** lock light changes during the latest step */
  readonly gateEvents: GateEvent[] = [];
  /** the obstacle clock: seconds, scaled by difficulty */
  clock = 0;
  private settings: RunSettings = { speed: 1, gateOpen: 0, shuffleSeed: null };

  constructor(world: RAPIER.World, course: Course) {
    for (const p of course.obstacles) {
      const item = this.create(world, p);
      if (p.kind === 'log') {
        // Logs ride the calm lane's counter-current back towards the island's tip.
        item.drift = Math.max(8, (p.u - course.island.u0 + 0.004) * course.length);
        this.logs.push(item);
      }
      if (p.kind === 'popGate') this.gates.push(item);
      this.items.push(item);
      for (const c of item.colliders) this.byCollider.set(c.handle, item);
    }
    // The island at the Fork: a chain of rocky posts.
    const island = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    for (const { position, radius } of course.islandSpine) {
      world.createCollider(
        RAPIER.ColliderDesc.cylinder(2, radius).setTranslation(position.x, 0, position.z).setFriction(0.05).setRestitution(0.3),
        island,
      );
    }
    this.newRun(this.settings);
  }

  /** Start a run: reset the clock, apply difficulty, maybe shuffle phases, put logs home. */
  newRun(settings: RunSettings): void {
    this.settings = settings;
    this.clock = 0;
    const rand = settings.shuffleSeed === null ? null : mulberry32(settings.shuffleSeed);
    for (const item of this.items) {
      const p = item.placement;
      if (p.kind === 'popGate') {
        item.phase = rand ? rand() : (p.params.phase ?? p.phase / (Math.PI * 2));
        item.signal = undefined;
      } else {
        item.phase = rand ? rand() * Math.PI * 2 : (p.params.phase ?? p.phase);
      }
    }
    for (const log of this.logs) this.resetLog(log);
    this.step(0);
  }

  private create(world: RAPIER.World, p: ObstaclePlacement): ObstacleBody {
    const item = this.build(world, p);
    return { ...item, phase: p.phase };
  }

  private build(world: RAPIER.World, p: ObstaclePlacement): Omit<ObstacleBody, 'phase'> {
    const { x, z } = p.position;
    _q.setFromAxisAngle(Y, p.yaw);
    const rot = { x: _q.x, y: _q.y, z: _q.z, w: _q.w };
    switch (p.kind) {
      case 'turnstile': {
        const body = world.createRigidBody(
          RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(x, 0, z).setRotation(rot),
        );
        const L = turnstileArmHalfLength(p.halfWidth);
        const hub = world.createCollider(RAPIER.ColliderDesc.cylinder(3, TURNSTILE_HUB_RADIUS).setFriction(0.1), body);
        const a = world.createCollider(
          RAPIER.ColliderDesc.cuboid(L, ARM_HALF_THICKNESS, ARM_HALF_THICKNESS).setTranslation(0, 0.45, 0).setFriction(0.1).setRestitution(0.4),
          body,
        );
        const b = world.createCollider(
          RAPIER.ColliderDesc.cuboid(ARM_HALF_THICKNESS, ARM_HALF_THICKNESS, L).setTranslation(0, 0.45, 0).setFriction(0.1).setRestitution(0.4),
          body,
        );
        return { placement: p, body, colliders: [hub, a, b] };
      }
      case 'popGate': {
        const body = world.createRigidBody(
          RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(x, GATE_DOWN_TOP - GATE_HALF.y, z).setRotation(rot),
        );
        const c = world.createCollider(
          RAPIER.ColliderDesc.cuboid(gateHalfLength(p.halfWidth), GATE_HALF.y, GATE_HALF.z).setFriction(0.1).setRestitution(0.2),
          body,
        );
        return { placement: p, body, colliders: [c] };
      }
      case 'urchin': {
        const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(x, 0.1, z));
        const c = world.createCollider(RAPIER.ColliderDesc.ball(URCHIN_RADIUS).setRestitution(0.6).setFriction(0.2), body);
        return { placement: p, body, colliders: [c] };
      }
      case 'log': {
        const body = world.createRigidBody(
          RAPIER.RigidBodyDesc.dynamic().setTranslation(x, WATER_LEVEL, z).setRotation(rot).setLinearDamping(0.3).setAngularDamping(1.2),
        );
        // Capsules stand along y: lay this one across the river (along local x).
        _q2.setFromAxisAngle(new Vector3(0, 0, 1), Math.PI / 2);
        const c = world.createCollider(
          RAPIER.ColliderDesc.capsule(LOG_HALF_LENGTH, LOG_RADIUS)
            .setRotation({ x: _q2.x, y: _q2.y, z: _q2.z, w: _q2.w })
            .setMass(LOG_MASS)
            .setFriction(0.3)
            .setRestitution(0.3),
          body,
        );
        return { placement: p, body, colliders: [c] };
      }
      case 'buoy': {
        const body = world.createRigidBody(
          RAPIER.RigidBodyDesc.dynamic()
            .setTranslation(x, WATER_LEVEL, z)
            .setLinearDamping(0.4)
            .setAngularDamping(1.5),
        );
        const c = world.createCollider(
          RAPIER.ColliderDesc.ball(BUOY_RADIUS).setMass(BUOY_MASS).setRestitution(0.5).setFriction(0.3),
          body,
        );
        return { placement: p, body, colliders: [c] };
      }
      case 'pillar':
      case 'bumper': {
        const r = p.kind === 'pillar' ? PILLAR_RADIUS : BUMPER_RADIUS;
        const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(x, 0, z));
        const c = world.createCollider(
          RAPIER.ColliderDesc.cylinder(3, r)
            .setRestitution(p.kind === 'bumper' ? 1 : 0.2)
            .setFriction(0.1),
          body,
        );
        return { placement: p, body, colliders: [c] };
      }
      case 'sweeper': {
        const body = world.createRigidBody(
          RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(x, 0, z).setRotation(rot),
        );
        const hub = world.createCollider(
          RAPIER.ColliderDesc.cylinder(3, SWEEPER_HUB_RADIUS).setFriction(0.1),
          body,
        );
        const arm = world.createCollider(
          RAPIER.ColliderDesc.cuboid(sweeperArmHalfLength(p.halfWidth), ARM_HALF_THICKNESS, ARM_HALF_THICKNESS)
            .setTranslation(0, 0.45, 0)
            .setFriction(0.1)
            .setRestitution(0.4),
          body,
        );
        return { placement: p, body, colliders: [hub, arm] };
      }
      case 'slider': {
        const body = world.createRigidBody(
          RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(x, 0.1, z).setRotation(rot),
        );
        const c = world.createCollider(
          RAPIER.ColliderDesc.cuboid(SLIDER_HALF.x, SLIDER_HALF.y, SLIDER_HALF.z).setFriction(0.1).setRestitution(0.3),
          body,
        );
        return { placement: p, body, colliders: [c] };
      }
    }
  }

  /** Advance obstacle behaviour by one fixed step of `dt` real seconds. */
  step(dt: number): void {
    this.clock += dt * this.settings.speed;
    const time = this.clock;
    this.gateEvents.length = 0;
    for (const item of this.items) {
      const { placement: p, body, phase } = item;
      switch (p.kind) {
        case 'buoy':
          floatBuoy(body, p);
          break;
        case 'log':
          floatLog(body);
          break;
        case 'sweeper':
        case 'turnstile': {
          const speed = p.kind === 'sweeper' ? SWEEPER_SPEED : -TURNSTILE_SPEED;
          _q.setFromAxisAngle(Y, p.yaw + phase + time * speed);
          body.setNextKinematicRotation({ x: _q.x, y: _q.y, z: _q.z, w: _q.w });
          break;
        }
        case 'slider': {
          const off = Math.sin(time * SLIDER_SPEED + phase) * sliderAmplitude(p.halfWidth);
          const bob = Math.sin(time * 1.7 + phase) * 0.06;
          body.setNextKinematicTranslation({
            x: p.position.x + p.right.x * off,
            y: 0.1 + bob,
            z: p.position.z + p.right.z * off,
          });
          _q.setFromAxisAngle(Y, p.yaw);
          _q2.setFromAxisAngle(new Vector3(0, 0, 1), Math.sin(time * 1.3 + phase) * 0.05);
          _q.multiply(_q2);
          body.setNextKinematicRotation({ x: _q.x, y: _q.y, z: _q.z, w: _q.w });
          break;
        }
        case 'popGate': {
          const { c, open } = this.gateCycle(item);
          const top = GATE_DOWN_TOP + (GATE_UP_TOP - GATE_DOWN_TOP) * popGateHeight(c, open);
          body.setNextKinematicTranslation({ x: p.position.x, y: top - GATE_HALF.y, z: p.position.z });
          const signal = popGateSignal(c, open);
          if (signal !== item.signal) {
            if (item.signal !== undefined) this.gateEvents.push({ id: p.id, signal });
            item.signal = signal;
          }
          break;
        }
        default:
          break;
      }
    }
  }

  /** A lock's position in its cycle (0..1) and its open fraction this run. */
  gateCycle(item: ObstacleBody): { c: number; open: number } {
    const p = item.placement;
    const period = p.params.period ?? 5;
    const open = Math.min(0.85, Math.max(0.3, (p.params.open ?? 0.5) + this.settings.gateOpen));
    const c = (((this.clock / period + item.phase) % 1) + 1) % 1;
    return { c, open };
  }

  /** Put a log back at its upstream start. */
  resetLog(log: ObstacleBody): void {
    const p = log.placement;
    _q.setFromAxisAngle(Y, p.yaw);
    log.body.setTranslation({ x: p.position.x, y: WATER_LEVEL, z: p.position.z }, true);
    log.body.setRotation({ x: _q.x, y: _q.y, z: _q.z, w: _q.w }, true);
    log.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    log.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
  }
}

/** Buoys float, get dragged by the water and are loosely anchored home. */
function floatBuoy(body: RAPIER.RigidBody, p: ObstaclePlacement): void {
  const t = body.translation();
  const v = body.linvel();
  body.resetForces(false);
  const depth = WATER_LEVEL - (t.y - BUOY_RADIUS);
  let fy = 0;
  if (depth > 0) fy = Math.max(0, 500 * Math.min(depth, 2 * BUOY_RADIUS) - 110 * v.y);
  const anchor = 6 * BUOY_MASS;
  body.addForce(
    {
      x: (p.position.x - t.x) * anchor - v.x * BUOY_MASS * 1.2,
      y: fy,
      z: (p.position.z - t.z) * anchor - v.z * BUOY_MASS * 1.2,
    },
    true,
  );
}

/** Logs float level-ish and get dragged by still water; currents are added by the simulation. */
function floatLog(body: RAPIER.RigidBody): void {
  const t = body.translation();
  const v = body.linvel();
  const w = body.angvel();
  body.resetForces(false);
  body.resetTorques(false);
  const depth = WATER_LEVEL - (t.y - LOG_RADIUS);
  let fy = 0;
  if (depth > 0) fy = Math.max(0, LOG_MASS * 20 * Math.min(depth, 2 * LOG_RADIUS) - LOG_MASS * 3 * v.y);
  body.addForce({ x: -v.x * LOG_MASS * 0.6, y: fy, z: -v.z * LOG_MASS * 0.6 }, true);
  // Keep it lying flat: damp roll and pitch hard, let it turn slowly.
  body.addTorque({ x: -w.x * LOG_MASS * 2, y: -w.y * LOG_MASS * 0.4, z: -w.z * LOG_MASS * 2 }, true);
}
