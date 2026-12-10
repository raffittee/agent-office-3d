// QA edge cases for the people polish (P10-28, P10-29, P10-30): odd inputs to the blink and stride helpers, and the
// Boss's saved hair index across the P10-30 table change.
import { describe, expect, it } from 'vitest';
import { bossAppearance, humanModels } from '../core/appearance';
import { BLINK_LENGTH, BlinkState } from './blink';
import { STRIDE_MAX, STRIDE_MIN, StrideTracker, strideScale } from './stride';

const open = { reducedMotion: false, asleep: false };

describe('BlinkState edge cases', () => {
  it('survives NaN, negative, infinite and huge steps without a NaN output', () => {
    const b = new BlinkState(5);
    for (const dt of [NaN, -1, Infinity, 1e9, 0, 0.016]) {
      const v = b.step(dt, open);
      expect(Number.isFinite(v), `dt ${dt}`).toBe(true);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
    }
  });

  it('works for odd seeds (0, negative, fractional, NaN) and stays within 0..1', () => {
    for (const seed of [0, -1, 0.5, NaN, 2 ** 40]) {
      const b = new BlinkState(seed);
      let max = 0;
      for (let i = 0; i < 2000; i++) max = Math.max(max, b.step(1 / 60, open));
      expect(max, `seed ${seed}`).toBeGreaterThan(0.9);
    }
  });

  it('asleep wins over reduced motion (a static closed eye), and waking under reduced motion is open', () => {
    const b = new BlinkState(1);
    expect(b.step(0.016, { reducedMotion: true, asleep: true })).toBe(1);
    expect(b.step(0.016, { reducedMotion: true, asleep: false })).toBe(0);
  });

  it('never has two blinks overlapping: every closed stretch is at most one blink long unless it is a double', () => {
    const b = new BlinkState(77);
    let closedFor = 0;
    let worst = 0;
    for (let i = 0; i < 60 * 600; i++) {
      const v = b.step(1 / 60, open);
      closedFor = v > 0 ? closedFor + 1 / 60 : 0;
      worst = Math.max(worst, closedFor);
    }
    expect(worst).toBeLessThanOrEqual(BLINK_LENGTH + 0.05);
  });
});

describe('StrideTracker edge cases', () => {
  it('a NaN position does not poison the speed for good', () => {
    const t = new StrideTracker();
    t.sample(0, 0, 0.016);
    t.sample(0.05, 0, 0.016);
    t.sample(NaN, 0, 0.016);
    t.sample(0.1, 0, 0.016);
    t.sample(0.15, 0, 0.016);
    expect(Number.isFinite(t.speed())).toBe(true);
    expect(Number.isFinite(t.timeScale(1.5))).toBe(true);
  });

  it('strideScale stays in range for NaN, negative and infinite speeds', () => {
    for (const s of [NaN, -3, Infinity, 0]) {
      const k = strideScale(s, 1.5);
      expect(Number.isFinite(k), `speed ${s}`).toBe(true);
      expect(k).toBeGreaterThanOrEqual(STRIDE_MIN);
      expect(k).toBeLessThanOrEqual(STRIDE_MAX);
    }
  });

  it('a zero or negative character scale falls back to 1 instead of dividing by zero', () => {
    const t = new StrideTracker();
    t.sample(0, 0, 0.016, 0);
    t.sample(0.03, 0, 0.016, -2);
    expect(Number.isFinite(t.timeScale(1.5))).toBe(true);
  });
});

describe('the Boss across the P10-30 hair table change', () => {
  const models = humanModels();
  const look = (hair: number) => ({ body: 'm' as const, skin: 0, hair, hairColor: '#000000', outfit: '#000000', accessory: 0 });

  it('a saved hair 0, 1, 2 or 3 maps to a male model that exists', () => {
    for (const h of [0, 1, 2, 3]) expect(models).toContain(bossAppearance(look(h), models).model);
  });

  it('an old hair 2 (was the bald beard) is now the parted beard; a stale model list falls back instead of throwing', () => {
    expect(bossAppearance(look(2), models).model).toBe('human-m-parted-beard');
    const stale = models.filter((m) => !m.endsWith('-beard'));
    expect(stale.length).toBeGreaterThan(0);
    expect(() => bossAppearance(look(3), stale)).not.toThrow();
    expect(stale).toContain(bossAppearance(look(3), stale).model);
  });

  it('a hand-edited hair (negative, huge, NaN) clamps into the table', () => {
    for (const h of [-5, 99, NaN]) expect(models).toContain(bossAppearance(look(h), models).model);
  });
});
