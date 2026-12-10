// The asset pipeline's transforms (P3-01, ADR 0004), on glTF Transform documents. Each one is tested on synthetic
// files in test/assets.test.ts; build.ts chains them for each character profile.
//
// Character budget (ADR 0004): one skinned mesh, one material (colors baked into vertex colors, with a mask for the
// slots a character's appearance recolors), ≤ 25 joints (no fingers), meshopt compression.
import { type AnimationSampler, type Document, type Node, type Primitive, type Skin } from '@gltf-transform/core';
import { EXTMeshoptCompression } from '@gltf-transform/extensions';
import { dedup, meshopt, prune, resample, simplifyPrimitive, weld } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import { decodePng } from './png';

/** Removes KHR_materials_unlit, so the office's lights shade the model. */
export function stripUnlit(doc: Document): void {
  for (const ext of doc.getRoot().listExtensionsUsed()) if (ext.extensionName === 'KHR_materials_unlit') ext.dispose();
}

/** Drops morph targets (facial expressions): a merged character can't keep per-part morphs. */
export function dropMorphTargets(doc: Document): void {
  for (const mesh of doc.getRoot().listMeshes()) {
    for (const prim of mesh.listPrimitives()) for (const t of prim.listTargets()) prim.removeTarget(t);
    mesh.setWeights([]);
  }
}

/**
 * Bakes each primitive's material color into COLOR_0 and marks the vertices of `tintSlots` materials in a `_TINT`
 * attribute (1 = recolored per character), then gives every primitive one shared material.
 */
export function bakeSlots(doc: Document, tintSlots: readonly string[], materialName = 'Character'): void {
  const root = doc.getRoot();
  const buffer = root.listBuffers()[0] ?? doc.createBuffer();
  const shared = doc.createMaterial(materialName).setBaseColorFactor([1, 1, 1, 1]).setRoughnessFactor(0.75).setMetallicFactor(0);
  const old = new Set(root.listMaterials().filter((m) => m !== shared));
  for (const mesh of root.listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      const mat = prim.getMaterial();
      const n = prim.getAttribute('POSITION')!.getCount();
      const [r, g, b] = mat?.getBaseColorFactor() ?? [1, 1, 1, 1];
      const prev = prim.getAttribute('COLOR_0');
      const colors = new Float32Array(n * 3);
      const el: number[] = [];
      for (let i = 0; i < n; i++) {
        const c = prev ? prev.getElement(i, el) : [1, 1, 1];
        colors[i * 3] = (c[0] ?? 1) * r;
        colors[i * 3 + 1] = (c[1] ?? 1) * g;
        colors[i * 3 + 2] = (c[2] ?? 1) * b;
      }
      const tint = new Float32Array(n).fill(mat && tintSlots.includes(mat.getName()) ? 1 : 0);
      prim.setAttribute('COLOR_0', doc.createAccessor().setType('VEC3').setArray(colors).setBuffer(buffer));
      prim.setAttribute('_TINT', doc.createAccessor().setType('SCALAR').setArray(tint).setBuffer(buffer));
      prim.setMaterial(shared);
    }
  }
  for (const m of old) m.dispose();
}

/** Skinned primitives and the skin they use. */
function skinnedPrims(doc: Document): { node: Node; prim: Primitive; skin: Skin }[] {
  const out: { node: Node; prim: Primitive; skin: Skin }[] = [];
  for (const node of doc.getRoot().listNodes()) {
    const skin = node.getSkin();
    const mesh = node.getMesh();
    if (skin && mesh) for (const prim of mesh.listPrimitives()) out.push({ node, prim, skin });
  }
  return out;
}

/**
 * Removes the joints `keep` rejects (finger bones): their vertex weights move to the nearest kept ancestor, the skin
 * and its inverse bind matrices shrink, and animation channels on the removed joints go. Throws if a removed joint has
 * a kept descendant (that would cut the skeleton).
 */
export function trimJoints(doc: Document, keep: (name: string) => boolean): { removed: string[] } {
  const removed = new Set<Node>();
  for (const skin of doc.getRoot().listSkins()) for (const j of skin.listJoints()) if (!keep(j.getName())) removed.add(j);
  const allJoints = new Set(doc.getRoot().listSkins().flatMap((s) => s.listJoints()));
  const keptBelow = (n: Node): Node | null => {
    for (const c of n.listChildren()) {
      if (allJoints.has(c) && !removed.has(c)) return c;
      const deeper = keptBelow(c);
      if (deeper) return deeper;
    }
    return null;
  };
  for (const n of removed) {
    const bad = keptBelow(n);
    if (bad) throw new Error(`joint ${n.getName()} is removed but its descendant ${bad.getName()} is kept`);
  }
  const target = (n: Node, joints: Node[]): number => {
    for (let cur: Node | null = n; cur; cur = cur.getParentNode()) {
      if (!removed.has(cur) && joints.includes(cur)) return joints.indexOf(cur);
    }
    return 0;
  };
  const prims = skinnedPrims(doc);
  for (const skin of doc.getRoot().listSkins()) {
    const joints = skin.listJoints();
    const kept = joints.filter((j) => !removed.has(j));
    const remap = joints.map((j) => kept.indexOf(joints[target(j, joints)]!));
    for (const { prim } of prims.filter((p) => p.skin === skin)) remapWeights(doc, prim, remap);
    const ibm = skin.getInverseBindMatrices();
    if (ibm) {
      const arr = new Float32Array(kept.length * 16);
      const el: number[] = [];
      kept.forEach((j, i) => arr.set(ibm.getElement(joints.indexOf(j), el), i * 16));
      skin.setInverseBindMatrices(doc.createAccessor().setType('MAT4').setArray(arr).setBuffer(ibm.getBuffer()));
    }
    for (const j of joints) if (removed.has(j)) skin.removeJoint(j);
  }
  for (const anim of doc.getRoot().listAnimations()) {
    for (const ch of anim.listChannels()) {
      const node = ch.getTargetNode();
      if (node && removed.has(node)) {
        ch.getSampler()?.dispose();
        ch.dispose();
      }
    }
  }
  const names = [...removed].map((n) => n.getName());
  for (const n of removed) n.dispose();
  return { removed: names };
}

