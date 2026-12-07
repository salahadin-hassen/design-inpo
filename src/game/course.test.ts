import { describe, expect, it } from 'vitest';
import { createCourse, halfWidthAt } from './course';

const course = createCourse();

describe('course layout', () => {
  it('has six checkpoints then a finish, in order along the course', () => {
    expect(course.gates).toHaveLength(7);
    expect(course.gates.at(-1)?.isFinish).toBe(true);
    const us = course.gates.map((g) => g.u);
    expect([...us].sort((a, b) => a - b)).toEqual(us);
  });

  it('keeps every obstacle inside the channel', () => {
    for (const o of course.obstacles) {
      const n = course.nearest(o.position);
      expect(Math.abs(n.lateral)).toBeLessThan(course.samples[n.index].halfWidth);
    }
  });

  it('never narrows below a raft-friendly width', () => {
    for (let u = 0; u <= 1; u += 0.005) expect(halfWidthAt(u)).toBeGreaterThan(6);
  });

  it('does not loop back over itself (channels stay apart)', () => {
    const s = course.samples;
    for (let i = 0; i < s.length; i += 4) {
      for (let j = i + 40; j < s.length; j += 4) {
        expect(s[i].position.distanceTo(s[j].position)).toBeGreaterThan(s[i].halfWidth + s[j].halfWidth + 2);
      }
    }
  });

  it('respawn poses sit after their gate', () => {
    course.gates.forEach((g, i) => {
      const p = course.respawnPose(i).position;
      expect((p.x - g.position.x) * g.forward.x + (p.z - g.position.z) * g.forward.z).toBeGreaterThan(0);
    });
  });

  it('nearest() finds the right sample with and without a hint', () => {
    const s = course.samples[120];
    const p = s.position.clone().addScaledVector(s.right, 3);
    const a = course.nearest(p);
    const b = course.nearest(p, 118);
    expect(a.index).toBe(120);
    expect(b.index).toBe(120);
    expect(a.lateral).toBeCloseTo(3, 1);
  });
});
