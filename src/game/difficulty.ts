/**
 * Difficulty presets. They change how the course behaves, not just a number
 * on the results screen: obstacle speed, water strength, how long butts take
 * to overheat, how long the locks stay open, and (Chaos) a fresh shuffle of
 * every moving obstacle's timing on each run.
 */
export type Difficulty = 'relaxed' | 'standard' | 'chaos';

export interface DifficultySettings {
  label: string;
  blurb: string;
  /** multiplier on every moving obstacle's speed and lock cycle */
  obstacleSpeed: number;
  /** multiplier on currents and whirlpools */
  flow: number;
  /** multiplier on the time it takes a butt to overheat */
  heatUp: number;
  /** added to each lock's open fraction */
  gateOpen: number;
  /** re-roll every obstacle's phase each run */
  shuffle: boolean;
  /** medal targets in seconds: gold, silver, bronze */
  medals: readonly [number, number, number];
}

export const DIFFICULTIES: Record<Difficulty, DifficultySettings> = {
  relaxed: {
    label: 'Relaxed',
    blurb: 'Slower obstacles, gentler water, cooler butts.',
    obstacleSpeed: 0.75,
    flow: 0.7,
    heatUp: 1.5,
    gateOpen: 0.12,
    shuffle: false,
    medals: [100, 125, 160],
  },
  standard: {
    label: 'Standard',
    blurb: 'The course as designed.',
    obstacleSpeed: 1,
    flow: 1,
    heatUp: 1,
    gateOpen: 0,
    shuffle: false,
    medals: [90, 115, 150],
  },
  chaos: {
    label: 'Chaos',
    blurb: 'Faster everything, wilder water, and every run reshuffles the timing.',
    obstacleSpeed: 1.25,
    flow: 1.25,
    heatUp: 0.85,
    gateOpen: -0.05,
    shuffle: true,
    medals: [95, 125, 165],
  },
};

export const DIFFICULTY_ORDER: readonly Difficulty[] = ['relaxed', 'standard', 'chaos'];

export type Medal = 'gold' | 'silver' | 'bronze' | null;

export function medalFor(difficulty: Difficulty, time: number): Medal {
  const [g, s, b] = DIFFICULTIES[difficulty].medals;
  return time <= g ? 'gold' : time <= s ? 'silver' : time <= b ? 'bronze' : null;
}
