import { describe, expect, it } from 'vitest';
import { AWAY_AFTER_MS, isPresent } from './presence';

describe('isPresent', () => {
  const now = 1_000_000;
  it('a hidden page is away, however recent the input', () => {
    expect(isPresent({ visible: false, lastInputAt: now, now })).toBe(false);
  });
  it('an old last input is away', () => {
    expect(isPresent({ visible: true, lastInputAt: now - AWAY_AFTER_MS, now })).toBe(false);
    expect(isPresent({ visible: true, lastInputAt: now - AWAY_AFTER_MS - 1, now })).toBe(false);
  });
  it('visible with a recent input is present', () => {
    expect(isPresent({ visible: true, lastInputAt: now - AWAY_AFTER_MS + 1, now })).toBe(true);
    expect(isPresent({ visible: true, lastInputAt: now, now })).toBe(true);
  });
});
