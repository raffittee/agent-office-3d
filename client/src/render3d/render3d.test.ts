// The 3D layer's pure parts: camera framing, cutaway sides, build easing, the furniture kit, poses, labels.
import { describe, expect, it } from 'vitest';
import type { AgentInfo } from '../../../shared/protocol';
import { DEFAULT_WORLD_OPTIONS } from '../core/options';
import { Character } from '../core/sim/character';
import { FURNITURE, FURNITURE_KINDS, TILE } from '../core/vocab';
import { buildScale, cutKey, farSides, roomBrightness } from './building';
import { cameraKey, frameBounds, viewAxes, ZOOM_MAX, ZOOM_MIN, type CameraRig } from './camera';
import { furnitureParts, wallItemShape } from './kit';
import { BOSS_ID } from '../core/boss/ids';
import { Sim } from '../core/sim/sim';
import { BOSS_LABEL_PRIORITY, declutter, labelFor } from './labels';
import { pickCandidates } from './pick';
import { characterColors, dirYaw, isSeatedPose, lookColors, poseRig, SEAT_Y, HIP_Y, turnTowards, wearsBadge } from './pose';
import { cappedDpr } from './scene';
import { TILE_M, UNIT_M } from './units';

const T0 = Date.parse('2026-10-25T09:00:00Z');

function agent(extra: Partial<AgentInfo> = {}): AgentInfo {
  return {
    id: 'a',
    kind: 'main',
    provider: 'claude-code',
    roomId: '/r',
    name: 'Ana',
    look: 'f',
    role: 'Main agent',
    sessionId: 's',
    account: 'default',
    status: 'working',
    recent: [],
    tasks: [],
    startedAt: T0,
    lastEventAt: T0,
    statusSince: T0,
    stats: { toolCalls: 0, tokensIn: 0, tokensOut: 0, subagents: 0 },
    seed: 1234,
    ...extra,
  };
}

describe('units and camera', () => {
  it('a tile is half a metre', () => {
    expect(TILE * UNIT_M).toBe(TILE_M);
    expect(TILE_M).toBe(0.5);
  });

  it('view axes are orthonormal for every quarter turn', () => {
    for (const yaw of [45, 135, 225, 315]) {
      const { right, up, back } = viewAxes(yaw);
      expect(right.length()).toBeCloseTo(1);
      expect(up.length()).toBeCloseTo(1);
      expect(back.length()).toBeCloseTo(1);
      expect(right.dot(up)).toBeCloseTo(0);
      expect(right.dot(back)).toBeCloseTo(0);
      expect(up.y).toBeGreaterThan(0);
    }
  });

  it('framing fits a bigger area with a larger view, centred on it, within limits', () => {
    const small = frameBounds({ x0: 0, z0: 0, x1: 8, z1: 6 }, 45, 16 / 9);
    const big = frameBounds({ x0: 0, z0: 0, x1: 40, z1: 15 }, 45, 16 / 9);
    expect(big.zoom).toBeGreaterThan(small.zoom);
    expect(big.x).toBe(20);
    expect(big.z).toBe(7.5);
    expect(frameBounds({ x0: 0, z0: 0, x1: 0.1, z1: 0.1 }, 45, 1).zoom).toBe(ZOOM_MIN);
    expect(frameBounds({ x0: 0, z0: 0, x1: 900, z1: 900 }, 45, 1).zoom).toBe(ZOOM_MAX);
    // panels covering half the screen need a wider view
    expect(frameBounds({ x0: 0, z0: 0, x1: 40, z1: 15 }, 45, 16 / 9, { w: 0.5, h: 1 }).zoom).toBeGreaterThan(big.zoom);
  });

  it('caps the device pixel ratio by quality', () => {
    expect(cappedDpr(3, 'medium')).toBe(1.5);
    expect(cappedDpr(3, 'high')).toBe(2);
    // while the post-processing chain draws, high holds several full-size half-float targets (P10-04)
    expect(cappedDpr(3, 'high', true)).toBe(1.5);
    expect(cappedDpr(1, 'high', true)).toBe(1);
    expect(cappedDpr(2, 'low')).toBe(1);
    expect(cappedDpr(0, 'medium')).toBe(1);
  });

  it('cameraKey: moves, turns and zooms the rig, case-insensitively, and ignores other keys (P10-26)', () => {
    const calls: string[] = [];
    const rig = {
      panBy: (x: number, y: number) => calls.push(`pan ${x} ${y}`),
      rotate: (s: number) => calls.push(`rotate ${s}`),
      zoomBy: (f: number) => calls.push(`zoom ${f}`),
    } as unknown as CameraRig;
    const h = { overview: () => calls.push('overview'), escape: () => calls.push('escape') };
    for (const k of ['w', 'W', 'ArrowLeft', 'D', 's', 'Q', 'e', '+', '-', 'F', 'Escape']) expect(cameraKey(rig, k, h)).toBe(true);
    expect(calls).toEqual(['pan 0 60', 'pan 0 60', 'pan 60 0', 'pan -60 0', 'pan 0 -60', 'rotate 1', 'rotate -1', 'zoom 0.8', 'zoom 1.25', 'overview', 'escape']);
    calls.length = 0;
    for (const k of ['x', 'n', 'Enter', 'arrowleft']) expect(cameraKey(rig, k, h)).toBe(false);
    expect(calls).toEqual([]);
  });
});

