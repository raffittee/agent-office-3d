// The Boss's honesty tests (P10-23, design R1/R2, AC1 and AC3): the Boss is drawn, never counted, and the agents behave
// exactly the same with and without it. Two sims are fed the same seeded demo office (the server's reducer, driven by
// the demo simulator) on a simulated clock; at every 100 ms step every agent's status, seat, pose, errand queue and
// position must match.
import { describe, expect, it } from 'vitest';
import { createMockOffice } from '../../../../shared/demo/mock';
import type { OfficeSnapshot } from '../../../../shared/protocol';
import { BOSS_AREA_ID } from '../layout/core';
import { DEFAULT_WORLD_OPTIONS } from '../options';
import type { Character } from '../sim/character';
import { Sim } from '../sim/sim';
import { bossInfo } from './boss';
import { BOSS_ID } from './ids';

const START = Date.UTC(2026, 9, 26, 9, 0, 0);
const STEP_MS = 100;
/** The office (the server's reducer) commits a snapshot every 300 ms of simulated time; the sims step every 100 ms. */
const OFFICE_EVERY = 3;
const HOUR = 3_600_000;

function newSim(): Sim {
  // 'lively': the most outings, gatherings and errands, so the most chances for the Boss to get in the way
  return new Sim({ options: () => ({ ...DEFAULT_WORLD_OPTIONS, liveliness: 'lively' }), template: 'corridor' });
}

/** Everything about an agent that the Boss must never change. */
function signature(c: Character): string {
  return [
    c.info.status,
    c.mode,
    c.homeSpot,
    c.atSpot,
    c.pose,
    c.held,
    c.x.toFixed(3),
    c.y.toFixed(3),
    c.tx,
    c.ty,
    c.step?.t ?? '-',
    c.queue.map((s) => s.t).join(','),
    c.tempSpots.join(','),
  ].join('|');
}

function compare(a: Sim, b: Sim, now: number): void {
  const ids = [...a.chars.keys()].sort();
  const other = [...b.chars.keys()].sort();
  if (ids.join() !== other.join()) expect(other, `agents at ${now - START} ms`).toEqual(ids);
  for (const id of ids) {
    const sa = signature(a.chars.get(id)!);
    const sb = signature(b.chars.get(id)!);
    if (sa !== sb) expect(sb, `${id} at ${now - START} ms`).toBe(sa);
  }
}

/**
 * Runs one seeded office for `ms` through a sim without the Boss and one sim per entry of `bossAt` (ms from the start
 * when that sim turns the Boss on), comparing every Boss sim with the plain one at every step.
 */
function honestyRun(ms: number, bossAt: number[]): { plain: Sim; withBoss: Sim[]; bossSpotTaken: boolean; agentsSeen: number; seatedAtArrival: number[] } {
  const mock = createMockOffice({ seed: 7, sessions: 8 }, START);
  const plain = newSim();
  const withBoss = bossAt.map(() => newSim());
  const all = [plain, ...withBoss];
  let now = START;
  let steps = 0;
  const first: OfficeSnapshot = mock.office.commit().snapshot;
  for (const sim of all) sim.applySnapshot(first, now);
  let bossSpotTaken = false;
  const seatedAtArrival: number[] = [];
  const seen = new Set<string>();
  const bossSpot = plain.spots.ofKind('boss')[0]!;
  while (now < START + ms) {
    const t = now - START;
    withBoss.forEach((sim, i) => {
      if (sim.boss || t < bossAt[i]!) return;
      seatedAtArrival[i] = [...sim.chars.values()].filter((c) => c.seated && c.atSpot === c.homeSpot).length;
      sim.setBoss(true);
    });
    now += STEP_MS;
    const r = ++steps % OFFICE_EVERY === 0 ? mock.step(now) : null;
    for (const sim of all) {
      if (r?.changed) sim.applySnapshot(r.snapshot, now);
      sim.update(STEP_MS / 1000, now);
      sim.effects.length = 0;
      if (sim.spots.ownerOf(bossSpot.id) !== undefined) bossSpotTaken = true;
    }
    for (const sim of withBoss) compare(plain, sim, now);
    for (const id of plain.chars.keys()) seen.add(id);
  }
  return { plain, withBoss, bossSpotTaken, agentsSeen: seen.size, seatedAtArrival };
}

