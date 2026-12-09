// Picking (P10-23; P10-24 adds the ray → ground → tile path here): which characters a click or hover may hit. Pure
// (no three), so it is tested without a browser.
import type { Character } from '../core/sim/character';
import type { Sim } from '../core/sim/sim';

/**
 * The characters a pointer may pick: agents only, read from `sim.chars`, so the Boss (drawn, but never in `chars`)
 * can't be selected and never opens the drawer. Leaves out anyone gone, inside (a stall, a closed elevator) or faded.
 */
export function pickCandidates(sim: Sim): Character[] {
  const out: Character[] = [];
  for (const c of sim.chars.values()) if (!c.gone && !c.inside && c.alpha >= 0.3) out.push(c);
  return out;
}
