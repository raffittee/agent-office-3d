# Spike: the human pack (P10-01)

2026-12-09. Can Quaternius's Universal Base Characters (UBC) and Universal Animation Library (UAL) replace the robot
within the character budget? Spike code is production pipeline code (`scripts/assets/`); throwaway inspection scripts
were not kept. Raw numbers: [`humans/results.json`](humans/results.json). Decision: [ADR 0008](../adr/0008-human-characters.md).

**Verdict: pass, at 6k triangles.** 30 sessions (50–55 characters with subagents) draw 155 calls, and each character
has 1.85× the robot's triangles. Faces and hands render whole. Three pose problems are left for P10-07/08 (see the
end of this note), and the fps reading is still the owner's.

## What the pack is (inspected)

| | Male (`Superhero_Male_FullBody`) | Female (`Superhero_Female_FullBody`) |
| --- | --- | --- |
| Meshes | `Eyebrows` 984 tris, `Eyes` 768, body 12,566 | `Eyebrows` 1,480, `Eyes` 768, body 12,812 |
| Materials | `MI_Hair_1`, `MI_Eyes`, `MI_Superhero_Male` | `MI_Hair_2`, `MI_Eyes`, `MI_Superhero_Female` |
| Textures | base colour, normal, roughness 2048², eye 256² | the same |
| Broken references | `T_Hair_1_Normal_png.png`, `T_Eye_Normal_png.png` | `T_Eye_Normal_png.png` |
| Skin | 1 skin, **65 joints**, UE names | the same skeleton |
| Animations | **none** | none |

- **Joints:** `root pelvis spine_01..03 neck_01 Head`, then for each side `clavicle upperarm lowerarm hand` plus 20
  finger joints, and `thigh calf foot ball ball_leaf`. Dropping fingers and `*_leaf` leaves **23** (budget 25).
- **Look:** the bodies wear underwear. The body texture only separates skin (`#c09060` and its shades) from dark cloth
  (`#303030`, at the pelvis and thighs). The hair and eyebrow texture is greyscale (`#909090`), made for tinting.
- **Hair:** `Hairstyles/Rigged to Head Bone/glTF (Godot -Unreal)/`: 6 hairstyles plus 2 eyebrow sets, each skinned to
  the same 65-joint skeleton with all weight on `Head`. `Hair_SimpleParted` is 1,301 triangles. **The attachment
  bone is `Head`.**
- **Scale:** metres, Y up, facing +Z, rest pose a **T-pose**. Heights are 1.82 m (male) and 1.78 m (female).

### The animation library vs the body skeleton

The UAL ships glTF only for Godot (`AnimationLibrary_Godot_Standard.glb`); its Unity and Unreal versions are FBX,
which the pipeline can't read. The Godot rig has **53 joints with Rigify names** (`DEF-hips`, `DEF-spine.001`,
`DEF-upper_arm.L` …), **not** the UBC's UE names. Both rigs rest in a T-pose with near-identical bone frames: the
hips are at 0.917 m vs 0.949 m, and the upper-arm axes match to 0.02. So the clips are **retargeted** in the pipeline
(`retargetAnimations`): per frame, each mapped bone's world rotation change from rest is applied to the target bone's
rest. Hips motion is scaled by the ratio of the hip heights (1.035). The mapping covers 23 bones one to one
(`scripts/assets/sources.ts`, `UAL_TO_UBC`). The UAL zip is now pinned (SHA-256 `18ff1a72…`).

Clips used: `Idle_Loop`, `Walk_Loop`, `Jog_Fwd_Loop`, `Sitting_Idle_Loop`, `Idle_Talking_Loop` (the profile's `yes`)
and `Dance_Loop`. There is still no wave, type or sleep clip; the renderer's procedural layers cover those, as for
the robot.

## The pipeline (what was added)

`npm run assets:build -- human-m human-f` (also `--tris <n> --out <dir> --suffix <s>` for measurement builds):

1. `readSource`: verifies the local pack (`verifyLocal`) and reads only pinned files. Missing images (the broken
   normal-map references) are dropped with their textures and material slots (`readGltfFolder`).
2. `bakeTextureRegions`: each vertex samples its material's base-colour PNG (`decodePng`, new; zlib through
   `fflate`) and snaps to the nearest **allowed** region colour per material: hair → `hair`; eyes → `eyes`/`sclera`;
   body → `skin`/`bottom`. Clothes are painted **by dominant joint**, because the texture alone can't give a shirt:
   spine, clavicle and both arm bones → `top` (long sleeves); pelvis, thigh and calf → `bottom`; foot and ball →
   `shoes`. Each triangle then gets **one** region, with vertices split where regions meet. The first build blended
   colours across boundary triangles, and a shirt edge showed as a pale smear because `_TINT` was interpolated.
   `top` is marked in `_TINT` and recoloured per agent. Textures, UVs and extra colour sets are dropped.
