// Colour maths shared by the UI tokens and the characters' appearance tables (pure, no dependencies).

/** The reserved "needs you" colour, the same in both palettes. Magenta-pink, away from every badge and accent. */
export const ALERT_HUE = '#cf2f8b';
/** Smallest CIE76 ΔE allowed between ALERT_HUE and any theme accent, provider badge or outfit. */
export const ALERT_MIN_DELTA_E = 12;

/** '#rgb' or '#rrggbb' → [r, g, b] in 0..1. */
export function rgb(hex: string): [number, number, number] {
  let h = hex.trim().replace(/^#/, '');
  if (h.length === 3) h = [...h].map((c) => c + c).join('');
  if (!/^[0-9a-f]{6}$/i.test(h)) throw new Error(`not a #rrggbb colour: ${hex}`);
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as [number, number, number];
}

/** One sRGB channel (0..1) → linear light. */
export const linearChannel = (c: number): number => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

/** sRGB → CIE Lab (D65). */
function lab(hex: string): [number, number, number] {
  const [r, g, b] = rgb(hex).map(linearChannel) as [number, number, number];
  const x = (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047;
  const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const z = (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883;
  const f = (t: number) => (t > 216 / 24389 ? Math.cbrt(t) : ((24389 / 27) * t + 16) / 116);
  const fx = f(x);
  const fy = f(y);
  const fz = f(z);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

/** CIE76 colour difference in Lab: ~2.3 is just noticeable, 12+ reads as a different colour at a glance. */
export function deltaE(a: string, b: string): number {
  const p = lab(a);
  const q = lab(b);
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
}
