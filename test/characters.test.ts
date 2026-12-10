// The rigged characters on their committed models (P10-07, Review Focus 1–2): the renderer's RigView drives the real
// GLBs here, so these check what the office shows. A seated character's hips land on the seat (not behind the chair),
// the seat takes its weight (no floating or sinking), typing keeps the hands at the desk, and a raised hand goes up.
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { beforeAll, describe, expect, it } from 'vitest';
import type { CharacterProfile } from '../shared/character-profile';
import type { AgentInfo } from '../shared/protocol';
import { BOSS_ID } from '../client/src/core/boss/ids';
import { SEAT_FOOT_DY } from '../client/src/core/layout/builder';
import type { Appearance } from '../client/src/core/appearance';
import { RUN_SPEED, WALK_SPEED } from '../client/src/core/constants';
import { Character } from '../client/src/core/sim/character';
import { TILE, type Dir, type Pose } from '../client/src/core/vocab';
import { SEAT_Y } from '../client/src/render3d/pose';
import { RIG_MODELS, RigView, type RigModel } from '../client/src/render3d/rig';
import { strideScale } from '../client/src/render3d/stride';
import { mx, mz, UNIT_M } from '../client/src/render3d/units';

const DIR = join(resolve(fileURLToPath(new URL('..', import.meta.url))), 'client/public/assets/characters');

/** A model: its GLB, and the profile it shares (the hair-style variants of a body share one: human-m-parted-beard → human-m). */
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
const IDS = ['robot', 'human-m-parted', 'human-m-buzzed', 'human-m-parted-beard', 'human-m-buzzed-beard', 'human-f-buns', 'human-f-long', 'human-f-buzzed'] as const;
/** The profile a model shares: every human body has one (`human-m`, `human-f`), whatever its hair style (R6). */
const profileOf = (id: string): string => id.replace(/^(human-[mf]).*$/, '$1');
const models = new Map<string, RigModel>();
const look = (model: string): Appearance => ({ model, skin: '#c68b62', hair: '#3b2a20', outfit: '#5b7f5c' });
/** A view of one model. */
const viewOf = (id: string, appearance: (c: Character) => Appearance = () => look(id)) => new RigView(new Map([[id, models.get(id)!]]), appearance);

