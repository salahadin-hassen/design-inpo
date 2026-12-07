import { describe, expect, it } from 'vitest';
import { NEUTRAL_INPUT, crew, type PilotInput } from '../input/types';
import { Crew } from './crew';
import { CREW_TUNING } from './raftTuning';

const p = (o: Partial<PilotInput> = {}): PilotInput => ({ ...NEUTRAL_INPUT, ...o });
const DT = 1 / 60;
const still = { yawRate: 0 };

function steps(c: Crew, seconds: number, cmd: (t: number) => ReturnType<typeof crew>, yawRate = 0) {
  const blasts = [];
  const n = Math.round(seconds / DT);
  for (let i = 0; i < n; i++) blasts.push(...c.update(DT, cmd(i * DT), { yawRate }, true));
  return blasts;
}

describe('Crew seats', () => {
  it('maps each player to a push-frame push: W = up the course (+z), D = right (−x)', () => {
    const c = new Crew();
    c.update(DT, crew([p({ push: 1 }), p({ side: 1 }), p({ push: 1, side: -1 })]), still, true);
    expect([c.seats[0].pushX, c.seats[0].pushZ]).toEqual([-0, 1]);
    expect([c.seats[1].pushX, c.seats[1].pushZ]).toEqual([-1, 0]);
    expect(Math.hypot(c.seats[2].pushX, c.seats[2].pushZ)).toBeCloseTo(1); // diagonals are normalised
    expect(c.seats[3].role).toBe('passenger');
    expect(c.activeCount).toBe(3);
  });

  it('does not push while thrust is disabled', () => {
    const c = new Crew();
    c.update(DT, crew([p({ push: 1 })]), still, false);
    expect(c.seats[0].pushZ).toBe(0);
  });

  it('a tap fires a weak blast, a full hold fires a full one, on release', () => {
    const c = new Crew();
    const tap = steps(c, 0.1, (t) => crew([p({ blast: t < DT })]));
    expect(tap).toHaveLength(1);
    expect(tap[0].power).toBeLessThan(0.4);

    const c2 = new Crew();
    const held = steps(c2, 1, (t) => crew([p({ blast: t < CREW_TUNING.blast.chargeTime + 0.05 })]));
    expect(held).toHaveLength(1);
    expect(held[0].power).toBeCloseTo(1);
    expect(held[0].dirZ).toBe(1); // no direction held: shove forward
  });

  it('blasts in the direction the crew member is pushing', () => {
    const c = new Crew();
    const [b] = steps(c, 0.3, (t) => crew([p({ side: 1, blast: t < 0.2 })]));
    expect(b.dirX).toBe(-1);
    expect(b.dirZ).toBeCloseTo(0);
  });

  it('no pressure builds while charging is off (countdown), so the start has no launch blast', () => {
    const c = new Crew();
    for (let i = 0; i < 60; i++) c.update(DT, crew([p({ blast: true })]), still, false, false);
    expect(c.seats[0].charge).toBe(0);
    const b = c.update(DT, crew([p({ blast: false })]), still, true, true);
    expect(b).toHaveLength(0);
  });

  describe('butt heat', () => {
    const H = CREW_TUNING.heat;
    const push = (c: Crew, seconds: number, push: number) => {
      for (let i = 0; i < Math.round(seconds / DT); i++) c.update(DT, crew([p({ push })]), still, true, true);
    };

    it('builds while pushing and overheats after a long push', () => {
      const c = new Crew();
      push(c, H.upTime * 0.5, 1);
      expect(c.seats[0].heat).toBeCloseTo(0.5, 1);
      expect(c.seats[0].overheated).toBe(false);
      let overheatedAt = -1;
      for (let i = 0; i < Math.round(H.upTime / DT); i++) {
        c.update(DT, crew([p({ push: 1 })]), still, true, true);
        if (overheatedAt < 0 && c.overheats.includes(0)) overheatedAt = i;
      }
      expect(overheatedAt).toBeGreaterThan(0);
      expect(c.seats[0].overheated).toBe(true);
    });

    it('an overheated butt pushes weakly and blasts at reduced power', () => {
      const c = new Crew();
      push(c, H.upTime + 0.1, 1);
      expect(c.seats[0].pushZ).toBeCloseTo(H.overheatedPush);
      const cool = new Crew();
      push(cool, 0.2, 1);
      expect(cool.seats[0].pushZ).toBe(1);

      const hot = steps(c, 0.3, (t) => crew([p({ push: 1, blast: t < 0.2 })]));
      const cold = steps(new Crew(), 0.3, (t) => crew([p({ push: 1, blast: t < 0.2 })]));
      expect(hot[0].power).toBeCloseTo(cold[0].power * H.overheatedBlast);
    });

    it('keeps pushing weakly until the crew member rests, then recovers', () => {
      const c = new Crew();
      push(c, H.upTime + 0.1, 1);
      push(c, 3, 1);
      expect(c.seats[0].overheated).toBe(true); // no recovery while still pushing
      push(c, H.coolTime * (1 - H.recoverAt) + 0.1, 0);
      expect(c.seats[0].overheated).toBe(false);
      push(c, 0.1, 1);
      expect(c.seats[0].pushZ).toBe(1);
    });

    it('blasts add heat', () => {
      const c = new Crew();
      steps(c, 0.3, (t) => crew([p({ blast: t < 0.2 })]));
      expect(c.seats[0].heat).toBeGreaterThan(H.blastHeat);
    });

    it('an overheated helper rests instead of pushing', () => {
      const c = new Crew();
      for (let i = 0; i < Math.round((H.upTime + 0.2) / DT); i++) c.update(DT, crew([p({ push: 1 })], true), still, true, true);
      expect(c.seats[1].overheated).toBe(true);
      c.update(DT, crew([p({ push: 1 })], true), still, true, true);
      expect(c.seats[1].pushZ).toBe(0);
    });
  });

  it('blasts inside the sync window stack a sync bonus; late ones do not', () => {
    const c = new Crew();
    const all = steps(c, 0.5, (t) => crew([p({ blast: t < 0.3 }), p({ blast: t < 0.4 }), p({ blast: t < 0.3 })]));
    const together = all.filter((b) => !b.topUp);
    expect(together.map((b) => b.sync)).toEqual([1, 2, 3]);
    // Everyone in the squad ends up with the same total: power × (1 + bonus × (n − 1)).
    const totals = [0, 0, 0];
    for (const b of all) totals[b.seat] += b.multiplier;
    for (const b of together) expect(totals[b.seat]).toBeCloseTo(b.power * (1 + CREW_TUNING.blast.syncBonus * 2));

    const c2 = new Crew();
    const apart = steps(c2, 1.2, (t) => crew([p({ blast: t < 0.3 }), p({ blast: t < 1 })]));
    expect(apart.map((b) => b.sync)).toEqual([1, 1]);
    expect(apart.some((b) => b.topUp)).toBe(false);
  });
});

