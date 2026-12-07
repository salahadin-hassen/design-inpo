import RAPIER from '@dimforge/rapier3d-compat';
import { Quaternion, Vector3 } from 'three';
import { createCourse, type Course } from './course';
import { DIFFICULTIES, type Difficulty } from './difficulty';
import type { GateSignal } from './entities/obstacleBodies';
import { RunStats } from './systems/stats';
import { currentsAt, whirlpoolsAt } from './systems/waterZones';
import { anyReset, type CrewCommand } from './input/types';
import { Crew } from './physics/crew';
import { ObstacleBodies } from './entities/obstacleBodies';
import { createCourseColliders } from './physics/courseColliders';
import { RaftBody } from './physics/RaftBody';
import { CREW_TUNING, GRAVITY, RAFT } from './physics/raftTuning';
import { crossesGate } from './systems/checkpoints';
import { RaceManager, type RaceEvent } from './systems/RaceManager';

export const FIXED_STEP = 1 / 60;

export type RespawnReason = 'manual' | 'flipped' | 'outOfBounds';

export type SimEvent =
  | RaceEvent
  /** one crew member's fart blast; `sync` counts the squad members in it so far */
  | { type: 'blast'; seat: number; power: number; sync: number }
  /** two or more crew members blasted inside the sync window (fires as the count grows) */
  | { type: 'squadBlast'; count: number }
  /** a crew member's butt overheated: weak pushes until they rest */
  | { type: 'overheat'; seat: number }
  | { type: 'impact'; strength: number }
  /** the raft hit a spiky urchin */
  | { type: 'sting'; strength: number }
  /** a pop-up lock's lights changed: open, warn (about to rise) or closed (rising/up) */
  | { type: 'lock'; id: number; signal: GateSignal }
  /** the raft was caught by moving water */
  | { type: 'water'; kind: 'current' | 'whirlpool' }
  | { type: 'respawn'; reason: RespawnReason };

/** Body pose before and after the latest step, for render interpolation. */
export interface TrackedBody {
  key: string;
  body: RAPIER.RigidBody;
  prevPosition: Vector3;
  prevRotation: Quaternion;
  position: Vector3;
  rotation: Quaternion;
}

const FLIP_RESPAWN_SECONDS = 1.6;
const OUT_OF_BOUNDS_SECONDS = 0.8;
const STUCK_HINT_SECONDS = 2.5;
/** Urchin sting: knockback (m/s) and spin (rad/s) it gives the raft. */
const URCHIN_KNOCK = 6;
const URCHIN_SPIN = 2.2;

let rapierReady: Promise<void> | null = null;
export function initPhysics(): Promise<void> {
  rapierReady ??= RAPIER.init();
  return rapierReady;
}

/**
 * The authoritative game simulation: physics world, raft, obstacles and race
 * rules. Contains no rendering, DOM or audio, and is advanced only in fixed
 * steps with an explicit command, so the same code can later run on a host or
 * server fed by networked inputs.
 */
export class Simulation {
  readonly course: Course;
  readonly world: RAPIER.World;
  readonly raft: RaftBody;
  readonly obstacles: ObstacleBodies;
  readonly race: RaceManager;
  readonly crew = new Crew();
  /** what happened this run, for the results screen */
  readonly stats = new RunStats();
  readonly tracked: TrackedBody[] = [];
  /** events produced since the last drain */
  readonly events: SimEvent[] = [];
  time = 0;
  /** true while the raft seems stuck against something while the player pushes */
  stuck = false;
  /**
   * Yaw of the push frame: "up" for every player's keys. It follows the
   * course direction (smoothly), which is also where the camera looks.
   */
  frameYaw = 0;
  difficulty: Difficulty = 'standard';
  /** current/whirlpool acceleration on the raft last step (for effects and tests) */
  readonly waterAccel = new Vector3();
  waterSpin = 0;

  private readonly eventQueue = new RAPIER.EventQueue(true);
  private readonly prevRaftPos = new Vector3();
  private wasResetHeld = false;
  private runs = 0;
  private flippedFor = 0;
  private outOfBoundsFor = 0;
  private stuckFor = 0;
  private impactCooldown = 0;
  private bumperCooldown = 0;
  private inCurrent = false;
  private inWhirl = false;
  private readonly logHints: number[] = [];
  private sampleHint = 0;
  private disposed = false;

