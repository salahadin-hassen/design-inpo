/**
 * Fixed-timestep accumulator. Feeds variable frame times into constant
 * simulation steps and reports how far between the last two steps the frame
 * lies (for render interpolation).
 */
export class FixedStepper {
  readonly step: number;
  readonly maxSteps: number;
  private acc = 0;

  constructor(step: number, maxSteps = 5) {
    this.step = step;
    this.maxSteps = maxSteps;
  }

  /** Runs `fn` zero or more times; returns the interpolation alpha in [0, 1). */
  advance(frameSeconds: number, fn: (dt: number) => void): number {
    if (!(frameSeconds > 0)) return this.acc / this.step;
    this.acc += Math.min(frameSeconds, this.step * this.maxSteps);
    let n = 0;
    const eps = 1e-9;
    while (this.acc + eps >= this.step && n < this.maxSteps) {
      fn(this.step);
      this.acc -= this.step;
      n++;
    }
    // Spiral-of-death guard: drop time we could not simulate.
    if (this.acc + eps >= this.step) this.acc = 0;
    if (this.acc < 0) this.acc = 0;
    return this.acc / this.step;
  }

  reset(): void {
    this.acc = 0;
  }
}