describe('AI helpers', () => {
  it('fill empty seats only when helpers are on', () => {
    const c = new Crew();
    c.update(DT, crew([p()], true), still, true);
    expect(c.seats.map((s) => s.role)).toEqual(['player', 'helper', 'helper', 'helper']);
    c.update(DT, crew([p(), p()], false), still, true);
    expect(c.seats.map((s) => s.role)).toEqual(['player', 'player', 'passenger', 'passenger']);
  });

  it('follow a forward order after their reaction time', () => {
    const c = new Crew();
    steps(c, 1, () => crew([p({ push: 1 })], true));
    for (const s of c.seats) expect(s.pushZ).toBeGreaterThan(0.8);
  });

  it('copy the human direction: everyone pushes the same way', () => {
    const c = new Crew();
    steps(c, 1, () => crew([p({ side: 1 })], true));
    for (const seat of c.seats) {
      expect(seat.pushX).toBeLessThan(-0.8); // pushing right = −x
      expect(Math.abs(seat.pushZ)).toBeLessThan(0.2);
    }
  });

  it('counter an unwanted spin even with no orders', () => {
    const c = new Crew();
    steps(c, 0.5, () => crew([p()], true), 2); // spinning left
    let torque = 0;
    c.seats.slice(1).forEach((s, j) => {
      const [x, z] = CREW_TUNING.seats[j + 1];
      torque += z * s.pushX - x * s.pushZ;
    });
    expect(torque).toBeLessThan(0);
  });

  it('are deterministic for a given race seed', () => {
    const run = () => {
      const c = new Crew(7);
      const trace: number[] = [];
      for (let i = 0; i < 60 * 40; i++) {
        c.update(DT, crew([p({ push: 1 })], true), still, true);
        trace.push(c.seats[2].pushX);
      }
      return trace;
    };
    expect(run()).toEqual(run());
  });
});