/** Rewrites JOINTS_0/WEIGHTS_0 through `remap` (old joint index → new), keeping the 4 largest weights, normalized. */
function remapWeights(doc: Document, prim: Primitive, remap: number[]): void {
  const J = prim.getAttribute('JOINTS_0');
  const W = prim.getAttribute('WEIGHTS_0');
  if (!J || !W) return;
  const n = J.getCount();
  const joints = new Uint16Array(n * 4);
  const weights = new Float32Array(n * 4);
  const je: number[] = [];
  const we: number[] = [];
  for (let i = 0; i < n; i++) {
    J.getElement(i, je);
    W.getElement(i, we);
    const acc = new Map<number, number>();
    for (let k = 0; k < 4; k++) {
      const w = we[k] ?? 0;
      if (w <= 0) continue;
      const t = remap[je[k] ?? 0] ?? 0;
      acc.set(t, (acc.get(t) ?? 0) + w);
    }
    const top = [...acc.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);
    const sum = top.reduce((s, [, w]) => s + w, 0) || 1;
    top.forEach(([j, w], k) => {
      joints[i * 4 + k] = j;
      weights[i * 4 + k] = w / sum;
    });
    if (!top.length) weights[i * 4] = 1;
  }
  prim.setAttribute('JOINTS_0', doc.createAccessor().setType('VEC4').setArray(joints).setBuffer(J.getBuffer()));
  prim.setAttribute('WEIGHTS_0', doc.createAccessor().setType('VEC4').setArray(weights).setBuffer(W.getBuffer()));
}

// ---------------------------------------------------------------- column-major 4x4 helpers

type Mat4 = number[];

function mul(a: Mat4, b: Mat4): Mat4 {
  const o = new Array<number>(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r]! += a[k * 4 + r]! * b[c * 4 + k]!;
  return o;
}

function invert(m: Mat4): Mat4 {
  // Gauss-Jordan on a row-major copy
  const a = [0, 1, 2, 3].map((r) => [0, 1, 2, 3].map((c) => m[c * 4 + r]!));
  const inv = [0, 1, 2, 3].map((r) => [0, 1, 2, 3].map((c) => (r === c ? 1 : 0)));
  for (let c = 0; c < 4; c++) {
    let p = c;
    for (let r = c + 1; r < 4; r++) if (Math.abs(a[r]![c]!) > Math.abs(a[p]![c]!)) p = r;
    if (Math.abs(a[p]![c]!) < 1e-12) throw new Error('singular matrix');
    [a[c], a[p]] = [a[p]!, a[c]!];
    [inv[c], inv[p]] = [inv[p]!, inv[c]!];
    const d = a[c]![c]!;
    for (let k = 0; k < 4; k++) {
      a[c]![k]! /= d;
      inv[c]![k]! /= d;
    }
    for (let r = 0; r < 4; r++) {
      if (r === c) continue;
      const f = a[r]![c]!;
      for (let k = 0; k < 4; k++) {
        a[r]![k]! -= f * a[c]![k]!;
        inv[r]![k]! -= f * inv[c]![k]!;
      }
    }
  }
  const o = new Array<number>(16);
  for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) o[c * 4 + r] = inv[r]![c]!;
  return o;
}

function apply(m: Mat4, v: number[], w: number): number[] {
  return [0, 1, 2].map((r) => m[r]! * v[0]! + m[4 + r]! * v[1]! + m[8 + r]! * v[2]! + m[12 + r]! * w);
}

/**
 * Turns meshes rigidly parented to a joint (no skin) into skinned meshes of that joint's skin: weight 1 on the joint,
 * vertices moved into bind space (v' = inverse(IBM) · L · v, L = the mesh's transform below the joint). The result
 * looks the same in every pose, and can then be merged with the skinned parts.
 */
export function rigidToSkinned(doc: Document): number {
  const skins = doc.getRoot().listSkins();
  const skin = skins[0];
  if (!skin) return 0;
  const joints = skin.listJoints();
  const ibm = skin.getInverseBindMatrices();
  let converted = 0;
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh();
    if (!mesh || node.getSkin()) continue;
    // the nearest joint above, and the transform from it down to this node
    let L: Mat4 = node.getMatrix();
    let cur = node.getParentNode();
    while (cur && !joints.includes(cur)) {
      L = mul(cur.getMatrix(), L);
      cur = cur.getParentNode();
    }
    if (!cur) continue;
    const j = joints.indexOf(cur);
    const bind = ibm ? (ibm.getElement(j, []) as Mat4) : invert([...cur.getWorldMatrix()]);
    const M = mul(invert(bind), L);
    // normals: inverse transpose of the upper 3x3
    const Mi = invert(M);
    const N: Mat4 = [Mi[0]!, Mi[4]!, Mi[8]!, 0, Mi[1]!, Mi[5]!, Mi[9]!, 0, Mi[2]!, Mi[6]!, Mi[10]!, 0, 0, 0, 0, 1];
    for (const prim of mesh.listPrimitives()) {
      const pos = prim.getAttribute('POSITION')!;
      const nor = prim.getAttribute('NORMAL');
      const n = pos.getCount();
      const P = new Float32Array(n * 3);
      const Nn = new Float32Array(n * 3);
      const el: number[] = [];
      for (let i = 0; i < n; i++) {
        P.set(apply(M, pos.getElement(i, el), 1), i * 3);
        if (nor) {
          const v = apply(N, nor.getElement(i, el), 0);
          const l = Math.hypot(v[0]!, v[1]!, v[2]!) || 1;
          Nn.set([v[0]! / l, v[1]! / l, v[2]! / l], i * 3);
        }
      }
      const buffer = pos.getBuffer();
      prim.setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(P).setBuffer(buffer));
      if (nor) prim.setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(Nn).setBuffer(buffer));
      prim.setAttribute('JOINTS_0', doc.createAccessor().setType('VEC4').setArray(new Uint16Array(n * 4).map((_, k) => (k % 4 === 0 ? j : 0))).setBuffer(buffer));
      prim.setAttribute('WEIGHTS_0', doc.createAccessor().setType('VEC4').setArray(new Float32Array(n * 4).map((_, k) => (k % 4 === 0 ? 1 : 0))).setBuffer(buffer));
    }
    // the vertices are in bind space now: the node itself must not move them
    node.setSkin(skin).setMatrix(IDENTITY as unknown as Parameters<Node['setMatrix']>[0]);
    node.getParentNode()?.removeChild(node);
    for (const scene of doc.getRoot().listScenes()) scene.addChild(node);
    converted++;
  }
  return converted;
}

const IDENTITY: Mat4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

const BASE_ATTRS = ['POSITION', 'NORMAL', 'COLOR_0', '_TINT', 'JOINTS_0', 'WEIGHTS_0'] as const;
const BASE_SIZES: Record<(typeof BASE_ATTRS)[number], number> = { POSITION: 3, NORMAL: 3, COLOR_0: 3, _TINT: 1, JOINTS_0: 4, WEIGHTS_0: 4 };
/** The other custom scalar attributes a primitive carries (`_SKIN`, `_HAIR`: recolour slots, P10-08), besides `_TINT`. */
const extraSlots = (prims: Primitive[]): string[] => [...new Set(prims.flatMap((p) => p.listSemantics()).filter((n) => n.startsWith('_') && n !== '_TINT'))].sort();

