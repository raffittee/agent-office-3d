// The Boss editor's choices (P10-13 part 2): eight outfit and eight hair colours, and "Shuffle look". Pure; the
// section itself is in dialogs.ts. Outfits stay clear of the reserved "needs you" hue (boss-look.test.ts), so the
// Boss never reads as an alert. Names are wrapped in t() where they are shown.
import { HAIR_STYLE_COUNTS, type BossBody, type BossLook } from '../../../shared/profile';
import { HAIR_COLORS, OUTFITS } from '../core/appearance';

export interface Swatch {
  name: string;
  color: string;
}

const OUTFIT_NAMES = ['Navy', 'Sage', 'Terracotta', 'Charcoal', 'Mustard', 'Plum', 'Teal', 'Oat'] as const;
const HAIR_NAMES = ['Dark brown', 'Black', 'Brown', 'Auburn', 'Blonde', 'Ginger', 'Grey', 'White'] as const;

/** Clay-palette outfits (the first eight of core/appearance.ts OUTFITS); the first is the default profile's. */
export const OUTFIT_SWATCHES: readonly Swatch[] = OUTFIT_NAMES.map((name, i) => ({ name, color: OUTFITS[i]! }));

/** Hair colours (core/appearance.ts HAIR_COLORS); the first is the default profile's. */
export const HAIR_SWATCHES: readonly Swatch[] = HAIR_NAMES.map((name, i) => ({ name, color: HAIR_COLORS[i]! }));

/** The body choices of the editor, in the order shown. The words are wrapped in t() where they are shown. */
export const BODY_CHOICES: readonly { body: BossBody; name: string }[] = [
  { body: 'm', name: 'Male' },
  { body: 'f', name: 'Female' },
];

/** What each hair style of each body is called (the same order as core/appearance.ts HAIR_STYLES). */
const HAIR_STYLE_NAMES: Record<BossBody, readonly string[]> = {
  m: ['Short, parted', 'Buzzed', 'Short, parted, with a beard', 'Buzzed, with a beard'],
  f: ['Buns', 'Long', 'Buzzed'],
};

/** The hair styles to pick from for a body: `index` is what the profile's `look.hair` stores. */
export function hairStyleChoices(body: BossBody): { index: number; name: string }[] {
  return HAIR_STYLE_NAMES[body].map((name, index) => ({ index, name }));
}

/** The look with another body. The hair style index stays when the new body has it, else it becomes that body's last style. */
export function withBody(look: BossLook, body: BossBody): BossLook {
  return { ...look, body, hair: Math.min(look.hair, HAIR_STYLE_COUNTS[body] - 1) };
}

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
