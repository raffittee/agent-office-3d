// The Boss's trimmed director (P10-14, design §1, R8, decision 4). It decides, from facts the office already
// confirmed, whether the Boss walks somewhere:
//   - an owner action the server accepted (an approval, a denial, an answer, a message) → visit that agent;
//   - an agent that is waiting → a neutral check-in (no verdict, just a walk past);
//   - a long quiet spell → coffee;
//   - the owner leaving or coming back → fade away or show again.
// There is deliberately NO input for "the agent went idle → working" or `turn.start`: the office never claims the owner
// prompted anything. Pure and deterministic: the clock and the random stream are passed in.
import type { OwnerAction } from './owner-actions';

export interface DirectorOpts {
  /** Most visits and coffee errands in any rolling `windowMs` (away/back/return are not counted). */
  maxPerWindow: number;
  windowMs: number;
  /** The least time between two counted errands. */
  cooldownMs: number;
  /** The same waiting agent gets a check-in at most this often. */
  checkInEveryMs: number;
  /** Coffee after this long without an errand (±25%, from the random stream). */
  coffeeAfterQuietMs: number;
}

export const DEFAULT_DIRECTOR_OPTS: DirectorOpts = {
  maxPerWindow: 6,
  windowMs: 3_600_000,
  cooldownMs: 90_000,
  checkInEveryMs: 240_000,
  coffeeAfterQuietMs: 600_000,
};

/** An owner action older than this is not walked to: the Boss never replays a backlog (a tab in the background). */
export const ACTION_TTL_MS = 120_000;

export interface DirectorInput {
  now: number;
  /** The owner is at the screen (core/boss/presence.ts). */
  present: boolean;
  control: 'director' | 'player';
  /** The Boss has a step or a queue. */
  busy: boolean;
  atDesk: boolean;
  /** Waiting agents, in office order. */
  waiting: readonly string[];
  /** Agents still in the office (not leaving). */
  known: ReadonlySet<string>;
  /** Owner actions the server accepted since the last call. */
  actions: OwnerAction[];
}

export type Errand =
  | { kind: 'visit'; agentId: string; why: 'owner-action' | 'check-in' }
  | { kind: 'coffee' }
  | { kind: 'return' }
  | { kind: 'away' }
  | { kind: 'back' };

export class Director {
  private readonly opts: DirectorOpts;
  private pending: OwnerAction[] = [];
  /** When each counted errand started, inside the rolling window. */
  private starts: number[] = [];
  private lastErrandAt: number | null = null;
  /** Since when nothing happened: the first call, or the last counted errand (for coffee). */
  private quietSince: number | null = null;
  private lastNow: number | null = null;
  private readonly checkedIn = new Map<string, number>();
  private wasPresent = true;
  private coffeeAfter: number;

  constructor(
    private readonly rng: () => number,
    opts: Partial<DirectorOpts> = {},
  ) {
    this.opts = { ...DEFAULT_DIRECTOR_OPTS, ...opts };
    this.coffeeAfter = this.rollCoffee();
  }

  decide(i: DirectorInput): Errand | null {
    const { now } = i;
    // a clock that went backwards: nothing may stay in the future
    if (this.lastNow !== null && now < this.lastNow) {
      this.starts = this.starts.map((t) => Math.min(t, now));
      if (this.lastErrandAt !== null) this.lastErrandAt = Math.min(this.lastErrandAt, now);
      if (this.quietSince !== null) this.quietSince = Math.min(this.quietSince, now);
      for (const [id, t] of this.checkedIn) this.checkedIn.set(id, Math.min(t, now));
    }
    this.lastNow = now;
    if (this.quietSince === null) this.quietSince = now;

    for (const a of i.actions) this.pending.push(a);
    if (this.pending.length > 8) this.pending.splice(0, this.pending.length - 8);
    // an action that is too old, or whose agent has left, is dropped silently
    this.pending = this.pending.filter((a) => now - a.at <= ACTION_TTL_MS && i.known.has(a.agentId));
    for (const id of this.checkedIn.keys()) if (!i.known.has(id)) this.checkedIn.delete(id);

    if (i.busy || i.control === 'player') return null;

    if (i.present !== this.wasPresent) {
      this.wasPresent = i.present;
      return { kind: i.present ? 'back' : 'away' };
    }
    if (!i.atDesk) return { kind: 'return' };
    if (!i.present) return null;

    this.starts = this.starts.filter((t) => now - t < this.opts.windowMs);
    if (this.starts.length >= this.opts.maxPerWindow) return null;

    // the owner's own confirmed action answers at once: it skips the cooldown (a check-in or coffee a moment ago must
    // not delay it) but still counts toward the hourly cap above
    const action = this.pending.shift();
    if (action) return this.count(now, { kind: 'visit', agentId: action.agentId, why: 'owner-action' }, action.agentId);

    if (this.lastErrandAt !== null && now - this.lastErrandAt < this.opts.cooldownMs) return null;

    const next = i.waiting.find((id) => i.known.has(id) && now - (this.checkedIn.get(id) ?? -Infinity) >= this.opts.checkInEveryMs);
    if (next !== undefined) return this.count(now, { kind: 'visit', agentId: next, why: 'check-in' }, next);

    if (this.quietSince !== null && now - this.quietSince >= this.coffeeAfter) return this.count(now, { kind: 'coffee' });
    return null;
  }

  private count(now: number, errand: Errand, agentId?: string): Errand {
    this.starts.push(now);
    this.lastErrandAt = now;
    this.quietSince = now;
    if (agentId !== undefined) this.checkedIn.set(agentId, now);
    this.coffeeAfter = this.rollCoffee();
    return errand;
  }

  private rollCoffee(): number {
    return this.opts.coffeeAfterQuietMs * (0.75 + 0.5 * this.rng());
  }
}
