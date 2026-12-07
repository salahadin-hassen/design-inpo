import { describe, expect, it } from 'vitest';
import { Lobby } from './Lobby';
import type { InputSource } from './types';

const src = (id: string): InputSource =>
  ({ id, device: 'keyboard', keys: { push: '', blast: '', reset: '' }, read: () => ({ push: 0, side: 0, blast: false, reset: false }), dispose() {} }) as InputSource;

describe('Lobby', () => {
  it('seats a player in their preferred seat, else the lowest free one', () => {
    const l = new Lobby();
    const a = src('a'), b = src('b'), c = src('c');
    expect(l.join(a, 2)).toBe(2);
    expect(l.join(b, 2)).toBe(0);
    expect(l.join(c)).toBe(1);
    expect(l.count).toBe(3);
    expect(l.join(a, 3)).toBe(2); // already seated: no-op
  });

  it('is full at four', () => {
    const l = new Lobby();
    for (let i = 0; i < 4; i++) l.join(src(`p${i}`), i);
    expect(l.join(src('late'))).toBeNull();
  });

  it('leaving frees the seat and the critter', () => {
    const l = new Lobby();
    const a = src('a');
    l.join(a, 1);
    expect(l.leave(a)).toBe(true);
    expect(l.leave(a)).toBe(false);
    expect(l.count).toBe(0);
    expect(l.join(src('b'), 1)).toBe(1);
  });

  it('a gamepad can take over an untouched keyboard seat', () => {
    const l = new Lobby();
    const kb = src('kb0'), pad = src('pad0');
    l.join(kb, 0);
    expect(l.replace(kb, pad)).toBe(0);
    expect(l.seatOf(kb)).toBe(-1);
    expect(l.replace(src('x'), pad)).toBeNull();
  });

  it('moving skips taken seats and wraps around', () => {
    const l = new Lobby();
    const a = src('a'), b = src('b');
    l.join(a, 0);
    l.join(b, 1);
    expect(l.move(a, 1)).toBe(2);
    expect(l.move(a, 1)).toBe(3);
    expect(l.move(a, 1)).toBe(0);
    expect(l.move(a, -1)).toBe(3);
    for (const s of ['c', 'd']) l.join(src(s));
    expect(l.move(a, 1)).toBe(3); // nowhere free: stays
  });
});
