import { clampUnit, type InputDevice, type InputSource, type PilotInput } from './types';

/**
 * Standard-mapping gamepad (Xbox / PlayStation / Switch Pro in the browser).
 * Left stick or D-pad pushes (screen directions, analogue), A / RB / RT hold
 * to build pressure, Y resets. Start pauses and B leaves the crew in the
 * lobby; the engine reads those through `pressed()`.
 */
export const PAD = {
  a: 0,
  b: 1,
  x: 2,
  y: 3,
  lb: 4,
  rb: 5,
  lt: 6,
  rt: 7,
  back: 8,
  start: 9,
  up: 12,
  down: 13,
  left: 14,
  right: 15,
} as const;

const DEADZONE = 0.22;

type PadReader = () => ArrayLike<Gamepad | null>;
const defaultReader: PadReader = () => (typeof navigator !== 'undefined' && navigator.getGamepads ? navigator.getGamepads() : []);

/** Radial deadzone, rescaled so the stick still reaches 1. */
export function stick(x: number, y: number): [number, number] {
  const m = Math.hypot(x, y);
  if (m < DEADZONE) return [0, 0];
  const k = Math.min(1, (m - DEADZONE) / (1 - DEADZONE)) / m;
  return [x * k, y * k];
}

export class GamepadInput implements InputSource {
  readonly device: InputDevice = 'gamepad';
  readonly id: string;
  readonly keys = { push: 'Left stick', blast: 'Ⓐ', reset: 'Ⓨ' };
  readonly index: number;
  private readonly reader: PadReader;
  private prev: boolean[] = [];
  private now: boolean[] = [];
  private stickX = 0;
  private prevStickX = 0;

  constructor(index: number, reader: PadReader = defaultReader) {
    this.index = index;
    this.id = `pad${index}`;
    this.reader = reader;
  }

  get connected(): boolean {
    return !!this.pad();
  }

  private pad(): Gamepad | null {
    const p = this.reader()[this.index];
    return p && p.connected ? p : null;
  }

  private button(p: Gamepad, i: number): boolean {
    const b = p.buttons[i];
    return !!b && (b.pressed || b.value > 0.5);
  }

  /** Snapshot the buttons once per frame, for press edges. */
  poll(): void {
    const p = this.pad();
    this.prev = this.now;
    this.now = p ? p.buttons.map((_, i) => this.button(p, i)) : [];
    this.prevStickX = this.stickX;
    this.stickX = p ? stick(p.axes[0] ?? 0, p.axes[1] ?? 0)[0] : 0;
  }

  /** Was this button pressed since the previous poll? */
  pressed(button: number): boolean {
    return !!this.now[button] && !this.prev[button];
  }

  /** -1 / +1 the frame the stick or D-pad is flicked left / right (menus). */
  flick(): -1 | 0 | 1 {
    if (this.pressed(PAD.left) || (this.stickX < -0.6 && this.prevStickX >= -0.6)) return -1;
    if (this.pressed(PAD.right) || (this.stickX > 0.6 && this.prevStickX <= 0.6)) return 1;
    return 0;
  }

  read(): PilotInput {
    const p = this.pad();
    if (!p) return { push: 0, side: 0, blast: false, reset: false };
    let [x, y] = stick(p.axes[0] ?? 0, p.axes[1] ?? 0);
    // The D-pad works too (digital).
    if (this.button(p, PAD.left)) x = -1;
    if (this.button(p, PAD.right)) x = 1;
    if (this.button(p, PAD.up)) y = -1;
    if (this.button(p, PAD.down)) y = 1;
    return {
      push: clampUnit(-y),
      side: clampUnit(x),
      blast: this.button(p, PAD.a) || this.button(p, PAD.rb) || this.button(p, PAD.rt),
      reset: this.button(p, PAD.y),
    };
  }

  rumble(strength: number, ms: number): void {
    const p = this.pad() as (Gamepad & { vibrationActuator?: { playEffect?: (t: string, o: object) => Promise<unknown> } }) | null;
    const s = Math.max(0, Math.min(1, strength));
    p?.vibrationActuator?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: s, weakMagnitude: Math.min(1, s * 1.3) })?.catch(() => {});
  }

  dispose(): void {}
}
