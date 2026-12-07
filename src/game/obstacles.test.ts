import { Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { createCourse } from './course';
import { GATE_WARN, popGateHeight, popGateSignal } from './entities/obstacleBodies';
import { NEUTRAL_INPUT, crew, type CrewCommand, type PilotInput } from './input/types';
import { FIXED_STEP, Simulation, initPhysics, type SimEvent } from './Simulation';
import { addCurrent, addWhirlpool, whirlpoolFlow, whirlBump } from './systems/waterZones';

const p = (o: Partial<PilotInput> = {}): PilotInput => ({ ...NEUTRAL_INPUT, ...o });
const four = (...inputs: Partial<PilotInput>[]): CrewCommand => crew([0, 1, 2, 3].map((i) => p(inputs[i] ?? {})));
const IDLE4 = four();
const course = createCourse();

function run(sim: Simulation, seconds: number, c: CrewCommand | ((t: number) => CrewCommand)): SimEvent[] {
  const events: SimEvent[] = [];
  for (let i = 0; i < Math.round(seconds / FIXED_STEP); i++) {
    sim.step(FIXED_STEP, typeof c === 'function' ? c(i * FIXED_STEP) : c);
    events.push(...sim.drainEvents());
  }
  return events;
}

function racingSim(): Simulation {
  const sim = new Simulation();
  sim.startRace();
  run(sim, 3.05, IDLE4);
  return sim;
}

/** Put the raft at course position u, `lateral` metres right of the centre, facing up the course. */
function placeAt(sim: Simulation, u: number, lateral: number): Vector3 {
  const f = sim.course.frameAt(u);
  const position = f.position.clone().addScaledVector(f.right, lateral);
  const yaw = Math.atan2(f.tangent.x, f.tangent.z);
  sim.raft.place({ position, yaw });
  sim.frameYaw = yaw;
  return position;
}

const firstOf = (kind: string, after = 0) => course.obstacles.find((o) => o.kind === kind && o.u >= after)!;

beforeAll(async () => {
  await initPhysics();
});

describe('pop-up locks: timing rules', () => {
  it('sit sunk while open, warn just before rising, then stand up and sink again', () => {
    const open = 0.6;
    expect(popGateHeight(0, open)).toBe(0);
    expect(popGateHeight(open - 0.01, open)).toBe(0);
    expect(popGateSignal(0.1, open)).toBe('open');
    expect(popGateSignal(open - GATE_WARN * 0.5, open)).toBe('warn');
    expect(popGateHeight(0.85, open)).toBe(1);
    expect(popGateSignal(0.85, open)).toBe('closed');
    expect(popGateHeight(0.999, open)).toBeLessThan(0.1);
  });
});

describe('water zones: rules', () => {
  const zone = course.currents.find((c) => c.dir === 'along' && c.accel >= 5)!; // the rapids
  const mid = course.samples[Math.round(((zone.u0 + zone.u1) / 2) * (course.samples.length - 1))];
  const lat = (zone.lat0 + zone.lat1) / 2;

  it('a current pushes along its direction inside the zone, and not at all outside it', () => {
    const out = new Vector3();
    addCurrent(zone, mid, lat, course.length, 1, out);
    expect(out.x * mid.tangent.x + out.z * mid.tangent.z).toBeCloseTo(zone.accel, 1);
    const none = new Vector3();
    addCurrent(zone, mid, zone.lat0 - 1, course.length, 1, none);
    expect(none.length()).toBe(0);
  });

  it('a current fades in at its edges instead of switching on like a wall', () => {
    const edge = new Vector3();
    addCurrent(zone, mid, zone.lat0 + 0.4, course.length, 1, edge);
    expect(edge.length()).toBeGreaterThan(0);
    expect(edge.length()).toBeLessThan(zone.accel * 0.5);
  });

  it('whirlpool water swirls round its sense and flows inward; the raft spins hardest in the eye', () => {
    const w = course.whirlpools[0];
    const r = w.radius * 0.5;
    const out = new Vector3();
    // East of the centre: counter-clockwise (from above) flow heads towards -z.
    whirlpoolFlow({ ...w, sense: 1 }, w.position.x + r, w.position.z, 1, out);
    expect(out.z).toBeLessThan(0);
    expect(out.x).toBeCloseTo(-w.pull * whirlBump(0.5), 3); // inward
    const still = { x: 0, z: 0 };
    const eye = addWhirlpool(w, w.position.x + 0.01, w.position.z, still, 1, new Vector3());
    const rim = addWhirlpool(w, w.position.x + w.radius * 0.9, w.position.z, still, 1, new Vector3());
    expect(Math.abs(eye)).toBeGreaterThan(Math.abs(rim) * 5);
    expect(addWhirlpool(w, w.position.x + w.radius + 0.1, w.position.z, still, 1, new Vector3())).toBe(0);
  });

  it('a whirlpool drags a body towards the water velocity, so what is already moving with it feels nothing', () => {
    const w = course.whirlpools[0];
    const x = w.position.x + w.radius * 0.5;
    const flow = new Vector3();
    whirlpoolFlow(w, x, w.position.z, 1, flow);
    const riding = new Vector3();
    addWhirlpool(w, x, w.position.z, { x: flow.x, z: flow.z }, 1, riding);
    expect(riding.length()).toBeCloseTo(0, 6);
  });
});

describe('obstacles in the simulation', () => {
  it('a whirlpool traps a lone pusher; the whole crew pushing together breaks free', () => {
    const w = course.whirlpools[1];
    const escape = (cmd: CrewCommand) => {
      const sim = racingSim();
      sim.raft.place({ position: w.position.clone(), yaw: 0 });
      sim.frameYaw = sim.courseYawAt(sim.course.nearest(w.position).index);
      let spun = 0;
      run(sim, 6, () => {
        spun = Math.max(spun, Math.abs(sim.raft.yawRate));
        return cmd;
      });
      const d = Math.hypot(sim.raft.state.position.x - w.position.x, sim.raft.state.position.z - w.position.z);
      sim.dispose();
      return { d, spun };
    };
    const lone = escape(four({ push: 1 }));
    const crewOut = escape(four({ push: 1 }, { push: 1 }, { push: 1 }, { push: 1 }));
    expect(lone.d).toBeLessThan(w.radius);
    expect(lone.spun).toBeGreaterThan(1);
    expect(crewOut.d).toBeGreaterThan(w.radius);
  });

  it('the rapids carry an idle raft forward; the calm lane drifts it back', () => {
    const rapids = racingSim();
    const r0 = placeAt(rapids, 0.534, 9.6);
    run(rapids, 2.5, IDLE4);
    const t = rapids.course.frameAt(0.534).tangent;
    const forward = (rapids.raft.state.position.x - r0.x) * t.x + (rapids.raft.state.position.z - r0.z) * t.z;

    const calm = racingSim();
    const c0 = placeAt(calm, 0.545, -6);
    run(calm, 2.5, IDLE4);
    const back = (calm.raft.state.position.x - c0.x) * t.x + (calm.raft.state.position.z - c0.z) * t.z;
    expect(forward).toBeGreaterThan(8);
    expect(back).toBeLessThan(-1);
    rapids.dispose();
    calm.dispose();
  });

  it('a raised lock blocks the raft; it can launch a raft sitting on top as it rises', () => {
    const gateP = firstOf('popGate');
    const sim = racingSim();
    const gate = sim.obstacles.gates.find((g) => g.placement.id === gateP.id)!;
    // Wait for it to stand fully up, then try to push through.
    run(sim, 20, () => IDLE4);
    let guard = 0;
    while (popGateHeight(sim.obstacles.gateCycle(gate).c, sim.obstacles.gateCycle(gate).open) < 1 && guard++ < 2000) run(sim, FIXED_STEP, IDLE4);
    placeAt(sim, gateP.u - 7 / sim.course.length, 0);
    run(sim, 1.2, four({ push: 1 }, { push: 1 }, { push: 1 }, { push: 1 }));
    const g = sim.course.gates[0];
    const toGate = (sim.raft.state.position.x - gateP.position.x) * g.forward.x + (sim.raft.state.position.z - gateP.position.z) * g.forward.z;
    expect(toGate).toBeLessThan(0);

    // Sit on top of it while it's sunk and warning, and ride it up.
    guard = 0;
    while (sim.obstacles.gateCycle(gate).c > 0.05 && guard++ < 2000) run(sim, FIXED_STEP, IDLE4);
    while (gate.signal !== 'warn' && guard++ < 4000) run(sim, FIXED_STEP, IDLE4);
    placeAt(sim, gateP.u, 0);
    let maxUp = 0;
    run(sim, 2, () => {
      maxUp = Math.max(maxUp, sim.raft.state.linvel.y);
      return IDLE4;
    });
    expect(maxUp).toBeGreaterThan(2);
    sim.dispose();
  });

  it('urchins sting: the raft is knocked back and set spinning', () => {
    const u = firstOf('urchin');
    const sim = racingSim();
    const f = sim.course.frameAt(u.u);
    const lateral = (u.position.x - f.position.x) * f.right.x + (u.position.z - f.position.z) * f.right.z;
    placeAt(sim, u.u - 5 / sim.course.length, lateral - 0.8);
    let maxSpin = 0;
    const events = run(sim, 2, () => {
      maxSpin = Math.max(maxSpin, Math.abs(sim.raft.yawRate));
      return four({ push: 1 }, { push: 1 }, { push: 1 }, { push: 1 });
    });
    expect(events.some((e) => e.type === 'sting')).toBe(true);
    expect(maxSpin).toBeGreaterThan(1);
    sim.dispose();
  });

  it('logs drift down the calm lane towards the raft and are put back upstream', () => {
    const sim = racingSim();
    const log = sim.obstacles.logs[0];
    const home = log.placement.position.clone();
    const t = sim.course.frameAt(log.placement.u).tangent;
    run(sim, 4, IDLE4);
    const p1 = log.body.translation();
    expect((p1.x - home.x) * t.x + (p1.z - home.z) * t.z).toBeLessThan(-2);
    // It never drifts further than its lane allows.
    let maxAway = 0;
    run(sim, 40, () => {
      const q = log.body.translation();
      maxAway = Math.max(maxAway, Math.hypot(q.x - home.x, q.z - home.z));
      return IDLE4;
    });
    expect(maxAway).toBeLessThanOrEqual((log.drift ?? 0) + 1);
    sim.dispose();
  });
});

describe('difficulty', () => {
  it('Chaos reshuffles obstacle timing every run; Standard keeps the designed timing', () => {
    const sim = new Simulation();
    const phases = () => sim.obstacles.items.map((o) => o.phase);
    sim.setDifficulty('standard');
    sim.startRace();
    const a = phases();
    sim.startRace();
    expect(phases()).toEqual(a);
    sim.setDifficulty('chaos');
    sim.startRace();
    const c1 = phases();
    run(sim, 0.5, IDLE4);
    sim.startRace();
    expect(phases()).not.toEqual(c1);
    sim.dispose();
  });

  it('Relaxed slows the obstacles and cools butts; Chaos speeds them up', () => {
    const clockAfter = (d: 'relaxed' | 'standard' | 'chaos') => {
      const sim = new Simulation();
      sim.setDifficulty(d);
      sim.startRace();
      run(sim, 2, IDLE4);
      const r = { clock: sim.obstacles.clock, heat: sim.crew.heatUpScale };
      sim.dispose();
      return r;
    };
    const relaxed = clockAfter('relaxed');
    const standard = clockAfter('standard');
    const chaos = clockAfter('chaos');
    expect(relaxed.clock).toBeLessThan(standard.clock);
    expect(chaos.clock).toBeGreaterThan(standard.clock);
    expect(relaxed.heat).toBeGreaterThan(standard.heat);
  });
});
