import { describe, expect, it } from 'vitest';
import { FixedStepper } from './FixedStepper';

describe('FixedStepper', () => {
  it('runs whole steps and reports the leftover as alpha', () => {
    const s = new FixedStepper(1 / 60);
    let steps = 0;
    const alpha = s.advance(2.5 / 60, () => steps++);
    expect(steps).toBe(2);
    expect(alpha).toBeCloseTo(0.5, 5);
  });

  it('accumulates small frames across calls', () => {
    const s = new FixedStepper(1 / 60);
    let steps = 0;
    for (let i = 0; i < 4; i++) s.advance(1 / 240, () => steps++);
    expect(steps).toBe(1);
  });

  it('caps catch-up after a long hitch instead of spiralling', () => {
    const s = new FixedStepper(1 / 60, 5);
    let steps = 0;
    const alpha = s.advance(3, () => steps++);
    expect(steps).toBe(5);
    expect(alpha).toBeLessThan(1);
    steps = 0;
    s.advance(1 / 60, () => steps++);
    expect(steps).toBe(1);
  });

  it('ignores zero, negative and NaN frame times', () => {
    const s = new FixedStepper(1 / 60);
    let steps = 0;
    for (const dt of [0, -1, Number.NaN]) s.advance(dt, () => steps++);
    expect(steps).toBe(0);
  });
});
