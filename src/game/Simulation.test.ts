import { beforeAll, describe, expect, it } from 'vitest';
import { FIXED_STEP, Simulation, initPhysics, type SimEvent } from './Simulation';
import { NEUTRAL_INPUT, crew, type CrewCommand, type PilotInput } from './input/types';
import { TestPilot } from './testing/autopilot';

const p = (o: Partial<PilotInput> = {}): PilotInput => ({ ...NEUTRAL_INPUT, ...o });
/** Four humans aboard with the given inputs (missing = idle but present). */
const four = (...inputs: Partial<PilotInput>[]): CrewCommand => crew([0, 1, 2, 3].map((i) => p(inputs[i] ?? {})));
const IDLE4 = four();

function run(sim: Simulation, seconds: number, c: CrewCommand | ((t: number) => CrewCommand)): SimEvent[] {
  const events: SimEvent[] = [];
  const steps = Math.round(seconds / FIXED_STEP);
  for (let i = 0; i < steps; i++) {
    sim.step(FIXED_STEP, typeof c === 'function' ? c(i * FIXED_STEP) : c);
    events.push(...sim.drainEvents());
  }
  return events;
}

function racingSim(idle: CrewCommand = IDLE4): Simulation {
  const sim = new Simulation();
  sim.startRace();
  run(sim, 3.05, idle);
  expect(sim.race.phase).toBe('racing');
  return sim;
}

const yaw = (sim: Simulation) => {
  const q = sim.raft.state.rotation;
  return Math.atan2(2 * (q.x * q.z + q.w * q.y), 1 - 2 * (q.x * q.x + q.y * q.y));
};
const angleDiff = (a: number, b: number) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

/** Speed along the raft's own bow direction. */
const forwardSpeed = (sim: Simulation) => {
  const q = sim.raft.state.rotation;
  const fx = 2 * (q.x * q.z + q.w * q.y);
  const fz = 1 - 2 * (q.x * q.x + q.y * q.y);
  const v = sim.raft.state.linvel;
  return (v.x * fx + v.z * fz) / Math.hypot(fx, fz);
};

beforeAll(async () => {
  await initPhysics();
});

describe('Simulation (Rapier, headless)', () => {
  it('floats level and stays put when idle', () => {
    const sim = new Simulation();
    run(sim, 8, IDLE4);
    const pos = sim.raft.state.position;
    expect(pos.y).toBeGreaterThan(-0.2);
    expect(pos.y).toBeLessThan(0.4);
    expect(sim.raft.uprightness).toBeGreaterThan(0.98);
    expect(sim.raft.horizontalSpeed).toBeLessThan(0.2);
    sim.dispose();
  });

  it('ignores pushes before the race starts', () => {
    const sim = new Simulation();
    const start = sim.raft.state.position.clone();
    run(sim, 2, four({ push: 1 }, { push: 1 }, { push: 1 }, { push: 1 }));
    expect(sim.raft.state.position.distanceTo(start)).toBeLessThan(0.5);
    sim.dispose();
  });
});

describe('shared-raft physics: every crew member pushes their own corner', () => {
  it('a coordinated crew pushing forward goes fast and straight', () => {
    const sim = racingSim();
    const start = sim.raft.state.position.clone();
    const y0 = yaw(sim);
    let maxSpeed = 0;
    let minUp = 1;
    run(sim, 3, () => {
      maxSpeed = Math.max(maxSpeed, sim.raft.horizontalSpeed);
      minUp = Math.min(minUp, sim.raft.uprightness);
      return four({ push: 1 }, { push: 1 }, { push: 1 }, { push: 1 });
    });
    expect(sim.raft.state.position.z - start.z).toBeGreaterThan(18);
    expect(maxSpeed).toBeGreaterThan(9);
    expect(maxSpeed).toBeLessThan(14);
    expect(Math.abs(angleDiff(yaw(sim), y0))).toBeLessThan(0.05);
    expect(minUp).toBeGreaterThan(0.9);
    sim.dispose();
  });

  it('a lone off-centre pusher turns the raft away from their side and goes slower', () => {
    // Front-left (port) crew member pushes forward alone: the raft yaws to starboard.
    const sim = racingSim();
    const start = sim.raft.state.position.clone();
    const y0 = yaw(sim);
    run(sim, 2, four({ push: 1 }));
    const turned = angleDiff(yaw(sim), y0);
    expect(turned).toBeLessThan(-0.5); // clockwise = right
    expect(sim.raft.state.position.distanceTo(start)).toBeLessThan(8);
    sim.dispose();
  });

  it('conflicting pushes spin the raft in place instead of moving it', () => {
    const coordinated = racingSim();
    const c0 = coordinated.raft.state.position.clone();
    run(coordinated, 2, four({ push: 1 }, { push: 1 }));
    const coordinatedDist = coordinated.raft.state.position.distanceTo(c0);

    const conflict = racingSim();
    const s0 = conflict.raft.state.position.clone();
    let maxYawRate = 0;
    run(conflict, 2, () => {
      maxYawRate = Math.max(maxYawRate, Math.abs(conflict.raft.yawRate));
      return four({ push: 1 }, { push: -1 });
    });
    const conflictDist = conflict.raft.state.position.distanceTo(s0);

    expect(maxYawRate).toBeGreaterThan(1.5);
    expect(Math.abs(coordinated.raft.yawRate)).toBeLessThan(0.05);
    expect(conflictDist).toBeLessThan(coordinatedDist * 0.25);
    coordinated.dispose();
    conflict.dispose();
  });

  it('front and back crew turn the raft in opposite directions with the same side push', () => {
    const front = racingSim();
    const fy0 = yaw(front);
    run(front, 1.2, four({ side: 1 }, { side: 1 }));
    const back = racingSim();
    const by0 = yaw(back);
    run(back, 1.2, four({}, {}, { side: 1 }, { side: 1 }));
    expect(angleDiff(yaw(front), fy0)).toBeLessThan(-0.3); // front shoving right: bow swings right
    expect(angleDiff(yaw(back), by0)).toBeGreaterThan(0.3); // back shoving right: bow swings left
    front.dispose();
    back.dispose();
  });

  it('front pushing one way and back the other is the fastest way to turn', () => {
    const together = racingSim();
    const t0 = yaw(together);
    run(together, 1, four({ side: 1 }, { side: 1 }, { side: -1 }, { side: -1 }));
    const fighting = racingSim();
    const f0 = yaw(fighting);
    run(fighting, 1, four({ side: 1 }, { side: 1 }, { side: 1 }, { side: 1 }));
    expect(Math.abs(angleDiff(yaw(together), t0))).toBeGreaterThan(1);
    expect(Math.abs(angleDiff(yaw(fighting), f0))).toBeLessThan(0.2);
    together.dispose();
    fighting.dispose();
  });
});

