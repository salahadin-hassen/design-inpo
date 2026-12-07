import type { Difficulty, Medal } from './difficulty';
import type { Award, SeatStats, TeamStats } from './systems/stats';
import type { SeatRole } from './physics/crew';
import type { RacePhase } from './systems/RaceManager';

export type GamePhase = 'loading' | 'error' | RacePhase;

export interface Toast {
  id: number;
  text: string;
  tone: 'good' | 'warn' | 'info';
}

/** One crew card in the HUD. */
export interface SeatHud {
  role: SeatRole;
  /** push direction in screen terms (x left, z up), rounded */
  pushX: number;
  pushZ: number;
  /** where this crew member sits on the spinning ring right now, screen terms (x left, z up), unit */
  seatX: number;
  seatZ: number;
  /** blast pressure 0..1 */
  charge: number;
  /** 0 = ready .. 1 = just blasted */
  cooldown: number;
  /** blasted within the last moment */
  blasting: boolean;
  distracted: boolean;
  /** 0..1 butt heat */
  heat: number;
  /** pushing weakly until they rest */
  overheated: boolean;
  /** what this seat's player uses (null = nobody) and what their controls are called */
  device: 'keyboard' | 'gamepad' | null;
  keys: { push: string; blast: string; reset: string } | null;
}

export interface Results {
  awards: Award[];
  team: TeamStats;
  seats: SeatStats[];
  medal: Medal;
  difficulty: Difficulty;
  players: number;
}

export interface SectionFlash {
  id: number;
  /** 1-based section number */
  index: number;
  name: string;
}

export interface SquadFlash {
  id: number;
  count: number;
}

/** Everything the React HUD needs. Published by the engine at a modest rate. */
export interface HudState {
  phase: GamePhase;
  paused: boolean;
  countdown: number;
  elapsed: number;
  checkpointsPassed: number;
  checkpointCount: number;
  splits: number[];
  finishTime: number | null;
  bestTime: number | null;
  newBest: boolean;
  seats: SeatHud[];
  squad: SquadFlash | null;
  speed: number;
  stuck: boolean;
  toast: Toast | null;
  muted: boolean;
  playerCount: number;
  error: string | null;
  difficulty: Difficulty;
  results: Results | null;
  section: SectionFlash | null;
}

export const initialHud: HudState = {
  phase: 'loading',
  paused: false,
  countdown: 0,
  elapsed: 0,
  checkpointsPassed: 0,
  checkpointCount: 0,
  splits: [],
  finishTime: null,
  bestTime: null,
  newBest: false,
  seats: [],
  squad: null,
  speed: 0,
  stuck: false,
  toast: null,
  muted: false,
  playerCount: 1,
  error: null,
  difficulty: 'standard',
  results: null,
  section: null,
};

/** Tiny external store for useSyncExternalStore. Notifies only on real changes. */
export class HudStore {
  private state: HudState = initialHud;
  private readonly listeners = new Set<() => void>();

  readonly getSnapshot = (): HudState => this.state;

  readonly subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };

  set(patch: Partial<HudState>): void {
    let changed = false;
    for (const k of Object.keys(patch) as (keyof HudState)[]) {
      if (!Object.is(this.state[k], patch[k])) {
        changed = true;
        break;
      }
    }
    if (!changed) return;
    this.state = { ...this.state, ...patch };
    for (const fn of this.listeners) fn();
  }
}

const BEST_KEY = 'splash-squad:best:coral-run:v2:';
const MUTE_KEY = 'splash-squad:muted';
const DIFFICULTY_KEY = 'splash-squad:difficulty';

/** Best times are kept per difficulty and per crew type (solo with helpers, or a squad). */
export const bestKey = (difficulty: Difficulty, players: number) => `${difficulty}-${players > 1 ? 'squad' : 'solo'}`;

/** Per-browser conveniences; storage may be unavailable, so every access is guarded. */
export const prefs = {
  loadBest(key: string): number | null {
    try {
      const v = Number(localStorage.getItem(BEST_KEY + key));
      return Number.isFinite(v) && v > 0 ? v : null;
    } catch {
      return null;
    }
  },
  saveBest(key: string, t: number): void {
    try {
      localStorage.setItem(BEST_KEY + key, String(t));
    } catch {
      /* storage unavailable */
    }
  },
  loadDifficulty(): Difficulty {
    try {
      const v = localStorage.getItem(DIFFICULTY_KEY);
      return v === 'relaxed' || v === 'chaos' ? v : 'standard';
    } catch {
      return 'standard';
    }
  },
  saveDifficulty(d: Difficulty): void {
    try {
      localStorage.setItem(DIFFICULTY_KEY, d);
    } catch {
      /* storage unavailable */
    }
  },
  loadMuted(): boolean {
    try {
      return localStorage.getItem(MUTE_KEY) === '1';
    } catch {
      return false;
    }
  },
  saveMuted(m: boolean): void {
    try {
      localStorage.setItem(MUTE_KEY, m ? '1' : '0');
    } catch {
      /* storage unavailable */
    }
  },
};
