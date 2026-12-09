// Is the owner at the screen? (P10-15) The page being visible and a recent input (pointer or key) say so. When they
// don't, the Boss fades away at its desk and comes back with the owner. The desktop app's system idle time, through
// the preload, is deferred: until then the page's own input is the signal.

/** No input for this long and the owner counts as away. */
export const AWAY_AFTER_MS = 300_000;

export function isPresent(s: { visible: boolean; lastInputAt: number; now: number }): boolean {
  return s.visible && s.now - s.lastInputAt < AWAY_AFTER_MS;
}
