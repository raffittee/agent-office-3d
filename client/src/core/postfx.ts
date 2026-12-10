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
