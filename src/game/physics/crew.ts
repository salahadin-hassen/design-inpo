import { mulberry32 } from '../course';
import { CREW } from '../crewRoster';
import { NEUTRAL_INPUT, SEAT_COUNT, humanOrders, sanitize, type CrewCommand, type PilotInput } from '../input/types';
import { CREW_TUNING } from './raftTuning';

/**
 * The crew model. Pure logic, no Rapier: each seat turns its pilot's input
 * into a directional push at that seat's corner of the raft, plus
 * hold-to-charge fart blasts with a per-seat cooldown. Blasts fired close
 * together are a squad blast and earn a sync bonus. AI helpers fill empty
 * seats by following the humans' lead with their own reaction time and
 * habits.
 *
 * Push vectors are in the push frame: z is up the course (up the screen),
 * x is left. Each push acts at its seat, wherever the ring has spun it to.
 */

export type SeatRole = 'player' | 'helper' | 'passenger';

export interface SeatState {
  role: SeatRole;
  /** current continuous push, push frame, length 0..1 */
  pushX: number;
  pushZ: number;
  /** blast pressure 0..1 while the blast key is held */
  charge: number;
  charging: boolean;
  /** seconds until this seat can charge again */
  cooldown: number;
  /** simulation time of this seat's latest blast */
  lastBlastAt: number;
  /** power of the latest blast (0..1 before sync bonus) */
  lastBlastPower: number;
  /** direction of the latest blast, push frame */
  lastBlastX: number;
  lastBlastZ: number;
  /** a helper is off doing its own thing */
  distracted: boolean;
  /** 0..1 butt heat: builds while pushing, drains while resting */
  heat: number;
  /** hit full heat: pushes and blasts are weak until the butt cools to `heat.recoverAt` */
  overheated: boolean;
}

export interface Blast {
  seat: number;
  /** push-frame unit direction the raft is pushed */
  dirX: number;
  dirZ: number;
  /** 0..1 pressure */
  power: number;
  /** crew members in this squad blast so far, including this one (1 = solo) */
  sync: number;
  /** impulse multiplier for this entry (power, plus this seat's sync bonus) */
  multiplier: number;
  /**
   * A top-up for a crew member who already blasted earlier in this squad
   * blast: when someone joins, everyone already in gets the same extra bonus,
   * so a well-timed squad blast stays symmetric.
   */
  topUp: boolean;
}

interface HelperBrain {
  push: number;
  side: number;
  /** latest observed state of the humans' blast button and when it changed */
  ordersBlast: boolean;
  ordersBlastAt: number;
  held: boolean;
  distractIn: number;
  distractFor: number;
  distractPush: number;
  distractSide: number;
}

/** What helpers can observe about the raft. */
export interface RaftObservation {
  /** yaw rate, rad/s, positive = turning left (counter-clockwise from above) */
  yawRate: number;
  /** ring yaw minus push-frame yaw: how far the ring has spun relative to the screen */
  relYaw?: number;
}

/** Unit counter-clockwise tangent of the ring at seat `i`, push frame. */
function tangent(i: number, relYaw: number): [number, number] {
  const [px, pz] = seatInFrame(i, relYaw);
  const r = Math.hypot(px, pz) || 1;
  return [pz / r, -px / r];
}

/** Where seat `i` currently is in the push frame (x left, z up), given the ring's relative yaw. */
export function seatInFrame(i: number, relYaw: number): [number, number] {
  const [x, z] = CREW_TUNING.seats[i];
  const c = Math.cos(relYaw);
  const s = Math.sin(relYaw);
  return [x * c + z * s, -x * s + z * c];
}

const T = CREW_TUNING;

