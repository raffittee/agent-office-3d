# Performance (P3-06)

Budget (CLAUDE.md): **60 fps at 1080p on an integrated GPU with 30 agents and 15 rooms, under 300 draw calls.**

## How to measure

- On a real machine: `npm run build && npm start`, then open
  `http://127.0.0.1:4848/?mock=1&sessions=30&stats=1`. The top bar shows fps, JavaScript ms per frame, draw calls and
  agents. Settings → Characters switches robots ↔ simple shapes.
- In code: `agentOffice.world.stats()` in the browser console returns
  `{ fps, cpuMs, phases: { sim, sync, render, labels }, calls, triangles, agents, rooms }`.
- In CI: `npm run shot -- --sessions 30` records the same stats in `artifacts/shot.json`. It fails above 300 draw calls.

## Results (2026-10-25, cloud container, headless Chromium with SwiftShader)

The cloud container has no GPU. SwiftShader rasterizes on the CPU, using every core, so:

- **draw calls and triangles are exact**;
- `render` measures software rasterization, not the cost on a GPU;
- JavaScript timings are inflated by the rasterizer competing for CPU (treat them as upper bounds).

1920×1080, `?mock=1&seed=7&sessions=30` (38 agents with subagents, 6 project rooms), after 12 s:

| Characters | Draw calls | Triangles | sim | scene sync | render (software) | labels | JS per frame |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Robots (rigged) | 72 | 135k | 0.8 ms | 5.0 ms | 13.0 ms | 0.5 ms | 20 ms |
| Simple shapes | 39 | 41k | 0.4 ms | 1.6 ms | 3.3 ms | 0.7 ms | 7 ms |

Inside the robots' 5 ms of scene sync, timed separately per frame:

| Part | ms |
| --- | ---: |
| 38 animation mixers | 0.66 |
| Procedural pose layers | 0.19 |
| One world-matrix update for the whole scene | 1.17 |
| Building and screens sync | 0.25 |

## What the pass changed

- **Draw calls stay flat as agents are added.**
  - One merged mesh per area (solid, glass, glow).
  - One draw call per robot: the pipeline merges each model to one mesh and one material.
  - Instanced shadows, badges, lanyards, held items and capsule parts.
  - One instanced mesh for all desk screens, from a shared 512×512 canvas atlas (texture atlas).
- **Off-screen robots** aren't drawn (manual frustum culling with a margin), and their animation runs at a quarter of
  the rate.
- **One world-matrix update per frame:** the loop updates matrices once, then places attachments from the bones, and
  `render()` doesn't update them again (`scene.matrixWorldAutoUpdate = false`).
- **Pose layers** compose parent rotations from local quaternions instead of asking for world matrices (which
  recomputed every ancestor on each call). Attachments read bone positions from the fresh matrices.
- Hot paths reuse temporary vectors and matrices instead of allocating each frame.
- Rendering stops while the tab is hidden.

## Against the budget

- **Draw calls:** 72 for 38 agents and 6 rooms. 15 rooms add about 9 per room (merged area, plus instanced screens
  shared by all), about 160 in total: **within 300**.
- **Frame rate:** not measurable here. The Phase 0 renderer spike measured ~11–14 ms of GPU time for a 15-room office
  on an Intel UHD (ADR 0003). The asset spike measured 30 animated characters at ~13 ms with 2 draw calls each; ours
  use 1. **Check on the target machine** with `?stats=1`. If it falls short, the next levers are the quality tiers in
  ADR 0003 (MSAA off, DPR 1) and lowering the update rate of small on-screen robots.

## Soak (P8-02, 2026-10-25)

### 8 hours through the reducer and the sim

`npm run soak -- --hours 8` replays a busy demo office (20 sessions with subagents, jobs and errors) through the
server's reducer and the client's simulation in real-time 100 ms frames. It reports the heap, the agent and
character counts and the update time each simulated hour. The run took 17 s of wall time.

| | Hour 1 | Hour 8 | Worst |
| --- | --- | --- | --- |
| Heap after GC | 23.7 MB | 23.8 MB | +0.1 MB over the run |
| Agents / characters | 25 / 28 | 9 / 9 | peak 54 agents |
| Sim + reducer per frame, p99 | 0.076 ms | 0.047 ms | 0.076 ms |

CI runs two checks:

