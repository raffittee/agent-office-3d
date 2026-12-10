// The asset pipeline (P3-01): its transforms on synthetic models, and the checks over committed assets (every file
// listed in ASSETS.md, characters within the ADR 0004 budget).
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Document, type Node, type Primitive } from '@gltf-transform/core';
import { dequantize } from '@gltf-transform/functions';
import { zlibSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { listAssetFiles, listedFiles, summariseGlb } from '../scripts/assets/check';
import { sha256, sourcePath, verifyLocal } from '../scripts/assets/fetch';
import { isLocal, type LocalSource, SOURCES } from '../scripts/assets/sources';
import { decodePng } from '../scripts/assets/png';
import { io, readGltfFolder } from '../scripts/assets/build';
import { attachToBone, bakeSlots, bakeTextureRegions, budgetOf, checkCharacterBudget, decimate, mergeSkinned, retargetAnimations, rigidToSkinned, trimJoints } from '../scripts/assets/pipeline';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
/** The body × hair-style models (P10-08): one GLB each, sharing one profile per body. */
const HUMAN_MODELS = ['human-m-parted', 'human-m-buzzed', 'human-m-parted-beard', 'human-m-buzzed-beard', 'human-f-buns', 'human-f-long', 'human-f-buzzed'];

/**
 * A tiny character: a skeleton root → hand → finger, a skinned "body" (two materials) weighted to the hand and finger,
 * and a rigid "hat" parented to the root joint, offset by (0, 2, 0).
 */
function makeCharacter(): { doc: Document; joints: Node[] } {
  const doc = new Document();
  const buffer = doc.createBuffer();
  const scene = doc.createScene();
  const rootJ = doc.createNode('Root').setTranslation([0, 1, 0]);
  const hand = doc.createNode('Hand').setTranslation([1, 0, 0]);
  const finger = doc.createNode('Finger').setTranslation([0.5, 0, 0]);
  rootJ.addChild(hand);
  hand.addChild(finger);
  scene.addChild(rootJ);
  const joints = [rootJ, hand, finger];
  // inverse bind matrices = inverse of the joints' rest world transforms (pure translations here)
  const worlds = [
    [0, 1, 0],
    [1, 1, 0],
    [1.5, 1, 0],
  ];
  const ibm = new Float32Array(48);
  worlds.forEach(([x, y, z], i) => ibm.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -x!, -y!, -z!, 1], i * 16));
  const skin = doc.createSkin('Skin').setInverseBindMatrices(doc.createAccessor().setType('MAT4').setArray(ibm).setBuffer(buffer));
  for (const j of joints) skin.addJoint(j);
  const tri = (pos: number[], j: number[], w: number[], mat: string) =>
    doc
      .createPrimitive()
      .setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(new Float32Array(pos)).setBuffer(buffer))
      .setAttribute('JOINTS_0', doc.createAccessor().setType('VEC4').setArray(new Uint16Array(j)).setBuffer(buffer))
      .setAttribute('WEIGHTS_0', doc.createAccessor().setType('VEC4').setArray(new Float32Array(w)).setBuffer(buffer))
      .setMaterial(doc.createMaterial(mat).setBaseColorFactor(mat === 'Main' ? [1, 0, 0, 1] : [0.2, 0.2, 0.2, 1]));
  const body = doc
    .createMesh('Body')
    .addPrimitive(tri([1, 1, 0, 1.5, 1, 0, 1, 1.5, 0], [1, 0, 0, 0, 2, 0, 0, 0, 1, 2, 0, 0], [1, 0, 0, 0, 1, 0, 0, 0, 0.5, 0.5, 0, 0], 'Main'))
    .addPrimitive(tri([0, 1, 0, 0.2, 1, 0, 0, 1.2, 0], [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0], 'Dark'));
  scene.addChild(doc.createNode('BodyNode').setMesh(body).setSkin(skin));
  const hatPrim = doc
    .createPrimitive()
    .setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(new Float32Array([0, 0, 0, 0.1, 0, 0, 0, 0.1, 0])).setBuffer(buffer))
    .setMaterial(doc.getRoot().listMaterials()[1]!);
  rootJ.addChild(doc.createNode('Hat').setTranslation([0, 2, 0]).setMesh(doc.createMesh('Hat').addPrimitive(hatPrim)));
  return { doc, joints };
}

describe('asset pipeline', () => {
  it('trims finger joints: weights move to the nearest kept ancestor, the skin and its matrices shrink', () => {
    const { doc } = makeCharacter();
    const { removed } = trimJoints(doc, (n) => n !== 'Finger');
    expect(removed).toEqual(['Finger']);
    const skin = doc.getRoot().listSkins()[0]!;
    expect(skin.listJoints().map((j) => j.getName())).toEqual(['Root', 'Hand']);
    expect(skin.getInverseBindMatrices()!.getCount()).toBe(2);
    const prim = doc.getRoot().listMeshes()[0]!.listPrimitives()[0]!;
    // vertex 1 was all Finger → now all Hand (index 1); vertex 2 was half Hand, half Finger → all Hand
    expect(prim.getAttribute('JOINTS_0')!.getElement(1, [] as number[])[0]).toBe(1);
    expect(prim.getAttribute('WEIGHTS_0')!.getElement(2, [] as number[])).toEqual([1, 0, 0, 0]);
  });

  it('refuses to cut the skeleton (a removed joint above a kept one)', () => {
    const { doc } = makeCharacter();
    expect(() => trimJoints(doc, (n) => n !== 'Hand')).toThrow(/Finger is kept/);
  });

  it('bakes material colors into vertex colors with a tint mask, and leaves one material', () => {
    const { doc } = makeCharacter();
    bakeSlots(doc, ['Main']);
    expect(doc.getRoot().listMaterials().map((m) => m.getName())).toEqual(['Character']);
    const [main, dark] = doc.getRoot().listMeshes()[0]!.listPrimitives();
    expect(main!.getAttribute('COLOR_0')!.getElement(0, [] as number[])).toEqual([1, 0, 0]);
    expect(main!.getAttribute('_TINT')!.getScalar(0)).toBe(1);
    expect(dark!.getAttribute('_TINT')!.getScalar(0)).toBe(0);
  });

  it('turns a rigid part into a skinned one that lands where it was (bind space), then merges everything into one draw call', () => {
    const { doc } = makeCharacter();
    trimJoints(doc, (n) => n !== 'Finger');
    bakeSlots(doc, ['Main']);
    expect(rigidToSkinned(doc)).toBe(1);
    mergeSkinned(doc);
    const b = budgetOf(doc);
    expect(b).toMatchObject({ materials: 1, primitives: 1, joints: 2 });
    expect(checkCharacterBudget(b)).toEqual([]);
    // the hat (rigid under Root at +2) sits at Root's rest position + (0, 2, 0) = (0, 3, 0) in bind space
    const prim = doc.getRoot().listMeshes()[0]!.listPrimitives()[0]!;
    const pos = prim.getAttribute('POSITION')!;
    const all = Array.from({ length: pos.getCount() }, (_, i) => (pos.getElement(i, [] as number[]) as number[]).map((v) => +v.toFixed(4)));
    expect(all).toContainEqual([0, 3, 0]);
    expect(all).toContainEqual([0.1, 3, 0]);
    // and it is weighted to Root only
    const k = all.findIndex((p) => p[1] === 3);
    expect(prim.getAttribute('JOINTS_0')!.getElement(k, [] as number[])[0]).toBe(0);
    expect(prim.getAttribute('WEIGHTS_0')!.getElement(k, [] as number[])).toEqual([1, 0, 0, 0]);
  });

  it('flags a character over budget', () => {
    expect(checkCharacterBudget({ triangles: 20_000, joints: 53, materials: 2, primitives: 14, textures: 0, animations: [] })).toHaveLength(4);
  });
});