/**
 * Merges every skinned primitive into one primitive on one node with one skin (one draw call per character). Joint
 * indices are remapped onto the first skin's joints (all skins must use the same joint nodes). Run after bakeSlots.
 *
 * Skinned vertices live in bind space (glTF ignores a skinned mesh's node transform, and three.js renders them the
 * same way; checked against three's own skinning), so they are copied as they are and the merged node sits at the
 * scene root with no transform.
 */
export function mergeSkinned(doc: Document, name = 'Character'): void {
  const prims = skinnedPrims(doc);
  if (!prims.length) throw new Error('no skinned mesh to merge');
  const skin = prims[0]!.skin;
  const joints = skin.listJoints();
  for (const p of prims) {
    for (const j of p.skin.listJoints()) if (!joints.includes(j)) throw new Error(`skins don't share joint ${j.getName()}`);
    if (p.prim.listTargets().length) throw new Error('drop morph targets before merging');
  }
  const attrs: string[] = [...BASE_ATTRS, ...extraSlots(prims.map((p) => p.prim))];
  const sizeOf = (a: string) => BASE_SIZES[a as (typeof BASE_ATTRS)[number]] ?? 1;
  const count = prims.reduce((s, p) => s + p.prim.getAttribute('POSITION')!.getCount(), 0);
  const indexCount = prims.reduce((s, p) => s + (p.prim.getIndices()?.getCount() ?? p.prim.getAttribute('POSITION')!.getCount()), 0);
  const out = Object.fromEntries(attrs.map((a) => [a, a === 'JOINTS_0' ? new Uint16Array(count * 4) : new Float32Array(count * sizeOf(a))])) as Record<string, Float32Array | Uint16Array>;
  const indices = new Uint32Array(indexCount);
  let base = 0;
  let ib = 0;
  const el: number[] = [];
  for (const { prim, skin: s } of prims) {
    const n = prim.getAttribute('POSITION')!.getCount();
    const local = s.listJoints().map((j) => joints.indexOf(j));
    for (const a of attrs) {
      const acc = prim.getAttribute(a);
      const size = sizeOf(a);
      for (let i = 0; i < n; i++) {
        const v = acc ? acc.getElement(i, el) : a === 'COLOR_0' ? [1, 1, 1] : a === 'WEIGHTS_0' ? [1, 0, 0, 0] : [0, 0, 0, 0];
        for (let k = 0; k < size; k++) out[a]![(base + i) * size + k] = a === 'JOINTS_0' ? (local[v[k] ?? 0] ?? 0) : (v[k] ?? 0);
      }
    }
    const idx = prim.getIndices();
    if (idx) for (let i = 0; i < idx.getCount(); i++) indices[ib++] = idx.getScalar(i) + base;
    else for (let i = 0; i < n; i++) indices[ib++] = base + i;
    base += n;
  }
  const buffer = doc.getRoot().listBuffers()[0]!;
  const prim = doc.createPrimitive().setMaterial(prims[0]!.prim.getMaterial());
  for (const a of attrs) prim.setAttribute(a, doc.createAccessor().setType(sizeOf(a) === 1 ? 'SCALAR' : sizeOf(a) === 3 ? 'VEC3' : 'VEC4').setArray(out[a]!).setBuffer(buffer));
  prim.setIndices(doc.createAccessor().setType('SCALAR').setArray(base > 65535 ? indices : new Uint16Array(indices)).setBuffer(buffer));
  const mesh = doc.createMesh(name).addPrimitive(prim);
  const node = doc.createNode(name).setMesh(mesh).setSkin(skin);
  for (const scene of doc.getRoot().listScenes()) scene.addChild(node);
  const oldMeshes = new Set(prims.map((p) => p.node.getMesh()!));
  const oldSkins = new Set(prims.map((p) => p.skin).filter((s) => s !== skin));
  for (const { node: n } of prims) n.setMesh(null).setSkin(null);
  for (const m of oldMeshes) m.dispose();
  for (const s of oldSkins) s.dispose();
}

// ---------------------------------------------------------------- human characters (P10-01 spike)

/**
 * Reduces every primitive by the same ratio so the document has about `targetTris` triangles (meshopt's simplifier,
 * after welding identical vertices; it may stop above the target where seams or small parts can't collapse). The meshes
 * whose name matches `keep` are left whole and the rest take a bigger cut to pay for them (P10-30: a buzzed cut is a thin
 * cap over the scalp, and at 40% of its triangles it opened skin-coloured holes in the crown).
 */
export async function decimate(doc: Document, targetTris: number, keep?: RegExp): Promise<{ before: number; after: number }> {
  await MeshoptSimplifier.ready;
  const before = budgetOf(doc).triangles;
  if (before > targetTris) {
    await doc.transform(weld());
    const trisOf = (p: Primitive) => Math.floor((p.getIndices()?.getCount() ?? p.getAttribute('POSITION')?.getCount() ?? 0) / 3);
    const prims = doc.getRoot().listMeshes().flatMap((m) => m.listPrimitives().map((p) => ({ p, kept: !!keep && keep.test(m.getName()) })));
    const keptTris = prims.filter((x) => x.kept).reduce((n, x) => n + trisOf(x.p), 0);
    const restTris = prims.filter((x) => !x.kept).reduce((n, x) => n + trisOf(x.p), 0);
    const ratio = Math.min(1, Math.max(0.05, (targetTris - keptTris) / Math.max(1, restTris)));
    for (const x of prims) if (!x.kept) simplifyPrimitive(x.p, { simplifier: MeshoptSimplifier, ratio, error: 1 });
    await doc.transform(prune({ keepAttributes: true }));
  }
  return { before, after: budgetOf(doc).triangles };
}

export interface RegionBakeOptions {
  /** Material name → the regions its texels may snap to (first match wins; default: every region). */
  materials?: [RegExp, string[]][];
  /**
   * Clothes painted by body part: on materials matching `material`, a vertex takes the region its joints' weights favour
   * (a joint matching a pattern votes for that pattern's region), whatever its texel says (the pack's bodies wear
   * underwear, so colour alone can't give a shirt). Where two regions meet, the triangles are cut along the contour where
   * their weights are equal (P10-36), so the edge is a smooth line and not a staircase of triangles.
   */
  clothes?: { material: RegExp; joints: [RegExp, string][] };
  /** Regions marked 1 in `_TINT`: recoloured per character by its seed. */
  tint?: string[];
  /**
   * More recolour slots (P10-08), each its own scalar attribute: `{ _SKIN: ['skin'], _HAIR: ['hair'] }` marks those
   * regions 1 in that attribute (0 elsewhere). The renderer multiplies each slot by a colour.
   */
  slots?: Record<string, string[]>;
  /**
   * The colour a region is baked as, when it differs from the one its texels are classified by (region → '#rrggbb'):
   * a recoloured slot ships neutral, so the renderer's tone multiplies cleanly.
   */
  paint?: Record<string, string>;
}

const srgbToLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const linearToSrgb = (c: number) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);

function hexColor(hex: string): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) throw new Error(`bad colour ${hex}`);
  const v = parseInt(m[1]!, 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}

/**
 * Bakes textured materials into palette regions: each vertex samples its material's base-colour texture at its UV
 * (times the base-colour factor), snaps to the nearest allowed region colour, and gets that colour as COLOR_0 (linear)
 * plus `_TINT`. Every primitive then shares one untextured material, and textures, UVs and extra colour sets go.
 * Returns the vertex count per region.
 */
export function bakeTextureRegions(doc: Document, regions: Record<string, string>, opts: RegionBakeOptions = {}, materialName = 'Character'): Record<string, number> {
  const root = doc.getRoot();
  const names = Object.keys(regions);
  const srgb = Object.fromEntries(names.map((n) => [n, hexColor(regions[n]!)]));
  for (const [, list] of opts.materials ?? []) for (const r of list) if (!srgb[r]) throw new Error(`unknown region ${r}`);
  for (const [, r] of opts.clothes?.joints ?? []) if (!srgb[r]) throw new Error(`unknown region ${r}`);
  for (const list of Object.values(opts.slots ?? {})) for (const r of list) if (!srgb[r]) throw new Error(`unknown region ${r}`);
  for (const r of Object.keys(opts.paint ?? {})) if (!srgb[r]) throw new Error(`unknown region ${r}`);
  const painted = (r: string) => hexColor(opts.paint?.[r] ?? regions[r]!);
  const buffer = root.listBuffers()[0] ?? doc.createBuffer();
  const shared = doc.createMaterial(materialName).setBaseColorFactor([1, 1, 1, 1]).setRoughnessFactor(0.8).setMetallicFactor(0);
  const oldMaterials = new Set(root.listMaterials().filter((m) => m !== shared));
  const images = new Map<object, ReturnType<typeof decodePng>>();
  const counts: Record<string, number> = Object.fromEntries(names.map((n) => [n, 0]));
  const slotNames = Object.keys(opts.slots ?? {});
  const look = (region: string) => {
    const p = painted(region);
    counts[region]!++;
    return {
      color: [srgbToLinear(p[0] / 255), srgbToLinear(p[1] / 255), srgbToLinear(p[2] / 255)],
      tint: opts.tint?.includes(region) ? 1 : 0,
      slots: Object.fromEntries(Object.entries(opts.slots ?? {}).map(([name, list]) => [name, list.includes(region) ? 1 : 0])),
    };
  };
  const done = new Set<Primitive>();
  const el: number[] = [];
  const je: number[] = [];
  const we: number[] = [];
  const nodes = root.listNodes().filter((n) => n.getMesh());
  for (const node of nodes) {
    const skin = node.getSkin();
    for (const prim of node.getMesh()!.listPrimitives()) {
      if (done.has(prim)) continue;
      done.add(prim);
      const mat = prim.getMaterial();
      const matName = mat?.getName() ?? '';
      const allowed = opts.materials?.find(([re]) => re.test(matName))?.[1] ?? names;
      const factor = mat?.getBaseColorFactor() ?? [1, 1, 1, 1];
      const tex = mat?.getBaseColorTexture() ?? null;
      let img: ReturnType<typeof decodePng> | null = null;
      if (tex) {
        if (tex.getMimeType() !== 'image/png') throw new Error(`${matName}: base colour ${tex.getURI()} is ${tex.getMimeType()}, not PNG`);
        img = images.get(tex) ?? decodePng(tex.getImage()!);
        images.set(tex, img);
      }
      const uv = prim.getAttribute('TEXCOORD_0');
      const J = prim.getAttribute('JOINTS_0');
      const W = prim.getAttribute('WEIGHTS_0');
      const clothes = opts.clothes && skin && J && W && opts.clothes.material.test(matName) ? opts.clothes.joints : null;
      const jointNames = skin?.listJoints().map((j) => j.getName()) ?? [];
      const n = prim.getAttribute('POSITION')!.getCount();
      const vertexRegion: string[] = new Array<string>(n);
      // clothes: how much of each region a vertex belongs to (the summed weights of the joints each region owns; the
      // weight of joints no rule names, such as the hand, votes for the region its texel says). splitByRegion cuts along
      // where two regions' memberships are equal, so the edge is a smooth contour, not a staircase of triangles.
      const member = clothes ? new Float32Array(n * names.length) : null;
      for (let i = 0; i < n; i++) {
        let ruledRegion: string | undefined;
        let ruled = 0;
        if (clothes) {
          J!.getElement(i, je);
          W!.getElement(i, we);
          let best = 0;
          for (let k = 1; k < 4; k++) if ((we[k] ?? 0) > (we[best] ?? 0)) best = k;
          ruledRegion = clothes.find(([re]) => re.test(jointNames[je[best] ?? 0] ?? ''))?.[1];
          for (let k = 0; k < 4; k++) {
            const r = (we[k] ?? 0) > 0 ? clothes.find(([re]) => re.test(jointNames[je[k] ?? 0] ?? ''))?.[1] : undefined;
            if (r) {
              member![i * names.length + names.indexOf(r)]! += we[k]!;
              ruled += we[k]!;
            }
          }
        }
        let region = ruledRegion;
        // the texel's region: the vertex's own when no joint rule names it, else the vote of the weight the rules leave over
        if (!region || (member && ruled < 0.999)) {
          let rgb = [255, 255, 255];
          if (img && uv) {
            uv.getElement(i, el);
            const x = Math.min(img.width - 1, Math.floor((((el[0]! % 1) + 1) % 1) * img.width));
            const y = Math.min(img.height - 1, Math.floor((((el[1]! % 1) + 1) % 1) * img.height));
            const o = (y * img.width + x) * 4;
            rgb = [img.rgba[o]!, img.rgba[o + 1]!, img.rgba[o + 2]!];
          }
          const c = rgb.map((v, k) => linearToSrgb(srgbToLinear(v / 255) * (factor[k] ?? 1)) * 255);
          let bestD = Infinity;
          let texel: string | undefined;
          for (const r of allowed) {
            const p = srgb[r]!;
            const d = (p[0] - c[0]!) ** 2 + (p[1] - c[1]!) ** 2 + (p[2] - c[2]!) ** 2;
            if (d < bestD) {
              bestD = d;
              texel = r;
            }
          }
          if (member) member[i * names.length + names.indexOf(texel!)]! += 1 - ruled;
          region ??= texel;
        }
        if (member) {
          // the region with the most weight; the dominant joint's own region wins a tie, so only the edges move
          let top = names.indexOf(region!);
          for (let r = 0; r < names.length; r++) if (member[i * names.length + r]! > member[i * names.length + top]! + 1e-6) top = r;
          region = names[top];
        }
        vertexRegion[i] = region!;
      }
      for (const sem of prim.listSemantics()) if (/^(TEXCOORD_|COLOR_|TANGENT)/.test(sem)) prim.setAttribute(sem, null);
      splitByRegion(doc, prim, vertexRegion, slotNames, look, member ? { names, member } : undefined);
      prim.setMaterial(shared);
    }
  }
  for (const m of oldMaterials) m.dispose();
  for (const t of root.listTextures()) t.dispose();
  return counts;
}

