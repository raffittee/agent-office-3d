# Project overview: Agent Office v2, a cozy virtual world

Lenses: Product & scope, Architecture, Data, UX & design, Engineering & delivery, Quality & risk · Depth: Standard ·
Tier: T2 · Date: 2026-12-09

## Idea brief

- **Problem:** Agent Office works, but it still looks and feels like a prototype you only watch.
- **For:** the owner, a solo hobby developer. Friends or teammates may visit one day ("others can join later"), but v2
  stays local.
- **Wants:**
  - a refined "cozy stylized 3D" look over the whole world;
  - the owner inside it as **the Boss**, who can walk around and click agents and objects to interact;
  - a game-like HUD and a smoother camera;
  - agent states that stay an honest, glanceable picture.
- **Constraints:**
  - Three.js + vanilla TS + Vite; a zero-dependency server bound to 127.0.0.1; no telemetry;
  - CC0 assets only;
  - 60 fps at 1080p on an integrated GPU, 30 agents, 15 rooms, < 300 draw calls;
  - themes are data; the desktop widget stays a status view.
- **Builds on Phase 10:**
  - done: lighting, day/night, windows, kit v2 furniture, rooms and the building;
  - open: humans, the Boss, HUD and UI, post-fx, theme refresh.

## The short version

All six lenses say the same thing: **v2 is not a new project. It's the rest of Phase 10, plus a small interaction
layer.** About half of the visual work has already shipped. What's left:

1. **Human characters.** This is the critical path, and it's riskier than planned. The free Quaternius pack you
   downloaded has only **2 superhero bodies, 8 hairstyles and no outfits**. Each body has ~15k triangles and 65 joints,
   and the files are `.gltf` + `.bin` + PNG textures. They need ~4× decimation and a colour-region pass, and variety will
   come from body × hair × palette × accessories, not clothing.
2. **The Boss as a client-side actor** that runs itself (the director) by default, with an **opt-in click-to-walk**.
   Actions (approve, answer, message) happen instantly on cards. The Boss's walk is only decoration.
3. **A HUD-first UI** on one set of design tokens: a "clay diorama" look by day and a "lamplight" look at night. The
   alert colour is reserved for "needs you".
4. **Cheap seams for visitors later** (actor ids, a command layer, a field classification). No networking.

**Biggest risk:** the Boss quietly making the office lie, or hiding the one marker that says "needs you". Next to that:
frame rate with 30 humans on your GPU, which only your machine can measure.

**Size:** roughly 6–10 part-time weeks. That's too much to hold the quality bar on in one go, so the MVP below is
smaller.

## Where the perspectives agree

- **One plan.** Fold v2 into Phase 10 and re-slice it (all six). Don't write a parallel plan.
- **The protocol and server stay as they are.** The Boss lives in the client sim and is never in `OfficeSnapshot`, the
  agent counts, the list, the widget or `/api/*` (Architecture, Data, QA, Engineering).
- **Click-to-walk, not WASD.**
  - The tile grid and A* already plan the route, and a click becomes a `go` step.
  - WASD needs a new movement model, and the keys already pan the camera.
  - (PM, Architecture, UX, Engineering, QA.)
- **Keep the orthographic isometric camera.**
  - Add follow-Boss, focus-room and eased transitions.
  - No perspective follow-cam in v2: it reopens the cutaway, labels and shadow-fit work from ADR 0003.
- **Actions never wait for the Boss.**
  - A click in the 3D world only selects, or opens the existing card for that request id. It never approves by
    itself.
  - The Boss's walk over is cosmetic (UX, QA, Engineering, Architecture).
- **Honesty is a test, not a promise.**
  - Run the same snapshot script with and without the Boss: every agent's status, seat and pose must be identical.
  - The Boss must never hide a waiting marker (QA, Engineering, PM).
- **Measure before building appearances.**
  - Run a spike of 30 decimated humans on your GPU with `?stats=1` before P10-08 (Engineering, QA, PM).
  - Record one `?stats=1` reading per slice in `docs/perf.md`.
- **Post-fx (SSAO, bloom) only on `high`, through `three/addons`.** The cozy look on `medium` comes from cheap things:
  baked AO, palette, LUT grading and soft shadows.
- **Multiplayer: seams plus a non-goals ADR, nothing more.** Visiting would need a non-loopback bind, which breaks
  today's trust model. That needs its own decision, ADR and security review.

