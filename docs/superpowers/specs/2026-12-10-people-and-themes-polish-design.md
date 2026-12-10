# Design: people polish and the theme refresh (P10-10, P10-28, P10-29, P10-30)

Date: 2026-12-10 · Tier T2 · Size: M overall (three independent pieces, each S or M). Builds on
[the v2 design](2026-12-09-virtual-world-v2-design.md), [ADR 0008](../../adr/0008-human-characters.md),
[docs/spikes/humans.md](../../spikes/humans.md) and [docs/art-direction.md](../../art-direction.md).

The owner asked for all three in one go and pre-approved taking the team's recommended option on open points. Every
point the request didn't settle is marked **(our call)**.

## Intent

v0.2 shipped people, but they still read as mannequins: they never blink, their feet skate while walking, and the
beard model is a bald head with a beard. The four themes other than "modern" were never restyled for the new look,
so switching theme drops the clay-day and lamplight feel. This work closes those gaps without touching how the office
behaves.

## Goals

1. **Blinking (P10-28).** Every person blinks at random intervals (about every 2.5–6 s, jittered per character from its
   seed, sometimes a double blink). It must not cost a draw call, a material, or a joint, and it is off under
   reduced motion.
2. **Stride matching (P10-29).** Walk and run clips play at a speed that matches the character's real ground speed, so
   feet don't skate, and a fast walker's legs move faster. Idle-to-walk transitions don't pop.
3. **Hair plus beard (P10-30).** Male models are `human-m-parted`, `human-m-buzzed`, `human-m-parted-beard`,
   `human-m-buzzed-beard`; the bald "beard-only" model goes away. Each stays at ≤ 6,000 triangles, 1 draw call and
   ≤ 25 joints.
4. **Theme refresh (P10-10).** Cabin, Industrial Loft, Startup and Traditional Office each look right with the clay-day
   and lamplight palettes, the people, and the reserved "needs you" colour, at all four golden hours, with fresh
   picker thumbnails. `npm run theme:check` passes for all five packs.

## Non-goals

- New behaviours, new furniture kinds, new layout templates, or changes to spots and paths (themes never change them).
- Facial animation beyond blinking (no mouth, no eye direction), and any new character body.
- Post-fx on `high` (P10-04), accessories, a female beard (there is none in the pack).
- New third-party assets: the work uses the pack and procedural parts only.

## Anti-goals

The work fails, even if it runs, if:

- blinking or stride changes any agent's status, position, queue or errand (the sim is untouched; both are pure
  presentation in `render3d/rig.ts`);
- a person's draw call, joint or triangle budget grows;
- a theme's refresh breaks `templates.test.ts` spot parity or makes the "needs you" colour hard to see in it;
- the golden brightness floors (140 / 140 / 90 / 55 on `modern`) or any other theme's own floor drop.

## Constraints

- Per character: ≤ 25 joints, 1 draw call, ≤ 6,000 triangles; committed character GLBs ≤ 3 MB in total.
- Theme packs ≤ 15 MB each; CC0 only; ASSETS.md stays current.
- `core/` doesn't import `three`; `render3d/` doesn't mutate the sim.
- Under reduced motion there is no blink animation (eyes stay open).

## Approaches considered

**Blinking**

| Approach | Trade-off | Verdict |
| --- | --- | --- |
| **A. A `_BLINK` vertex mask on the eye vertices; the shader blends the eye colour to the skin colour (and squashes the eye slightly) when closed** | No new mesh, joint or material; works with the one-draw-call merge; reads as a closed lid in this low-poly style. Needs a new mask in the pipeline and a uniform per character (instanced via the existing per-character tint path). | **Chosen (our call)** |
| B. Morph targets (blendshapes) | The pack's heads have none, and the pipeline drops morphs on purpose; authoring them is out of scope. | Rejected |
| C. A separate eyelid mesh on the head bone | A second draw call per character (30 more at 30 agents), and extra joints or hierarchy. | Rejected |

**Stride matching**

| Approach | Trade-off | Verdict |
| --- | --- | --- |
| **A. Scale the clip's time by (real ground speed / the clip's nominal speed), clamped, with a profile field for the nominal speed measured from the clip** | Pure `render3d/rig.ts` change, testable with the real GLBs in Node (the repo already does this in `test/characters.test.ts`). | **Chosen (our call)** |
| B. Change the sim's walking speed to match the clip | Touches behaviour and every sim test; the anti-goal forbids it. | Rejected |

**Hair plus beard**

| Approach | Trade-off | Verdict |
| --- | --- | --- |
| **A. Let a build take a list of hair parts, merge both onto the `Head` bone as today, and tint both with the hair mask** | Small change in `build.ts`/`pipeline.ts`; same one-draw-call result. The beard mesh and a hairstyle share the `hair` region. | **Chosen (our call)** |
| B. Bake one combined hair/beard mesh by hand | Manual art work and no reuse. | Rejected |

**Theme refresh**