/** How much of each region a vertex belongs to (`member[v * names.length + r]`, each row sums to 1), for the smooth cut. */
interface SoftRegions {
  names: string[];
  member: Float32Array;
}

/** A vertex added on the edge between two source vertices, at `t` of the way from `lo` to `hi`. */
interface EdgeVertex {
  lo: number;
  hi: number;
  t: number;
}

/** The part of an edge's length, from either end, that the cut keeps away from the corners (no zero-area slivers). */
const CUT_MARGIN = 0.05;

/**
 * Where regions meet inside the mesh, cuts the triangles along the contour where the two regions' memberships are equal
 * (P10-36). Giving each triangle one region by its corners left the edge a staircase of whole triangles, and on the
 * pack's long thin neck triangles a sawtooth. Here each edge whose ends belong to two regions gets a vertex where the
 * memberships cross (linear along the edge), and the triangle is split on the line through those vertices, so the
 * region edge follows the smooth membership field. Returns the new triangles (corner indices, where an index past the
 * source vertices is an `edges` entry) and the region of each.
 */
function cutAtContours(corners: number[], vertexRegion: string[], soft: SoftRegions): { tris: number[]; regions: string[]; edges: EdgeVertex[] } {
  const n = vertexRegion.length;
  const R = soft.names.length;
  const m = (v: number, region: string) => soft.member[v * R + soft.names.indexOf(region)]!;
  const edgeKey = new Map<string, number>();
  const edges: EdgeVertex[] = [];
  /** The vertex where the edge a-b changes region (made once per edge, whichever triangle asks first). */
  const crossing = (a: number, b: number): number => {
    const [lo, hi] = a < b ? [a, b] : [b, a];
    const k = `${lo}:${hi}`;
    let id = edgeKey.get(k);
    if (id === undefined) {
      const [rl, rh] = [vertexRegion[lo]!, vertexRegion[hi]!];
      // f > 0 where the lo end's region leads, < 0 where the hi end's does
      const fl = m(lo, rl) - m(lo, rh);
      const fh = m(hi, rl) - m(hi, rh);
      const t = fl - fh > 1e-9 ? fl / (fl - fh) : 0.5;
      id = n + edges.length;
      edges.push({ lo, hi, t: Math.min(1 - CUT_MARGIN, Math.max(CUT_MARGIN, t)) });
      edgeKey.set(k, id);
    }
    return id;
  };
  const tris: number[] = [];
  const regions: string[] = [];
  const push = (a: number, b: number, c: number, r: string) => {
    tris.push(a, b, c);
    regions.push(r);
  };
  for (let t = 0; t + 2 < corners.length; t += 3) {
    const [a, b, c] = [corners[t]!, corners[t + 1]!, corners[t + 2]!];
    const [ra, rb, rc] = [vertexRegion[a]!, vertexRegion[b]!, vertexRegion[c]!];
    if (ra === rb && rb === rc) push(a, b, c, ra);
    else if (ra !== rb && rb !== rc && ra !== rc) {
      // three regions meet: a triangle in each corner, and the middle one takes the region the corners favour most
      const [ab, bc, ca] = [crossing(a, b), crossing(b, c), crossing(c, a)];
      const mid = [ra, rb, rc].reduce((best, r) => (m(a, r) + m(b, r) + m(c, r) > m(a, best) + m(b, best) + m(c, best) ? r : best));
      push(a, ab, ca, ra);
      push(b, bc, ab, rb);
      push(c, ca, bc, rc);
      push(ab, bc, ca, mid);
    } else {
      // two regions: the corner on its own (l) and the other two (p, q), in the triangle's winding order
      const [l, p, q] = ra !== rb && ra !== rc ? [a, b, c] : rb !== ra && rb !== rc ? [b, c, a] : [c, a, b];
      const [x, y] = [crossing(l, p), crossing(l, q)];
      push(l, x, y, vertexRegion[l]!);
      push(x, p, q, vertexRegion[p]!);
      push(x, q, y, vertexRegion[p]!);
    }
  }
  return { tris, regions, edges };
}

type Rows = { arr: Float32Array | Uint16Array; size: number };

/**
 * A primitive's attributes with one more vertex per `edges` entry appended, interpolated between its two ends: normals
 * renormalized, joints and weights merged (the four heaviest, normalized). Float arrays by semantic.
 */
function appendEdgeVertices(prim: Primitive, edges: EdgeVertex[]): Map<string, Rows> {
  const n = prim.getAttribute('POSITION')!.getCount();
  const total = n + edges.length;
  const out = new Map<string, Rows>();
  const el: number[] = [];
  const el2: number[] = [];
  for (const sem of prim.listSemantics()) {
    if (sem === 'JOINTS_0' || sem === 'WEIGHTS_0') continue;
    const acc = prim.getAttribute(sem)!;
    const size = acc.getElementSize();
    const arr = new Float32Array(total * size);
    for (let i = 0; i < n; i++) arr.set(acc.getElement(i, el), i * size);
    edges.forEach((e, k) => {
      acc.getElement(e.lo, el);
      acc.getElement(e.hi, el2);
      const o = (n + k) * size;
      for (let c = 0; c < size; c++) arr[o + c] = el[c]! + (el2[c]! - el[c]!) * e.t;
      if (sem === 'NORMAL') {
        const l = Math.hypot(arr[o]!, arr[o + 1]!, arr[o + 2]!) || 1;
        for (let c = 0; c < 3; c++) arr[o + c]! /= l;
      }
    });
    out.set(sem, { arr, size });
  }
  const J = prim.getAttribute('JOINTS_0');
  const W = prim.getAttribute('WEIGHTS_0');
  if (J && W) {
    const joints = new Uint16Array(total * 4);
    const weights = new Float32Array(total * 4);
    const je: number[] = [];
    const we: number[] = [];
    for (let i = 0; i < n; i++) {
      joints.set(J.getElement(i, je), i * 4);
      weights.set(W.getElement(i, we), i * 4);
    }
    edges.forEach((e, k) => {
      const acc = new Map<number, number>();
      for (const [v, share] of [[e.lo, 1 - e.t], [e.hi, e.t]] as const) {
        J.getElement(v, je);
        W.getElement(v, we);
        for (let c = 0; c < 4; c++) if ((we[c] ?? 0) > 0) acc.set(je[c]!, (acc.get(je[c]!) ?? 0) + we[c]! * share);
      }
      const top = [...acc.entries()].sort((x, y) => y[1] - x[1] || x[0] - y[0]).slice(0, 4);
      const sum = top.reduce((q, [, w]) => q + w, 0) || 1;
      top.forEach(([j, w], c) => {
        joints[(n + k) * 4 + c] = j;
        weights[(n + k) * 4 + c] = w / sum;
      });
    });
    out.set('JOINTS_0', { arr: joints, size: 4 });
    out.set('WEIGHTS_0', { arr: weights, size: 4 });
  }
  return out;
}

