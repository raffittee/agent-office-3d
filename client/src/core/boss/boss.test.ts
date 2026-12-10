// The Boss's seed from the owner's profile (P10-13 part 2): a stable look per owner, without the owner id ever
// reaching the renderer or a snapshot.
import { describe, expect, it } from 'vitest';
import { DEFAULT_WORLD_OPTIONS } from '../options';
import { Sim } from '../sim/sim';
import { BOSS_DEFAULT_SEED, seedOf } from './boss';

const A = '6f1c2b9e-1d2a-4c3b-8e4f-5a6b7c8d9e0f';
const B = '0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';

describe('seedOf()', () => {
  it('is a stable unsigned 32-bit number for an owner id', () => {
    const s = seedOf(A);
    expect(s).toBe(seedOf(A));
    expect(Number.isInteger(s)).toBe(true);
    expect(s).toBeGreaterThanOrEqual(0);
    expect(s).toBeLessThan(2 ** 32);
  });

  it('differs between owners, and ignores letter case (a UUID is case-insensitive)', () => {
    expect(seedOf(A)).not.toBe(seedOf(B));
    expect(seedOf(A.toUpperCase())).toBe(seedOf(A));
  });

  it('gives the local fallback owner a seed too', () => {
    expect(Number.isInteger(seedOf('local'))).toBe(true);
  });
});

describe('sim.setBoss(on, name, seed)', () => {
  const newSim = () => new Sim({ options: () => DEFAULT_WORLD_OPTIONS, template: 'corridor' });

  it('uses the default seed until a profile gives one', () => {
    const sim = newSim();
    sim.setBoss(true);
    expect(sim.boss!.ch.info.seed).toBe(BOSS_DEFAULT_SEED);
  });

  it("takes the owner's seed, keeps the seat, and a new seed replaces the old one", () => {
    const sim = newSim();
    sim.setBoss(true, 'Rafi', seedOf(A));
    const spot = sim.spots.ofKind('boss')[0]!;
    expect(sim.boss!.ch.info).toMatchObject({ name: 'Rafi', seed: seedOf(A) });
    sim.setBoss(true, 'Rafi', seedOf(B));
    expect(sim.boss!.ch.info.seed).toBe(seedOf(B));
    expect({ x: sim.boss!.ch.x, y: sim.boss!.ch.y, pose: sim.boss!.ch.pose }).toEqual({ x: spot.x, y: spot.y, pose: 'sit' });
  });

  it('a rename alone keeps the same seed', () => {
    const sim = newSim();
    sim.setBoss(true, 'Rafi', seedOf(A));
    sim.setBoss(true, 'Boss');
    expect(sim.boss!.ch.info).toMatchObject({ name: 'Boss', seed: seedOf(A) });
  });
});