describe('local asset sources (P10-21)', () => {
  /** A temp "pack" with two files, and a source whose pins match them. */
  function makePack(): { dir: string; src: LocalSource; cleanup(): void } {
    const dir = mkdtempSync(join(tmpdir(), 'ao-local-src-'));
    const files: Record<string, string> = {};
    for (const [rel, text] of [
      ['Pack/Body.gltf', '{"buffers":[{"uri":"Body.bin"}]}'],
      ['Pack/Body.bin', 'binary'],
    ] as const) {
      mkdirSync(dirname(join(dir, rel)), { recursive: true });
      writeFileSync(join(dir, rel), text);
      files[rel.slice('Pack/'.length)] = sha256(new TextEncoder().encode(text));
    }
    const src: LocalSource = { id: 'test-pack', local: 'Pack', files, entry: 'Body.gltf', author: 'Test', license: 'CC0-1.0' };
    return { dir, src, cleanup: () => rmSync(dir, { recursive: true, force: true }) };
  }

  it('verifies a folder whose files match the pins', () => {
    const { dir, src, cleanup } = makePack();
    try {
      expect(() => verifyLocal(src, dir)).not.toThrow();
    } finally {
      cleanup();
    }
  });

  it('names the file when one is missing', () => {
    const { dir, src, cleanup } = makePack();
    try {
      rmSync(join(dir, 'Pack/Body.bin'));
      expect(() => verifyLocal(src, dir)).toThrow(/test-pack: missing .*Body\.bin/);
    } finally {
      cleanup();
    }
  });

  it('names the whole folder when the pack is not there', () => {
    const { dir, src, cleanup } = makePack();
    try {
      rmSync(join(dir, 'Pack'), { recursive: true });
      expect(() => verifyLocal(src, dir)).toThrow(/test-pack: missing .*Pack/);
    } finally {
      cleanup();
    }
  });

  it("names the file when a byte changed (its hash doesn't match)", () => {
    const { dir, src, cleanup } = makePack();
    try {
      writeFileSync(join(dir, 'Pack/Body.bin'), 'binarY');
      expect(() => verifyLocal(src, dir)).toThrow(/test-pack: SHA-256 .* doesn't match .*Body\.bin/);
    } finally {
      cleanup();
    }
  });

  it('refuses a pinned path that escapes the pack folder', () => {
    const { dir, src, cleanup } = makePack();
    try {
      expect(() => verifyLocal({ ...src, files: { '../outside.txt': 'x' } }, dir)).toThrow(/outside/);
    } finally {
      cleanup();
    }
  });

  it('has the three Quaternius sources, each pinning its entry', () => {
    const locals = SOURCES.filter(isLocal);
    expect(locals.map((s) => s.id).sort()).toEqual(['ubc-female', 'ubc-hair', 'ubc-male']);
    for (const s of locals) {
      expect(s.files[s.entry], s.id).toMatch(/^[0-9a-f]{64}$/);
      for (const h of Object.values(s.files)) expect(h).toMatch(/^[0-9a-f]{64}$/);
    }
    expect(sourcePath('ubc-male')).toMatch(/Superhero_Male_FullBody\.gltf$/);
    expect(sourcePath('ubc-female')).toMatch(/Superhero_Female_FullBody\.gltf$/);
    expect(sourcePath('ubc-hair')).toMatch(/Hair_SimpleParted\.gltf$/);
  });

  it('pins every buffer and image a pinned .gltf references, unless the pack itself lacks it', () => {
    for (const s of SOURCES.filter(isLocal)) {
      const base = join(root, s.local);
      if (!existsSync(base)) continue; // the pack is git-ignored; this runs only where it was unzipped
      for (const rel of Object.keys(s.files).filter((f) => f.endsWith('.gltf'))) {
        const json = JSON.parse(readFileSync(join(base, rel), 'utf8')) as { buffers?: { uri?: string }[]; images?: { uri?: string }[] };
        const dir = rel.includes('/') ? rel.slice(0, rel.lastIndexOf('/') + 1) : '';
        for (const uri of [...(json.buffers ?? []), ...(json.images ?? [])].map((x) => x.uri).filter((u): u is string => !!u)) {
          const ref = dir + decodeURIComponent(uri);
          if (existsSync(join(base, ref))) expect(s.files, `${s.id}: ${rel} → ${ref}`).toHaveProperty([ref]);
        }
      }
      expect(() => verifyLocal(s), s.id).not.toThrow();
    }
  });
});

/** A PNG built by hand: IHDR, one IDAT of the rows (each prefixed with its filter type), IEND. CRCs are left 0. */
function makePng(width: number, height: number, channels: 3 | 4, rows: { filter: number; bytes: number[] }[]): Uint8Array {
  const chunk = (type: string, data: Uint8Array): number[] => {
    const len = [24, 16, 8, 0].map((s) => (data.length >>> s) & 255);
    return [...len, ...[...type].map((c) => c.charCodeAt(0)), ...data, 0, 0, 0, 0];
  };
  const ihdr = new Uint8Array([...[24, 16, 8, 0].map((s) => (width >>> s) & 255), ...[24, 16, 8, 0].map((s) => (height >>> s) & 255), 8, channels === 4 ? 6 : 2, 0, 0, 0]);
  const raw = new Uint8Array(rows.flatMap((r) => [r.filter, ...r.bytes]));
  return new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, ...chunk('IHDR', ihdr), ...chunk('IDAT', zlibSync(raw)), ...chunk('IEND', new Uint8Array())]);
}

