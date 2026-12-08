# Design: Agent Office v2, a cozy virtual world (Phase 10, re-sliced)

Date: 2026-12-09 · Tier T2 · Starting context: [the v2 overview](../../overview/2026-12-09-virtual-world-v2-overview.md)
(six lenses, all eight decisions answered "all recommended") and [the Phase 10 plan](../../plans/graphics-and-boss.md).

The user approved the team's recommendations and asked us to proceed without waiting for them. Every point below that
the overview didn't settle is marked **(our call)**.

## Intent

Agent Office works, but it looks like a prototype that you only watch. v2 has three aims:

- give the whole world a cozy, stylized 3D look;
- put the owner inside it as **the Boss**;
- keep the agents' states an honest, glanceable picture.

Every feature has to help the owner notice an agent or act on one. Anything else is a game feature, and it gets cut.

## Goals (v0.2)

1. **Human agents** built from the free Quaternius Universal Base Characters, if the P10-01 spike passes the budget. If
   it fails, the Boss ships on a stylised robot and the humans move to v0.3.
2. **The Boss**, a client-only actor, in a corner office in every layout template. It has the owner's name and look
   (from `profile.json`), runs on its own through a trimmed director, and has an opt-in click-to-walk mode.
3. **The interaction layer.** Clicking an agent selects it. If the agent is waiting on a request, the click opens the
   existing card for that request, anchored next to the agent. Actions happen instantly; the Boss's walk is decoration.
4. **The look.** "Clay diorama" by day and "lamplight" by night, from one token set that the CSS and the renderer both
   read. The "needs you" hue is reserved and checked.
5. **A HUD-first UI.** The sidebar sits one key away (`L`) and stays available to screen readers. `N` jumps to the next
   agent that needs you. There's a "Reconnecting…" state and a single input router.
6. **Honesty and visibility tests.** Agents must behave identically with and without the Boss, and the Boss must never
   hide a "needs you" marker.
7. **Cheap seams for visitors:** an actor kind, `PlayerCommand`, `profile.json`, a field-classification test, and
   ADR 0012 listing the non-goals.

## Non-goals

These are out of scope:

- multiplayer, networking, or any non-loopback bind;
- WASD driving, a perspective follow-cam, or driving the Boss in the widget;
- Boss needs, inventory, or a city;
- `high`-tier post-fx (P10-04) and the theme refresh beyond the default theme (P10-10): they move after v0.2;
- the projection function and seeded sim randomness for visitors.

## Anti-goals

The work fails, even if it runs, if any of these happen:

- the Boss changes, hides or delays an agent's status, seat, pose or marker;
- a 3D click approves or denies anything without the card;
- the Boss is counted as an agent anywhere (the list, the counts, the widget, `/api/*`, `OfficeSnapshot`);
- the Boss "reacts" to a prompt the owner never sent.

## Constraints

- The protocol and the server snapshot don't change, apart from one additive route (`/api/profile`).
- Folder rules apply: `core/` doesn't import `three`, and `render3d/` only reads sim state.
- The performance budget holds: under 300 draw calls at `medium` with 30 agents and 15 rooms, and 60 fps on an
  integrated GPU (only the owner can measure this).
- Assets must be CC0 and listed in `ASSETS.md`. Each theme pack stays at 15 MB or less.

## Approaches considered

| Approach | Trade-off | Verdict |
| --- | --- | --- |
| **A. Boss as a sim actor; commands through `dispatch(PlayerCommand)`; picking in sim space (ray → ground → tile)** | Reuses the A* grid, spots and errands. Honesty can be tested on pure code. Needs a small actor-kind refactor of `sim.ts`. | **Chosen** (all lenses) |
| B. Boss as a render-only puppet outside the sim | No sim refactor, but it duplicates pathing, can't use spots, and can't be honesty-tested. | Rejected |
| C. Boss as a pseudo-agent in `OfficeSnapshot` | Free UI reuse, but it breaks the anti-goals (counts, list, widget, protocol). | Rejected |

For the characters, we spike the free pack, with the robot as the fallback (decision 2). The Source pack is considered
only if the spike looks samey.

## Design

### 1. Actors and commands (`client/src/core/`)

- Sim characters gain `actor: 'agent' | 'boss'`. Agent code paths ignore `boss` actors: the honesty test enforces this.
- `core/boss/commands.ts`: `type PlayerCommand = { kind: 'go'; tile } | { kind: 'visit'; agentId } |
  { kind: 'return' } | { kind: 'walk-mode'; on: boolean }`. A pure `dispatch(sim, cmd)` is the only way the player moves
  the Boss.
- `core/boss/arbiter.ts`: control is `director` by default. It becomes `player` while walk mode is on, and returns to
  the director on `Esc`, or after 60 s without player input **(our call: 60 s, from UX)**.
- `core/boss/director.ts` (trimmed P10-14): the Boss arrives, sits at the boss desk, and makes these errands:
  - visit an agent after a **confirmed** owner action (an approval, answer or message the server accepted);
  - make a neutral "check-in" walk past waiting agents (not "a turn started");
  - make a coffee errand when it's quiet;
  - leave when presence is away.

  It has a queue, cooldowns and a cap per hour **(our call: at most 6 errands per real hour, checked by a replay
  test)**.