## Where they disagree or pull apart

1. **How much the Boss does on its own.**
   - **QA:** the plan's "a main agent going idle → working means you prompted it" is false for scheduled, hook-driven
     and custom-agent turns. Visit only after a *confirmed* action of yours, and phrase the rest as neutral
     "check-ins".
   - **PM:** cut the director to arrive, visit, notice waiting and leave.
   - **Engineering:** the director only takes over after N seconds without player input.
   - **Recommendation:** a trimmed director whose triggers are things you actually did (an approval or message the
     server accepted) plus agents that are waiting. Drop the "you prompted it" trigger.
2. **Where the Boss profile lives.**
   - **Data:** on the server, in `<dataDir>/profile.json`, so the browser, the desktop app and the widget share one
     identity and it survives port changes.
   - **Plan, Architecture:** localStorage plus the desktop settings file.
   - **Recommendation: Data's.** It's a small `GET`/`PUT /api/profile` route under the existing edge guard, and it
     fixes a real fragmentation bug.
3. **How much "walk mode" matters.**
   - **PM, QA:** a toy. Keep it small, or a stretch goal.
   - **Architecture, Engineering:** promote click-to-walk into the core scope. It's cheap, and it's what makes you feel
     "inside".
   - **UX:** an opt-in walk mode that you leave with Esc or after 60 s idle.
   - **Recommendation:** click-to-walk in scope as an opt-in mode. No WASD, and no driving in the widget.
4. **Visitor groundwork now.**
   - **PM:** only a serializable avatar profile.
   - **Data:** also a pure `project(snapshot, audience)` with id remapping, plus a coverage test that classifies every
     snapshot field (~1 day).
   - **Architecture:** namespaced actor ids, `PlayerCommand`, and seeded sim randomness.
   - **Recommendation:** the cheap union: an actor-kind seam, a `PlayerCommand` entry point, the profile, and the
     classification coverage test. Defer the projection function and seeded randomness until visiting is real.
5. **Art direction.**
   - **UX:** A, a "clay diorama" (cream, sage, terracotta, very rounded, matte) by day, plus B, "lamplight studio" at
     night, from one token set.
   - **PM:** you judge it by eye against the golden shots, with two review rounds, then ship.
   - **Recommendation:** both. UX's A+B as the direction; PM's two-round cap as the finish line.
6. **The download.**
   - **PM, Architecture:** assumed it fits the plan's budget (~4k triangles, 25 joints, vertex colours, outfits).
   - **Engineering:** inspected it. It doesn't fit, and needs decimation, texture-to-region baking and no dress codes.
   - **Recommendation:** run the P10-01 spike on it now. Fall back to the stylised robot if it fails the budget.
     Consider buying the Source pack only if the spike looks samey.

## Perspectives

**Product & scope.** v2 is "Phase 10 exit, trimmed", released as v0.2.
- **Rule for every feature:** it must help you notice or act on an agent; anything else is a game feature to cut.
- **Non-goals:** multiplayer, a city, free-roam, Boss needs or inventory, `high` post-fx, new themes.
- **Success:** you approve the golden shots and the README image; a week of real use with no moment where the Boss made
  a state look wrong; 60 fps on your GPU; you keep the tab open all day.
- **Risks:** drift into a game, an honesty regression, "cozy" never feeling done.

**Architecture.** Shape B:
- the Boss as a sim `Actor`, mutated only through a pure `dispatch(PlayerCommand)`;
- a control arbiter that switches the Boss between the director and the player;
- picking in sim space: ray → ground → tile → agent or furniture, no mesh picking;
- a silhouette pass so the Boss and the selected agent show behind furniture.

ADRs: amend 0003, 0005, 0007 and 0009; add 0008 (human pack), 0010 (Boss actor and commands), 0011 (interaction
layer), 0012 (multiplayer non-goals and seams).

```
 OfficeSnapshot (SSE, unchanged) -> net/store -> core/sim  <- core/boss/director (auto)
                                                  ^  Actors: agent | boss | (later) visitor
                                                  | dispatch(PlayerCommand)
 core/input/interactables: tile -> {agent | furniture | spot} + allowed actions
 render3d/pick: ray -> ground -> tile      render3d/*: draws read-only      ui/: HUD + cards
```

**Data.** v2 adds almost no server data. The risk is that today's snapshot is an owner-only firehose with no
classification.
- **Store:** the Boss profile in `profile.json` (`ownerId` is a random UUID, never the email); device prefs in one
  versioned localStorage object with migrations.
