import {
  Color,
  DirectionalLight,
  Fog,
  HemisphereLight,
  Object3D,
  Quaternion,
  Scene,
  Vector3,
} from 'three';
import { CourseMeshes } from '../entities/CourseMeshes';
import { createIslandMesh, createObstacleViews, type GateLamp } from '../entities/ObstacleMeshes';
import { DIFFICULTIES } from '../difficulty';
import { WaterFX } from './WaterFX';
import { RaftMesh } from '../entities/RaftMesh';
import { CREW } from '../crewRoster';
import { frameDir } from '../physics/raftForces';
import type { SimEvent, Simulation } from '../Simulation';
import { CameraRig } from './CameraRig';
import { flatMaterial } from './geometry';
import { Particles } from './Particles';
import { HORIZON, Sky } from './Sky';
import { Water } from './Water';

const SUN_DIR = new Vector3(0.45, 0.8, 0.35).normalize();
const _p = new Vector3();
const _q = new Vector3();
const _v = new Vector3();
const _dir = new Vector3();
const _c = new Color();
/** Gas palette: the classic cartoon toxic green, from acid lime to deep swamp. */
const GAS = ['#8dff2e', '#5ee624', '#b4ff3c', '#3fbf2a', '#76f020', '#2e9e2f'].map((c) => new Color(c));
/** How much of each critter's own colour tints its gas (barely: green first). */
const TINT = 0.08;

/**
 * Everything visual. Reads simulation state (never writes it) and turns
 * simulation events into effects.
 */
export class GameScene {
  readonly scene = new Scene();
  readonly rig: CameraRig;
  private readonly sun: DirectionalLight;
  private readonly sky: Sky;
  private readonly water: Water;
  private readonly course: CourseMeshes;
  private readonly raft = new RaftMesh();
  private readonly particles: Particles;
  private readonly views = new Map<string, Object3D>();
  private readonly waterFx: WaterFX;
  private readonly lamps: GateLamp[];
  private readonly raftPos = new Vector3();
  private readonly raftQuat = new Quaternion();
  private readonly gas: Particles;
  private readonly seatColors = CREW.map((c) => new Color(c.color));
  private readonly gasAcc = [0, 0, 0, 0];
  private readonly smokeAcc = [0, 0, 0, 0];
  private wakeAcc = 0;
  private lastSpeed = 0;
  private lean = 0;
  private sway = 0;
  private lastSquad = 0;
  private squadTimer = 0;

  constructor(sim: Simulation, aspect: number) {
    const s = this.scene;
    s.background = HORIZON.clone();
    s.fog = new Fog(HORIZON.clone(), 140, 620);

    s.add(new HemisphereLight(new Color('#d9f3ff'), new Color('#5fb8a8'), 1.25));
    this.sun = new DirectionalLight(new Color('#fff1d6'), 2.4);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera;
    sc.left = -38;
    sc.right = 38;
    sc.top = 38;
    sc.bottom = -38;
    sc.near = 1;
    sc.far = 160;
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.04;
    s.add(this.sun, this.sun.target);

    this.sky = new Sky(s, SUN_DIR);
    this.water = new Water(s);
    this.course = new CourseMeshes(sim.course);
    s.add(this.course.group);

    const obstacleMat = flatMaterial();
    const { group, views, lamps } = createObstacleViews(sim.course.obstacles, obstacleMat);
    s.add(group);
    this.lamps = lamps;
    s.add(createIslandMesh(sim.course, obstacleMat));
    this.waterFx = new WaterFX(sim.course);
    s.add(this.waterFx.group);
    for (const v of views) this.views.set(`o${v.placement.id}`, v.object);
    s.add(this.raft.group);
    this.views.set('raft', this.raft.group);

    this.particles = new Particles(s, 1200);
    this.gas = new Particles(s, 1600, false, true);
    this.rig = new CameraRig(aspect);
    this.snapCamera(sim, sim.tracked[0].position);
  }

  setViewportHeight(px: number): void {
    this.particles.setViewportHeight(px);
    this.gas.setViewportHeight(px);
  }

