/**
 * Splash Squad's original cast. Seat order is fixed: front-left, front-right,
 * rear-left, rear-right. Pure data, shared by the simulation (helper
 * personalities), the 3D models and the React HUD.
 */
export type CritterKind = 'otter' | 'beaver' | 'raccoon' | 'frog';

export interface CrewMember {
  kind: CritterKind;
  name: string;
  species: string;
  /** seat / player colour: bandana, HUD card, gas tint */
  color: string;
  /** a short line for the menu */
  bio: string;
  /** AI helper behaviour when nobody plays this seat */
  helper: {
    /** seconds of lag before following the humans' lead */
    reaction: number;
    /** 0..1 how often it gets distracted and toots the wrong way */
    chaos: number;
  };
  /** pitch multiplier for this critter's farts */
  voice: number;
}

export const CREW: readonly CrewMember[] = [
  {
    kind: 'otter',
    name: 'Pebble',
    species: 'Otter',
    color: '#ff7a59',
    bio: 'Eager. First to toot, first to cheer.',
    helper: { reaction: 0.08, chaos: 0 },
    voice: 1.1,
  },
  {
    kind: 'beaver',
    name: 'Timber',
    species: 'Beaver',
    color: '#f5b72e',
    bio: 'Steady as a dam. Big, low blasts.',
    helper: { reaction: 0.16, chaos: 0.05 },
    voice: 0.72,
  },
  {
    kind: 'raccoon',
    name: 'Bandit',
    species: 'Raccoon',
    color: '#9b7bff',
    bio: 'Easily distracted. Means well. Mostly.',
    helper: { reaction: 0.26, chaos: 0.6 },
    voice: 0.92,
  },
  {
    kind: 'frog',
    name: 'Pip',
    species: 'Frog',
    color: '#3cc6a0',
    bio: 'Jumpy. Tiny body, surprising output.',
    helper: { reaction: 0.05, chaos: 0.15 },
    voice: 1.45,
  },
];

export const SEAT_LABELS = ['Front left', 'Front right', 'Back left', 'Back right'] as const;