describe('the Boss is honest (AC1)', () => {
  it(
    '2 simulated hours with and without the Boss (on from the start, or arriving after 30 minutes with agents seated): every agent identical at every 100 ms step',
    { timeout: 180_000 },
    () => {
      const r = honestyRun(2 * HOUR, [0, 30 * 60_000]);
      expect(r.withBoss.every((sim) => sim.boss !== null)).toBe(true);
      // the run must have exercised something: arrivals, departures, a busy office
      expect(r.agentsSeen).toBeGreaterThan(8);
      // the warm start really is warm: agents were at their desks when the Boss arrived
      expect(r.seatedAtArrival[1]).toBeGreaterThan(2);
      // nobody (agent or Boss) ever reserved the Boss's chair
      expect(r.bossSpotTaken).toBe(false);
    },
  );
});

describe('the Boss is never an agent (AC3)', () => {
  it('drawn but not in sim.chars, and setBoss leaves the agent count alone', () => {
    const mock = createMockOffice({ seed: 3, sessions: 5 }, START);
    const sim = newSim();
    sim.applySnapshot(mock.office.commit().snapshot, START);
    sim.update(0.1, START + 100);
    const before = sim.chars.size;
    sim.setBoss(true);
    expect(sim.chars.has(BOSS_ID)).toBe(false);
    expect(sim.chars.size).toBe(before);
    expect([...sim.drawables()].some((c) => c.id === BOSS_ID)).toBe(true);
    expect([...sim.drawables()].length).toBe(before + 1);
    // the snapshot the sim was fed never names the Boss either
    expect(mock.office.commit().snapshot.agents.some((a) => a.id === BOSS_ID)).toBe(false);
  });

  it('off: drawables() is exactly the agents', () => {
    const sim = newSim();
    sim.applySnapshot(createMockOffice({ seed: 3, sessions: 5 }, START).office.commit().snapshot, START);
    sim.setBoss(true);
    sim.setBoss(false);
    expect(sim.boss).toBeNull();
    expect([...sim.drawables()]).toEqual([...sim.chars.values()]);
  });

  it("the Boss's info is a client-only actor: its own id, a custom provider, idle, in the boss area", () => {
    const info = bossInfo('Rafa', 42);
    expect(info).toMatchObject({ id: BOSS_ID, kind: 'main', provider: 'custom:boss', status: 'idle', roomId: BOSS_AREA_ID, name: 'Rafa', seed: 42, recent: [], tasks: [] });
  });
});

describe('the Boss sits at the boss desk', () => {
  const bossSpot = (sim: Sim) => sim.spots.ofKind('boss')[0]!;

  it('seated, facing the spot, without reserving it', () => {
    const sim = newSim();
    sim.setBoss(true, 'Rafa');
    const ch = sim.boss!.ch;
    const spot = bossSpot(sim);
    expect(ch.info.name).toBe('Rafa');
    expect({ x: ch.x, y: ch.y, dir: ch.dir, pose: ch.pose, seated: ch.seated }).toEqual({ x: spot.x, y: spot.y, dir: spot.dir, pose: 'sit', seated: true });
    expect(ch.sortY).toBe(spot.sortY);
    expect(sim.spots.ownerOf(spot.id)).toBeUndefined();
  });

  it('keeps its seat through a theme switch (restyle) and a forced relayout', () => {
    const sim = newSim();
    sim.applySnapshot(createMockOffice({ seed: 3, sessions: 5 }, START).office.commit().snapshot, START);
    sim.setBoss(true);
    for (const template of ['loft', 'open-plan', 'corridor'] as const) {
      sim.restyle(template);
      sim.relayout(true);
      const spot = bossSpot(sim);
      expect({ x: sim.boss!.ch.x, y: sim.boss!.ch.y }, template).toEqual({ x: spot.x, y: spot.y });
      expect(sim.boss!.ch.pose).toBe('sit');
    }
  });
});
