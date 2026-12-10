// Appearance v2 (P10-08): body × hair × skin × outfit from the seed. Pure, deterministic, evenly spread, and never
// close to the reserved "needs you" hue.
import { describe, expect, it } from 'vitest';
import { ALERT_HUE, ALERT_MIN_DELTA_E, deltaE } from '../../../shared/color';
import { hash32 } from '../../../shared/hash';
import { HAIR_STYLE_COUNTS, SKIN_COUNT } from '../../../shared/profile';
import { appearanceFor, bossAppearance, HAIR_COLORS, HAIR_STYLES, humanModels, OUTFITS, SKIN_TONES } from './appearance';

const MODELS = humanModels();
const seeds = (n: number) => Array.from({ length: n }, (_, i) => hash32(`agent-${i}`));

describe('appearance tables', () => {
  it('have the sizes the profile validator allows', () => {
    expect(SKIN_TONES).toHaveLength(SKIN_COUNT);
    expect(HAIR_COLORS).toHaveLength(8);
    expect(OUTFITS).toHaveLength(12);
    expect(HAIR_STYLES.m).toHaveLength(HAIR_STYLE_COUNTS.m);
    expect(HAIR_STYLES.f).toHaveLength(HAIR_STYLE_COUNTS.f);
    for (const c of [...SKIN_TONES, ...HAIR_COLORS, ...OUTFITS]) expect(c).toMatch(/^#[0-9a-f]{6}$/);
  });

  it('keep every outfit clear of the reserved "needs you" hue (ΔE ≥ 12)', () => {
    for (const o of OUTFITS) expect(deltaE(o, ALERT_HUE), o).toBeGreaterThanOrEqual(ALERT_MIN_DELTA_E);
  });

  it('name one model per hair style and body', () => {
    expect(MODELS).toEqual(['human-m-parted', 'human-m-buzzed', 'human-m-parted-beard', 'human-m-buzzed-beard', 'human-f-buns', 'human-f-long', 'human-f-buzzed']);
  });
});

describe('appearanceFor', () => {
  it('is deterministic per seed, and differs between seeds', () => {
    expect(appearanceFor(1234, 'm', MODELS)).toEqual(appearanceFor(1234, 'm', MODELS));
    const distinct = new Set(seeds(50).map((s) => JSON.stringify(appearanceFor(s, 'm', MODELS))));
    expect(distinct.size).toBeGreaterThan(40);
  });

  it('covers every skin tone, hair colour, outfit and model over 1000 seeds, each evenly', () => {
    const count = <T>(f: (s: number) => T) => {
      const m = new Map<T, number>();
      for (const s of seeds(1000)) m.set(f(s), (m.get(f(s)) ?? 0) + 1);
      return m;
    };
    for (const [name, table, pick] of [
      ['skin', SKIN_TONES, (s: number) => appearanceFor(s, 'm', MODELS).skin],
      ['hair', HAIR_COLORS, (s: number) => appearanceFor(s, 'f', MODELS).hair],
      ['outfit', OUTFITS, (s: number) => appearanceFor(s, 'm', MODELS).outfit],
    ] as const) {
      const c = count(pick);
      expect(new Set(c.keys()), name).toEqual(new Set(table));
      const mean = 1000 / table.length;
      for (const [k, n] of c) expect(n, `${name} ${k}`).toBeGreaterThan(mean * 0.6);
    }
    for (const look of ['m', 'f'] as const) {
      const c = count((s) => appearanceFor(s, look, MODELS).model);
      const styles = HAIR_STYLES[look].length;
      expect(new Set(c.keys()).size, look).toBe(styles);
      for (const [k, n] of c) expect(n, k).toBeGreaterThan(1000 / styles / 1.6);
    }
  });

  it("picks only the look's body: 'f' gets human-f-*, 'm' gets human-m-*", () => {
    for (const s of seeds(200)) {
      expect(appearanceFor(s, 'f', MODELS).model).toMatch(/^human-f-/);
      expect(appearanceFor(s, 'm', MODELS).model).toMatch(/^human-m-/);
    }
  });

  it('falls back to any model when none matches the look (a robot-only set)', () => {
    expect(appearanceFor(5, 'f', ['robot']).model).toBe('robot');
  });
});

describe('the Boss', () => {
  it("maps the profile's skin, hair style and colours onto the male body", () => {
    const a = bossAppearance({ skin: 3, hair: 2, hairColor: '#3b2a20', outfit: '#2f4f6f', accessory: 0 }, MODELS);
    expect(a).toEqual({ model: 'human-m-parted-beard', skin: SKIN_TONES[3], hair: '#3b2a20', outfit: '#2f4f6f' });
  });

  it('reaches all four male styles through the hair index 0 to 3', () => {
    const models = [0, 1, 2, 3].map((hair) => bossAppearance({ skin: 0, hair, hairColor: '#000000', outfit: '#000000', accessory: 0 }, MODELS).model);
    expect(models).toEqual(['human-m-parted', 'human-m-buzzed', 'human-m-parted-beard', 'human-m-buzzed-beard']);
  });

  it('clamps a hand-edited index into the table instead of throwing', () => {
    const a = bossAppearance({ skin: 99, hair: 99, hairColor: '#000000', outfit: '#000000', accessory: 0 }, MODELS);
    expect(SKIN_TONES).toContain(a.skin);
    expect(MODELS).toContain(a.model);
  });
});
