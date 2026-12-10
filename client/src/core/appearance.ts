// Appearance v2 (P10-08): what a human character looks like, from its seed. A body (male or female, by the agent's
// name look) × a hair style (a separate model per body and style, built at asset time so each stays one draw call)
// × a skin tone × a hair colour × an outfit colour (the shirt). Pure and deterministic: the same seed always gives the
// same person. The Boss maps its profile's look onto the same tables (`bossAppearance`).
//
// The colours here are the ones the renderer multiplies into the model's `_TINT` (shirt), `_SKIN` and `_HAIR` slots
// (render3d/rig.ts). The outfits keep clear of the reserved "needs you" hue (ΔE ≥ 12, appearance.test.ts).
import { mulberry32, hash32 } from '../../../shared/hash';
import type { BossLook } from '../../../shared/profile';

export interface Appearance {
  /** A model id (the GLB's name): `human-m-parted`, `human-f-buns`… or `robot`. */
  model: string;
  /** '#rrggbb' for the skin, the hair and the shirt. Any CSS colour for a robot's shirt. */
  skin: string;
  hair: string;
  outfit: string;
}

/** Eight skin tones, light to dark. */
export const SKIN_TONES: readonly string[] = ['#f1c9a5', '#e8b98f', '#d9a37a', '#c68b62', '#a8704c', '#8a5a3c', '#6b432b', '#4f2f1f'];

/** Eight hair colours (the Boss editor's swatches, ui/boss-look.ts, are these). */
export const HAIR_COLORS: readonly string[] = ['#3b2a20', '#1d1b1a', '#6b4a2f', '#8e3b22', '#d2b06a', '#c0642a', '#8f8c88', '#e6e1d8'];

/** Twelve clay-palette shirt colours (the first eight are the Boss editor's outfits). The alert hue is not among them. */
export const OUTFITS: readonly string[] = [
  '#2f4f6f',
  '#5b7f5c',
  '#a84a2a',
  '#3a3d42',
  '#c9a227',
  '#6b4c7a',
  '#2f7f7a',
  '#e8dcc4',
  '#4a6fa5',
  '#8a9a5b',
  '#d98c5f',
  '#9c5a66',
];

/** The hair styles built for each body (scripts/assets/sources.ts; the beards are worn with a hairstyle, P10-30); the model id is `human-<body>-<style>`. */
export const HAIR_STYLES: Record<'m' | 'f', readonly string[]> = {
  m: ['parted', 'buzzed', 'parted-beard', 'buzzed-beard'],
  f: ['buns', 'long', 'buzzed'],
};

/** Every human model id, males first. */
export function humanModels(): string[] {
  return (['m', 'f'] as const).flatMap((b) => HAIR_STYLES[b].map((s) => `human-${b}-${s}`));
}

/** The models for a look, or all of them when none match (a set of robots only). */
function forLook(look: 'f' | 'm', models: readonly string[]): readonly string[] {
  const own = models.filter((m) => m.startsWith(`human-${look}-`));
  return own.length ? own : models;
}

/** The person a seed makes: body from `look`, then hair style, skin, hair colour and shirt, each an independent draw. */
export function appearanceFor(seed: number, look: 'f' | 'm', models: readonly string[]): Appearance {
  const r = mulberry32(hash32(`appearance:${seed >>> 0}`));
  const pick = <T>(list: readonly T[]): T => list[Math.min(list.length - 1, Math.floor(r() * list.length))]!;
  return { model: pick(forLook(look, models)), skin: pick(SKIN_TONES), hair: pick(HAIR_COLORS), outfit: pick(OUTFITS) };
}

const clampIndex = (i: number, n: number) => Math.max(0, Math.min(n - 1, Math.trunc(i) || 0));

/**
 * The Boss's look from the owner's profile: the body, then skin and hair style by index (the body's own styles, so the
 * female Boss reaches `human-f-buns`, `-long` and `-buzzed`), hair and outfit colours as they are. A look without a body
 * (cached before P10-35) is the male one.
 */
export function bossAppearance(look: BossLook, models: readonly string[]): Appearance {
  const body = look.body === 'f' ? 'f' : 'm';
  const styles = HAIR_STYLES[body];
  const wanted = `human-${body}-${styles[clampIndex(look.hair, styles.length)]!}`;
  const own = forLook(body, models);
  return { model: models.includes(wanted) ? wanted : own[0]!, skin: SKIN_TONES[clampIndex(look.skin, SKIN_TONES.length)]!, hair: look.hairColor, outfit: look.outfit };
}
