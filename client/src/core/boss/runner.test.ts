// The Boss's runner in the sim (P10-14..17): `sim.tickBoss` takes the director's errands and the player's commands and
// walks the Boss with the same steps the agents use. The honesty of it (agents unchanged) is in honesty.test.ts.
import { describe, expect, it } from 'vitest';
import { createMockOffice } from '../../../../shared/demo/mock';
import { DEFAULT_WORLD_OPTIONS } from '../options';
import { Sim } from '../sim/sim';
import { WALK_IDLE_MS } from './arbiter';

const START = Date.UTC(2026, 9, 26, 9, 0, 0);

function setup(): { sim: Sim; clock: { now: number }; run: (ms: number, present?: boolean) => void; agents: string[] } {
  const sim = new Sim({ options: () => ({ ...DEFAULT_WORLD_OPTIONS, liveliness: 'calm' }), template: 'corridor' });
  sim.applySnapshot(createMockOffice({ seed: 3, sessions: 5 }, START).office.commit().snapshot, START);
  const clock = { now: START };
  for (let i = 0; i < 100; i++) sim.update(0.1, (clock.now += 100));
  sim.setBoss(true);
  const run = (ms: number, present = true): void => {
    for (let t = 0; t < ms; t += 100) {
      sim.update(0.1, (clock.now += 100));
      sim.tickBoss({ present }, clock.now);
    }
  };
  return { sim, clock, run, agents: [...sim.chars.keys()] };
}

const atDesk = (sim: Sim): boolean => sim.boss!.ch.atSpot === sim.spots.ofKind('boss')[0]!.id && sim.boss!.ch.seated;
const distance = (sim: Sim, id: string): number => {
  const a = sim.chars.get(id)!;
  return Math.abs(a.tx - sim.boss!.ch.tx) + Math.abs(a.ty - sim.boss!.ch.ty);
};