describe('fart blasts', () => {
  /** Hold blast for `hold` seconds starting at `at`, per seat. */
  const blastPlan = (plan: Array<[at: number, hold: number] | null>) => (t: number) =>
    four(...plan.map((w) => ({ blast: !!w && t >= w[0] && t < w[0] + w[1] })));

  it('a synchronised squad blast is one big straight shove with a sync bonus', () => {
    const sim = racingSim();
    const y0 = yaw(sim);
    const v0 = forwardSpeed(sim);
    const events = run(sim, 0.9, blastPlan([[0, 0.7], [0, 0.7], [0, 0.7], [0, 0.7]]));
    const squad = events.filter((e) => e.type === 'squadBlast');
    expect(events.filter((e) => e.type === 'blast')).toHaveLength(4);
    expect(squad.at(-1)).toEqual({ type: 'squadBlast', count: 4 });
    expect(forwardSpeed(sim) - v0).toBeGreaterThan(8);
    expect(Math.abs(angleDiff(yaw(sim), y0))).toBeLessThan(0.05);
    sim.dispose();
  });

  it('the same four blasts fired one at a time give less speed and a lot more spin', () => {
    const sim = racingSim();
    const y0 = yaw(sim);
    let maxTurn = 0;
    const v0 = forwardSpeed(sim);
    const events = run(sim, 3.0, (t) => {
      maxTurn = Math.max(maxTurn, Math.abs(angleDiff(yaw(sim), y0)));
      return blastPlan([[0, 0.7], [0.7, 0.7], [1.4, 0.7], [2.1, 0.7]])(t);
    });
    expect(events.filter((e) => e.type === 'blast')).toHaveLength(4);
    expect(events.some((e) => e.type === 'squadBlast')).toBe(false);
    expect(maxTurn).toBeGreaterThan(0.25);
    // Compare against a synchronised run measured right after its blast.
    const sync = racingSim();
    const s0 = forwardSpeed(sync);
    run(sync, 0.9, blastPlan([[0, 0.7], [0, 0.7], [0, 0.7], [0, 0.7]]));
    expect(forwardSpeed(sync) - s0).toBeGreaterThan(forwardSpeed(sim) - v0 + 3);
    sim.dispose();
    sync.dispose();
  });

  it('blasts tip and hop the raft but it rights itself', () => {
    const sim = racingSim();
    let minUp = 1;
    let maxY = -Infinity;
    run(sim, 2.5, (t) => {
      minUp = Math.min(minUp, sim.raft.uprightness);
      maxY = Math.max(maxY, sim.raft.state.position.y);
      return blastPlan([[0, 0.7], null, [0, 0.7], null])(t);
    });
    expect(minUp).toBeLessThan(0.995); // visibly tipped
    expect(sim.raft.uprightness).toBeGreaterThan(0.95);
    sim.dispose();
  });

  it('a seat cannot blast again during its cooldown', () => {
    const sim = racingSim();
    const events = run(sim, 1.2, (t) => four({ blast: Math.floor(t / 0.1) % 2 === 0 }));
    expect(events.filter((e) => e.type === 'blast')).toHaveLength(1);
    sim.dispose();
  });
});

