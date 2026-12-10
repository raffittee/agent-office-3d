// PlayerCommand and the pure dispatch (P10-27, design §1): the only way the player moves the Boss. Invalid commands do
// nothing, walk mode flips the Boss's control, and no command ever touches an agent (AC1 with commands dispatched).
import { describe, expect, it } from 'vitest';
import { createMockOffice } from '../../../../shared/demo/mock';
import { DEFAULT_WORLD_OPTIONS } from '../options';
import { BLOCKED } from '../nav/grid';
import type { Character } from '../sim/character';
import { Sim } from '../sim/sim';
import { canWalk, type PlayerCommand } from './commands';

const START = Date.UTC(2026, 9, 26, 9, 0, 0);
const STEP_MS = 100;

function newSim(): Sim {
  return new Sim({ options: () => ({ ...DEFAULT_WORLD_OPTIONS, liveliness: 'lively' }), template: 'corridor' });
}

/** A sim with a few agents at their desks, and the Boss on (or off). */
function officeSim(boss: boolean): Sim {
  const mock = createMockOffice({ seed: 3, sessions: 5 }, START);
  const sim = newSim();
  sim.applySnapshot(mock.office.commit().snapshot, START);
  for (let i = 1; i <= 100; i++) sim.update(0.1, START + i * 100);
  if (boss) sim.setBoss(true, 'Rafa');
  return sim;
}

const agentSignature = (c: Character) => [c.info.status, c.mode, c.homeSpot, c.atSpot, c.pose, c.x.toFixed(3), c.y.toFixed(3), c.tx, c.ty, c.step?.t ?? '-', c.queue.map((s) => s.t).join(','), c.tempSpots.join(',')].join('|');
const everyone = (sim: Sim) => [...sim.chars.values()].map(agentSignature).join('\n');
const blockedTile = (sim: Sim) => {
  const g = sim.building.grid;
  for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) if (g.get(x, y) === BLOCKED) return { x, y };
  throw new Error('no blocked tile');
};
const freeTile = (sim: Sim) => {
  const spot = sim.spots.ofKind('boss')[0]!;
  return { x: spot.tx, y: spot.ty };
};

describe('dispatch: invalid commands change nothing and return false', () => {
  it('the Boss off: every command is refused', () => {
    const sim = officeSim(false);
    const before = everyone(sim);
    const agent = [...sim.chars.keys()][0]!;
    const to = freeTile(sim);
    const cmds: PlayerCommand[] = [{ kind: 'go', tx: to.x, ty: to.y }, { kind: 'visit', agentId: agent }, { kind: 'return' }, { kind: 'walk-mode', on: true }];
    for (const cmd of cmds) expect(sim.dispatch(cmd), cmd.kind).toBe(false);
    expect(sim.boss).toBeNull();
    expect(everyone(sim)).toBe(before);
  });

  it('go to a tile that cannot be walked on (or lies outside the building)', () => {
    const sim = officeSim(true);
    const boss = sim.boss!;
    const before = { control: boss.control, queue: boss.ch.queue.length, x: boss.ch.x, y: boss.ch.y };
    const bad = blockedTile(sim);
    for (const [tx, ty] of [[bad.x, bad.y], [-1, 0], [0, -4], [10_000, 3], [1.5, 2], [Number.NaN, 2]] as const) {
      expect(sim.dispatch({ kind: 'go', tx, ty }), `${tx},${ty}`).toBe(false);
    }
    expect({ control: boss.control, queue: boss.ch.queue.length, x: boss.ch.x, y: boss.ch.y }).toEqual(before);
  });

  it('visit an agent that is not in the office', () => {
    const sim = officeSim(true);
    const before = everyone(sim);
    expect(sim.dispatch({ kind: 'visit', agentId: 'nobody:here' })).toBe(false);
    // the Boss is not an agent either
    expect(sim.dispatch({ kind: 'visit', agentId: sim.boss!.ch.id })).toBe(false);
    expect(sim.boss!.ch.queue).toHaveLength(0);
    expect(everyone(sim)).toBe(before);
  });
});

