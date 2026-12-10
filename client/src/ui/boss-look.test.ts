// The Boss editor's swatches and "Shuffle look" (P10-13 part 2).
import { describe, expect, it } from 'vitest';
import { mulberry32 } from '../../../shared/hash';
import { defaultProfile, HAIR_STYLE_COUNTS, validateProfile } from '../../../shared/profile';
import { HAIR_STYLES } from '../core/appearance';
import { BODY_CHOICES, HAIR_SWATCHES, hairStyleChoices, OUTFIT_SWATCHES, shuffleLook, swatchIndex, withBody } from './boss-look';
import { ALERT_HUE, ALERT_MIN_DELTA_E, deltaE } from './tokens';

describe('the swatches', () => {
  it('eight each, unique #rrggbb colours with names', () => {
    for (const list of [OUTFIT_SWATCHES, HAIR_SWATCHES]) {
      expect(list).toHaveLength(8);
      expect(new Set(list.map((s) => s.color.toLowerCase())).size).toBe(8);
      for (const s of list) {
        expect(s.color).toMatch(/^#[0-9a-f]{6}$/);
        expect(s.name.length).toBeGreaterThan(0);
      }
    }
  });

  it("start with the default profile's colours", () => {
    const d = defaultProfile('local').look;
    expect(OUTFIT_SWATCHES[0]!.color).toBe(d.outfit);
    expect(HAIR_SWATCHES[0]!.color).toBe(d.hairColor);
  });

  it('no outfit is mistakable for the "needs you" hue: the Boss never looks like an alert', () => {
    for (const s of OUTFIT_SWATCHES) expect(deltaE(s.color, ALERT_HUE), s.name).toBeGreaterThanOrEqual(ALERT_MIN_DELTA_E);
  });
});

describe('swatchIndex()', () => {
  it('finds a colour case-insensitively, else -1', () => {
    expect(swatchIndex(OUTFIT_SWATCHES, OUTFIT_SWATCHES[3]!.color.toUpperCase())).toBe(3);
    expect(swatchIndex(OUTFIT_SWATCHES, '#123456')).toBe(-1);
  });
});

describe('shuffleLook()', () => {
  it('picks swatch colours, keeps the other fields, and always changes something', () => {
    const look = { ...defaultProfile('local').look, skin: 3, hair: 2, accessory: 0 };
    const rng = mulberry32(7);
    for (let i = 0; i < 50; i++) {
      const next = shuffleLook(look, rng);
      expect(swatchIndex(OUTFIT_SWATCHES, next.outfit)).toBeGreaterThanOrEqual(0);
      expect(swatchIndex(HAIR_SWATCHES, next.hairColor)).toBeGreaterThanOrEqual(0);
      expect({ skin: next.skin, hair: next.hair, accessory: next.accessory }).toEqual({ skin: 3, hair: 2, accessory: 0 });
      expect(next.outfit !== look.outfit || next.hairColor !== look.hairColor).toBe(true);
    }
  });

  it('changes something even when the random source repeats the current picks', () => {
    const look = defaultProfile('local').look;
    const next = shuffleLook(look, () => 0);
    expect(next.outfit !== look.outfit || next.hairColor !== look.hairColor).toBe(true);
  });
});

describe('the body picker (P10-35)', () => {
  it('offers the male and the female body, in that order', () => {
    expect(BODY_CHOICES.map((c) => c.body)).toEqual(['m', 'f']);
    for (const c of BODY_CHOICES) expect(c.name.length).toBeGreaterThan(0);
  });

  it("names every hair style of each body, as many as the models and the profile's table have", () => {
    for (const body of ['m', 'f'] as const) {
      const choices = hairStyleChoices(body);
      expect(choices.map((c) => c.index), body).toEqual([...Array(HAIR_STYLE_COUNTS[body]).keys()]);
      expect(choices).toHaveLength(HAIR_STYLES[body].length);
      expect(new Set(choices.map((c) => c.name)).size).toBe(choices.length);
    }
  });

  it('switching body keeps a hair style the new body has, and clamps to its last one otherwise', () => {
    const look = { ...defaultProfile('local').look, hair: 1 };
    expect(withBody(look, 'f')).toEqual({ ...look, body: 'f', hair: 1 });
    // the male "buzzed, with a beard" (3) becomes the female "buzzed" (2); and back again keeps 2
    expect(withBody({ ...look, hair: 3 }, 'f')).toMatchObject({ body: 'f', hair: 2 });
    expect(withBody({ ...look, body: 'f', hair: 2 }, 'm')).toMatchObject({ body: 'm', hair: 2 });
  });

  it('every look the editor can produce is a valid profile (either body, every hair style)', () => {
    const base = defaultProfile('3f2b8c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e');
    for (const { body } of BODY_CHOICES) {
      for (const { index } of hairStyleChoices(body)) {
        const look = withBody({ ...base.look, hair: index }, body);
        expect(validateProfile({ ...base, look }).ok, `${body} ${index}`).toBe(true);
      }
    }
    // including the one the clamp makes from the longest male hair
    expect(validateProfile({ ...base, look: withBody({ ...base.look, hair: 3 }, 'f') }).ok).toBe(true);
  });

  it('"Shuffle look" keeps the body and the hair style', () => {
    const look = { ...defaultProfile('local').look, body: 'f' as const, hair: 2 };
    for (let i = 0; i < 20; i++) {
      const next = shuffleLook(look, mulberry32(i));
      expect({ body: next.body, hair: next.hair }).toEqual({ body: 'f', hair: 2 });
    }
  });
});
