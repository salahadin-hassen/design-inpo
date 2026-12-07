import { SEAT_COUNT, type InputSource } from './types';

/**
 * Who sits where. Each seat is a critter, so choosing a seat is choosing your
 * character. Pure bookkeeping (no DOM), so join, leave and seat-swapping rules
 * are unit-tested.
 */
export class Lobby {
  readonly seats: (InputSource | null)[] = Array.from({ length: SEAT_COUNT }, () => null);

  get count(): number {
    return this.seats.filter(Boolean).length;
  }

  seatOf(src: InputSource): number {
    return this.seats.indexOf(src);
  }

  /** Seat a player: their preferred seat if free, else the lowest free one. Null when full. */
  join(src: InputSource, preferred = 0): number | null {
    const at = this.seatOf(src);
    if (at >= 0) return at;
    const order = [preferred, ...Array.from({ length: SEAT_COUNT }, (_, i) => i).filter((i) => i !== preferred)];
    const seat = order.find((i) => i >= 0 && i < SEAT_COUNT && !this.seats[i]);
    if (seat === undefined) return null;
    this.seats[seat] = src;
    return seat;
  }

  /** Put `incoming` in `outgoing`'s seat (a gamepad taking over an untouched keyboard). */
  replace(outgoing: InputSource, incoming: InputSource): number | null {
    const at = this.seatOf(outgoing);
    if (at < 0 || this.seatOf(incoming) >= 0) return null;
    this.seats[at] = incoming;
    return at;
  }

  leave(src: InputSource): boolean {
    const at = this.seatOf(src);
    if (at < 0) return false;
    this.seats[at] = null;
    return true;
  }

  /** Move to the next free seat to the left (-1) or right (+1), wrapping. Returns the seat. */
  move(src: InputSource, dir: -1 | 1): number {
    const at = this.seatOf(src);
    if (at < 0) return at;
    for (let k = 1; k < SEAT_COUNT; k++) {
      const next = (at + dir * k + SEAT_COUNT * 4) % SEAT_COUNT;
      if (!this.seats[next]) {
        this.seats[at] = null;
        this.seats[next] = src;
        return next;
      }
    }
    return at;
  }
}