/**
 * Gives every triangle one region (the one most of its corners have; the first corner's on a three-way tie) and
 * splits the vertices where regions meet, so a colour or the `_TINT` mask never blends across a triangle: a shirt
 * edge stays a hard line instead of a smear between the tinted and untinted colours. Writes COLOR_0, `_TINT` and the
 * extra `slotNames` attributes. With `soft` memberships (clothes), the triangles where regions meet are cut along the
 * contour first (cutAtContours), so the line is smooth instead of following the mesh's edges.
 */
function splitByRegion(
  doc: Document,
  prim: Primitive,
  vertexRegion: string[],
  slotNames: string[],
  look: (region: string) => { color: number[]; tint: number; slots: Record<string, number> },
  soft?: SoftRegions,
): void {
  const n = vertexRegion.length;
  const idx = prim.getIndices();
  const corners = idx ? Array.from({ length: idx.getCount() }, (_, i) => idx.getScalar(i)) : Array.from({ length: n }, (_, i) => i);
  let tris = corners;
  let triRegion: string[] | null = null;
  let extended: Map<string, Rows> | null = null;
  if (soft) {
    const cut = cutAtContours(corners, vertexRegion, soft);
    tris = cut.tris;
    triRegion = cut.regions;
    if (cut.edges.length) extended = appendEdgeVertices(prim, cut.edges);
  }
  const key = new Map<string, number>();
  const source: number[] = [];
  const regionOf: string[] = [];
  const out = new Uint32Array(tris.length);
  for (let t = 0; t + 2 < tris.length; t += 3) {
    const [a, b, c] = [tris[t]!, tris[t + 1]!, tris[t + 2]!];
    let r: string;
    if (triRegion) r = triRegion[t / 3]!;
    else {
      const [ra, rb, rc] = [vertexRegion[a]!, vertexRegion[b]!, vertexRegion[c]!];
      r = ra === rb || ra === rc ? ra : rb === rc ? rb : ra;
    }
    for (let k = 0; k < 3; k++) {
      const v = tris[t + k]!;
      const id = `${v}:${r}`;
      let ni = key.get(id);
      if (ni === undefined) {
        ni = source.length;
        key.set(id, ni);
        source.push(v);
        regionOf.push(r);
      }
      out[t + k] = ni;
    }
  }
  const buffer = prim.getAttribute('POSITION')!.getBuffer();
  for (const sem of prim.listSemantics()) {
    const acc = prim.getAttribute(sem)!;
    const size = acc.getElementSize();
    const ext = extended?.get(sem);
    const src = ext?.arr ?? acc.getArray()!;
    const Ctor = src.constructor as new (len: number) => typeof src;
    const arr = new Ctor(source.length * size);
    source.forEach((v, i) => arr.set(src.subarray(v * size, v * size + size), i * size));
    prim.setAttribute(sem, doc.createAccessor().setType(acc.getType()).setArray(arr).setNormalized(ext ? false : acc.getNormalized()).setBuffer(buffer));
  }
  const colors = new Float32Array(source.length * 3);
  const tint = new Float32Array(source.length);
  const slots = Object.fromEntries(slotNames.map((n) => [n, new Float32Array(source.length)]));
  regionOf.forEach((r, i) => {
    const l = look(r);
    colors.set(l.color, i * 3);
    tint[i] = l.tint;
    for (const n of slotNames) slots[n]![i] = l.slots[n] ?? 0;
  });
  prim.setAttribute('COLOR_0', doc.createAccessor().setType('VEC3').setArray(colors).setBuffer(buffer));
  prim.setAttribute('_TINT', doc.createAccessor().setType('SCALAR').setArray(tint).setBuffer(buffer));
  for (const n of slotNames) prim.setAttribute(n, doc.createAccessor().setType('SCALAR').setArray(slots[n]!).setBuffer(buffer));
  prim.setIndices(doc.createAccessor().setType('SCALAR').setArray(out).setBuffer(buffer));
}

/**
 * Merges another document's meshes (a hairstyle, already baked) onto this document's skin, every vertex weighted 1
 * to `boneName`. A skinned part keeps its place relative to the bone (v' = inverse(IBM_body) · IBM_part · v); a rigid
 * one is placed from its world matrix relative to the part's own `boneName` node. Returns the primitives added.
 */