describe('cutaway and rooms', () => {
  it('two far sides per quarter turn, and the key changes with them', () => {
    expect(farSides(45)).toEqual({ north: true, south: false, west: true, east: false });
    expect(farSides(135)).toEqual({ north: false, south: true, west: true, east: false });
    expect(farSides(225)).toEqual({ north: false, south: true, west: false, east: true });
    expect(farSides(-45)).toEqual({ north: true, south: false, west: false, east: true });
    expect(new Set([45, 135, 225, 315].map(cutKey)).size).toBe(4);
    expect(cutKey(45)).toBe(cutKey(60));
  });

  it('rooms grow while building, shrink while dismantling, and are never pitch black', () => {
    expect(buildScale('building', 0)).toBeLessThan(0.01);
    expect(buildScale('building', 1)).toBe(1);
    expect(buildScale('dismantling', 1)).toBeLessThan(0.01);
    expect(buildScale('ready', 0)).toBe(1);
    expect(buildScale('building', 0.5)).toBeGreaterThan(0.5);
    expect(roomBrightness(0)).toBeGreaterThan(0.25);
    expect(roomBrightness(1)).toBe(1);
  });
});

describe('the placeholder kit', () => {
  it('every furniture kind has boxes inside its footprint (floor) or a wall shape', () => {
    for (const kind of FURNITURE_KINDS) {
      const def = FURNITURE[kind];
      if (def.mount === 'wall') {
        if (kind !== 'door_frame') expect(wallItemShape(kind), kind).not.toBeNull();
        continue;
      }
      const parts = furnitureParts(kind, def.variants?.[0]);
      expect(parts.length, kind).toBeGreaterThan(0);
      const w = def.footprint.w * TILE_M;
      const d = def.footprint.h * TILE_M;
      for (const p of parts) {
        expect(p.x0, kind).toBeGreaterThanOrEqual(-0.001);
        expect(p.x1, kind).toBeLessThanOrEqual(w + 0.001);
        expect(p.z0, kind).toBeGreaterThanOrEqual(-0.001);
        expect(p.z1, kind).toBeLessThanOrEqual(d + 0.001);
        expect(p.y1, kind).toBeGreaterThan(p.y0);
        expect(p.y1, kind).toBeLessThan(2.5);
      }
    }
  });

  it('desk screens sit on the monitor and face the person: desk to the south, desk_back to the north', async () => {
    const { deskScreen } = await import('./screens-model');
    for (const k of ['desk', 'desk_back'] as const) {
      const sc = deskScreen(k)!;
      const monitor = furnitureParts(k).find((p) => p.y1 > 1.1 && p.x1 - p.x0 > 0.5)!;
      // on the monitor's face that looks at the sitter
      expect(Math.abs(sc.z - (sc.facing === 1 ? monitor.z1 : monitor.z0))).toBeLessThan(0.01);
      expect(sc.y - sc.h / 2).toBeGreaterThanOrEqual(monitor.y0);
      expect(sc.y + sc.h / 2).toBeLessThanOrEqual(monitor.y1);
    }
    expect(deskScreen('desk')!.facing).toBe(1);
    expect(deskScreen('desk_back')!.facing).toBe(-1);
    expect(deskScreen('stool')).toBeNull();
  });

  it('a desk screen follows its occupant and the room light', async () => {
    const { deskScreenMode } = await import('./screens-model');
    const c = new Character(agent({ activity: { id: 'x', kind: 'test', icon: '🧪', text: 'Running tests', at: T0 } }));
    c.mode = 'work';
    expect(deskScreenMode(c, 1)).toBe('terminal');
    c.mode = 'wait';
    expect(deskScreenMode(c, 1)).toBe('alert');
    c.mode = 'shell';
    expect(deskScreenMode(c, 1)).toBe('progress');
    c.mode = 'idle';
    expect(deskScreenMode(c, 1)).toBe('idle');
    expect(deskScreenMode(null, 1)).toBe('standby');
    expect(deskScreenMode(c, 0)).toBe('off');
  });
});

