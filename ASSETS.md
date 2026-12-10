# Assets

Every third-party asset used by Agent Office: models, animations, textures, sounds. Only CC0 or similarly permissive
licenses (CLAUDE.md › Conventions › Assets). Add a row **before** committing a file. CI checks this list from P3-01
on.

## Selected sources

Evaluated in the P0-07 spike ([docs/spikes/assets.md](docs/spikes/assets.md), [ADR 0004](docs/adr/0004-assets.md))
and P3-01 ([ADR 0005](docs/adr/0005-interim-character.md)). `npm run assets:fetch` downloads them into `assets-src/`
(git-ignored, checked against a pinned SHA-256); `npm run assets:build` writes the committed files below. Packs that
can't be downloaded by a script (Universal Base Characters) are unzipped by hand into `assets-incoming/` (git-ignored,
see [its README](assets-incoming/README.md)); `npm run assets:fetch -- ubc-male ubc-female ubc-hair` checks every file
the pipeline reads against its own pinned SHA-256 (`scripts/assets/sources.ts`) and copies nothing.

| Asset | Source URL | Author | License | Used for | Committed files |
| --- | --- | --- | --- | --- | --- |
| Universal Animation Library [Standard] | https://opengameart.org/content/universal-animation-library · https://quaternius.com/packs/universalanimationlibrary.html | Quaternius | CC0 1.0 | Character animation clips (retargeted into the human characters, P10-01) | `client/public/assets/characters/human-m-parted.glb`, `client/public/assets/characters/human-m-buzzed.glb`, `client/public/assets/characters/human-m-parted-beard.glb`, `client/public/assets/characters/human-m-buzzed-beard.glb`, `client/public/assets/characters/human-f-buns.glb`, `client/public/assets/characters/human-f-long.glb`, `client/public/assets/characters/human-f-buzzed.glb` |
| Universal Base Characters [Standard] | https://quaternius.itch.io/universal-base-characters (local sources `ubc-male`, `ubc-female`, `ubc-hair`) | Quaternius | CC0 1.0 | Character bodies and hair (P10-01 spike, ADR 0008) | `client/public/assets/characters/human-m-parted.glb`, `client/public/assets/characters/human-m-buzzed.glb`, `client/public/assets/characters/human-m-parted-beard.glb`, `client/public/assets/characters/human-m-buzzed-beard.glb`, `client/public/assets/characters/human-f-buns.glb`, `client/public/assets/characters/human-f-long.glb`, `client/public/assets/characters/human-f-buzzed.glb` |
| Furniture Kit 2.0 | https://kenney.nl/assets/furniture-kit | Kenney (www.kenney.nl) | CC0 1.0 | Furniture for all themes | — |
| RobotExpressive | https://github.com/mrdoob/three.js/tree/r180/examples/models/gltf/RobotExpressive (license in its README.md) | Tomás Laulhé (Quaternius); modifications by Don McCurdy | CC0 1.0 | Default rigged character (ADR 0005) | `client/public/assets/characters/robot.glb` |

## Committed files

| Path | Asset | License |
| --- | --- | --- |
| `client/public/assets/characters/robot.glb` | RobotExpressive, processed by `scripts/assets/` (merged to one mesh and material, finger bones and face morphs removed, meshopt) | CC0 1.0 |
| `client/public/assets/characters/human-m-parted.glb` | Universal Base Characters `Superhero_Male_FullBody` + `Hair_SimpleParted`, with six Universal Animation Library clips retargeted onto it; processed by `scripts/assets/` (textures baked into palette regions, skin, hair and shirt as recolour masks, eyes as a blink mask, finger and leaf bones removed, decimated to 6k triangles, one mesh and material, meshopt) | CC0 1.0 |
| `client/public/assets/characters/human-m-buzzed.glb` | Universal Base Characters `Superhero_Male_FullBody` + `Hair_Buzzed`, processed the same way as `human-m-parted.glb` (P10-08) | CC0 1.0 |
| `client/public/assets/characters/human-m-parted-beard.glb` | Universal Base Characters `Superhero_Male_FullBody` + `Hair_SimpleParted` + `Hair_Beard`, processed the same way as `human-m-parted.glb`; replaces the bald beard-only `human-m-beard.glb` (P10-30) | CC0 1.0 |
| `client/public/assets/characters/human-m-buzzed-beard.glb` | Universal Base Characters `Superhero_Male_FullBody` + `Hair_Buzzed` + `Hair_Beard`, processed the same way as `human-m-parted.glb` (P10-30) | CC0 1.0 |
| `client/public/assets/characters/human-f-buns.glb` | Universal Base Characters `Superhero_Female_FullBody` + `Hair_Buns`, processed the same way as `human-m-parted.glb` (P10-08) | CC0 1.0 |
| `client/public/assets/characters/human-f-long.glb` | Universal Base Characters `Superhero_Female_FullBody` + `Hair_Long`, processed the same way as `human-m-parted.glb` (P10-08) | CC0 1.0 |
| `client/public/assets/characters/human-f-buzzed.glb` | Universal Base Characters `Superhero_Female_FullBody` + `Hair_BuzzedFemale`, processed the same way as `human-m-parted.glb` (P10-08) | CC0 1.0 |
| `client/public/assets/characters/human-m.json`, `human-f.json`, `robot.json` | Own work: the rig profiles (bone names, clip names, seat offset and arm layers per model) that `scripts/assets/` writes next to the character models; data about the models above, no third-party content | CC0 1.0 |
| `assets-incoming/LICENSE-universal-base-characters.txt` | The Universal Base Characters' licence text (Quaternius, CC0 1.0), kept as the proof of the licence; the pack itself is git-ignored | CC0 1.0 |
| `themes/cabin/models/cactus.glb` | Own work: a potted cactus generated by `scripts/themes/example-models.ts` | CC0 1.0 |
| `themes/cabin/models/side-table.glb` | Own work: a round side table generated by `scripts/themes/example-models.ts` | CC0 1.0 |
| `themes/cabin/thumb.webp` | Own work: a screenshot of the office in this theme, rendered by `npm run shot -- --thumbs` | CC0 1.0 |
| `themes/industrial/thumb.webp` | Own work: a screenshot of the office in this theme, rendered by `npm run shot -- --thumbs` | CC0 1.0 |
| `themes/modern/thumb.webp` | Own work: a screenshot of the office in this theme, rendered by `npm run shot -- --thumbs` | CC0 1.0 |
| `themes/startup/thumb.webp` | Own work: a screenshot of the office in this theme, rendered by `npm run shot -- --thumbs` | CC0 1.0 |
| `themes/traditional/thumb.webp` | Own work: a screenshot of the office in this theme, rendered by `npm run shot -- --thumbs` | CC0 1.0 |

## Desktop app icons

| File | Source | License |
| --- | --- | --- |
| `desktop/assets/icon.png`, `icon.ico`, `tray.png`, `tray-alert.png`, `overlay.png` | Original artwork drawn by `desktop/tools/make-icon.mjs` (an isometric cube, a lamp dot, a red alert dot). Nothing third-party. | MIT, same as the project |

