// The keyboard input router (P10-26): one place that decides what a key press does. `routeKey` is a pure decision
// (key + context → action); `ui/index.ts` owns the one DOM listener and carries the action out.
//
// Layers, top first: dialog > anchored card > walk mode > ambient mode > selection > camera. Escape closes exactly one layer per
// press, in that order. Every other key is ignored while the user types in a field, holds Ctrl/Meta/Alt, or has a
// modal dialog open (AC7: those keys belong to the top layer). Letters match case-insensitively (Caps Lock, Shift).

export interface KeyCtx {
  /** Focus is in a text field (INPUT, SELECT, TEXTAREA or contenteditable). */
  typing: boolean;
  /** Ctrl, Meta or Alt is held. */
  modifier: boolean;
  dialogOpen: boolean;
  cardOpen: boolean;
  walkMode: boolean;
  /** Ambient mode (P10-11): the chrome is hidden. */
  ambient: boolean;
  selection: boolean;
}

export type KeyAction =
  | { do: 'close-dialog' }
  | { do: 'close-card' }
  | { do: 'exit-walk' }
  | { do: 'exit-ambient' }
  | { do: 'deselect' }
  | { do: 'camera-escape' }
  | { do: 'focus-search' }
  | { do: 'help' }
  | { do: 'settings' }
  | { do: 'toggle-names' }
  | { do: 'cycle-bubbles' }
  | { do: 'next-waiting' }
  | { do: 'toggle-sidebar' }
  | { do: 'toggle-walk' }
  | { do: 'toggle-ambient' }
  | { do: 'camera'; key: string }
  | { do: 'none' };

const NONE: KeyAction = { do: 'none' };

/** Shortcut keys, matched after letters are lowercased. */
const SHORTCUTS: Record<string, KeyAction> = {
  '/': { do: 'focus-search' },
  '?': { do: 'help' },
  ',': { do: 'settings' },
  n: { do: 'toggle-names' },
  b: { do: 'cycle-bubbles' },
  j: { do: 'next-waiting' },
  l: { do: 'toggle-sidebar' },
  g: { do: 'toggle-walk' },
  h: { do: 'toggle-ambient' },
};

/** The camera's keys (see `cameraKey` in render3d/camera.ts). */
const CAMERA_KEYS = new Set(['w', 'a', 's', 'd', 'q', 'e', 'f', '+', '=', '-', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']);

export function routeKey(key: string, ctx: KeyCtx): KeyAction {
  if (key === 'Escape') {
    if (ctx.dialogOpen) return { do: 'close-dialog' };
    if (ctx.cardOpen) return { do: 'close-card' };
    if (ctx.walkMode) return { do: 'exit-walk' };
    if (ctx.ambient) return { do: 'exit-ambient' };
    if (ctx.selection) return { do: 'deselect' };
    return { do: 'camera-escape' };
  }
  if (ctx.typing || ctx.modifier || ctx.dialogOpen) return NONE;
  // only single characters are lowercased: 'ArrowLeft' and friends keep their case
  const k = key.length === 1 ? key.toLowerCase() : key;
  const shortcut = SHORTCUTS[k];
  if (shortcut) return shortcut;
  if (CAMERA_KEYS.has(k)) return { do: 'camera', key: k };
  return NONE;
}

/** Does a key press on this element type text (so shortcuts must stay out of it)? */
export function isTypingTarget(el: Element | null): boolean {
  if (!el) return false;
  const tag = el.tagName;
  return tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || !!(el as HTMLElement).isContentEditable;
}

/**
 * The next agent that needs you: the first `waiting` agent after `current` in `order` (the sidebar's order), wrapping
 * around; the first waiting one when `current` isn't in the list. null when nobody is waiting.
 */
export function nextWaiting(order: readonly { id: string; status: string }[], current: string | null): string | null {
  const start = current === null ? -1 : order.findIndex((a) => a.id === current);
  for (let i = 1; i <= order.length; i++) {
    const a = order[(start + i + order.length) % order.length]!;
    if (a.status === 'waiting') return a.id;
  }
  return null;
}