describe('poses', () => {
  it('seated poses sink onto the seat with legs forward; walking swings and bobs', () => {
    const sit = poseRig('type', 0, 1, true);
    expect(sit.rootY).toBeCloseTo(SEAT_Y - HIP_Y);
    expect(sit.legL).toBeGreaterThan(1.4);
    const walk = [0, 120, 240, 360].map((t) => poseRig('walk', t, 1, false));
    expect(new Set(walk.map((r) => r.legL.toFixed(2))).size).toBeGreaterThan(1);
    expect(walk.every((r) => r.rootY >= 0)).toBe(true);
    expect(isSeatedPose('raise_hand', true)).toBe(true);
    expect(isSeatedPose('raise_hand', false)).toBe(false);
  });

  it('raising a hand lifts the right arm overhead', () => {
    expect(poseRig('raise_hand', 0, 1, false).armR.pitch).toBeGreaterThan(Math.PI * 0.8);
    expect(poseRig('stand', 0, 1, false).armR.pitch).toBeLessThan(0.3);
  });

  it('turns the shortest way and faces the right direction', () => {
    expect(dirYaw('down')).toBe(0);
    expect(dirYaw('up')).toBeCloseTo(Math.PI);
    expect(turnTowards(3, -3, 10)).toBe(-3);
    expect(turnTowards(3, -3, 0.1)).toBeGreaterThan(3);
  });

  it('looks are deterministic per seed and differ between seeds', () => {
    expect(lookColors(5, false)).toEqual(lookColors(5, false));
    expect(lookColors(5, false).shirt).not.toBe(lookColors(6, false).shirt);
  });

  it("the Boss wears the owner's outfit and hair colour; agents keep their seed's look (P10-13)", () => {
    const paint = { outfit: '#5b7f5c', hairColor: '#8e3b22' };
    const boss = characterColors(BOSS_ID, 9, false, paint);
    expect(boss).toEqual({ ...lookColors(9, false), shirt: '#5b7f5c', hair: '#8e3b22' });
    // without a profile yet, the Boss looks like its seed
    expect(characterColors(BOSS_ID, 9, false, null)).toEqual(lookColors(9, false));
    // an agent never takes the Boss's colours
    expect(characterColors('claude-code:default:s1', 9, false, paint)).toEqual(lookColors(9, false));
  });

  it('every agent wears a provider badge; the Boss does not (it is no provider)', () => {
    expect(wearsBadge('claude-code:default:s1')).toBe(true);
    expect(wearsBadge(BOSS_ID)).toBe(false);
  });
});

