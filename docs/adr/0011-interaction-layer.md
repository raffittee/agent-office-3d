# ADR 0011: The interaction layer: picking, one input router, the anchored card and walk mode

- **Status:** accepted
- **Date:** 2026-12-09
- **Spec:** [virtual world v2 design](../superpowers/specs/2026-12-09-virtual-world-v2-design.md), R4, R5, R6, R7;
  acceptance criteria AC5 to AC8
- **Amends:** [ADR 0003](0003-renderer-and-camera.md) (the camera's keys now come through the router)

## Context

Before v2 the office was mostly a thing to look at. Keys were handled in three places (a global switch in the UI, the
canvas, and a re-dispatch to the camera), a click selected an agent and opened a side drawer, and the request that an
agent was waiting on lived only in a panel. v2 adds a Boss you can walk (`G`), a card next to the agent that asks, a
HUD and an ambient mode. Each of those wants keys and clicks, and each would add a fourth and fifth place to handle
them, with Esc meaning something different in each.

## Decision

1. **Picking stays a screen-space pick on agents** (`render3d/pick.ts`): the characters near the pointer within a pick
   radius, from `sim.chars` only, leaving out anyone gone, inside a stall or elevator, or faded. The Boss can't be
   picked. A ray to the ground to a tile (`world.groundTile`, reusing the camera's `groundAt`) serves walk mode.
2. **One input router** (`ui/input-router.ts`): `routeKey(key, context)` is a pure decision, and `ui/index.ts` owns the
   one DOM listener and carries the action out. The context is the focus (a text field), modifiers, and the layers.
   Keys typed into a field, held with Ctrl, Meta or Alt, or handled by a panel never reach the office (AC7).
3. **The key map:**

   | Key | Does |
   | --- | --- |
   | `W A S D`, arrows, `Q` `E`, `+` `-`, `F` | the camera: move, turn by 90 degrees, zoom, frame the office |
   | `G` | walk mode: the player steers the Boss |
   | `H` | ambient mode: hide the panels and just watch |
   | `J` | the next agent that needs you; opens its request card |
   | `L` | collapse or expand the list |
   | `N` | names on or off |
   | `B` | cycle bubbles: all, important, none |
   | `/` | search |
   | `,` | Settings |
   | `?` | Help |
   | `Esc` | closes one layer per press |

   **Esc closes exactly one layer, top first: a dialog, then the anchored card, then walk mode, then ambient mode, then
   the selection.** With none of those open it goes to the camera, which has nothing left to close. `J` and `G` were
   free; `B` stays bubbles and walk mode took `G`.
4. **The anchored request card** (`ui/card-anchor.ts`, `createAnchoredCard` in `ui/requests.ts`): clicking a waiting
   agent, or pressing `J`, opens that agent's request next to it. It is the panel's own card, moved and never cloned, so
   the panel and the card are one request with one set of buttons (AC5). It re-projects the agent's head every frame,
   pins to the screen edge with "Center camera" when the agent is off screen, and closes within one snapshot when the
   request is resolved elsewhere or the agent leaves (AC6). **A click or a key never approves or denies anything**: only
   the card's own buttons do. The card is a non-modal dialog, so the keys still reach the office.
5. **Walk mode** (`G`): the HUD chip is `aria-pressed`, the cursor changes, and a click on the floor sends a
   `PlayerCommand { kind: 'go' }` to the Boss (ADR 0010); a ring marks the tile and fades. A click on a wall face sends
   the Boss to the floor behind it. It ends on Esc, on `G` again, or after 60 seconds without a key or click, and then
   a quiet toast says that the Boss is back on its own (AC8). Deliberate input counts as owner presence.
6. **The HUD and the markers**: Walk, Next needs you and Ambient chips mirror the keys; a "Reconnecting..." pill is a
   live region that is always in the page. Status markers are DOM labels above the canvas, not 3D geometry, so nothing in
   the scene can hide them, and the Boss's label never wins a declutter against a "needs you" bubble (R7).

## Consequences

- A new shortcut is one entry in `SHORTCUTS` and one case in `ui/index.ts`, and `routeKey`'s tests say what it does
  under every layer.
- The camera keys moved from the canvas into the router (`cameraKey` in `render3d/camera.ts` is exported for it), so the
  canvas handles no keys. [ADR 0003](0003-renderer-and-camera.md)'s controls are the same, reached through the router.
- The anchored card and the panel can't disagree about a request, because there is only one card.
- Picking by screen distance is cheap and works with the cutaway walls, but a click that lands on a wall face goes to
  the floor behind it in walk mode. A tile-exact ray pick (`core/input/interactables.ts`) was planned and is not built;
  nothing in v0.2 needs it.
- Keys are not rebindable.
