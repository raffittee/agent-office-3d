// npm run assets:build
// Turns fetched sources (assets-src/) into the committed runtime assets (client/public/assets/): one GLB plus a
// profile JSON per character, within the ADR 0004 budget. Fails if a profile names a bone or clip the model lacks.
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { type Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { getBounds } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import type { CharacterProfile } from '../../shared/character-profile';
import { sourcePath, verifyLocal } from './fetch';
import { attachToBone, bakeSlots, bakeTextureRegions, budgetOf, checkCharacterBudget, decimate, dropMorphTargets, mergeSkinned, optimize, retargetAnimations, rigidToSkinned, stripUnlit, trimJoints } from './pipeline';
import { CHARACTERS, type CharacterBuild, isLocal, SOURCES } from './sources';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
export const OUT_DIR = join(root, 'client/public/assets/characters');

export async function io(): Promise<NodeIO> {
  await MeshoptDecoder.ready;
  await MeshoptEncoder.ready;
  return new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
}

type TextureRef = { index: number } & Record<string, unknown>;
interface GltfJson {
  buffers?: { uri?: string }[];
  images?: { uri?: string }[];
  textures?: { source?: number }[];
  materials?: ({ pbrMetallicRoughness?: Record<string, unknown> } & Record<string, unknown>)[];
}

/**
 * Reads a text .gltf from a local pack (P10-01). Only files in `allowed` (paths relative to the .gltf's folder, all
 * pinned and verified) are read: a buffer outside it is an error naming the file; an image outside it (the pack has
 * broken references, e.g. `T_Eye_Normal_png.png`) is dropped with its textures and the material slots using them.
 */
export async function readGltfFolder(nodeIO: NodeIO, path: string, allowed: ReadonlySet<string>): Promise<{ doc: Document; dropped: string[] }> {
  const json = JSON.parse(readFileSync(path, 'utf8')) as GltfJson;
  const dir = dirname(path);
  const resources: Record<string, Uint8Array<ArrayBuffer>> = {};
  const read = (uri: string) => (resources[uri] = new Uint8Array(readFileSync(join(dir, decodeURIComponent(uri)))));
  for (const b of json.buffers ?? []) {
    if (!b.uri || b.uri.startsWith('data:')) continue;
    if (!allowed.has(decodeURIComponent(b.uri))) throw new Error(`${path}: buffer ${b.uri} is not a pinned file`);
    read(b.uri);
  }
  const dropped: string[] = [];
  const keepImage = (json.images ?? []).map((img) => {
    const ok = !!img.uri && !img.uri.startsWith('data:') && allowed.has(decodeURIComponent(img.uri));
    if (ok) read(img.uri!);
    else dropped.push(img.uri ?? '(embedded)');
    return ok;
  });
  // drop the missing images, and every texture and material slot that used them; renumber the rest
  const imageIndex = remap(keepImage);
  json.images = (json.images ?? []).filter((_, i) => keepImage[i]);
  const keepTexture = (json.textures ?? []).map((t) => t.source !== undefined && keepImage[t.source] === true);
  const textureIndex = remap(keepTexture);
  json.textures = (json.textures ?? []).filter((_, i) => keepTexture[i]).map((t) => ({ ...t, source: imageIndex[t.source!] }));
  const fix = (holder: Record<string, unknown> | undefined) => {
    if (!holder) return;
    for (const [k, v] of Object.entries(holder)) {
      if (!k.endsWith('Texture') || !v || typeof v !== 'object') continue;
      const ref = v as TextureRef;
      const next = textureIndex[ref.index];
      if (next === undefined) delete holder[k];
      else ref.index = next;
    }
  };
  for (const m of json.materials ?? []) {
    fix(m);
    fix(m.pbrMetallicRoughness);
  }
  if (!json.images.length) delete json.images;
  if (!json.textures.length) delete json.textures;
  const doc = await nodeIO.readJSON({ json: json as never, resources });
  return { doc, dropped };
}

/** Old index → new index for the kept entries (undefined for the dropped ones). */
function remap(keep: boolean[]): (number | undefined)[] {
  let n = 0;
  return keep.map((k) => (k ? n++ : undefined));
}

/**
 * Reads a source as a glTF document. A local source is verified file by file first (verifyLocal), so the pipeline
 * never builds from a partial or altered pack; `file` picks another pinned .gltf of it than its entry.
 */
export async function readSource(nodeIO: NodeIO, id: string, file?: string): Promise<Document> {
  const s = SOURCES.find((x) => x.id === id);
  if (!s) throw new Error(`unknown source ${id}`);
  if (!isLocal(s)) {
    const src = sourcePath(id);
    if (!existsSync(src)) throw new Error(`${src} is missing; run npm run assets:fetch -- ${id}`);
    return nodeIO.read(src);
  }
  verifyLocal(s);
  const entryDir = s.entry.includes('/') ? s.entry.slice(0, s.entry.lastIndexOf('/') + 1) : '';
  const rel = file ? entryDir + file : s.entry;
  if (!(rel in s.files)) throw new Error(`${id}: ${rel} is not a pinned file`);
  const dir = rel.slice(0, rel.lastIndexOf('/') + 1);
  const allowed = new Set(Object.keys(s.files).filter((f) => f.startsWith(dir) && !f.slice(dir.length).includes('/')).map((f) => f.slice(dir.length)));
  const { doc, dropped } = await readGltfFolder(nodeIO, join(root, s.local, rel), allowed);
  if (dropped.length) process.stdout.write(`  ${id}: ${rel.slice(dir.length)}: dropped missing images ${dropped.join(', ')}
`);
  return doc;
}

export interface BuildOptions {
  /** Overrides the character's triangle target. */
  triangles?: number;
  /** Output folder (default: the committed client/public/assets/characters). */
  out?: string;
  /** Output id (default: the character's id), e.g. human-m-4k for a measurement build. */
  name?: string;
}

async function buildCharacter(c: CharacterBuild, opts: BuildOptions = {}): Promise<void> {
  const nodeIO = await io();
  const doc = await readSource(nodeIO, c.source);
  const names = new Set(doc.getRoot().listNodes().map((n) => n.getName()));
  const missingBones = Object.values(c.profile.bones).filter((b) => !names.has(b)).map((b) => `bone ${b}`);
  if (missingBones.length) throw new Error(`${c.id}: the model lacks ${missingBones.join(', ')}`);

  const scene = doc.getRoot().getDefaultScene() ?? doc.getRoot().listScenes()[0]!;
  const bounds = getBounds(scene);
  const height = bounds.max[1] - bounds.min[1];

  stripUnlit(doc);
  dropMorphTargets(doc);
  let regions = '';
  if (c.bake) {
    const { regions: palette, ...bakeOpts } = c.bake;
    const counts = bakeTextureRegions(doc, palette, bakeOpts);
    if (c.hair) {
      // a hairstyle, and a beard on top of it (P10-30): every part is baked like the body, then merged onto the bone
      for (const file of typeof c.hair.file === 'string' ? [c.hair.file] : c.hair.file) {
        const part = await readSource(nodeIO, c.hair.source, file);
        const hairCounts = bakeTextureRegions(part, palette, bakeOpts);
        for (const [k, v] of Object.entries(hairCounts)) counts[k] = (counts[k] ?? 0) + v;
        attachToBone(doc, part, c.hair.bone);
      }
    }
    regions = Object.entries(counts).filter(([, v]) => v).map(([k, v]) => `${k} ${v}`).join(', ');
  }
  if (c.anim) {
    const { source, ...retarget } = c.anim;
    retargetAnimations(doc, await readSource(nodeIO, source), retarget);
  }
  const clips = new Set(doc.getRoot().listAnimations().map((a) => a.getName()));
  const missingClips = Object.values(c.profile.clips).filter((k): k is string => typeof k === 'string').filter((k) => !clips.has(k)).map((k) => `clip ${k}`);
  if (missingClips.length) throw new Error(`${c.id}: the model lacks ${missingClips.join(', ')}`);
  const { removed } = trimJoints(doc, c.keepJoint);
  if (!c.bake) bakeSlots(doc, c.profile.tintSlots);
  rigidToSkinned(doc);
  const target = opts.triangles ?? c.triangles;
  const dec = target ? await decimate(doc, target, c.keepWhole) : null;
  mergeSkinned(doc);
  await optimize(doc);

  const budget = budgetOf(doc);
  const problems = checkCharacterBudget(budget);
  if (problems.length) throw new Error(`${c.id}: over budget: ${problems.join(', ')}`);
  const outDir = opts.out ?? OUT_DIR;
  const id = opts.name ?? c.id;
  mkdirSync(outDir, { recursive: true });
  const file = `${id}.glb`;
  await nodeIO.write(join(outDir, file), doc);
  // the variants of a body share one profile (P10-08); a measurement build's suffix goes on it too
  const suffix = id.slice(c.id.length);
  const profileId = c.profileName ? c.profileName + suffix : id;
  const profile: CharacterProfile = { file: c.profileFile ? c.profileFile.replace(/\.glb$/, `${suffix}.glb`) : file, asset: c.source, height: +height.toFixed(3), scale: +(c.targetHeight / height).toFixed(4), ...c.profile };
  writeFileSync(join(outDir, `${profileId}.json`), `${JSON.stringify(profile, null, 2)}
`);
  const kb = (statSync(join(outDir, file)).size / 1024).toFixed(0);
  process.stdout.write(
    `${id}: ${budget.triangles} triangles${dec ? ` (from ${dec.before})` : ''}, ${budget.joints} joints (${removed.length} removed), ${budget.materials} material, ${budget.primitives} draw call, ${budget.animations.length} clips, ${kb} KB, height ${height.toFixed(2)} → scale ${profile.scale}${regions ? `; regions (vertices): ${regions}` : ''}
`,
  );
}

/** npm run assets:build [-- <id>…] [--tris <n>] [--out <dir>] [--suffix <s>] */
async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const flag = (k: string) => {
    const i = args.indexOf(k);
    return i >= 0 ? args.splice(i, 2)[1] : undefined;
  };
  const tris = flag('--tris');
  const out = flag('--out');
  const suffix = flag('--suffix') ?? '';
  const ids = args.filter((a) => !a.startsWith('-'));
  let failed = 0;
  for (const c of CHARACTERS.filter((x) => !ids.length || ids.includes(x.id))) {
    try {
      await buildCharacter(c, { triangles: tris ? Number(tris) : undefined, out: out ? resolve(out) : undefined, name: c.id + suffix });
    } catch (err) {
      failed++;
      process.stderr.write(`${(err as Error).message}
`);
    }
  }
  if (failed) process.exitCode = 1;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) void main();