  /** Render-side update. `alpha` interpolates between the last two physics steps. */
  sync(sim: Simulation, alpha: number, dt: number, time: number): void {
    for (const t of sim.tracked) {
      const obj = this.views.get(t.key);
      if (!obj) continue;
      obj.position.lerpVectors(t.prevPosition, t.position, alpha);
      obj.quaternion.slerpQuaternions(t.prevRotation, t.rotation, alpha);
    }
    this.raftPos.copy(this.raft.group.position);
    this.raftQuat.copy(this.raft.group.quaternion);
    this.waterFx.update(dt, DIFFICULTIES[sim.difficulty].flow);
    // Lock lights: green open, amber blinking when about to rise, red when up.
    for (const lamp of this.lamps) {
      const item = sim.obstacles.gates.find((g) => g.placement.id === lamp.id);
      const signal = item?.signal ?? 'open';
      const blink = signal === 'warn' ? (Math.sin(time * 18) > 0 ? 1 : 0.25) : 1;
      lamp.material.color.set(signal === 'open' ? '#3cff6a' : signal === 'warn' ? '#ffb020' : '#ff2a2a');
      lamp.material.emissive.copy(lamp.material.color);
      lamp.material.emissiveIntensity = 1.3 * blink;
    }

    const race = sim.race;
    const racing = race.phase === 'racing';
    const speed = sim.raft.horizontalSpeed;
    const vel = sim.raft.state.linvel;

    const accel = dt > 0 ? (speed - this.lastSpeed) / dt : 0;
    this.lastSpeed = speed;
    this.lean += (accel / 10 - this.lean) * Math.min(1, dt * 6);
    this.sway += (-sim.raft.yawRate * Math.min(1, speed / 5) * 0.6 - this.sway) * Math.min(1, dt * 6);
    this.raft.update(dt, time, {
      seats: sim.crew.seats,
      frameToLocal: sim.frameYaw - yawOf(this.raftQuat),
      lean: this.lean,
      sway: this.sway,
      speed,
      cheering: race.phase === 'finished',
    });
    this.raft.group.updateMatrixWorld(true);

    if (racing) {
      this.emitGas(dt, sim);
      this.emitSmoke(dt, sim);
    }
    this.emitWake(dt, speed, vel);
    this.particles.update(dt);
    this.gas.update(dt);
    this.squadTimer -= dt;
    if (this.squadTimer <= 0) this.lastSquad = 0;

    // The camera looks along the push frame, so "up" on every keyboard is up the screen.
    this.rig.mode = race.phase === 'menu' || race.phase === 'finished' ? 'orbit' : 'follow';
    this.rig.update(dt, this.raftPos, sim.frameYaw, vel);

    // Shadow frustum follows the action.
    this.sun.target.position.copy(this.raftPos);
    this.sun.position.copy(this.raftPos).addScaledVector(SUN_DIR, 70);

    const cam = this.rig.camera.position;
    this.sky.update(dt, cam.x, cam.z);
    this.water.update(time, cam.x, cam.z);
    this.course.update(time, race.nextGate, racing);
  }

  handleEvents(events: SimEvent[], sim: Simulation): void {
    for (const e of events) {
      switch (e.type) {
        case 'impact':
          this.rig.addShake(e.strength * 0.8);
          this.splash(this.raftPos, 8 + Math.round(e.strength * 30), e.strength);
          for (const c of this.raft.critters) if (Math.random() < 0.5 + e.strength) c.bounce(e.strength * 0.5);
          break;
        case 'blast':
          this.blastBurst(sim, e.seat, e.power);
          break;
        case 'sting':
          this.rig.addShake(0.5);
          this.splash(this.raftPos, 26, 0.8);
          break;
        case 'lock': {
          // A lock bursting up out of the water throws spray along its whole length.
          if (e.signal !== 'closed') break;
          const p = sim.course.obstacles[e.id];
          if (p.position.distanceTo(this.raftPos) > 60) break;
          for (let x = -p.halfWidth; x <= p.halfWidth; x += 2) {
            _p.copy(p.position).addScaledVector(p.right, x);
            this.splash(_p, 5, 0.55, 0.8);
          }
          break;
        }
        case 'squadBlast':
          if (e.count > this.lastSquad) {
            this.rig.addShake(0.12 * e.count);
            this.rig.addPunch(0.25 * e.count);
            this.gasRing(e.count);
            this.splash(this.raftPos, 5 * e.count, 0.3 + e.count * 0.12, 2);
          }
          this.lastSquad = Math.max(this.lastSquad, e.count);
          this.squadTimer = 0.6;
          break;
        case 'checkpoint':
        case 'go':
          this.raft.cheer(0.5);
          break;
        case 'finish':
          this.raft.cheer(1);
          this.splash(this.raftPos, 40, 1);
          break;
        case 'respawn': {
          const t = sim.tracked[0];
          this.snapCamera(sim, t.position);
          this.particles.clear();
          this.gas.clear();
          this.raft.cheer(0.4);
          break;
        }
        default:
          break;
      }
    }
  }

