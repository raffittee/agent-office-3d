import { describe, expect, it } from 'vitest';
import { mulberry32 } from '../../../../shared/hash';
import { ACTION_TTL_MS, Director, type DirectorInput, type Errand } from './director';
import type { OwnerAction } from './owner-actions';

const T0 = Date.UTC(2026, 11, 9, 9, 0, 0);
const MIN = 60_000;
const HOUR = 3_600_000;

const input = (over: Partial<DirectorInput> = {}): DirectorInput => ({
  now: T0,
  present: true,
  control: 'director',
  busy: false,
  atDesk: true,
  waiting: [],
  known: new Set(['a', 'b', 'c']),
  actions: [],
  ...over,
});
const action = (agentId: string, at: number, kind: OwnerAction['kind'] = 'approved'): OwnerAction => ({ kind, agentId, at });
const dir = () => new Director(mulberry32(1));

describe('Director', () => {
  it('an owner action for a known agent is a visit (owner-action)', () => {
    const d = dir();
    d.decide(input());
    expect(d.decide(input({ now: T0 + 5_000, actions: [action('a', T0 + 4_000)] }))).toEqual({ kind: 'visit', agentId: 'a', why: 'owner-action' });
  });

  it('an owner action for an agent that already left is dropped silently (Review Focus 2)', () => {
    const d = dir();
    d.decide(input());
    const gone = input({ now: T0 + 5_000, known: new Set(['b']), actions: [action('a', T0 + 4_000)] });
    expect(d.decide(gone)).toBeNull();
    // and it does not come back later when the id reappears in `known`
    expect(d.decide(input({ now: T0 + 6_000 }))).toBeNull();
  });

  it('an owner action is kept while the Boss is busy, then walked to', () => {
    const d = dir();
    d.decide(input());
    expect(d.decide(input({ now: T0 + 1_000, busy: true, actions: [action('a', T0 + 900)] }))).toBeNull();
    expect(d.decide(input({ now: T0 + 3_000 }))).toMatchObject({ kind: 'visit', agentId: 'a', why: 'owner-action' });
  });

  it('an owner action too old is not walked to (no backlog)', () => {
    const d = dir();
    d.decide(input());
    expect(d.decide(input({ now: T0 + ACTION_TTL_MS + 10, actions: [action('a', T0)] }))).toBeNull();
  });

  it('visits the oldest owner action first', () => {
    const d = dir();
    d.decide(input());
    const first = d.decide(input({ now: T0 + 5_000, actions: [action('b', T0 + 1_000), action('a', T0 + 2_000)] }));
    expect(first).toMatchObject({ agentId: 'b' });
  });

  it('a waiting agent gets a neutral check-in, and at most one per 4 minutes', () => {
    const d = dir();
    d.decide(input());
    const w = ['a'];
    expect(d.decide(input({ now: T0 + 1_000, waiting: w }))).toEqual({ kind: 'visit', agentId: 'a', why: 'check-in' });
    // cooldown first, then the per-agent limit
    expect(d.decide(input({ now: T0 + 100_000, waiting: w }))).toBeNull();
    expect(d.decide(input({ now: T0 + 230_000, waiting: w }))).toBeNull();
    expect(d.decide(input({ now: T0 + 1_000 + 240_000, waiting: w }))).toEqual({ kind: 'visit', agentId: 'a', why: 'check-in' });
  });

  it('moves on to the next waiting agent', () => {
    const d = dir();
    d.decide(input());
    expect(d.decide(input({ now: T0 + 1_000, waiting: ['a', 'b'] }))).toMatchObject({ agentId: 'a' });
    expect(d.decide(input({ now: T0 + 100_000, waiting: ['a', 'b'] }))).toMatchObject({ agentId: 'b' });
  });

  it('does not check in on a waiting agent that is not in the office', () => {
    const d = dir();
    d.decide(input());
    expect(d.decide(input({ now: T0 + 1_000, waiting: ['ghost'] }))).toBeNull();
  });

  it('has no input that could mean "the owner prompted" (AC9): nothing happens without a confirmed action or a waiting agent', () => {
    const d = dir();
    const keys = Object.keys(input());
    expect(keys.sort()).toEqual(['actions', 'atDesk', 'busy', 'control', 'known', 'now', 'present', 'waiting']);
    // 9 minutes of a busy office with nothing waiting and no action: still quiet
    for (let t = 0; t < 9 * MIN; t += 1_000) expect(d.decide(input({ now: T0 + t }))).toBeNull();
  });

  it('coffee after a long quiet spell (10 min ±25%), then quiet again', () => {
    const d = dir();
    let first: Errand | null = null;
    let at = 0;
    for (let t = 0; t <= 14 * MIN && !first; t += 1_000) {
      first = d.decide(input({ now: T0 + t }));
      at = t;
    }
    expect(first).toEqual({ kind: 'coffee' });
    expect(at).toBeGreaterThanOrEqual(7.5 * MIN);
    expect(at).toBeLessThanOrEqual(12.5 * MIN);
    expect(d.decide(input({ now: T0 + at + 1_000 }))).toBeNull();
  });

  it('an owner action is not delayed by the cooldown of an errand a moment ago, but still counts toward the cap', () => {
    const d = dir();
    d.decide(input());
    expect(d.decide(input({ now: T0 + 1_000, waiting: ['a'] }))).toEqual({ kind: 'visit', agentId: 'a', why: 'check-in' });
    // 10 s later (inside the 90 s cooldown) the owner approves something: the Boss goes at once
    expect(d.decide(input({ now: T0 + 11_000, actions: [action('b', T0 + 10_500)] }))).toEqual({ kind: 'visit', agentId: 'b', why: 'owner-action' });
    // a check-in would still have to wait out the cooldown
    expect(d.decide(input({ now: T0 + 12_000, waiting: ['c'] }))).toBeNull();
  });

  it('busy or player control gives nothing', () => {
    const d = dir();
    d.decide(input());
    const base = { now: T0 + 5_000, waiting: ['a'], actions: [action('b', T0 + 4_000)] };
    expect(d.decide(input({ ...base, busy: true }))).toBeNull();
    expect(d.decide(input({ ...base, control: 'player' }))).toBeNull();
    expect(d.decide(input({ ...base, control: 'player', atDesk: false, present: false }))).toBeNull();
  });

  it('away and back follow presence, are not counted, and ignore the cooldown', () => {
    const d = dir();
    d.decide(input());
    expect(d.decide(input({ now: T0 + 1_000, present: false }))).toEqual({ kind: 'away' });
    expect(d.decide(input({ now: T0 + 2_000, present: false, waiting: ['a'] }))).toBeNull();
    expect(d.decide(input({ now: T0 + 3_000, present: true }))).toEqual({ kind: 'back' });
  });

  it('absent: nothing but a return to the desk', () => {
    const d = dir();
    d.decide(input());
    d.decide(input({ now: T0 + 1_000, present: false }));
    expect(d.decide(input({ now: T0 + 2_000, present: false, atDesk: false }))).toEqual({ kind: 'return' });
  });

  it('away from the desk and idle: return', () => {
    const d = dir();
    d.decide(input());
    expect(d.decide(input({ now: T0 + 1_000, atDesk: false, waiting: ['a'] }))).toEqual({ kind: 'return' });
  });

  it('24 simulated hours of waiting agents: never more than 6 errands in any rolling 60 min, and the cooldown holds (AC9)', () => {
    const rng = mulberry32(99);
    const d = new Director(mulberry32(5));
    const errands: number[] = [];
    const nonOwner = new Set<number>();
    let busyUntil = 0;
    let waitingIds: string[] = [];
    let nextWaitingAt = 0;
    const ids = Array.from({ length: 10 }, (_, i) => `agent${i}`);
    const known = new Set(ids);
    const step = 5_000;
    for (let t = 0; t < 24 * HOUR; t += step) {
      if (t >= nextWaitingAt) {
        waitingIds = ids.filter(() => rng() < 0.3);
        nextWaitingAt = t + (2 + rng() * 6) * MIN;
      }
      const actions = rng() < 0.01 ? [action(ids[Math.floor(rng() * ids.length)]!, T0 + t)] : [];
      const e = d.decide(input({ now: T0 + t, busy: t < busyUntil, waiting: waitingIds, known, actions }));
      if (e && (e.kind === 'visit' || e.kind === 'coffee')) {
        errands.push(t);
        if (!(e.kind === 'visit' && e.why === 'owner-action')) nonOwner.add(t);
        busyUntil = t + 20_000;
      }
    }
    expect(errands.length).toBeGreaterThan(100);
    // the cooldown holds for check-ins and coffee; an owner's own confirmed action skips it (but counts in the cap)
    for (let i = 1; i < errands.length; i++) if (nonOwner.has(errands[i]!)) expect(errands[i]! - errands[i - 1]!).toBeGreaterThanOrEqual(90_000);
    for (let i = 0; i + 6 < errands.length; i++) expect(errands[i + 6]! - errands[i]!, `window at ${errands[i]}`).toBeGreaterThanOrEqual(HOUR);
  });

  it('a clock jump of +3 h (a tab in the background) gives at most one errand on return (Review Focus 3)', () => {
    const d = dir();
    d.decide(input());
    // owner actions and waiting agents piled up, then the tab came back
    const back = T0 + 3 * HOUR;
    const errands: Errand[] = [];
    for (let t = 0; t < 80_000; t += 100) {
      const e = d.decide(input({ now: back + t, waiting: ['a', 'b', 'c'], actions: t === 0 ? [action('a', T0 + 1_000), action('b', T0 + 2_000)] : [] }));
      if (e) errands.push(e);
    }
    expect(errands.filter((e) => e.kind === 'visit' || e.kind === 'coffee').length).toBeLessThanOrEqual(1);
    expect(errands.some((e) => e.kind === 'visit' && e.why === 'owner-action')).toBe(false);
  });

  it('a clock that goes backwards does not wedge it', () => {
    const d = dir();
    d.decide(input({ now: T0 + HOUR }));
    d.decide(input({ now: T0 + HOUR + 1_000, waiting: ['a'] }));
    // an hour back: the errand times are clamped, so the cooldown (not the future) rules
    expect(d.decide(input({ now: T0, waiting: ['b'] }))).toBeNull();
    expect(d.decide(input({ now: T0 + 100_000, waiting: ['b'] }))).toMatchObject({ agentId: 'b' });
  });
});
