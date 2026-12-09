# ADR 0008: Human characters from the Quaternius packs

- **Status:** accepted
- **Date:** 2026-12-09
- **Supersedes:** [ADR 0005](0005-interim-character.md) (the robot as the target default; the rig runtime stays)
- **Evidence:** [docs/spikes/humans.md](../spikes/humans.md) (P10-01)

## Context

ADR 0004 picked Universal Base Characters (UBC) and the Universal Animation Library (UAL) for people. ADR 0005 shipped
RobotExpressive for now, because the UBC pack needs a manual download. The pack is now unzipped locally
(`assets-incoming/`, pinned per file, P10-21). v0.2 needs to know whether humans fit the character budget (≤ 25 joints,
1 draw call, triangles within 2× the robot's at 30 sessions, ≤ 300 draw calls) before P10-07..09 build on them.

The spike found three things the plan didn't assume:

- The UBC bodies have **no animations**, and the UAL's only glTF build (Godot) uses **Rigify bone names** that don't
  match the UBC's UE names. Both rest in the same T-pose.
- The bodies wear **underwear**: their texture only separates skin from dark cloth, so a texture-colour bake can't
  produce clothes.
- The `.gltf` files reference normal maps that **don't exist** in the pack.

## Decision

1. **Humans pass at 6k triangles and become P10-07's input.** At 30 sessions: 155 draw calls (robot 163); 5,997
   triangles per character (1.85× the robot's 3,237); scene triangles 1.45× per character on screen; 23 joints;
   1 material; no textures; 155 KB. At 8k the per-character ratio is 2.47×, over budget.
2. **The pipeline builds humans from the local pack** (`npm run assets:build -- human-m-parted human-f-buns …`, one build per body and hair style):
   - it verifies the pack and reads only pinned files, dropping broken image references;
   - it bakes textures into **palette regions** (skin, hair, top, bottom, shoes, eyes, sclera), one region per
     triangle. Texels snap to the regions their material allows, and **clothes are painted by dominant joint**. `top`
     is the `_TINT` mask, so each agent's shirt keeps the robot's per-seed colour;
   - it merges a hairstyle onto `Head`, and **retargets UAL clips** by bone name map and rest-relative world rotation;
   - it drops fingers and leaf bones (65 → 23 joints), decimates with meshopt, and merges to one mesh.
3. **The renderer's profile mechanism stays as ADR 0005 built it.** Humans are another profile (`human-m.json`,
   `human-f.json`), with UE bone names and UAL clip names.
4. **Humans became the default in P10-07** (the seating and arm-layer fixes; variety follows in P10-08). The robot is
   Settings → Characters → Robots, or `?robots=1`. Humans are 1.55 m tall; the seat offsets and arm tuning are in the
   profiles (`seat`, `arms`).

## Consequences

- The Boss can ship as a human (slices 3 and 4 keep their order).
- P10-07 builds on the region bake: skin, hair and trousers can each become a tint mask (today only `top` is), and
  body × hair × palette gives the variety. Region colours are data in `scripts/assets/sources.ts`.
- P10-08 must fix the seat offset (`seat.back` isn't read by `rig.ts`; the UAL sit clip puts the hips 0.32 m behind the
  root) and the arm-layer amounts per profile, then re-check the pale seams seen on seated agents.
- Building humans needs the pack on the machine (`assets-incoming/`, ~127 MB, not in git) and the UAL zip from
  OpenGameArt (`npm run assets:fetch -- universal-animation-library`, pinned). The committed GLBs are the source of
  truth for everyone else.
- The UAL's paid tier or FBX builds would need a different reader; only the Godot GLB is supported.
- fps on a real GPU is still to be measured by the owner (`/?stats=1`; `?robots=1` for the comparison).

### Consequences added by P10-08 (appearance v2)

- **Variety is body × hair style × skin × hair colour × shirt.** Six models (`human-m-{parted,buzzed,beard}`,
  `human-f-{buns,long,buzzed}`, about 155 KB each, 0.9 MB in all), each still one draw call; the two bodies share
  one profile each (`human-m.json`, `human-f.json`). `core/appearance.ts` picks from the seed; the Boss maps its
  profile's look onto the same tables.
- **Recolour slots are three scalar vertex masks**, `_TINT` (shirt), `_SKIN` and `_HAIR`, flat per triangle and baked
  neutral (skin and hair white); the shader multiplies each mask by its colour. Chosen over separate materials (that
  breaks the 1-draw-call rule) and over one packed `VEC3` mask (that changes every pipeline step and rebuilds the
  robot). A model without `_SKIN`/`_HAIR` (the robot) gets the one-mask shader. `test/assets.test.ts` checks that no
  triangle mixes slots.
- The "beard" style is the pack's beard-only model: it reads as a bald head with a beard.