- `core/layout`: a `core:boss` area with `boss_desk` and `boss_chair` spots in every template. `templates.test.ts`
  still proves every template produces the same spots.

### 2. Profile (`server/`, `shared/`)

- `shared/profile.ts`: `{ v: 1, ownerId: string /* random UUID, never the email */, name: string, look: { body, skin,
  hair, hairColor, outfit, accessory } }`, with a validator and defaults.
- `GET` and `PUT /api/profile` read and write `<dataDir>/profile.json` behind the existing edge guard, as JSON only.
- The client caches the profile in localStorage and edits it in Settings → Boss. Account data is never used.

### 3. Interaction (`render3d/pick.ts`, `core/input/`, `ui/`)

- **Picking:** `render3d/pick.ts` turns a ray into a ground-plane point, then a tile. `core/input/interactables.ts`
  maps the tile to an agent, a furniture item or a spot, plus the allowed actions. There's no mesh picking.
- **Agent clicks:** clicking an agent selects it. If the agent has a pending request id, the existing request card
  opens, anchored to the agent's projected screen position, and the Requests panel stays as it is. The action buttons
  call the same endpoints as today, and a click never acts on its own.
- **Input router:** one router sends each input to the first layer that wants it, in the order UI > modal > walk >
  camera. The camera keys (WASD/Q/E/F) stay the camera's.
- **Walk mode:** toggled with `B` and a HUD button **(our call)**. A click on the ground sends `go` and shows a tile
  marker.

### 4. Look (`client/src/ui/tokens.ts`, `styles.css`, `render3d/`)

- One token set. CSS custom properties are mirrored in `tokens.ts`, which the renderer reads.
  - Clay day: cream, sage, terracotta; matte and rounded.
  - Lamplight night: warm practicals and deep blue-grey.
- The "needs you" hue is reserved. `theme:check` rejects theme accents and provider badges within a set distance of it
  **(our call: if the token work shows it clashes with the Claude Code orange, the alert hue moves, not the badge)**.
- Status markers stay unlit and screen-sized, outside the day/night grading.
- The golden shots are the review surface. The owner gets two review rounds at most.

### 5. Humans (P10-01, P10-07..09)

- The pipeline reads `.gltf` folders (`.gltf` + `.bin` + PNG) from `assets-incoming/` and `assets-src/`, drops the
  finger bones, and decimates to 4k, 6k and 8k triangles. It bakes the textures into palette regions, so each body uses
  1 material and vertex or region colours.
- Variety comes from body × skin × hair × palette × accessories. There are no outfits or dress codes.
- The spike renders 30 instances, records draw calls and triangles, and writes `docs/spikes/humans.md` and ADR 0008. The
  fps reading is the owner's.

### 6. Tests and checks

- **Honesty:** the same snapshot script runs with and without the Boss, and every agent's status, seat, pose and
  errand sequence must be identical.
- **Marker visibility:** a probe per theme, hour and rotation that the Boss never covers a waiting marker. A pure
  screen-space test plus the `shot` probe.
- **Counts:** the Boss is absent from the list, counts, widget, `/api/*` and the snapshot.
- **Action safety:** a card opened from a 3D click resolves to the same request id as the panel, and stale requests
  close the card.
- **Director:** fake-clock tests and a replay that counts errands per hour.
- **Classification:** every `OfficeSnapshot` field is assigned one of the five classes in the overview's data table. A
  new field without a class fails the test.

## Slices

These map to the TASKS.md IDs:

| # | Slice | IDs |
| --- | --- | --- |
| 0 | Asset README and the `.gltf` folder pipeline; re-slice TASKS | P10-21 |
| 1 | The human pack spike; the capsule-Boss occlusion spike | P10-01, P10-22 |
| 2 | Art direction tokens, round 1 | P10-02 |
| 3 | Human build, appearance, animation | P10-07, P10-08, P10-09 |
| 4 | Actor refactor, the static Boss, the boss area, `profile.json` | P10-23, P10-12, P10-13 |
| 5 | Picking, anchored cards, input router, walk mode | P10-24, P10-17 |
| 6 | The trimmed director, presence, the interactive tie-in | P10-14, P10-15, P10-16 |
| 7 | HUD-first UI, camera polish, reconnect and ambient states | P10-11 |
| 8 | Visitor seams and ADR 0012; perf and close | P10-25, P10-18 |

If slice 1 fails the budget, slices 3 and 4 swap (decision 2). Slices 4–7 don't depend on the humans and can go ahead
while the owner checks slice 1.

## Left to the builder

- Token values.
- The decimation tool: meshoptimizer's simplifier through the existing pipeline, if it's already a dev dependency;
  otherwise gltf-transform.
- The card anchoring math.
- The director's cooldown constants, within the cap above.
- The exact HUD layout, within the slice 7 rules.