  /** Raft restarted at the start line: drop old effects and reset the camera. */
  resetView(sim: Simulation): void {
    this.particles.clear();
    this.gas.clear();
    this.snapCamera(sim, sim.tracked[0].position);
  }

  private snapCamera(sim: Simulation, pos: Vector3): void {
    this.rig.snap(pos, sim.frameYaw);
  }

  /** Continuous toots: a cloud stream out of each pushing critter's rump, opposite the push. */
  private emitGas(dt: number, sim: Simulation): void {
    sim.crew.seats.forEach((seat, i) => {
      const mag = Math.hypot(seat.pushX, seat.pushZ);
      if (mag < 0.05) return;
      this.gasAcc[i] += dt * 26 * mag;
      if (this.gasAcc[i] < 1) return;
      frameDir(sim.frameYaw, seat.pushX, seat.pushZ, _dir).normalize();
      this.raft.critters[i].rump.getWorldPosition(_p);
      const v = this.raftVel(sim);
      while (this.gasAcc[i] >= 1) {
        this.gasAcc[i] -= 1;
        const sp = 3 + Math.random() * 2;
        _c.copy(GAS[Math.floor(Math.random() * GAS.length)]).lerp(this.seatColors[i], TINT);
        this.gas.emit(
          _p,
          -_dir.x * sp + v.x * 0.6 + (Math.random() - 0.5) * 0.8,
          0.4 + Math.random() * 0.6,
          -_dir.z * sp + v.z * 0.6 + (Math.random() - 0.5) * 0.8,
          { life: 1 + Math.random() * 0.7, size: 0.5 + Math.random() * 0.3, color: _c, gravity: 0.35, grow: 2.4, drag: 2.6 },
        );
        // Bubbles kicked up where the gas hits the water.
        if (Math.random() < 0.45) {
          _q.copy(_p).addScaledVector(_dir, -0.6);
          _q.y = 0.05;
          this.particles.emit(_q, -_dir.x * 2 + (Math.random() - 0.5), 1 + Math.random() * 1.2, -_dir.z * 2 + (Math.random() - 0.5), {
            life: 0.4 + Math.random() * 0.3,
            size: 0.12 + Math.random() * 0.12,
            color: Math.random() < 0.5 ? '#d8ffb8' : '#a6f57a',
          });
        }
      }
    });
  }

  /** Overheated butts smoke: grey puffs drifting up until the crew member rests. */
  private emitSmoke(dt: number, sim: Simulation): void {
    sim.crew.seats.forEach((seat, i) => {
      if (!seat.overheated) return;
      this.smokeAcc[i] += dt * 14;
      if (this.smokeAcc[i] < 1) return;
      this.raft.critters[i].rump.getWorldPosition(_p);
      const v = this.raftVel(sim);
      while (this.smokeAcc[i] >= 1) {
        this.smokeAcc[i] -= 1;
        const grey = 0.26 + Math.random() * 0.16;
        _c.setRGB(grey, grey, grey * 1.02);
        this.gas.emit(_p, v.x * 0.8 + (Math.random() - 0.5) * 0.6, 1.6 + Math.random() * 0.8, v.z * 0.8 + (Math.random() - 0.5) * 0.6, {
          life: 0.9 + Math.random() * 0.5,
          size: 0.3 + Math.random() * 0.15,
          color: _c,
          gravity: -0.6,
          grow: 2.2,
          drag: 1.5,
        });
      }
    });
  }

