// The tile marker (P10-17): a small ring on the floor where the player's click sent the Boss in walk mode. It fades out
// over 1.5 s (a still, quiet ring under reduced motion). One mesh, one draw call, drawn over the floor and under nothing.
import * as THREE from 'three';
import { reducedMotion } from '../a11y';
import { TILE_M } from './units';

/** How long the ring stays. */
export const MARKER_MS = 1500;

/** The ring's opacity and scale `age` ms after it was placed; opacity 0 means gone. Pure, for tests. */
export function markerLook(age: number, reduced: boolean): { opacity: number; scale: number } {
  if (age < 0 || age >= MARKER_MS) return { opacity: 0, scale: 1 };
  const k = age / MARKER_MS;
  return { opacity: 0.9 * (1 - k * k), scale: reduced ? 1 : 0.6 + 0.4 * Math.min(1, age / 220) };
}

export class TileMarker {
  readonly mesh: THREE.Mesh;
  private readonly material: THREE.MeshBasicMaterial;
  private shownAt = -Infinity;

  constructor() {
    const geo = new THREE.RingGeometry(TILE_M * 0.34, TILE_M * 0.5, 32);
    geo.rotateX(-Math.PI / 2);
    // the warm amber of the "accent" family (never the reserved "needs you" magenta)
    this.material = new THREE.MeshBasicMaterial({ color: 0xf09a1a, transparent: true, opacity: 0, depthWrite: false, toneMapped: false });
    this.mesh = new THREE.Mesh(geo, this.material);
    this.mesh.visible = false;
    this.mesh.renderOrder = 5;
  }

  /** Puts the ring on tile (tx, ty). */
  show(tx: number, ty: number, now: number): void {
    this.mesh.position.set((tx + 0.5) * TILE_M, 0.03, (ty + 0.5) * TILE_M);
    this.shownAt = now;
    this.update(now);
  }

  update(now: number): void {
    const { opacity, scale } = markerLook(now - this.shownAt, reducedMotion());
    this.mesh.visible = opacity > 0;
    if (!this.mesh.visible) return;
    this.material.opacity = opacity;
    this.mesh.scale.setScalar(scale);
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}
