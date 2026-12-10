// The Boss's honesty tests (P10-23, design R1/R2, AC1 and AC3): the Boss is drawn, never counted, and the agents behave
// exactly the same with and without it. Two sims are fed the same seeded demo office (the server's reducer, driven by
// the demo simulator) on a simulated clock; at every 100 ms step every agent's status, seat, pose, errand queue and
// position must match.
//
// P10-14..17: the same holds with the Boss walking. `sim.tickBoss` runs its director (visits after owner actions the
// server accepted, check-ins at waiting agents, coffee, fading away) and its own steps, and the tests also dispatch a
// visit to every waiting agent and flip walk mode. Beyond the agents' signature, the spot owners, the machines in use
// and the elevators are compared too, because those are the shared things a walking Boss could disturb.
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

/** The shared things a walking Boss could disturb: who owns each spot, which machines are in use, the elevators. */
function worldSignature(sim: Sim): string {
  const owners = sim.building.spots.map((s) => `${s.id}=${sim.spots.ownerOf(s.id) ?? '-'}`).join(',');
  const machines = [...sim.machineUntil.entries()].sort(([x], [y]) => (x < y ? -1 : 1)).map(([k, v]) => `${k}:${v}`).join(',');
  const elevators = sim.elevators.map((e) => `${e.door.toFixed(2)}`).join(',');
  return `${owners}#${machines}#${elevators}#${sim.chars.size}`;
}