- **Memory only:** presence, the Boss's position and an interaction ring.
- **Add:** a classification coverage test; Settings → Privacy → Reset local data; a "Hide project names" toggle,
  because the new room plaques put project names on screen.
- **Never persist:** an approval history.

| Class | Fields | Visitor-safe |
| --- | --- | --- |
| Structure | status, kind, provider, look, seed, name, activity kind/icon, room seed/slot | yes |
| Opt-in | role, model, stats, task titles | owner's choice |
| Sensitive content | title, activity text/detail, recent, jobs, feed, notices, waitingFor, gitBranch | no |
| Paths and identity | room path/id/name, sessionId, account, email/org/plan/usage | no (remap ids) |
| Control | permission, canMessage, conversation, sessions, inbox | never |

**UX & design.** Ship the Boss as running on its own and reacting to you; walk mode is opt-in.
- **Look and layout:** clay day plus lamplight night from one token set (`styles.css` custom properties mirrored in a
  `tokens.ts` the renderer reads); HUD-first, with the sidebar one key away (`L`) and always there for screen readers.
- **Cards:** request cards anchored to the agent; `N` jumps to the next agent that needs you.
- **Alerts:** reserve the "needs you" hue. Today it collides with the Claude Code badge and the industrial accent, so
  ban it in `theme:check`. Status markers stay unlit and screen-sized, outside the day/night grading.
- **Small fixes:**
  - replace the emoji with one SVG sprite;
  - add a "Reconnecting…" state that desaturates the scene;
  - add an ambient mode for a second screen;
  - send one input router (UI > modal > walk > camera).

**Engineering & delivery.** It can be built, and half of it has shipped.
- **The pack:** the risky part. 2 bodies, ~15k triangles and 65 joints each, PBR textures, 8 hairstyles, no outfits,
  `.gltf`.
- **Reuse:** all Phase 10 rendering, the rig profile, `models.ts`, the pipeline and `CameraRig`.
- **Throw away:** dress codes, the perspective follow-cam, the robot as default, and the director as the Boss's only
  driver.
- **Libraries:** `three/addons` only. No pmndrs `postprocessing` or `camera-controls`.
- **Risks:** decimation quality on faces and hands, animation-library skeleton compatibility (unverified), regressions
  in `sim.ts` (1,727 lines), and your eye-review becoming the bottleneck (5 themes × 4 hours).

**Quality & risk.** The graphics aren't the risk. A decorative character that makes the office say something false is.
- **Failure modes, top 5:**
  1. a 3D click resolves to the wrong pending permission;
  2. the Boss "responds" to prompts that never happened;
  3. the Boss stands between the camera and a raised hand;
  4. the Boss is counted as an agent;
  5. WASD, Q/E and F already belong to the camera.
- **New checks:** a marker-visibility probe in CI (per theme, hour and rotation), loose perceptual baselines, and
  triangle ceilings per theme. Real fps, monitor brightness and the live hooks stay manual checks on your machine.
- **Cheapest early validation:** an occlusion spike with a capsule Boss (½ day), a 30-character perf spike, and a
  director replay that counts errands per real hour.

## Proposed MVP and first slices

**MVP (v0.2):**
- humans, if the spike passes;
- a resident Boss in a corner office with your name and look;
- a trimmed director;
- opt-in click-to-walk;
- instant actions on anchored cards;
- a HUD-first UI in clay-day/lamplight-night tokens;
- the honesty and marker-visibility tests;
- the perf gate on your GPU.

**Later:**
- `high` post-fx;
- theme refresh beyond the default theme;
- the follow-cam in perspective;
- a widget Boss;
- the projection function and seeded randomness for visitors.

| # | Slice | Size | Gate |
| --- | --- | --- | --- |
| 0 | Fix the asset README and the pipeline for `.gltf` folders; clean stale TASKS lines; re-slice Phase 10 in TASKS.md | S | typecheck, tests |
| 1 | **P10-01 spike:** one body, fingers dropped, decimated to 4k/6k/8k; 30 of them; ADR 0008. Also the capsule-Boss occlusion spike | M | your `?stats=1`; probe result |
| 2 | P10-02 art direction: clay/lamplight tokens, reserved alert hue, golden shots | S | your eye, round 1 |
| 3 | Human build, animation mapping, appearance (body × hair × palette × accessories) | M+M | budget tests; `?stats=1` |
| 4 | Actor refactor + static Boss + `core:boss` area + `profile.json` | M | honesty test; layout tests |
| 5 | Click-to-walk, click-to-interact, anchored cards, input router | M | action-safety tests; Playwright |
| 6 | Trimmed director + presence (page visibility, input) | M | fake-clock tests; replay count |
| 7 | HUD-first UI, camera polish, reconnect/ambient states | M | Playwright, a11y walk, `shot` |
| 8 | Perf and close: `docs/perf.md`, README image, golden round 2, CHANGELOG | M | your sign-off |