const freshSeat = (): SeatState => ({
  role: 'passenger',
  pushX: 0,
  pushZ: 0,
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

export class Crew {
  readonly seats: SeatState[] = Array.from({ length: SEAT_COUNT }, freshSeat);
  /** blasts fired during the latest update */
  readonly blasts: Blast[] = [];
  /** seats that overheated during the latest update */
  readonly overheats: number[] = [];
  /** multiplier on the time to overheat (difficulty) */
  heatUpScale = 1;
  private readonly held = new Array<boolean>(SEAT_COUNT).fill(false);
  private readonly brains: HelperBrain[] = [];
  private rng = mulberry32(1);
  private readonly helperSeats: number[] = [];
  private readonly twistMean: [number, number] = [0, 0];
  private time = 0;

  constructor(seed = 1) {
    this.reset(seed);
  }

  /** Seats that produce thrust this step (players and helpers). */
  get activeCount(): number {
    let n = 0;
    for (const s of this.seats) if (s.role !== 'passenger') n++;
    return n;
  }

  reset(seed = 1): void {
    this.rng = mulberry32(seed);
    this.time = 0;
    this.blasts.length = 0;
    this.held.fill(false);
    for (let i = 0; i < SEAT_COUNT; i++) {
      Object.assign(this.seats[i], freshSeat(), { role: this.seats[i].role });
      this.brains[i] = {
        push: 0,
        side: 0,
        ordersBlast: false,
        ordersBlastAt: -Infinity,
        held: false,
        distractIn: 6 + this.rng() * 8,
        distractFor: 0,
        distractPush: 0,
        distractSide: 0,
      };
    }
  }

  /**
   * Advance one fixed step.
   * `thrustEnabled`: the race is on, pushes and blasts act.
   * `chargeEnabled`: pressure may build (also during the countdown).
   */
  update(dt: number, cmd: CrewCommand, raft: RaftObservation, thrustEnabled: boolean, chargeEnabled = thrustEnabled): Blast[] {
    this.time += dt;
    this.blasts.length = 0;
    this.overheats.length = 0;
    const orders = humanOrders(cmd.seats);
    // Helpers coordinate their anti-spin pushes as a pure twist (no net shove).
    this.helperSeats.length = 0;
    if (cmd.helpers) for (let i = 0; i < SEAT_COUNT; i++) if (!cmd.seats[i]) this.helperSeats.push(i);
    this.twistMean[0] = 0;
    this.twistMean[1] = 0;
    for (const h of this.helperSeats) {
      const t = tangent(h, raft.relYaw ?? 0);
      this.twistMean[0] += t[0] / this.helperSeats.length;
      this.twistMean[1] += t[1] / this.helperSeats.length;
    }

    for (let i = 0; i < SEAT_COUNT; i++) {
      const seat = this.seats[i];
      const human = cmd.seats[i];
      seat.role = human ? 'player' : cmd.helpers ? 'helper' : 'passenger';
      seat.distracted = false;
      let input: PilotInput;
      if (human) input = sanitize(human);
      else if (seat.role === 'helper') input = this.helperInput(i, dt, orders, raft);
      else input = NEUTRAL_INPUT;
      // A sensible helper lets its butt cool off when it overheats.
      if (seat.role === 'helper' && seat.overheated) input = { ...NEUTRAL_INPUT, blast: false };

      seat.cooldown = Math.max(0, seat.cooldown - dt);

      // Continuous push from this corner.
      if (thrustEnabled) {
        let x = -input.side;
        let z = input.push;
        const len = Math.hypot(x, z);
        if (len > 1) {
          x /= len;
          z /= len;
        }
        // Butt heat: rises with effort, drains only while resting.
        const effort = Math.min(1, len);
        if (effort > 0.05) seat.heat = Math.min(1, seat.heat + (effort * dt) / (T.heat.upTime * this.heatUpScale));
        else seat.heat = Math.max(0, seat.heat - dt / T.heat.coolTime);
        if (!seat.overheated && seat.heat >= 1) {
          seat.overheated = true;
          this.overheats.push(i);
        } else if (seat.overheated && seat.heat <= T.heat.recoverAt) {
          seat.overheated = false;
        }
        const weak = seat.overheated ? T.heat.overheatedPush : 1;
        seat.pushX = x * weak;
        seat.pushZ = z * weak;
      } else {
        seat.pushX = 0;
        seat.pushZ = 0;
      }

      // Blast: hold to build pressure, release to fire.
      const held = input.blast;
      const wasHeld = this.held[i];
      this.held[i] = held;
      if (held && chargeEnabled && seat.cooldown === 0) {
        seat.charging = true;
        seat.charge = Math.min(1, seat.charge + dt / T.blast.chargeTime);
      }
      if (!held && wasHeld && seat.charging) {
        if (thrustEnabled) this.fire(i, seat);
        seat.charging = false;
        seat.charge = 0;
      }
      if (!chargeEnabled) {
        seat.charging = false;
        seat.charge = 0;
      }
    }
    return this.blasts;
  }

  private fire(i: number, seat: SeatState): void {
    let dx = seat.pushX;
    let dz = seat.pushZ;
    const len = Math.hypot(dx, dz);
    if (len < 0.2) {
      // No direction held: a blast shoves the ring up the course.
      dx = 0;
      dz = 1;
    } else {
      dx /= len;
      dz /= len;
    }
    const power = (T.blast.minPower + (1 - T.blast.minPower) * seat.charge) * (seat.overheated ? T.heat.overheatedBlast : 1);
    seat.heat = Math.min(1, seat.heat + T.heat.blastHeat + T.heat.blastHeatPerPower * power);
    const earlier: number[] = [];
    for (let j = 0; j < SEAT_COUNT; j++) {
      if (j !== i && this.time - this.seats[j].lastBlastAt <= T.blast.syncWindow) earlier.push(j);
    }
    const sync = earlier.length + 1;
    const bonus = T.blast.syncBonus * (sync - 1);
    seat.lastBlastAt = this.time;
    seat.lastBlastPower = power;
    seat.lastBlastX = dx;
    seat.lastBlastZ = dz;
    seat.cooldown = T.blast.cooldown;
    this.blasts.push({ seat: i, dirX: dx, dirZ: dz, power, sync, multiplier: power * (1 + bonus), topUp: false });
    for (const j of earlier) {
      const e = this.seats[j];
      this.blasts.push({
        seat: j,
        dirX: e.lastBlastX,
        dirZ: e.lastBlastZ,
        power: 0,
        sync,
        multiplier: e.lastBlastPower * T.blast.syncBonus,
        topUp: true,
      });
    }
  }

  /**
   * An AI crew member. It copies the humans' average push after its reaction
   * lag and leans its push sideways around the ring to stop unwanted spin,
   * which cancels out whatever the humans' own off-centre pushes are doing.
   * It joins blasts after its reaction time, which lands inside the sync
   * window. Chaotic personalities sometimes wander.
   */
  private helperInput(i: number, dt: number, orders: PilotInput, raft: RaftObservation): PilotInput {
    const b = this.brains[i];
    const me = CREW[i].helper;
    const k = 1 - Math.exp(-dt / Math.max(0.01, me.reaction));
    b.push += (orders.push - b.push) * k;
    b.side += (orders.side - b.side) * k;

    if (orders.blast !== b.ordersBlast) {
      b.ordersBlast = orders.blast;
      b.ordersBlastAt = this.time;
    }
    if (this.time - b.ordersBlastAt >= me.reaction) b.held = b.ordersBlast;

    // Distraction (deterministic per race seed).
    if (b.distractFor > 0) {
      b.distractFor -= dt;
      this.seats[i].distracted = true;
      return { push: b.distractPush, side: b.distractSide, blast: b.held, reset: false };
    }
    b.distractIn -= dt;
    if (b.distractIn <= 0) {
      b.distractIn = 7 + this.rng() * 9;
      if (this.rng() < me.chaos) {
        b.distractFor = 0.5 + this.rng() * 0.5;
        const a = this.rng() * Math.PI * 2;
        b.distractPush = Math.cos(a) * 0.8;
        b.distractSide = Math.sin(a) * 0.8;
      }
    }

    let u = -raft.yawRate * T.helper.gain;
    u = Math.max(-1, Math.min(1, u));
    if (Math.abs(u) < T.helper.deadband) u = 0;
    // A positive u needs a counter-clockwise yaw torque τy = z·Fx − x·Fz:
    // push along this seat's tangent, minus the helpers' average tangent so
    // the corrections twist the ring without shoving it sideways.
    const [tx, tz] = tangent(i, raft.relYaw ?? 0);
    const a = T.helper.authority * u * 1.4;
    const fx = -b.side + (tx - this.twistMean[0]) * a; // +x = left
    const fz = b.push + (tz - this.twistMean[1]) * a;
    return { push: fz, side: -fx, blast: b.held, reset: false };
  }
}