export function attachToBone(doc: Document, partDoc: Document, boneName: string): number {
  const skin = doc.getRoot().listSkins()[0];
  if (!skin) throw new Error('the body has no skin');
  const joints = skin.listJoints();
  const jb = joints.findIndex((j) => j.getName() === boneName);
  if (jb < 0) throw new Error(`the body has no joint ${boneName}`);
  const bodyIbm = (skin.getInverseBindMatrices()?.getElement(jb, []) as Mat4 | undefined) ?? invert([...joints[jb]!.getWorldMatrix()]);
  const toBody = invert(bodyIbm);
  const material = doc.getRoot().listMaterials()[0] ?? doc.createMaterial('Character');
  const buffer = doc.getRoot().listBuffers()[0] ?? doc.createBuffer();
  let added = 0;
  for (const node of partDoc.getRoot().listNodes()) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    const partSkin = node.getSkin();
    let M: Mat4;
    if (partSkin) {
      const pj = partSkin.listJoints();
      const jh = pj.findIndex((j) => j.getName() === boneName);
      if (jh < 0) throw new Error(`${node.getName()}: its skin has no joint ${boneName}`);
      const partIbm = (partSkin.getInverseBindMatrices()?.getElement(jh, []) as Mat4 | undefined) ?? invert([...pj[jh]!.getWorldMatrix()]);
      M = mul(toBody, partIbm);
    } else {
      const bone = partDoc.getRoot().listNodes().find((n) => n.getName() === boneName);
      if (!bone) throw new Error(`${node.getName()}: the part has no ${boneName} node`);
      M = mul(toBody, mul(invert([...bone.getWorldMatrix()]), [...node.getWorldMatrix()]));
    }
    const Mi = invert(M);
    const N: Mat4 = [Mi[0]!, Mi[4]!, Mi[8]!, 0, Mi[1]!, Mi[5]!, Mi[9]!, 0, Mi[2]!, Mi[6]!, Mi[10]!, 0, 0, 0, 0, 1];
    const out = doc.createMesh(node.getName());
    for (const prim of mesh.listPrimitives()) {
      const pos = prim.getAttribute('POSITION')!;
      const nor = prim.getAttribute('NORMAL');
      const col = prim.getAttribute('COLOR_0');
      const tin = prim.getAttribute('_TINT');
      const extras = prim.listSemantics().filter((a) => a.startsWith('_') && a !== '_TINT');
      const n = pos.getCount();
      const P = new Float32Array(n * 3);
      const Nn = new Float32Array(n * 3);
      const C = new Float32Array(n * 3).fill(1);
      const T = new Float32Array(n);
      const X = extras.map(() => new Float32Array(n));
      const el: number[] = [];
      for (let i = 0; i < n; i++) {
        P.set(apply(M, pos.getElement(i, el), 1), i * 3);
        if (nor) {
          const v = apply(N, nor.getElement(i, el), 0);
          const l = Math.hypot(v[0]!, v[1]!, v[2]!) || 1;
          Nn.set([v[0]! / l, v[1]! / l, v[2]! / l], i * 3);
        }
        if (col) C.set(col.getElement(i, el).slice(0, 3), i * 3);
        if (tin) T[i] = tin.getScalar(i);
        for (const [k, a] of extras.entries()) X[k]![i] = prim.getAttribute(a)!.getScalar(i);
      }
      const acc = (type: 'SCALAR' | 'VEC3' | 'VEC4', arr: Float32Array | Uint16Array | Uint32Array) => doc.createAccessor().setType(type).setArray(arr).setBuffer(buffer);
      const p = doc.createPrimitive().setMaterial(material);
      p.setAttribute('POSITION', acc('VEC3', P));
      if (nor) p.setAttribute('NORMAL', acc('VEC3', Nn));
      p.setAttribute('COLOR_0', acc('VEC3', C));
      p.setAttribute('_TINT', acc('SCALAR', T));
      for (const [k, a] of extras.entries()) p.setAttribute(a, acc('SCALAR', X[k]!));
      p.setAttribute('JOINTS_0', acc('VEC4', new Uint16Array(n * 4).map((_, k) => (k % 4 === 0 ? jb : 0))));
      p.setAttribute('WEIGHTS_0', acc('VEC4', new Float32Array(n * 4).map((_, k) => (k % 4 === 0 ? 1 : 0))));
      const idx = prim.getIndices();
      const I = idx ? Uint32Array.from({ length: idx.getCount() }, (_, i) => idx.getScalar(i)) : Uint32Array.from({ length: n }, (_, i) => i);
      p.setIndices(acc('SCALAR', I));
      out.addPrimitive(p);
      added++;
    }
    const placed = doc.createNode(node.getName()).setMesh(out).setSkin(skin);
    for (const scene of doc.getRoot().listScenes()) scene.addChild(placed);
  }
  return added;
}

// ---------------------------------------------------------------- quaternions ([x, y, z, w], glTF order)

type Quat = [number, number, number, number];
type Vec3 = [number, number, number];

function qmul(a: Quat, b: Quat): Quat {
  return [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
  ];
}
const qinv = (q: Quat): Quat => [-q[0], -q[1], -q[2], q[3]];
function qrot(q: Quat, v: Vec3): Vec3 {
  const r = qmul(qmul(q, [v[0], v[1], v[2], 0]), qinv(q));
  return [r[0], r[1], r[2]];
}
function qnorm(q: Quat): Quat {
  const l = Math.hypot(...q) || 1;
  return [q[0] / l, q[1] / l, q[2] / l, q[3] / l];
}
function slerp(a: Quat, b: Quat, u: number): Quat {
  let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
  const s = d < 0 ? -1 : 1;
  d = Math.abs(d);
  if (d > 0.9995) return qnorm(a.map((v, i) => v + (s * b[i]! - v) * u) as Quat);
  const th = Math.acos(d);
  const wa = Math.sin((1 - u) * th) / Math.sin(th);
  const wb = (s * Math.sin(u * th)) / Math.sin(th);
  return a.map((v, i) => v * wa + b[i]! * wb) as Quat;
}

/** A channel's value at time t (LINEAR or STEP; clamped at both ends). */
function sampleAt(sampler: AnimationSampler, t: number): number[] {
  const input = sampler.getInput()!;
  const output = sampler.getOutput()!;
  const interp = sampler.getInterpolation();
  if (interp === 'CUBICSPLINE') throw new Error('CUBICSPLINE animation is not supported');
  const n = input.getCount();
  let i = 0;
  while (i < n - 1 && input.getScalar(i + 1) <= t) i++;
  const a: number[] = output.getElement(i, []);
  if (i >= n - 1 || interp === 'STEP') return a;
  const t0 = input.getScalar(i);
  const t1 = input.getScalar(i + 1);
  const u = t1 > t0 ? Math.min(1, Math.max(0, (t - t0) / (t1 - t0))) : 0;
  const b: number[] = output.getElement(i + 1, []);
  if (a.length === 4) return slerp(a as Quat, b as Quat, u);
  return a.map((v, k) => v + (b[k]! - v) * u);
}

export interface RetargetOptions {
  /** Source bone → target bone (by node name). */
  bones: Record<string, string>;
  /** Source clip names to bring over (they keep their names). */
  clips: string[];
  /** The hips pair whose translation is carried over, scaled by the ratio of their rest heights. */
  hips: [string, string];
  fps?: number;
}

/**
 * Copies clips from another rig onto this document's skeleton (P10-01: the Universal Animation Library's Rigify
 * skeleton onto the Universal Base Characters' UE-named one). Per frame, each mapped bone's world rotation change
 * from its rest pose is applied to the target bone's rest world rotation, then made local again; both rigs must share
 * a rest pose (both are T-poses here). Unmapped target bones keep their rest pose. Returns the clips added.
 */
