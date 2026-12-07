import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import type { Gate } from '../course';
import { crossesGate } from './checkpoints';
import { RaceManager } from './RaceManager';

const gate: Gate = {
  index: 0,
  u: 0.5,
  position: new Vector3(0, 0, 10),
  forward: new Vector3(0, 0, 1),
  right: new Vector3(-1, 0, 0),
  halfWidth: 5,
  isFinish: false,
};

describe('crossesGate', () => {
  it('detects a forward crossing inside the gate', () => {
    expect(crossesGate(gate, { x: 0, z: 9.8 }, { x: 0, z: 10.2 })).toBe(true);
  });
  it('ignores backward crossings', () => {
    expect(crossesGate(gate, { x: 0, z: 10.2 }, { x: 0, z: 9.8 })).toBe(false);
  });
  it('ignores crossings outside the gate width', () => {
    expect(crossesGate(gate, { x: 8, z: 9.8 }, { x: 8, z: 10.2 })).toBe(false);
  });
  it('ignores movement that stays on one side', () => {
    expect(crossesGate(gate, { x: 0, z: 5 }, { x: 0, z: 9 })).toBe(false);
  });
  it('uses the intersection point, not the end point, for the width test', () => {
    // Fast diagonal move that is inside the gate where it crosses the line.
    expect(crossesGate(gate, { x: 0, z: 9 }, { x: 12, z: 11 })).toBe(true);
  });
});

describe('RaceManager', () => {
  it('counts down, then races; the clock only runs while racing', () => {
    const r = new RaceManager(3, 3);
    expect(r.start()).toEqual([{ type: 'countdown', value: 3 }]);
    expect(r.controlsEnabled).toBe(false);
    expect(r.update(1.01)).toEqual([{ type: 'countdown', value: 2 }]);
    r.update(1);
    expect(r.update(1)).toEqual([{ type: 'go' }]);
    expect(r.phase).toBe('racing');
    expect(r.elapsed).toBe(0);
    r.update(2);
    expect(r.elapsed).toBe(2);
  });

  it('requires gates in order and finishes on the last one', () => {
    const r = new RaceManager(3, 0);
    r.start();
    r.update(0.01);
    r.update(5);
    expect(r.passGate(1)).toBeNull();
    expect(r.passGate(0)).toEqual({ type: 'checkpoint', index: 0, time: 5 });
    expect(r.lastGatePassed).toBe(0);
    r.update(5);
    expect(r.passGate(1)?.type).toBe('checkpoint');
    r.update(1);
    expect(r.passGate(2)).toEqual({ type: 'finish', time: 11 });
    expect(r.phase).toBe('finished');
    expect(r.splits).toEqual([5, 10]);
    r.update(10);
    expect(r.elapsed).toBe(11);
  });

  it('restarting clears progress', () => {
    const r = new RaceManager(2, 0);
    r.start();
    r.update(0.01);
    r.passGate(0);
    r.start();
    expect(r.nextGate).toBe(0);
    expect(r.splits).toEqual([]);
    expect(r.finishTime).toBeNull();
  });
});
