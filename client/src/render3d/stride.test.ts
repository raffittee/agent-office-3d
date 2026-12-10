import { describe, expect, it } from 'vitest';
import { RUN_SPEED } from '../core/constants';
import { STRIDE_MAX, STRIDE_MIN, StrideTracker, strideScale } from './stride';
import { UNIT_M } from './units';

describe('strideScale (P10-29)', () => {
  it('is the ratio of the real speed to the clip speed, clamped both ways', () => {
    expect(strideScale(1.6, 1.6)).toBeCloseTo(1, 6);
    expect(strideScale(2.0, 1.6)).toBeCloseTo(1.25, 6);
    expect(strideScale(0, 1.6)).toBe(STRIDE_MIN);
    expect(strideScale(0.2, 1.6)).toBe(STRIDE_MIN);
    expect(strideScale(10, 1.6)).toBe(STRIDE_MAX);
  });
  it('is 1 when the clip has no nominal speed', () => {
    expect(strideScale(3, 0)).toBe(1);
    expect(strideScale(3, -1)).toBe(1);
    expect(strideScale(3, Number.NaN)).toBe(1);
  });
});

/** Walks `seconds` at `v` m/s along x, fed at `hz`; returns the tracker. */
function walk(t: StrideTracker, v: number, seconds: number, hz: number, x0 = 0): number {
  const dt = 1 / hz;
  let x = x0;
  for (let i = 0; i < Math.round(seconds * hz); i++) {
    x += v * dt;
    t.sample(x, 3, dt, 1);
  }
  return x;
}

describe('StrideTracker', () => {
  it('reports a steady 1.6 m/s walk at 60 Hz and at 15 Hz', () => {
    for (const hz of [60, 15]) {
      const t = new StrideTracker();
      t.sample(0, 3, 1 / hz, 1);
      walk(t, 1.6, 2, hz);
      expect(t.speed(), `${hz} Hz`).toBeCloseTo(1.6, 3);
      expect(t.timeScale(1.6)).toBeCloseTo(1, 3);
    }
  });

  it('knows nothing until it has a position and a step', () => {
    const t = new StrideTracker();
    expect(t.speed()).toBe(0);
    t.sample(5, 5, 1 / 60, 1);
    expect(t.speed()).toBe(0);
  });

  it('ignores a 5 m jump (a teleport) and picks up the walk after it', () => {
    const t = new StrideTracker();
    t.sample(0, 3, 1 / 60, 1);
    const x = walk(t, 1.6, 1, 60);
    t.sample(x + 5, 3, 1 / 60, 1);
    expect(t.speed(), 'the jump is not a speed').toBeLessThan(1.7);
    expect(t.speed()).toBe(0);
    walk(t, 1.6, 1, 60, x + 5);
    expect(t.speed()).toBeCloseTo(1.6, 3);
  });

  it('never reads a huge ground speed from a jump, at any frame rate (an elevator exit)', () => {
    for (const hz of [60, 15, 4]) {
      const t = new StrideTracker();
      t.sample(0, 0, 1 / hz, 1);
      t.sample(0.05, 0, 1 / hz, 1);
      let max = 0;
      for (let i = 0; i < 10; i++) {
        t.sample(30 + i * 0.001, 12, 1 / hz, 1);
        max = Math.max(max, t.speed());
      }
      expect(max, `${hz} Hz`).toBeLessThan(RUN_SPEED * UNIT_M * 3);
      expect(t.timeScale(1.6)).toBeLessThanOrEqual(STRIDE_MAX);
    }
  });

  it('reset() forgets the last position, so the first sample after a placement is not a step', () => {
    const t = new StrideTracker();
    t.sample(0, 0, 1 / 60, 1);
    walk(t, 1.6, 1, 60);
    t.reset();
    expect(t.speed()).toBe(0);
    t.sample(40, 40, 1 / 60, 1);
    expect(t.speed()).toBe(0);
    walk(t, 1.6, 0.5, 60, 40);
    expect(t.speed()).toBeCloseTo(1.6, 3);
  });

  it('a subagent (0.86 scale) walking at the same ground speed gets a faster clip (a shorter stride, Review Focus 2)', () => {
    const t = new StrideTracker();
    t.sample(0, 0, 1 / 60, 0.86);
    let x = 0;
    for (let i = 0; i < 120; i++) {
      x += 1.6 / 60;
      t.sample(x, 0, 1 / 60, 0.86);
    }
    expect(t.timeScale(1.6)).toBeCloseTo(1 / 0.86, 3);
  });

  it('follows a stop within a fraction of a second', () => {
    const t = new StrideTracker();
    t.sample(0, 0, 1 / 60, 1);
    const x = walk(t, 1.6, 1, 60);
    for (let i = 0; i < 30; i++) t.sample(x, 0, 1 / 60, 1);
    expect(t.speed()).toBeLessThan(0.15);
  });
});