describe('sim.tickBoss', () => {
  it('does nothing with the Boss off', () => {
    const sim = new Sim({ options: () => DEFAULT_WORLD_OPTIONS, template: 'corridor' });
    expect(sim.tickBoss({ present: true }, START)).toBeNull();
  });

  it('a confirmed owner action sends the Boss to that agent, and back to its desk', () => {
    const { sim, clock, run, agents } = setup();
    const target = agents.find((id) => sim.chars.get(id)!.info.kind === 'main')!;
    run(2_000);
    expect(atDesk(sim)).toBe(true);
    sim.bossActions.push({ kind: 'approved', agentId: target, at: clock.now });
    let closest = Infinity;
    let leftDesk = false;
    for (let t = 0; t < 60_000 && !(leftDesk && atDesk(sim)); t += 100) {
      run(100);
      if (!atDesk(sim)) leftDesk = true;
      closest = Math.min(closest, distance(sim, target));
    }
    expect(leftDesk).toBe(true);
    expect(closest).toBeLessThanOrEqual(1);
    expect(atDesk(sim)).toBe(true);
    expect(sim.boss!.ch.queue).toEqual([]);
  });

  it('the agent leaves right after the owner acted: the errand is dropped, the Boss never moves (Review Focus 2)', () => {
    const { sim, clock, run, agents } = setup();
    const target = agents[0]!;
    run(1_000);
    sim.bossActions.push({ kind: 'approved', agentId: target, at: clock.now });
    sim.chars.get(target)!.leaving = true;
    run(20_000);
    expect(atDesk(sim)).toBe(true);
    expect(sim.boss!.ch.step).toBeNull();
    // an id that was never here
    sim.bossActions.push({ kind: 'answered', agentId: 'ghost', at: clock.now });
    run(20_000);
    expect(atDesk(sim)).toBe(true);
  });

  it('a waiting agent gets a neutral check-in; a denied (never pushed) action gets nothing', () => {
    const { sim, run, agents } = setup();
    run(2_000);
    // nothing was confirmed and nobody waits: it stays at its desk for a few minutes
    run(3 * 60_000);
    expect(atDesk(sim)).toBe(true);
    const target = agents[1]!;
    const a = sim.chars.get(target)!;
    a.info = { ...a.info, status: 'waiting' };
    let left = false;
    for (let t = 0; t < 30_000 && !left; t += 100) {
      run(100);
      left = !atDesk(sim);
    }
    expect(left).toBe(true);
  });

  it('the owner away: the Boss fades out at its desk in about a second, and shows again when back', () => {
    const { sim, run } = setup();
    run(1_000);
    expect(sim.boss!.ch.alpha).toBe(1);
    run(500, false);
    expect(sim.boss!.ch.alpha).toBeGreaterThan(0);
    expect(sim.boss!.ch.alpha).toBeLessThan(1);
    run(1_500, false);
    expect(sim.boss!.ch.alpha).toBe(0);
    run(500, true);
    expect(sim.boss!.ch.alpha).toBeGreaterThan(0);
    run(1_500, true);
    expect(sim.boss!.ch.alpha).toBe(1);
  });

  it('the owner away while the Boss walks: it goes to its desk first, then fades', () => {
    const { sim, run } = setup();
    run(500);
    expect(sim.dispatch({ kind: 'walk-mode', on: true })).toBe(true);
    const g = sim.building.grid;
    let far = { x: 0, y: 0 };
    let best = -1;
    for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) if (g.walkable(x, y)) {
      const d = Math.abs(x - sim.boss!.ch.tx) + Math.abs(y - sim.boss!.ch.ty);
      if (d > best) {
        best = d;
        far = { x, y };
      }
    }
    sim.dispatch({ kind: 'go', tx: far.x, ty: far.y });
    run(2_000);
    expect(atDesk(sim)).toBe(false);
    sim.dispatch({ kind: 'walk-mode', on: false });
    run(500, false);
    expect(sim.boss!.ch.alpha).toBe(1);
    run(60_000, false);
    expect(atDesk(sim)).toBe(true);
    expect(sim.boss!.ch.alpha).toBe(0);
  });

  it('walk mode: a click walks the Boss; 60 s without input hands it back to the director (once), which sends it home', () => {
    const { sim, clock, run } = setup();
    run(500);
    sim.dispatch({ kind: 'walk-mode', on: true });
    expect(sim.arbiter.control).toBe('player');
    expect(sim.boss!.control).toBe('player');
    const spot = sim.spots.ofKind('boss')[0]!;
    const g = sim.building.grid;
    let to = { x: spot.tx, y: spot.ty };
    for (let x = spot.tx + 3; x < g.w; x++) if (g.walkable(x, spot.ty)) {
      to = { x, y: spot.ty };
      break;
    }
    expect(sim.dispatch({ kind: 'go', tx: to.x, ty: to.y })).toBe(true);
    run(15_000);
    expect({ x: sim.boss!.ch.tx, y: sim.boss!.ch.ty }).toEqual(to);
    expect(sim.boss!.ch.seated).toBe(false);
    // the director is silent while the player has the Boss
    run(WALK_IDLE_MS - 20_000);
    expect(sim.boss!.control).toBe('player');
    let timeouts = 0;
    for (let t = 0; t < 30_000; t += 100) {
      sim.update(0.1, (clock.now += 100));
      if (sim.tickBoss({ present: true }, clock.now) === 'timeout') timeouts++;
    }
    expect(timeouts).toBe(1);
    expect(sim.boss!.control).toBe('director');
    run(30_000);
    expect(atDesk(sim)).toBe(true);
  });

  it('walk mode off drops what was queued', () => {
    const { sim, run } = setup();
    sim.dispatch({ kind: 'walk-mode', on: true });
    const spot = sim.spots.ofKind('boss')[0]!;
    sim.dispatch({ kind: 'go', tx: spot.tx + 2, ty: spot.ty });
    run(300);
    sim.dispatch({ kind: 'walk-mode', on: false });
    expect(sim.boss!.ch.queue).toEqual([]);
    expect(sim.boss!.ch.step).toBeNull();
    expect(sim.boss!.control).toBe('director');
  });

  it('return clears the queue it had', () => {
    const { sim, run } = setup();
    const spot = sim.spots.ofKind('boss')[0]!;
    sim.dispatch({ kind: 'walk-mode', on: true });
    sim.dispatch({ kind: 'go', tx: spot.tx + 2, ty: spot.ty });
    sim.dispatch({ kind: 'return' });
    expect(sim.boss!.ch.queue.map((s) => s.t)).toEqual(['exit', 'go', 'enter']);
    run(100);
  });

  it('a long pause (a tab in the background for an hour) is one short frame: no leap, no replay', () => {
    const { sim, clock, run, agents } = setup();
    run(500);
    sim.dispatch({ kind: 'walk-mode', on: true });
    sim.dispatch({ kind: 'go', tx: sim.spots.ofKind('boss')[0]!.tx + 3, ty: sim.spots.ofKind('boss')[0]!.ty });
    run(300);
    const x = sim.boss!.ch.x;
    for (const id of agents) sim.bossActions.push({ kind: 'approved', agentId: id, at: clock.now });
    clock.now += 3_600_000;
    sim.update(0.1, clock.now);
    sim.tickBoss({ present: true }, clock.now);
    expect(Math.abs(sim.boss!.ch.x - x)).toBeLessThan(40);
    // the old actions are long expired: nobody gets a visit for them
    expect(sim.bossActions.drain()).toEqual([]);
  });

  it('turning the Boss off hands back walk mode', () => {
    const { sim } = setup();
    sim.dispatch({ kind: 'walk-mode', on: true });
    sim.setBoss(false);
    expect(sim.arbiter.control).toBe('director');
  });
});
