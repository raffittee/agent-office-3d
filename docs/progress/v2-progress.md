# Agent Office v2: progress log

Running log for the v2 re-slice of Phase 10. Each session appends a dated entry: what was done, what's next, and what
needs the owner. Plan: [design](../superpowers/specs/2026-12-09-virtual-world-v2-design.md) ·
[overview](../overview/2026-12-09-virtual-world-v2-overview.md) · [TASKS.md](../../TASKS.md) Phase 10.

Branch: `phase-10` (from `assets/human-characters`, which holds all earlier Phase 10 work). PR to `main` at the end of
the phase.

## Needs the owner (batched)

- [ ] Slice 1: run `/?humans=1&stats=1` on your GPU and note the fps (30 sessions; compare with `/?stats=1`, the robot) in `docs/spikes/humans.md`.
- [ ] Look at the humans: [office, 30 humans](../spikes/humans/office-30-human-6k.png) vs
  [robots](../spikes/humans/office-30-robot.png), [close-up](../spikes/humans/closeup-6k-desk.png). Faces are a few
  pixels wide at the closest zoom: judge them on your screen with `npm run demo` (people are the default now; `?robots=1` for the robots).
- [ ] Slice 2: judge the golden shots, round 1 of 2.
- [ ] People are now the default characters. Judge [the 13:30 office](shots/merged-wave3-golden-1330.png),
  [variety](shots/p10-08-variety.png), [typing close-up](shots/p10-07-typing.png): faces/hands are small, 1.55 m height
  vs the desks (the jagged shirt hem and sawtooth neckline at the closest zoom are fixed in P10-36, see docs/spikes/humans.md). Settings → Characters switches People /
  Robots / Simple shapes. Compare fps with `/?stats=1` vs `/?robots=1&stats=1` on your GPU.
- [ ] **Round 1 of 2 of the theme refresh and the people polish** (PR into `phase-10`): look at
  [cabin](shots/p10-10-cabin-day.png) / [industrial](shots/p10-10-industrial-day.png) /
  [startup](shots/p10-10-startup-day.png) / [traditional](shots/p10-10-traditional-day.png) (and the `-night.png`
  twins), the [four beards](shots/p10-30-beards.png), the [buzzed-hair fix](shots/p10-30-buzzed-fixed.png) and the
  [blink pair](shots/p10-28-blink-closed.png). Questions: is the saturated brick and wood now warm and soft enough?
  Startup: violet neon with calmer rugs, or do you want the pink back (and a weaker "needs you")? Traditional at night:
  warm-white tubes OK? Watch a live blink at the closest zoom, and a walking subagent for skating.
- [ ] The request card next to the agent: [shots/p10-24-card.png](shots/p10-24-card.png). Try it with
  `AGENT_OFFICE_INTERACTIVE=1`: click a waiting agent.
- [ ] Look at the Boss's corner: [shots/p10-22-boss-corner-1330.png](shots/p10-22-boss-corner-1330.png),
  [shots/p10-23-boss-seated.png](shots/p10-23-boss-seated.png) (the "Boss" tag in the reception). In `npm run demo`,
  Settings → "Show the Boss" turns it off.
- [ ] Walk the Boss and try the HUD (`npm run demo`, or your real sessions with `AGENT_OFFICE_INTERACTIVE=1`): **G**
  toggles walk mode (the Walk chip, a crosshair cursor); click the floor and the Boss walks there, a ring marks the
  tile; **Esc** (or 60 s without a key or click) hands it back; **H** hides the panels (H or Esc brings them back);
  **J** goes to the next agent that needs you and opens its request card. Approve something from the card and the Boss
  walks over to that agent (a refused approval sends nothing). Shots:
  [walk](shots/p10-17-walk.png), [HUD](shots/p10-11-hud.png), [ambient](shots/p10-11-ambient.png),
  [reconnecting](shots/p10-11-reconnecting.png). Judge: the chips' place above the activity panel (not quite "bottom
  centre"), their 44 px height, and whether a click on a wall face sending the Boss to the floor behind it is fine.
- [ ] Settings → Privacy ([shot](shots/p10-25-privacy.png)): turn on "Hide project names" (the rooms become "Room 1",
  "Room 2" in the office, the list, the details, the feed and the notifications; paths are left out), and try "Reset
  local data" (it reloads; the Boss's profile comes back from the server). Task titles, commands and file names are not
  hidden.
