import { SEAT_COUNT } from '../input/types';
import type { SeatRole } from '../physics/crew';

/**
 * What happened in a run, per crew member and for the team, plus the awards
 * handed out on the results screen. Recorded by the simulation; pure data.
 */
export interface SeatStats {
  /** seconds spent pushing */
  pushTime: number;
  /** seconds spent pushing against the rest of the crew */
  wrongWay: number;
  blasts: number;
  /** blasts that were part of a squad blast */
  squadBlasts: number;
  overheats: number;
}

export interface TeamStats {
  capsizes: number;
  overboards: number;
  resets: number;
  bumps: number;
  stings: number;
  whirlpools: number;
  bestSquad: number;
  topSpeed: number;
}

export const emptySeatStats = (): SeatStats => ({ pushTime: 0, wrongWay: 0, blasts: 0, squadBlasts: 0, overheats: 0 });
export const emptyTeamStats = (): TeamStats => ({ capsizes: 0, overboards: 0, resets: 0, bumps: 0, stings: 0, whirlpools: 0, bestSquad: 0, topSpeed: 0 });

export class RunStats {
  seats: SeatStats[] = Array.from({ length: SEAT_COUNT }, emptySeatStats);
  team: TeamStats = emptyTeamStats();
  roles: SeatRole[] = Array.from({ length: SEAT_COUNT }, () => 'passenger' as SeatRole);
  /** per seat: the blast time already counted as part of a squad */
  private squadCounted: number[] = Array.from({ length: SEAT_COUNT }, () => -1);

  reset(): void {
    this.seats = Array.from({ length: SEAT_COUNT }, emptySeatStats);
    this.team = emptyTeamStats();
    this.squadCounted.fill(-1);
  }

  /** Record one step of pushing. `pushes` are push-frame vectors per seat. */
  recordPushes(dt: number, roles: readonly SeatRole[], pushes: readonly { pushX: number; pushZ: number }[]): void {
    let mx = 0;
    let mz = 0;
    let n = 0;
    roles.forEach((r, i) => {
      this.roles[i] = r === 'passenger' && this.roles[i] !== 'passenger' ? this.roles[i] : r;
      if (r === 'passenger') return;
      mx += pushes[i].pushX;
      mz += pushes[i].pushZ;
      n++;
    });
    pushes.forEach((p, i) => {
      if (roles[i] === 'passenger') return;
      const m = Math.hypot(p.pushX, p.pushZ);
      if (m < 0.1) return;
      this.seats[i].pushTime += dt;
      // Against everyone else: the others' mean points the opposite way.
      const ox = (mx - p.pushX) / Math.max(1, n - 1);
      const oz = (mz - p.pushZ) / Math.max(1, n - 1);
      const om = Math.hypot(ox, oz);
      if (n > 1 && om > 0.3 && (p.pushX * ox + p.pushZ * oz) / (m * om) < -0.5) this.seats[i].wrongWay += dt;
    });
  }

  /** A blast; `blastAt` identifies it, `sync` is the squad size so far. */
  recordBlast(seat: number, sync: number, topUp: boolean, blastAt: number): void {
    if (!topUp) this.seats[seat].blasts++;
    if (sync >= 2 && this.squadCounted[seat] !== blastAt) {
      this.seats[seat].squadBlasts++;
      this.squadCounted[seat] = blastAt;
    }
    this.team.bestSquad = Math.max(this.team.bestSquad, sync);
  }
}

export interface Award {
  seat: number;
  title: string;
  line: string;
}

interface AwardDef {
  title: string;
  /** higher is more deserving; <= 0 means not eligible */
  score(s: SeatStats, all: SeatStats[], time: number): number;
  line(s: SeatStats): string;
}

const secs = (t: number) => `${Math.round(t)} s`;

const AWARDS: AwardDef[] = [
  {
    title: 'Sync Star',
    score: (s) => s.squadBlasts * 2,
    line: (s) => `in on ${s.squadBlasts} squad blast${s.squadBlasts === 1 ? '' : 's'}`,
  },
  {
    title: 'Hot Pants',
    score: (s) => s.overheats * 2.5,
    line: (s) => `overheated ${s.overheats} time${s.overheats === 1 ? '' : 's'}`,
  },
  {
    title: 'Rogue Tooter',
    score: (s) => (s.wrongWay >= 1.5 ? s.wrongWay : 0),
    line: (s) => `pushed against the crew for ${secs(s.wrongWay)}`,
  },
  {
    title: 'Gas Giant',
    score: (s, all) => s.pushTime / Math.max(1, ...all.map((o) => o.pushTime)),
    line: (s) => `tooted for ${secs(s.pushTime)}`,
  },
  {
    title: 'Blast Master',
    score: (s) => s.blasts * 0.8,
    line: (s) => `${s.blasts} blast${s.blasts === 1 ? '' : 's'}`,
  },
  {
    title: 'Cool Cucumber',
    score: (s) => (s.overheats === 0 && s.pushTime > 0 ? 0.5 : 0),
    line: () => 'never overheated',
  },
  {
    title: 'Along for the Ride',
    score: (s, _all, time) => (time > 0 && s.pushTime < time * 0.3 ? 0.4 : 0),
    line: (s) => `only pushed for ${secs(s.pushTime)}`,
  },
];

/**
 * One award per crew member who took part, no award twice. Each award goes to
 * whoever earned it most, strongest claims first.
 */
export function giveAwards(stats: RunStats, raceTime: number): Award[] {
  const seats = stats.roles.map((r, i) => (r === 'passenger' ? -1 : i)).filter((i) => i >= 0);
  const claims: { seat: number; def: AwardDef; score: number }[] = [];
  for (const seat of seats) {
    for (const def of AWARDS) {
      const score = def.score(stats.seats[seat], stats.seats, raceTime);
      if (score > 0) claims.push({ seat, def, score });
    }
  }
  claims.sort((a, b) => b.score - a.score);
  const given = new Map<number, Award>();
  const used = new Set<string>();
  for (const c of claims) {
    if (given.has(c.seat) || used.has(c.def.title)) continue;
    given.set(c.seat, { seat: c.seat, title: c.def.title, line: c.def.line(stats.seats[c.seat]) });
    used.add(c.def.title);
  }
  for (const seat of seats) if (!given.has(seat)) given.set(seat, { seat, title: 'Crew Mate', line: 'held on the whole way' });
  return seats.map((s) => given.get(s)!);
}