/** Applies PNG filter `type` to one row (the encoder's side), given the previous raw row. */
function filterRow(type: number, row: number[], prev: number[], bpp: number): number[] {
  const paeth = (a: number, b: number, c: number) => {
    const p = a + b - c;
    const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
    return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
  };
  return row.map((x, i) => {
    const a = i >= bpp ? row[i - bpp]! : 0;
    const b = prev[i] ?? 0;
    const c = i >= bpp ? (prev[i - bpp] ?? 0) : 0;
    const pred = [0, a, b, (a + b) >> 1, paeth(a, b, c)][type]!;
    return (x - pred) & 255;
  });
}

describe('PNG decoding (P10-01)', () => {
  it('decodes a 2×2 RGBA image with filter 0', () => {
    const png = makePng(2, 2, 4, [
      { filter: 0, bytes: [255, 0, 0, 255, 0, 255, 0, 255] },
      { filter: 0, bytes: [0, 0, 255, 255, 10, 20, 30, 40] },
    ]);
    const img = decodePng(png);
    expect([img.width, img.height]).toEqual([2, 2]);
    expect([...img.rgba]).toEqual([255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 10, 20, 30, 40]);
  });

  it('decodes RGB (alpha 255) and undoes all five filter types', () => {
    const raw = [
      [1, 2, 3, 40, 50, 60, 200, 210, 220],
      [9, 8, 7, 60, 50, 40, 100, 0, 255],
      [0, 0, 0, 255, 255, 255, 128, 64, 32],
      [77, 88, 99, 11, 22, 33, 250, 251, 252],
      [5, 6, 7, 8, 9, 10, 11, 12, 13],
    ];
    const rows = raw.map((row, y) => ({ filter: y, bytes: filterRow(y, row, raw[y - 1] ?? [], 3) }));
    const img = decodePng(makePng(3, 5, 3, rows));
    const rgb = [...img.rgba].filter((_, i) => i % 4 !== 3);
    expect(rgb).toEqual(raw.flat());
    expect([...img.rgba].filter((_, i) => i % 4 === 3).every((a) => a === 255)).toBe(true);
  });

  it('refuses what it does not cover (not a PNG, interlaced, palette)', () => {
    expect(() => decodePng(new Uint8Array([1, 2, 3]))).toThrow(/PNG/);
    const pal = makePng(1, 1, 3, [{ filter: 0, bytes: [0, 0, 0] }]);
    pal[8 + 8 + 9] = 3; // colour type 3 (palette)
    expect(() => decodePng(pal)).toThrow(/colour type 3/);
  });
});

/** A two-joint skin (Root at the origin, Head at `headY`) on a fresh document; IBMs from the rest pose. */
function makeRig(doc: Document, names: [string, string], headY: number, headRest: [number, number, number, number] = [0, 0, 0, 1]) {
  const buffer = doc.getRoot().listBuffers()[0] ?? doc.createBuffer();
  const scene = doc.getRoot().listScenes()[0] ?? doc.createScene();
  const rootJ = doc.createNode(names[0]);
  const head = doc.createNode(names[1]).setTranslation([0, headY, 0]).setRotation(headRest);
  rootJ.addChild(head);
  scene.addChild(rootJ);
  const ibm = new Float32Array(32);
  ibm.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], 0);
  const hw = head.getWorldMatrix();
  // invert a rotation + translation: transpose the 3×3, rotate the negated translation
  const R = [hw[0], hw[1], hw[2], hw[4], hw[5], hw[6], hw[8], hw[9], hw[10]];
  const t = [hw[12], hw[13], hw[14]];
  const inv = [R[0]!, R[3]!, R[6]!, 0, R[1]!, R[4]!, R[7]!, 0, R[2]!, R[5]!, R[8]!, 0, 0, 0, 0, 1];
  for (let r = 0; r < 3; r++) inv[12 + r] = -(inv[r]! * t[0]! + inv[4 + r]! * t[1]! + inv[8 + r]! * t[2]!);
  ibm.set(inv, 16);
  const skin = doc.createSkin().setInverseBindMatrices(doc.createAccessor().setType('MAT4').setArray(ibm).setBuffer(buffer));
  skin.addJoint(rootJ).addJoint(head);
  return { buffer, scene, skin, rootJ, head };
}

