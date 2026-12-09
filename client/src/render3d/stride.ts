// Stride matching (P10-29): the walk and run clips play at the speed the character really moves, so feet don't skate
// and a fast walker's legs go faster. Pure (no three): the ground speed comes from the character's position deltas, with
// a guard against teleports (a character placed on a tile, an elevator ride) and a short exponential filter.
import { RUN_SPEED } from '../core/constants';
import { UNIT_M } from './units';

/** The clip's time scale stays in this range, so a stalled or sprinting character never freezes or blurs its legs. */
export const STRIDE_MIN = 0.6;
export const STRIDE_MAX = 2.0;

/** Time constant (s) of the speed filter: short enough to follow a start or a stop, long enough to hide frame jitter. */
const TAU = 0.12;
/** A step longer than this many times the run speed (the sim never moves faster) is a teleport, not walking. */
const TELEPORT_K = 3;
const MAX_SPEED = RUN_SPEED * UNIT_M;

/** The time scale for a clip that covers `nominal` m/s when the character moves at `speed` m/s (1 without a nominal). */
export function strideScale(speed: number, nominal: number): number {
  if (!(nominal > 0)) return 1;
  // a non-finite speed (NaN, ±Infinity) says nothing about walking: play the clip at its own pace
  if (!Number.isFinite(speed)) return 1;
  return Math.min(STRIDE_MAX, Math.max(STRIDE_MIN, speed / nominal));
}

export class StrideTracker {
  private x = 0;
  private y = 0;
  private known = false;
  private v = 0;
  private fresh = true;
  private k = 1;

  /**
   * Feed the character's world position (office metres) every update; `elapsed` is the real seconds since the last
   * call and `scale` the character's size relative to its profile (a subagent is smaller, so its stride is shorter).
   */
  sample(x: number, y: number, elapsed: number, scale = 1): void {
    this.k = scale > 0 ? scale : 1;
    if (!(elapsed > 0)) return;
    // a non-finite position must not become the remembered position (it would poison the speed for good)
    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      this.reset();
      return;
    }
    if (!this.known) {
      this.x = x;
      this.y = y;
      this.known = true;
      return;
    }
    const step = Math.hypot(x - this.x, y - this.y);
    this.x = x;
    this.y = y;
    if (step > TELEPORT_K * MAX_SPEED * elapsed) {
      // a teleport: this sample says nothing about walking
      this.v = 0;
      this.fresh = true;
      return;
    }
    const raw = step / elapsed;
    if (this.fresh) {
      this.v = raw;
      this.fresh = false;
    } else this.v += (raw - this.v) * (1 - Math.exp(-elapsed / TAU));
  }

  /** Forget the last position and the speed: after a teleport, or while the character isn't drawn. */
  reset(): void {
    this.known = false;
    this.fresh = true;
    this.v = 0;
  }

  /** The smoothed ground speed, in m/s (0 until two good samples). */
  speed(): number {
    return this.v;
  }

  /** The clip time scale for a clip that covers `nominal` m/s at the profile's scale, at this character's own scale. */
  timeScale(nominal: number): number {
    return strideScale(this.v, nominal * this.k);
  }
}