- `server/test/soak.test.ts` runs 2 simulated hours of the same loop. It fails if the feed outgrows its cap,
  characters outnumber agents by more than 40, or p99 goes over 4 ms.
- `client/src/core/sim/churn.test.ts` runs the high-churn case below for 20 minutes. It fails if more than 10
  characters have no agent.

### The browser at high churn

The office ran in headless Chromium with `?mock=1&speed=50&sessions=15` for 12 minutes, about 10 hours of demo time
compressed:

| | Before the fix | After the fix |
| --- | --- | --- |
| Characters | 20 → 322 by minute 12, still growing | 9–21 throughout (9 at minute 12) |
| JS heap | 8.9 → 33.7 MB, still growing | 13.0–14.5 MB from minute 1 on |
| Page errors | none | none |

**The bug.** Arrivals take turns in the two elevators, 520 ms apart. At 50× speed they come faster than that, so the
queue grew to almost a minute. A character whose agent left (or whose subagent finished) while it was still waiting,
unseen, for its turn was never cleaned up. It waited out the whole queue first.

**The fix** (`client/src/core/sim/sim.ts`, `stepElevOut`). A character that hasn't appeared yet and no longer needs
to come in is removed at once. A unit test covers it. At normal speed the queue rarely holds more than a few people,
so this was mostly invisible, but a burst of short subagents could trigger it.

Frame timing in software rendering (SwiftShader) is meaningless here, so the 60 fps check stays on the target machine
(`?stats=1`).

## Sun shadows (P10-03)

The sun's shadow map is one extra pass over the casters (the merged room meshes, the furniture and the characters).
`?quality=` picks the tier: `low` has no shadow pass, `medium` a 2048 px map refreshed every second frame, `high` a
4096 px map refreshed every frame. Measured with `look.mjs`-style screenshots (12 sessions, 6 rooms, 13:30) and
`npm run shot` (30 sessions):

| Tier | Draw calls (12 sessions) | Triangles | Software render time |
| --- | --- | --- | --- |
| low (no shadows) | 35 | 40 k | 4.5 ms |
| medium | 54 | 79 k | 78 ms |
| high | 54 | 79 k | 144 ms |

`npm run shot` at 30 sessions on medium: 70 draw calls, 124 k triangles, well under the 300 budget. The shadow pass
adds about 19 draw calls and doubles the triangles. The times come from SwiftShader and say nothing about a GPU; check
the frame rate with `?stats=1` on the target machine.

## v2 (P10-18, 2026-12-09): people, the Boss, the HUD

> **Measured with software WebGL (SwiftShader, forced by `scripts/shot.mjs`) on the development PC. The owner's GPU
> numbers are pending: open `/?stats=1` (add `&robots=1` to compare with the robot).** Draw calls and triangles are
> exact. `cpuMs` and the phase times include the software rasterizer, so they are for comparison between rows only and
> say nothing about a GPU. (`fps` was 0–2 here for the same reason.)

### Draw calls and triangles per tier

`npm run build`, then `npm run shot -- --sessions 30 [--query robots=1 | quality=<tier>]`: 1600×900, the modern theme, at the
page's own hour (about 15:00, so daytime), 6 rooms (the demo has six projects). The demo's timing varies, so the agent
count is 33–36 from one run to the next.

| Run | Agents | Draw calls | Triangles | cpuMs | of it: render / scene sync / sim / labels |
| --- | ---: | ---: | ---: | ---: | --- |
| People, `medium` (the default) | 33 | 127 | 519 k | 2071 | 1773 / 286 / 3.0 / 2.9 |
| People, `high` | 36 | 127 | 519 k | 2273 | 1933 / 316 / 9.1 / 6.7 |
| People, `low` (no shadows, no sky reflections) | 36 | 83 | 277 k | 1599 | 1341 / 244 / 2.7 / 2.2 |
| Robots (`?robots=1`), `medium` | 36 | 127 | 331 k | 2516 | 2186 / 315 / 3.0 / 3.0 |

- **Budget: under 300 draw calls: met.** 127 for 33–36 agents in 6 rooms. `high` draws the same geometry as `medium`;
  it only uses a bigger shadow map, refreshed every frame, so its cost is GPU time that this run cannot show.