describe('dispatch: valid commands', () => {
  it('walk-mode flips the Boss between director and player control', () => {
    const sim = officeSim(true);
    expect(sim.boss!.control).toBe('director');
    expect(sim.dispatch({ kind: 'walk-mode', on: true })).toBe(true);
    expect(sim.boss!.control).toBe('player');
    expect(sim.dispatch({ kind: 'walk-mode', on: false })).toBe(true);
    expect(sim.boss!.control).toBe('director');
  });

  it('go queues a walk to the tile on the Boss, with the existing step types (standing up first when seated)', () => {
    const sim = officeSim(true);
    const boss = sim.boss!;
    const to = freeTile(sim);
    expect(sim.dispatch({ kind: 'go', tx: to.x, ty: to.y })).toBe(true);
    expect(boss.ch.queue.map((s) => s.t)).toEqual(['exit', 'go']);
    expect(boss.ch.queue[1]).toMatchObject({ t: 'go', tx: to.x, ty: to.y });
    // a new go replaces the pending one
    expect(sim.dispatch({ kind: 'go', tx: to.x, ty: to.y })).toBe(true);
    expect(boss.ch.queue).toHaveLength(2);
  });

  it('visit queues a walk to a free tile next to the agent', () => {
    const sim = officeSim(true);
    const agent = [...sim.chars.values()][0]!;
    expect(sim.dispatch({ kind: 'visit', agentId: agent.id })).toBe(true);
    const go = sim.boss!.ch.queue.find((s) => s.t === 'go');
    expect(go).toBeDefined();
    if (go?.t !== 'go') throw new Error('unreachable');
    expect(Math.max(Math.abs(go.tx - agent.tx), Math.abs(go.ty - agent.ty))).toBeLessThanOrEqual(1);
    expect(sim.building.grid.walkable(go.tx, go.ty)).toBe(true);
  });

  it('return queues the walk back to the boss chair and sitting down', () => {
    const sim = officeSim(true);
    const spot = sim.spots.ofKind('boss')[0]!;
    expect(sim.dispatch({ kind: 'return' })).toBe(true);
    const q = sim.boss!.ch.queue;
    expect(q.map((s) => s.t)).toEqual(['exit', 'go', 'enter']);
    expect(q[1]).toMatchObject({ tx: spot.tx, ty: spot.ty });
    expect(q[2]).toMatchObject({ spot: spot.id });
  });

  it('the queued steps wait for the Boss runner (P10-17): the Boss stays seated and nothing moves yet', () => {
    const sim = officeSim(true);
    const spot = sim.spots.ofKind('boss')[0]!;
    sim.dispatch({ kind: 'go', tx: spot.tx, ty: spot.ty });
    for (let i = 0; i < 20; i++) sim.update(0.1, START + 20_000 + i * 100);
    expect({ x: sim.boss!.ch.x, y: sim.boss!.ch.y, pose: sim.boss!.ch.pose }).toEqual({ x: spot.x, y: spot.y, pose: 'sit' });
  });
});

describe('commands never touch an agent (AC1 with commands dispatched)', () => {
  it('two seeded offices, one with a Boss that takes commands all the time: every agent equal at every step', { timeout: 120_000 }, () => {
    const mockA = createMockOffice({ seed: 7, sessions: 8 }, START);
    const mockB = createMockOffice({ seed: 7, sessions: 8 }, START);
    const plain = newSim();
    const withBoss = newSim();
    const first = mockA.office.commit().snapshot;
    plain.applySnapshot(first, START);
    withBoss.applySnapshot(mockB.office.commit().snapshot, START);
    withBoss.setBoss(true);
    let now = START;
    let steps = 0;
    let accepted = 0;
    let refused = 0;
    const bad = blockedTile(withBoss);
    while (now < START + 30 * 60_000) {
      now += STEP_MS;
      steps++;
      const a = steps % 3 === 0 ? mockA.step(now) : null;
      const b = steps % 3 === 0 ? mockB.step(now) : null;
      if (a?.changed) plain.applySnapshot(a.snapshot, now);
      if (b?.changed) withBoss.applySnapshot(b.snapshot, now);
      // a command every half second, valid and invalid, naming real agents
      if (steps % 5 === 0) {
        const ids = [...withBoss.chars.keys()];
        const spot = withBoss.spots.ofKind('boss')[0]!;
        const cmds: PlayerCommand[] = [
          { kind: 'visit', agentId: ids[steps % Math.max(1, ids.length)] ?? 'none' },
          { kind: 'walk-mode', on: steps % 10 === 0 },
          { kind: 'go', tx: spot.tx, ty: spot.ty },
          { kind: 'go', tx: bad.x, ty: bad.y },
          { kind: 'return' },
          { kind: 'visit', agentId: 'ghost' },
        ];
        for (const cmd of cmds) withBoss.dispatch(cmd) ? accepted++ : refused++;
      }
      plain.update(STEP_MS / 1000, now);
      withBoss.update(STEP_MS / 1000, now);
      plain.effects.length = 0;
      withBoss.effects.length = 0;
      if (steps % 10 === 0) expect(everyone(withBoss), `at ${now - START} ms`).toBe(everyone(plain));
    }
    expect(everyone(withBoss)).toBe(everyone(plain));
    expect(plain.chars.size).toBeGreaterThan(3);
    expect(accepted).toBeGreaterThan(100);
    expect(refused).toBeGreaterThan(100);
    // the queue stays bounded: each command replaces the last
    expect(withBoss.boss!.ch.queue.length).toBeLessThanOrEqual(3);
  });
});

describe('canWalk (P10-17: G with nothing to walk does nothing)', () => {
  it('needs the Boss on and a boss desk', () => {
    expect(canWalk(officeSim(true))).toBe(true);
    expect(canWalk(officeSim(false))).toBe(false);
    // before the first snapshot there is no building to walk in
    const empty = newSim();
    empty.setBoss(true);
    expect(canWalk(empty)).toBe(false);
  });

  it('G with nothing to walk changes nothing: the dispatch is not even made', () => {
    const sim = officeSim(false);
    expect(canWalk(sim)).toBe(false);
    expect(sim.boss).toBeNull();
    expect(sim.arbiter.control).toBe('director');
  });
});
