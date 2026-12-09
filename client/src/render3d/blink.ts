// Blinking (P10-28): the eye-closed amount of one person, 0 (open) to 1 (closed). Pure (no three), stateful per character:
// a blink every 2.5 to 6 s from the character's own seeded stream, about 150 ms long (a fast close, a slightly slower
// open), and now and then a second one right after. The renderer feeds `step` the time since the character was last on
// screen and mixes the eye mask toward the skin colour by the result (render3d/rig.ts, `_BLINK`).
import { hash32, mulberry32 } from '../../../shared/hash';

/** Seconds between the starts of two blinks. */
export const BLINK_GAP_MIN = 2.5;
export const BLINK_GAP_MAX = 6;
/** A blink: the lids close in CLOSE seconds and open in OPEN seconds. */
export const BLINK_CLOSE = 0.06;
export const BLINK_OPEN = 0.09;
export const BLINK_LENGTH = BLINK_CLOSE + BLINK_OPEN;
/** One blink in this many is followed by a second, this long after the first one started. */
export const DOUBLE_BLINK_CHANCE = 0.12;
export const DOUBLE_BLINK_AFTER = 0.25;
/** A step longer than this is a gap in the animation (off screen, asleep, reduced motion), not a slow frame. */
export const BLINK_MAX_STEP = 0.5;

const smooth = (x: number): number => x * x * (3 - 2 * x);

/** The lid's closed amount `t` seconds after a blink started (0 outside the blink). */
export function blinkShape(t: number): number {
  if (t <= 0 || t >= BLINK_LENGTH) return 0;
  return t < BLINK_CLOSE ? smooth(t / BLINK_CLOSE) : smooth(1 - (t - BLINK_CLOSE) / BLINK_OPEN);
}

export class BlinkState {
  private readonly rand: () => number;
  private clock = 0;
  /** When the next blink starts, when the current one started, and when a queued second one starts (clock seconds). */
  private next: number;
  private started = -Infinity;
  private queued = Infinity;
  /** Was the last step a gap (asleep or reduced motion)? The next real step starts afresh. */
  private quiet = false;

  constructor(seed: number) {
    this.rand = mulberry32(hash32(`blink:${seed >>> 0}`));
    // the first blink lands anywhere in the first gap, so a room full of people doesn't blink together
    this.next = BLINK_GAP_MIN * 0.1 + this.rand() * (BLINK_GAP_MAX - BLINK_GAP_MIN * 0.1);
  }

  private gap(): number {
    return BLINK_GAP_MIN + this.rand() * (BLINK_GAP_MAX - BLINK_GAP_MIN);
  }

  /** Forgets any blink in progress and waits a fresh gap (after a pause in the animation: never a burst of catch-up blinks). */
  private restart(): void {
    this.started = -Infinity;
    this.queued = Infinity;
    this.next = this.clock + 0.3 + this.rand() * (BLINK_GAP_MAX - 0.3);
  }

  private begin(at: number, allowDouble: boolean): void {
    this.started = at;
    if (allowDouble && this.rand() < DOUBLE_BLINK_CHANCE) {
      this.queued = at + DOUBLE_BLINK_AFTER;
      this.next = this.queued + this.gap();
    } else {
      this.queued = Infinity;
      this.next = at + this.gap();
    }
  }

  /** `dt` in seconds since the last step. Returns 0 (open) to 1 (closed). Asleep: closed. Reduced motion: open. */
  step(dt: number, opts: { reducedMotion: boolean; asleep: boolean }): number {
    if (opts.asleep || opts.reducedMotion) {
      this.quiet = true;
      return opts.asleep ? 1 : 0;
    }
    if (this.quiet || !(dt >= 0) || dt > BLINK_MAX_STEP) {
      this.clock += Number.isFinite(dt) && dt > 0 ? dt : 0;
      this.quiet = false;
      this.restart();
      return 0;
    }
    this.clock += dt;
    if (this.clock >= this.queued) {
      this.begin(this.queued, false);
    } else if (this.clock >= this.next && this.clock - this.started >= BLINK_LENGTH) {
      this.begin(this.next, true);
    }
    return blinkShape(this.clock - this.started);
  }
}