describe('human pipeline (P10-01)', () => {
  /** A quad (two triangles) textured with a 2×1 PNG: red on the left half, blue on the right; one vertex per corner. */
  function texturedQuad(joints?: number[]) {
    const doc = new Document();
    const { buffer, scene, skin } = makeRig(doc, ['Root', 'Head'], 1);
    const acc = (type: 'VEC2' | 'VEC3' | 'VEC4', arr: Float32Array | Uint16Array) => doc.createAccessor().setType(type).setArray(arr).setBuffer(buffer);
    const png = makePng(2, 1, 3, [{ filter: 0, bytes: [255, 0, 0, 0, 0, 255] }]);
    const tex = doc.createTexture('T').setImage(png).setMimeType('image/png');
    const prim = doc
      .createPrimitive()
      .setAttribute('POSITION', acc('VEC3', new Float32Array([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0])))
      .setAttribute('TEXCOORD_0', acc('VEC2', new Float32Array([0.1, 0.5, 0.9, 0.5, 0.9, 0.5, 0.1, 0.5])))
      .setAttribute('JOINTS_0', acc('VEC4', new Uint16Array(joints ?? new Array(16).fill(0))))
      .setAttribute('WEIGHTS_0', acc('VEC4', new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0])))
      .setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint16Array([0, 1, 2, 0, 2, 3])).setBuffer(buffer))
      .setMaterial(doc.createMaterial('Body').setBaseColorTexture(tex));
    scene.addChild(doc.createNode('Q').setMesh(doc.createMesh().addPrimitive(prim)).setSkin(skin));
    return { doc, prim: () => doc.getRoot().listMeshes()[0]!.listPrimitives()[0]! };
  }
  const colorsPerTriangle = (p: Primitive) => {
    const c = p.getAttribute('COLOR_0')!;
    const idx = p.getIndices()!;
    return [0, 3].map((t) => [0, 1, 2].map((k) => c.getElement(idx.getScalar(t + k), [] as number[]).map((v) => +v.toFixed(3)).join(',')));
  };

  it('bakes texels into region colours, one flat region per triangle, and drops the texture and UVs', () => {
    const { doc, prim } = texturedQuad();
    const counts = bakeTextureRegions(doc, { red: '#ff0000', blue: '#0000ff' }, { tint: ['blue'] });
    const p = prim();
    expect(p.getAttribute('TEXCOORD_0')).toBeNull();
    expect(doc.getRoot().listTextures()).toHaveLength(0);
    expect(doc.getRoot().listMaterials().map((m) => m.getName())).toEqual(['Character']);
    // corners 0 and 3 sample red, 1 and 2 blue: triangle 0-1-2 is mostly blue, 0-2-3 mostly red; each is uniform
    const [t0, t1] = colorsPerTriangle(p);
    expect(new Set(t0)).toEqual(new Set(['0,0,1']));
    expect(new Set(t1)).toEqual(new Set(['1,0,0']));
    // vertices 0 and 2 are shared by both regions, so they were split
    expect(p.getAttribute('POSITION')!.getCount()).toBe(6);
    const idx = p.getIndices()!;
    const tint = p.getAttribute('_TINT')!;
    expect([0, 1, 2].map((k) => tint.getScalar(idx.getScalar(k)))).toEqual([1, 1, 1]);
    expect([3, 4, 5].map((k) => tint.getScalar(idx.getScalar(k)))).toEqual([0, 0, 0]);
    expect(counts.red! + counts.blue!).toBe(6);
  });

  it('marks extra slot attributes (_SKIN, _HAIR) per region, flat per triangle, and ships a recoloured region neutral (P10-08)', () => {
    const { doc, prim } = texturedQuad();
    // red is the "skin" (classified by its own colour, shipped white so the renderer's tone multiplies cleanly)
    bakeTextureRegions(doc, { red: '#ff0000', blue: '#0000ff' }, { tint: ['blue'], slots: { _SKIN: ['red'] }, paint: { red: '#ffffff' } });
    const p = prim();
    const idx = p.getIndices()!;
    const skin = p.getAttribute('_SKIN')!;
    const tint = p.getAttribute('_TINT')!;
    const tri = (a: { getScalar(i: number): number }, t: number) => [0, 1, 2].map((k) => a.getScalar(idx.getScalar(t * 3 + k)));
    // triangle 0 is blue (tinted, not skin), triangle 1 is red (skin, not tinted)
    expect([tri(skin, 0), tri(skin, 1)]).toEqual([[0, 0, 0], [1, 1, 1]]);
    expect([tri(tint, 0), tri(tint, 1)]).toEqual([[1, 1, 1], [0, 0, 0]]);
    expect(colorsPerTriangle(p)[1]).toEqual(['1,1,1', '1,1,1', '1,1,1']);
    expect(() => bakeTextureRegions(texturedQuad().doc, { red: '#ff0000' }, { slots: { _SKIN: ['nope'] } })).toThrow(/unknown region/);
  });

  it('limits a material to its allowed regions, and paints clothes by dominant joint', () => {
    const allowed = texturedQuad();
    bakeTextureRegions(allowed.doc, { red: '#ff0000', blue: '#0000ff', pink: '#ff8080' }, { materials: [[/^Body$/, ['pink', 'blue']]] });
    expect(colorsPerTriangle(allowed.prim())[1]).toContain(`1,${(0.216).toFixed(3)},${(0.216).toFixed(3)}`);
    // every vertex on joint 1 (Head) → 'shirt', whatever the texel
    const clothed = texturedQuad([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]);
    bakeTextureRegions(clothed.doc, { red: '#ff0000', shirt: '#00ff00' }, { clothes: { material: /Body/, joints: [[/^Head$/, 'shirt']] } });
    expect(new Set(colorsPerTriangle(clothed.prim()).flat())).toEqual(new Set(['0,1,0']));
  });

  it('cuts a region edge along the smooth contour where two regions\' weights are equal, not along the mesh\'s triangles (P10-36)', () => {
    const doc = new Document();
    const { buffer, scene, skin } = makeRig(doc, ['Root', 'Head'], 1);
    // a 4 × 2 grid of vertices, x = 0..3: the weight on Head grows with x (0, 1/3, 2/3, 1), so the regions meet at x = 1.5,
    // in the middle of a column of cells, where no mesh edge runs
    const pos: number[] = [];
    const joints: number[] = [];
    const weights: number[] = [];
    for (let y = 0; y < 2; y++)
      for (let x = 0; x < 4; x++) {
        pos.push(x, y, 0);
        joints.push(0, 1, 0, 0);
        weights.push(1 - x / 3, x / 3, 0, 0);
      }
    const idx: number[] = [];
    for (let x = 0; x < 3; x++) idx.push(x, x + 1, x + 4, x + 1, x + 5, x + 4);
    const acc = (type: 'VEC3' | 'VEC4', arr: Float32Array | Uint16Array) => doc.createAccessor().setType(type).setArray(arr).setBuffer(buffer);
    const prim = doc
      .createPrimitive()
      .setAttribute('POSITION', acc('VEC3', new Float32Array(pos)))
      .setAttribute('NORMAL', acc('VEC3', new Float32Array(pos.map((_, i) => (i % 3 === 2 ? 1 : 0)))))
      .setAttribute('JOINTS_0', acc('VEC4', new Uint16Array(joints)))
      .setAttribute('WEIGHTS_0', acc('VEC4', new Float32Array(weights)))
      .setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint16Array(idx)).setBuffer(buffer))
      .setMaterial(doc.createMaterial('Body'));
    scene.addChild(doc.createNode('G').setMesh(doc.createMesh().addPrimitive(prim)).setSkin(skin));
    bakeTextureRegions(doc, { a: '#ff0000', b: '#0000ff' }, { clothes: { material: /Body/, joints: [[/^Root$/, 'a'], [/^Head$/, 'b']] }, tint: ['b'] });
    const p = doc.getRoot().listMeshes()[0]!.listPrimitives()[0]!;
    const P = p.getAttribute('POSITION')!;
    const I = p.getIndices()!;
    const tint = p.getAttribute('_TINT')!;
    const at = (i: number) => P.getElement(i, [] as number[]);
    let area = 0;
    for (let t = 0; t < I.getCount(); t += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => at(I.getScalar(t + k)));
      const cx = (a![0]! + b![0]! + c![0]!) / 3;
      // every triangle is one region, and it is the region of its side of the contour
      const flags = [0, 1, 2].map((k) => tint.getScalar(I.getScalar(t + k)));
      expect(new Set(flags).size).toBe(1);
      expect(flags[0]).toBe(cx > 1.5 ? 1 : 0);
      area += Math.abs((b![0]! - a![0]!) * (c![1]! - a![1]!) - (c![0]! - a![0]!) * (b![1]! - a![1]!)) / 2;
    }
    expect(area).toBeCloseTo(3, 6);
    // the edge is straight on x = 1.5: the only new vertices are on it, and they carry both joints at half weight
    const xs = new Set(Array.from({ length: P.getCount() }, (_, i) => +at(i)[0]!.toFixed(4)));
    expect([...xs].sort()).toEqual([0, 1, 1.5, 2, 3]);
    const J = p.getAttribute('JOINTS_0')!;
    const W = p.getAttribute('WEIGHTS_0')!;
    const cut = Array.from({ length: P.getCount() }, (_, i) => i).filter((i) => at(i)[0] === 1.5);
    expect(cut.length).toBeGreaterThanOrEqual(4); // two crossing vertices, one copy per side
    for (const i of cut) {
      const ws = W.getElement(i, [] as number[]);
      const w = new Map(J.getElement(i, [] as number[]).map((j, k) => [j, ws[k]!] as const).filter(([, x]) => x > 0));
      expect(w.get(0)).toBeCloseTo(0.5, 5);
      expect(w.get(1)).toBeCloseTo(0.5, 5);
      expect(p.getAttribute('NORMAL')!.getElement(i, [] as number[])).toEqual([0, 0, 1]);
    }
  });

  it('where three regions meet, cuts all three edges and keeps the mesh watertight: no T-junctions (P10-36)', () => {
    const doc = new Document();
    const { buffer, scene, skin, rootJ } = makeRig(doc, ['Root', 'Head'], 1);
    const arm = doc.createNode('Arm');
    rootJ.addChild(arm);
    skin.addJoint(arm);
    // one triangle with a corner on each joint, so each corner is its own region
    const acc = (type: 'VEC3' | 'VEC4', arr: Float32Array | Uint16Array) => doc.createAccessor().setType(type).setArray(arr).setBuffer(buffer);
    const prim = doc
      .createPrimitive()
      .setAttribute('POSITION', acc('VEC3', new Float32Array([0, 0, 0, 2, 0, 0, 0, 2, 0])))
      .setAttribute('JOINTS_0', acc('VEC4', new Uint16Array([0, 0, 0, 0, 1, 0, 0, 0, 2, 0, 0, 0])))
      .setAttribute('WEIGHTS_0', acc('VEC4', new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0])))
      .setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint16Array([0, 1, 2])).setBuffer(buffer))
      .setMaterial(doc.createMaterial('Body'));
    scene.addChild(doc.createNode('T').setMesh(doc.createMesh().addPrimitive(prim)).setSkin(skin));
    bakeTextureRegions(doc, { a: '#ff0000', b: '#00ff00', c: '#0000ff' }, { clothes: { material: /Body/, joints: [[/^Root$/, 'a'], [/^Head$/, 'b'], [/^Arm$/, 'c']] } });
    const p = doc.getRoot().listMeshes()[0]!.listPrimitives()[0]!;
    const P = p.getAttribute('POSITION')!;
    const I = p.getIndices()!;
    const at = (i: number) => P.getElement(i, [] as number[]).map((v) => +v.toFixed(5));
    const edges = new Map<string, number>();
    let area = 0;
    for (let t = 0; t < I.getCount(); t += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => at(I.getScalar(t + k)));
      for (const [u, v] of [[a, b], [b, c], [c, a]] as const) {
        const k = [u!.join(','), v!.join(',')].sort().join('|');
        edges.set(k, (edges.get(k) ?? 0) + 1);
      }
      area += ((b![0]! - a![0]!) * (c![1]! - a![1]!) - (c![0]! - a![0]!) * (b![1]! - a![1]!)) / 2;
    }
    expect(I.getCount() / 3).toBe(4); // a triangle in each corner and one in the middle
    expect(area).toBeCloseTo(2, 4); // all counter-clockwise like the source, and nothing lost
    // an edge is either on the outline (once) or shared by two triangles (twice): never three, and every shared one is whole
    expect([...edges.values()].filter((n) => n === 2)).toHaveLength(3);
    expect([...edges.values()].filter((n) => n === 1)).toHaveLength(6);
  });

  it('attaches a skinned part to a bone of the body: same place relative to the bone, all weight on it', () => {
    const body = new Document();
    makeRig(body, ['root', 'Head'], 1.5);
    body.createMaterial('Character');
    const part = new Document();
    const { buffer, scene, skin } = makeRig(part, ['root', 'Head'], 1.0);
    const prim = part
      .createPrimitive()
      .setAttribute('POSITION', part.createAccessor().setType('VEC3').setArray(new Float32Array([0, 1.1, 0, 0.1, 1.1, 0, 0, 1.2, 0])).setBuffer(buffer))
      .setAttribute('COLOR_0', part.createAccessor().setType('VEC3').setArray(new Float32Array(9).fill(0.5)).setBuffer(buffer));
    scene.addChild(part.createNode('Hair').setMesh(part.createMesh().addPrimitive(prim)).setSkin(skin));
    expect(attachToBone(body, part, 'Head')).toBe(1);
    const node = body.getRoot().listNodes().find((n) => n.getName() === 'Hair')!;
    expect(node.getSkin()).toBe(body.getRoot().listSkins()[0]);
    const p = node.getMesh()!.listPrimitives()[0]!;
    expect(p.getAttribute('POSITION')!.getElement(0, [] as number[]).map((v) => +v.toFixed(5))).toEqual([0, 1.6, 0]);
    expect(p.getAttribute('JOINTS_0')!.getElement(2, [] as number[])).toEqual([1, 0, 0, 0]);
    expect(p.getAttribute('WEIGHTS_0')!.getElement(2, [] as number[])).toEqual([1, 0, 0, 0]);
    expect(p.getAttribute('COLOR_0')!.getElement(1, [] as number[])).toEqual([0.5, 0.5, 0.5]);
    expect(() => attachToBone(body, part, 'Neck')).toThrow(/no joint Neck/);
  });

  it('carries the extra slot attributes through attachToBone and mergeSkinned, zero where a part has none (P10-08)', () => {
    const body = new Document();
    const { buffer: bb, scene: bs, skin: bskin } = makeRig(body, ['root', 'Head'], 1.5);
    const mat = body.createMaterial('Character');
    const bodyPrim = body
      .createPrimitive()
      .setAttribute('POSITION', body.createAccessor().setType('VEC3').setArray(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0])).setBuffer(bb))
      .setAttribute('JOINTS_0', body.createAccessor().setType('VEC4').setArray(new Uint16Array(12)).setBuffer(bb))
      .setAttribute('WEIGHTS_0', body.createAccessor().setType('VEC4').setArray(new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0])).setBuffer(bb))
      .setAttribute('_SKIN', body.createAccessor().setType('SCALAR').setArray(new Float32Array([1, 1, 1])).setBuffer(bb))
      .setMaterial(mat);
    bs.addChild(body.createNode('Body').setMesh(body.createMesh().addPrimitive(bodyPrim)).setSkin(bskin));
    const part = new Document();
    const { buffer, scene, skin } = makeRig(part, ['root', 'Head'], 1.0);
    const hair = part
      .createPrimitive()
      .setAttribute('POSITION', part.createAccessor().setType('VEC3').setArray(new Float32Array([0, 1.1, 0, 0.1, 1.1, 0, 0, 1.2, 0])).setBuffer(buffer))
      .setAttribute('_HAIR', part.createAccessor().setType('SCALAR').setArray(new Float32Array([1, 1, 1])).setBuffer(buffer));
    scene.addChild(part.createNode('Hair').setMesh(part.createMesh().addPrimitive(hair)).setSkin(skin));
    attachToBone(body, part, 'Head');
    mergeSkinned(body);
    const merged = body.getRoot().listMeshes().flatMap((m) => m.listPrimitives()).find((p) => p.getAttribute('POSITION')!.getCount() === 6)!;
    const col = (name: string) => Array.from({ length: 6 }, (_, i) => merged.getAttribute(name)!.getScalar(i));
    // the body's three vertices come first: skin 1 / hair 0, then the hair's: skin 0 / hair 1
    expect(col('_SKIN')).toEqual([1, 1, 1, 0, 0, 0]);
    expect(col('_HAIR')).toEqual([0, 0, 0, 1, 1, 1]);
  });

  it('retargets clips by world rotation change from the rest pose, and scales the hips motion by height', () => {
    const s = Math.SQRT1_2;
    const src = new Document();
    const a = makeRig(src, ['Hips', 'Spine'], 1);
    const tgt = new Document();
    // the target's spine rests turned 90° about y: its local rotation must keep that offset
    const b = makeRig(tgt, ['pelvis', 'spine_01'], 1, [0, s, 0, s]);
    b.rootJ.setTranslation([0, 2, 0]);
    a.rootJ.setTranslation([0, 1, 0]);
    const buf = a.buffer;
    const times = src.createAccessor().setType('SCALAR').setArray(new Float32Array([0, 1])).setBuffer(buf);
    const rot = src.createAnimationSampler().setInput(times).setOutput(src.createAccessor().setType('VEC4').setArray(new Float32Array([0, 0, 0, 1, 0, 0, s, s])).setBuffer(buf));
    const mov = src.createAnimationSampler().setInput(times).setOutput(src.createAccessor().setType('VEC3').setArray(new Float32Array([0, 1, 0, 0, 0.9, 0])).setBuffer(buf));
    src
      .createAnimation('Bend')
      .addSampler(rot)
      .addSampler(mov)
      .addChannel(src.createAnimationChannel().setTargetNode(a.head).setTargetPath('rotation').setSampler(rot))
      .addChannel(src.createAnimationChannel().setTargetNode(a.rootJ).setTargetPath('translation').setSampler(mov));
    expect(retargetAnimations(tgt, src, { bones: { Hips: 'pelvis', Spine: 'spine_01' }, clips: ['Bend'], hips: ['Hips', 'pelvis'], fps: 2 })).toEqual(['Bend']);
    const anim = tgt.getRoot().listAnimations()[0]!;
    const out = (node: string, path: string) => anim.listChannels().find((c) => c.getTargetNode()!.getName() === node && c.getTargetPath() === path)!.getSampler()!.getOutput()!;
    const spine = out('spine_01', 'rotation');
    const last = spine.getElement(spine.getCount() - 1, [] as number[]);
    // 90° about z (the source's change), then the target's own rest (90° about y): z·y
    expect(last.map((v) => +v.toFixed(4))).toEqual([-0.5, 0.5, 0.5, 0.5]);
    expect(spine.getElement(0, [] as number[]).map((v) => +v.toFixed(4))).toEqual([0, +s.toFixed(4), 0, +s.toFixed(4)]);
    // the source hips drop 0.1 m at height 1; the target stands at 2, so it drops 0.2
    const hips = out('pelvis', 'translation');
    expect(hips.getElement(hips.getCount() - 1, [] as number[]).map((v) => +v.toFixed(4))).toEqual([0, 1.8, 0]);
  });

  it('decimates every primitive by the same ratio towards a triangle target', async () => {
    const doc = new Document();
    const buffer = doc.createBuffer();
    const N = 20;
    const pos: number[] = [];
    const idx: number[] = [];
    for (let y = 0; y <= N; y++) for (let x = 0; x <= N; x++) pos.push(x / N, Math.sin(x / 3) * 0.05, y / N);
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        const i = y * (N + 1) + x;
        idx.push(i, i + N + 1, i + 1, i + 1, i + N + 1, i + N + 2);
      }
    const prim = doc
      .createPrimitive()
      .setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(new Float32Array(pos)).setBuffer(buffer))
      .setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(idx)).setBuffer(buffer));
    doc.createScene().addChild(doc.createNode().setMesh(doc.createMesh().addPrimitive(prim)));
    const { before, after } = await decimate(doc, 200);
    expect(before).toBe(800);
    expect(after).toBeLessThanOrEqual(200);
    expect(after).toBeGreaterThan(50);
  });

  it('reads a pack .gltf with only pinned files: broken image references are dropped, a stray buffer is refused', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'ao-gltf-'));
    try {
      const bin = new Uint8Array(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]).buffer);
      writeFileSync(join(dir, 'm.bin'), bin);
      writeFileSync(join(dir, 'base.png'), makePng(1, 1, 3, [{ filter: 0, bytes: [1, 2, 3] }]));
      const json = {
        asset: { version: '2.0' },
        buffers: [{ uri: 'm.bin', byteLength: bin.length }],
        bufferViews: [{ buffer: 0, byteLength: bin.length }],
        accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3', min: [0, 0, 0], max: [1, 1, 0] }],
        images: [{ uri: 'missing_normal.png' }, { uri: 'base.png' }],
        samplers: [{}],
        textures: [{ sampler: 0, source: 0 }, { sampler: 0, source: 1 }],
        materials: [{ name: 'M', normalTexture: { index: 0 }, pbrMetallicRoughness: { baseColorTexture: { index: 1 } } }],
        meshes: [{ primitives: [{ attributes: { POSITION: 0 }, material: 0 }] }],
        nodes: [{ mesh: 0 }],
        scenes: [{ nodes: [0] }],
      };
      writeFileSync(join(dir, 'm.gltf'), JSON.stringify(json));
      const nodeIO = await io();
      const { doc, dropped } = await readGltfFolder(nodeIO, join(dir, 'm.gltf'), new Set(['m.bin', 'base.png']));
      expect(dropped).toEqual(['missing_normal.png']);
      const m = doc.getRoot().listMaterials()[0]!;
      expect(m.getNormalTexture()).toBeNull();
      expect(m.getBaseColorTexture()?.getURI()).toBe('base.png');
      await expect(readGltfFolder(nodeIO, join(dir, 'm.gltf'), new Set(['base.png']))).rejects.toThrow(/buffer m\.bin is not a pinned file/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('every human model is committed (a missing or stale file fails here, never skips), and the old bald beard model is gone (P10-30)', () => {
    const dir = join(root, 'client/public/assets/characters');
    for (const id of HUMAN_MODELS) expect(existsSync(join(dir, `${id}.glb`)), `${id}.glb is missing: run npm run assets:build`).toBe(true);
    expect(existsSync(join(dir, 'human-m-beard.glb')), 'human-m-beard.glb is stale').toBe(false);
  });

  it('the committed humans fit the character budget (≤ 25 joints, 1 draw call, ≤ 6,000 triangles)', () => {
    for (const id of HUMAN_MODELS) {
      const f = join(root, 'client/public/assets/characters', `${id}.glb`);
      const s = summariseGlb(f);
      expect(s.joints, id).toBeLessThanOrEqual(25);
      expect(s.primitives, id).toBe(1);
      expect(s.triangles, id).toBeLessThanOrEqual(6000);
      expect(s.materials, id).toBe(1);
      expect(s.maxTextureBytes, id).toBe(0);
    }
  });

  it('the committed humans keep the slot masks flat: no triangle mixes skin, hair, shirt and eyes (P10-08, P10-28)', async () => {
    const nodeIO = await io();
    for (const id of HUMAN_MODELS) {
      const f = join(root, 'client/public/assets/characters', `${id}.glb`);
      expect(existsSync(f), `${id}.glb is missing`).toBe(true);
      const doc = await nodeIO.read(f);
      for (const prim of doc.getRoot().listMeshes().flatMap((m) => m.listPrimitives())) {
        const idx = prim.getIndices()!;
        for (const name of ['_TINT', '_SKIN', '_HAIR', '_BLINK']) {
          const a = prim.getAttribute(name);
          expect(a, `${id} ${name}`).not.toBeNull();
          for (let t = 0; t + 2 < idx.getCount(); t += 3) {
            const v = [0, 1, 2].map((k) => Math.round(a!.getScalar(idx.getScalar(t + k))));
            if (v[0] !== v[1] || v[1] !== v[2]) throw new Error(`${id}: triangle ${t / 3} mixes ${name} ${v.join(',')}`);
          }
        }
      }
    }
  });

  it('the committed humans have a smooth neckline and shirt hem: no sawtooth where skin or trousers meet the shirt (P10-36)', async () => {
    const nodeIO = await io();
    /** The shirt's boundary with `other` ('skin' or 'other' = trousers) inside a box, as a polyline: its vertices' turning angles. */
    const turns = async (id: string, y: [number, number], maxAbsX: number, other: 'skin' | 'other') => {
      const doc = await nodeIO.read(join(root, 'client/public/assets/characters', `${id}.glb`));
      await doc.transform(dequantize());
      // positions are quantized into [-1, 1] and the skin's matrices undo that: skin a bind-pose vertex through joint 0
      const skin = doc.getRoot().listSkins()[0]!;
      const joint = [...skin.listJoints()[0]!.getWorldMatrix()];
      const ibm = skin.getInverseBindMatrices()!.getElement(0, [] as number[]);
      const M = new Array<number>(16).fill(0);
      for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) M[c * 4 + r]! += joint[k * 4 + r]! * ibm[c * 4 + k]!;
      const prim = doc.getRoot().listMeshes()[0]!.listPrimitives()[0]!;
      const P = prim.getAttribute('POSITION')!;
      const [T, S, I] = [prim.getAttribute('_TINT')!, prim.getAttribute('_SKIN')!, prim.getIndices()!];
      const key = (v: number[]) => v.map((c) => c.toFixed(4)).join(',');
      const at = (i: number) => {
        const p = P.getElement(i, [] as number[]);
        return [0, 1, 2].map((r) => M[r]! * p[0]! + M[4 + r]! * p[1]! + M[8 + r]! * p[2]! + M[12 + r]!);
      };
      const sides = new Map<string, Set<string>>();
      const where = new Map<string, number[]>();
      for (let t = 0; t < I.getCount(); t += 3) {
        const v = [0, 1, 2].map((k) => I.getScalar(t + k));
        const region = T.getScalar(v[0]!) > 0.5 ? 'top' : S.getScalar(v[0]!) > 0.5 ? 'skin' : 'other';
        for (let k = 0; k < 3; k++) {
          const [pa, pb] = [at(v[k]!), at(v[(k + 1) % 3]!)];
          where.set(key(pa), pa).set(key(pb), pb);
          const e = [key(pa), key(pb)].sort().join('|');
          (sides.get(e) ?? sides.set(e, new Set()).get(e)!).add(region);
        }
      }
      const next = new Map<string, string[]>();
      let edges = 0;
      for (const [e, regions] of sides) {
        if (!regions.has('top') || !regions.has(other)) continue;
        const [a, b] = e.split('|') as [string, string];
        const pa = where.get(a)!;
        if (pa[1]! < y[0] || pa[1]! > y[1] || Math.abs(pa[0]!) > maxAbsX) continue;
        edges++;
        for (const [p, q] of [[a, b], [b, a]] as const) (next.get(p) ?? next.set(p, []).get(p)!).push(q);
      }
      let sharpest = 0;
      for (const [v, ns] of next) {
        if (ns.length !== 2) continue;
        const o = where.get(v)!;
        const [u, w] = ns.map((n) => where.get(n)!.map((c, i) => c - o[i]!));
        const cos = (u![0]! * w![0]! + u![1]! * w![1]! + u![2]! * w![2]!) / (Math.hypot(...u!) * Math.hypot(...w!));
        sharpest = Math.max(sharpest, 180 - (Math.acos(Math.max(-1, Math.min(1, cos))) * 180) / Math.PI);
      }
      return { edges, sharpest };
    };
    for (const id of HUMAN_MODELS) {
      const neck = await turns(id, id.startsWith('human-m') ? [1.42, 1.62] : [1.38, 1.58], 0.2, 'skin');
      const hem = await turns(id, [0.95, 1.2], 0.3, 'other');
      // the loops are there, and no corner turns by more than 75 degrees (the sawtooth turned by up to 147 and 144)
      expect(neck.edges, `${id}: neckline`).toBeGreaterThanOrEqual(12);
      expect(hem.edges, `${id}: hem`).toBeGreaterThanOrEqual(12);
      expect(neck.sharpest, `${id}: neckline`).toBeLessThan(75);
      expect(hem.sharpest, `${id}: hem`).toBeLessThan(75);
    }
  }, 90_000); // reads and decodes fourteen GLBs; the whole suite runs on loaded machines

  it('every human has a _BLINK mask on its eyes only: some vertices at 1, the rest at 0, and none shared with the hair or skin (P10-28)', async () => {
    const nodeIO = await io();
    for (const id of HUMAN_MODELS) {
      const doc = await nodeIO.read(join(root, 'client/public/assets/characters', `${id}.glb`));
      const prim = doc.getRoot().listMeshes()[0]!.listPrimitives()[0]!;
      const blink = prim.getAttribute('_BLINK');
      expect(blink, `${id}: no _BLINK (a stale build?)`).not.toBeNull();
      const skin = prim.getAttribute('_SKIN')!;
      const hair = prim.getAttribute('_HAIR')!;
      const tint = prim.getAttribute('_TINT')!;
      let ones = 0;
      for (let i = 0; i < blink!.getCount(); i++) {
        const b = blink!.getScalar(i);
        expect(b === 0 || b === 1, `${id} vertex ${i}: _BLINK ${b}`).toBe(true);
        if (b === 1) {
          ones++;
          expect(skin.getScalar(i) + hair.getScalar(i) + tint.getScalar(i), `${id} vertex ${i}: an eye vertex that is also skin, hair or shirt`).toBe(0);
        }
      }
      expect(ones, `${id}: eye vertices`).toBeGreaterThanOrEqual(8);
    }
  });

  it('the committed characters total at most 3 MB, and each human has its hair-style models next to one profile per body', () => {
    const dir = join(root, 'client/public/assets/characters');
    const glbs = listAssetFiles(root, ['client/public/assets/characters']).filter((f) => f.endsWith('.glb'));
    const bytes = glbs.reduce((n, f) => n + readFileSync(join(root, f)).length, 0);
    expect(bytes).toBeLessThanOrEqual(3 * 1024 * 1024);
    for (const id of HUMAN_MODELS) expect(existsSync(join(dir, `${id.slice(0, 7)}.json`)), id).toBe(true);
  });
});

describe('committed assets', () => {
  const assetsMd = readFileSync(join(root, 'ASSETS.md'), 'utf8');
  const files = listAssetFiles(root, ['client/public', 'themes']);

  it('every committed asset file is listed in ASSETS.md', () => {
    const listed = listedFiles(assetsMd);
    expect(files.filter((f) => !listed.has(f))).toEqual([]);
  });

  it('every committed character fits the ADR 0004 budget', () => {
    for (const f of files.filter((x) => x.startsWith('client/public/assets/characters/') && x.endsWith('.glb'))) {
      const s = summariseGlb(join(root, f));
      expect(s.materials, f).toBeLessThanOrEqual(1);
      expect(s.primitives, f).toBeLessThanOrEqual(1);
      expect(s.joints, f).toBeLessThanOrEqual(25);
      expect(s.triangles, f).toBeLessThanOrEqual(15_000);
    }
  });
});
