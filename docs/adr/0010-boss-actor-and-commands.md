# ADR 0010: The Boss is a sim actor outside `sim.chars`, steered by commands

- **Status:** accepted
- **Date:** 2026-12-09
- **Spec:** [virtual world v2 design](../superpowers/specs/2026-12-09-virtual-world-v2-design.md), §1 and R1, R4, R8,
  R13; acceptance criteria AC1, AC3, AC8, AC9, AC10
- **See also:** [ADR 0012](0012-visitors-non-goals.md) (the seams a later visitor would use)

## Context

v2 puts the owner in the office as a character, the Boss, who sits in a corner office and walks to an agent after the
owner has acted on its request. The hard part is not drawing it. It is that every agent loop in the sim (the
snapshot's agents, the busy tiles and lights, the spot and machine owners, the elevators, social life, picking,
screens and sound cues) was written for "everything that moves is an agent". A Boss that joined `sim.chars` would be
counted, listed, picked, given a desk, queued for the elevator and sent to the coffee machine like an agent, and its
errands would change what the agents do. The office must stay a truthful view of the agents: the Boss is decoration with
behavior, never data.

## Decision

1. **The Boss is a `Character` held by `sim.boss`, outside `sim.chars`** (`core/boss/boss.ts`). Code that iterates the
   agents never sees it. The few places that draw or label characters go through `sim.drawables()`, which yields the
   agents and then the Boss, and tell it apart by `BOSS_ID` (`'boss:owner'`; agent ids start with their provider).
   Picking reads `sim.chars` only, so a click on the Boss selects nothing and opens no drawer.
2. **Its `AgentInfo` never leaves the client.** `Character` needs one; no snapshot, list, count, widget or API route
   ever carries it (AC3). `ownerId` in `profile.json` is a random UUID, and only a hash of it (`seedOf`) reaches the sim.
3. **It reserves nothing the agents use.** The boss desk's chair is the only `'boss'` spot, so the Boss owns it by
   construction and reserves no spot. Its walks run through the same step types, `runStep` on `boss.ch`. The honesty
   test below compares the spot owners, the machines in use and the elevators, because those are the shared things a
   walking Boss could disturb.
4. **The player steers it only through `PlayerCommand`** (`core/boss/commands.ts`): `go`, `visit`, `return` and
   `walk-mode`, applied by one pure `dispatch(sim, cmd)`. A command is refused (false, nothing changes) or queues steps
   on `boss.ch.queue`. It reads the agents and never writes to them. The director's errands are built from the same
   pieces (`queueErrand`). Who has the Boss, the director or the player, is the `Arbiter` (`core/boss/arbiter.ts`):
   `G` enters walk mode, Esc or 60 s without input hands it back (AC8).
5. **The director is trimmed and only reacts to confirmed facts** (`core/boss/director.ts`, pure, with the clock and the
   random stream passed in). Its triggers:
   - **An owner action the server accepted**: an approval, a denial, an answer or a message that came back with an HTTP
     2xx, pushed by the UI after the response (`ui/owner-actions.ts`). A refused action queues nothing (AC10). An action
     older than 2 minutes is dropped, and the queue keeps at most 8, so a hidden tab never replays a backlog.
   - **A waiting agent**: a neutral check-in (a walk past, no verdict), the same agent at most every 4 minutes.
   - **A long quiet spell**: coffee, after about 10 minutes without an errand.
   - **The owner leaving or coming back** (`core/boss/presence.ts`: a hidden tab, or 5 minutes without input): the Boss
     fades away at its desk and shows again.
   There is deliberately no input for "an agent went idle then working" or `turn.start`: the office never claims that
   the owner prompted anything (AC9).
6. **The cap**: at most **6 visits and coffee errands in any rolling 60-minute window**, and at least 90 seconds
   between two. Away, back and return are not counted. The rolling window is checked by a 24-simulated-hour replay of
   waiting agents (`director.test.ts`, AC9).

## Honesty guarantees and their tests

- **The agents behave the same with and without the Boss** (AC1): `core/boss/honesty.test.ts` runs the seeded demo
  office (the server's reducer, driven by the demo simulator) for 2 simulated hours through two sims, one with the Boss,
  and compares at every 100 ms step each agent's status, mode, home spot, spot, pose, held item, position, target,
  step and queue. It also compares the shared things a walking Boss could disturb: who owns each spot, which machines
  are in use, the elevators, and the number of characters. It runs cold (the Boss on from the start) and warm (turned on
  mid-run), and again with the director visiting every waiting agent, `PlayerCommand`s flowing, walk mode toggled and
  the owner stepping away for ten minutes in every hour.
- **The Boss is drawn, never counted** (AC3): the Boss is absent from the sidebar, the HUD counts, the widget, the API
  and the snapshot; `honesty.test.ts` ("the Boss is never an agent") checks it, and the soak (below) checks it every frame.
- **The director's rules are pure and tested** (`director.test.ts`, `runner.test.ts`, `arbiter.test.ts`,
  `owner-actions.test.ts`, `presence.test.ts`): the cap, the cooldown, the rolling window, the TTL, the neutral check-in.
- **Eight simulated hours with the Boss on** (`npm run soak -- --hours 8`, [docs/perf.md](../perf.md)): the heap grows by
  0.1 MB after warm-up, the Boss's tick costs about 0.01 ms per frame, and `BOSS_ID` is in `sim.chars`, the snapshot's
  agents or the boss spot's owner in 0 of 864,003 frames. `server/test/soak.test.ts` repeats this for 2 hours in CI.

## Consequences

- A new feature that iterates `sim.chars` is automatically Boss-free. A feature that should include the Boss (a label, a
  shadow, a pose) must say so by going through `drawables()`.
- The Boss is client-only state: two browsers show two Bosses, each reacting to its own owner actions. Nothing is
  shared, and there is no server record of what the owner approved.
- The director's cap and triggers are numbers in `DEFAULT_DIRECTOR_OPTS`, not settings. A busier or quieter Boss is a
  code change.
- A second kind of actor (a visitor, [ADR 0012](0012-visitors-non-goals.md)) would be another field next to
  `sim.boss`, with its own honesty test copied from this one.
- The Boss was male-looking when this was written (its look had no body field; P10-35 added `look.body`, `m` or `f`, and a
  profile without it reads as `m`). It has no blink or stride matching yet.
