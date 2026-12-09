import { describe, expect, it } from 'vitest';
import { hash32 } from '../../../shared/hash';
import { BLINK_GAP_MAX, BLINK_GAP_MIN, BLINK_LENGTH, BLINK_MAX_STEP, BlinkState, blinkShape } from './blink';

const AWAKE = { reducedMotion: false, asleep: false };
const HZ = 60;

/** Runs a character for `seconds` at `hz` and returns its output per frame. */
function run(b: BlinkState, seconds: number, hz = HZ, opts = AWAKE): number[] {
  const out: number[] = [];
  for (let i = 0; i < Math.round(seconds * hz); i++) out.push(b.step(1 / hz, opts));
  return out;
}

/** The times (s) at which blinks start: the output rises from 0. */
function starts(out: number[], hz = HZ): number[] {
  const t: number[] = [];
  for (let i = 1; i < out.length; i++) if (out[i - 1] === 0 && out[i]! > 0) t.push(i / hz);
  return t;
}

describe('blinkShape', () => {
  it('is open outside a blink, closes fast and opens a little slower, and peaks at 1', () => {
    expect(blinkShape(-0.1)).toBe(0);
    expect(blinkShape(0)).toBe(0);
    expect(blinkShape(BLINK_LENGTH)).toBe(0);
    expect(blinkShape(1)).toBe(0);
    expect(blinkShape(0.06)).toBeCloseTo(1, 6);
    expect(blinkShape(0.03)).toBeCloseTo(0.5, 6);
    expect(blinkShape(0.06 + 0.045)).toBeCloseTo(0.5, 6);
  });
});

describe('BlinkState (P10-28)', () => {
  it('keeps the gap between blinks in 2.5 to 6 s over 10 minutes, for 200 characters (a double blink is the only shorter gap)', () => {
    let singles = 0;
    let doubles = 0;
    for (let i = 0; i < 200; i++) {
      const t = starts(run(new BlinkState(hash32(`agent-${i}`)), 600));
      expect(t.length, `character ${i} blinks`).toBeGreaterThan(80);
      for (let k = 1; k < t.length; k++) {
        const gap = t[k]! - t[k - 1]!;
        if (gap < 1) {
          // a double blink: the second starts 250 ms after the first
          expect(gap, `character ${i} double`).toBeGreaterThan(0.25 - 2 / HZ);
          expect(gap, `character ${i} double`).toBeLessThan(0.25 + 2 / HZ);
          doubles++;
        } else {
          expect(gap, `character ${i} gap ${k}`).toBeGreaterThanOrEqual(BLINK_GAP_MIN - 2 / HZ);
          expect(gap, `character ${i} gap ${k}`).toBeLessThanOrEqual(BLINK_GAP_MAX + 2 / HZ);
          singles++;
        }
      }
    }
    // about 12% of the blinks that start a group are followed by a second one
    expect(doubles / singles).toBeGreaterThan(0.09);
    expect(doubles / singles).toBeLessThan(0.15);
  });

  it('stays in [0, 1], reaches both ends, and a blink lasts about 150 ms', () => {
    const out = run(new BlinkState(7), 60);
    expect(Math.min(...out)).toBe(0);
    expect(Math.max(...out)).toBeGreaterThan(0.95);
    for (const v of out) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
    }
    let run0 = 0;
    for (const v of out) {
      if (v > 0) run0++;
      else if (run0) {
        expect(run0 / HZ, 'frames of one blink').toBeGreaterThan(0.1);
        expect(run0 / HZ).toBeLessThan(0.2 + 0.26); // one blink, or a double blink with its short gap
        run0 = 0;
      }
    }
  });

  it('is deterministic per seed, and two seeds differ', () => {
    expect(run(new BlinkState(1234), 30)).toEqual(run(new BlinkState(1234), 30));
    expect(run(new BlinkState(1), 30)).not.toEqual(run(new BlinkState(2), 30));
    // the first blink is spread across characters, so a crowd does not blink together
    const firsts = Array.from({ length: 50 }, (_, i) => starts(run(new BlinkState(i), 10))[0] ?? 99);
    expect(new Set(firsts.map((f) => f.toFixed(1))).size).toBeGreaterThan(25);
  });

  it('follows its blink at 15 Hz as at 60 Hz (the same schedule, coarser frames)', () => {
    const a = starts(run(new BlinkState(5), 120, 60));
    const b = starts(run(new BlinkState(5), 120, 15), 15);
    expect(b.length).toBeGreaterThan(a.length * 0.8);
    expect(Math.abs(b[0]! - a[0]!)).toBeLessThan(0.1);
  });

  it('gives 0 for the whole run under reduced motion, and 1 asleep (asleep wins)', () => {
    expect(new Set(run(new BlinkState(3), 60, HZ, { reducedMotion: true, asleep: false }))).toEqual(new Set([0]));
    expect(new Set(run(new BlinkState(3), 60, HZ, { reducedMotion: false, asleep: true }))).toEqual(new Set([1]));
    expect(new Set(run(new BlinkState(3), 5, HZ, { reducedMotion: true, asleep: true }))).toEqual(new Set([1]));
  });

  it('wakes with open eyes, then blinks on its own schedule (no burst after a sleep or a reduced-motion spell)', () => {
    const b = new BlinkState(9);
    run(b, 20);
    run(b, 60, HZ, { reducedMotion: false, asleep: true });
    const after = run(b, 30);
    expect(after[0]).toBe(0);
    expect(starts(after).length).toBeLessThanOrEqual(10);
    expect(starts(after).length).toBeGreaterThan(2);
  });

  it('a character off screen for 30 s blinks at most once on its return, not a storm (Review Focus 4)', () => {
    for (let seed = 0; seed < 50; seed++) {
      const b = new BlinkState(seed);
      run(b, 10);
      // off screen: one big step with the whole time away (RigView hands it the time since the last visible frame)
      const back = b.step(30, AWAKE);
      expect(back, `seed ${seed}: eyes open when it comes back`).toBe(0);
      const frames = run(b, 1);
      // within the next second: no more than a single blink (a double counts as one), and the first ~0.3 s are quiet
      const t = starts(frames);
      expect(t.filter((x, k) => k === 0 || x - t[k - 1]! > 0.4).length).toBeLessThanOrEqual(1);
      expect(Math.max(...frames.slice(0, Math.round(0.3 * HZ)))).toBe(0);
    }
    // many big steps in a row never fire blinks either
    const b = new BlinkState(1);
    for (let i = 0; i < 100; i++) expect(b.step(BLINK_MAX_STEP + 1, AWAKE)).toBe(0);
  });

  it('ignores a bad dt (negative, NaN) without throwing or producing a NaN', () => {
    const b = new BlinkState(1);
    for (const dt of [-1, Number.NaN, 0, Infinity]) expect(Number.isFinite(b.step(dt, AWAKE))).toBe(true);
  });
});
