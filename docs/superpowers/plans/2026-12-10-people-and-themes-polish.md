# People polish and theme refresh Implementation Plan (P10-29, P10-30, P10-28, P10-10)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the people feel alive (stride-matched walking, blinking, a hairstyle together with the beard), and bring
the four non-default themes up to the v0.2 look.

**Architecture:**
- **People track.** Presentation-only changes in `render3d/rig.ts` and the asset pipeline. Characters aren't
  instanced: each is its own `SkinnedMesh` with its own material, so `uBlink` follows the existing `uTint`, `uSkin`
  and `uHair` per-material uniform pattern.
- **Themes track.** Data-only changes in `themes/*`, plus per-theme golden floors in `scripts/shot.mjs`.

**Tech Stack:** TypeScript strict, Three.js r186, `@gltf-transform/*`, Vitest (run from PowerShell), playwright-core.

**Spec:** [docs/superpowers/specs/2026-12-10-people-and-themes-polish-design.md](../specs/2026-12-10-people-and-themes-polish-design.md),
including its "Review changes" R1–R11, which win over the earlier text.

## Global Constraints

- Per character: ≤ 25 joints, 1 draw call, ≤ 6,000 triangles. Committed character GLBs ≤ 3 MB in total. Theme packs ≤
  15 MB. CC0 only; keep `ASSETS.md` current.
- The sim is untouched. `core/` never imports `three`. `render3d/` never mutates the sim. The 2-hour honesty test
  passes unchanged.
- No blink animation under reduced motion (`reducedMotion()` from `client/src/a11y.ts`). Every new UI string goes
  through `t()`.
- Golden floors: `modern` 140 / 140 / 90 / 55; every other theme gets its own floor (see Task 4).
- Run Vitest from PowerShell (`npm test`). Delete only the untracked `sdk/python/__pycache__/*.pyc` before commits
  (the tracked cpython-313 one stays). Before ticking: `npm run typecheck && npm test && npm run build`. Commits:
  `<type>(P10-NN): …` ending with `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`; push after each.

## Review Focus

1. **A teleport or an elevator ride** (a character placed on a tile, or leaving by an elevator) must not produce a
   huge ground-speed sample that spins the legs. Test in Task 1.
2. **The subagent's smaller scale (0.86)** changes its stride. Test in Task 1.
3. **A stale GLB** (rebuilt without `_BLINK`, or still `human-m-beard`) must fail the tests loudly, not skip. Test in
   Task 2.
4. **The off-screen quarter-rate update** must not blink-storm or jump when a character comes back on screen. Test in
   Task 3.
5. **A theme switch with a seated person:** nobody's shirt or skin disappears against the floor in any pack. Check in
   Task 4's shots.

---

## People track (branch `feat/p10-28-people-polish`, in the main checkout)

### Task 1 (P10-29): stride matching

**Files:**
- Modify: `shared/character-profile.ts` (optional `clips.walkSpeed`, `clips.runSpeed`, in office metres per second),
  `scripts/assets/sources.ts` (the constants for `robot`, `human-m`, `human-f`), `client/src/render3d/rig.ts`.
- Create: `client/src/render3d/stride.ts` and `stride.test.ts`.
- Test: `test/characters.test.ts`.

**Interfaces:**
- Produces:
  ```ts
  // render3d/stride.ts (pure, no three)
  export const STRIDE_MIN = 0.6;
  export const STRIDE_MAX = 1.7;
  export class StrideTracker {
    /** Feed the character's world position every update; `elapsed` is the real seconds since the last call. */
    sample(x: number, y: number, elapsed: number, scale: number): void; // x, y in office metres
    reset(): void;                                                       // after a teleport (placeAtTile, elevator)
    speed(): number;                                                      // smoothed ground speed in m/s
  }
  export function strideScale(speed: number, nominal: number): number; // clamp(speed / nominal, STRIDE_MIN, STRIDE_MAX); 1 when nominal <= 0
  ```
  - The tracker skips a sample (and resets) when the step exceeds `3 * RUN_SPEED * elapsed`, and smooths with a short
    exponential filter.

- [ ] **Step 1: Write the failing tests.**
  - `strideScale` clamps both ways and returns 1 for a missing nominal.
  - The tracker ignores a 5 m jump and reports the right speed for a steady 1.6 m/s walk fed at 60 and at 15 Hz.
  - **On the real GLBs** (as `test/characters.test.ts` does with three in Node): the walk clip's foot travel per
    cycle, times the profile scale, matches `walkSpeed` within 10% for the robot, `human-m` and `human-f`; same for run
    (Review Focus 2: the 0.86 subagent scale is applied at runtime, not in the constants).