3. `attachToBone`: the hairstyle, baked the same way, is merged onto the body's skin, all weight on `Head`, placed by
   `inverse(IBM_body) · IBM_hair`.
4. `retargetAnimations`: the six UAL clips, sampled at 30 fps.
5. `trimJoints` (65 → 23), `decimate` (weld, then meshopt `simplify` at the same ratio on every part), `mergeSkinned`
   and `optimize`, as for the robot.

| Build | Triangles (from) | Joints | Draw calls | Materials | Textures | Clips | GLB |
| --- | --- | --- | --- | --- | --- | --- | --- |
| robot (baseline) | 3,237 | 23 | 1 | 1 | 0 | 14 | 159 KB |
| human-m 4k | 3,999 (15,619) | 23 | 1 | 1 | 0 | 6 | 139 KB |
| **human-m 6k (shipped)** | **5,997** | 23 | 1 | 1 | 0 | 6 | **155 KB** |
| human-m 8k | 7,996 | 23 | 1 | 1 | 0 | 6 | 170 KB |
| human-f 6k (shipped) | 5,998 (18,344) | 23 | 1 | 1 | 0 | 6 | 159 KB |

The body stays watertight at every level: the only open edges are the hair cards' own borders (91 at 6k, 198 before
decimation).

## Measurements

The same scene for each build: `?mock=1&seed=7&sessions=30&hour=13:30`, overview camera, panels hidden. After 20 s for
the camera to settle, the median of 7 samples of `agentOffice.world.stats()`, 2.5 s apart. 1600×900, Chrome with
**SwiftShader (software WebGL)**: `cpuMs` includes the software rasteriser blocking the render call, so only compare
the rows with each other. The mock keeps spawning subagents, so the character count differs slightly between runs.

| Build | Characters | Draw calls (median, range) | Scene triangles | Per character on screen | vs robot | `cpuMs` | sync (ms) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| robot | 52 | 163 (97–181) | 449,040 | 8,635 | 1.00× | 248 | 31.2 |
| human 4k | 50 | 157 (101–159) | 504,030 | 10,081 | 1.17× | 217 | 39.1 |
| **human 6k** | 55 | **155** (100–171) | 687,752 | 12,505 | **1.45×** | 345 | 60.1 |
| human 8k | 55 | 151 (96–173) | 847,496 | 15,409 | 1.78× | 537 | 68.2 |

"Scene triangles" counts the shadow pass as well, and characters are drawn in both passes.