describe('solo play with AI helpers', () => {
  const solo = (input: Partial<PilotInput>, helpers = true) => crew([p(input)], helpers);

  it('helpers keep a solo forward push straight', () => {
    const sim = racingSim(solo({}));
    const start = sim.raft.state.position.clone();
    const y0 = yaw(sim);
    const f = sim.frameYaw;
    run(sim, 3, solo({ push: 1 }));
    const d = sim.raft.state.position.clone().sub(start);
    expect(Math.abs(d.x * Math.cos(f) - d.z * Math.sin(f))).toBeLessThan(1); // no sideways drift
    expect(sim.raft.state.position.distanceTo(start)).toBeGreaterThan(15);
    expect(Math.abs(angleDiff(yaw(sim), y0))).toBeLessThan(0.2);
    expect(sim.crew.seats.map((s) => s.role)).toEqual(['player', 'helper', 'helper', 'helper']);
    sim.dispose();
  });

  it('without helpers the same lone push just spins the raft', () => {
    const sim = racingSim(solo({}, false));
    const y0 = yaw(sim);
    run(sim, 2, solo({ push: 1 }, false));
    expect(Math.abs(angleDiff(yaw(sim), y0))).toBeGreaterThan(0.6);
    sim.dispose();
  });

  it('the solo crew moves left with A and right with D (screen directions)', () => {
    for (const [side, sign] of [[-1, 1], [1, -1]] as const) {
      const sim = racingSim(solo({}));
      const p0 = sim.raft.state.position.clone();
      const f = sim.frameYaw;
      run(sim, 1, solo({ side }));
      const d = sim.raft.state.position.clone().sub(p0);
      const left = d.x * Math.cos(f) - d.z * Math.sin(f);
      expect(Math.sign(left)).toBe(sign);
      expect(Math.abs(left)).toBeGreaterThan(1);
      sim.dispose();
    }
  });

  it('helpers join a solo blast inside the sync window', () => {
    const sim = racingSim(solo({}));
    const events = run(sim, 1.2, (t) => solo({ blast: t < 0.5 }));
    const squad = events.filter((e) => e.type === 'squadBlast').map((e) => (e as { count: number }).count);
    expect(Math.max(...squad)).toBe(4);
    sim.dispose();
  });
});

describe('recovery and course', () => {
  it('walls contain the raft and it slides off them instead of sticking', () => {
    const sim = racingSim();
    run(sim, 3, four({ push: 1, side: 1 }, { push: 1, side: 1 }, { push: 1, side: 1 }, { push: 1, side: 1 }));
    run(sim, 3, four({ push: 1 }, { push: 1 }, { push: 1 }, { push: 1 }));
    const near = sim.course.nearest(sim.raft.state.position);
    expect(Math.abs(near.lateral)).toBeLessThan(sim.course.samples[near.index].halfWidth + 0.5);
    expect(sim.raft.uprightness).toBeGreaterThan(0.8);
    sim.dispose();
  });

  it('any crew member can reset the raft to the start, upright and at rest', () => {
    const sim = racingSim();
    run(sim, 2, four({ push: 1 }, { push: -1 }));
    const events = run(sim, 0.1, four({}, {}, {}, { reset: true }));
    expect(events).toContainEqual({ type: 'respawn', reason: 'manual' });
    const spawn = sim.course.spawn.position;
    expect(Math.hypot(sim.raft.state.position.x - spawn.x, sim.raft.state.position.z - spawn.z)).toBeLessThan(0.5);
    expect(sim.raft.uprightness).toBeGreaterThan(0.99);
    sim.dispose();
  });

  it('auto-recovers when capsized', () => {
    const sim = racingSim();
    sim.raft.body.setRotation({ x: 1, y: 0, z: 0, w: 0 }, true);
    const events = run(sim, 2.5, IDLE4);
    expect(events.some((e) => e.type === 'respawn' && e.reason === 'flipped')).toBe(true);
    expect(sim.raft.uprightness).toBeGreaterThan(0.95);
    sim.dispose();
  });
});

describe('full runs', () => {
  it('one player with AI helpers finishes the course', () => {
    const sim = racingSim(crew([p()], true));
    const pilot = new TestPilot();
    const events = run(sim, 150, () => {
      if (sim.race.phase !== 'racing') return crew([p()], true);
      const { push, side, reset } = pilot.step(sim, FIXED_STEP);
      return crew([p({ push, side, reset })], true);
    });
    const types = events.map((e) => e.type);
    expect(types.filter((t) => t === 'checkpoint')).toHaveLength(6);
    expect(types).toContain('finish');
    expect(sim.race.finishTime).toBeGreaterThan(30);
    expect(sim.race.finishTime).toBeLessThan(110);
    sim.dispose();
  }, 30000);

  it('four coordinated players finish the course', () => {
    const sim = racingSim();
    const pilot = new TestPilot();
    const events = run(sim, 170, () => {
      if (sim.race.phase !== 'racing') return IDLE4;
      const { push, side, reset } = pilot.step(sim, FIXED_STEP);
      // A coordinated crew: everyone pushes the same way.
      return four({ push, side, reset }, { push, side }, { push, side }, { push, side });
    });
    const types = events.map((e) => e.type);
    expect(types.filter((t) => t === 'checkpoint')).toHaveLength(6);
    expect(types).toContain('finish');
    expect(sim.race.phase).toBe('finished');
    sim.dispose();
  }, 30000);
});
