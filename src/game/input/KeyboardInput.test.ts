import { describe, expect, it, vi } from 'vitest';
import { KeyboardInput, playerSeatForKey, PLAYER_LAYOUTS } from './KeyboardInput';

describe('same-keyboard layouts', () => {
  it('latches short blast and reset taps and prevents browser defaults', () => {
    const target = new EventTarget() as Window;
    const input = new KeyboardInput(target);
    const preventDefault = vi.fn();
    target.dispatchEvent(Object.assign(new Event('keydown'), { code: 'Space', preventDefault }));
    target.dispatchEvent(Object.assign(new Event('keyup'), { code: 'Space', preventDefault }));
    expect(input.read().blast).toBe(true);
    target.dispatchEvent(Object.assign(new Event('keydown'), { code: 'KeyR', preventDefault }));
    target.dispatchEvent(Object.assign(new Event('keyup'), { code: 'KeyR', preventDefault }));
    expect(input.read().reset).toBe(true);
    expect(preventDefault).toHaveBeenCalled();
    input.dispose();
  });

  it('joins with only the initiating key and drops stale background input', () => {
    const target = new EventTarget() as Window;
    const input = new KeyboardInput(target, PLAYER_LAYOUTS[2]);
    target.dispatchEvent(Object.assign(new Event('keydown'), { code: 'KeyU', preventDefault: vi.fn() }));
    expect(input.read().blast).toBe(true);
    input.join('KeyI');
    expect(input.read()).toEqual({ push: 1, side: 0, blast: false, reset: false });
    input.dispose();
  });

  it('assigns the documented controls to four distinct seats', () => {
    expect(PLAYER_LAYOUTS).toEqual([
      { forward: ['KeyW'], reverse: ['KeyS'], left: ['KeyA'], right: ['KeyD'], blast: ['Space'], reset: ['KeyR'] },
      { forward: ['ArrowUp'], reverse: ['ArrowDown'], left: ['ArrowLeft'], right: ['ArrowRight'], blast: ['Numpad0'], reset: ['NumpadDecimal'] },
      { forward: ['KeyI'], reverse: ['KeyK'], left: ['KeyJ'], right: ['KeyL'], blast: ['KeyU'], reset: ['KeyO'] },
      { forward: ['KeyT'], reverse: ['KeyG'], left: ['KeyF'], right: ['KeyH'], blast: ['KeyY'], reset: ['KeyB'] },
    ]);
  });

  it('joins only non-default seats when a control from their layout is pressed', () => {
    expect(playerSeatForKey('ArrowRight')).toBe(1);
    expect(playerSeatForKey('Numpad0')).toBe(1);
    expect(playerSeatForKey('KeyU')).toBe(2);
    expect(playerSeatForKey('KeyT')).toBe(3);
    expect(playerSeatForKey('KeyW')).toBeNull();
    expect(playerSeatForKey('Enter')).toBeNull();
  });

  it('uses distinct keys so joining one player cannot activate another seat', () => {
    const keys = PLAYER_LAYOUTS.map((layout) => [
      ...layout.forward, ...layout.reverse, ...layout.left, ...layout.right, ...layout.blast, ...layout.reset,
    ]);
    for (let i = 0; i < keys.length; i++) {
      for (let j = i + 1; j < keys.length; j++) {
        expect(keys[i].filter((key) => keys[j].includes(key))).toEqual([]);
      }
    }
  });
});
