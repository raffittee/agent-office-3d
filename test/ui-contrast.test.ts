// The HUD chips' text colours (review finding): solid colours from the tokens, never opacity.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CLAY_DAY, contrast, LAMPLIGHT_NIGHT } from '../client/src/ui/tokens';

const PALETTES = [
  ['clay day', CLAY_DAY],
  ['lamplight night', LAMPLIGHT_NIGHT],
] as const;

describe('HUD chip text (WCAG AA)', () => {
  const css = readFileSync(new URL('../client/src/ui/ui.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const rule = (selector: string) => css.split('}').find((r: string) => r.trim().startsWith(`${selector} {`)) ?? '';

  it('the key hint and the count badge use solid colours, never opacity (which dims the text below 4.5:1)', () => {
    for (const selector of ['.ui-hud-chip kbd', '.ui-hud-count:not(:empty)', '.ui-hud-chip.alert .ui-hud-count:not(:empty)']) {
      const r = rule(selector);
      expect(r, `rule for ${selector}`).not.toBe('');
      expect(r).not.toMatch(/opacity|rgba\(/);
    }
  });

  for (const [name, p] of PALETTES) {
    it(`${name}: every pair the chips and their badges draw (text on fill, and the inverse) is at least 4.5:1`, () => {
      for (const [fill, text] of [[p.accent, p.accentText], [p.alert, p.alertText]] as const) {
        expect(contrast(text, fill)).toBeGreaterThanOrEqual(4.5);
      }
    });
  }
});