  /** Call `initPhysics()` first. */
  constructor(course: Course = createCourse()) {
    this.course = course;
    this.world = new RAPIER.World({ x: 0, y: GRAVITY, z: 0 });
    this.world.timestep = FIXED_STEP;
    createCourseColliders(this.world, course);
    this.raft = new RaftBody(this.world, course.spawn);
    this.obstacles = new ObstacleBodies(this.world, course);
    this.race = new RaceManager(course.gates.length);

    this.track('raft', this.raft.body);
    for (const o of this.obstacles.items) {
      const k = o.placement.kind;
      if (k !== 'pillar' && k !== 'bumper' && k !== 'urchin') this.track(`o${o.placement.id}`, o.body);
    }
    this.logHints.push(...this.obstacles.logs.map(() => 0));
    this.capture(true);
  }

  static async create(course?: Course): Promise<Simulation> {
    await initPhysics();
    return new Simulation(course);
  }

  /** Choose the difficulty for the next run. */
  setDifficulty(d: Difficulty): void {
    this.difficulty = d;
  }

  /** Begin a fresh run: raft back to the start, countdown begins. */
  startRace(): void {
    const d = DIFFICULTIES[this.difficulty];
    this.runs++;
    this.obstacles.newRun({ speed: d.obstacleSpeed, gateOpen: d.gateOpen, shuffleSeed: d.shuffle ? this.runs * 7919 + Math.floor(this.time * 1000) : null });
    this.crew.heatUpScale = d.heatUp;
    this.respawnAt(-1);
    this.crew.reset(this.runs);
    this.stats.reset();
    this.stuck = false;
    this.events.push(...this.race.start());
  }

  toMenu(): void {
    this.obstacles.newRun({ speed: 1, gateOpen: 0, shuffleSeed: null });
    this.race.toMenu();
    this.respawnAt(-1);
    this.crew.reset(1);
  }

  step(dt: number, cmd: CrewCommand): void {
    if (this.disposed) return;
    this.capture(false);
    this.time += dt;
    const firstEvent = this.events.length;
    this.events.push(...this.race.update(dt));

    const controls = this.race.controlsEnabled;
    const reset = anyReset(cmd.seats);
    const resetPressed = reset && !this.wasResetHeld;
    this.wasResetHeld = reset;
    if (resetPressed && (controls || this.race.phase === 'countdown')) {
      this.respawnAt(this.race.lastGatePassed, 'manual');
    }

    this.prevRaftPos.copy(this.raft.state.position);
    this.followFrame(dt);
    // No pre-charging in the countdown: the race starts quietly, no launch blast.
    const chargeable = controls;
    const relYaw = this.raft.yaw - this.frameYaw;
    const blasts = this.crew.update(dt, cmd, { yawRate: this.raft.yawRate, relYaw }, controls, chargeable);
    this.raft.applyCrew(this.crew, blasts, this.frameYaw);
    for (const seat of this.crew.overheats) this.events.push({ type: 'overheat', seat });
    let squad = 0;
    for (const b of blasts) {
      if (b.topUp) continue;
      this.events.push({ type: 'blast', seat: b.seat, power: b.power, sync: b.sync });
      squad = Math.max(squad, b.sync);
    }
    if (squad >= 2) this.events.push({ type: 'squadBlast', count: squad });
    this.obstacles.step(dt);
    // After the obstacles' own float forces, which reset theirs each step.
    this.applyWater();
    for (const g of this.obstacles.gateEvents) this.events.push({ type: 'lock', id: g.id, signal: g.signal });
    this.world.step(this.eventQueue);
    this.raft.readState();

    this.handleContacts(dt);
    this.checkGates();
    this.checkRecovery(dt, controls);
    if (controls) this.recordStats(dt, blasts, firstEvent);
    this.capture(false, true);
  }

  private recordStats(dt: number, blasts: readonly { seat: number; sync: number; topUp: boolean }[], firstEvent: number): void {
    const st = this.stats;
    st.recordPushes(dt, this.crew.seats.map((x) => x.role), this.crew.seats);
    for (const b of blasts) st.recordBlast(b.seat, b.sync, b.topUp, this.crew.seats[b.seat].lastBlastAt);
    st.team.topSpeed = Math.max(st.team.topSpeed, this.raft.horizontalSpeed);
    for (let i = firstEvent; i < this.events.length; i++) {
      const e = this.events[i];
      if (e.type === 'overheat') st.seats[e.seat].overheats++;
      else if (e.type === 'sting') st.team.stings++;
      else if (e.type === 'impact' && e.strength > 0.25) st.team.bumps++;
      else if (e.type === 'water' && e.kind === 'whirlpool') st.team.whirlpools++;
      else if (e.type === 'respawn') {
        if (e.reason === 'flipped') st.team.capsizes++;
        else if (e.reason === 'outOfBounds') st.team.overboards++;
        else st.team.resets++;
      }
    }
  }

