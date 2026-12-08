// The Boss's identity (P10-22/P10-23). The Boss is a client-only actor: it is never in OfficeSnapshot, never in
// sim.chars, and never counted as an agent. Code that draws or labels characters tells it apart by this id.

/** The Boss character's id. Agent ids start with their provider (`claude-code:`, `custom:`…), never with `boss:`. */
export const BOSS_ID = 'boss:owner';