| Approach | Trade-off | Verdict |
| --- | --- | --- |
| **A. Restyle each pack's JSON (palette, materials, lighting, kit colours, decor, room variants) and its procedural looks; keep each pack's own character (industrial stays brick and concrete, cabin stays wood), but pull them toward clay-day and lamplight rules** | Data only, no new assets; reviewed through the existing per-theme shots and the preview page. Eye-review is the bottleneck. | **Chosen** |
| B. Redo all packs from the modern pack | Loses what makes the packs different, which is the point of themes. | Rejected |

## Design

### Blinking (P10-28)

- `scripts/assets/pipeline.ts` writes a `_BLINK` vertex mask (1 on the eye mesh's vertices, 0 elsewhere) next to the
  existing `_TINT`, `_SKIN`, `_HAIR` masks. The robot has no eyes and keeps its one-mask shader.
- `render3d/rig.ts`: the shader gets a `uBlink` per-character value (0 open to 1 closed). Closed means the eye and
  sclera colour mix toward the character's skin colour, with a small vertical squash toward the lid line.
- `client/src/render3d/blink.ts` (pure, no three): `blinkAt(seed, t): number`, giving the blink amount from a
  per-character timeline (interval 2.5–6 s, 120–180 ms close and open, a 12% chance of a double blink). It is
  deterministic per seed and time. A `reducedMotion` flag returns 0.
- A sleeping pose (`sleep`, `zzz`) keeps the eyes closed (blink = 1).

### Stride matching (P10-29)

- `shared/character-profile.ts`: optional `clips.walkSpeed` and `clips.runSpeed` (metres per second the clip covers),
  measured at build time from the foot travel of the retargeted clip (or set by hand if measuring is unreliable).
  The robot's values come from the same measurement.
- `render3d/rig.ts`: per frame, the ground speed comes from the change in the character's x and y over `dt`
  (smoothed). `timeScale = clamp(speed / walkSpeed, 0.6, 1.7)` for walk and `speed / runSpeed` for run. Idle and
  seated clips keep timeScale 1.
- A pure helper `strideScale(speed, nominal)` has the clamp and smoothing, and is unit-tested.

### Hair plus beard (P10-30)

- `scripts/assets/sources.ts`: `CharacterBuild.hair` accepts `string | string[]`. Male builds:
  `human-m-parted-beard` (`Hair_SimpleParted` + `Hair_Beard`) and `human-m-buzzed-beard` (`Hair_Buzzed` +
  `Hair_Beard`); the existing `human-m-beard` build is removed.
- `client/src/core/appearance.ts`: the `m` model list changes to the four male models; `BossLook.hair` range grows
  from 0–2 to 0–3 (a loosening, so existing profiles stay valid).
- Triangle budget: each hair part is decimated so a character stays ≤ 6,000 triangles (the body decimation target is
  lowered by the beard's share if needed).

### Theme refresh (P10-10)

- For each of `cabin`, `industrial`, `startup`, `traditional`:
  - check the palette against `tokens.ts` (the "needs you" hue's ΔE ≥ 12 from every accent, already enforced);
  - tune materials and lighting so the day looks like clay (matte, warm, soft) and the evening practicals read as
    lamplight, using each pack's own idiom;
  - make sure the new kit v2 looks (bevels, rounded shapes) and the human characters sit well on the floors and
    furniture (skin and shirt colours aren't lost against the floor, the desk height reads right at 1.55 m);
  - regenerate the picker thumbnails (`npm run shot -- --thumbs`).
- Review surface: `npm run shot -- --themes` and `--golden` per theme, then the owner's eye. Two rounds maximum, as in
  the v2 design.
- Golden floors: `modern` keeps 140 / 140 / 90 / 55; the other themes get their own floors based on their current
  means minus a margin, added to `scripts/shot.mjs` if it only checks `modern` today.

## Tests and checks

- **Blink:** `blinkAt` is deterministic per seed, stays in [0, 1], has intervals within 2.5–6 s over 10 minutes of
  simulated time, and returns 0 under reduced motion; a sleeping pose stays closed.
- **Stride:** `strideScale` clamps; on the real GLBs, the walk clip's foot travel per cycle matches the profile's
  `walkSpeed` within 10%.
- **Beard:** the built `human-m-*-beard` GLBs are ≤ 6,000 triangles, ≤ 25 joints, 1 primitive, no triangle mixes
  recolour slots, and `appearanceFor` covers all four male models in 1,000 seeds.
- **Themes:** `npm run theme:check` for all five; `templates.test.ts` still passes; golden shots at four hours pass
  their floors; `shot --themes` produces five pictures with no page errors.
- **Honesty:** the existing 2-hour honesty test passes unchanged.

## Slices

| # | Slice | IDs |
| --- | --- | --- |
| 1 | Hair plus beard (pipeline list, two builds, appearance list) | P10-30 |
| 2 | Blinking (mask, shader, `blink.ts`) | P10-28 |
| 3 | Stride matching (profile speeds, rig timeScale, helper) | P10-29 |
| 4 | Theme refresh, one pack at a time, with shots | P10-10 |

Slices 1–3 share `rig.ts` and the pipeline, so they run in one engineer, in order. Slice 4 touches only
`themes/*`, thumbnails and `shot.mjs` floors, and can run in parallel with them.

## Left to the builder

- The exact blink timing curve and the squash amount.
- How the clip's nominal speed is measured.
- Which colour and material changes each theme needs: the builder looks at the shots and decides, within each pack's
  character.

## Review changes (Engineer review, 2026-12-10)

Applied as the Engineer recommended; where this section and the text above differ, this section wins.

- **R1 Blink is colour only.** No vertical squash (it would run before skinning and the mesh has no per-eye centre).
  `_BLINK: ['eyes', 'sclera']` joins `HUMAN_SLOTS`; the shader does `mix(color, skin * 0.9, blink)`; `_blink` (GLTFLoader
  lower-cases custom attributes) widens `vSlots` to vec4; bump `customProgramCacheKey`. Eyebrows use the hair material,
  so they stay. **Check first** with a close-up that a blink is visible in the isometric view; if it isn't visible at
  overview zoom, say so in the commit and keep it (it shows at close zoom and in the drawer view).
- **R2 Blink timing is stateful.** A per-character `BlinkState` driven by `dt` (not a pure `blinkAt(seed, t)`, which
  can't keep gaps to 2.5–6 s); uses `reducedMotion()` from `client/src/a11y.ts`; updates the uniform only when the
  character is on screen; `sleep` keeps the eyes closed.
- **R3 Stride speeds are set, not measured in `build.ts`** (there's no animation evaluator there). The constants live
  in `sources.ts` in **office metres** (clip speed × `profile.scale`, and the subagent's 0.86 scale is applied at
  runtime). A test measures the real clip with the three mixer, as `test/characters.test.ts` does, and asserts the
  constants within 10%. Sim speeds: `WALK_SPEED` 1.6 m/s, `RUN_SPEED` 3 m/s, `speedK` 0.92–1.08, some errands 0.8×.
- **R4 Ground speed from position deltas** with a teleport guard (skip a sample when the step is far above
  `RUN_SPEED * dt`, or after `placeAtTile` / an elevator move), smoothing, and use of `r.pending` instead of `dt` for
  the off-screen quarter-rate update. `timeScale` applies to walk and run actions only, and `play()` (`rig.ts:371`)
  resets it to 1 so crossfades don't pop.
- **R5 One asset rebuild.** All six human GLBs are rebuilt once, with the beard variants and `_BLINK` together. Tests
  that skip missing GLBs (`assets.test.ts:~508, ~522`) must assert the files exist, and the mask loop (~525) gets
  `_BLINK`.
- **R6 Profile name.** `human-m-parted-beard` must still map to the `human-m` profile: replace the regex in
  `rig.ts:45` (`RIG_MODELS`) and `test/characters.test.ts:104` with a `^human-[mf]` match, and fix the comment at
  `rig.ts:32`.
- **R7 Replace every `human-m-beard` reference:** `sources.ts`, `appearance.ts`, `appearance.test.ts` (line ~76 pins
  a seed), `assets.test.ts`, `characters.test.ts`, `ASSETS.md`, ADR 0008, `TASKS.md`.
- **R8 Hair counts per body.** `HAIR_STYLE_COUNT` (`shared/profile.ts`) is shared today; make it per body (`m` 4,
  `f` 3) and keep `LOOK_COUNTS` driving the Boss `hair` validation (0–3 is the loosest valid range; a female Boss isn't
  possible today). Existing seeds change hairstyle (3 → 4 male models reshuffles the pick); that's accepted (our call),
  and the pinned test is updated. An old Boss `hair: 2` becomes the first beard variant.
- **R9 Themes.**
  - `GOLDEN` in `scripts/shot.mjs` becomes `GOLDEN_BY_THEME`, and `--golden` loops all five themes with
    `?theme=<id>`. Measure current means first, then set each floor to the mean minus a margin (modern keeps 140 / 140 /
    90 / 55).
  - `client/src/themes/themes.test.ts` pins colours (industrial floor/wall/practical/kit, startup chair…): update them
    deliberately with the retune, and check `seasonal.test.ts` and `rooms-building.test.ts` (both mention cabin).
  - Cabin isn't in the `themes.test.ts` pack list: add it, and keep its `/preview.html?theme=cabin` shot in the review
    surface.
  - Thumbnails (`themes/<id>/thumb.png`, `npm run shot -- --thumbs`) are regenerated once at the end.
- **R10 Order and slices.**
  - **People track** (one engineer, branch `feat/p10-28-people-polish`):
    1. stride (P10-29: pure `rig.ts` + a test, no asset rebuild);
    2. one asset slice: beard variants, `_BLINK`, the profile-name fix, the per-body hair counts, the one rebuild
       (P10-30);
    3. the blink shader and `BlinkState` (P10-28).
  - **Themes track** (separate branch `feat/p10-10-theme-refresh` from this branch, in a worktree): P10-10, one pack
    at a time. Beard and the themes are never in the same slice.
- **R11 Sizes:** stride S; beard + mask S–M (test and reference churn); blink S (eye visibility unproven); themes M–L.