**Against the budget** (at 30 sessions: ≤ 300 draw calls, triangles within 2× the robot's, no broken faces or hands):

- **Draw calls:** pass at every level. A human is 1 draw call like the robot, so the count doesn't change.
- **Triangles:** per character model, 4k is 1.24× the robot's, 6k 1.85× and **8k 2.47× (fail)**. For the whole
  scene, every level is under 2×, and 8k is close at 1.89× raw.
- **Faces and hands:** whole at 6k (the level inspected close up) at the closest zoom the camera allows, where a face is only a few pixels wide. The
  fingers are merged into the hand (weights moved to `hand_l`/`hand_r`), so hands are rigid, open mitts.

**6k is shipped**: the most detail that passes both readings of the triangle rule.

Screenshots: [`humans/office-30-human-6k.png`](humans/office-30-human-6k.png),
[`humans/office-30-robot.png`](humans/office-30-robot.png) (baseline),
[`humans/closeup-6k-desk.png`](humans/closeup-6k-desk.png) and
[`humans/closeup-6k-desk-back.png`](humans/closeup-6k-desk-back.png).

## Problems found (input for P10-07/08)

1. **Seating offset.** `Sitting_Idle_Loop` puts the hips 0.32 m behind and 0.54 m above the root (at the profile scale), so a seated human
   sits behind the seat point. The profile's `seat.back` exists, but the renderer (`rig.ts`) only reads `seat.up`. The
   spike ships `seat: { back: 0, up: 0 }`; P10-08 should apply `seat.back` (about −0.3 m) or shift the clip.
2. **Arm layers.** The procedural typing and "needs you" layers were tuned for the robot, whose sit clip has the arms
   hanging. The UAL sit clip rests the hands on the thighs, so adding the same pitch raises the arms to about shoulder
   height (`closeup-6k-desk.png`). The layers need per-profile amounts, or a clip with the arms down.
3. **Pale bits at the collar and waist** in the close-ups, on seated agents with those layers on. The mesh data is
   clean (no mixed-tint triangles, no cracks), so this is most likely skin folding under extreme layered poses. Check it
   again once 1 and 2 are fixed.
4. **Scale.** At 1.75 m the humans are 1.46× the robot (1.2 m), and desks look low. P10-07 should pick the height
   together with the furniture scale.
5. Only `human-m` is shown (`?humans=1`). `human-f` is built and committed but not wired; variety (body, skin, hair,
   palette) is P10-07.

## Known issues (P10-30 review)

- **Buzzed hair (fixed).** `Hair_Buzzed` and `Hair_BuzzedFemale` are thin caps (about 830 triangles). Decimated to the body's 40%
  they opened skin-coloured holes in the crown, which read as bald spots at close zoom. The build now leaves those parts whole
  (`keepWhole` in `scripts/assets/sources.ts`) and the body takes a slightly bigger cut to stay at 6,000 triangles
  ([`p10-30-buzzed-fixed.png`](../progress/shots/p10-30-buzzed-fixed.png), before and after).
- **Jagged neckline (fixed, P10-36).** The skin/shirt boundary on the neck was a sawtooth, visible at the closest zoom, and the
  shirt hem, wrists and ankles had the same teeth (the first reading, "decimation ignores the region of a vertex", was wrong).
  Root cause, measured: a build at 14,900 triangles (barely decimated) had the same teeth. Regions were decided per vertex
  (the dominant joint, `neck_` vs `spine_`) and then per triangle, so a region edge could only run along mesh edges, and the
  pack's neck is a strip of long thin triangles whose vertex rows don't line up: the boundary zigzagged from row to row, turning
  by up to 147 degrees at a corner. The two earlier attempts could not work for the same reason (summed weights still decide a
  vertex's whole region; locking borders in the simplifier protects edges that were already jagged).
  **Fix:** `bakeTextureRegions` keeps, for each body vertex, how much of each region it belongs to (the summed weights of the
  joints each region owns), and `splitByRegion` now cuts the triangles where two regions meet along the contour where their
  memberships are equal (`cutAtContours`: a vertex on each such edge where the memberships cross, the triangle split on the
  line through them, joints and weights merged for the new vertices; three regions meeting get a triangle per corner and a
  middle one, so there are no cracks). Each triangle is still one flat region, so the shader, the masks and the "no triangle
  mixes slots" test are unchanged. The cut adds about 600 triangles before decimation (16,219 instead of 15,619 on `human-m-parted`) and meshopt
  then takes them out like any others: 5,994 to 5,998 triangles per character, 23 joints, 1 draw call, 150 to 158 KB (was
  155 to 159), and nothing in the shader changed. **No border locking was needed**: after decimation the neck is still a smooth
  curve, because the new edge runs through vertices on a smooth contour (turning at most 54 degrees at a corner, from 147; the hem
  at most 36, from 144). `test/assets.test.ts` measures this on the committed models. The same change fixed the shirt hem, the
  wrists and the ankles; shots: `docs/progress/shots/p10-36-*.png`.
  Also in P10-36: the hands and fingers are skin by joint, like the head. A dark texel on the male hand used to snap to the
  trouser colour and left a dark patch on a finger (the teeth had made it look like three spikes).

## Not measured here

- **fps on a real GPU.** Open `/?humans=1&stats=1` with 30 sessions on your machine, and compare with `/?stats=1`
  (the robot).
- Load time: the two GLBs add 314 KB, meshopt-compressed.
