# Agent Office v2: progress log

Running log for the v2 re-slice of Phase 10. Each session appends a dated entry: what was done, what's next, and what
needs the owner. Plan: [design](../superpowers/specs/2026-12-09-virtual-world-v2-design.md) ·
[overview](../overview/2026-12-09-virtual-world-v2-overview.md) · [TASKS.md](../../TASKS.md) Phase 10.

Branch: `phase-10` (from `assets/human-characters`, which holds all earlier Phase 10 work). PR to `main` at the end of
the phase.

## Needs the owner (batched)

- [ ] Slice 1: run `/?humans=1&stats=1` on your GPU and note the fps (30 sessions; compare with `/?stats=1`, the robot) in `docs/spikes/humans.md`.
- [ ] Slice 2: judge the golden shots, round 1 of 2.
- [ ] Look at the Boss's corner: [shots/p10-22-boss-corner-1330.png](shots/p10-22-boss-corner-1330.png),
  [shots/p10-23-boss-seated.png](shots/p10-23-boss-seated.png) (the "Boss" tag in the reception). In `npm run demo`,
  Settings → "Show the Boss" turns it off.

## Log

### 2026-12-09 04:40

- Decisions recorded ("all recommended") in the overview.
- Design written: `docs/superpowers/specs/2026-12-09-virtual-world-v2-design.md`.
- TASKS.md Phase 10 re-sliced: P10-21..25 added; P10-08, 13, 14, 17 amended; P10-04 and P10-10 moved after v0.2.
- Auto-resume scheduled in the Claude session (07:25, then 02/07/12/17/22:25). Session-only: it stops if the Claude
  window is closed.
- **Next:** `/team-review` of the design, then `writing-plans`, then P10-21.

### 2026-12-09 07:40 (auto-resume)

- Design review (lean: Engineer, QA, UI/UX at Light) done and applied as "Review changes" R1–R13 in the design, plus
  QA's acceptance criteria AC1–AC10. Key changes: the Boss lives outside `sim.chars`; walk mode is `G` (B = bubbles);
  one input router with Esc closing one layer per press; P10-24 split (router = new P10-26).
- `assets-incoming/README.md` fixed (the pack is `.gltf` + `.bin` + PNG); raw packs are git-ignored (127 MB), only the
  license text is tracked.
- Wave 1 plan: `docs/superpowers/plans/2026-12-09-v2-wave-1.md` (P10-21, P10-22, P10-23, P10-01). Plan review gate
  skipped (lean mode).
- **Next:** build wave 1 with senior-engineer agents (Tasks 1→2→3 in one agent; Task 4, the human spike, in parallel).

### 2026-12-09 08:10

- **P10-21 done** (`5d7500e`): local asset sources with pinned SHA-256 for the Quaternius pack
  (`scripts/assets/sources.ts`, `fetch.ts` `verifyLocal`). The pack itself has two broken texture references (normal
  maps), handled in the spike.
- **P10-22 done** (`9d4901f`): a boss corner in the reception (boss desk + high-backed chair in the theme's accent,
  replacing two armchairs), the Boss's label can never push a "needs you" bubble out, seeded spot draws. Finding: status
  markers are DOM labels, so 3D geometry can't hide them (`docs/spikes/boss-occlusion.md`).
- **P10-23 done** (`760df90`): a static Boss at the desk, held outside the agent list; honesty test (2 simulated
  hours, every agent identical with and without the Boss, incl. a warm start); clicking the Boss selects nothing;
  Settings → "Show the Boss". 725 tests pass; golden shots 162/161/112/73.
- Known: the Boss still wears a grey chest badge (cosmetic; P10-13). Two slow unrelated tests timed out once under
  heavy CPU load, then passed; watch CI.
- **In progress:** P10-01 human spike on branch `feat/p10-01-human-spike`.
- **Next:** merge the spike, then wave 2 plan (P10-02 art direction tokens; P10-12/13 profile + Boss look; P10-07..09
  humans if the spike passes).