If slice 1 fails the budget, swap slices 3 and 4: the Boss ships on a stylised robot, and humans move to v0.3.

## Decisions I need to make

1. **Plan shape.**
   - (a) Fold v2 into Phase 10 and re-slice as above;
   - (b) a new Phase 11 plan;
   - (c) finish Phase 10 as written first.
   - **Team: (a).**
2. **Characters, given what's in the free pack.**
   - (a) Spike the free pack now: decimate, palette regions, no outfits. Fall back to a stylised robot if it fails;
   - (b) buy the Source pack for outfits (check its license is still CC0);
   - (c) stay on robots for v0.2.
   - **Team: (a).**
3. **How you control the Boss.**
   - (a) It runs on its own only;
   - (b) it runs on its own, plus opt-in click-to-walk;
   - (c) WASD driving.
   - **Team: (b).**
4. **What the Boss reacts to.**
   - (a) The plan's triggers, including "idle → working means you prompted";
   - (b) only your confirmed actions plus waiting agents, with neutral check-ins otherwise.
   - **Team: (b).**
5. **In-world actions.**
   - (a) A click only selects;
   - (b) a click opens the existing card for that request, anchored next to the agent, plus the Requests panel as
     before;
   - (c) approve directly in the world.
   - **Team: (b).**
6. **Art direction.**
   - (a) A clay diorama by day plus lamplight at night, from one token set;
   - (b) dark-first lamplight only;
   - (c) tabletop board-game pieces.
   - **Team: (a)**, judged by you against the golden shots, two rounds max.
7. **Groundwork for visitors.**
   - (a) None;
   - (b) cheap seams: actor kind, `PlayerCommand`, `profile.json`, the field-classification test, and a non-goals ADR;
   - (c) also the projection function and seeded randomness.
   - **Team: (b).**
8. **Where the Boss profile lives.**
   - (a) localStorage plus the desktop settings file;
   - (b) the server's `profile.json`, with localStorage as a cache.
   - **Team: (b).**

## Open questions

- Will you run one `?stats=1` check on your GPU at the end of each slice? Frame rate can't be measured anywhere else.
- Does the Universal Animation Library's skeleton match the base characters' UE-style bones? It isn't downloaded yet.
  `npm run assets:fetch` may fetch it, or it may need another manual download.
- Is there a real session where "an agent needs me" is hard to spot today? It would make the best acceptance scene.
- Would visitors one day be read-only viewers, or full avatars? That decides how real the seams need to be.
- Should the "needs you" colour move away from orange, or should the Claude Code badge?

## Decisions made

(Empty. Filled in after the owner answers.)

Answered 2026-12-09: **all recommended.** The user also said to go with the senior team's recommendations from here on
and proceed without waiting for them.

1. Plan shape: **fold v2 into Phase 10** and re-slice it (slices 0–8 above).
2. Characters: **spike the free pack now** (decimate, palette regions, no outfits), with a stylised-robot fallback.
3. Boss control: **runs on its own, plus opt-in click-to-walk.** No WASD.
4. Boss reactions: **only confirmed actions plus waiting agents**, with neutral check-ins otherwise.
5. In-world actions: **a click opens that request's card anchored next to the agent**; the Requests panel stays.
6. Art direction: **clay diorama by day, lamplight by night**, from one token set; the user judges the golden shots,
   two rounds max.
7. Visitor groundwork: **cheap seams only** (actor kind, `PlayerCommand`, `profile.json`, the field-classification
   test, a non-goals ADR).
8. Boss profile: **the server's `profile.json`**, with localStorage as a cache.

Open questions get the team's default until the user says otherwise: GPU checks are batched for the user's review
(listed in `docs/progress/v2-progress.md`); the "needs you" colour moves off orange if the token work shows a clash
with the Claude Code badge.