beforeAll(async () => {
  for (const id of IDS) models.set(id, await load(id, profileOf(id)));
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

  for (const id of ['human-m-parted', 'human-m-parted-beard', 'human-m-buzzed-beard', 'human-f-buns', 'human-f-buzzed'] as const) {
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

  it('every human model carries the three recolour masks and the _blink mask, and the robot only the shirt (one shader each)', () => {
    for (const id of IDS) {
      const mesh = models.get(id)!.gltf.scene.getObjectByProperty('isSkinnedMesh', true) as THREE.SkinnedMesh;
      expect(mesh.geometry.hasAttribute('_tint'), id).toBe(true);
      expect(mesh.geometry.hasAttribute('_skin'), id).toBe(id !== 'robot');
      expect(mesh.geometry.hasAttribute('_hair'), id).toBe(id !== 'robot');
      // GLTFLoader lower-cases custom attribute names; a stale build without the eye mask fails here
      expect(mesh.geometry.hasAttribute('_blink'), `${id} _blink`).toBe(id !== 'robot');
    }
  });

  it('every hair-style variant of a body maps to that body\'s profile, and its GLB loads with it (R6)', () => {
    expect(profileOf('human-m-parted-beard')).toBe('human-m');
    expect(profileOf('human-m-buzzed-beard')).toBe('human-m');
    expect(profileOf('human-f-long')).toBe('human-f');
    expect(RIG_MODELS.humans['human-m-parted-beard']).toBe('human-m');
    expect(RIG_MODELS.humans['human-m-buzzed-beard']).toBe('human-m');
    expect(RIG_MODELS.humans['human-f-long']).toBe('human-f');
    expect(Object.keys(RIG_MODELS.humans)).toEqual(IDS.filter((i) => i !== 'robot'));
    for (const id of IDS.filter((i) => i !== 'robot')) expect(models.get(id)!.profile.file, id).toBe(`${profileOf(id)}-${profileOf(id) === 'human-m' ? 'parted' : 'buns'}.glb`);
  });
});

// ---------------------------------------------------------------- stride matching (P10-29)

/**
 * The ground speed (office m/s) a clip's feet cover, measured on the real model with the three mixer: the sole's travel
 * relative to the body while it is low (a stance), as a straight-line fit over the longest run of low frames, for the
 * left and the right foot, averaged, times the profile's scale. The sole is the centroid of the 25 lowest vertices of
 * each side in the bind pose, tracked through the skinning.
 */
function measureGroundSpeed(model: RigModel, clipName: string): number {
  const root = cloneSkinned(model.gltf.scene);
  const mesh = root.getObjectByProperty('isSkinnedMesh', true) as THREE.SkinnedMesh;
  const clip = model.gltf.animations.find((a) => a.name === clipName)!;
  const n = mesh.geometry.getAttribute('position').count;
  const v = new THREE.Vector3();
  root.updateMatrixWorld(true);
  const bind: { i: number; x: number; y: number }[] = [];
  for (let i = 0; i < n; i++) {
    mesh.getVertexPosition(i, v);
    bind.push({ i, x: v.x, y: v.y });
  }
  const mixer = new THREE.AnimationMixer(root);
  mixer.clipAction(clip).play();
  const FRAMES = 120;
  const speeds: number[] = [];
  for (const side of [1, -1]) {
    const sole = bind.filter((b) => b.x * side > 0.02).sort((a, b) => a.y - b.y).slice(0, 25).map((b) => b.i);
    const Y: number[] = [];
    const Z: number[] = [];
    for (let f = 0; f < FRAMES; f++) {
      mixer.setTime((clip.duration * f) / FRAMES);
      root.updateMatrixWorld(true);
      let y = 0;
      let z = 0;
      for (const i of sole) {
        mesh.getVertexPosition(i, v);
        y += v.y;
        z += v.z;
      }
      Y.push(y / sole.length);
      Z.push(z / sole.length);
    }
    const lo = Math.min(...Y);
    const low = Y.map((y) => y <= lo + 0.25 * (Math.max(...Y) - lo));
    const start = low.indexOf(false);
    let best: number[] = [];
    let cur: number[] = [];
    for (let q = 0; q < FRAMES; q++) {
      const f = (start + q) % FRAMES;
      if (low[f]) cur.push(f);
      else {
        if (cur.length > best.length) best = cur;
        cur = [];
      }
    }
    if (cur.length > best.length) best = cur;
    const t = best.map((_, q) => (q * clip.duration) / FRAMES);
    const z = best.map((f) => Z[f]!);
    const mt = t.reduce((a, b) => a + b, 0) / t.length;
    const mz = z.reduce((a, b) => a + b, 0) / z.length;
    let num = 0;
    let den = 0;
    for (let q = 0; q < t.length; q++) {
      num += (t[q]! - mt) * (z[q]! - mz);
      den += (t[q]! - mt) ** 2;
    }
    speeds.push(Math.abs(num / den));
  }
  return ((speeds[0]! + speeds[1]!) / 2) * model.profile.scale;
}

describe('stride matching on the committed models (P10-29)', () => {
  for (const id of ['robot', 'human-m-parted', 'human-f-long'] as const) {
    for (const [kind, key] of [['walk', 'walkSpeed'], ['run', 'runSpeed']] as const) {
      it(`${id}: the ${kind} clip's foot travel matches the profile's ${key} within 10% (office m/s, at the profile scale)`, () => {
        const model = models.get(id)!;
        const nominal = model.profile.clips[key];
        expect(nominal, `${key} in ${id}'s profile`).toBeGreaterThan(0);
        const measured = measureGroundSpeed(model, model.profile.clips[kind]!);
        expect(Math.abs(nominal! - measured) / measured, `${id} ${kind}: profile ${nominal}, measured ${measured.toFixed(3)}`).toBeLessThan(0.1);
      });
    }
  }

  /** A walking character that moves `mps` m/s along x for `seconds`, synced at `hz`; `visible` as RigView takes it. */
  function stroll(rig: RigView, c: Character, mps: number, seconds: number, hz: number, visible = true): void {
    const dt = 1 / hz;
    for (let i = 0; i < Math.round(seconds * hz); i++) {
      c.x += (mps / UNIT_M) * dt;
      rig.sync([c], dt, () => visible);
    }
  }
  const walker = (id: string, over: Partial<AgentInfo> = {}): Character => {
    const c = new Character(info(id, over));
    c.x = 100;
    c.y = 100;
    c.pose = 'walk';
    c.dir = 'right';
    c.seated = false;
    return c;
  };

  it('a person walking at the sim speed plays the walk clip at real speed / the clip speed', () => {
    const rig = viewOf('human-m-parted');
    const c = walker('w');
    stroll(rig, c, WALK_SPEED * UNIT_M, 2, 60);
    const s = rig.strideOf('w')!;
    expect(s.clip).toBe('walk');
    expect(s.speed).toBeCloseTo(WALK_SPEED * UNIT_M, 2);
    expect(s.timeScale).toBeCloseTo(strideScale(WALK_SPEED * UNIT_M, models.get('human-m-parted')!.profile.clips.walkSpeed!), 2);
  });

  it('a running person plays the run clip at its own scale, and stopping goes back to speed 1 for idle', () => {
    const rig = viewOf('human-f-long');
    const c = walker('r');
    c.pose = 'run';
    stroll(rig, c, RUN_SPEED * UNIT_M, 2, 60);
    const run = rig.strideOf('r')!;
    expect(run.clip).toBe('run');
    expect(run.timeScale).toBeCloseTo(strideScale(RUN_SPEED * UNIT_M, models.get('human-f-long')!.profile.clips.runSpeed!), 2);
    c.pose = 'stand';
    stroll(rig, c, 0, 0.5, 60);
    const idle = rig.strideOf('r')!;
    expect(idle.clip).toBe('idle');
    expect(idle.timeScale, 'idle plays at its own speed').toBe(1);
  });

  it('every clip starts at its own speed: going from a fast walk to sitting never leaves a sped-up clip (crossfades do not pop)', () => {
    const rig = viewOf('human-m-parted');
    const c = walker('x');
    stroll(rig, c, 1.7, 1, 60);
    expect(rig.strideOf('x')!.timeScale).toBeGreaterThan(1.2);
    c.pose = 'type';
    c.seated = true;
    stroll(rig, c, 0, 0.2, 60);
    const s = rig.strideOf('x')!;
    expect(s.clip).toBe('sit');
    expect(s.timeScale).toBe(1);
  });

  it('a teleport (placed on a tile, an elevator exit) is not a speed (Review Focus 1)', () => {
    for (const hz of [60, 15]) {
      const rig = viewOf('human-m-parted');
      const c = walker('t');
      stroll(rig, c, 1.6, 1, hz);
      let worst = 0;
      c.x += 40 / UNIT_M; // 40 m away, in one frame
      for (let i = 0; i < 5; i++) {
        rig.sync([c], 1 / hz, () => true);
        worst = Math.max(worst, rig.strideOf('t')!.speed);
      }
      expect(worst, `${hz} Hz`).toBeLessThan(RUN_SPEED * UNIT_M);
      c.inside = true; // an elevator ride: hidden, then out somewhere else
      stroll(rig, c, 0, 0.5, hz);
      c.inside = false;
      c.x += 25 / UNIT_M;
      rig.sync([c], 1 / hz, () => true);
      expect(rig.strideOf('t')!.speed, `${hz} Hz after the ride`).toBeLessThan(RUN_SPEED * UNIT_M);
    }
  });

  it('a subagent (0.86 scale) at the same ground speed plays its clip faster, so its shorter stride does not skate (Review Focus 2)', () => {
    const rig = viewOf('human-f-long');
    const main = walker('m', { look: 'f' });
    const sub = walker('s', { look: 'f', kind: 'sub' });
    const dt = 1 / 60;
    // 1.2 m/s: slow enough that neither clip sits on the clamp, so the ratio shows
    for (let i = 0; i < 120; i++) {
      main.x += (1.2 / UNIT_M) * dt;
      sub.x += (1.2 / UNIT_M) * dt;
      rig.sync([main, sub], dt, () => true);
    }
    const a = rig.strideOf('m')!.timeScale;
    const b = rig.strideOf('s')!.timeScale;
    expect(b / a).toBeCloseTo(1 / 0.86, 2);
  });

  it('an off-screen walker (quarter-rate updates) reads the same speed, from the elapsed time and not the frame time', () => {
    const rig = viewOf('human-m-parted');
    const c = walker('o');
    stroll(rig, c, 1.6, 3, 60, false);
    expect(rig.strideOf('o')!.speed).toBeCloseTo(1.6, 1);
  });
});

// ---------------------------------------------------------------- blinking (P10-28)

describe('blinking on the committed models (P10-28)', () => {
  const standing = (id: string, over: Partial<AgentInfo> = {}): Character => {
    const c = new Character(info(id, over));
    c.x = 100;
    c.y = 100;
    c.pose = 'stand';
    c.dir = 'down';
    return c;
  };
  /** Runs `seconds` at 60 Hz and returns the eye-closed amount after each frame. */
  function eyes(rig: RigView, c: Character, seconds: number, visible = true): number[] {
    const out: number[] = [];
    for (let i = 0; i < Math.round(seconds * 60); i++) {
      rig.sync([c], 1 / 60, () => visible);
      out.push(rig.blinkOf(c.id)!);
    }
    return out;
  }

  it('a person on screen blinks within 7 s, and the eyes are open the rest of the time', () => {
    const rig = viewOf('human-m-parted');
    const out = eyes(rig, standing('b', { seed: 77 }), 7);
    expect(Math.max(...out)).toBeGreaterThan(0.95);
    expect(out.filter((v) => v === 0).length).toBeGreaterThan(out.length * 0.8);
  });

  it('the robot has no eyes to close: its shader has no blink mask', () => {
    const rig = viewOf('robot');
    const out = eyes(rig, standing('r'), 8);
    expect(Math.max(...out)).toBe(0);
  });

  it('a person asleep keeps their eyes closed, and wakes with them open', () => {
    const rig = viewOf('human-f-long');
    const { c } = seated('z', 'down', 'sleep', { look: 'f' });
    expect(new Set(eyes(rig, c, 3).slice(1))).toEqual(new Set([1]));
    c.pose = 'type';
    expect(eyes(rig, c, 0.1)[0]).toBe(0);
  });

  it('nobody blinks under reduced motion, then they do again', () => {
    const rig = viewOf('human-m-parted');
    const c = standing('m', { seed: 5 });
    rig.reducedMotion = () => true;
    expect(Math.max(...eyes(rig, c, 20))).toBe(0);
    rig.reducedMotion = () => false;
    expect(Math.max(...eyes(rig, c, 8))).toBeGreaterThan(0.95);
  });

  it('an off-screen person does not blink, and comes back with the eyes open and no burst (Review Focus 4)', () => {
    const rig = viewOf('human-m-parted');
    const c = standing('o', { seed: 12 });
    eyes(rig, c, 3);
    const frozen = rig.blinkOf('o')!;
    expect(Math.max(...eyes(rig, c, 30, false))).toBe(frozen);
    const back = eyes(rig, c, 1.5);
    expect(back[0]).toBe(0);
    let blinks = 0;
    for (let i = 1; i < back.length; i++) if (back[i - 1] === 0 && back[i]! > 0) blinks++;
    expect(blinks).toBeLessThanOrEqual(2); // at most one blink, which may be a double
  });

  it('the shader reads the eye mask as the fourth slot and mixes toward the skin colour (a fresh program for a changed shader)', () => {
    const rig = viewOf('human-m-parted');
    const c = standing('s');
    rig.sync([c], 0.1, () => true);
    const material = (rig as unknown as { chars: Map<string, { material: THREE.MeshLambertMaterial }> }).chars.get('s')!.material;
    const shader = { uniforms: {} as Record<string, { value: unknown }>, vertexShader: '#include <begin_vertex>', fragmentShader: '#include <color_fragment>\n#include <emissivemap_fragment>' };
    material.onBeforeCompile(shader as never, undefined as never);
    expect(shader.vertexShader).toContain('attribute float _blink;');
    expect(shader.vertexShader).toContain('vSlots = vec4(_tint, _skin, _hair, _blink);');
    expect(shader.fragmentShader).toContain('varying vec4 vSlots;');
    expect(shader.fragmentShader).toContain('vSlots.w * uBlink');
    expect(shader.uniforms.uBlink).toBeDefined();
    expect(material.customProgramCacheKey()).toContain('blink');
  });
});
