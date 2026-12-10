// The post-processing chain of the `high` tier (P10-04): ambient occlusion (GTAO), bloom and SMAA through three's bundled
// EffectComposer. This file is the heavy part (the composer and its shaders) and is only ever loaded with a dynamic
// import from postfx-host.ts, so `low` and `medium` never download or parse it. The decisions (which passes, how
// strong) are core/postfx.ts; this only carries them out.
//
//   RenderPass ──▶ GTAO ──▶ Bloom ──▶ OutputPass ──▶ SMAA ──▶ canvas
//   scene, linear   AO from the   adds glow      tone mapping +     anti-aliasing on the
//   HDR, with a     scene's own   above a        sRGB, once (the    display-ready image
//   depth texture   depth         threshold      renderer's own)
//
// Tone mapping and the sRGB conversion happen exactly once, in OutputPass, with the renderer's own tone mapping and the
// hour's exposure (it reads `renderer.toneMapping` and `toneMappingExposure` every frame). Everything before it draws
// into half-float targets, where three applies neither.
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { bloomThreshold, type PostfxPlan } from '../core/postfx';

/**
 * GTAO that reads the depth the scene pass already wrote, instead of drawing the whole scene a second time for a
 * G-buffer (the default). Its normals come from that depth, which is plenty for an AO term, and the whole office is
 * not drawn twice: that would double the draw calls on the one tier that already costs the most.
 */
class SharedDepthGTAO extends GTAOPass {
  override render(renderer: THREE.WebGLRenderer, writeBuffer: THREE.WebGLRenderTarget, readBuffer: THREE.WebGLRenderTarget, deltaTime: number, maskActive: boolean): void {
    // the scene pass drew into `readBuffer`, which is a different one of the composer's two targets from frame to frame
    const depth = readBuffer.depthTexture;
    if (depth) {
      this.gtaoMaterial.uniforms.tDepth!.value = depth;
      this.pdMaterial.uniforms.tDepth!.value = depth;
    }
    super.render(renderer, writeBuffer, readBuffer, deltaTime, maskActive);
  }
}

/** World units are metres. Tuned on the golden shots: contact shading under desks and along walls, no halos. */
const AO = { radius: 0.55, distanceExponent: 1.4, thickness: 1.2, distanceFallOff: 1, scale: 1.15, samples: 16 };
/** The denoise radius is in pixels: 16 smooths the floor's grain that 8 leaves at 1x. */
const AO_DENOISE_RADIUS = 16;
const AO_INTENSITY = 0.85;
const BLOOM_RADIUS = 0.5;

export class PostfxChain {
  private readonly composer: EffectComposer;
  private readonly ao: SharedDepthGTAO;
  private readonly bloom: UnrealBloomPass;
  private readonly smaa: SMAAPass;
  private readonly output: OutputPass;

  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.Camera,
    width: number,
    height: number,
    pixelRatio: number,
  ) {
    const w = Math.max(1, Math.round(width * pixelRatio));
    const h = Math.max(1, Math.round(height * pixelRatio));
    // the scene's own depth is kept in the target, so ambient occlusion needs no second pass over the scene
    const target = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthTexture: new THREE.DepthTexture(w, h) });
    target.texture.name = 'postfx.rt1';
    this.composer = new EffectComposer(renderer, target);
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(width, height);

    this.composer.addPass(new RenderPass(scene, camera));
    this.ao = new SharedDepthGTAO(scene, camera, w, h);
    this.ao.setGBuffer(this.composer.renderTarget2.depthTexture!);
    this.ao.updateGtaoMaterial({ radius: AO.radius, distanceExponent: AO.distanceExponent, thickness: AO.thickness, distanceFallOff: AO.distanceFallOff, scale: AO.scale, samples: AO.samples });
    this.ao.updatePdMaterial({ radius: AO_DENOISE_RADIUS });
    this.ao.blendIntensity = AO_INTENSITY;
    this.composer.addPass(this.ao);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(w, h), 0.2, BLOOM_RADIUS, 1);
    this.composer.addPass(this.bloom);
    this.output = new OutputPass();
    this.composer.addPass(this.output);
    this.smaa = new SMAAPass();
    this.composer.addPass(this.smaa);
  }

  /** Turns passes on or off and sets the bloom strength; the cheap part of a theme switch. */
  apply(plan: PostfxPlan): void {
    this.ao.enabled = plan.ao;
    this.bloom.enabled = plan.bloom > 0;
    this.bloom.strength = plan.bloom;
    this.smaa.enabled = plan.smaa;
  }

  /** Fits every target to the canvas (CSS size and the capped pixel ratio the renderer uses). */
  setSize(width: number, height: number, pixelRatio: number): void {
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(width, height);
  }

  /** Draws one frame to the canvas. `night` (0..1) lowers the bloom threshold a little after dark. */
  render(night: number): void {
    this.bloom.threshold = bloomThreshold(this.renderer.toneMappingExposure, night);
    this.composer.render();
  }

  dispose(): void {
    this.composer.dispose();
    this.ao.dispose();
    this.bloom.dispose();
    this.output.dispose();
    this.smaa.dispose();
  }
}
