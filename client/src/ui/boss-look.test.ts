// The Boss editor's swatches and "Shuffle look" (P10-13 part 2).
import { describe, expect, it } from 'vitest';
import { mulberry32 } from '../../../shared/hash';
import { defaultProfile } from '../../../shared/profile';
import { HAIR_SWATCHES, OUTFIT_SWATCHES, shuffleLook, swatchIndex } from './boss-look';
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