- **Rooms.** The demo can't open 15 rooms. From the 2-room golden run (63 calls, 9 agents) and the 6-room run, a
  room costs about 10 draw calls and a person 1. So 30 agents in 15 rooms come to about 130 + 9 × 10 = **~220 calls
  (estimate)**, still under 300.
- **People cost triangles, not draw calls.** Each person is one draw call like the robot, but about 6 k triangles
  against 3.2 k, and the shadow pass draws them again: 519 k against 331 k in total. On an integrated GPU the
  triangle count is the number to watch (a lower-detail model for characters far from the camera would be the first
  lever; it isn't built).
- The Phase 3 table above (72 calls, 135 k triangles for robots) predates the shadow pass (P10-03: +~19 calls and
  about twice the triangles) and the other v2 additions, so the rows aren't comparable.

### Golden shots

`npm run shot -- --golden` (the office at four hours, panels hidden, mean brightness of the building; the floors are
140, 140, 90 and 55):

| 08:00 | 13:30 | 18:30 | 22:30 |
| ---: | ---: | ---: | ---: |
| 162 | 161 | 112 | 73 |

All four hold, and they are the same as before the Boss, the HUD and the privacy settings. The 13:30 shot is the
README's hero (`docs/images/office.png`).

### Soak with the Boss on

`node --expose-gc --import tsx scripts/soak.ts --hours 8` (`npm run soak -- --hours 8`): the seeded demo (15 sessions,
peak 39 agents) through the server's reducer and the client's sim, **with the Boss on** (the default; `--no-boss`
turns it off). Every frame also runs `sim.tickBoss`: the director's errands, the owner away for the last 10 minutes of
every hour (the Boss fades out and back), and an approved action for each waiting agent every 2 minutes. 864,003
frames in 34 s. This is the sim and the reducer only (no WebGL), so it is a real number, not a software one.

| Hour | Heap after GC | Agents / rooms / characters | Sim update p99 | Sim + Boss tick p99 | Boss in per-agent state |
| ---: | ---: | --- | ---: | ---: | ---: |
| 1 | 13.1 MB | 14 / 6 / 14 | 0.110 ms | 0.127 ms | 0 |
| 2 | 13.6 MB | 15 / 6 / 15 | 0.081 ms | 0.090 ms | 0 |
| 3 | 13.7 MB | 13 / 6 / 13 | 0.061 ms | 0.065 ms | 0 |
| 4 | 13.6 MB | 12 / 6 / 14 | 0.077 ms | 0.085 ms | 0 |
| 5 | 13.7 MB | 12 / 6 / 13 | 0.095 ms | 0.105 ms | 0 |
| 6 | 13.9 MB | 16 / 6 / 16 | 0.076 ms | 0.083 ms | 0 |
| 7 | 13.9 MB | 23 / 6 / 24 | 0.071 ms | 0.077 ms | 0 |
| 8 | 13.7 MB | 10 / 4 / 10 | 0.097 ms | 0.108 ms | 0 |

- **Heap growth after warm-up: +0.1 MB** (13.6 → 13.7). The same run with `--no-boss` also grows 0.1 MB (13.3 → 13.4),
  so the Boss adds none.
- **The Boss's tick costs about 0.01 ms per frame** (p99 0.127 ms against 0.110 ms at worst), a tenth of a percent of a
  16 ms frame.
- **The Boss never gets into the per-agent state.** Every frame the soak checks that `BOSS_ID` isn't in `sim.chars`
  and that the boss spot has no owner, and every hour that the snapshot's agents don't contain it: 0 in 864,003 frames.
  The soak fails (exit code 1) on any. `server/test/soak.test.ts` runs the same check for 2 simulated hours in CI, and
  that the agents, rooms and characters are the same with and without the Boss.
- The heap reading was reworked for this run (the hour's timings are dropped before the GC, and the heap is read right
  after it): the older reading counted its own timing arrays and jumped between 19 and 50 MB. The old and new numbers
  aren't comparable (13 MB now against 24 MB in P8-02: the demo has changed).

## Post-fx on `high` (P10-04, 2026-12-10)

> **Measured with software WebGL (SwiftShader, forced by `scripts/shot.mjs` and the same flags in a scratch harness),
> on a shared development PC with other jobs running. The owner's GPU numbers are pending: open
> `/?stats=1&quality=high` (compare with `&quality=medium`).** Draw calls and triangles are exact. Times include the
> software rasterizer, so they say nothing about a GPU and vary a lot between runs (the PC was busy).

The chain is `RenderPass → GTAO → Bloom → OutputPass → SMAA` ([ADR 0009](adr/0009-rendering-tiers-and-light.md)).
GTAO reads the depth the scene pass writes, so the scene is not drawn twice.

### Draw calls and triangles

`renderer.info` is reset once per frame by the host and counts every pass of the chain. 1000x560, modern theme,
13:30, `sessions=8` (2 rooms), 12–18 agents (the demo's population varies from run to run):

| Tier | Draw calls | Triangles | Render (software, one frame) |
| --- | ---: | ---: | ---: |
| `medium` | 68 | 223 k | 110 ms, 343 ms |
| `high` | 95 | 260 k | 679 ms, 920 ms |

- **+27 draw calls from the chain's full-screen passes, whatever the number of agents** (bloom's blurs, GTAO and its
  denoise, tone mapping, SMAA). 30 sessions in 6 rooms: `medium` 128 calls and 519 k triangles (the v2 figures hold),
  and `high` 171 calls with 52 agents (the demo had 62 agents in the `medium` run of the same session, 178 calls, so the
  two aren't the same population): **well under the 300 budget, and the budget is for `medium` anyway** (it is the default
  tier; `npm run shot` checks it there).
- The +37 k triangles are not the chain: `medium` refreshes its shadow map every second frame, `high` every frame, and
  the frame measured on `medium` was one without it (see "Sun shadows" above).
- **Software time**: roughly 2.5–6 times `medium` per frame at this size. A GPU does the extra full-screen passes much
  better than SwiftShader, but this is the number to measure: GTAO and bloom cost per pixel, so the first levers
  if `high` is slow are half-resolution AO, fewer bloom mips, and the pixel ratio cap (1.5 now while the chain runs).

### Bundle

`npm run build`: the main chunk grew from 269.19 kB (gzip 96.47) to 272.96 kB (gzip 97.92) and the shared `models` chunk from 778.47 kB (gzip 209.86) to 781.87 kB (gzip 210.94): +7.2 kB (+2.5 kB gzip) in all, the host, the pure plan
and the sky compensation. The chain itself is a separate chunk, `postfx-*.js`, **111.51 kB (gzip 51.07)**, fetched
only when the `high` tier is picked, so `low` and `medium` load what they did, plus those 7 kB.

### Golden shots on `high`

`npm run shot -- --golden --query quality=high` (1600x900, panels hidden, mean brightness of the building; floors in
`GOLDEN_BY_THEME`). All 20 hold. Next to the `medium` means measured on the same PC (modern: 163, 163, 114, 75 at the four
hours; the other themes from the P10-10 refresh in `scripts/shot.mjs`):

| Theme | 08:00 | 13:30 | 18:30 | 22:30 |
| --- | ---: | ---: | ---: | ---: |
| modern | 166 | 162 | 112 | 78 |
| cabin | 165 | 162 | 106 | 69 |
| industrial | 147 | 146 | 100 | 67 |
| startup | 175 | 171 | 114 | 73 |
| traditional | 166 | 162 | 111 | 74 |

Within about ±8 of `medium` at every hour. Without the two compensations in ADR 0009 (the sky drawn as the inverse of the tone
mapping, a gain on the lamp pools) the first `high` run read 62 at 22:30 against 75 on `medium`, and its night sky was
darker. The sky's top and middle pixels now match `medium` to within one level at 13:30 and 22:30.
Shots: `docs/progress/shots/p10-04-*.png` (`high` and `medium` at 13:30 and 22:30; an ambient-occlusion close-up:
left `medium`, middle `high` with AO off, right `high` with AO on).

### Lifecycle checks (scripted, in software WebGL)

A 700x420 page at device scale factor 3 gets a 1050x630 drawing buffer (cap 1.5), 900x500 after a resize gets 1350x750; a
theme switch to industrial moves the plan to `bloom` 0.25 and back to the default 0.2; `WEBGL_lose_context` turns the
plan off (plain frames), and after the context is restored the chain draws again at the same size; `world.destroy()` logs
no errors. The hidden-tab pause is the existing loop stop (unchanged), with `document.hidden` also in the plan.
