// The Boss (P10-23): the owner as a client-only actor in the office. Design R1: the Boss is a Character held by
// `sim.boss`, never inserted into `sim.chars`, so every agent loop (snapshots, occupancy and lights, busy tiles, social
// life, the elevators, picking, screens, sound cues) leaves it out. It reserves no spot: the boss desk's chair (the
// only 'boss' spot) is its own by construction. This first version is static: it sits at the boss desk.
import { t } from '../../../../shared/i18n';
import type { AgentInfo } from '../../../../shared/protocol';
import { BOSS_AREA_ID } from '../layout/core';
import type { SpotDef } from '../layout/types';
import { Character } from '../sim/character';
import { BOSS_ID } from './ids';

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

export class BossActor {
  readonly ch: Character;
  /** The Boss's own random stream (its future director's errands, P10-14); agents never draw from it. */
  readonly rng: () => number;

  constructor(info: AgentInfo, rng: () => number) {
    this.ch = new Character(info);
    this.rng = rng;
  }

  /** Sits at a spot: position, direction and depth from it, without reserving it in the SpotRegistry. */
  seatAt(spot: SpotDef): void {
    const ch = this.ch;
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

  /** Per frame: only the animation clock moves (a static Boss). */
  update(dt: number): void {
    this.ch.animT += dt * 1000;
  }
}
