// Is the owner at the screen? (P10-15, DOM side) The page being visible and a recent input say so; `isPresent`
// (core/boss/presence.ts) is the rule. Coming back to the tab counts as input. Deliberate input (a key or a click) also
// tells `onInput`, which keeps walk mode from handing the Boss back while the player is still at it.
import { isPresent } from '../core/boss/presence';

export interface PresenceTracker {
  present(now?: number): boolean;
  /** A moment in epoch ms for tests and the live check: pretend the last input was then. */
  setLastInput(at: number): void;
  stop(): void;
}

export function trackPresence(onInput: () => void = () => {}, doc: Document = document): PresenceTracker {
  let lastInputAt = Date.now();
  const touch = () => void (lastInputAt = Date.now());
  const deliberate = () => {
    touch();
    onInput();
  };
  const onVisibility = () => {
    if (!doc.hidden) touch();
  };
  doc.addEventListener('visibilitychange', onVisibility);
  doc.addEventListener('pointermove', touch, { passive: true });
  doc.addEventListener('pointerdown', deliberate, { passive: true });
  doc.addEventListener('keydown', deliberate, { passive: true });
  doc.addEventListener('wheel', touch, { passive: true });
  return {
    present: (now = Date.now()) => isPresent({ visible: !doc.hidden, lastInputAt, now }),
    setLastInput: (at) => void (lastInputAt = at),
    stop() {
      doc.removeEventListener('visibilitychange', onVisibility);
      doc.removeEventListener('pointermove', touch);
      doc.removeEventListener('pointerdown', deliberate);
      doc.removeEventListener('keydown', deliberate);
      doc.removeEventListener('wheel', touch);
    },
  };
}
