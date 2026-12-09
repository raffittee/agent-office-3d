// The Boss editor's choices (P10-13 part 2): eight outfit and eight hair colours, and "Shuffle look". Pure; the
// section itself is in dialogs.ts. Outfits stay clear of the reserved "needs you" hue (boss-look.test.ts), so the
// Boss never reads as an alert. Names are wrapped in t() where they are shown.
import type { BossLook } from '../../../shared/profile';

export interface Swatch {
  name: string;
  color: string;
}

/** Clay-palette outfits; the first is the default profile's. */
export const OUTFIT_SWATCHES: readonly Swatch[] = [
  { name: 'Navy', color: '#2f4f6f' },
  { name: 'Sage', color: '#5b7f5c' },
  { name: 'Terracotta', color: '#a84a2a' },
  { name: 'Charcoal', color: '#3a3d42' },
  { name: 'Mustard', color: '#c9a227' },
  { name: 'Plum', color: '#6b4c7a' },
  { name: 'Teal', color: '#2f7f7a' },
  { name: 'Oat', color: '#e8dcc4' },
];

/** Hair colours; the first is the default profile's. */
export const HAIR_SWATCHES: readonly Swatch[] = [
  { name: 'Dark brown', color: '#3b2a20' },
  { name: 'Black', color: '#1d1b1a' },
  { name: 'Brown', color: '#6b4a2f' },
  { name: 'Auburn', color: '#8e3b22' },
  { name: 'Blonde', color: '#d2b06a' },
  { name: 'Ginger', color: '#c0642a' },
  { name: 'Grey', color: '#8f8c88' },
  { name: 'White', color: '#e6e1d8' },
];

/** The index of a colour in a swatch list (case-insensitive), or -1 (a hand-edited profile). */
export function swatchIndex(list: readonly Swatch[], color: string): number {
  const c = color.toLowerCase();
  return list.findIndex((s) => s.color.toLowerCase() === c);
}

/** A new outfit and hair colour from the swatches; the other fields stay. Always changes at least one of the two. */
export function shuffleLook(look: BossLook, rng: () => number = Math.random): BossLook {
  const pick = (list: readonly Swatch[]) => list[Math.min(list.length - 1, Math.floor(rng() * list.length))]!.color;
  let outfit = pick(OUTFIT_SWATCHES);
  const hairColor = pick(HAIR_SWATCHES);
  if (outfit.toLowerCase() === look.outfit.toLowerCase() && hairColor.toLowerCase() === look.hairColor.toLowerCase()) {
    // the same look again would feel like a dead button: step the outfit to the next swatch
    const i = swatchIndex(OUTFIT_SWATCHES, outfit);
    outfit = OUTFIT_SWATCHES[(i + 1) % OUTFIT_SWATCHES.length]!.color;
  }
  return { ...look, outfit, hairColor };
}
