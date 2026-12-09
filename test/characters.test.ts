// The rigged characters on their committed models (P10-07, Review Focus 1–2): the renderer's RigView drives the real
// GLBs here, so these check what the office shows. A seated character's hips land on the seat (not behind the chair),
// the seat takes its weight (no floating or sinking), typing keeps the hands at the desk, and a raised hand goes up.
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { beforeAll, describe, expect, it } from 'vitest';
import type { CharacterProfile } from '../shared/character-profile';
import type { AgentInfo } from '../shared/protocol';
import { BOSS_ID } from '../client/src/core/boss/ids';
import { SEAT_FOOT_DY } from '../client/src/core/layout/builder';
import type { Appearance } from '../client/src/core/appearance';
import { Character } from '../client/src/core/sim/character';
import { TILE, type Dir, type Pose } from '../client/src/core/vocab';
import { SEAT_Y } from '../client/src/render3d/pose';
import { RigView, type RigModel } from '../client/src/render3d/rig';
import { mx, mz } from '../client/src/render3d/units';

const DIR = join(resolve(fileURLToPath(new URL('..', import.meta.url))), 'client/public/assets/characters');

/** A model: its GLB, and the profile it shares (the hair-style variants of a body share one: human-m-beard → human-m). */
async function load(id: string, profileId = id): Promise<RigModel> {
  const profile = JSON.parse(readFileSync(join(DIR, `${profileId}.json`), 'utf8')) as CharacterProfile;
  const buf = readFileSync(join(DIR, profileId === id ? profile.file : `${id}.glb`));
  await MeshoptDecoder.ready;
  const data = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
  const gltf = await new Promise<GLTF>((ok, fail) => new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parse(data, '', ok, fail));
  return { gltf, profile };
}

const info = (id: string, over: Partial<AgentInfo> = {}): AgentInfo => ({
  id,
  kind: 'main',
  provider: 'claude-code',
  roomId: 'r',
  name: id,
  look: 'm',
  role: '',
  sessionId: id,
  account: 'default',
  status: 'working',
  recent: [],
  tasks: [],
  startedAt: 0,
  lastEventAt: 0,
  statusSince: 0,
  stats: { toolCalls: 0, tokensIn: 0, tokensOut: 0, subagents: 0 },
  seed: 1234,
  ...over,
});

/** A character on a seat spot of tile (10, 6), as the layout builder places one; and that seat's centre (m). */
function seated(id: string, dir: Dir, pose: Pose, over: Partial<AgentInfo> = {}): { c: Character; seat: { x: number; z: number } } {
  const c = new Character(info(id, over));
  const tx = 10;
  const ty = 6;
  c.x = tx * TILE + TILE / 2;
  c.y = (ty + 1) * TILE - SEAT_FOOT_DY;
  c.dir = dir;
  c.pose = pose;
  c.seated = true;
  return { c, seat: { x: mx(tx * TILE + TILE / 2), z: mz((ty + 0.5) * TILE) } };
}

const pos = (o: THREE.Object3D) => new THREE.Vector3().setFromMatrixPosition(o.matrixWorld);

/** Poses the character (a few frames, so crossfades settle) and returns its bones' world positions. */
function pose(rig: RigView, c: Character) {
  for (let i = 0; i < 20; i++) rig.sync([c], 0.1, () => true);
  rig.root.updateMatrixWorld(true);
  const root = rig.root.getObjectByName(c.id)!;
  const p = rig.model(c).profile;
  const bone = (k: keyof CharacterProfile['bones']) => pos(root.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(p.bones[k]))!);
  return { root, bone };
}

/** The lowest point of the body near the hips (the seat of the trousers), skinned in the current pose. */
function seatOfPants(root: THREE.Object3D, hips: THREE.Vector3): number {
  let mesh: THREE.SkinnedMesh | null = null;
  root.traverse((o) => {
    if ((o as THREE.SkinnedMesh).isSkinnedMesh) mesh = o as THREE.SkinnedMesh;
  });
  const m = mesh! as THREE.SkinnedMesh;
  const v = new THREE.Vector3();
  let low = Infinity;
  for (let i = 0; i < m.geometry.getAttribute('position').count; i++) {
    m.getVertexPosition(i, v).applyMatrix4(m.matrixWorld);
    if (Math.hypot(v.x - hips.x, v.z - hips.z) < 0.1 && v.y < low) low = v.y;
  }
  return low;
}

/** Every committed model: the robot, and each body in each hair style. */
const IDS = ['robot', 'human-m-parted', 'human-m-buzzed', 'human-m-beard', 'human-f-buns', 'human-f-long', 'human-f-buzzed'] as const;
const models = new Map<string, RigModel>();
const look = (model: string): Appearance => ({ model, skin: '#c68b62', hair: '#3b2a20', outfit: '#5b7f5c' });
/** A view of one model. */
const viewOf = (id: string, appearance: (c: Character) => Appearance = () => look(id)) => new RigView(new Map([[id, models.get(id)!]]), appearance);

