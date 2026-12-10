import { describe, expect, it } from 'vitest';
import { bloomThreshold, DEFAULT_POSTFX, inverseNeutral, neutralToneMap, NO_POSTFX, postfxPlan, samePlan } from './postfx';

describe('postfxPlan (P10-04)', () => {
  it('low and medium never use the composer, whatever the theme asks', () => {
    for (const quality of ['low', 'medium'] as const) {
      expect(postfxPlan({ quality })).toEqual(NO_POSTFX);
      expect(postfxPlan({ quality, request: { bloom: 1, ao: true } })).toEqual(NO_POSTFX);
    }
  });

  it('high runs ambient occlusion, bloom and SMAA, with the theme\'s values', () => {
    expect(postfxPlan({ quality: 'high', request: { bloom: 0.25, ao: true } })).toEqual({ composer: true, ao: true, bloom: 0.25, smaa: true });
  });

  it('a theme that says nothing gets the defaults; an explicit 0 or false turns a pass off', () => {
    expect(postfxPlan({ quality: 'high' })).toEqual({ composer: true, ao: DEFAULT_POSTFX.ao, bloom: DEFAULT_POSTFX.bloom, smaa: true });
    expect(postfxPlan({ quality: 'high', request: {} })).toMatchObject({ ao: true, bloom: DEFAULT_POSTFX.bloom });
    expect(postfxPlan({ quality: 'high', request: { bloom: 0, ao: false } })).toEqual({ composer: true, ao: false, bloom: 0, smaa: true });
  });

  it('SMAA stays on while the composer runs, even with no ao and no bloom (the canvas has no multisampling then)', () => {
    expect(postfxPlan({ quality: 'high', request: { bloom: 0, ao: false } }).smaa).toBe(true);
  });

  it('clamps the bloom strength to the validated range and ignores NaN', () => {
    expect(postfxPlan({ quality: 'high', request: { bloom: 5 } }).bloom).toBe(2);
    expect(postfxPlan({ quality: 'high', request: { bloom: -1 } }).bloom).toBe(0);
    expect(postfxPlan({ quality: 'high', request: { bloom: Number.NaN } }).bloom).toBe(0);
  });

  it('a hidden tab, a lost context or a failed load fall back to the plain render', () => {
    const request = { bloom: 0.5, ao: true };
    expect(postfxPlan({ quality: 'high', request, hidden: true })).toEqual(NO_POSTFX);
    expect(postfxPlan({ quality: 'high', request, contextLost: true })).toEqual(NO_POSTFX);
    expect(postfxPlan({ quality: 'high', request, failed: true })).toEqual(NO_POSTFX);
  });

  it('samePlan compares every field', () => {
    const a = postfxPlan({ quality: 'high', request: { bloom: 0.3 } });
    expect(samePlan(a, { ...a })).toBe(true);
    expect(samePlan(a, { ...a, bloom: 0.4 })).toBe(false);
    expect(samePlan(a, { ...a, ao: !a.ao })).toBe(false);
    expect(samePlan(a, NO_POSTFX)).toBe(false);
  });
});

describe('inverseNeutral (the sky drawn for the chain)', () => {
  const samples: [number, number, number][] = [
    [0.02, 0.03, 0.08],
    [0.005, 0.01, 0.03],
    [0.12, 0.2, 0.4],
    [0.4, 0.55, 0.7],
    [0.74, 0.75, 0.78],
    [0.34, 0.54, 0.82],
    [0.9, 0.85, 0.7],
  ];

  it('tone mapping the inverse gives back the wanted colour, at several exposures', () => {
    for (const exposure of [1, 1.14, 1.18]) {
      for (const want of samples) {
        const back = neutralToneMap(inverseNeutral(want, exposure), exposure);
        for (let i = 0; i < 3; i++) expect(back[i]!).toBeCloseTo(want[i]!, 4);
      }
    }
  });

  it('black stays black, and a dark grey needs more scene light than it shows (the toe darkens it)', () => {
    expect(inverseNeutral([0, 0, 0], 1.1)).toEqual([0, 0, 0]);
    expect(inverseNeutral([0.2, 0.2, 0.2], 1)[0]).toBeGreaterThan(0.2);
  });

  it('stays finite for odd input', () => {
    for (const v of [...inverseNeutral([-1, 2, 0], 0), ...inverseNeutral([1, 1, 1], 1)]) expect(Number.isFinite(v)).toBe(true);
  });
});

describe('bloomThreshold', () => {
  it('judges brightness after exposure: a higher exposure lowers the threshold in scene units', () => {
    expect(bloomThreshold(1, 0)).toBeCloseTo(1, 5);
    expect(bloomThreshold(2, 0)).toBeCloseTo(0.5, 5);
    expect(bloomThreshold(1.14, 0) * 1.14).toBeCloseTo(bloomThreshold(1, 0), 5);
  });

  it('is lower at night than by day, and stays positive and finite for odd input', () => {
    expect(bloomThreshold(1.1, 1)).toBeLessThan(bloomThreshold(1.1, 0));
    expect(bloomThreshold(1.1, 7)).toBe(bloomThreshold(1.1, 1));
    expect(bloomThreshold(1.1, -3)).toBe(bloomThreshold(1.1, 0));
    for (const e of [0, -1, Number.NaN]) {
      const v = bloomThreshold(e, 0.5);
      expect(Number.isFinite(v) && v > 0).toBe(true);
    }
  });
});