- [ ] **The frame rate on your GPU** (all of `docs/perf.md`'s v2 numbers are software WebGL): open `/?stats=1` and
  `/?robots=1&stats=1` at 30 sessions (`/?mock=1&sessions=30&stats=1`); the budget is 60 fps.
- [ ] **When you are happy, release v0.2.0 yourself**: `npm run release -- 0.2.0` (checks, then sets the version in
  `package.json`, the lockfile and the plugin; it has no dry-run flag, so it was not run), then tag `v0.2.0` and merge
  `phase-10` into `main` as [docs/releasing.md](../releasing.md) says. The CHANGELOG heading says 2026-12-09: change it
  if the release is on another day. The README's hero shot (`docs/images/office.png`) is the 13:30 golden shot and shows
  the December decorations.
- [ ] Art direction round 1: judge `docs/progress/shots/p10-02-round1-*`. That's the four golden shots, the UI in light
  and dark, and Settings → Boss; the questions are in [docs/art-direction.md](../art-direction.md). The "needs you"
  colour is now magenta-pink `#cf2f8b`, no longer orange.

- [ ] **Theme refresh, round 1 of 2 (P10-10, branch `feat/p10-10-theme-refresh`).** Judge cabin, industrial, startup and
  traditional by day and night: [cabin](shots/p10-10-cabin-day.png) / [night](shots/p10-10-cabin-night.png) ·
  [industrial](shots/p10-10-industrial-day.png) / [night](shots/p10-10-industrial-night.png) ·
  [startup](shots/p10-10-startup-day.png) / [night](shots/p10-10-startup-night.png) ·
  [traditional](shots/p10-10-traditional-day.png) / [night](shots/p10-10-traditional-night.png) (`?theme=<id>&season=none`;
  all of them with software WebGL). Questions: still too orange (brick and wood render saturated)? Startup's accent moved
  from pink to violet so only "needs you" is pink: keep? Traditional's tube lights are warm white at night: keep? See
  [art-direction.md](../art-direction.md) "Themes in v0.2".

## Log

### 2026-12-09 04:40

- Decisions recorded ("all recommended") in the overview.
- Design written: `docs/superpowers/specs/2026-12-09-virtual-world-v2-design.md`.
- TASKS.md Phase 10 re-sliced: P10-21..25 added; P10-08, 13, 14, 17 amended; P10-04 and P10-10 moved after v0.2.
- Auto-resume scheduled in the Claude session (07:25, then 02/07/12/17/22:25). Session-only: it stops if the Claude
  window is closed.
- **Next:** `/team-review` of the design, then `writing-plans`, then P10-21.

### 2026-12-09 07:40 (auto-resume)

- Design review (lean: Engineer, QA, UI/UX at Light) done and applied as "Review changes" R1–R13 in the design, plus
  QA's acceptance criteria AC1–AC10. Key changes: the Boss lives outside `sim.chars`; walk mode is `G` (B = bubbles);
  one input router with Esc closing one layer per press; P10-24 split (router = new P10-26).
- `assets-incoming/README.md` fixed (the pack is `.gltf` + `.bin` + PNG); raw packs are git-ignored (127 MB), only the
  license text is tracked.
- Wave 1 plan: `docs/superpowers/plans/2026-12-09-v2-wave-1.md` (P10-21, P10-22, P10-23, P10-01). Plan review gate
  skipped (lean mode).
- **Next:** build wave 1 with senior-engineer agents (Tasks 1→2→3 in one agent; Task 4, the human spike, in parallel).

### 2026-12-09 08:10

- **P10-21 done** (`5d7500e`): local asset sources with pinned SHA-256 for the Quaternius pack
  (`scripts/assets/sources.ts`, `fetch.ts` `verifyLocal`). The pack itself has two broken texture references (normal
  maps), handled in the spike.
- **P10-22 done** (`9d4901f`): a boss corner in the reception (boss desk + high-backed chair in the theme's accent,
  replacing two armchairs), the Boss's label can never push a "needs you" bubble out, seeded spot draws. Finding: status
  markers are DOM labels, so 3D geometry can't hide them (`docs/spikes/boss-occlusion.md`).
- **P10-23 done** (`760df90`): a static Boss at the desk, held outside the agent list; honesty test (2 simulated
  hours, every agent identical with and without the Boss, incl. a warm start); clicking the Boss selects nothing;
  Settings → "Show the Boss". 725 tests pass; golden shots 162/161/112/73.
- Known: the Boss still wears a grey chest badge (cosmetic; P10-13). Two slow unrelated tests timed out once under
  heavy CPU load, then passed; watch CI.
- **In progress:** P10-01 human spike on branch `feat/p10-01-human-spike`.
- **Next:** merge the spike, then wave 2 plan (P10-02 art direction tokens; P10-12/13 profile + Boss look; P10-07..09
  humans if the spike passes).

### 2026-12-09 09:10

- **P10-01 done, PASS** (merged `3de19ae`): Quaternius humans at 6k triangles, 23 joints, 1 draw call, no textures,
  ~155 KB each (`human-m`, `human-f`). 30 sessions: 155 draw calls (robot 163), 1.45× the robot's on-screen triangles.
  Animations retargeted from the Universal Animation Library. ADR 0008 accepted: humans are the target; slices 3 and 4
  don't swap. `?humans=1` shows them; the robot stays default until P10-07. Known issues for P10-07: seated humans sit
  0.32 m behind the seat, typing arms too high, pale bits at collar/waist when seated, desks look low at 1.75 m.
- **P10-13 part 1 done** (`5b47164`): `GET`/`PUT /api/profile` → `<dataDir>/profile.json` (UUID owner id, strict
  validation, 4 KB cap, atomic write, guard tested). 790 tests pass.
- **In progress:** P10-26 input router (branch `feat/p10-26-input-router`).
- **Next:** merge the router; Task 7 (tokens, reserved "needs you" hue, Boss editor; finishes P10-02 round 1 and
  P10-13); then the wave 3 plan (P10-07..09 humans by default, P10-24 anchored card).

### 2026-12-09 10:00

- **P10-02 round 1 shipped, P10-13 done.** `client/src/ui/tokens.ts` is the one colour source:
  - Clay day: cream `#efe6d8`, terracotta accent `#a84a2a`, sage ok `#4f7a52`.
  - Lamplight night: blue-grey `#191e26`, lamp-amber accent `#e0a458`.
  - `installTokens()` writes the CSS custom properties at startup; `styles.css` and `ui.css` only use them.
- The reserved "needs you" hue is `#cf2f8b` (magenta-pink).
  - It is ΔE 22.4 from the nearest colour, the startup accent `#ff4f8b`. The plan's `#e8467c` was only 7.2 from it.
  - `theme:check` rejects accents within ΔE 12; tests also cover the badges, the Boss's outfits and the UI tokens.
- Settings → Boss: name, outfit and hair swatches, "Shuffle look" and Save.
  - Save sends `PUT /api/profile`, then calls `world.setBoss`.
  - The seed is `hash32("boss:" + ownerId)`.
  - The Boss has lost its chest badge. Its outfit tints the robot, the human (`?humans=1`) and the capsules.
- Checks: 920 tests pass (83 files); golden 162/161/112/73. Shots and rules are in
  [docs/art-direction.md](../art-direction.md).
- **Needs the owner:** art direction round 1 (above).

### 2026-12-09 10:30

- **Wave 2 done:** P10-26 input router merged (`e6c066f`; `J` = next agent that needs you, `L` = list, Esc closes
  one layer per press; P10-27 `PlayerCommand` split out); P10-13 Boss profile + editor and P10-02 round 1 tokens
  (`1d9425d`; reserved "needs you" hue `#cf2f8b`). 920 tests pass.
- **Wave 3 started** ([plan](../superpowers/plans/2026-12-09-v2-wave-3.md)): humans by default + appearance v2
  (P10-07/08/09, on `phase-10`) and the anchored request card + `PlayerCommand` (P10-24/27, branch
  `feat/p10-24-anchored-card`), in parallel.
- **P10-07/09 done** (humans by default): seated hips on the seat centre, arm layers tuned per model, robot and simple
  shapes as settings. The renderer had three latent bugs (dotted bone names, the roll sign, the bind-pose restore);
  see TASKS.md. 30 sessions: 123 draw calls; golden 162/161/111/73. Shots: `docs/progress/shots/p10-07-*.png`.
- **P10-08 done** (appearance v2): six hair-style models, skin, hair and shirt colours from the seed, the Boss on the
  same tables. Character GLBs total 1.08 MB with the robot (budget 3 MB); 30 sessions: 127 draw calls; golden 162/161/112/73.
  Shots: `docs/progress/shots/p10-08-*.png`.
- **Next after wave 3:** wave 4 = walk mode (P10-17), the trimmed director + presence + interactive tie-in
  (P10-14/15/16), HUD-first UI (P10-11); then wave 5 = visitor seams (P10-25) and perf/close (P10-18).

### 2026-12-09 13:00

- **Wave 3 done, merged into `phase-10`** (`50150b1`; 1001 tests pass; golden shots 162/161/112/73):
  - **P10-07/08/09:** people are the default (`?robots=1` or Settings → Characters for robots/simple shapes); six
    human models (3 hairstyles per body, ≤ 6k triangles, 0.92 MB total); skin, hair and shirt colour per agent from its
    seed; seating and arm layers fixed (found three latent `rig.ts` bugs, incl. T-pose leftovers that probably caused the
    pale collar bits). Blinking and stride matching are still open sub-tasks.
  - **P10-24:** click a waiting agent → its request card opens next to it (same card, never cloned; Esc closes it;
    pins to an edge with "Center camera" when off screen; closes when the request is resolved elsewhere).
  - **P10-27:** `PlayerCommand` + pure `dispatch` (queues steps; they run once P10-17 lands).
- Follow-ups noted: `J` should also open the card; the Boss is always male (BossLook has no body field); `?humans=1` in
  `docs/spikes/humans.md` is historical.
- **Next (wave 4):** P10-17 walk mode + Boss step runner, P10-14 trimmed director, P10-15 presence, P10-16 interactive
  tie-in, P10-11 HUD-first UI. Then wave 5: P10-25 visitor seams, P10-18 perf and close, `v0.2` release notes.

### 2026-12-09 14:20

- **Wave 4, Task 13 (P10-17 UI, P10-16 emits, P10-11 HUD) done on `phase-10`:** `G` walk mode with click-to-walk and a
  fading tile ring, `H` ambient mode, `J` opens the card, the HUD chips, the "Reconnecting…" pill, presence listeners and
  the owner-action emits (after a 2xx only). With Task 12 this completes P10-14..17 and P10-11 (two sub-items open:
  SVG sprite icons, sidebar collapsed by default).

### 2026-12-09 15:30

- **Wave 5 done on `phase-10`: P10-25 visitor seams and P10-18 performance and close.** That finishes every v0.2 slice
  except the two moved after v0.2 (P10-04 post-fx, P10-10 theme refresh).
- **P10-25:** `shared/classification.ts` (a `satisfies Record<keyof X, FieldClass>` table per interface, and
  `unclassifiedKeys`, a recursive walk), tested over 120 simulated minutes of the demo office and over a snapshot with
  every optional field; `core/display-names.ts` and Settings → Privacy (Hide project names, Reset local data);
  [ADR 0012](../adr/0012-visitors-non-goals.md). Checked in Chromium on the demo: with the toggle on, no room name or path
  appears in the page's text or its tooltips, the search finds "Room 1" and not the real name, and it survives a reload.
- **P10-18:** `docs/perf.md` v2 (software WebGL, labelled): `medium` 127 draw calls and 519 k triangles at 30 sessions
  (budget 300), `low` 83, robots 127 and 331 k; golden 162/161/112/73; an 8 h soak with the Boss on: heap +0.1 MB,
  the Boss's tick about 0.01 ms per frame, 0 leaks of the Boss into the per-agent state in 864,003 frames. ADRs 0010 to
  0012, "Update (v2)" notes on ADRs 0003, 0005, 0007 and 0009, CHANGELOG `## 0.2.0`, README, ASSETS, CLAUDE.md status.
- **Release preparation:** `npm run release -- 0.2.0` was **not** run (no dry-run flag; it would edit `package.json`, the
  lockfile and the plugin's version). Nothing was tagged or merged. The owner runs the release when happy (see the list at
  the top).
- **Next:** the owner's review (the list at the top); then the release, and P10-04 and P10-10 after it.

### 2026-12-09 15:45: v0.2 work complete, verified, PR open

- All of wave 4 and 5 are done and verified: walk mode, HUD, ambient mode, owner actions send the Boss; privacy seams;
  perf and release documents. A lean team verification found three layout defects and some small issues; all fixed in
  `b20e9d2`. 1134 tests pass; golden shots 162/161/112/73.
- A pull request `phase-10` → `main` is open for you. **It is not merged**: the look is still yours to judge, and the
  release (`npm run release -- 0.2.0`) is yours to run when happy.
- **Everything that needs you is in "Needs the owner" at the top of this file.** Nothing else can move without you,
  except the deferred work: P10-04 post-fx, P10-10 theme refresh, blinking and stride matching, the SVG icon set, and
  the sidebar default.

### 2026-12-10 (people polish and theme refresh, in progress)

- Branch `feat/p10-28-people-polish` (from `phase-10`; PR #14 stays separate). Design:
  `docs/superpowers/specs/2026-12-10-people-and-themes-polish-design.md` (+ Engineer review R1–R11); plan:
  `docs/superpowers/plans/2026-12-10-people-and-themes-polish.md`.
- Two tracks were started in parallel: **people** (Tasks 1→3: stride P10-29, beard + `_BLINK` rebuild P10-30, blinking
  P10-28) in the main checkout, and **themes** (Task 4, P10-10) in a worktree on branch `feat/p10-10-theme-refresh`.
- **If you are resuming:** check `git log` on both branches and `git worktree list`; resume any unfinished agent with
  SendMessage (or start the remaining task from the plan); merge `feat/p10-10-theme-refresh` into
  `feat/p10-28-people-polish` when both are done; run `/team-verify` (lean: QA + UI/UX); then open a PR into
  `phase-10` (stacked on PR #14). Don't merge anything to `main`.

### 2026-12-10 11:00: people polish and theme refresh built, verified, PR open

- **P10-29 stride** (clips follow the real ground speed; clamp 0.6–2.0), **P10-30 hair plus beard** (4 male models, two
  with a beard; `human-m-beard` gone; head/neck skin fix; buzzed hair no longer shows skin flecks), **P10-28 blinking**
  (colour-only lid via a `_BLINK` mask; faint at the closest zoom, not visible at overview zoom), **P10-10 theme refresh**
  (cabin, industrial, startup, traditional; per-theme golden floors; 400x250 WebP thumbnails, 22 KB each).
- Verified (lean team: QA + UI/UX): 1191 tests pass, theme:check passes, golden floors hold for all five themes. QA
  found one minor hardening gap (fixed). The UI/UX review found two must-fixes and six should-fixes; all fixed except
  the sawtooth neckline (documented in `docs/spikes/humans.md`).
- Existing male agents may get a different hairstyle (3 → 4 male models); noted in the CHANGELOG.
- **Next:** the owner's round-1 review (see "Needs the owner"). Then `npm run release -- 0.2.0` and the merges (PR #14
  into `main`, and this PR into `phase-10`, in that order or this one first).

### 2026-12-10: smooth neckline (P10-36, branch `fix/p10-36-neckline`)

- The sawtooth at the neck (and the shirt hem, the wrists and the ankles) is fixed. It was not decimation: a barely
  decimated build had the same teeth. Regions were decided per vertex and then per triangle, so the edge could only
  follow mesh edges, and the pack's neck is a strip of long thin triangles. The pipeline now cuts the triangles along the
  contour where two regions' joint weights are equal (`cutAtContours` in `scripts/assets/pipeline.ts`), so each edge is a
  smooth curve. No shader change, no border locking; every character is still 5,994 to 5,998 triangles, 23 joints, 1
  draw call, 150 to 158 KB. The hands are skin by joint too (a dark patch on the male hand is gone).
- Shots (before on top or left, after below or right): `docs/progress/shots/p10-36-neck-male.png`, `-neck-female.png`,
  `-hem.png`, `-wrist.png`, `-ankle.png` (the necks of all seven models and the rest on one male and one
  female, in the bind pose, close up), and in the office at the
  closest zoom: `-typing-before.png` / `-typing-after.png`, `-walking-before.png` / `-walking-after.png`.
- Needs your eyes: judge the neck on your screen at the closest zoom, especially the female V-neck (a little angular
  after decimation).

### 2026-12-10: P10-04 post-fx on `high` built (branch `feat/p10-04-postfx`)

- GTAO (from the scene's own depth, so no second scene pass), bloom and SMAA on `high`, honoring a theme's `postfx`;
  loaded on demand (`postfx-*.js`, 111.5 kB, 51 kB gzip, only on `high`; eager chunks +7 kB). `low` and `medium` are
  unchanged. Decisions: [ADR 0009](../adr/0009-rendering-tiers-and-light.md) (update); numbers and caveats:
  [docs/perf.md](../perf.md) (software WebGL only).
- Golden floors hold on `high` for all five themes (within about ±8 of `medium`); shots `shots/p10-04-*.png`.
- **Needs the owner:** the look and the frame rate of `high` on a real GPU (`/?stats=1&quality=high`); AO is faint and
  slightly grainy at 1x on flat floors (denoised), which a real display at 1.5x should hide.
