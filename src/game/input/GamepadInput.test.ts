import { describe, expect, it, vi } from 'vitest';
import { GamepadInput, PAD, stick } from './GamepadInput';

type FakePad = { connected: boolean; axes: number[]; buttons: { pressed: boolean; value: number }[]; vibrationActuator?: unknown };
const fakePad = (): FakePad => ({
  connected: true,
  axes: [0, 0, 0, 0],
  buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
});
const setup = () => {
  const pads: (FakePad | null)[] = [fakePad(), null];
  const input = new GamepadInput(0, () => pads as unknown as Gamepad[]);
  return { pads, pad: pads[0]!, input };
};

describe('stick deadzone', () => {
  it('ignores drift and still reaches full tilt', () => {
    expect(stick(0.1, -0.1)).toEqual([0, 0]);
    const [x] = stick(1, 0);
    expect(x).toBeCloseTo(1);
    const [, y] = stick(0, 0.5);
    expect(y).toBeGreaterThan(0.2);
    expect(y).toBeLessThan(0.5);
  });
});

describe('GamepadInput', () => {
  it('stick up pushes up the course; A, RB or RT blast; Y resets', () => {
    const { pad, input } = setup();
    pad.axes[1] = -1;
    expect(input.read().push).toBeCloseTo(1);
    expect(input.read().blast).toBe(false);
    for (const b of [PAD.a, PAD.rb, PAD.rt]) {
      pad.buttons[b] = { pressed: b !== PAD.rt, value: b === PAD.rt ? 0.8 : 1 };
      expect(input.read().blast).toBe(true);
      pad.buttons[b] = { pressed: false, value: 0 };
    }
    pad.buttons[PAD.y].pressed = true;
    expect(input.read().reset).toBe(true);
  });

  it('the D-pad pushes too', () => {
    const { pad, input } = setup();
    pad.buttons[PAD.left].pressed = true;
    expect(input.read().side).toBe(-1);
  });

  it('reports button press edges once per poll', () => {
    const { pad, input } = setup();
    input.poll();
    pad.buttons[PAD.start].pressed = true;
    input.poll();
    expect(input.pressed(PAD.start)).toBe(true);
    input.poll();
    expect(input.pressed(PAD.start)).toBe(false);
  });

  it('flicks the stick for menu seat changes', () => {
    const { pad, input } = setup();
    input.poll();
    pad.axes[0] = 0.9;
    input.poll();
    expect(input.flick()).toBe(1);
    input.poll();
    expect(input.flick()).toBe(0); // held, not a new flick
  });

  it('reads nothing and is disconnected when the pad is gone', () => {
    const { pads, input } = setup();
    pads[0] = null;
    expect(input.connected).toBe(false);
    expect(input.read()).toEqual({ push: 0, side: 0, blast: false, reset: false });
    expect(() => input.rumble(1, 100)).not.toThrow();
  });

  it('rumbles through the vibration actuator when there is one', () => {
    const { pad, input } = setup();
    const playEffect = vi.fn(() => Promise.resolve());
    pad.vibrationActuator = { playEffect };
    input.rumble(0.5, 120);
    expect(playEffect).toHaveBeenCalledWith('dual-rumble', expect.objectContaining({ duration: 120, strongMagnitude: 0.5 }));
  });
});
