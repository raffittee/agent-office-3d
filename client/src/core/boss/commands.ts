// PlayerCommand and a pure dispatch (P10-27, design §1, R13): the only way the player moves the Boss. A command either
// is refused (false, nothing changes) or queues steps on the Boss's own `boss.ch.queue`, using the existing step types.
// It reads the agents (to find one to visit) and never writes to them, so the honesty test (AC1) still holds with
// commands flowing.
//
// In this wave only `walk-mode` and the validation are live. The Boss's own step runner, which runs these steps without
// touching agents, lands with P10-17: until then the steps queue but don't advance, and the Boss stays where it sits.
import { BLOCKED, SEAT } from '../nav/grid';
import type { Step } from '../sim/steps';
import type { Sim } from '../sim/sim';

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
  const ch = boss.ch;
  /** Stands up first when it sits at a spot. */
  const standUp = (): Step[] => (ch.atSpot ? [{ t: 'exit' }] : []);
  switch (cmd.kind) {
    case 'walk-mode':
      boss.control = cmd.on ? 'player' : 'director';
      return true;
    case 'go': {
      const { tx, ty } = cmd;
      if (!Number.isInteger(tx) || !Number.isInteger(ty) || !sim.building.grid.walkable(tx, ty)) return false;
      ch.queue = [...standUp(), { t: 'go', tx, ty }];
      return true;
    }
    case 'visit': {
      const agent = sim.chars.get(cmd.agentId);
      if (!agent) return false;
      const to = besideTile(sim, agent.tx, agent.ty, ch.tx, ch.ty);
      ch.queue = [...standUp(), { t: 'go', tx: to.x, ty: to.y }];
      return true;
    }
    case 'return': {
      const spot = sim.spots.ofKind('boss')[0];
      if (!spot) return false;
      ch.queue = [...standUp(), { t: 'go', tx: spot.tx, ty: spot.ty }, { t: 'enter', spot: spot.id }];
      return true;
    }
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
