// Design tokens (P10-02, design R11): the one source of the UI's colours. `applyTokens` writes them as CSS custom
// properties on <html> at startup (styles.css and ui.css only *use* them), and the renderer imports the same values
// (the overlay's alert bubble, the monitors' "needs you" screen, the status dots).
//
// - Clay day: cream, sage and terracotta, matte and warm.
// - Lamplight night: deep blue-grey with warm lamp-amber light.
// - The "needs you" hue is reserved: the same magenta-pink in both palettes, and nothing else may come close to it
//   (theme accents are checked by `npm run theme:check`, provider badges and Boss outfits by tests). See
//   docs/art-direction.md.
//
// Pure (no DOM at import): scripts/themes/check.ts imports it under Node.

import { ALERT_HUE, ALERT_MIN_DELTA_E, deltaE, linearChannel, rgb } from '../../../shared/color';

export interface Palette {
  /** The page behind the office. */
  bg: string;
  /** Panels, cards and dialogs (solid; the floating panels use it at 94%). */
  panel: string;
  /** Body text: at least 4.5:1 on `bg` and `panel`. */
  text: string;
  /** Secondary text: at least 4.5:1 on `bg` and `panel`. */
  textMuted: string;
  /** Selection, focus rings, pressed toggles. Not for "needs you". */
  accent: string;
  /** Text on `accent`. */
  accentText: string;
  /** The reserved "needs you" hue (= ALERT_HUE). */
  alert: string;
  /** Text on `alert`. */
  alertText: string;
  /** Success and "working". */
  ok: string;
  /** Warning text (a slow job, a notice): at least 4.5:1 on `bg` and `panel`. */
  warn: string;
  /** Error text: at least 4.5:1 on `bg` and `panel`, and never mistakable for the alert. */
  danger: string;
  /** Hairlines and borders. */
  line: string;
  /** Panel shadow (a box-shadow value). */
  shadow: string;
}

// The reserved "needs you" colour (magenta-pink, away from every badge and accent) and the smallest ΔE allowed between
// it and any theme accent, provider badge or outfit are in shared/color.ts, and re-exported here.
export { ALERT_HUE, ALERT_MIN_DELTA_E, deltaE };
/** A lighter step of the alert hue, for the blink of the "needs you" monitor screen. */
export const ALERT_GLOW = '#e77bb8';

export const CLAY_DAY: Palette = {
  bg: '#efe6d8',
  panel: '#fbf6ee',
  text: '#2d2722',
  textMuted: '#6a5f55',
  accent: '#a84a2a',
  accentText: '#ffffff',
  alert: ALERT_HUE,
  alertText: '#ffffff',
  ok: '#4f7a52',
  warn: '#8a5a00',
  danger: '#b3261e',
  line: 'rgba(45, 39, 34, 0.14)',
  shadow: '0 6px 24px rgba(74, 52, 32, 0.16)',
};

export const LAMPLIGHT_NIGHT: Palette = {
  bg: '#191e26',
  panel: '#222833',
  text: '#f1e8da',
  textMuted: '#aaa196',
  accent: '#e0a458',
  accentText: '#2a1c0a',
  alert: ALERT_HUE,
  alertText: '#ffffff',
  ok: '#8fb58c',
  warn: '#e6b45e',
  danger: '#ff8a80',
  line: 'rgba(241, 232, 218, 0.14)',
  shadow: '0 6px 24px rgba(0, 0, 0, 0.5)',
};

const kebab = (k: string) => `--${k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`;

/** Writes every palette key as a `--kebab-case` custom property (textMuted → --text-muted). */
export function applyTokens(root: { style: { setProperty(name: string, value: string): void } }, p: Palette): void {
  for (const [k, v] of Object.entries(p)) root.style.setProperty(kebab(k), v);
}

/** The palette for a colour scheme: a forced `data-theme="light|dark"` on <html> wins over the system's. */
export function paletteFor(systemDark: boolean, forced: string | null | undefined): Palette {
  if (forced === 'light') return CLAY_DAY;
  if (forced === 'dark') return LAMPLIGHT_NIGHT;
  return systemDark ? LAMPLIGHT_NIGHT : CLAY_DAY;
}

/** What installTokens needs from the browser (typed here, so the Node-side theme check can import this file). */
interface TokenHost {
  document?: { documentElement: { style: { setProperty(name: string, value: string): void }; dataset: Record<string, string | undefined> } };
  matchMedia?: (query: string) => { matches: boolean; addEventListener?(type: 'change', cb: () => void): void };
}

/** Applies the tokens to <html> now and again whenever the system scheme changes (browser only; a no-op elsewhere). */
export function installTokens(host: TokenHost = globalThis as unknown as TokenHost): void {
  const root = host.document?.documentElement;
  if (!root) return;
  const mq = typeof host.matchMedia === 'function' ? host.matchMedia('(prefers-color-scheme: dark)') : null;
  const apply = () => applyTokens(root, paletteFor(!!mq?.matches, root.dataset.theme));
  apply();
  mq?.addEventListener?.('change', apply);
}

// ---------------------------------------------------------------------------------------------- colour maths
// The Lab ΔE and the sRGB helpers live in shared/color.ts (client/src/core/appearance.ts needs them too).

function luminance(hex: string): number {
  const [r, g, b] = rgb(hex).map(linearChannel) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG 2.1 contrast ratio between two opaque colours (1..21). */
export function contrast(a: string, b: string): number {
  const x = luminance(a);
  const y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