  /** One crew member's fart blast: a fat cone of gas and a splash. */
  private blastBurst(sim: Simulation, seatIndex: number, power: number): void {
    const seat = sim.crew.seats[seatIndex];
    const critter = this.raft.critters[seatIndex];
    critter.blast(power);
    frameDir(sim.frameYaw, seat.lastBlastX, seat.lastBlastZ, _dir).normalize();
    critter.rump.getWorldPosition(_p);
    const n = Math.round(10 + power * 16);
    for (let k = 0; k < n; k++) {
      const sp = 4 + Math.random() * 6 * (0.5 + power);
      const spread = 0.35 + Math.random() * 0.25;
      const a = (Math.random() - 0.5) * 2 * spread;
      const cx = Math.cos(a);
      const sx = Math.sin(a);
      const dx = -(_dir.x * cx - _dir.z * sx);
      const dz = -(_dir.x * sx + _dir.z * cx);
      _c.copy(GAS[k % GAS.length]).lerp(this.seatColors[seatIndex], TINT);
      this.gas.emit(_p, dx * sp, 0.6 + Math.random() * 1.5, dz * sp, {
        life: 1.1 + Math.random() * 0.9,
        size: 0.55 + Math.random() * 0.35 * (0.6 + power),
        color: _c,
        gravity: 0.8,
        grow: 1.8,
        drag: 2.8,
      });
    }
    _q.copy(_p).addScaledVector(_dir, -0.8);
    this.splash(_q, Math.round(6 + power * 14), 0.25 + power * 0.4, 0.6);
    this.rig.addShake(0.06 + power * 0.1);
  }

  /** Squad blast: a ring of gas rolling out around the whole raft. */
  private gasRing(count: number): void {
    const n = 10 + count * 4;
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2;
      _p.set(this.raftPos.x + Math.cos(a) * 2.2, 0.3, this.raftPos.z + Math.sin(a) * 2.2);
      const sp = 6 + count * 1.5 + Math.random() * 2;
      _c.copy(GAS[k % GAS.length]);
      this.gas.emit(_p, Math.cos(a) * sp, 0.5 + Math.random(), Math.sin(a) * sp, {
        life: 1 + Math.random() * 0.6,
        size: 0.6 + Math.random() * 0.35,
        color: _c,
        gravity: 0.5,
        grow: 1.5,
        drag: 2.6,
      });
    }
  }

  private raftVel(sim: Simulation): Vector3 {
    return _v.copy(sim.raft.state.linvel);
  }

  /** Spray peeling off the leading edge of the ring as it ploughs along. */
  private emitWake(dt: number, speed: number, vel: Vector3): void {
    this.wakeAcc += dt * Math.max(0, speed - 3) * 5;
    if (speed < 0.1) return;
    const vx = vel.x / speed;
    const vz = vel.z / speed;
    while (this.wakeAcc >= 1) {
      this.wakeAcc -= 1;
      const side = Math.random() < 0.5 ? -1 : 1;
      const a = side * (0.5 + Math.random() * 0.6);
      const ox = vx * Math.cos(a) - vz * Math.sin(a);
      const oz = vx * Math.sin(a) + vz * Math.cos(a);
      _p.set(this.raftPos.x + ox * 1.6, -0.02, this.raftPos.z + oz * 1.6);
      this.particles.emit(_p, ox * 2.2, 1.2 + Math.random(), oz * 2.2, {
        life: 0.6 + Math.random() * 0.4,
        size: 0.22 + Math.random() * 0.2,
        color: '#ffffff',
      });
    }
  }

  private splash(at: Vector3, count: number, strength: number, radius = 1.4): void {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = radius * (0.7 + Math.random() * 0.8);
      _q.set(at.x + Math.cos(a) * r, 0.1, at.z + Math.sin(a) * r);
      const sp = 1.5 + Math.random() * 3 * (0.5 + strength);
      this.particles.emit(_q, Math.cos(a) * sp, 2.5 + Math.random() * 4 * (0.4 + strength), Math.sin(a) * sp, {
        life: 0.6 + Math.random() * 0.5,
        size: 0.25 + Math.random() * 0.35,
        color: Math.random() < 0.7 ? '#ffffff' : '#9ff0ff',
      });
    }
  }

  dispose(): void {
    const geos = new Set<{ dispose(): void }>();
    const mats = new Set<{ dispose(): void }>();
    this.scene.traverse((o) => {
      const m = o as Object3D & { geometry?: { dispose(): void }; material?: unknown };
      if (m.geometry) geos.add(m.geometry);
      const list = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
      for (const mat of list as { dispose(): void; map?: { dispose(): void } | null }[]) {
        mats.add(mat);
        if (mat.map) mat.map.dispose();
      }
    });
    geos.forEach((g) => g.dispose());
    mats.forEach((m) => m.dispose());
    this.raft.dispose();
    this.sun.shadow.map?.dispose();
    this.scene.clear();
  }
}

const _yawFwd = new Vector3();
export function yawOf(q: Quaternion): number {
  _yawFwd.set(0, 0, 1).applyQuaternion(q);
  return Math.atan2(_yawFwd.x, _yawFwd.z);
}
