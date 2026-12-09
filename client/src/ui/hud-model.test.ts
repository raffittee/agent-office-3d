// The HUD chips and the reconnecting rule (P10-11).
import { describe, expect, it } from 'vitest';
import { hudModel, showReconnecting } from './hud-model';

const base = { walking: false, waitingCount: 0, ambient: false, boss: true };

describe('hudModel', () => {
  it('has Walk, Next and Ambient in that order, with their keys', () => {
    const chips = hudModel(base);
    expect(chips.map((c) => [c.id, c.key])).toEqual([['walk', 'G'], ['next', 'J'], ['ambient', 'H']]);
  });

  it('hides the Walk chip when the Boss is off or has no desk', () => {
    expect(hudModel({ ...base, boss: false }).map((c) => c.id)).toEqual(['next', 'ambient']);
  });

  it('the Walk and Ambient chips are toggles that follow their state', () => {
    const chips = hudModel({ ...base, walking: true, ambient: true });
    expect(chips.find((c) => c.id === 'walk')!.pressed).toBe(true);
    expect(chips.find((c) => c.id === 'ambient')!.pressed).toBe(true);
    expect(hudModel(base).find((c) => c.id === 'walk')!.pressed).toBe(false);
    expect(hudModel(base).find((c) => c.id === 'next')!.pressed).toBeUndefined();
  });

  it('the Next chip takes the alert hue only when somebody is waiting, and shows how many', () => {
    const none = hudModel(base).find((c) => c.id === 'next')!;
    expect(none.alert).toBe(false);
    expect(none.count).toBeUndefined();
    const some = hudModel({ ...base, waitingCount: 3 }).find((c) => c.id === 'next')!;
    expect(some.alert).toBe(true);
    expect(some.count).toBe(3);
    // no other chip ever uses the reserved hue
    expect(hudModel({ ...base, waitingCount: 3, walking: true, ambient: true }).filter((c) => c.alert).map((c) => c.id)).toEqual(['next']);
  });
});

describe('showReconnecting', () => {
  it('shows while the stream is down, not during the first connection', () => {
    expect(showReconnecting('connecting', false)).toBe(false);
    expect(showReconnecting('open', true)).toBe(false);
    expect(showReconnecting('mock', false)).toBe(false);
    expect(showReconnecting('closed', false)).toBe(true);
    expect(showReconnecting('closed', true)).toBe(true);
    expect(showReconnecting('connecting', true)).toBe(true);
  });
});
