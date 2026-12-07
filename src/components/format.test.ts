import { describe, expect, it } from 'vitest';
import { formatTime } from './format';

describe('formatTime', () => {
  it('formats minutes, seconds and hundredths', () => {
    expect(formatTime(0)).toBe('0:00.00');
    expect(formatTime(5.678)).toBe('0:05.67');
    expect(formatTime(83.456)).toBe('1:23.45');
    expect(formatTime(600)).toBe('10:00.00');
  });
  it('never shows negative time', () => {
    expect(formatTime(-3)).toBe('0:00.00');
  });
});
