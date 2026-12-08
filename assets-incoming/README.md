# assets-incoming

A local drop folder for third-party asset packs that can't be downloaded by a script. It exists for the human
characters of Phase 10 (P10-01, P10-07..09, [ADR 0004](../docs/adr/0004-assets.md)).

**The packs themselves are not committed.** Every sub-folder here is git-ignored: the Standard pack alone is ~127 MB.
The asset pipeline (`npm run assets:build`) reads them from this folder on your machine and commits only the built,
compressed output in `client/public/assets/characters/`. Only this README and the packs' license texts are tracked.

## What goes where

Unzip the pack and drop the whole folder here, keeping its name:

| Folder | What it is | From |
| --- | --- | --- |
| `Universal Base Characters[Standard]/` | The free Standard pack: 2 bodies (`Superhero_Male_FullBody`, `Superhero_Female_FullBody`) as `.gltf` + `.bin` + PNG textures under `Base Characters/Godot - UE/`, and 8 hairstyles under `Hairstyles/` | https://quaternius.itch.io/universal-base-characters |
| `Universal Animation Library[Standard]/` | Optional: the animation pack, if `npm run assets:fetch` can't reach it | Quaternius, Universal Animation Library |

The pack has **no `.glb` files**: glTF here is the text `.gltf` plus a `.bin` buffer and PNG textures, and the
pipeline reads that form directly. Leave the folder structure as the zip has it.

## License

Quaternius publishes these packs under CC0 1.0 ([LICENSE-universal-base-characters.txt](LICENSE-universal-base-characters.txt),
copied from the pack). Every asset that ends up in the repo is also listed in [ASSETS.md](../ASSETS.md).