- [ ] **Step 2: Run them and see them fail. Implement it.**
  - `rig.ts`: `timeScale` is set on walk and run actions only; `play()` resets it to 1 so crossfades don't pop; the
    tracker is reset when a character is placed or enters or leaves an elevator, and the off-screen update uses the
    pending elapsed time, not `dt` (Review Focus 1).
  - Choose the `walkSpeed` and `runSpeed` constants by measuring in the test, then write them into `sources.ts`.
- [ ] **Step 3: Check.** `npm run typecheck && npm test && npm run build`, and a close-up of a walking person at
  `npm run demo` (feet don't skate). Tick P10-29. Commit `feat(P10-29): walk and run clips follow the real ground
  speed` and push.

### Task 2 (P10-30 + the `_BLINK` mask): one asset rebuild

**Files:**
- Modify: `scripts/assets/sources.ts` (`CharacterBuild.hair` accepts `string | string[]`; `human-m-parted-beard`,
  `human-m-buzzed-beard`; remove `human-m-beard`; add `_BLINK: ['eyes', 'sclera']` to `HUMAN_SLOTS`),
  `scripts/assets/build.ts` and `pipeline.ts` (merge a list of hair parts onto `Head`; keep ≤ 6,000 triangles by
  lowering the body's decimation target by the hair's share).
- Modify: `client/src/render3d/rig.ts` (RIG_MODELS and the profile name: `^human-[mf]`), `client/src/core/appearance.ts`
  (the four male models), `shared/profile.ts` (per-body hair counts: `m` 4, `f` 3; `LOOK_COUNTS` keeps driving the
  Boss `hair` range), `ASSETS.md`, `docs/adr/0008-human-characters.md`, `TASKS.md`.
- Modify tests: `client/src/core/appearance.test.ts` (the pinned seed), `test/assets.test.ts` (assert the GLB files
  exist; add `_BLINK` to the mask loop), `test/characters.test.ts` (references, the profile-name regex).
- Output: rebuilt `client/public/assets/characters/human-{m,f}-*.glb` (all six models rebuild once, plus the two new).

- [ ] **Step 1: Write the failing tests** (Review Focus 3):
  - every expected model file exists (the test fails if one is missing, never skips);
  - each has a `_BLINK` attribute with at least one vertex at 1 and the rest at 0, no triangle mixing slots, ≤ 6,000
    triangles, ≤ 25 joints, 1 primitive;
  - `appearanceFor(seed, 'm', models)` covers all four male models in 1,000 seeds, and `'f'` only picks `human-f-*`;
  - the profile-name mapping returns `human-m` for `human-m-parted-beard`;
  - `BossLook.hair` accepts 0–3 and rejects 4.
- [ ] **Step 2: Run them and see them fail. Implement and rebuild.**
  - `npm run assets:build` for every human model: one rebuild.
  - Existing seeds change hairstyle (3 → 4 male models): update the pinned test and say so in the commit body.
- [ ] **Step 3: Look.** A close-up of each male model (`?robots` off): the beard sits under a real hairstyle, no
  gaps at the jaw, nothing floating. Save `docs/progress/shots/p10-30-beards.png`.
- [ ] **Step 4: Check.** All checks, `npm run shot -- --sessions 30` (draw calls < 300). Tick P10-30. Commit
  `feat(P10-30): hairstyle plus beard for the male models (and the _BLINK mask)` and push.

### Task 3 (P10-28): blinking

**Files:**
- Create: `client/src/render3d/blink.ts` and `blink.test.ts`.
- Modify: `client/src/render3d/rig.ts` (the `uBlink` uniform per material, `_blink` attribute, `vSlots` as vec4, a new
  `customProgramCacheKey`).

**Interfaces:**
- Produces:
  ```ts
  // render3d/blink.ts (pure, no three)
  export class BlinkState {
    constructor(seed: number);
    /** `dt` in seconds. Returns 0 (open) to 1 (closed). */
    step(dt: number, opts: { reducedMotion: boolean; asleep: boolean }): number;
  }
  ```
  - The gap between blinks is uniform in 2.5–6 s from the character's own seeded stream; a blink takes about 150 ms (a
    fast close, a slightly slower open); about 12% of blinks are followed by a second one 250 ms later.
  - `asleep` returns 1. `reducedMotion` returns 0 (unless asleep).
- Shader: `mix(color, skin * 0.9, blink)` over the `_BLINK` mask (R1; no squash).

- [ ] **Step 1: Write the failing tests.**
  - Over 10 simulated minutes at 60 Hz, 200 characters' gaps (time between a blink's start and the next) all lie in
    2.5–6 s (double blinks excluded);
  - the output stays in [0, 1], is deterministic per seed, and two seeds differ;
  - reduced motion gives 0 for the whole run; asleep gives 1;
  - a character that was off-screen for 30 s (steps with a big `dt`) produces at most one blink, not a storm
    (Review Focus 4).
- [ ] **Step 2: Run them and see them fail. Implement it.** Update the uniform only when the character is on
  screen. Use `reducedMotion()` from `client/src/a11y.ts`.
- [ ] **Step 3: Check it is visible.** Take close-ups at the closest zoom (and the drawer view), a frame with the eyes
  open and one closed, and look at both. Save `docs/progress/shots/p10-28-blink-open.png` and `-closed.png`.
  - If a blink isn't visible at the overview zoom, that's expected; say so in the commit body. If it isn't visible at
    close zoom either, tune the lid colour mix (not the squash) until it is.
- [ ] **Step 4: Check.** All checks and `npm run shot -- --golden`. Tick P10-28 (note: visibility per zoom).
  Commit `feat(P10-28): the people blink` and push.

---

## Themes track (branch `feat/p10-10-theme-refresh`, from `feat/p10-28-people-polish`, in a git worktree)

### Task 4 (P10-10): theme refresh, one pack at a time

**Files:**
- Modify: `themes/{cabin,industrial,startup,traditional}/theme.json` (and their models only if a model clashes),
  `client/src/themes/themes.test.ts` (the pinned colours, updated deliberately; add cabin to the pack list),
  `client/src/themes/seasonal.test.ts` and `client/src/render3d/rooms-building.test.ts` if they pin cabin values,
  `scripts/shot.mjs` (`GOLDEN` → `GOLDEN_BY_THEME`; `--golden` loops all five themes with `?theme=<id>`),
  `themes/<id>/thumb.png` (regenerated once at the end with `npm run shot -- --thumbs`), `docs/themes.md`,
  `docs/art-direction.md` (a "Themes in v0.2" section).

**Interfaces:**
- Produces: `GOLDEN_BY_THEME: Record<string, { '08:00': number; '13:30': number; '18:30': number; '22:30': number }>` in
  `scripts/shot.mjs`. `modern` keeps 140 / 140 / 90 / 55; for each other theme measure the mean after the refresh and
  set each floor about 12% below it, never below 40.

- [ ] **Step 1: Measure the baseline.** Build, then `npm run shot -- --themes` and a golden shot of each theme at the
  four hours (extend `shot.mjs` first with a `--theme <id>` option or the loop). Save the means in
  `docs/progress/theme-baseline.md`. Look at every picture and write down, per pack, what clashes with the clay-day /
  lamplight rules and the people (shirt and skin colours lost on the floor, harsh saturated walls, practical lights
  too weak at 22:30, the "needs you" colour hard to see).
- [ ] **Step 2: Refresh each pack in turn** (cabin, industrial, startup, traditional), each as its own commit:
  - keep the pack's character (industrial stays brick and concrete, cabin stays wood, startup stays bright and
    neon-accented, traditional stays cubicles and carpet);
  - pull palette, materials, lighting and kit colours toward clay by day (matte, warm, soft contrast) and warm
    practicals at night; keep ΔE ≥ 12 between every accent and the reserved alert hue (`theme:check` enforces it);
  - check the kit v2 shapes read well in the pack, and that seated people (a dark shirt on a dark floor) stay legible;
  - after each pack: `npm run theme:check`, update the pinned colours in `themes.test.ts` deliberately,
    `npm test`, and the pack's golden shots at four hours plus `/preview.html?theme=<id>`; LOOK at them (all four hours)
    before moving on. Save the pack's two best shots as `docs/progress/shots/p10-10-<id>-day.png` and `-night.png`.
- [ ] **Step 3: Set the per-theme floors** from the measured means, wire the `--golden` loop, and run it. Regenerate the
  thumbnails once (`npm run shot -- --thumbs`).
- [ ] **Step 4: Check.** `npm run typecheck && npm test && npm run build && npm run theme:check && npm run shot --
  --themes && npm run shot -- --golden`. Tick P10-10 with a one-line note per pack. Add the owner-review line (round 1
  of 2) to "Needs the owner" in `docs/progress/v2-progress.md`. Commit once per pack as
  `feat(P10-10): refresh the <name> theme`, and a last `feat(P10-10): per-theme golden floors and thumbnails`; push.

---

## Order

- The people track runs Task 1 → 2 → 3 in the main checkout.
- The themes track runs Task 4 in a worktree, in parallel.
- Merge the themes branch into `feat/p10-28-people-polish` after both are done and re-check. Beard and the themes are
  never in the same slice.
