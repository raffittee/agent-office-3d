// The anchored request card (P10-24, design R5): which request is anchored, when it goes stale, and where it sits.
import { describe, expect, it } from 'vitest';
import { nextAnchor, placeCard, withHudInset, type AnchorState } from './card-anchor';

const pending = (entries: [string, string][]) => new Map(entries);

describe('nextAnchor', () => {
  const dina: AnchorState = { agentId: 'dina', requestId: 'r1' };

  it('a pick anchors the request', () => {
    expect(nextAnchor(null, { kind: 'pick', agentId: 'dina', requestId: 'r1' })).toEqual({ state: dina });
  });

  it('picking the same request again changes nothing', () => {
    const r = nextAnchor(dina, { kind: 'pick', agentId: 'dina', requestId: 'r1' });
    expect(r.state).toBe(dina);
    expect(r.closedBecause).toBeUndefined();
  });

  it('a pick on another agent swaps the card: one card at a time (AC5)', () => {
    expect(nextAnchor(dina, { kind: 'pick', agentId: 'omar', requestId: 'r2' })).toEqual({ state: { agentId: 'omar', requestId: 'r2' }, closedBecause: 'swapped' });
  });

  it('a snapshot that still has the request keeps the card', () => {
    const r = nextAnchor(dina, { kind: 'snapshot', pending: pending([['dina', 'r1'], ['omar', 'r2']]), present: new Set(['dina', 'omar']) });
    expect(r).toEqual({ state: dina });
  });

  it('a snapshot without the request closes the card as resolved (AC6)', () => {
    // answered here, in another tab or in the terminal: the agent stays, its request is gone
    expect(nextAnchor(dina, { kind: 'snapshot', pending: pending([]), present: new Set(['dina']) })).toEqual({ state: null, closedBecause: 'resolved' });
    // the next queued request replaced it: still a different request, still closed
    expect(nextAnchor(dina, { kind: 'snapshot', pending: pending([['dina', 'r9']]), present: new Set(['dina']) })).toEqual({ state: null, closedBecause: 'resolved' });
  });

  it('a snapshot without the agent closes the card as gone', () => {
    expect(nextAnchor(dina, { kind: 'snapshot', pending: pending([['omar', 'r2']]), present: new Set(['omar']) })).toEqual({ state: null, closedBecause: 'gone' });
    // without the list of agents present, missing from `pending` counts as gone
    expect(nextAnchor(dina, { kind: 'snapshot', pending: pending([]) })).toEqual({ state: null, closedBecause: 'gone' });
  });

  it('close → user; nothing to close → nothing', () => {
    expect(nextAnchor(dina, { kind: 'close' })).toEqual({ state: null, closedBecause: 'user' });
    expect(nextAnchor(null, { kind: 'close' })).toEqual({ state: null });
    expect(nextAnchor(null, { kind: 'snapshot', pending: pending([['dina', 'r1']]) })).toEqual({ state: null });
  });
});

