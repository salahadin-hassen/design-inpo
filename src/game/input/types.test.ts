import { describe, expect, it } from 'vitest';
import { NEUTRAL_INPUT, anyReset, crew, humanOrders, sanitize, type PilotInput } from './types';

const p = (o: Partial<PilotInput>): PilotInput => ({ ...NEUTRAL_INPUT, ...o });

describe('crew commands', () => {
  it('pads to four seats', () => {
    const c = crew([p({ push: 1 })], true);
    expect(c.seats).toHaveLength(4);
    expect(c.seats.slice(1)).toEqual([null, null, null]);
    expect(c.helpers).toBe(true);
  });

  it('helper orders average the humans aboard, and any human blast is an order to blast', () => {
    const o = humanOrders([p({ push: 1, side: 1 }), null, p({ push: -1, blast: true }), null]);
    expect(o.push).toBe(0);
    expect(o.side).toBe(0.5);
    expect(o.blast).toBe(true);
    expect(humanOrders([null, null])).toEqual(NEUTRAL_INPUT);
  });

  it('any crew member can call a reset', () => {
    expect(anyReset([p({}), null, p({ reset: true })])).toBe(true);
    expect(anyReset([p({}), null])).toBe(false);
  });

  it('clamps out-of-range and non-finite values from untrusted sources', () => {
    const c = sanitize(p({ push: 50, side: Number.NaN }));
    expect(c.push).toBe(1);
    expect(c.side).toBe(0);
  });
});