describe('labels', () => {
  const opts = { ...DEFAULT_WORLD_OPTIONS };
  const ch = (extra: Partial<AgentInfo> = {}) => {
    const c = new Character(agent(extra));
    c.mode = extra.status === 'waiting' ? 'wait' : 'work';
    return c;
  };

  it('a waiting agent always shows its alert, even zoomed far out or with bubbles off', () => {
    const c = ch({ status: 'waiting', waitingFor: 'approve a permission' });
    for (const o of [opts, { ...opts, bubbles: 'none' as const }]) {
      const l = labelFor(c, T0, o, false, 4);
      expect(l.bubble).toMatchObject({ kind: 'alert', text: 'approve a permission' });
    }
  });

  it('activity bubbles: in "important" mode only right after a change, always in "all", never in "none"', () => {
    const c = ch({ activity: { id: 'x', kind: 'edit', icon: '✏️', text: 'Editing a.ts', at: T0 } });
    c.activityChangedAt = T0;
    expect(labelFor(c, T0 + 1000, opts, false, 30).bubble?.text).toBe('Editing a.ts');
    expect(labelFor(c, T0 + 60_000, opts, false, 30).bubble).toBeNull();
    expect(labelFor(c, T0 + 60_000, { ...opts, bubbles: 'all' }, false, 30).bubble?.text).toBe('Editing a.ts');
    expect(labelFor(c, T0 + 1000, { ...opts, bubbles: 'none' }, false, 30).bubble).toBeNull();
    // the selected agent always shows its activity
    expect(labelFor(c, T0 + 60_000, opts, true, 30).bubble?.text).toBe('Editing a.ts');
  });

  it('names follow the option and the zoom, except for the selection', () => {
    const c = ch();
    expect(labelFor(c, T0, opts, false, 30).name).toBe('Ana');
    expect(labelFor(c, T0, { ...opts, showNames: false }, false, 30).name).toBeNull();
    expect(labelFor(c, T0, opts, false, 5).name).toBeNull();
    expect(labelFor(c, T0, opts, true, 5).name).toBe('Ana');
  });

  it('decluttering keeps the higher priority of two overlapping labels', () => {
    const kept = declutter([
      { id: 'low', rect: { x: 0, y: 0, w: 50, h: 20 }, priority: 1 },
      { id: 'high', rect: { x: 10, y: 5, w: 50, h: 20 }, priority: 60 },
      { id: 'apart', rect: { x: 200, y: 0, w: 50, h: 20 }, priority: 0 },
    ]);
    expect([...kept].sort()).toEqual(['apart', 'high']);
  });

  it("the Boss's label never shows an alert and always loses to a waiting agent's", () => {
    const boss = ch({ id: BOSS_ID, name: 'Boss', kind: 'main', status: 'waiting', waitingFor: 'nothing' });
    boss.mode = 'wait';
    for (const zoom of [4, 12, 30]) {
      for (const selected of [false, true]) {
        const l = labelFor(boss, T0, { ...opts, bubbles: 'all' }, selected, zoom);
        expect(l.bubble?.kind).not.toBe('alert');
        expect(l.priority).toBe(BOSS_LABEL_PRIORITY);
      }
    }
    const waiting = labelFor(ch({ id: 'w', status: 'waiting', waitingFor: 'approve' }), T0, opts, false, 30);
    expect(BOSS_LABEL_PRIORITY).toBeLessThan(waiting.priority);
    // overlapping rects: the waiting agent's bubble stays, whatever the order they come in
    const rect = { x: 0, y: 0, w: 80, h: 40 };
    const items = [
      { id: BOSS_ID, rect, priority: labelFor(boss, T0, opts, false, 30).priority },
      { id: 'w', rect: { ...rect, x: 10 }, priority: waiting.priority },
    ];
    expect([...declutter(items)]).toEqual(['w']);
    expect([...declutter([...items].reverse())]).toEqual(['w']);
  });
});

describe('picking', () => {
  it('only agents can be picked: never the Boss, nor anyone gone, hidden inside or faded out (Review Focus 1)', () => {
    const sim = new Sim();
    const ids = ['a', 'b', 'c', 'd'];
    sim.applySnapshot(
      {
        rev: 1,
        serverTime: T0,
        rooms: [{ id: '/r', name: 'r', path: '/r', slot: 0, seed: 1, createdAt: T0 }],
        agents: ids.map((id) => agent({ id, roomId: '/r' })),
        accounts: [],
        meta: { demo: true, sources: [], providers: [], startedAt: T0, version: 't' },
      },
      T0,
    );
    sim.setBoss(true);
    sim.chars.get('b')!.gone = true;
    sim.chars.get('c')!.inside = true;
    sim.chars.get('d')!.alpha = 0.1;
    expect([...sim.drawables()].some((c) => c.id === BOSS_ID)).toBe(true);
    expect(pickCandidates(sim).map((c) => c.id)).toEqual(['a']);
  });
});