  drainEvents(): SimEvent[] {
    return this.events.splice(0, this.events.length);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.eventQueue.free();
    this.world.free();
  }

  /** Course direction at the raft's position, as a yaw. */
  courseYawAt(index: number): number {
    const t = this.course.samples[index].tangent;
    return Math.atan2(t.x, t.z);
  }

  private followFrame(dt: number): void {
    const target = this.courseYawAt(this.course.nearest(this.raft.state.position, this.sampleHint).index);
    const d = Math.atan2(Math.sin(target - this.frameYaw), Math.cos(target - this.frameYaw));
    this.frameYaw += d * (1 - Math.exp(-CREW_TUNING.frameFollow * dt));
  }

  private respawnAt(gateIndex: number, reason?: RespawnReason): void {
    const pose = this.course.respawnPose(gateIndex);
    this.raft.place(pose);
    this.frameYaw = pose.yaw;
    this.flippedFor = 0;
    this.outOfBoundsFor = 0;
    this.stuckFor = 0;
    this.stuck = false;
    this.sampleHint = this.course.nearest(this.raft.state.position).index;
    this.prevRaftPos.copy(this.raft.state.position);
    // Teleports must not be interpolated across.
    const t = this.tracked[0];
    if (t) {
      t.position.copy(this.raft.state.position);
      t.rotation.copy(this.raft.state.rotation);
      t.prevPosition.copy(t.position);
      t.prevRotation.copy(t.rotation);
    }
    if (reason) this.events.push({ type: 'respawn', reason });
  }

  /** Currents and whirlpools push the raft and the floating logs. */
  private applyWater(): void {
    const flow = DIFFICULTIES[this.difficulty].flow;
    const p = this.raft.state.position;
    const near = this.course.nearest(p, this.sampleHint);
    this.waterAccel.set(0, 0, 0);
    currentsAt(this.course, near.index, near.lateral, flow, this.waterAccel);
    const inCurrent = this.waterAccel.lengthSq() > 0.25;
    const before = this.waterAccel.clone();
    this.waterSpin = whirlpoolsAt(this.course, p.x, p.z, this.raft.state.linvel, flow, this.waterAccel);
    const inWhirl = this.waterSpin !== 0 || this.waterAccel.distanceToSquared(before) > 0.25;
    this.raft.applyWater(this.waterAccel, this.waterSpin);
    if (this.race.phase === 'racing') {
      if (inWhirl && !this.inWhirl) this.events.push({ type: 'water', kind: 'whirlpool' });
      else if (inCurrent && !this.inCurrent) this.events.push({ type: 'water', kind: 'current' });
    }
    this.inCurrent = inCurrent;
    this.inWhirl = inWhirl;

    const acc = new Vector3();
    this.obstacles.logs.forEach((log, i) => {
      const t = log.body.translation();
      const home = log.placement.position;
      if (Math.hypot(t.x - home.x, t.z - home.z) > (log.drift ?? 30) || t.y < -3) {
        this.obstacles.resetLog(log);
        return;
      }
      const n = this.course.nearest(t as Vector3, this.logHints[i]);
      this.logHints[i] = n.index;
      acc.set(0, 0, 0);
      currentsAt(this.course, n.index, n.lateral, flow, acc);
      whirlpoolsAt(this.course, t.x, t.z, log.body.linvel(), flow, acc);
      const m = log.body.mass();
      log.body.addForce({ x: acc.x * m, y: 0, z: acc.z * m }, true);
    });
  }