beforeAll(async () => {
  for (const id of IDS) models.set(id, await load(id, id.replace(/-[a-z]+$/, '')));
});

describe('seated characters on the committed models (P10-07)', () => {
  for (const id of IDS) {
    for (const dir of ['up', 'down', 'left', 'right'] as const) {
      it(`${id} facing ${dir}: the hips land on the seat's centre, and the seat takes the weight`, () => {
        const rig = viewOf(id);
        const { c, seat } = seated(`a-${dir}`, dir, 'type');
        const { root, bone } = pose(rig, c);
        const hips = bone('hips');
        expect(Math.hypot(hips.x - seat.x, hips.z - seat.z), 'hips off the seat (m)').toBeLessThan(0.05);
        const pants = seatOfPants(root, hips);
        expect(pants, 'sinks into the seat').toBeGreaterThan(SEAT_Y - 0.04);
        expect(pants, 'floats above the seat').toBeLessThan(SEAT_Y + 0.04);
      });
    }
  }

  it("a subagent (smaller) still sits on the seat, at its own scale (Review Focus 2)", () => {
    const rig = viewOf('human-f-long');
    const { c, seat } = seated('sub', 'up', 'type', { kind: 'sub', look: 'f' });
    const { root, bone } = pose(rig, c);
    expect(root.scale.x).toBeCloseTo(models.get('human-f-long')!.profile.scale * 0.86, 3);
    const hips = bone('hips');
    expect(Math.hypot(hips.x - seat.x, hips.z - seat.z)).toBeLessThan(0.05);
    const pants = seatOfPants(root, hips);
    expect(pants).toBeGreaterThan(SEAT_Y - 0.04);
    expect(pants).toBeLessThan(SEAT_Y + 0.04);
  });

  for (const id of ['human-m-parted', 'human-m-beard', 'human-f-buns', 'human-f-buzzed'] as const) {
    it(`${id} typing: hands at the desk in front, never at shoulder height`, () => {
      const rig = viewOf(id);
      const { c } = seated('typist', 'down', 'type');
      const { bone } = pose(rig, c);
      const hips = bone('hips');
      for (const k of ['handL', 'handR'] as const) {
        const h = bone(k);
        expect(h.y, `${k} height`).toBeGreaterThan(0.7);
        expect(h.y, `${k} height`).toBeLessThan(0.95);
        expect(h.y, `${k} below the shoulder`).toBeLessThan(bone(k === 'handL' ? 'upperArmL' : 'upperArmR').y - 0.12);
        // facing down = +z: the hands reach forward over the desk
        expect(h.z - hips.z, `${k} reach`).toBeGreaterThan(0.25);
      }
    });

    it(`${id} waiting with a raised hand: the right hand goes above the head`, () => {
      const rig = viewOf(id);
      const { c } = seated('asker', 'down', 'raise_hand');
      const { bone } = pose(rig, c);
      expect(bone('handR').y).toBeGreaterThan(bone('head').y + 0.1);
    });
  }

  it("the Boss as a human wears the owner's skin, hair and outfit, and drawing it again picks up a new look (Review Focus 2)", () => {
    let boss: Appearance = { model: 'human-m-parted', skin: '#8a5a3c', hair: '#1d1b1a', outfit: '#2f4f6f' };
    const rig = viewOf('human-m-parted', () => boss);
    const { c } = seated(BOSS_ID, 'down', 'type');
    pose(rig, c);
    expect(rig.paintOf(BOSS_ID)).toEqual({ top: '#2f4f6f', skin: '#8a5a3c', hair: '#1d1b1a' });
    boss = { ...boss, hair: '#d2b06a', outfit: '#a84a2a' };
    rig.invalidate(BOSS_ID);
    pose(rig, c);
    expect(rig.paintOf(BOSS_ID)).toEqual({ top: '#a84a2a', skin: '#8a5a3c', hair: '#d2b06a' });
  });

  it('every human model carries the three recolour masks, and the robot only the shirt (one shader each)', () => {
    for (const id of IDS) {
      const mesh = models.get(id)!.gltf.scene.getObjectByProperty('isSkinnedMesh', true) as THREE.SkinnedMesh;
      expect(mesh.geometry.hasAttribute('_tint'), id).toBe(true);
      expect(mesh.geometry.hasAttribute('_skin'), id).toBe(id !== 'robot');
      expect(mesh.geometry.hasAttribute('_hair'), id).toBe(id !== 'robot');
    }
  });
});
