import type { InputDevice, InputSource, PilotInput } from './types';

export interface KeyboardLayout {
  forward: string[];
  reverse: string[];
  left: string[];
  right: string[];
  blast: string[];
  reset: string[];
}

export const PLAYER_LAYOUTS: readonly KeyboardLayout[] = [
  { forward: ['KeyW'], reverse: ['KeyS'], left: ['KeyA'], right: ['KeyD'], blast: ['Space'], reset: ['KeyR'] },
  { forward: ['ArrowUp'], reverse: ['ArrowDown'], left: ['ArrowLeft'], right: ['ArrowRight'], blast: ['Numpad0'], reset: ['NumpadDecimal'] },
  { forward: ['KeyI'], reverse: ['KeyK'], left: ['KeyJ'], right: ['KeyL'], blast: ['KeyU'], reset: ['KeyO'] },
  { forward: ['KeyT'], reverse: ['KeyG'], left: ['KeyF'], right: ['KeyH'], blast: ['KeyY'], reset: ['KeyB'] },
];

/** What each layout's keys are called on screen. */
export const LAYOUT_LABELS = [
  { push: 'W A S D', blast: 'Space', reset: 'R', join: 'W' },
  { push: '↑ ← ↓ →', blast: 'Num 0', reset: 'Num .', join: '↑' },
  { push: 'I J K L', blast: 'U', reset: 'O', join: 'I' },
  { push: 'T F G H', blast: 'Y', reset: 'B', join: 'T' },
] as const;

export type KeyAction = 'forward' | 'reverse' | 'left' | 'right' | 'blast' | 'reset';

/** Which layout a key belongs to (0..3) and what it does there, or null. */
export function keyInfo(code: string): { layout: number; action: KeyAction } | null {
  for (let i = 0; i < PLAYER_LAYOUTS.length; i++) {
    const l = PLAYER_LAYOUTS[i];
    for (const action of ['forward', 'reverse', 'left', 'right', 'blast', 'reset'] as const) {
      if (l[action].includes(code)) return { layout: i, action };
    }
  }
  return null;
}

const codesFor = (layout: KeyboardLayout) => [
  ...layout.forward, ...layout.reverse, ...layout.left, ...layout.right, ...layout.blast, ...layout.reset,
];

export function playerSeatForKey(code: string): number | null {
  const seat = PLAYER_LAYOUTS.findIndex((layout) => codesFor(layout).includes(code));
  return seat > 0 ? seat : null;
}

/** Keyboard implementation of InputSource. Tracks held keys by physical code. */
export class KeyboardInput implements InputSource {
  readonly device: InputDevice = 'keyboard';
  readonly id: string;
  readonly keys: { push: string; blast: string; reset: string };
  /** Game controls always suppress browser scrolling and focused-button activation. */
  captureGameKeys = true;
  private readonly held = new Set<string>();
  /** keys pressed since the last read, so a tap shorter than a frame still registers */
  private readonly tapped = new Set<string>();
  private readonly gameKeys: Set<string>;
  private readonly target: Window;
  private readonly layout: KeyboardLayout;

  constructor(target: Window = window, layout: KeyboardLayout = PLAYER_LAYOUTS[0]) {
    this.target = target;
    this.layout = layout;
    const index = Math.max(0, PLAYER_LAYOUTS.indexOf(layout));
    this.id = `kb${index}`;
    const { push, blast, reset } = LAYOUT_LABELS[index];
    this.keys = { push, blast, reset };
    this.gameKeys = new Set(codesFor(layout));
    target.addEventListener('keydown', this.onKeyDown);
    target.addEventListener('keyup', this.onKeyUp);
    target.addEventListener('blur', this.clear);
  }

  read(): PilotInput {
    const any = (codes: string[]) => codes.some((c) => this.held.has(c));
    const tap = (codes: string[]) => codes.some((c) => this.held.has(c) || this.tapped.has(c));
    const input = {
      push: (any(this.layout.forward) ? 1 : 0) - (any(this.layout.reverse) ? 1 : 0),
      side: (any(this.layout.right) ? 1 : 0) - (any(this.layout.left) ? 1 : 0),
      blast: tap(this.layout.blast),
      reset: tap(this.layout.reset),
    };
    this.tapped.clear();
    return input;
  }

  dispose(): void {
    this.target.removeEventListener('keydown', this.onKeyDown);
    this.target.removeEventListener('keyup', this.onKeyUp);
    this.target.removeEventListener('blur', this.clear);
    this.clear();
  }

  readonly clear = () => {
    this.held.clear();
    this.tapped.clear();
  };

  /** Discard background key history but keep the key that joined this seat. */
  join(code: string): void {
    this.clear();
    this.held.add(code);
    this.tapped.add(code);
  }

  private readonly onKeyDown = (e: KeyboardEvent) => {
    if (!this.gameKeys.has(e.code)) return;
    if (this.captureGameKeys) e.preventDefault();
    if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
    this.held.add(e.code);
    this.tapped.add(e.code);
  };

  private readonly onKeyUp = (e: KeyboardEvent) => {
    if (!this.gameKeys.has(e.code)) return;
    if (this.captureGameKeys) e.preventDefault();
    this.held.delete(e.code);
  };
}