  private handleContacts(dt: number): void {
    this.impactCooldown = Math.max(0, this.impactCooldown - dt);
    this.bumperCooldown = Math.max(0, this.bumperCooldown - dt);
    const raftHandle = this.raft.collider.handle;
    let strongest = 0;
    this.eventQueue.drainContactForceEvents((e) => {
      if (e.collider1() !== raftHandle && e.collider2() !== raftHandle) return;
      strongest = Math.max(strongest, e.totalForceMagnitude());
    });
    if (strongest > 0 && this.impactCooldown === 0) {
      // Normalise: ~1 for a firm full-speed hit.
      const strength = Math.min(1, strongest / (RAFT.mass * 600));
      if (strength > 0.04) {
        this.events.push({ type: 'impact', strength });
        this.impactCooldown = 0.18;
      }
    }

    // Bumpers give an extra springy kick; urchins sting, knock you back and spin you.
    if (this.bumperCooldown === 0) {
      this.world.contactPairsWith(this.raft.collider, (other) => {
        const o = this.obstacles.byCollider.get(other.handle);
        const kind = o?.placement.kind;
        if (!o || (kind !== 'bumper' && kind !== 'urchin') || this.bumperCooldown > 0) return;
        const p = this.raft.state.position;
        const dx = p.x - o.placement.position.x;
        const dz = p.z - o.placement.position.z;
        const len = Math.hypot(dx, dz) || 1;
        if (kind === 'bumper') {
          const k = RAFT.mass * 7;
          this.raft.body.applyImpulse({ x: (dx / len) * k, y: RAFT.mass * 1.5, z: (dz / len) * k }, true);
          this.events.push({ type: 'impact', strength: 0.8 });
        } else {
          const k = RAFT.mass * URCHIN_KNOCK;
          this.raft.body.applyImpulse({ x: (dx / len) * k, y: RAFT.mass * 0.8, z: (dz / len) * k }, true);
          // Spin away in the direction you were sliding past it.
          const v = this.raft.state.linvel;
          const sense = Math.sign(dx * v.z - dz * v.x) || 1;
          this.raft.body.applyTorqueImpulse({ x: 0, y: sense * URCHIN_SPIN * this.raft.body.principalInertia().y, z: 0 }, true);
          this.events.push({ type: 'sting', strength: 1 });
        }
        this.bumperCooldown = 0.4;
      });
    }
  }

  private checkGates(): void {
    if (this.race.phase !== 'racing') return;
    const gate = this.course.gates[this.race.nextGate];
    if (gate && crossesGate(gate, this.prevRaftPos, this.raft.state.position)) {
      const ev = this.race.passGate(gate.index);
      if (ev) this.events.push(ev);
    }
  }

  private checkRecovery(dt: number, controls: boolean): void {
    const raft = this.raft;
    const pos = raft.state.position;

    // Upside down or on its side for too long.
    this.flippedFor = raft.uprightness < 0.3 ? this.flippedFor + dt : 0;
    if (this.flippedFor > FLIP_RESPAWN_SECONDS) {
      this.respawnAt(this.race.lastGatePassed, 'flipped');
      return;
    }

    // Escaped the channel (over a wall) or fell through the world.
    const near = this.course.nearest(pos, this.sampleHint);
    this.sampleHint = near.index;
    const hw = this.course.samples[near.index].halfWidth;
    const outside = Math.abs(near.lateral) > hw + 1.5 || pos.y < -4 || pos.y > 25;
    this.outOfBoundsFor = outside ? this.outOfBoundsFor + dt : 0;
    if (this.outOfBoundsFor > OUT_OF_BOUNDS_SECONDS) {
      this.respawnAt(this.race.lastGatePassed, 'outOfBounds');
      return;
    }

    // Pushing hard but going nowhere: suggest a reset (never forced).
    const pushing = controls && this.crew.seats.some((s) => s.role === 'player' && Math.hypot(s.pushX, s.pushZ) > 0.5);
    this.stuckFor = pushing && raft.horizontalSpeed < 0.6 ? this.stuckFor + dt : 0;
    this.stuck = this.stuckFor > STUCK_HINT_SECONDS;
  }

  private track(key: string, body: RAPIER.RigidBody): void {
    this.tracked.push({
      key,
      body,
      prevPosition: new Vector3(),
      prevRotation: new Quaternion(),
      position: new Vector3(),
      rotation: new Quaternion(),
    });
  }

  /**
   * `afterStep=false`: roll current into previous. `afterStep=true`: read the
   * new poses. `snap`: make previous equal to current (no interpolation).
   */
  private capture(snap: boolean, afterStep = false): void {
    for (const t of this.tracked) {
      if (afterStep || snap) {
        const p = t.body.translation();
        const r = t.body.rotation();
        t.position.set(p.x, p.y, p.z);
        t.rotation.set(r.x, r.y, r.z, r.w);
      }
      if (snap || !afterStep) {
        t.prevPosition.copy(t.position);
        t.prevRotation.copy(t.rotation);
      }
    }
  }
}
