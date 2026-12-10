// The owner's profile (P10-13): who the Boss is and how they look. Stored by the server in <dataDir>/profile.json
// (GET/PUT /api/profile) and cached by the client. Never built from account data: `ownerId` is a random UUID.
//
// The validator is strict: unknown fields are rejected, so a hand-edited file with extra keys reads as "repaired"
// and a PUT can't smuggle anything else (an email, say) into the file.

/** The Boss's body (P10-35): the male or the female human models. */
export type BossBody = 'm' | 'f';
export const BOSS_BODIES: readonly BossBody[] = ['m', 'f'];

/**
 * The Boss's look. Indices point into P10-08's appearance tables (client/src/core/appearance.ts); colours are '#rrggbb'.
 * `body` came in P10-35: a profile saved before it has none, and the validator reads that as 'm' (the only body there was),
 * so every validated look carries it. `hair` is a hair style of that body (HAIR_STYLE_COUNTS).
 */
export interface BossLook {
  body: BossBody;
  skin: number;
  hair: number;
  hairColor: string;
  outfit: string;
  accessory: number;
}

export interface Profile {
  v: 1;
  ownerId: string;
  name: string;
  look: BossLook;
}

/** Largest accepted `PUT /api/profile` body (and profile.json file). */
export const PROFILE_MAX_BYTES = 4096;
/** Longest name, in characters (code points). */
export const NAME_MAX = 32;
/** The appearance tables' sizes (client/src/core/appearance.ts tests that they match): skin tones, hair styles per body. */
export const SKIN_COUNT = 8;
export const HAIR_STYLE_COUNTS = { m: 4, f: 3 } as const;
/** The loosest valid Boss `hair` range (the male body has the most styles; a female Boss has the first three). */
export const HAIR_STYLE_COUNT = Math.max(HAIR_STYLE_COUNTS.m, HAIR_STYLE_COUNTS.f);
/** There are no accessories yet (v2 has no outfits or dress codes): index 0 only, "none". */
export const ACCESSORY_COUNT = 1;
const LOOK_COUNTS = { skin: SKIN_COUNT, hair: HAIR_STYLE_COUNT, accessory: ACCESSORY_COUNT } as const;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HEX = /^#[0-9a-f]{6}$/i;
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f-\u009f]/;
// zero-width and bidirectional-control characters: invisible, so a name could look like another or read backwards
const INVISIBLE = /[​-‏‪-‮⁦-⁩﻿]/;

const PROFILE_KEYS = ['v', 'ownerId', 'name', 'look'] as const;
const LOOK_KEYS = ['body', 'skin', 'hair', 'hairColor', 'outfit', 'accessory'] as const;
const INDEX_KEYS = ['skin', 'hair', 'accessory'] as const;
const COLOR_KEYS = ['hairColor', 'outfit'] as const;

export function defaultProfile(ownerId: string): Profile {
  return { v: 1, ownerId, name: 'Boss', look: { body: 'm', skin: 0, hair: 0, hairColor: '#3b2a20', outfit: '#2f4f6f', accessory: 0 } };
}

/**
 * The name once trimmed (and the problem with it, if any): 1 to NAME_MAX printable characters, no control, zero-width or
 * bidi-control characters, so a name that looks empty or reads backwards is refused. The client checks with the same rule.
 */
export function checkName(raw: string): { ok: true; name: string } | { ok: false } {
  const name = raw.trim();
  if (!name || [...name].length > NAME_MAX || CONTROL.test(name) || INVISIBLE.test(name)) return { ok: false };
  return { ok: true, name };
}

/** A random-UUID owner id (never an email or anything from an account)? */
export function isOwnerId(v: unknown): v is string {
  return typeof v === 'string' && UUID.test(v);
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function unknownKey(o: Record<string, unknown>, known: readonly string[]): string | undefined {
  return Object.keys(o).find((k) => !known.includes(k));
}

export function validateProfile(x: unknown): { ok: true; value: Profile } | { ok: false; error: string } {
  const fail = (error: string) => ({ ok: false as const, error });
  if (!isObject(x)) return fail('profile must be an object');
  const extra = unknownKey(x, PROFILE_KEYS);
  if (extra !== undefined) return fail(`unknown field: ${extra.slice(0, 40)}`);
  if (x.v !== 1) return fail('v must be 1');
  if (!isOwnerId(x.ownerId)) return fail('ownerId must be a UUID');
  if (typeof x.name !== 'string') return fail('name is required');
  const named = checkName(x.name);
  if (!named.ok) return fail(`name must be 1 to ${NAME_MAX} printable characters`);
  const name = named.name;
  const look = x.look;
  if (!isObject(look)) return fail('look is required');
  const extraLook = unknownKey(look, LOOK_KEYS);
  if (extraLook !== undefined) return fail(`unknown look field: ${extraLook.slice(0, 40)}`);
  // a profile saved before P10-35 has no body: it was the male one
  const body = look.body === undefined ? 'm' : look.body;
  if (body !== 'm' && body !== 'f') return fail('look.body must be "m" or "f"');
  for (const k of INDEX_KEYS) {
    const n = look[k];
    // the hair styles are the body's own: a female Boss has three
    const max = (k === 'hair' ? HAIR_STYLE_COUNTS[body] : LOOK_COUNTS[k]) - 1;
    if (typeof n !== 'number' || !Number.isInteger(n) || n < 0 || n > max) return fail(`look.${k} must be an integer from 0 to ${max}`);
  }
  for (const k of COLOR_KEYS) {
    const c = look[k];
    if (typeof c !== 'string' || !HEX.test(c)) return fail(`look.${k} must be a colour like #a1b2c3`);
  }
  return {
    ok: true,
    value: {
      v: 1,
      ownerId: x.ownerId,
      name,
      look: { body, skin: look.skin as number, hair: look.hair as number, hairColor: look.hairColor as string, outfit: look.outfit as string, accessory: look.accessory as number },
    },
  };
}