describe('rigged characters', () => {
  const all = () => true;
  const none = () => false;

  it('picks a base clip per pose: seated poses sit, walking walks, the clip covers what it can', async () => {
    const { baseClipFor } = await import('./rig');
    expect(baseClipFor('type', true, all)).toBe('sit');
    expect(baseClipFor('sleep', true, all)).toBe('sit');
    expect(baseClipFor('wait', true, all)).toBe('sit');
    expect(baseClipFor('raise_hand', true, all)).toBe('sit');
    expect(baseClipFor('raise_hand', false, all)).toBe('wave');
    expect(baseClipFor('raise_hand', false, none)).toBe('idle');
    expect(baseClipFor('walk', false, all)).toBe('walk');
    expect(baseClipFor('run', false, none)).toBe('walk');
    expect(baseClipFor('cheer', false, all)).toBe('dance');
    expect(baseClipFor('talk', false, all)).toBe('yes');
    expect(baseClipFor('sulk', false, all)).toBe('no');
    expect(baseClipFor('drink', false, all)).toBe('idle');
  });

  it('layers procedural poses only where the clip does not already do the motion', async () => {
    const { layersFor } = await import('./rig');
    expect(layersFor('walk', 'walk')).toEqual({ arms: false, head: false, lean: false });
    expect(layersFor('raise_hand', 'wave')).toEqual({ arms: false, head: false, lean: false });
    expect(layersFor('type', 'sit')).toEqual({ arms: true, head: true, lean: true });
    expect(layersFor('sit', 'sit').arms).toBe(false);
    expect(layersFor('raise_hand', 'sit').arms).toBe(true);
  });

  it('at least 10 distinct poses are animated (exit criterion): base clip or a procedural layer', async () => {
    const { baseClipFor, layersFor } = await import('./rig');
    const poses = ['stand', 'walk', 'run', 'sit', 'type', 'sleep', 'drink', 'use', 'raise_hand', 'talk', 'stretch', 'read', 'wait', 'cheer', 'sulk'] as const;
    const animated = poses.filter((p) => {
      const base = baseClipFor(p, false, all);
      const l = layersFor(p, base);
      return base !== 'idle' || l.arms || l.head || l.lean;
    });
    expect(animated.length).toBeGreaterThanOrEqual(10);
  });
});

describe('humans by default (P10-07)', () => {
  it('who works in the office: a human body from the look, with hair, skin and shirt from the seed; or the robot', async () => {
    const { appearanceOf } = await import('./rig');
    const agent = (look: 'f' | 'm', seed = 7) => ({ id: `a${seed}`, info: { look, seed, kind: 'main' } as never });
    for (let seed = 1; seed <= 40; seed++) {
      expect(appearanceOf('humans', agent('f', seed), null).model).toMatch(/^human-f-/);
      expect(appearanceOf('humans', agent('m', seed), null).model).toMatch(/^human-m-/);
    }
    expect(appearanceOf('humans', agent('f'), null)).toEqual(appearanceOf('humans', agent('f'), null));
    expect(appearanceOf('robots', agent('f'), null).model).toBe('robot');
    // the Boss is a human wearing the owner's look
    const boss = { body: 'm' as const, skin: 1, hair: 1, hairColor: '#1d1b1a', outfit: '#2f4f6f', accessory: 0 };
    expect(appearanceOf('humans', { id: BOSS_ID, info: { look: 'm', seed: 3, kind: 'main' } as never }, boss)).toMatchObject({ model: 'human-m-buzzed', hair: '#1d1b1a', outfit: '#2f4f6f' });
    expect(appearanceOf('robots', { id: BOSS_ID, info: { look: 'm', seed: 3, kind: 'main' } as never }, boss).outfit).toBe('#2f4f6f');
  });

  it('migrates the saved Characters setting: rigged was the only rigged choice, so it becomes the new default', async () => {
    const { migrateCharacters } = await import('../core/options');
    expect(migrateCharacters('rigged')).toBe('humans');
    expect(migrateCharacters('capsule')).toBe('capsules');
    for (const v of ['humans', 'robots', 'capsules'] as const) expect(migrateCharacters(v)).toBe(v);
    expect(migrateCharacters(undefined)).toBe('humans');
    expect(migrateCharacters(42)).toBe('humans');
  });

  it('arm layers: the robot keeps the pose rig as it is; a tuned model lifts less at the desk and bends the elbow', async () => {
    const { armLift } = await import('./rig');
    const { DEFAULT_ARMS } = await import('../../../shared/character-profile');
    const D = Math.PI / 180;
    const tuned = { typeLift: 0.4, raiseLift: 0.9, elbow: 0.5, raiseElbow: -1 };
    // the robot's (the defaults): unchanged, seated or not, and no elbow
    expect(armLift(68 * D, true, DEFAULT_ARMS)).toEqual({ upper: 68 * D, elbow: 0 });
    // seated at the desk: scaled, with the full elbow bend at the typing pitch and less below it
    expect(armLift(68 * D, true, tuned).upper).toBeCloseTo(68 * D * 0.4);
    expect(armLift(68 * D, true, tuned).elbow).toBeCloseTo(0.5);
    expect(armLift(34 * D, true, tuned).elbow).toBeCloseTo(0.25);
    // a raised hand: raiseLift, and the forearm straightened
    expect(armLift(170 * D, true, tuned)).toEqual({ upper: 170 * D * 0.9, elbow: -1 });
    // standing: the idle clip hangs the arms for every model, so the pose rig applies as it is
    expect(armLift(68 * D, false, tuned)).toEqual({ upper: 68 * D, elbow: 0 });
  });
});
