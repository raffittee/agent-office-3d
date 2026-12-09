// Ported from habblaud client/src/world/api.ts (MIT, © 2026 Márcio Junior): the world options the sim and the
// renderer read. The rest of Habblaud's WorldApi (social, timelapse, World city) isn't ported.

export interface WorldOptions {
  /** Show name labels above characters. */
  showNames: boolean;
  /** Activity bubbles: all, important only (needs you, selected, recent changes) or none. */
  bubbles: 'all' | 'important' | 'none';
  /** How often idle agents wander around the office. */
  liveliness: 'calm' | 'normal' | 'lively';
  /** The camera follows the selected agent. */
  followSelected: boolean;
  /** The Boss (P10-23): the owner, sitting at the boss desk in the reception. Never counted as an agent. */
  showBoss: boolean;
  /**
   * Hide project names (P10-25): room names and paths are drawn as "Room N" on the plaques, labels, list and drawer.
   * Display only: the sim, the ids and the keys don't change (core/display-names.ts).
   */
  hideProjectNames: boolean;
}

export const DEFAULT_WORLD_OPTIONS: WorldOptions = {
  showNames: true,
  bubbles: 'important',
  liveliness: 'normal',
  followSelected: false,
  showBoss: true,
  hideProjectNames: false,
};

/** Who works in the office (P10-07): human characters, the robot, or the simple capsule people. */
export type CharacterSetting = 'humans' | 'robots' | 'capsules';

/**
 * A saved Characters setting, migrated. Before P10-07 it was 'rigged' (the robot, the only rigged model and the
 * default, saved with every other setting) or 'capsule'. 'rigged' becomes the new default rather than 'robots': a
 * saved 'rigged' can't tell a choice from the old default, and there were no humans to choose between.
 */
export function migrateCharacters(v: unknown): CharacterSetting {
  if (v === 'humans' || v === 'robots' || v === 'capsules') return v;
  if (v === 'capsule') return 'capsules';
  return 'humans';
}
