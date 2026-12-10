// Post-processing decisions (P10-04), pure: which passes run for a render tier and a theme's `postfx` request. The
// Three.js wiring (render3d/postfx.ts) only carries out the plan; nothing here imports three.

export type PostfxQuality = 'low' | 'medium' | 'high';

/** A theme's `postfx` object (shared/theme.ts): a request the renderer may decline, not a guarantee. */
export interface PostfxRequest {
  bloom?: number;
  ao?: boolean;
}

/** What a theme that says nothing about `postfx` gets on `high`: a light bloom and ambient occlusion. */
export const DEFAULT_POSTFX = { bloom: 0.2, ao: true } as const;

export interface PostfxPlan {
  /** Render through the composer at all (false: the plain `renderer.render`). */
  composer: boolean;
  /** Ambient occlusion (GTAO) pass. */
  ao: boolean;
  /** Bloom strength; 0 = no bloom pass. */
  bloom: number;
  /** Anti-aliasing pass: on whenever the composer runs, because the canvas itself is not multisampled then. */
  smaa: boolean;
}

export const NO_POSTFX: PostfxPlan = { composer: false, ao: false, bloom: 0, smaa: false };

export interface PostfxInput {
  quality: PostfxQuality;
  /** The theme's `postfx`, if it has one. */
  request?: PostfxRequest;
  /** The tab is hidden: nothing is drawn (the loop is stopped too, this keeps the decision in one place). */
  hidden?: boolean;
  /** The WebGL context is lost and not yet restored. */
  contextLost?: boolean;
  /** The post-processing code could not be loaded or built: fall back to the plain render. */
  failed?: boolean;
}

/**
 * The passes to run. Only `high` ever gets any; `low` and `medium` never touch the composer (and its code is never
 * loaded). An explicit `bloom: 0` or `ao: false` in the theme turns that pass off; a missing field takes the default.
 */
export function postfxPlan(input: PostfxInput): PostfxPlan {
  if (input.quality !== 'high' || input.hidden || input.contextLost || input.failed) return NO_POSTFX;
  const bloom = input.request?.bloom ?? DEFAULT_POSTFX.bloom;
  const ao = input.request?.ao ?? DEFAULT_POSTFX.ao;
  return { composer: true, ao, bloom: Number.isFinite(bloom) ? Math.max(0, Math.min(2, bloom)) : 0, smaa: true };
}

export function samePlan(a: PostfxPlan, b: PostfxPlan): boolean {
  return a.composer === b.composer && a.ao === b.ao && a.bloom === b.bloom && a.smaa === b.smaa;
}

/** The brightness (after exposure, before tone mapping) above which a pixel blooms: day highlights, night lights. */
const BLOOM_DAY = 1.0;
const BLOOM_NIGHT = 0.8;

/**
 * Bloom's threshold in the units the pass sees (scene light, before exposure). Brightness is judged as it will look
 * (scene × exposure), so the hour's exposure doesn't change what glows; a little lower at night, when lamps, screens and
 * windows are the light of the scene and should glow, while by day only real highlights do.
 */
export function bloomThreshold(exposure: number, night: number): number {
  const n = Math.max(0, Math.min(1, night));
  const e = exposure > 0.05 ? exposure : 0.05;
  return (BLOOM_DAY + (BLOOM_NIGHT - BLOOM_DAY) * n) / e;
}

// ---- the sky and tone mapping
// With the chain, the sky background is drawn into the half-float target like everything else and tone mapped by
// OutputPass; on the other tiers it is drawn straight to the canvas, untouched (an sRGB texture is not tone mapped).
// To keep the sky the same on every tier, the chain draws it pre-compensated: the inverse of Khronos PBR Neutral (the
// renderer's tone mapping, three's NeutralToneMapping) at the hour's exposure.

type Rgb = readonly [number, number, number];

const NEUTRAL_START = 0.8 - 0.04;
const NEUTRAL_D = 1 - NEUTRAL_START;
const NEUTRAL_DESAT = 0.15;

/** Khronos PBR Neutral as three's shader computes it (linear in, linear out). Here for the test of the inverse. */
export function neutralToneMap(c: Rgb, exposure: number): [number, number, number] {
  const v = [c[0] * exposure, c[1] * exposure, c[2] * exposure];
  const x = Math.min(v[0]!, v[1]!, v[2]!);
  const offset = x < 0.08 ? x - 6.25 * x * x : 0.04;
  const w = v.map((n) => n - offset);
  const peak = Math.max(w[0]!, w[1]!, w[2]!);
  if (peak < NEUTRAL_START) return [w[0]!, w[1]!, w[2]!];
  const newPeak = 1 - (NEUTRAL_D * NEUTRAL_D) / (peak + NEUTRAL_D - NEUTRAL_START);
  const g = 1 - 1 / (NEUTRAL_DESAT * (peak - newPeak) + 1);
  const k = newPeak / peak;
  return [w[0]! * k * (1 - g) + newPeak * g, w[1]! * k * (1 - g) + newPeak * g, w[2]! * k * (1 - g) + newPeak * g];
}

/**
 * The scene colour (linear) that Neutral tone mapping at `exposure` turns into the wanted display colour (linear).
 * Closed form: the largest output channel is the compressed peak, so the peak, the desaturation and the offset all
 * come back in turn. A colour that needs more than 1.0 of scene light comes out above 1; the caller clips it.
 */
export function inverseNeutral(want: Rgb, exposure: number): [number, number, number] {
  const e = exposure > 0.05 ? exposure : 0.05;
  const o = [Math.max(0, want[0]), Math.max(0, want[1]), Math.max(0, want[2])];
  let c = o;
  const omax = Math.max(o[0]!, o[1]!, o[2]!);
  if (omax >= NEUTRAL_START) {
    // after compression the largest channel equals the new peak
    const np = Math.min(omax, 0.9999);
    const peak = (NEUTRAL_D * NEUTRAL_D) / (1 - np) - NEUTRAL_D + NEUTRAL_START;
    const g = 1 - 1 / (NEUTRAL_DESAT * (peak - np) + 1);
    c = o.map((n) => ((n - np * g) * peak) / (np * (1 - g)));
  }
  const cmin = Math.max(0, Math.min(c[0]!, c[1]!, c[2]!));
  // the offset was taken from the smallest channel before it: x < 0.08 maps to 6.25 x², the rest is shifted by 0.04
  const m = cmin < 0.04 ? 0.4 * Math.sqrt(cmin) : cmin + 0.04;
  const offset = m < 0.08 ? m - 6.25 * m * m : 0.04;
  return [(c[0]! + offset) / e, (c[1]! + offset) / e, (c[2]! + offset) / e];
}
