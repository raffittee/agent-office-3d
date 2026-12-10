// The anchored request card (P10-24, design R5), pure: which request is anchored next to an agent, when it goes stale,
// and where the card sits on screen. The DOM side is `createAnchoredCard` in ui/requests.ts; ui/index.ts wires both.
//
// Rules:
// - one anchored card at a time: a pick on another agent swaps it;
// - stale = the agent's pending request id changed or is gone (answered here, in another tab or in the terminal:
//   'resolved'), or the agent left the office ('gone'); the card closes within that snapshot (AC6);
// - nothing here acts on a request: only the card's own buttons do (AC5).

export interface AnchorState {
  agentId: string;
  requestId: string;
}

export type AnchorEvent =
  | { kind: 'pick'; agentId: string; requestId: string }
  /**
   * `pending`: agentId → its pending request id, for every agent waiting on a request. `present` (optional): the ids
   * of the agents in the office, so a request that was answered ('resolved') can be told from an agent that left
   * ('gone'); without it, an agent missing from `pending` counts as gone.
   */
  | { kind: 'snapshot'; pending: ReadonlyMap<string, string>; present?: ReadonlySet<string> }
  | { kind: 'close' };

export type CloseReason = 'resolved' | 'gone' | 'user' | 'swapped';

export function nextAnchor(cur: AnchorState | null, ev: AnchorEvent): { state: AnchorState | null; closedBecause?: CloseReason } {
  switch (ev.kind) {
    case 'pick':
      if (cur && cur.agentId === ev.agentId && cur.requestId === ev.requestId) return { state: cur };
      return cur ? { state: { agentId: ev.agentId, requestId: ev.requestId }, closedBecause: 'swapped' } : { state: { agentId: ev.agentId, requestId: ev.requestId } };
    case 'close':
      return cur ? { state: null, closedBecause: 'user' } : { state: null };
    case 'snapshot': {
      if (!cur) return { state: null };
      const id = ev.pending.get(cur.agentId);
      if (id === cur.requestId) return { state: cur };
      if (id !== undefined) return { state: null, closedBecause: 'resolved' };
      return { state: null, closedBecause: ev.present?.has(cur.agentId) ? 'resolved' : 'gone' };
    }
  }
}

export type Pin = 'none' | 'top' | 'bottom' | 'left' | 'right';

/** Space between the head and the card, and between the card and the free area's edges (CSS px). */
const GAP = 24;
const MARGIN = 8;
/**
 * How far above the head the card's top may start (CSS px). The agent's "needs you" bubble and name sit above the
 * head, so the card hangs from about head height instead of centring on it, and never covers them.
 */
const ABOVE = 16;

/**
 * Where the card goes (its top-left corner, viewport px), given the agent's head on screen, the card's size and the
 * view with the panels' insets.
 * - The head inside the free area (the view minus the insets): the card sits beside it, on the right, or on the left
 *   when the right has no room, its top at about head height (the bubble above the head stays visible), clamped to
 *   the free area.
 * - The head off screen, or under a panel: the card pins to the edge the head is past by the most (`pinned`).
 * `arrowAngle` (radians, screen axes: 0 = right, π/2 = down) points from the card's centre to the head.
 */
export function placeCard(
  head: { x: number; y: number; onScreen: boolean },
  card: { w: number; h: number },
  view: { w: number; h: number; insets: { top: number; left: number; right: number; bottom: number } },
): { x: number; y: number; pinned: Pin; arrowAngle: number } {
  const L = view.insets.left + MARGIN;
  const T = view.insets.top + MARGIN;
  const R = view.w - view.insets.right - MARGIN;
  const B = view.h - view.insets.bottom - MARGIN;
  // a card bigger than the free area keeps its top-left corner in it
  const clampX = (x: number) => Math.max(L, Math.min(R - card.w, x));
  const clampY = (y: number) => Math.max(T, Math.min(B - card.h, y));
  let x: number;
  let y: number;
  let pinned: Pin = 'none';
  const inArea = head.x >= L && head.x <= R && head.y >= T && head.y <= B;
  if (head.onScreen && inArea) {
    const right = head.x + GAP;
    const left = head.x - GAP - card.w;
    x = clampX(right + card.w <= R || left < L ? right : left);
    y = clampY(head.y - ABOVE);
  } else {
    // how far past each edge the head is (negative inside: then the nearest edge wins)
    const past: [Exclude<Pin, 'none'>, number][] = [
      ['left', L - head.x],
      ['right', head.x - R],
      ['top', T - head.y],
      ['bottom', head.y - B],
    ];
    pinned = past.reduce((a, b) => (b[1] > a[1] ? b : a))[0];
    if (pinned === 'left' || pinned === 'right') {
      x = pinned === 'left' ? L : clampX(R - card.w);
      y = clampY(head.y - card.h / 2);
    } else {
      x = clampX(head.x - card.w / 2);
      y = pinned === 'top' ? T : clampY(B - card.h);
    }
  }
  return { x, y, pinned, arrowAngle: Math.atan2(head.y - (y + card.h / 2), head.x - (x + card.w / 2)) };
}

export interface Insets {
  top: number;
  left: number;
  right: number;
  bottom: number;
}

/**
 * The panels' insets plus the HUD: the HUD sits at the bottom of the view (above the activity panel, or in the middle
 * in ambient mode), so the card keeps above it and never covers the way out of ambient mode. A hidden HUD (an empty
 * rect, e.g. in the desktop widget) adds nothing.
 */
export function withHudInset(insets: Insets, hud: { top: number; bottom: number; width: number; height: number } | null, viewH: number): Insets {
  if (!hud || hud.width <= 0 || hud.height <= 0) return insets;
  const covered = Math.max(0, viewH - hud.top);
  return covered > insets.bottom ? { ...insets, bottom: covered } : insets;
}
