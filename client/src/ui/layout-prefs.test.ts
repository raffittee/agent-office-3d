import { describe, expect, it } from 'vitest';
import { SIDEBAR_AUTO_COLLAPSE_BELOW, sidebarCollapsedInitially } from './layout-prefs';

describe('the sidebar on a first run (P10-32)', () => {
  it('starts collapsed below 1100 px and open from 1100 px up, when nothing is saved', () => {
    expect(SIDEBAR_AUTO_COLLAPSE_BELOW).toBe(1100);
    for (const w of [320, 700, 1099]) expect(sidebarCollapsedInitially(undefined, w), String(w)).toBe(true);
    for (const w of [1100, 1280, 1920]) expect(sidebarCollapsedInitially(undefined, w), String(w)).toBe(false);
  });

  it('a saved choice always wins, at any width', () => {
    for (const w of [320, 1099, 1100, 2560]) {
      expect(sidebarCollapsedInitially(true, w), `collapsed at ${w}`).toBe(true);
      expect(sidebarCollapsedInitially(false, w), `open at ${w}`).toBe(false);
    }
  });

  it('ignores a saved value that is not a boolean (a hand-edited or old entry)', () => {
    expect(sidebarCollapsedInitially('yes' as unknown as boolean, 800)).toBe(true);
    expect(sidebarCollapsedInitially(null as unknown as boolean, 1400)).toBe(false);
  });
});
