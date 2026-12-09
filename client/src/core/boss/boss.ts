// The Boss (P10-23): the owner as a client-only actor in the office. Design R1: the Boss is a Character held by
// `sim.boss`, never inserted into `sim.chars`, so every agent loop (snapshots, occupancy and lights, busy tiles, social
// life, the elevators, picking, screens, sound cues) leaves it out. It reserves no spot: the boss desk's chair (the
// only 'boss' spot) is its own by construction. It sits at the boss desk, and walks only when `sim.tickBoss` runs its
// steps (the director's errands, or the player in walk mode).
import { hash32 } from '../../../../shared/hash';
import { t } from '../../../../shared/i18n';
import type { AgentInfo } from '../../../../shared/protocol';
import { BOSS_AREA_ID } from '../layout/core';
import type { SpotDef } from '../layout/types';
import { Character } from '../sim/character';
import { Director } from './director';
import { BOSS_ID } from './ids';

/** The Boss's seed (look and random stream) until the owner's profile gives one. */
export const BOSS_DEFAULT_SEED = 0x0b055;

/**
 * The Boss's seed from the owner's profile id (P10-13): stable per owner, so the Boss looks the same in every tab and
 * after a restart. A UUID is case-insensitive, so the id is lower-cased first. Only the number reaches the sim.
 */
export function seedOf(ownerId: string): number {
  return hash32(`boss:${ownerId.toLowerCase()}`);
}

/**
 * The Boss's AgentInfo. `Character` needs one, but it never leaves the client: no snapshot, list, count or API ever
 * carries it (AC3).
 */
export function bossInfo(name: string, seed: number): AgentInfo {
  return {
    id: BOSS_ID,
    kind: 'main',
    provider: 'custom:boss',
    roomId: BOSS_AREA_ID,
    name,
    look: 'm',
    role: t('Boss'),
    sessionId: '',
    account: '',
    status: 'idle',
    recent: [],
    tasks: [],
    startedAt: 0,
    lastEventAt: 0,
    statusSince: 0,
    stats: { toolCalls: 0, tokensIn: 0, tokensOut: 0, subagents: 0 },
    seed,
  };
}

/** Who steers the Boss: its director's errands (the default), or the player in walk mode (design §1, P10-17). */
export type BossControl = 'director' | 'player';

export class BossActor {
  readonly ch: Character;
  /** Mirrors `sim.arbiter.control`: flipped by the `walk-mode` command and by the arbiter's 60 s timeout. */
  control: BossControl = 'director';
  /** The Boss's own random stream (its director's errands); agents never draw from it. */
  readonly rng: () => number;
  /** Decides the errands (P10-14). Its state is the Boss's alone. */
  readonly director: Director;

  constructor(info: AgentInfo, rng: () => number) {
    this.ch = new Character(info);
    this.rng = rng;
    this.director = new Director(rng);
  }

  /** Sits at a spot: position, direction and depth from it, without reserving it in the SpotRegistry. */
  seatAt(spot: SpotDef): void {
    const ch = this.ch;
    // a layout change (restyle, relayout, a room built or dismantled) drops the walk in progress: its path and its
    // destinations belonged to the old building
    ch.queue = [];
    ch.step = null;
    ch.stepT = 0;
    ch.stepStarted = false;
    ch.replan = false;
    ch.tx = spot.tx;
    ch.ty = spot.ty;
    ch.x = spot.x;
    ch.y = spot.y;
    ch.dir = spot.dir;
    ch.seated = true;
    ch.sortY = spot.sortY ?? null;
    ch.homeSpot = spot.id;
    ch.atSpot = spot.id;
    ch.roomId = spot.areaId;
    ch.mode = 'idle';
    ch.setPose('sit');
  }

  /** Per frame: the animation clock. Its walking is run by `sim.tickBoss`. */
  update(dt: number): void {
    this.ch.animT += dt * 1000;
  }
}
