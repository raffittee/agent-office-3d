// Draws the frame, through the post-processing chain on the `high` tier and straight to the canvas otherwise (P10-04).
// This file is small and always loaded: on `low` and `medium` it does `renderer.render` and nothing else, and the chain
// (render3d/postfx.ts, with three's EffectComposer and its shaders) is only fetched, with a dynamic import, on `high`.
// What runs is decided by core/postfx.ts; the host keeps that plan in step with the tab, the theme and the GL context.
import type * as THREE from 'three';
import { NO_POSTFX, postfxPlan, samePlan, type PostfxPlan, type PostfxRequest } from '../core/postfx';
import type { PostfxChain } from './postfx';
import type { SceneParts } from './scene';

export class PostfxHost {
  private chain: PostfxChain | null = null;
  private request: PostfxRequest | undefined;
  private contextLost = false;
  private failed = false;
  private disposed = false;
  private applied: PostfxPlan = NO_POSTFX;
  private readonly canvas: HTMLCanvasElement;
  private readonly onLost = () => {
    this.contextLost = true;
  };
  private readonly onRestored = () => {
    // three rebuilds its own GL state; the targets and shaders re-upload on first use. The size may have changed meanwhile.
    this.contextLost = false;
    this.applied = NO_POSTFX;
    this.parts.resize(true);
    this.chain?.setSize(this.parts.size.width, this.parts.size.height, this.parts.size.dpr);
  };

  constructor(
    private readonly parts: SceneParts,
    private readonly camera: THREE.Camera,
    request?: PostfxRequest,
  ) {
    this.request = request;
    this.canvas = parts.renderer.domElement;
    if (parts.quality !== 'high') return;
    // the chain draws several times per frame: count all of it, from a reset at the start of each frame
    parts.renderer.info.autoReset = false;
    this.canvas.addEventListener('webglcontextlost', this.onLost);
    this.canvas.addEventListener('webglcontextrestored', this.onRestored);
    if (!this.supported()) {
      this.failed = true;
      return;
    }
    import('./postfx').then(
      (m) => {
        if (this.disposed) return;
        try {
          this.chain = new m.PostfxChain(parts.renderer, parts.scene, this.camera, parts.size.width, parts.size.height, parts.size.dpr);
        } catch {
          this.failed = true;
        }
      },
      () => {
        this.failed = true;
      },
    );
  }

  /** Half-float render targets are what the chain draws into; without them the frame is drawn plainly. */
  private supported(): boolean {
    const ext = this.parts.renderer.extensions;
    return ext.has('EXT_color_buffer_float') || ext.has('EXT_color_buffer_half_float');
  }

  /** The plan in force right now (what is drawn this frame). */
  plan(): PostfxPlan {
    const wanted = postfxPlan({ quality: this.parts.quality, request: this.request, hidden: typeof document !== 'undefined' && document.hidden, contextLost: this.contextLost, failed: this.failed });
    // until the chain has loaded, the plain render runs
    return this.chain ? wanted : NO_POSTFX;
  }

  /** A theme switch: the new pack's request, in force from the next frame. */
  setRequest(request: PostfxRequest | undefined): void {
    this.request = request;
  }

  /** The canvas changed size or pixel ratio: the chain's targets follow. */
  resize(): void {
    this.chain?.setSize(this.parts.size.width, this.parts.size.height, this.parts.size.dpr);
  }

  /** Draws the frame. `night` (0..1) is how dark it is, for the bloom threshold. */
  render(night: number): void {
    const { renderer, scene } = this.parts;
    const camera = this.camera;
    if (this.parts.quality !== 'high') {
      renderer.render(scene, camera);
      return;
    }
    renderer.info.reset();
    const plan = this.plan();
    if (plan.composer !== this.parts.postfxActive) {
      // the pixel ratio cap depends on whether the chain draws: re-fit the drawing buffer and the chain's targets
      this.parts.postfxActive = plan.composer;
      this.parts.resize(true);
      this.resize();
    }
    if (!plan.composer || !this.chain) {
      renderer.render(scene, camera);
      return;
    }
    if (!samePlan(plan, this.applied)) {
      this.chain.apply(plan);
      this.applied = plan;
    }
    this.chain.render(night);
  }

  dispose(): void {
    this.disposed = true;
    this.canvas.removeEventListener('webglcontextlost', this.onLost);
    this.canvas.removeEventListener('webglcontextrestored', this.onRestored);
    this.chain?.dispose();
    this.chain = null;
  }
}