describe('placeCard', () => {
  const insets = { top: 64, left: 292, right: 364, bottom: 0 };
  const view = { w: 1600, h: 900, insets };
  const card = { w: 340, h: 260 };
  const inside = (p: { x: number; y: number }) =>
    p.x >= insets.left && p.y >= insets.top && p.x + card.w <= view.w - insets.right && p.y + card.h <= view.h - insets.bottom;

  it('sits beside a visible head, inside the view minus the insets', () => {
    const p = placeCard({ x: 700, y: 400, onScreen: true }, card, view);
    expect(p.pinned).toBe('none');
    expect(inside(p)).toBe(true);
    // to the right of the head, not over it, and not over the "needs you" bubble above the head
    expect(p.x).toBeGreaterThan(700);
    expect(p.y).toBeGreaterThanOrEqual(400 - 16);
    // the arrow points back at the head (left)
    expect(Math.abs(p.arrowAngle)).toBeGreaterThan(Math.PI / 2);
  });

  it('flips to the left of the head near the right edge', () => {
    const p = placeCard({ x: 1150, y: 400, onScreen: true }, card, view);
    expect(p.pinned).toBe('none');
    expect(p.x + card.w).toBeLessThan(1150);
    expect(inside(p)).toBe(true);
    expect(Math.abs(p.arrowAngle)).toBeLessThan(Math.PI / 2);
  });

  it('always stays inside, wherever a visible head is', () => {
    for (let x = 0; x <= 1600; x += 50) for (let y = 0; y <= 900; y += 50) expect(inside(placeCard({ x, y, onScreen: x >= 0 && x <= 1600 && y >= 0 && y <= 900 }, card, view))).toBe(true);
  });

  it('an off-screen head pins the card to the nearest edge, with the arrow toward it', () => {
    const left = placeCard({ x: -300, y: 500, onScreen: false }, card, view);
    expect(left.pinned).toBe('left');
    expect(left.x).toBe(insets.left + 8);
    expect(Math.abs(left.arrowAngle)).toBeGreaterThan((3 * Math.PI) / 4);

    const right = placeCard({ x: 1900, y: 500, onScreen: false }, card, view);
    expect(right.pinned).toBe('right');
    expect(right.x + card.w).toBe(view.w - insets.right - 8);
    expect(Math.abs(right.arrowAngle)).toBeLessThan(Math.PI / 4);

    const top = placeCard({ x: 800, y: -200, onScreen: false }, card, view);
    expect(top.pinned).toBe('top');
    expect(top.y).toBe(insets.top + 8);
    expect(top.arrowAngle).toBeLessThan(0);

    const bottom = placeCard({ x: 800, y: 1400, onScreen: false }, card, view);
    expect(bottom.pinned).toBe('bottom');
    expect(bottom.arrowAngle).toBeGreaterThan(0);

    for (const p of [left, right, top, bottom]) expect(inside(p)).toBe(true);
  });

  it('a head hidden under a panel counts as off the view', () => {
    // on the canvas, but under the details drawer on the right
    const p = placeCard({ x: 1450, y: 400, onScreen: true }, card, view);
    expect(p.pinned).toBe('right');
    expect(inside(p)).toBe(true);
  });

  it('the further overshoot decides the edge when a head is off two sides', () => {
    expect(placeCard({ x: -50, y: -600, onScreen: false }, card, view).pinned).toBe('top');
    expect(placeCard({ x: -900, y: -100, onScreen: false }, card, view).pinned).toBe('left');
  });

  it('a card bigger than the free area starts at its top-left corner', () => {
    const p = placeCard({ x: 700, y: 400, onScreen: true }, { w: 2000, h: 2000 }, view);
    expect(p.x).toBe(insets.left + 8);
    expect(p.y).toBe(insets.top + 8);
  });
});

describe('withHudInset', () => {
  const insets = { top: 64, left: 280, right: 0, bottom: 0 };
  const hud = (top: number, bottom: number, width = 300) => ({ top, bottom, width, height: bottom - top });

  it('raises the bottom inset to the top of the HUD, so a card placed in the free area never covers it', () => {
    expect(withHudInset(insets, hud(640, 700), 720)).toEqual({ ...insets, bottom: 80 });
    const free = { w: 1280, h: 720, insets: withHudInset(insets, hud(640, 700), 720) };
    const p = placeCard({ x: 700, y: 690, onScreen: true }, { w: 360, h: 200 }, free);
    expect(p.y + 200).toBeLessThanOrEqual(640);
  });

  it('keeps a bigger inset (an open drawer sheet) and ignores a hidden or missing HUD', () => {
    expect(withHudInset({ ...insets, bottom: 300 }, hud(640, 700), 720).bottom).toBe(300);
    expect(withHudInset(insets, null, 720)).toBe(insets);
    expect(withHudInset(insets, hud(0, 0, 0), 720)).toBe(insets);
  });
});
