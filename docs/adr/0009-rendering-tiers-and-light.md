# ADR 0009: Rendering tiers, tone mapping and day/night light

- **Status:** accepted
- **Date:** 2026-11-08
- **Amends:** [ADR 0003](0003-renderer-and-camera.md) (renderer); changes "post-fx are not drawn in v1" for the `high` tier
- **Plan:** [docs/plans/graphics-and-boss.md](../plans/graphics-and-boss.md)

## Context

The first look was flat: Lambert materials under a fill light and a sun with no shadows, no tone mapping, and a grey
background. Day looked overcast. Night turned every light down at once (fill ×0.5, sun ×0.28, dark rooms at 18%), so
the office was close to unreadable. The windows were flat pale panels.

## Decision

1. **Quality tiers** (`?quality=` or Settings → Graphics quality; the desktop widget is always `low`):
   `low` has no shadows and no environment map (the old look plus tone mapping); `medium` (default) adds a 2048 px
   sun shadow refreshed every second frame and the sky reflections; `high` uses a 4096 px shadow refreshed every frame.
   SSAO, bloom and SMAA were planned for `high` (P10-04); see the update at the end (built).
2. **Tone mapping:** Khronos PBR Neutral, with an exposure per hour. It keeps the theme's colors as authored and rolls
   bright areas off softly. Light tints (dawn, dusk, moon) change the hue of a light, not its brightness
   (`keepLuminance`).
3. **Day and night are light levels, not dimming** (`core/daylight.ts`, pure and tested): by day a strong sun over a
   softer fill; at night a dim fill and moon, a higher exposure, and a per-material *gain* so lit rooms keep
   `nightBrightness` (default 85%, Settings: 40–100%) of their daytime brightness. Floors the tests pin: lit rooms at
   night ≥ 85% (at the default) and unlit ≥ 45% of a lit room's daytime brightness; unlit rooms lose only ~10% by day.
4. **Sun path:** east at sunrise, west at sunset, on the camera's side, at about 55° at noon. A higher sun makes
   shadows so short that the isometric camera never sees them.
5. **Sky and windows:** one sky model (`render3d/sky.ts`: gradient background, a small environment map rebuilt only when
   the sky changes, at most every 2 s). Window glass (`render3d/glass.ts`) reflects it, shows a sun glint that follows
   the sun, and glows warm when its room is lit after dark.
6. **Materials:** the building and furniture stay **Lambert** (vertex colors) for now. Moving them to a light
   Standard/PBR material would add shader cost on every area mesh without a visible gain until the kit has bevels and
   baked AO (P10-05), so it moves there. The glass is already Standard.

## Consequences

- Shadows cost about 20–40 draw calls and double the triangles (35 → 54 draw calls, 40k → 79k triangles for 12
  sessions, `docs/perf.md`). `low` is as cheap as before. The cloud renders in software, so frame times need the user's
  GPU.
- `npm run shot -- --golden` renders four hours and fails when the mean brightness of the building drops below a floor,
  so a later change can't make the office dark again without a test failing.
- The theme's `lighting` values are now midday values that the renderer scales (documented in `docs/themes.md`).
- Open: lamp light pools and a rim light on characters at night (P10-19), post-fx on `high` (P10-04), PBR materials
  (P10-05).

## Update (v2, 2026-12-09)

**The tiers with people.** The default characters are now the human models (about 6 k triangles each against the
robot's 3.2 k), still one draw call each. The tiers kept their meaning, and the numbers moved
([docs/perf.md](../perf.md), measured in software WebGL): at 30 sessions `medium` draws 127 calls and 519 k triangles
(robots: 127 calls, 331 k), `low` 83 calls and 277 k, and `high` the same geometry as `medium` with a larger shadow map
refreshed every frame. All are under the 300 draw-call budget. People cost triangles, not calls, and the shadow pass
draws them a second time, so on an integrated GPU the triangle count is the figure to watch: the owner's frame rates
(`/?stats=1`) are still pending, and a lower-detail model for far characters is the first lever if they fall short.
Post-fx on `high` (SSAO, bloom, SMAA, P10-04) is moved after v0.2. The building and furniture are still Lambert: P10-05
shipped the procedural kit v2 (chamfers, props, baked floor shadows) instead of Standard-lite materials. The v2 colours (the clay-day and lamplight palettes, [docs/art-direction.md](../art-direction.md))
go through the same day/night levels as before.

## Update (P10-04, 2026-12-10): post-fx on `high`

`high` now draws through three's bundled `EffectComposer` (`three/examples/jsm/postprocessing`, no new dependency):
`RenderPass → GTAO → UnrealBloom → OutputPass → SMAA`. A theme's `postfx` (`bloom` strength, `ao`) is honored there;
a pack that says nothing gets `bloom` 0.2 and `ao` on ([docs/themes.md](../themes.md)). The decisions are pure
(`client/src/core/postfx.ts`, tested); `render3d/postfx.ts` is the wiring and `render3d/postfx-host.ts` the always-loaded
switch. Choices worth keeping:

1. **Loaded on demand.** `postfx.ts` is a dynamic import, fetched only on `high` (a separate 111 kB / 51 kB gzip chunk).
   `low` and `medium` call `renderer.render` as before and never instantiate the composer; the eager chunks grew by about 7 kB.
2. **Ambient occlusion from the scene's own depth.** The default GTAO pass draws the whole scene a second time for a
   normal buffer, which would double the draw calls on the costliest tier. Here the scene pass writes a depth texture
   and `SharedDepthGTAO` (a subclass that points GTAO at it each frame) derives the normals from it: no second
   scene pass, draw calls grow only by the full-screen passes (about 15). Glass and effects don't write depth, so
   they don't occlude. Known limit: three's GTAO shader assumes a perspective view direction; with our orthographic
   camera that is slightly off towards the screen's edges, which an AO term tolerates.
3. **Tone mapping and sRGB once, in `OutputPass`**, with the renderer's own Neutral mapping and the hour's exposure (it reads
   them every frame). Everything before it draws into half-float targets, where three applies neither. Two things
   that were drawn outside tone mapping on the other tiers had to be matched by hand: the sky background (drawn as the
   inverse of Neutral at the current exposure, `inverseNeutral`, tested by round trip) and the lamp pools (a gain of
   2, because adding to sRGB values and adding to linear ones are different amounts). Golden brightness on `high`
   is within a few levels of `medium` at every hour (docs/perf.md).
4. **SMAA replaces MSAA.** The canvas is created without multisampling on `high` (the chain's targets would not use
   it), so SMAA always runs with the chain, even when a theme turns both bloom and AO off.
5. **Bloom threshold is judged after exposure** (`bloomThreshold`): about 1.0 by day, 0.8 at night, so by day only real
   highlights glow and by night lamps, screens and window light do.
6. **Pixel ratio cap 1.5 while the chain draws** (2 before): it holds several full-size half-float targets. Resize,
   theme switch, tab hidden (the loop stops), WebGL context loss and restore, and dispose are handled in the host; if
   the chain can't load or the GPU can't render to half-float, the frame is drawn plainly (no anti-aliasing).
7. **Statistics.** `renderer.info` is reset by the host once per frame on `high` (the chain renders several times),
   so `calls` and `triangles` in `/?stats=1` count all passes.

Not done: half-resolution AO (the first lever if `high` is too slow on integrated GPUs), and any frame-rate figure on a
real GPU, which is the owner's to measure (`/?stats=1&quality=high`).
