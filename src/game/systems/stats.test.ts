import { describe, expect, it } from 'vitest';
import type { SeatRole } from '../physics/crew';
import { RunStats, giveAwards } from './stats';

const roles: SeatRole[] = ['player', 'player', 'player', 'player'];

describe('run stats', () => {
  it('counts push time, and wrong-way time only when pushing against the others', () => {
    const s = new RunStats();
    for (let i = 0; i < 60; i++) {
      s.recordPushes(1 / 60, roles, [
        { pushX: 0, pushZ: 1 },
        { pushX: 0, pushZ: 1 },
        { pushX: 0, pushZ: 1 },
        { pushX: 0, pushZ: -1 },
      ]);
    }
    expect(s.seats[0].pushTime).toBeCloseTo(1);
    expect(s.seats[0].wrongWay).toBe(0);
    expect(s.seats[3].wrongWay).toBeCloseTo(1);
  });

  it('counts each squad blast once per member, including the earlier ones topped up', () => {
    const s = new RunStats();
    s.recordBlast(0, 1, false, 5); // first in
    s.recordBlast(1, 2, false, 5.1); // joins: squad of 2
    s.recordBlast(0, 2, true, 5); // seat 0 topped up
    s.recordBlast(2, 3, false, 5.2);
    s.recordBlast(0, 3, true, 5); // topped again: still one squad blast for seat 0
    expect(s.seats.map((x) => x.squadBlasts)).toEqual([1, 1, 1, 0]);
    expect(s.seats.map((x) => x.blasts)).toEqual([1, 1, 1, 0]);
    expect(s.team.bestSquad).toBe(3);
  });
});

describe('awards', () => {
  it('gives every crew member exactly one award, never the same one twice', () => {
    const s = new RunStats();
    s.roles = [...roles];
    s.seats[0] = { pushTime: 50, wrongWay: 0, blasts: 3, squadBlasts: 6, overheats: 0 };
    s.seats[1] = { pushTime: 60, wrongWay: 0, blasts: 2, squadBlasts: 1, overheats: 4 };
    s.seats[2] = { pushTime: 40, wrongWay: 12, blasts: 1, squadBlasts: 0, overheats: 1 };
    s.seats[3] = { pushTime: 10, wrongWay: 0, blasts: 0, squadBlasts: 0, overheats: 0 };
    const a = giveAwards(s, 100);
    expect(a).toHaveLength(4);
    expect(new Set(a.map((x) => x.title)).size).toBe(4);
    const by = Object.fromEntries(a.map((x) => [x.seat, x.title]));
    expect(by[0]).toBe('Sync Star');
    expect(by[1]).toBe('Hot Pants');
    expect(by[2]).toBe('Rogue Tooter');
  });

  it('skips empty seats', () => {
    const s = new RunStats();
    s.roles = ['player', 'passenger', 'passenger', 'player'];
    expect(giveAwards(s, 60).map((x) => x.seat)).toEqual([0, 3]);
  });
});
