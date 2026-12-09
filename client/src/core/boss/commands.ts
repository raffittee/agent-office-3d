// PlayerCommand and a pure dispatch (P10-27, design §1, R13): the only way the player moves the Boss. A command either
// is refused (false, nothing changes) or queues steps on the Boss's own `boss.ch.queue`, using the existing step types.
// It reads the agents (to find one to visit) and never writes to them, so the honesty test (AC1) still holds with
// commands flowing. The Boss's step runner (`sim.tickBoss`, P10-17) runs those steps; the director's errands
// (`queueErrand`) are built from the same pieces.
import { BLOCKED, SEAT } from '../nav/grid';
import type { Character } from '../sim/character';
import type { SpotDef } from '../layout/types';
import type { Step } from '../sim/steps';
import type { Sim } from '../sim/sim';
import type { Errand } from './director';

export type PlayerCommand =
  /** Walk to a tile (walk mode: a click on the ground). */
  | { kind: 'go'; tx: number; ty: number }
  /** Walk to an agent (after an owner action the server accepted, or a click on it). */
  | { kind: 'visit'; agentId: string }
  /** Walk back to the boss chair and sit down. */
  | { kind: 'return' }
  /** Take control of the Boss (`on`), or hand it back to the director. */
  | { kind: 'walk-mode'; on: boolean };

/**
 * Carries out `cmd` on the sim's Boss. false, with nothing changed, when the Boss is off, when `go` names a tile that
 * isn't walkable (or isn't a tile of the building), when `visit` names an agent that isn't in the office, or when
 * `return` has no boss chair. A new `go`, `visit` or `return` replaces whatever the Boss had queued.
 */
export function dispatch(sim: Sim, cmd: PlayerCommand): boolean {
  const boss = sim.boss;
  if (!boss) return false;
  switch (cmd.kind) {
    case 'walk-mode':
      boss.control = cmd.on ? 'player' : 'director';
      if (cmd.on) sim.arbiter.enterWalk(sim.now);
      else sim.arbiter.exitWalk();
      // whoever had the Boss, its half-finished errand is not the next one's business
      replaceQueue(boss.ch, []);
      return true;
    case 'go': {
      const { tx, ty } = cmd;
      if (!Number.isInteger(tx) || !Number.isInteger(ty) || !sim.building.grid.walkable(tx, ty)) return false;
      if (boss.control === 'player') sim.arbiter.onPlayerInput(sim.now);
      replaceQueue(boss.ch, [...standUp(boss.ch), { t: 'go', tx, ty }]);
      return true;
    }
    case 'visit': {
      const steps = visitSteps(sim, cmd.agentId);
      if (!steps) return false;
      replaceQueue(boss.ch, steps);
      return true;
    }
    case 'return': {
      const home = homeSteps(sim);
      if (!home) return false;
      replaceQueue(boss.ch, [...standUp(boss.ch), ...home]);
      return true;
    }
  }
}

/**
 * Can the player walk the Boss right now? Only with the Boss on, a building built from a snapshot, and a boss desk in
 * it. Otherwise `G` does nothing visible (the HUD would show a walk mode with nothing to walk). An office with no
 * agents still has the boss's own area, so there the Boss can walk.
 */
export function canWalk(sim: Sim): boolean {
  return !!sim.boss && sim.initialized && sim.spots.ofKind('boss').length > 0;
}

/** How long the Boss stays next to the agent it visited. */
export const VISIT_PAUSE_MS = 3500;
export const COFFEE_PAUSE_MS = 3500;

/**
 * Carries out one of the director's errands on the Boss's queue (P10-14). false, with nothing changed, when it can't:
 * the agent is gone (the errand is dropped silently), there is no coffee machine, or the Boss has no chair. `away`
 * and `back` are the sim's own business (the fade), not steps.
 */
export function queueErrand(sim: Sim, errand: Errand): boolean {
  const boss = sim.boss;
  if (!boss) return false;
  const ch = boss.ch;
  switch (errand.kind) {
    case 'visit': {
      const to = visitSteps(sim, errand.agentId);
      const home = homeSteps(sim);
      if (!to || !home) return false;
      replaceQueue(ch, [...to, { t: 'act', pose: 'stand', ms: VISIT_PAUSE_MS }, ...home]);
      return true;
    }
    case 'coffee': {
      const home = homeSteps(sim);
      let best: { tx: number; ty: number; dir: SpotDef['dir'] } | null = null;
      let bestD = Infinity;
      for (const s of sim.spots.ofKind('coffee')) {
        const d = Math.abs(s.tx - ch.tx) + Math.abs(s.ty - ch.ty);
        if (d < bestD) {
          bestD = d;
          best = s;
        }
      }
      if (!home || !best) return false;
      replaceQueue(ch, [
        ...standUp(ch),
        { t: 'go', tx: best.tx, ty: best.ty },
        { t: 'act', pose: 'stand', ms: COFFEE_PAUSE_MS, held: 'coffee', dir: best.dir },
        ...home,
      ]);
      return true;
    }
    case 'return': {
      const home = homeSteps(sim);
      if (!home) return false;
      replaceQueue(ch, [...standUp(ch), ...home]);
      return true;
    }
    case 'away':
    case 'back':
      return true;
  }
}

/** Stands up first when the Boss sits at a spot (or is sitting down right now). */
function standUp(ch: Character): Step[] {
  return ch.atSpot || ch.step?.t === 'enter' ? [{ t: 'exit' }] : [];
}

/** Walk to the agent's side: null when the agent isn't in the office. */
function visitSteps(sim: Sim, agentId: string): Step[] | null {
  const boss = sim.boss;
  const agent = sim.chars.get(agentId);
  if (!boss || !agent || agent.leaving || agent.gone) return null;
  const to = besideTile(sim, agent.tx, agent.ty, boss.ch.tx, boss.ch.ty);
  return [...standUp(boss.ch), { t: 'go', tx: to.x, ty: to.y }];
}

/** Walk back to the boss chair and sit: null without a boss chair. */
function homeSteps(sim: Sim): Step[] | null {
  const spot = sim.spots.ofKind('boss')[0];
  return spot ? [{ t: 'go', tx: spot.tx, ty: spot.ty }, { t: 'enter', spot: spot.id }] : null;
}

/**
 * Replaces what the Boss had queued. A walk that is already under way is dropped too (a new destination starts from
 * the Boss's current tile); a step that changes its pose or position (sitting down, standing up) finishes first.
 */
function replaceQueue(ch: Character, steps: Step[]): void {
  ch.queue = steps;
  if (ch.step?.t === 'go' || ch.step?.t === 'act') {
    ch.step = null;
    ch.stepT = 0;
    ch.stepStarted = false;
  }
}

/**
 * A walkable tile next to (tx, ty), the nearest to the Boss at (fromX, fromY), preferring plain floor to a seat. The
 * agent's own tile only when nothing around it is free.
 */
function besideTile(sim: Sim, tx: number, ty: number, fromX: number, fromY: number): { x: number; y: number } {
  const grid = sim.building.grid;
  let best: { x: number; y: number } | null = null;
  let bestD = Infinity;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const x = tx + dx;
      const y = ty + dy;
      const cell = grid.get(x, y);
      if (cell === BLOCKED) continue;
      const d = Math.abs(x - fromX) + Math.abs(y - fromY) + (cell === SEAT ? 20 : 0) + (dx && dy ? 3 : 0);
      if (d < bestD) {
        bestD = d;
        best = { x, y };
      }
    }
  }
  return best ?? grid.nearestWalkable(tx, ty) ?? { x: tx, y: ty };
}
