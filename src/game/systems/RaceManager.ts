export type RacePhase = 'menu' | 'countdown' | 'racing' | 'finished';

export type RaceEvent =
  | { type: 'countdown'; value: number }
  | { type: 'go' }
  | { type: 'checkpoint'; index: number; time: number }
  | { type: 'finish'; time: number };

/**
 * Race rules and timing. Pure state machine driven by simulation time, so a
 * paused or backgrounded tab never adds time to the clock.
 */
export class RaceManager {
  readonly gateCount: number;
  readonly countdownSeconds: number;
  phase: RacePhase = 'menu';
  /** seconds left in the countdown */
  countdown = 0;
  elapsed = 0;
  /** index of the next gate to pass; gates are checkpoints then the finish */
  nextGate = 0;
  splits: number[] = [];
  finishTime: number | null = null;

  constructor(gateCount: number, countdownSeconds = 3) {
    this.gateCount = gateCount;
    this.countdownSeconds = countdownSeconds;
  }

  get checkpointCount(): number {
    return this.gateCount - 1;
  }

  /** Last gate passed, or -1 at the start. Used for respawning. */
  get lastGatePassed(): number {
    return this.nextGate - 1;
  }

  get controlsEnabled(): boolean {
    return this.phase === 'racing';
  }

  start(): RaceEvent[] {
    this.phase = 'countdown';
    this.countdown = this.countdownSeconds;
    this.elapsed = 0;
    this.nextGate = 0;
    this.splits = [];
    this.finishTime = null;
    return [{ type: 'countdown', value: Math.ceil(this.countdown) }];
  }

  toMenu(): void {
    this.phase = 'menu';
    this.countdown = 0;
    this.elapsed = 0;
    this.nextGate = 0;
    this.splits = [];
    this.finishTime = null;
  }

  update(dt: number): RaceEvent[] {
    if (this.phase === 'countdown') {
      const before = Math.ceil(this.countdown);
      this.countdown -= dt;
      if (this.countdown <= 0) {
        this.countdown = 0;
        this.phase = 'racing';
        return [{ type: 'go' }];
      }
      const after = Math.ceil(this.countdown);
      return after !== before ? [{ type: 'countdown', value: after }] : [];
    }
    if (this.phase === 'racing') this.elapsed += dt;
    return [];
  }

  /** Report that gate `index` was crossed. Out-of-order gates are ignored. */
  passGate(index: number): RaceEvent | null {
    if (this.phase !== 'racing' || index !== this.nextGate) return null;
    this.nextGate++;
    if (index === this.gateCount - 1) {
      this.phase = 'finished';
      this.finishTime = this.elapsed;
      return { type: 'finish', time: this.elapsed };
    }
    this.splits.push(this.elapsed);
    return { type: 'checkpoint', index, time: this.elapsed };
  }
}