export function retargetAnimations(doc: Document, src: Document, opts: RetargetOptions): string[] {
  const fps = opts.fps ?? 30;
  const byName = (d: Document) => new Map(d.getRoot().listNodes().map((n) => [n.getName(), n]));
  const sNodes = byName(src);
  const tNodes = byName(doc);
  const pairs = Object.entries(opts.bones).map(([s, t]) => {
    const sn = sNodes.get(s);
    const tn = tNodes.get(t);
    if (!sn) throw new Error(`retarget: the source has no bone ${s}`);
    if (!tn) throw new Error(`retarget: the target has no bone ${t}`);
    return [sn, tn] as const;
  });
  const srcOf = new Map(pairs.map(([s, t]) => [t, s]));
  type Pose = Map<Node, { r?: Quat; t?: Vec3 }>;
  const world = (n: Node, pose: Pose, memo: Map<Node, { r: Quat; p: Vec3 }>): { r: Quat; p: Vec3 } => {
    const hit = memo.get(n);
    if (hit) return hit;
    const a = pose.get(n);
    const r = a?.r ?? (n.getRotation() as Quat);
    const t = a?.t ?? (n.getTranslation() as Vec3);
    const parent = n.getParentNode();
    let out: { r: Quat; p: Vec3 };
    if (!parent) out = { r, p: t };
    else {
      const pw = world(parent, pose, memo);
      const d = qrot(pw.r, t);
      out = { r: qmul(pw.r, r), p: [pw.p[0] + d[0], pw.p[1] + d[1], pw.p[2] + d[2]] };
    }
    memo.set(n, out);
    return out;
  };
  const restS = new Map<Node, { r: Quat; p: Vec3 }>();
  const restT = new Map<Node, { r: Quat; p: Vec3 }>();
  const none: Pose = new Map();
  for (const [s, t] of pairs) {
    world(s, none, restS);
    world(t, none, restT);
  }
  const sHips = sNodes.get(opts.hips[0]);
  const tHips = tNodes.get(opts.hips[1]);
  if (!sHips || !tHips) throw new Error('retarget: hips not found');
  const k = world(tHips, none, restT).p[1] / world(sHips, none, restS).p[1];
  // target bones in parent-first order
  const order: Node[] = [];
  const visit = (n: Node) => {
    if (srcOf.has(n)) order.push(n);
    for (const c of n.listChildren()) visit(c);
  };
  for (const scene of doc.getRoot().listScenes()) for (const c of scene.listChildren()) visit(c);
  const buffer = doc.getRoot().listBuffers()[0] ?? doc.createBuffer();
  const added: string[] = [];
  for (const name of opts.clips) {
    const clip = src.getRoot().listAnimations().find((a) => a.getName() === name);
    if (!clip) throw new Error(`retarget: the source has no clip ${name}`);
    const duration = Math.max(0, ...clip.listSamplers().map((s) => s.getInput()?.getMax([])[0] ?? 0));
    const frames = Math.max(2, Math.round(duration * fps) + 1);
    const times = Float32Array.from({ length: frames }, (_, i) => (i / (frames - 1)) * duration);
    const rot = new Map(order.map((n) => [n, new Float32Array(frames * 4)]));
    const hipT = new Float32Array(frames * 3);
    const channels = clip.listChannels();
    const prev = new Map<Node, Quat>();
    for (let f = 0; f < frames; f++) {
      const pose: Pose = new Map();
      for (const ch of channels) {
        const n = ch.getTargetNode();
        const path = ch.getTargetPath();
        const sm = ch.getSampler();
        if (!n || !sm || (path !== 'rotation' && path !== 'translation')) continue;
        const v = sampleAt(sm, times[f]!);
        const e = pose.get(n) ?? {};
        if (path === 'rotation') e.r = v as Quat;
        else e.t = v as Vec3;
        pose.set(n, e);
      }
      const ws = new Map<Node, { r: Quat; p: Vec3 }>();
      const wt = new Map<Node, Quat>();
      const targetWorld = (n: Node | null): Quat => {
        if (!n) return [0, 0, 0, 1];
        const hit = wt.get(n);
        if (hit) return hit;
        const s = srcOf.get(n);
        let r: Quat;
        if (s) {
          const delta = qmul(world(s, pose, ws).r, qinv(restS.get(s)!.r));
          r = qmul(delta, restT.get(n)!.r);
        } else r = qmul(targetWorld(n.getParentNode()), n.getRotation() as Quat);
        wt.set(n, r);
        return r;
      };
      for (const n of order) {
        let local = qnorm(qmul(qinv(targetWorld(n.getParentNode())), targetWorld(n)));
        const last = prev.get(n);
        if (last && last[0] * local[0] + last[1] * local[1] + last[2] * local[2] + last[3] * local[3] < 0) local = local.map((v) => -v) as Quat;
        prev.set(n, local);
        rot.get(n)!.set(local, f * 4);
      }
      const sp = world(sHips, pose, ws).p;
      const sr = restS.get(sHips)!.p;
      const parentRest = tHips.getParentNode() ? world(tHips.getParentNode()!, none, restT).r : ([0, 0, 0, 1] as Quat);
      const d = qrot(qinv(parentRest), [(sp[0] - sr[0]) * k, (sp[1] - sr[1]) * k, (sp[2] - sr[2]) * k]);
      const rt = tHips.getTranslation();
      hipT.set([rt[0] + d[0], rt[1] + d[1], rt[2] + d[2]], f * 3);
    }
    const anim = doc.createAnimation(name);
    const input = doc.createAccessor().setType('SCALAR').setArray(times).setBuffer(buffer);
    const add = (n: Node, path: 'rotation' | 'translation', arr: Float32Array) => {
      const s = doc.createAnimationSampler().setInput(input).setOutput(doc.createAccessor().setType(path === 'rotation' ? 'VEC4' : 'VEC3').setArray(arr).setBuffer(buffer)).setInterpolation('LINEAR');
      anim.addSampler(s).addChannel(doc.createAnimationChannel().setTargetNode(n).setTargetPath(path).setSampler(s));
    };
    for (const n of order) add(n, 'rotation', rot.get(n)!);
    add(tHips, 'translation', hipT);
    added.push(name);
  }
  return added;
}

/** Resamples animations, removes duplicates and unused data, and compresses with meshopt. */
export async function optimize(doc: Document): Promise<void> {
  await MeshoptEncoder.ready;
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  await doc.transform(resample(), dedup(), prune({ keepAttributes: true }), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
}

export interface Budget {
  triangles: number;
  joints: number;
  materials: number;
  /** Primitives = draw calls for one instance. */
  primitives: number;
  textures: number;
  animations: string[];
}

export function budgetOf(doc: Document): Budget {
  const root = doc.getRoot();
  let triangles = 0;
  let primitives = 0;
  for (const mesh of root.listMeshes()) {
    for (const p of mesh.listPrimitives()) {
      primitives++;
      triangles += Math.floor((p.getIndices()?.getCount() ?? p.getAttribute('POSITION')?.getCount() ?? 0) / 3);
    }
  }
  return {
    triangles,
    joints: Math.max(0, ...root.listSkins().map((s) => s.listJoints().length)),
    materials: root.listMaterials().length,
    primitives,
    textures: root.listTextures().length,
    animations: root.listAnimations().map((a) => a.getName()),
  };
}

/** The character budget from ADR 0004. Returns the problems found (empty = within budget). */
export function checkCharacterBudget(b: Budget): string[] {
  const out: string[] = [];
  if (b.materials > 1) out.push(`${b.materials} materials (budget 1)`);
  if (b.primitives > 1) out.push(`${b.primitives} draw calls (budget 1)`);
  if (b.joints > 25) out.push(`${b.joints} joints (budget 25)`);
  if (b.triangles > 15_000) out.push(`${b.triangles} triangles (budget 15k)`);
  return out;
}
