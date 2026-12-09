import { describe, expect, it } from 'vitest';
import { Arbiter, WALK_IDLE_MS } from './arbiter';

describe('Arbiter', () => {
  it('starts with the director', () => {
    expect(new Arbiter().control).toBe('director');
  });

  it('walk mode times out after 60 s without input and hands back to the director', () => {
    const a = new Arbiter();
    a.enterWalk(1_000);
    expect(a.control).toBe('player');
    expect(a.tick(1_000 + WALK_IDLE_MS - 1)).toBeNull();
    expect(a.control).toBe('player');
    expect(a.tick(1_000 + WALK_IDLE_MS)).toBe('timeout');
    expect(a.control).toBe('director');
    // once handed back there is nothing more to time out
    expect(a.tick(1_000 + 10 * WALK_IDLE_MS)).toBeNull();
  });

  it('player input refreshes the idle clock', () => {
    const a = new Arbiter();
    a.enterWalk(0);
    a.onPlayerInput(50_000);
    expect(a.tick(100_000)).toBeNull();
    expect(a.tick(110_000)).toBe('timeout');
  });

  it('exitWalk (Esc) returns to the director without a timeout', () => {
    const a = new Arbiter();
    a.enterWalk(0);
    a.exitWalk();
    expect(a.control).toBe('director');
    expect(a.tick(10 * WALK_IDLE_MS)).toBeNull();
  });

  it('the director never times out', () => {
    expect(new Arbiter().tick(Number.MAX_SAFE_INTEGER)).toBeNull();
  });
});