function compare(a: Sim, b: Sim, now: number): void {
  if (Math.round((now - START) / STEP_MS) % 10 === 0) {
    const wa = worldSignature(a);
    const wb = worldSignature(b);
    if (wa !== wb) expect(wb, `the shared world at ${now - START} ms`).toBe(wa);
  }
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
function honestyRun(
  ms: number,
  bossAt: number[],
  drive = false,
): { plain: Sim; withBoss: Sim[]; bossSpotTaken: boolean; agentsSeen: number; seatedAtArrival: number[]; walked: number; visits: number; waitingSeen: number; faded: boolean } {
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
  let walked = 0;
  let visits = 0;
  let waitingSeen = 0;
  let faded = false;
  const lastVisit = new Map<string, number>();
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
    if (drive) {
      withBoss.forEach((sim, i) => {
        const boss = sim.boss;
        if (!boss) return;
        const t = now - START;
        // the owner steps away for ten minutes in every hour (hidden tab): the Boss fades and comes back
        const present = t % HOUR < 50 * 60_000;
        for (const a of sim.chars.values()) {
          if (a.info.status !== 'waiting') continue;
          if (i === 0) waitingSeen++;
          // an owner action the server accepted, for each waiting agent, at most every 2 minutes
          if (now - (lastVisit.get(`${i}:${a.id}`) ?? 0) >= 120_000) {
            lastVisit.set(`${i}:${a.id}`, now);
            sim.bossActions.push({ kind: 'approved', agentId: a.id, at: now });
            // and the player asks for the same walk, now and then
            if (steps % 7 === 0 && sim.dispatch({ kind: 'visit', agentId: a.id })) visits++;
          }
        }
        // walk mode on and off: clicks on the ground while the player has the Boss
        if (steps % 997 === 0) sim.dispatch({ kind: 'walk-mode', on: boss.control === 'director' });
        if (boss.control === 'player' && steps % 40 === 0) {
          const g = sim.building.grid;
          const tx = (steps * 7) % g.w;
          const ty = (steps * 3) % g.h;
          sim.dispatch({ kind: 'go', tx, ty });
        }
        const before = { x: boss.ch.x, y: boss.ch.y };
        sim.tickBoss({ present }, now);
        walked += Math.hypot(boss.ch.x - before.x, boss.ch.y - before.y);
        if (boss.ch.alpha < 0.5) faded = true;
        if (sim.chars.has(BOSS_ID)) throw new Error('the Boss got into sim.chars');
      });
    }
    for (const sim of withBoss) compare(plain, sim, now);
    for (const id of plain.chars.keys()) seen.add(id);
  }
  return { plain, withBoss, bossSpotTaken, agentsSeen: seen.size, seatedAtArrival, walked, visits, waitingSeen, faded };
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

describe('the Boss walks and the office does not notice (AC1, P10-14..17)', () => {
  it(
    '2 simulated hours with the director running, a visit and an owner action for every waiting agent, walk mode on and off, and the owner stepping away: every agent and every shared spot identical at every step',
    { timeout: 240_000 },
    () => {
      const r = honestyRun(2 * HOUR, [0, 30 * 60_000], true);
      expect(r.agentsSeen).toBeGreaterThan(8);
      // the run exercised the Boss: it walked far (in world units), was sent to waiting agents, and faded while the owner was away
      expect(r.waitingSeen).toBeGreaterThan(20);
      expect(r.walked).toBeGreaterThan(2000);
      expect(r.visits).toBeGreaterThan(0);
      expect(r.faded).toBe(true);
      expect(r.bossSpotTaken).toBe(false);
    },
  );
});

describe("the Boss's walking reads nothing the agents feel (AC1)", () => {
  it('standing right beside an agent, or on its tile, leaves busyTiles (what agents steer around) as it is without the Boss, and reserves no chair', () => {
    const mock = createMockOffice({ seed: 3, sessions: 5 }, START);
    const sim = newSim();
    sim.applySnapshot(mock.office.commit().snapshot, START);
    for (let i = 1; i <= 100; i++) sim.update(0.1, START + i * 100);
    sim.setBoss(true);
    const chair = sim.spots.ofKind('boss')[0]!.id;
    const busy = () => [...sim.busyTiles('nobody')].sort((a, b) => a - b).join(',');
    const withoutBoss = (): string => {
      const boss = sim.boss;
      sim.boss = null;
      const out = busy();
      sim.boss = boss;
      return out;
    };
    let now = START + 10_000;
    for (const agent of [...sim.chars.values()]) {
      expect(sim.dispatch({ kind: 'visit', agentId: agent.id })).toBe(true);
      for (let i = 0; i < 120; i++) {
        sim.update(0.1, (now += 100));
        sim.tickBoss({ present: true }, now);
        if (i % 20 === 0) expect(busy()).toBe(withoutBoss());
      }
      // on the agent's own tile too
      sim.boss!.ch.placeAtTile(agent.tx, agent.ty);
      expect(busy()).toBe(withoutBoss());
      expect(sim.spots.ownerOf(chair)).toBeUndefined();
    }
  });

  it("the Boss's runner only accepts the steps that move or pose the Boss itself", () => {
    const sim = newSim();
    sim.setBoss(true);
    const ch = sim.boss!.ch;
    let ran = 0;
    ch.queue = [
      { t: 'do', fn: () => ran++ },
      { t: 'remove' },
      { t: 'switch', room: 'x', on: true, phase: 0 },
      { t: 'act', pose: 'stand', ms: 10, machine: 'coffee-1' },
    ];
    for (let i = 0; i < 10; i++) {
      sim.update(0.1, START + i * 100);
      sim.tickBoss({ present: true }, START + i * 100);
    }
    expect(ran).toBe(0);
    expect(ch.gone).toBe(false);
    expect(sim.machineUntil.size).toBe(0);
  });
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

describe('a layout change while the Boss walks (Review Focus 1)', () => {
  /** A sim with the Boss walking far from its desk: a few frames into a long walk. */
  function walkingSim(): { sim: Sim; now: number } {
    const mock = createMockOffice({ seed: 3, sessions: 5 }, START);
    const sim = newSim();
    sim.applySnapshot(mock.office.commit().snapshot, START);
    let now = START;
    for (let i = 0; i < 20; i++) sim.update(0.1, (now += 100));
    sim.setBoss(true);
    // the far end of the building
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
    expect(sim.dispatch({ kind: 'walk-mode', on: true })).toBe(true);
    expect(sim.dispatch({ kind: 'go', tx: far.x, ty: far.y })).toBe(true);
    for (let i = 0; i < 40; i++) {
      sim.update(0.1, (now += 100));
      sim.tickBoss({ present: true }, now);
    }
    const ch = sim.boss!.ch;
    expect(ch.step?.t, 'the walk is under way').toBe('go');
    expect(ch.atSpot).toBeNull();
    return { sim, now };
  }

  const settle = (sim: Sim, now: number): void => {
    for (let i = 0; i < 100; i++) {
      sim.update(0.1, (now += 100));
      sim.tickBoss({ present: true }, now);
    }
  };

  it.each([
    ['restyle', (sim: Sim) => sim.restyle('loft')],
    ['relayout', (sim: Sim) => sim.relayout(true)],
    ['a room is built', (sim: Sim) => sim.applySnapshot(createMockOffice({ seed: 11, sessions: 9 }, START).office.commit().snapshot, START + 5_000)],
  ])('%s: the Boss re-seats at its desk, drops its queue, and stays put without crashing', (_name, change) => {
    const { sim, now } = walkingSim();
    change(sim);
    const ch = sim.boss!.ch;
    const spot = sim.spots.ofKind('boss')[0]!;
    expect({ x: ch.x, y: ch.y, pose: ch.pose, seated: ch.seated, atSpot: ch.atSpot }).toEqual({ x: spot.x, y: spot.y, pose: 'sit', seated: true, atSpot: spot.id });
    expect(ch.queue).toEqual([]);
    expect(ch.step).toBeNull();
    // still under the player's control, but nothing is queued: the next frames neither crash nor move it
    settle(sim, now + 6_000);
    expect({ x: ch.x, y: ch.y, seated: ch.seated }).toEqual({ x: spot.x, y: spot.y, seated: true });
    expect(sim.spots.ownerOf(spot.id)).toBeUndefined();
  });
});
