# Spike P10-22: can the Boss hide a "needs you" marker?

**Question:** the Boss (P10-23) is a character that sits, and later walks, among the agents. At any theme, hour or
camera rotation, can it cover a waiting agent's marker, so the owner misses a request? This is the design's anti-goal
"the Boss hides an agent's marker" and its review change R7.

**Answer: no, by construction, once one rule is in place.** Status markers are not 3D objects, so geometry can never
cover them. The only way the Boss could make one disappear was the label decluttering, and P10-22 closes it: the Boss's
label has the lowest priority and never carries an alert.

## Findings

### 1. Markers are DOM labels above the canvas

- The "needs you" marker is the alert bubble (`✋ <what it waits for>`) of the agent's label. `render3d/labels.ts`
  (`labelFor`) decides it; `render3d/overlay.ts` draws it as an HTML element inside `#labels`.
- `#labels` is a fixed, full-window layer that comes after the WebGL canvas `#world` in `client/index.html`, and
  neither sets a `z-index`, so the labels always paint over the canvas. `test/markers.test.ts` guards that structure.
- So no mesh can cover a marker, whatever the theme (models, wall heights, decor), the hour (lighting and night
  grading only touch the canvas) or the rotation. R7 asked for `depthTest: false` and the top `renderOrder` on the
  markers; that applies to 3D sprites, and there are none. A `shot.mjs` probe of marker rects per theme, hour and
  rotation would measure the DOM layout, not occlusion, so it isn't built.
- The Boss's body can still stand in front of an agent's body in 3D (the raised hand is a pose as well as a bubble). It
  sits in the reception, where agents only pass on their way to and from the elevators, and waiting agents raise their
  hand at their own desk, in their own room. The bubble above stays visible either way.

### 2. Decluttering was the only gap, and the priority rule closes it

- `declutter` keeps labels greedily in priority order and drops a label that overlaps one already kept.
- Priorities are: selection +100, waiting +50, delivery +30, any bubble +10, a main agent +2; room names 8.
- If the Boss were a plain main agent, a selected Boss (100+) could win over a waiting agent's label.
- **Rule (P10-22):** the Boss's label always has priority `BOSS_LABEL_PRIORITY = 1`. That is below every waiting
  agent (50+), every bubble (10+) and every room name (8). `labelFor` also never gives the Boss an alert bubble,
  whatever its mode. Tests in `client/src/render3d/render3d.test.ts` cover the overlap in both input orders.
- A second safety net was already there: in `overlay.ts`, a label that loses the overlap still shows its alert bubble,
  just without the name.

## Decision: where the Boss sits

**The boss corner is carved out of the reception's east waiting corner** (design R3; `BOSS_AREA_ID = RECEPTION_ID` in
`client/src/core/layout/core.ts`).

- **What changed:** the two armchairs and the coffee table at local tiles 9–12 of row 8 became:
  - a `boss_desk` (3 × 1, tiles 9–11 of row 8);
  - the Boss's chair behind its middle tile (tile 10 of row 7, facing the camera), which is the building's only
    spot of kind `'boss'`;
  - a small plant at tile 12.
- **Why the reception:**
  - The core stays two columns wide (`CORE_COLS` = 2), so no project room, corridor, path or test fixture shifts.
  - The lounge is the agents' social space (sofa, ping-pong, TV gatherings), so a desk there would crowd it.
  - The reception is the building's entrance, so the owner's desk sits where everyone arrives.
- **Same in every template:** the core doesn't depend on the layout template, so every template has exactly one boss
  desk, chair and spot. `templates.test.ts` checks this (AC2), and its spot parity still holds.
- **What agents lose:** two reception armchairs from the pool of lounge seats (sofas, armchairs and beanbags in the
  lounge remain). No agent behavior asks for a `'boss'` spot: agents pick spots by kind from fixed lists in `sim.ts`
  and `social/`, and none of them names it. The Boss never reserves the spot either; it is the Boss's by construction
  (R1).
- **Looks:** the procedural kit draws `boss_desk` as a `desk_back` half as wide again. Its top takes the theme's `top`
  color. `boss_chair` is a high-backed office chair whose seat takes the theme's palette accent. Packs can recolor or
  replace both kinds (`docs/themes.md`).
- **Golden shots:** the brightness floors still pass, at 08:00 (162), 13:30 (161), 18:30 (112) and 22:30 (73). The
  boss desk is visible on the reception's rug.

## Also in P10-22

`SpotRegistry.findFreeGroup` now requires its `rng` (no `Math.random` fallback). Its only caller (`social.ts`) already
passed the agent's seeded generator, so behavior is unchanged. The code no longer allows an unseeded draw, which the
Boss honesty test (P10-23) relies on.
