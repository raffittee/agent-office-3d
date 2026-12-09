// Design tokens (P10-02, design R11): one source for the UI palette, the 3D overlay and the reserved "needs you" hue.
import { describe, expect, it } from 'vitest';
import { DEMO_PROVIDERS } from '../../../shared/demo/simulator';
import { ALERT_HUE, ALERT_MIN_DELTA_E, applyTokens, installTokens, CLAY_DAY, contrast, deltaE, LAMPLIGHT_NIGHT, paletteFor, type Palette } from './tokens';

const PALETTES: [string, Palette][] = [
  ['clay day', CLAY_DAY],
  ['lamplight night', LAMPLIGHT_NIGHT],
];

describe('contrast()', () => {
  it('is the WCAG ratio: 21 for black on white, 1 for a colour on itself, and symmetric', () => {
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 5);
    expect(contrast('#777777', '#777777')).toBeCloseTo(1, 5);
    expect(contrast('#3b7bd8', '#ffffff')).toBeCloseTo(contrast('#ffffff', '#3b7bd8'), 10);
    // a known pair: #767676 on white is the classic 4.54:1
    expect(contrast('#767676', '#ffffff')).toBeCloseTo(4.54, 2);
  });

  it('reads #rgb shorthand too', () => {
    expect(contrast('#000', '#fff')).toBeCloseTo(21, 5);
  });
});

describe('deltaE()', () => {
  it('is CIE76 in Lab: 0 for the same colour, 100 between black and white, and symmetric', () => {
    expect(deltaE('#d97757', '#d97757')).toBe(0);
    expect(deltaE('#000000', '#ffffff')).toBeCloseTo(100, 1);
    expect(deltaE('#ff4f8b', '#e8467c')).toBeCloseTo(deltaE('#e8467c', '#ff4f8b'), 10);
  });

  it('separates a near-duplicate from a different hue', () => {
    expect(deltaE('#d97a2b', '#d9822b')).toBeLessThan(5);
    expect(deltaE('#d97a2b', '#2f5d50')).toBeGreaterThan(40);
  });
});

describe('the palettes (WCAG AA, Review Focus 5)', () => {
  for (const [name, p] of PALETTES) {
    it(`${name}: body text on the background and on panels is at least 4.5:1`, () => {
      expect(contrast(p.text, p.bg)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(p.text, p.panel)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(p.textMuted, p.panel)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(p.textMuted, p.bg)).toBeGreaterThanOrEqual(4.5);
    });

    it(`${name}: warning and error text are at least 4.5:1 on the background and on panels`, () => {
      for (const c of [p.warn, p.danger]) {
        expect(contrast(c, p.panel)).toBeGreaterThanOrEqual(4.5);
        expect(contrast(c, p.bg)).toBeGreaterThanOrEqual(4.5);
      }
    });

    it(`${name}: text on the accent and on the alert is at least 4.5:1`, () => {
      expect(contrast(p.accentText, p.accent)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(p.alertText, p.alert)).toBeGreaterThanOrEqual(4.5);
    });

    it(`${name}: the alert, the accent and "ok" stand out from panels (3:1, non-text)`, () => {
      expect(contrast(p.alert, p.panel)).toBeGreaterThanOrEqual(3);
      expect(contrast(p.accent, p.panel)).toBeGreaterThanOrEqual(3);
      expect(contrast(p.ok, p.panel)).toBeGreaterThanOrEqual(3);
    });

    it(`${name}: the alert is the reserved hue`, () => {
      expect(p.alert).toBe(ALERT_HUE);
    });

    it(`${name}: the accent, "ok", warnings and errors are not mistakable for the alert`, () => {
      for (const c of [p.accent, p.ok, p.warn, p.danger]) expect(deltaE(c, ALERT_HUE), c).toBeGreaterThanOrEqual(ALERT_MIN_DELTA_E);
    });
  }
});

describe('the reserved "needs you" hue', () => {
  it(`is at least ΔE ${12} from every provider badge`, () => {
    expect(ALERT_MIN_DELTA_E).toBe(12);
    for (const p of DEMO_PROVIDERS) expect(deltaE(ALERT_HUE, p.color), p.id).toBeGreaterThanOrEqual(ALERT_MIN_DELTA_E);
    // the fallback badge of an unknown provider
    expect(deltaE(ALERT_HUE, '#888888')).toBeGreaterThanOrEqual(ALERT_MIN_DELTA_E);
  });

  it('is no longer the old orange', () => {
    expect(deltaE(ALERT_HUE, '#e0861f')).toBeGreaterThan(30);
    expect(deltaE(ALERT_HUE, '#ffb347')).toBeGreaterThan(30);
  });
});

describe('applyTokens()', () => {
  it('sets every palette key as a --kebab-case custom property', () => {
    const set = new Map<string, string>();
    const root = { style: { setProperty: (k: string, v: string) => void set.set(k, v) } };
    applyTokens(root, CLAY_DAY);
    for (const [k, v] of Object.entries(CLAY_DAY)) {
      const kebab = `--${k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`;
      expect(set.get(kebab), kebab).toBe(v);
    }
    expect(set.get('--text-muted')).toBe(CLAY_DAY.textMuted);
    expect(set.get('--alert-text')).toBe(CLAY_DAY.alertText);
    expect(set.size).toBe(Object.keys(CLAY_DAY).length);
  });
});

describe('paletteFor()', () => {
  it('follows the system scheme unless the page forces one', () => {
    expect(paletteFor(false, null)).toBe(CLAY_DAY);
    expect(paletteFor(true, null)).toBe(LAMPLIGHT_NIGHT);
    expect(paletteFor(true, 'light')).toBe(CLAY_DAY);
    expect(paletteFor(false, 'dark')).toBe(LAMPLIGHT_NIGHT);
    expect(paletteFor(true, 'something-else')).toBe(LAMPLIGHT_NIGHT);
  });
});

describe('installTokens()', () => {
  it('applies the palette for the system scheme to <html>, and again when the scheme changes', () => {
    const set = new Map<string, string>();
    const dataset: Record<string, string | undefined> = {};
    let dark = false;
    let onChange: (() => void) | null = null;
    installTokens({
      document: { documentElement: { style: { setProperty: (k, v) => void set.set(k, v) }, dataset } },
      matchMedia: () => ({
        get matches() {
          return dark;
        },
        addEventListener: (_type, cb) => void (onChange = cb),
      }),
    });
    expect(set.get('--bg')).toBe(CLAY_DAY.bg);
    dark = true;
    onChange!();
    expect(set.get('--bg')).toBe(LAMPLIGHT_NIGHT.bg);
    dataset.theme = 'light';
    onChange!();
    expect(set.get('--bg')).toBe(CLAY_DAY.bg);
  });

  it('does nothing without a document (Node)', () => {
    expect(() => installTokens({})).not.toThrow();
  });
});
