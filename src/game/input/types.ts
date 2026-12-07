/**
 * Source-independent input for ONE crew member. Keyboard, gamepad, touch, a
 * replay, an AI helper or a networked player all produce this same shape; the
 * simulation never knows where an input came from.
 *
 * Directions are relative to the raft, not the screen: `push` +1 shoves the
 * crew member's corner toward the bow, `side` +1 shoves it to starboard
 * (the raft's right). Where on the raft the push happens is what turns it.
 */
export interface PilotInput {
  /** -1 (shove toward the stern) .. 1 (shove toward the bow) */
  push: number;
  /** -1 (shove to port / left) .. 1 (shove to starboard / right) */
  side: number;
  /** held state: hold to build pressure, release to blast */
  blast: boolean;
  /** held state: the simulation detects the press edge */
  reset: boolean;
}

export const NEUTRAL_INPUT: Readonly<PilotInput> = Object.freeze({
  push: 0,
  side: 0,
  blast: false,
  reset: false,
});

export type InputDevice = 'keyboard' | 'gamepad';

export interface InputSource {
  read(): PilotInput;
  dispose(): void;
  readonly device: InputDevice;
  /** stable id, e.g. "kb0" or "pad1" */
  readonly id: string;
  /** controls to show players: push, blast and reset */
  readonly keys: { push: string; blast: string; reset: string };
  /** buzz the controller, if it can (0..1 strength) */
  rumble?(strength: number, ms: number): void;
}

export const SEAT_COUNT = 4;

/**
 * Everything the simulation consumes each fixed step: one entry per seat
 * (`null` = no human in that seat). With `helpers` on, empty seats are crewed
 * by AI helpers that follow the humans' lead; otherwise they are passengers.
 */
export interface CrewCommand {
  seats: ReadonlyArray<PilotInput | null>;
  helpers: boolean;
}

export const clampUnit = (v: number) => Math.max(-1, Math.min(1, Number.isFinite(v) ? v : 0));

/** Clamp an untrusted input into range. */
export function sanitize(p: PilotInput): PilotInput {
  return { push: clampUnit(p.push), side: clampUnit(p.side), blast: !!p.blast, reset: !!p.reset };
}

/** Crew command with only the given seats occupied by humans. */
export function crew(seats: ReadonlyArray<PilotInput | null>, helpers = false): CrewCommand {
  const padded: (PilotInput | null)[] = [];
  for (let i = 0; i < SEAT_COUNT; i++) padded.push(seats[i] ?? null);
  return { seats: padded, helpers };
}

/** The "orders" AI helpers follow: the average intent of every human aboard. */
export function humanOrders(seats: ReadonlyArray<PilotInput | null>): PilotInput {
  let n = 0;
  let push = 0;
  let side = 0;
  let blast = false;
  for (const s of seats) {
    if (!s) continue;
    n++;
    push += clampUnit(s.push);
    side += clampUnit(s.side);
    blast ||= !!s.blast;
  }
  if (n === 0) return { ...NEUTRAL_INPUT };
  return { push: push / n, side: side / n, blast, reset: false };
}

export const anyReset = (seats: ReadonlyArray<PilotInput | null>) => seats.some((s) => !!s?.reset);
