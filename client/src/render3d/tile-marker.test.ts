import { describe, expect, it } from 'vitest';
import { MARKER_MS, markerLook } from './tile-marker';

describe('markerLook', () => {
  it('fades from visible to gone over 1.5 s', () => {
    expect(markerLook(0, false).opacity).toBeGreaterThan(0.8);
    expect(markerLook(MARKER_MS / 2, false).opacity).toBeLessThan(markerLook(0, false).opacity);
    expect(markerLook(MARKER_MS, false).opacity).toBe(0);
    expect(markerLook(-5, false).opacity).toBe(0);
  });
  it('pops in unless motion is reduced', () => {
    expect(markerLook(0, false).scale).toBeLessThan(1);
    expect(markerLook(0, true).scale).toBe(1);
    expect(markerLook(400, false).scale).toBe(1);
  });
});
