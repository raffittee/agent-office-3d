# TASKS: Agent Office

The plan, phase by phase. [CLAUDE.md](CLAUDE.md) has the design, contracts and rules behind it.

## How to use this file

- Work the phases in order. Inside a phase, go top to bottom unless a task says it can run in parallel.
- Mark a finished task `[x]` and add a note: `— done: <what changed, where>`. Task IDs never change.
- **Size** is for one developer working with Claude: **S** is half a day or less, **M** is 1–2 days, **L** is 3–5
  days.
- **Ref** points at files in Habblaud (`C:\Users\Rafi\Documents\Code\habblaud`) to read before starting.
- **Done when** is the acceptance check. A task isn't done until `npm run typecheck && npm test` passes.

## Overview

| Phase | Goal | Exit criteria |
| --- | --- | --- |
| 0. Foundation & spikes | Repo, tooling, verified provider data, renderer and asset decisions | ADRs written, fixtures captured, open decisions closed |
| 1. Model-agnostic core | `AgentEvent` protocol, office reducer, server, Claude Code + Gemini CLI adapters | Real Claude and Gemini sessions appear live in a debug page |
| 2. 3D world MVP | Pure sim + Three.js scene with placeholder art and the main UI panels | The full agent lifecycle plays out in 3D at ≥ 50 fps |
| 3. Characters & art | Rigged characters, appearance, monitors, performance pass | ≥ 10 animated poses; performance budget met |
| 4. Theme system | Theme packs, layout templates, 4 built-in themes, authoring kit | Themes switch live; a new theme needs no code |
| 5. More providers | Codex, SDK for custom agents, usage, OTLP spike | Codex and a custom agent show up next to Claude and Gemini |
| 6. Life & atmosphere | Social life, day/night, effects, sounds, notifications | The office feels alive (subjective review) |
| 7. Interact | Approve, answer, message, read-only conversation view | Local-only actions work, with tests |
| 8. Release | Security, accessibility, docs, packaging | v0.1.0 tagged |
| 9. Distribution | Release pipeline, Windows desktop app and widget | Installer built, tested and published by the pipeline |
| 10. Look & the Boss | Lighting, day/night, reflective windows, furniture, rooms, human agents, UI polish, and the Boss (you) | Humans by default, the Boss reacts to your work, day and night easy to read, budget met at `medium` |

**Dependencies:**

- Phase 2 needs Phase 1.
- Phase 3 can start once P2-07 is done, and runs alongside Phase 4.
- Phase 5 can start once Phase 1 is done.
- Phases 6 and 7 need Phase 2.
- In Phase 10, the human character tasks (P10-07..09) need the P10-01 spike; the rest can start right away.

---

## Phase 0: Foundation & spikes

- [x] **P0-01 Name & repo** (S) — done: name stays "Agent Office" (prefix `AGENT_OFFICE_` unchanged); repo was
  cloned from GitHub (`origin`), work on branch `phase-0`; added `LICENSE`, `NOTICE.md`, `README.md`, `.gitignore`.
  - Choose the final name with the user.
  - Run `git init`.
  - Add the MIT `LICENSE`, a `NOTICE.md` with Habblaud's MIT notice, a `README.md` stub, and a `.gitignore`
    (`node_modules/`, `dist/`, `reference/`, `.env`).
  - If the name changes, rename the `AGENT_OFFICE_` env prefix in `CLAUDE.md`.
  - **Done when:** the first commit exists.
- [x] **P0-02 Tooling scaffold** (M) — done: `package.json` (no runtime deps, exact pins), `tsconfig.json` +
  `server/tsconfig.json`, `vite.config.ts`, `vitest.config.ts`, `scripts/build-server.mjs`, skeleton `server/` and
  `client/`, `test/boundaries.test.ts`, `.github/workflows/ci.yml` (Ubuntu + Windows).
  - Write `package.json` (`"type": "module"`, `engines.node >= 22.12`, exact versions pinned).
  - Write `tsconfig.json` with separate server and client configs.
  - Add a Vite config (dev middleware or proxy to the server), a Vitest config, and the scripts `dev`, `test`,
    `typecheck` and `build`.
  - Add a CI workflow that runs typecheck, test and build.
  - **Ref:** `package.json`, `tsconfig.json`, `server/tsconfig.json`, `vite.config.ts`, `vitest.config.ts`,
    `.github/workflows/ci.yml`, `scripts/build-server.mjs`.
  - **Done when:** all three checks pass in CI on the empty skeleton.
- [x] **P0-03 Reference access** (S) — done: `docs/reference.md` records the local path and commit, a porting
  checklist, and the World code that leaks into ported files (`sim/visitor.ts`, `net/world*.ts`, `types.ts`, …).
  - Confirm Habblaud is at the path above. If it isn't, clone it read-only into `reference/habblaud` at commit
    `faa1a01` (v1.0.3).
  - Write down which path is in use in `docs/reference.md`.
- [x] **P0-04 Spike: Gemini CLI data** (M) — done: `docs/providers/gemini-cli.md` (real CLI 0.65.0 driven
  offline against a stub model: headless, TUI and ACP), 10 sanitized fixtures in `test/fixtures/gemini-cli/`, probe
  tools in `docs/spikes/gemini-probe/`; CLAUDE.md's Gemini notes and hook shim rules corrected (matcher `"*"`,
  no `PreCompress`, deny only visible in the chat file, `ppid` is a shell, ~0.4 s per hook on Windows).
  - Record the installed `gemini --version`.
  - Write a throwaway logging shim that appends each raw hook's stdin to a scratch file, and register it for every
    event except `BeforeModel`, `AfterModel` and `BeforeToolSelection`.
  - Run a session that reads, edits, runs a shell command, hits a permission prompt (allow once, deny once), uses
    `/clear`, resumes, and exits.
  - Answer these in `docs/providers/gemini-cli.md`:
    - the exact payload of each event, and the order the events arrive in;
    - which event ends a "waiting" state after an allow or a deny;
    - whether `session_id` stays stable across resume and `/clear`;
    - whether there are subagents, and how they appear;
    - the format of the `chats/` files and of `transcript_path` (JSON or JSONL; where tokens and the model live);
    - the real built-in tool names;
    - whether hooks need an enable flag.
  - Commit sanitized fixtures to `test/fixtures/gemini-cli/`.
  - **Done when:** the mapping table in `CLAUDE.md` is confirmed or corrected.
- [x] **P0-05 Spike: Claude Code & Codex check** (S) — done: `docs/providers/claude-code.md` (2.1.306–2.1.309:
  registry `procStart`/`.key` files, `api-request*` records, `credential_org`, `PowerShell` tool, permission
  decisions, drive-letter case), 8 redacted fixtures in `test/fixtures/claude-code/`; `docs/providers/codex.md`
  records the deferral. No subagent transcript exists on this machine: captured in P1-09 instead.
  - Check Habblaud's notes (in `CLAUDE.md` › Provider notes) against the installed versions.
  - Capture sanitized fixtures:
    - Claude Code: a session registry JSON, transcript slices with tool calls, and a subagent with its `.meta.json`;
    - Codex: a lock file and a rollout slice. *(Moved to P5-01: Codex isn't installed here.)*
  - Write `docs/providers/claude-code.md` and `docs/providers/codex.md`.
  - **Ref:** `server/README.md`, `server/test/fixtures.ts`, `server/test/codex-fixtures.ts`.
- [x] **P0-06 Spike: 3D renderer** (M) — done: `spikes/renderer/` (page + Playwright harness) measured 17
  configurations on the Intel UHD iGPU at 1080p; `docs/spikes/renderer.md` (CPU ~1 ms, GPU fill-bound 11–14 ms,
  MSAA ~5 ms, 10–195 draw calls) and ADR 0003 (orthographic isometric, cutaway `cut`, ≤ 2 draw calls per
  character, quality tiers).
  - Build a throwaway Three.js page with:
    - 15 rooms of merged or instanced boxes;
    - walls you can cut away;
    - 30 capsule characters walking a grid with A* (copied from Habblaud);
    - name labels drawn with `CSS2DRenderer`.
  - Measure fps, draw calls and memory on this machine.
  - Compare an orthographic isometric camera with a perspective one.
  - Try three cutaway approaches: hide the walls facing the camera, cut walls to a fixed height, and fade them.
  - **Ref:** `client/src/world/path/*`, `client/src/world/camera.ts`.
  - **Done when:** `docs/spikes/renderer.md` holds the numbers, and an ADR records the camera and cutaway choice.
- [x] **P0-07 Spike: assets** (M) — done: Quaternius Universal Animation Library + Base Characters and the Kenney
  Furniture Kit (all CC0, licenses verified in the downloads); meshopt via gltf-transform 4.5.1 (character + 45
  clips 305 KB gzipped, furniture kit 193 KB); 30 animated characters ≈ 13 ms GPU, 60 over budget;
  `docs/spikes/assets.md`, ADR 0004, `ASSETS.md` started. Missing poses (type, wave, sleep, raise hand) become
  procedural pose layers. Base Characters need a manual itch.io download.
  - Pick a character source: a rigged glTF with idle, walk, run, sit, type, wave, talk, cheer and sleep, or clips
    that can be retargeted.
  - Pick furniture kits that cover the four themes.
  - Check each license (CC0 preferred) and start `ASSETS.md`.
  - Compress with `gltf-transform` and measure size and load time.
  - Phase 2 doesn't depend on this, because it uses procedural placeholders.
  - **Done when:** an ADR names the sources and the pipeline.
- [x] **P0-08 ADRs & open decisions** (S) — done: ADRs 0001 (stack), 0002 (event protocol, proposed), 0003
  (renderer and camera), 0004 (assets) plus `docs/adr/README.md`; the user's answers and the spike findings are
  recorded as D7–D14 in CLAUDE.md › Decisions; CLAUDE.md status and command table updated.
  - Write ADRs: 0001 stack, 0002 event protocol, 0003 renderer and camera, 0004 assets.
  - Ask the user to settle the open decisions listed in `CLAUDE.md`, then update its Decisions section.

**Exit:** the ADRs are merged; fixtures exist for Claude Code and Gemini CLI (Codex fixtures moved to P5-01 on
2026-10-24 because Codex isn't installed); the spike numbers are recorded; no open decisions remain.

---

## Phase 1: Model-agnostic core (server only, no 3D)

- [x] **P1-01 Protocol** (M) — done: `shared/protocol.ts` (AgentEvent with ADR 0002's job/continues/error,
  snapshot types with required `provider`), `shared/validate.ts` + `shared/agent-event.schema.json`, 10 tests;
  CLAUDE.md contract updated, ADR 0002 accepted.
  - In `shared/protocol.ts`, define: `AgentEvent`, `ProviderId`, capabilities, `OfficeSnapshot`, `AgentInfo`,
    `RoomInfo`, `FeedItem`, `Notice`, `AgentDetail`, `AgentStatus` and `ActivityKind`.
  - Add a JSON Schema and a hand-written validator for `AgentEvent` (no dependencies).
  - Include ADR 0002's changes: `job.start`/`job.end`, `session.start.continues`, `tool.error`, and slugged
    `account` ids. Then update the sketch in CLAUDE.md and mark ADR 0002 accepted.
  - **Ref:** `shared/types.ts`.
  - **Done when:** tests cover valid and invalid events.
- [x] **P1-02 Activity layer** (M) — done: `shared/activity.ts` (masking, truncate, shell parsing with a
  PowerShell mode, `describeCommand`, jobs, specials; English via `shared/i18n.ts`), tool tables in
  `shared/tools/` (claude-code incl. PowerShell, gemini-cli from P0-04, generic for custom agents); Habblaud's
  masking tests ported; every tool in both providers' fixtures maps to its expected kind.
  - In `shared/activity.ts`, port `maskSecrets`, `truncate`, `basename`, `shellWords`, `splitShell` and
    `describeCommand`.
  - Add one tool table per provider: `claude-code` from Habblaud's `describeTool`; `gemini-cli` from P0-04.
  - **Ref:** `shared/activity.ts`, `shared/activity.test.ts`.
  - **Done when:** the ported masking tests pass, and each provider's fixture tools map to the expected kinds.
- [x] **P1-03 Office reducer** (L) — done: `server/model/office.ts` is a reducer (`apply(AgentEvent)`) keeping
  Habblaud's rules (grace periods, synthesized Done/Needs-you/shell bubbles, notice dedupe, quiet boot), plus
  `/clear` continuity via `continues`, jobs (`job.*` → `shell`), denials, liveness targets and `markOffline`;
  22 tests cover every status transition.
  - `server/model/office.ts`: `apply(event)` updates the agent and room records.
  - Implement the status machine from `CLAUDE.md`, including the offline and done grace periods, plus `shell`
    while `job.*` events leave a background job open (ADR 0002). Duplicate `session.end` events must be harmless.
  - Tie subagents to their parent.
  - Keep activity history: the last 8 in the snapshot, the last 200 in the detail.
  - Produce the feed and notices ("needs you", "finished").
  - Add `rev` and `commit()`.
  - **Ref:** `server/model/office.ts`, `server/model/model.test.ts`.
  - **Done when:** there's a test for every status transition.
- [x] **P1-04 Rooms & names** (M) — done (before P1-03, which needs it): `server/model/rooms.ts` (slots,
  display names, case-insensitive Windows keys), `room-aliases.ts`, `names.ts` (persisted per session),
  `shared/names.ts` (120 international names), `shared/hash.ts`, `server/log.ts`; ported tests.
  - Key rooms by normalized `cwd`, with stable slots and a cooldown before a slot is reused.
  - Disambiguate display names, and support room aliases.
  - Give agents names from an international list, persisted in the data dir.
  - **Ref:** `server/model/rooms.ts`, `room-aliases.ts`, `names.ts`, `shared/names.ts`.
- [x] **P1-05 HTTP + SSE** (M) — done: `server/http/{guard,sse,static,app}.ts` (ported), `server/config.ts`
  (AGENT_OFFICE_* env), `server/index.ts` wiring (office tick, hub, guard, static or Vite); guard, route, SSE and
  static-cache tests ported; built server smoke-tested.
  - A `node:http` app with the edge guard.
  - An SSE hub: a snapshot on connect, then `feed` and `notice` events, with a ping every 15 s.
  - Routes: `GET /api/snapshot`, `/api/agents/:id`, `/api/health`.
  - Static files with cache rules; configuration from env.
  - **Ref:** `server/http/{guard,sse,app,static}.ts`, `server/config.ts`, `server/index.ts`,
    `server/http/http.test.ts`.
  - **Done when:** the guard tests (Host, Origin, Content-Type) are ported and pass.
- [x] **P1-06 Ingest endpoints** (M) — done: `server/ingest/ingest.ts` (`POST /api/events` for `custom:*`
  providers, batches of ≤ 100, all-or-nothing; `POST /api/hooks/:provider` through the adapter's `onHook`;
  local-only, rate-limited per source) and `server/ingest/mask.ts` (deep masking and truncation on entry);
  12 tests incl. bad Host, Origin, Content-Type, schema and oversized bodies.
  - `POST /api/events` for custom agents and `POST /api/hooks/:provider` for the shims.
  - Both are local-only, JSON-only, capped at 256 KB per body, rate-limited per source, validated, and masked on
    entry.
  - **Done when:** tests reject a bad Host, a bad Origin, a bad schema and an oversized body.
- [x] **P1-07 Adapter framework & liveness** (M) — done: `server/adapters/adapter.ts` (`ProviderAdapter`,
  `AdapterSet`: ordered start with failure isolation, counted boots, validated+masked `emit`, sources, provider
  meta, hook routing; liveness every 2 s via the adapter, a PID probe or a 2-min heartbeat timeout); wired into
  `server/index.ts`; ported tests.
  - Write the `ProviderAdapter` interface and an `AdapterSet` (start, stop, sources, health).
  - Liveness: check the PID with `process.kill(pid, 0)`, and fall back to a heartbeat timeout.
  - Wrap each adapter's boot in `beginBoot` / `endBoot` pairs.
  - **Ref:** `server/sources/source.ts`.
- [x] **P1-08 Hook shim kit & installer** (M) — done: `hooks/shim.mjs` (stdin with timeout and cap, port from
  `~/.agent-office/hooks.json` or env, 8 KB/200 KB trimming, 1.5 s POST to 127.0.0.1 only, always exit 0, agent
  PID through shell wrappers) and `scripts/hooks-install.ts` (`--provider`, install/uninstall/status, backup,
  idempotent merge, profiles, version check from package.json); `npm run hooks:*`; tests run the shim as a real
  process and the installer in a fake HOME.
  - Shared shim logic in `hooks/`: read stdin with a timeout and a size cap, look up the config, truncate, POST with
    a timeout, and always exit 0.
  - Resolve the agent PID: `process.ppid`, or its parent when the parent is a shell wrapper (see CLAUDE.md › Hook
    shim rules). Only on session start; cache nothing on disk.
  - `scripts/hooks-install.ts` with `--provider` and `install` / `uninstall` / `status`: back up first, merge
    idempotently.
  - **Ref:** `mod/habblaud-codex/hook.mjs`, `scripts/hooks-install.ts`, `scripts/codex-install.ts`,
    `server/test/hooks-install.test.ts`, `server/test/codex-hook.test.ts`.
  - **Done when:** tests run the shim as a real process against a test server, and the installer against a fake
    HOME.
- [x] **P1-09 Claude Code adapter** (L) — done: `server/adapters/claude-code/` (registry with a `procStart` check,
  transcript parser emitting AgentEvent fragments, shells → `job.*`, subagents incl. the new `finished` meta flag) and
  `server/adapters/accounts.ts`; a real subagent captured into `test/fixtures/claude-code/subagent/`; 66 tests incl.
  fixture replays; the live session shows up in `/api/snapshot`.
  - Port the session registry, watcher, tail, transcript parser, subagents and shells into
    `server/adapters/claude-code/`, emitting `AgentEvent`s.
  - Keep Habblaud's boot behavior: read the last ~1 MB of each transcript, then the rest in the background.
  - Apply P0-05: liveness by (pid, `procStart`); skip `api-request*` records and `credential_org`; map
    `PowerShell` like `Bash`; read `permissionDecision`; match `cwd` case-insensitively on Windows.
  - Before porting `subagents.ts`, capture a real subagent transcript and its `.meta.json` into
    `test/fixtures/claude-code/` (none existed in P0-05).
  - **Ref:** `server/sources/{registry,watcher,tail,transcript,subagents,shells}.ts` and their tests.
  - **Done when:** the fixture tests pass, and a real session appears.
- [x] **P1-10 Gemini CLI adapter** (L) — done: `hooks/gemini-cli.mjs` (slims payloads in the shim) and
  `server/adapters/gemini-cli/` (hooks → events, FIFO tool pairing, chat-file tailing for denials/cancels, tokens,
  light-profile tools and subagents matched by `invoke_agent.agentId`, background PIDs probed as jobs, `/clear`
  pairing); every P0-04 capture replays into the expected statuses through the real shim transform, and the live
  shim → server path was checked. **Real Gemini session still to check:** needs Gemini ≥ 0.65 and a sign-in.
  - Write `hooks/gemini-cli.mjs` and an installer that targets `~/.gemini/settings.json` (or
    `$GEMINI_CLI_HOME/.gemini/settings.json`), using matcher `"*"` for every event. The installer checks
    `gemini --version` ≥ 0.65.0 and warns otherwise.
  - Two hook profiles (`--profile`): `full` (`SessionStart`, `SessionEnd`, `BeforeAgent`, `AfterAgent`,
    `Notification`, `BeforeTool`, `AfterTool`) and `light` (without the two tool events; tool activity comes from the
    chat file). Default `light` on Windows, `full` elsewhere. Never register `PreCompress`.
  - The shim strips `tool_response` down to `ok`, error type, exit code and background PID, and
    `Notification.details` down to `type`, `title`, `fileName` and `command`.
  - Implement the event mapping from `CLAUDE.md`, as corrected by P0-04.
  - **Tail `transcript_path` (required):** denials and cancels (the only signal after a deny), model and tokens, and
    subagent files.
  - Liveness comes from the `pid` (the agent, resolved by the shim through the shell wrapper).
  - **Done when:** P0-04's fixtures replay into the expected status sequence (including allow, deny, cancel,
    `/clear` and resume), and a real Gemini session appears.
- [x] **P1-11 Demo simulator** (M) — done: `shared/demo/simulator.ts` (ported, pure, seeded; mixes `claude-code`,
  `gemini-cli`, `codex` and `custom:demo` with each provider's own tool names), `server/adapters/demo.ts` (runs it
  beside the real adapters on `AGENT_OFFICE_DEMO=1` / `--demo` / `npm run demo`, adds badges for providers only the
  demo simulates) and `shared/demo/mock.ts` (simulator + the real reducer in memory, for `?mock=1`; the browser
  wiring lands with the store in P2-01). The reducer and rooms moved to `shared/model/` so the browser can run them;
  `shared/names.ts` gained `NameSource` and `MemoryNames`. Also fixed the Gemini replay tests on Linux (Windows
  transcript paths).
  - Port `shared/demo/simulator.ts`, mixing providers (`claude-code`, `gemini-cli`, `codex`, `custom:demo`).
  - The same seed always produces the same office.
  - Turned on with `AGENT_OFFICE_DEMO=1` on the server, or `?mock=1` in the browser.
- [x] **P1-12 Debug page** (S) — done: `client/src/debug/` (`model.ts` groups a snapshot into rooms → agents with
  subagents under their parent, tested; `page.ts` renders provider badge, status, jobs and activity live over
  `/api/stream`, or from the in-browser demo office with `?mock=1`), shown by `client/src/main.ts`. Checked in
  Chromium against the built server (demo agents and a real Claude Code session side by side); status changes posted
  to `/api/events` reach the stream in ~200 ms.
  - A temporary page listing rooms → agents, each with a provider badge, status and current activity, live over
    SSE.
  - It's deleted in P2-10.

**Exit:** a real Claude Code session and a real Gemini CLI session on this machine both show up in the debug page;
their status changes (working, waiting, idle, offline) appear within 2 s; the demo runs; all tests pass.

> **Exit status (2026-10-25):** met except the live Gemini CLI session, which needs Gemini ≥ 0.65 and a sign-in on
> the user's machine. Phase 2 starts anyway: it runs on demo data and doesn't depend on that check.

---

## Phase 2: 3D world MVP (placeholder art)

- [x] **P2-01 Client shell & store** (M) — done: `client/src/net/store.ts` (ported: SSE, reconnect with backoff,
  `online` retry, stale-build notice, feed dedupe; `?mock=1` runs `shared/demo/mock.ts` in the page), `app.ts`/`main.ts`
  (full-window `#world` canvas under a `#ui` layer, `styles.css` tokens with dark mode); the debug list reads the store.
  - Port the SSE store: reconnect with backoff, plus a mock mode backed by the demo simulator.
  - Lay out the app: canvas plus panels.
  - **Ref:** `client/src/net/store.ts`, `client/src/app.ts`, `client/src/main.ts`.
- [x] **P2-02 Layout core** (L) — done: `client/src/core/layout/` (ported: reception with elevators, restrooms,
  kitchen, lounge, corridor, seeded project rooms; floors, rugs, walls with doorways, wall items and furniture by
  semantic kind, spots), `core/vocab.ts` (the furniture/pose/spot vocabulary from Habblaud's art API, no sprites),
  `core/room-theme.ts`, `core/constants.ts`. Habblaud's 2D exterior (garden, street) isn't ported. 15 tests.
  - `client/src/core/layout/`: a building with core areas (entrance/reception, kitchen, lounge, restrooms) plus one
    project room per slot.
  - Output: areas, walls with doorways, furniture placements by semantic kind, and spots (desk, stool, nook,
    coffee, water, sofa, toilet, …).
  - Pure code, with tests.
  - **Ref:** `client/src/world/layout/*`, `client/src/world/constants.ts`.
- [x] **P2-03 Navigation** (S) — done: `client/src/core/nav/{grid,astar}.ts` and their 7 tests, ported as is.
  - Port the grid and A*, with their tests.
  - **Ref:** `client/src/world/path/*`.
- [x] **P2-04 Simulation core** (L) — done: `client/src/core/sim/` (ported: sim, behavior, character, spots, steps,
  elevator, room-state, shell gag) + `core/options.ts`. Characters expose neutral data only; `jobs` replaces `shells`;
  the job-done celebration keys on `JOB_DONE_TOOL`. Left out: social gatherings and personas (P6-01), GitHub room
  effects (backlog), the World visitor (never), the 2D art module (P3-03). 57 ported tests, no `three` import.
  - Port the sim, behavior, character, spots, steps and elevator modules.
  - Reconcile incoming snapshots with the characters on screen.
  - Modes: work, wait, idle, shell, deliver, leave. Idle activities are picked by weight.
  - Run step queues, and the room lifecycle (build, lights on, lights off, dismantle, compaction).
  - Characters expose only neutral data (position, direction, pose, held item) instead of calling an art module.
  - **Ref:** `client/src/world/sim/*` and its tests.
  - **Done when:** the ported sim tests pass with no `three` import.
- [x] **P2-05 Scene & camera** (M) — done: `render3d/scene.ts` (WebGL2 renderer, sRGB output, lights, DPR capped by
  quality), `render3d/camera.ts` (ortho iso rig per ADR 0003: 90° animated turns, zoom to cursor, pan, pinch, frame
  office/room inside the panels' free area, follow; mouse, wheel, touch and keys Q/E, WASD/arrows, +/-, F, Esc),
  `render3d/world.ts` (rAF loop paused while hidden, `sim.fastForward` on return).
  - `render3d/scene.ts`: the renderer, color management, resizing, and a capped device pixel ratio.
  - A camera rig as decided in the ADR: follow an agent, frame the whole office, rotate, zoom, pan.
  - Input: drag, mouse wheel, keyboard.
  - Suspend rendering while the tab is hidden.
  - **Ref:** `client/src/world/camera.ts`, `client/src/world/input.ts`.
- [x] **P2-06 Building meshes** (L) — done: `render3d/building.ts` (floors, rugs, walls with doorways, cutaway: only
  the far outer walls stay full height, the rest cut to 0.4 m or hidden; wall items; elevator doors; one merged
  solid/glass/glow mesh per area, ~25 draw calls for a 3-room office; per-room build/dismantle scale and light
  dimming) and `render3d/kit.ts` (procedural boxes for every furniture kind, tested against footprints).
  - Floors, walls with doorways, cutaway mode, doors.
  - Procedural placeholder furniture (beveled boxes) for each semantic kind, merged or instanced per room.
  - Room build and dismantle animations; lights on and off per room.
- [x] **P2-07 Placeholder characters** (M) — done: `render3d/characters.ts` (capsule people from 8 InstancedMeshes:
  legs, torso, head, hair, arms, provider badge, held item, blob shadow; colors from the seed; subagents smaller;
  shrink in/out of the elevator) and `render3d/pose.ts` (pure rig per pose: walk bob, sit, typing arms, raised hand,
  drink, popcorn, sleep…; shortest-way turning).
  - Procedural "capsule people": body and head colored by the agent's seed, plus a provider badge.
  - Procedural animation for each pose (walk bob, sit, typing arms, raised hand).
  - Smooth path following and turning.
- [x] **P2-08 Labels & bubbles** (M) — done: `render3d/labels.ts` (pure: name, bubble kind and priority from sim
  state, options and zoom; greedy declutter) and `render3d/overlay.ts` (DOM labels with a provider dot, activity,
  "needs you" alert, job timer, delivery and icons; room name tags). The options are in `WorldOptions`; their
  toggles land in the settings panel (P2-10).
  - A DOM overlay with names, activity bubbles (icon and text), the "needs you" alert, and a shell timer.
  - Occlusion, culling and level of detail.
  - Options: names on or off; bubbles all, important only, or none.
  - **Ref:** `client/src/world/render/overlay.ts`, `client/src/world/api.ts` (`WorldOptions`).
- [x] **P2-09 Selection & details drawer** (M) — done: screen-space picking of characters (head and body) and rooms
  (ground ray) in `render3d/world.ts`, a hover tooltip, and `ui/drawer.ts` (status, provider, model, branch, room,
  current activity or what it waits for, jobs, tasks, parent/subagents, stats, a timeline from `/api/agents/:id`).
  - Raycast picking and a hover tooltip.
  - A details drawer with the current activity, tasks, subagents, timeline, stats, model and provider.
  - **Ref:** `client/src/ui/drawer.ts`, `client/src/ui/hovertip.ts`.
- [x] **P2-10 Panels** (M) — done: `client/src/ui/` (sidebar with search and provider chips, top bar counters and
  connection state, activity feed, toasts for notices and new builds, settings skeleton saved in localStorage,
  help, shortcuts `/ ? , N B Esc` plus the camera keys; panels set the camera's free area; narrow-screen layout).
  The P1-12 debug page is deleted. `ui/model.ts` holds the tested logic.
  - Sidebar: rooms → agents, search, provider filter.
  - Top bar counters, activity feed, toasts, a settings skeleton, keyboard shortcuts, help.
  - Delete the P1-12 debug page.
  - **Ref:** `client/src/ui/{sidebar,topbar,feed,toasts,settings,help}.ts`.
- [x] **P2-11 Screenshot smoke test** (S) — done: `scripts/shot.mjs` (`npm run shot`: built server + `?mock=1` in Chrome
  with software WebGL; fails on page errors, an empty scene, >300 draw calls or a drawer that won't open) and a CI
  step that uploads `artifacts/` (office and selected-agent screenshots + stats). 30 demo agents: 38 draw calls.
  - A Playwright script that captures the demo scene and uploads it as a CI artifact.
  - **Ref:** `scripts/shot.mjs`.

**Exit:** demo mode plays the whole lifecycle in 3D at ≥ 50 fps with 30 agents: arrive, work, wait with a raised
hand, wander when idle, deliver as a subagent, leave, turn out the lights, dismantle the room. Real Claude and
Gemini sessions appear, and clicking an agent opens its drawer.

> **Exit status (2026-10-25):** met in the cloud environment, except the frame rate, which needs a real GPU. The demo
> plays the whole lifecycle (covered by the ported sim tests and seen in screenshots); 30 agents in 6 rooms cost 38
> draw calls; a real Claude Code session appears live and its drawer opens. To check on your machine: `npm run
> build && npm start`, open `http://127.0.0.1:4848/?mock=1&sessions=30&stats=1` and read the fps in the top bar. The
> live Gemini check carries over from Phase 1.

---

## Phase 3: Characters & art pipeline

- [x] **P3-01 Asset pipeline** (M) — done: `scripts/assets/` (`assets:fetch` with pinned SHA-256 into git-ignored
  `assets-src/`; `assets:build`: strip unlit, drop morphs, trim finger joints, bake material slots into vertex colors
  + a `_TINT` mask, convert rigid parts to skinned, merge to one mesh, meshopt; budget checks), `test/assets.test.ts`
  (transforms on synthetic models; every committed asset listed in `ASSETS.md`; character budgets). KTX2 isn't wired:
  no textures yet and `toktx` isn't installable from npm (Phase 4, when themes bring textures).
  - `scripts/assets/`: `gltf-transform` compression, KTX2 textures, and budget checks (triangles, texture sizes).
  - Check that every file is listed in `ASSETS.md`.
- [x] **P3-02 Rigged characters** (L) — done: `render3d/rig.ts` (one skinned mesh per agent from
  `client/public/assets/characters/robot.glb`, 1 draw call, 23 joints; mixer with crossfades; pose → base clip map;
  procedural layers in character space for type, raised hand when seated, sleep, popcorn…; seat offset from the
  profile; capsules as fallback and as a setting). The model is RobotExpressive per ADR 0005 (the ADR 0004 human
  pack needs a download this environment can't make); at 3.2k triangles a 25% LOD isn't needed.
  - One shared rigged glTF, with a map from pose to animation clip (Quaternius, ADR 0004).
  - Procedural pose layers for the poses the free clips lack: type, wave, sleep, raise hand.
  - Character budget from ADR 0004: one material, no finger bones, a 25% LOD.
  - An `AnimationMixer` manager with crossfades, and sitting offsets for each seat type.
  - **Ref:** the `Pose` list in `client/src/art/api.ts`.
- [x] **P3-03 Appearance** (M) — done for the robot: the seed recolors its main slot through the baked `_TINT` mask
  (one material per character), subagents are smaller and wear a lanyard, and the provider badge is instanced on the
  chest in the provider's color. Hair and accessory meshes wait for the human pack (ADR 0005).
  - Seed → skin, hair, outfit and accessories, using material slots and swappable meshes.
  - Subagents wear a lanyard; the provider badge color matches the provider.
  - **Ref:** `shared/appearance.ts`, `client/src/art/character/appearance.ts`.
- [x] **P3-04 Held items** (S) — done: coffee, water, laptop, papers, book, box, phone, controller, paddle and popcorn
  follow the right hand bone, drawn as one instanced mesh for everyone.
  - Attach items to bone sockets: coffee, laptop, papers, phone, controller, paddle, popcorn.
- [x] **P3-05 Live monitors** (M) — done: `render3d/screens.ts` (all desk screens as one instanced mesh textured from
  a shared 512×512 canvas atlas; code, terminal, browser, search, docs, chat, tasks, alert, progress, idle, standby,
  off; animated tiles redrawn every 250 ms; dimmed with the room) and `render3d/screens-model.ts` (pure: mode from the
  seated occupant via `screenModeFor`, screen placement on the monitor; tested).
  - Desk screens show a screen mode (code, terminal, browser, docs, chat, alert) from small shared canvas
    textures, and go dark with the room.
  - **Ref:** `screenModeFor` in `client/src/world/sim/behavior.ts`, `client/src/art/dynamic.ts`.
- [x] **P3-06 Performance pass** (M) — done: off-screen robots not drawn and animated at ¼ rate, one world-matrix
  update per frame, pose layers without world-matrix queries, allocation-free hot paths, per-phase timings in
  `world.stats()` and `?stats=1`; results and method in `docs/perf.md` (38 agents, 6 rooms: 72 draw calls). Frame
  rate needs a real GPU (the cloud renders in software).
  - Instancing, static geometry merging, frustum culling, a texture atlas.
  - Skip animation updates for characters that are off-screen.
  - Record the results against the budget in `docs/perf.md`.

**Exit:** rigged characters with at least 10 poses, and the performance budget in `CLAUDE.md` is met.

> **Exit status (2026-10-25):** rigged characters animate 15 poses (a test checks ≥ 10); draw calls are within budget
> (72 for 38 agents and 6 rooms, about 160 projected for 15 rooms). The 60 fps check needs the user's integrated GPU:
> `/?mock=1&sessions=30&stats=1` (see `docs/perf.md`). The characters are the interim robot (ADR 0005).

---

## Phase 4: Theme system

- [x] **P4-01 ThemePack schema** (M) — done: `shared/theme.ts` (types, `REQUIRED_KINDS`, part roles, procedural
  looks, decor kinds, a dependency-free `validateTheme`, and `themeJsonSchema()` that generates
  `themes/theme.schema.json`); `npm run theme:check` (`scripts/themes/check.ts`: schema, id = folder, files inside the
  pack, 15 MB budget) runs in CI and in `test/themes.test.ts`. Procedural defaults: `render3d/kit.ts` (every kind).
  - TypeScript types, `themes/theme.schema.json`, a validator, and `npm run theme:check` (also run in CI).
  - Define the list of required semantic kinds and their procedural defaults.
- [x] **P4-02 Theme runtime** (L) — done: `client/src/themes/{registry,look}.ts` (packs bundled with
  `import.meta.glob`, resolved to colors, surface patterns, room palettes, kit styles, lighting, decor; dev hot reload),
  `render3d/models.ts` (glTF cache, one InstancedMesh per model mesh), `render3d/decor.ts`, `scene.applyLighting`,
  `Sim.restyle()` (live switch keeps every agent's desk and errand; tested). Post-fx are accepted but not drawn in
  v1 (performance budget; noted in `docs/themes.md`).
  - The loader: a glTF cache, material presets, and procedural kinds.
  - The lighting rig and post-processing come from the theme.
  - Switching themes live keeps the simulation state. `theme.json` hot-reloads in dev.
- [x] **P4-03 Layout templates** (L) — done: `layoutProjectRoom`/`assembleBuilding`/`layoutCorridor` take the
  template; open-plan and loft open the rooms' side walls and use glass or low partitions, with `layoutEdge` closing
  the east wall; `core/layout/templates.test.ts` checks same spots, all reachable, 1–20 rooms.
  - `corridor`: rooms along a corridor, like Habblaud.
  - `open-plan`: zones marked by rugs and partitions.
  - `loft`: one tall hall with zones.
  - **Done when:** a test shows that every template produces all required spot kinds for 1 to 20 rooms.
- [x] **P4-04 Theme: Modern (default)** (M) — done: `themes/modern/` (the Phase 2–3 look, as data).
  - A bright, clean office, the closest to Habblaud's look.
- [x] **P4-05 Theme: Industrial loft** (M) — done: `themes/industrial/` (loft template, 3.6 m brick walls, concrete,
  pipes, beams, factory windows, Edison bulbs, trestle desks, pallet tables, pipe shelves).
  - Exposed brick, concrete floor, steel beams, ducts, Edison bulbs, factory windows, metal-and-wood furniture,
    pallet tables.
- [x] **P4-06 Theme: Traditional office** (M) — done: `themes/traditional/` (carpet tiles, cubicle desks, fluorescent
  strips, wainscot, certificates, tufted leather sofas). The drop ceiling is shown as hanging strips: a ceiling would
  hide the office from the isometric camera.
  - Carpet tiles, cubicles, a drop ceiling with fluorescent panels, wooden desks, filing cabinets, a water cooler,
    framed certificates.
- [x] **P4-07 Theme: Startup** (M) — done: `themes/startup/` (open plan with glass partitions, wood floors, neon,
  plant walls, string lights, bright room colors). Bean bags, ping-pong and the snack bar come from the layout.
  Standing desks would change seats (behavior), so they stay out of the theme.
  - Open plan, standing desks, bean bags, ping-pong, neon signs, plant walls, whiteboard walls, a snack bar.
- [x] **P4-08 Per-room variation** (S) — done: `Look.roomTheme(seed)` picks from `roomVariants` (neighbouring seeds
  differ; hex desk and chair colors flow into the kit as fixed colors); tested in `themes/themes.test.ts`.
  - Pick room variants by seed from `roomVariants`, so neighboring rooms differ.
  - **Ref:** `client/src/art/theme.ts`.
- [x] **P4-09 Theme picker** (S) — done: Settings → Theme (cards with thumbnails, or swatches), saved in
  `localStorage`; `?theme=<id>` in the URL; `AGENT_OFFICE_THEME` → `meta.theme` (additive protocol field).
  - In settings: thumbnails of each theme. The choice is saved in `localStorage`; `AGENT_OFFICE_THEME` sets the
    server default.
- [x] **P4-10 Authoring kit** (M) — done: `npm run theme:new -- <id> [--from <theme>]` (`scripts/themes/new.ts`),
  `docs/themes.md`, the example pack `themes/cabin/` with two own-work models (`scripts/themes/example-models.ts`), and
  `/preview.html` (`client/src/preview.ts`, `themes/preview-layout.ts`: every kind side by side, models marked).
  `npm run shot -- --thumbs` renders the picker thumbnails; `--themes` (in CI) screenshots every theme and the preview.
  - `npm run theme:new -- <id>` scaffolds a pack.
  - `docs/themes.md`: a step-by-step guide.
  - An example custom theme, and a preview page that shows every kind side by side.
  - **Ref:** `client/art-preview.html`, `client/src/art/preview.ts`.

**Exit:** the four built-in themes switch live, and a fifth theme can be built by following `docs/themes.md`
without touching code.

**Exit status (2026-10-25):** met. CI's `npm run shot -- --themes` switches live through all five packs (state kept,
no page errors, 37–52 draw calls) and renders the preview page; `themes/cabin/` is the fifth theme, built from
`docs/themes.md` with data and models only. `theme.json` hot reload was checked under `npm run dev`.

---

## Phase 5: More providers & generic ingest

- [x] **P5-01 Codex adapter** (L) — done: Codex 0.164.0 installed from npm and driven offline against a stub model
  (`docs/spikes/codex-probe/`); fixtures in `test/fixtures/codex/`; `docs/providers/codex.md` rewritten from them.
  `server/adapters/codex/{adapter,rollout,hook}.ts` (locks for open sessions and liveness, rollouts tailed, hooks;
  each fact once), `hooks/codex.mjs`, `shared/tools/codex.ts`, `hooks:install -- --provider codex`. Checked live:
  the installed shim reaches the server and the session, its subagent and job appear.
  - First, the check moved here from P0-05: install Codex, run a session, capture a sanitized lock file and rollout
    slice into `test/fixtures/codex/`, and rewrite `docs/providers/codex.md` from the real files.
  - Port the locks, rollouts, hook shim and installer into `server/adapters/codex/` and `hooks/codex.mjs`.
  - **Ref:** `server/sources/codex/*`, `mod/habblaud-codex/hook.mjs`, `scripts/codex-install.ts` and their tests.
- [x] **P5-02 SDK emitters** (M) — done: `sdk/ts/agent-office.ts` (no imports; batching, heartbeat, PID, `tool()`
  wrapper, subagents, jobs) and `sdk/python/agent_office.py` (standard library; background thread); examples
  `sdk/python/examples/gemini_agent.py` (Gemini API) and `sdk/ts/examples/openai-agent.ts` (OpenAI-compatible,
  Ollama by default); `sdk/README.md`; `test/sdk.test.ts` runs all four against the real ingest endpoint and stub
  model servers.
  - `sdk/ts`, a zero-dependency `fetch` helper, and `sdk/python`, using only the standard library (`urllib`).
  - Helpers for session, turn, tool and waiting events, with an automatic heartbeat.
  - Examples: a minimal agent loop on the Gemini API, and one on an OpenAI-compatible or Ollama endpoint, both
    reporting events.
- [x] **P5-03 "Add a provider" guide** (S) — done: `docs/providers/adding-a-provider.md` (observe the real CLI first,
  fixtures, tool table, adapter, liveness order, capabilities, shim rules, installer, accounts, tests), with the Codex
  adapter as the worked example.
  - A checklist in `docs/providers/adding-a-provider.md`: fixtures, tool table, liveness, capabilities, shim rules,
    tests.
- [x] **P5-04 Accounts & usage** (M) — done: `server/accounts/service.ts` fills `snapshot.accounts` (one per watched
  config folder or with sessions; email/org from `.claude.json` only; usage stale after 30 min); Claude usage from
  `hooks/statusline-tap.mjs` (`npm run usage:install`, `scripts/usage-install.ts`), Codex usage from
  `token_count.rate_limits`; Gemini has no source (P0-04). Top-bar chips in `client/src/ui/usage.ts`; demo numbers
  labelled as such.
  - Detect accounts per provider, and show plan usage where the tool exposes it:
    - Claude: `rate_limits` from the statusline, or the mod;
    - Codex: `token_count.rate_limits`;
    - Gemini: only if P0-04 found a source.
  - **Ref:** `server/accounts/*`, `client/src/ui/usage.ts`.
- [x] **P5-05 Spike: OTLP receiver** (M) — done: real Codex 0.164.0 and Gemini CLI 0.65.0 telemetry captured with
  `docs/spikes/otlp/receiver.mjs`; measurements and the mapping in `docs/spikes/otlp.md`; decision **not to ship it**
  in ADR 0006 (no turn or session end, no cwd, content in the payloads, 26–120× the shim traffic).
  - Accept OTLP/HTTP JSON logs at `/v1/logs` (local only) as another generic path.
  - Map the telemetry events from Claude Code, Gemini CLI and Codex to `AgentEvent`s.
  - Decide whether to keep it, and record the decision in an ADR.

**Exit:** Codex sessions and an SDK-reporting custom agent appear alongside Claude Code and Gemini CLI.

**Exit status (2026-10-25):** met. A real Codex 0.164.0 session (offline, stub model) and its subagent appeared live in
the office through the installed shim and the lock and rollout files; `test/sdk.test.ts` shows SDK agents (TypeScript,
Python and both examples) in the office alongside the built-in providers.

---

## Phase 6: Life & atmosphere

- [x] **P6-01 Idle life & social** (L) — done: `client/src/core/social/` (personas with our own traits, bonds;
  gatherings: TV, ping-pong, arcade duels, kitchen chats, talks, rock-paper-scissors; a director that plans them through
  the step queue, scores matches, cheers and sulks, and lets work call anyone away at once). Solo outings now follow
  the persona. Habblaud's coin bets and World traits were left out.
  - Port the hangouts (TV, games, ping-pong, kitchen chats), the personalities, and gatherings onto 3D spots.
  - **Ref:** `client/src/world/social/*`.
- [x] **P6-02 Day/night** (M) — done: `client/src/core/daylight.ts` (Habblaud's curves, pure, tested), `applyDaylight`
  in `render3d/scene.ts` (fill light cools and dims, the sun warms at dawn and dusk and crosses east → west, a moon
  at night, the background follows the sky), empty rooms darker at night and lit areas lamp-tinted
  (`BuildingView.setAmbient`); Settings → Day and night (auto / always day / always night); `?hour=21:30`. Sunbeams
  through windows were left out (no shadow maps in the budget).
  - Sun, sky and exposure follow local time; light through the windows; practical lights at night.
  - A setting: automatic, always day, or always night.
  - **Ref:** `client/src/world/render/{daylight,lighting}.ts`.
- [x] **P6-03 Shell-wait gags** (S) — done: the escalation (hourglass, popcorn, crossed arms and chair spins, yawns,
  cobweb, nap) already ran in the sim since P2-04; `render3d/effects.ts` adds the 3D side: a confetti burst on success,
  a rain cloud with drops on failure, and a cobweb by the chair that doubles after 20 minutes (three instanced meshes).
  - Hourglass, popcorn, crossed arms, cobwebs, dozing off. Celebrate when the command succeeds; a rain cloud when
    it fails.
  - **Ref:** `client/src/world/sim/shell.ts`.
- [x] **P6-04 Room effects** (M) — done: `shared/room-effects.ts` turns `gh` commands and GitHub MCP tools into party
  or alarm signals; the reducer sets `RoomInfo.effect` (party 12 s, alarm until green CI or 10 min) and notices;
  `render3d/effects.ts` rains confetti and spins red beacons, `overlay.ts` adds the banner; the demo shows it.
  - GitHub party and alarm events (PR merged, CI red), generalized into a provider-neutral `RoomEffect`.
  - **Ref:** `server/sources/github.ts`, `shared/github.ts`, `client/src/world/render/github-fx.ts`.
- [x] **P6-05 Sounds** (M) — done: `client/src/audio/` (scheduler, synth, board; ported with tests),
  `core/sound-cues.ts` (keys, elevator, games, pure), `WorldApi.onSound`, settings section; off by default.
  - Synthesized WebAudio cues: keys, the elevator ding, a bell when someone needs you, a click for a finished task.
  - Per-category volumes; off by default.
  - **Ref:** `client/src/audio/*`, `client/src/ui/sound.ts`.
- [x] **P6-06 Notifications** (S) — done: `client/src/ui/alerts.ts`: browser notification on `alert` notices with
  the tab hidden (opt-in, asks permission), bell/click sounds per notice, "(n) Agent Office" tab title; toasts existed.
  - A browser notification and a toast when an agent needs you.
  - **Ref:** `client/src/ui/notify.ts`.
- [x] **P6-07 Seasonal overlays** (S) — done: `client/src/themes/seasonal.ts` (calendar rule, `seasonalLook` /
  `seasonalEntry` on top of any theme: wall, rug and lamp tints; the pack's plant models set aside) and
  `render3d/kit.ts` `seasonalParts` (jack-o'-lanterns, ghosts, decorated trees, gifts in the plants' footprints);
  setting "Seasonal decorations" and `?season=`.
  - Halloween and holiday overlay packs that can be applied on top of any theme.
  - **Ref:** `client/src/world/render/seasonal.ts`.

**Exit:** the office feels alive (subjective review).

**Exit status (2026-10-25):** ready for your review. Idle agents socialize, the light follows the clock, rooms
celebrate merges and sound the alarm on red CI, waits grow cobwebs, sounds and notifications are opt-in, and the
seasonal decorations follow the calendar. Screenshots were checked in the cloud environment; the feel (and the sounds)
need a look on your machine.

---

## Phase 7: Interact from the office (local-only)

- [x] **P7-01 Approve permissions: Claude Code** (L) — done: `hooks/claude-permission.mjs` (ported hook, long-poll),
  `server/permissions/{registry,http}.ts` (registry trimmed to provider-neutral rules; a terminal answer is seen as the
  tool call ending), `AgentInfo.permission`, request cards (`client/src/ui/requests.ts`), `hooks:install --provider
  claude-code`, `AGENT_OFFICE_INTERACTIVE` (loopback only), [docs/interactive.md](docs/interactive.md). Verified live with
  the real hook against the built server.
  - The `PermissionRequest` hook, a registry, long-polling, and request cards in the UI.
  - **Ref:** `server/permissions/*`, `mod/habblaud-permissoes/*`, `scripts/permission-hook.mjs`.
- [x] **P7-02 Answer questions** (M) — done: `shared/answers.ts` (ported with tests); `AskUserQuestion` cards with
  options and "Other", answered by position and sent back with the original texts.
  - Answer `AskUserQuestion` prompts through the same flow.
  - **Ref:** `shared/answers.ts`.
- [x] **P7-03 Spike: Gemini approvals** (M) — done: not safe or possible in 0.65.0: `BeforeTool` can deny or force a
  prompt but `allow` is ignored, and it runs before the policy check (verified on the real TUI with a stub model).
  Nothing built; see [docs/spikes/gemini-approvals.md](docs/spikes/gemini-approvals.md).
  - Can a `BeforeTool` decision safely mirror the CLI's own confirmation?
  - Document the answer. Implement it only if it's safe, and only as an opt-in.
- [x] **P7-04 Send messages** (M) — done: `server/messages/{registry,http,codex}.ts` (provider-neutral queue; inbox
  for Claude Code and SDKs, `codex queue` for Codex, verified against codex-cli 0.164.0), the `agent-office-messages`
  plugin in `plugins/` with `.claude-plugin/marketplace.json` (validated, 15 tests pass under `claude plugin test`
  2.1.310, installed from the marketplace), SDK `inbox()`/`ack()`, the drawer's message box (`client/src/ui/compose.ts`).
  - Claude through a plugin inbox, Codex through `codex queue`, and custom agents through an SDK inbox.
  - **Ref:** `server/messages/*`, `mod/habblaud-mensagens/*`.
- [x] **P7-05 Read-only conversation view** (L) — done: one provider-neutral `ConversationEntry` format; parsers in
  `server/adapters/{claude-code,codex,gemini-cli}/conversation.ts` (condensed from Habblaud's terminal parser, Gemini's
  built from the `chats/` format with rewrites, `$rewindTo` and `$patch`); `ProviderAdapter.transcriptOf/recentSessions`;
  `server/conversation/` (tail reader, routes behind the interactive gate); the viewer and the session history in
  `client/src/ui/conversation.ts`. Polling instead of Habblaud's SSE stream.
  - Turn each provider's transcript into terminal entries: port the Claude and Codex parsers; build Gemini's from
    the `chats/` format.
  - Mask everything, and add a session history.
  - **Ref:** `server/sources/terminal.ts`, `server/http/terminal.ts`, `server/sources/history.ts`.
- [x] **P7-06 Interactive route tests** (S) — done: `test/interactive-routes.test.ts` drives every action route
  (permissions, messages, inbox, conversation, history) through one table: off or non-loopback bind, non-loopback or
  allow-listed Host, non-JSON body and foreign Origin are all refused (45 tests); a test fails if a new action prefix
  isn't in the table.
  - Every action route requires a local bind, a local `Host`, JSON and a local `Origin`. Add negative tests for
    each.

**Exit:** local-only actions work, with tests.

**Exit status (2026-10-25):** met. Approving and answering (Claude Code), messages (Claude Code plugin, `codex queue`,
SDK inbox) and the conversation view were verified live in the cloud environment against the real hook, Claude Code
2.1.310's plugin test runner, codex-cli 0.164.0 and the built server; Gemini approvals were shown impossible (P7-03).
On your machine: install the permission hook and the messages plugin and try them on a real session.

---

## Phase 8: Hardening & release

- [x] **P8-01 Security review** (M) — done: threat model in [docs/security.md](docs/security.md); a seeded fuzz test
  (`server/test/fuzz.test.ts`: events, hook bodies, decisions and transcript parsers); a Content-Security-Policy on
  the pages; at most 64 open streams; a boundary test that the page never parses text as HTML; shims and
  installers reviewed (nothing to fix).
  - Write a threat model in `docs/security.md`, fuzz the event validator, and review the shims and installers.
- [x] **P8-02 Soak & performance** (M) — done: `npm run soak` (`scripts/soak.ts`, 8 h: heap +0.1 MB, p99 0.08 ms);
  CI runs `server/test/soak.test.ts` (2 h) and `client/src/core/sim/churn.test.ts` (50× churn). Fixed a leak of
  characters still waiting for the elevator when their agent left, and the frame loop's sub-steps and fps readout.
  Results in [docs/perf.md](docs/perf.md).
  - Run the demo for 8 hours and check memory and the frame-time budget. Add a performance check to CI.
- [x] **P8-03 Accessibility** (M) — done: `client/src/a11y.ts` (motion setting following `prefers-reduced-motion`,
  provider shapes ● ◆ ■ ▲); arrow-key sidebar, focusable rooms and feed, focus-trapping dialogs, `role=alert` toasts,
  one-sentence agent row labels.
  - Keyboard navigation for the panels, reduced motion, provider badges told apart by shape as well as color, and
    screen-reader text for the agent list.
- [x] **P8-04 Docs** (M) — done: `README.md` rewritten (demo screenshot, per-provider install and uninstall,
  privacy, troubleshooting), `CONTRIBUTING.md`, `CHANGELOG.md`.
  - `README.md` (what and why, screenshots from demo mode), install and uninstall per provider, privacy,
    troubleshooting, `CONTRIBUTING.md`.
- [x] **P8-05 Packaging & release** (M) — done: `Dockerfile` (read-only root, non-root user, no capabilities),
  `docker-compose.yml` and `npm run docker:up` (read-only mounts of only what the office reads), `npm run release`
  (version 0.1.0 set), tag `v0.1.0` on the merge commit.
  - `npm start` serves the production build.
  - An optional Docker image with read-only mounts.
  - `CHANGELOG.md`; tag v0.1.0.
  - **Ref:** `Dockerfile`, `docker-compose.yml`, `scripts/docker-up.ts`, `scripts/release.ts`.

**Exit status (2026-10-25):** met. Security reviewed, soak clean, docs and Docker in place, v0.1.0 released.
Still to check on your machine: the 60 fps budget on a real GPU (`?stats=1`) and the Docker image against your
real agent folders.

## Phase 9: Distribution

- [x] **P9-01 Release pipeline** (M) — done: a push to the `release` branch builds, tests and publishes the version in
  `package.json` as a GitHub release (`.github/workflows/release.yml`, [docs/releasing.md](docs/releasing.md)). The
  package (`npm run package`, `scripts/package.ts`) holds the built server and client, hooks, bundled installers, the
  messages plugin, an `agent-office` command (`packaging/bin`) and `install.sh` / `install.ps1`; the archives are
  `.zip` and `.tar.gz` with `SHA256SUMS`. `scripts/package-smoke.mjs` unpacks the archive on Linux, Windows and macOS
  and runs the server and the installer; normal CI runs it on Linux and Windows. Also fixed `/api/health` always
  reporting `demo: false`.
- [ ] **Desktop app and widget** (L) — planned in [docs/plans/desktop-widget.md](docs/plans/desktop-widget.md), waiting
  for approval: an Electron shell with a compact always-on-top widget, a tray badge for agents that need you, and a
  Windows installer built by the release pipeline.
  - [x] **P9-02 Scaffold** — done: [ADR 0007](docs/adr/0007-desktop-app.md); `desktop/` (own package.json and lockfile, exact versions, esbuild build); `npm run desktop:install|dev|build|typecheck`; boundary tests; the pure logic in `desktop/src/lib/` is type-checked by the root typecheck and tested by the root vitest; original icons from `desktop/tools/make-icon.mjs`.
  - [x] **P9-03 Server host** — done: `desktop/src/lib/{ports,health,serverProcess,supervisor}.ts` (free port or adopt a running Agent Office, child server with a health wait, restart with backoff, clean stop over IPC; `server/index.ts` now shuts down on an IPC `shutdown` message), single-instance lock in `main.ts`.
  - [x] **P9-04 Window and hardening** — done: `main.ts`, `preload.ts`, `lib/{security,ipc,windowState,settings}.ts` (contextIsolation, sandbox, own-origin-only navigation, notifications-only permission, validated IPC, bounds kept on screen, settings file).
  - [x] **P9-05 Widget mode** — done: `client/src/ui/shell.ts` + CSS (one slim bar, panels hidden, camera re-fitted on resize, lighter rendering); frameless always-on-top window, opacity, click-through with `Ctrl+Alt+C`, per-mode bounds. Checked in Chromium with a stand-in for the preload; the real window is checked in CI and by hand.
  - [x] **P9-06 Tray and attention** — done: tray menu and tooltip, red-dot tray icon and taskbar overlay, notifications and taskbar flash when an agent starts waiting (`lib/attention.ts`, `lib/sse.ts` reads the existing `/api/stream`), close hides to the tray, start with Windows.
  - [x] **P9-07 Integrations** — done: the `🔌` dialog installs and removes the Gemini CLI, Codex, Claude Code and plan-usage hooks by running the bundled installers (`lib/integrations.ts`), and says when Node.js isn't on the PATH.
  - [x] **P9-08 Packaging** — done: `desktop/tools/{builder-config,pack}.mjs` (electron-builder NSIS, per user, the release package bundled as `resources/package`), `assets/installer.nsh` (uninstall removes the hooks, an upgrade keeps them).
  - [x] **P9-09 Pipeline** — done: `desktop/tools/smoke.mjs` drives the packaged app over the DevTools protocol; CI builds and tests the unpacked app on Windows and type-checks the Electron files; the `release` workflow builds the installer, installs it silently, runs it, uninstalls it, and publishes it with the other files.
  - [x] **P9-10 Docs and close** — done: [docs/desktop.md](docs/desktop.md), README, CHANGELOG, `docs/releasing.md`, `docs/security.md`, ASSETS and NOTICE.
  - [ ] **P9-11 (later) macOS and Linux**

  **Status (2026-11-08):** built and tested as far as the cloud allows: every pure part has tests, the page was driven in Chromium with a stand-in bridge, and CI builds the Windows app, installs it, drives it and uninstalls it. **Not verifiable from here:** how it looks and feels on a real desktop (always-on-top, click-through, tray and taskbar badge, notifications, DPI scaling), and the very first CI run of the Windows build.

---

## Phase 10: Look & feel, human agents, the Boss

Planned in [docs/plans/graphics-and-boss.md](docs/plans/graphics-and-boss.md). **Re-sliced on 2026-12-09 for v2
(v0.2)** by [the v2 overview](docs/overview/2026-12-09-virtual-world-v2-overview.md) and
[design](docs/superpowers/specs/2026-12-09-virtual-world-v2-design.md): the design wins where they differ. Slice order:
P10-21 → P10-01 ∥ P10-22/23 → P10-02 → P10-07..09 ∥ P10-12/13 → P10-24 → P10-26/17 → P10-14..16 → P10-11 → P10-25/18. Moved after
v0.2: P10-04, P10-10. Progress log: [docs/progress/v2-progress.md](docs/progress/v2-progress.md).

**Status (2026-12-09):** every v0.2 slice is built and tested; the v0.2.0 release documents are prepared (CHANGELOG,
README, ADRs 0010 to 0012, `docs/perf.md`). **Not done, on purpose:** `npm run release -- 0.2.0`, the `v0.2.0` tag and
the merge to `main`, which wait for the owner's review of the look. **Needs the owner:** the golden shots and the Boss
in `npm run demo`, the frame rates on a real GPU (`/?stats=1`), and the other items in
[the progress log](docs/progress/v2-progress.md).

**Moved after v0.2:** P10-04 (post-fx on `high`; built on branch `feat/p10-04-postfx`, ticked below, waiting for the owner's look and frame rates on a real GPU) and P10-10 (theme refresh).

- [x] **P10-01 Spike: the human pack** (M) — Universal Base Characters + Universal Animation Library: bones, clips,
  triangles, 30 in the renderer; `docs/spikes/humans.md`, ADR 0008 (supersedes ADR 0005). Needs the download.
  Done: **pass at 6k** (155 draw calls at 30 sessions, 1.85× the robot's triangles per character); `scripts/assets/`
  gained `decodePng`, a palette-region bake, hair-on-`Head` merge, UAL→UBC retargeting and `decimate`; `human-m`/`human-f`
  committed, shown with `?humans=1`; [ADR 0008](docs/adr/0008-human-characters.md). Seat offset, arm layers and scale
  go to P10-07/08; fps on a real GPU is the owner's.
- [ ] **P10-02 Art direction** (S) — `docs/art-direction.md`, golden shots (`npm run shot -- --golden`).
  Round 1 shipped; waiting for the owner's review. The tokens are in `client/src/ui/tokens.ts`: clay day and lamplight
  night, with the reserved "needs you" hue `#cf2f8b`. `theme:check` enforces ΔE ≥ 12. Shots:
  `docs/progress/shots/p10-02-round1-*`.
- [x] **P10-03 Renderer and lighting** (M) — done: neutral tone mapping with an exposure per hour, `low`/`medium`/`high`
  tiers with tiered sun shadows (`render3d/scene.ts`), a sky gradient and environment map (`render3d/sky.ts`),
  [ADR 0009](docs/adr/0009-rendering-tiers-and-light.md). Standard-lite materials moved to P10-05: Lambert stays until
  the kit has bevels and baked AO.
  Partly done: Neutral tone mapping with exposure from the day/night levels, sun shadows by tier (off on low, 2048 px
  every 2nd frame on medium, 4096 px every frame on high; `scene.ts`), the sky gradient and the sky environment map
  (`sky.ts`). Still open: the Standard-lite materials (the building is still Lambert) and ADR 0009.
- [x] **P10-04 Post-fx on high** (M) — done: GTAO (from the scene's own depth), bloom and SMAA on `high`, honoring the theme's `postfx`; pure plan in `core/postfx.ts`, chain in `render3d/postfx.ts`, loaded on demand; ADR 0009 update.
- [x] **P10-05 Kit v2** (L) — done (procedural): furniture drawn with chamfered, round and domed shapes
  (`render3d/kit-shapes.ts`, `kit.ts`), props on desks, shelves and kitchens (monitors with stands, keyboards, mugs,
  books, jugs, carafes), and baked floor shadows, all within the same three merged buckets (30-session overview +35%
  triangles, +5 draw calls); tests in `kit-shapes.test.ts`. Not done: hero props as CC0 models (no source reachable from
  here), and wall items (whiteboard, clock, poster, TV) are still plain boxes.
- [x] **P10-06 Rooms and the building** (L) — done (procedural, no new assets): framed windows with a recessed pane,
  door frames with lintels and open leaves, light switch plates, wall-hung lamps that glow at night, room-name plaques
  (one atlas draw call), a coping on the far outer walls, and a foundation, sidewalk, curb, lawn, lamp posts, planters
  and trees round the building (`render3d/{building,decor,exterior,signs,signs-model}.ts`). Not done: KTX2 floor and wall
  textures (no texture source reachable from here). Known: plaque text is small at the full overview zoom; an open door
  leaf can clip a character standing at the jamb.
- [x] **P10-07 Human character build** (M) — pipeline entry, profile, palette slots, LOD, budget tests.
  Done: humans are the default (Settings → Characters: People, Robots, Simple shapes; `?robots=1` forces the robot; a
  saved `'rigged'` migrates to People); 1.55 m tall; seated hips land on the seat centre (`rootPosition`, `seat.back`
  and `seat.up` per profile) and the seat takes the weight; `CharacterProfile.arms` (`typeLift`, `raiseLift`, `elbow`,
  `raiseElbow`) tunes the arm layers per model; `test/characters.test.ts` drives the real GLBs. Fixed on the way: bones
  with a `.` never resolved (robot arms and held items never worked), the arm roll sign, and the bind-pose restore
  that left static clip tracks in a T-pose (the likely cause of the pale collar and waist bits, not reproduced now).
  Shots: `docs/progress/shots/p10-07-*.png`.
- [x] **P10-08 Appearance v2** (M) — seed → body, skin, hair, palette, accessories (v2: no outfits or dress codes; the
  free pack has none).
  Done: `core/appearance.ts` (8 skin tones, 8 hair colours, 12 shirt colours clear of the alert hue, `appearanceFor`,
  `bossAppearance`); six models, `human-m-{parted,buzzed,beard}` (the beard became `-parted-beard` and `-buzzed-beard` in P10-30) and `human-f-{buns,long,buzzed}` (about 155 KB each),
  sharing one profile per body; `_SKIN` and `_HAIR` recolour masks beside `_TINT` (ADR 0008); the Boss maps its look
  onto the same tables; `BossLook` ranges tightened (skin 0–7, hair 0–2, accessory 0); `deltaE` moved to
  `shared/color.ts`. No accessories (the pack has none). Shots: `docs/progress/shots/p10-08-*.png`.
- [x] **P10-09 Animation polish** (M) — library clips, retuned layers, blinking, stride matching.
  Done: the library clips (since P10-01) and the retuned arm layers (P10-07).
  - [x] retuned layers (seated typing, raised hand, per-model arm tuning)
  - [x] blinking (P10-28: a baked `_BLINK` mask darkens the eye region to the skin tone, `render3d/blink.ts`)
  - [x] stride matching (P10-29: the clip's playback rate follows the real speed, `render3d/stride.ts`, clamp 0.6–2.0)
- [x] **P10-10 Theme refresh** (M) — all five packs, thumbnails, `theme:check`. Done on `feat/p10-10-theme-refresh` (the
  four packs other than modern; owner review round 1 of 2 pending). Golden floors per theme (`GOLDEN_BY_THEME`,
  `scripts/shot.mjs`, shots forced to `season=none`); baseline in `docs/progress/theme-baseline.md`; shots
  `docs/progress/shots/p10-10-*`; notes in `docs/art-direction.md` and `docs/themes.md`.
  - [x] cabin: honey wood instead of saturated orange-brown, lighter trim, rugs and chairs; golden 151/154/100/61 → 163/162/109/69
  - [x] industrial: the darkest pack lifted (near-black concrete, trim and metal to warm stone and greys, brick softened); 85/84/66/46 → 148/148/103/69
  - [x] startup: white walls to warm cream, accent from pink to violet (clear of the "needs you" magenta); 177/177/121/77 → 174/175/122/79
  - [x] traditional: grey-purple carpet and navy cubicles and chairs lightened, warm-white tubes at night; 145/146/101/65 → 161/163/114/75
  - [x] visual review fixes: traditional ceiling strips only over rooms (no slabs floating over the corridor, no glowing empty
    areas at night; 161/163/112/72); startup pavement `#d9dde3` → `#aaa7a3` (no pale night pavement) and calmer rug colours
    (170/170/117/75); thumbnails now 400 x 250 WebP, about 20 KB each instead of 230 KB PNGs (`npm run shot -- --thumbs`,
    `theme:check` fails one over 100 KB, the picker falls back to its swatch if one fails to load)
- [x] **P10-11 UI polish** (M) — design tokens, dark mode, consistent panels and labels, Boss chip. — done: the tokens
  and dark mode (P10-02), the HUD (`ui/hud.ts`, `hud-model.ts`: Walk `G`, Next needs you `J` with a count in the
  reserved alert hue only when somebody waits, Ambient `H`; 44 px chips, `aria-pressed`, sits above the activity
  panel), ambient mode (hides the top bar, sidebar and activity panel; `H` or Esc restores), and the "Reconnecting…"
  pill with the canvas desaturated while the stream is down. The help dialog lists G, H and J.
  - [x] HUD chips, ambient mode, reconnecting state
  - [x] SVG icons instead of emoji (P10-31: `ui/icon-set.ts`, `ui/icons.ts`)
  - [x] sidebar collapsed on a first run in a narrow window (P10-32; the owner pre-approved the team's recommendation)
- [x] **P10-12 The Boss's office** (M) — done by P10-22: a boss corner in the reception (`BOSS_AREA_ID`, `core/layout/core.ts`; the core stays 2 columns wide), `boss_desk`/`boss_chair` kinds with kit fallbacks (`render3d/kit.ts`), one `'boss'` spot in every template (`templates.test.ts`).
- [x] **P10-13 The Boss's look and settings** (M) — Settings → Boss editor (the backlog's character editor), saved in
  the server's `profile.json` (`GET`/`PUT /api/profile`) with a localStorage cache, never from account data.
  - [x] server profile (GET/PUT /api/profile, <dataDir>/profile.json)
  - [x] client: the Settings → Boss editor (`ui/dialogs.ts`, `ui/boss-look.ts`) and `net/profile.ts` (fetch, cache,
    save). The seed comes from the owner id (`seedOf`), the outfit tints the rig and the capsules, and the Boss wears no
    badge.
- [x] **P10-14 The Boss director** (M, trimmed in v2) — pure `client/src/core/boss/director.ts`: arrive, visit after
  a confirmed owner action, neutral check-ins past waiting agents, coffee, leave; queue, cooldown, ≤ 6 errands per hour.
  No "idle → working means you prompted" trigger. — done: `director.ts` (visit after an owner action, check-in at a
  waiting agent once per 4 min, coffee after ~10 quiet min, 90 s cooldown, ≤ 6 per rolling hour, a stale or departed
  agent's action dropped), `arbiter.ts` (walk mode, 60 s idle timeout), `Sim.tickBoss` runs the Boss's steps through
  `runStep` outside `sim.chars`; `honesty.test.ts` extended (director, visits, walk mode, away, layout change mid-walk).
- [x] **P10-15 Presence** (S) — page visibility and input; desktop idle time through the preload. — done: the model
  (`presence.ts`, away after 5 min without input or a hidden page; the Boss fades at its desk); the DOM listeners are
  `ui/presence-dom.ts`; desktop idle time via the preload deferred.
- [x] **P10-16 Interactive tie-in** (S) — approving, answering and messaging send the Boss to the agent. — done: model
  and queue (`owner-actions.ts`, `sim.bossActions` drained into the director); the UI emits (after a 2xx) are
  `reportOwnerAction` in `ui/owner-actions.ts`, called by `ui/requests.ts` and `ui/compose.ts`.
- [x] **P10-19 Day/night rework** (M, after P10-03) — done: `lightLevelsAt` with tested brightness floors
  (`core/daylight.ts`), a sunnier day, daylight in unlit rooms, a Night brightness setting, `npm run shot -- --golden`
  (four hours, a measured brightness floor each; CI); at night a lit room's floor lamps and ceiling fixtures cast warm
  pools on the floor and nearby desks (one instanced additive mesh, +1 draw call, clipped to the room;
  `render3d/lamps.ts`, `lamps-model.ts`), and characters get a fresnel rim light (`rim.ts`, `rig.ts`, `characters.ts`).
  Strength was tuned by eye on software WebGL: check it on a real GPU.
- [x] **P10-20 Reflective windows and sunlight** (M, after P10-19) — glass that reflects a sky environment map, sun
  glints that follow the sun, sunlight patches on the floor, lit windows glowing at night — done: `render3d/glass.ts`
  (reflective glass, sun glint band that follows `sunAt`, warm glow in lit rooms after dark), the sun's path in
  `scene.ts` (`sunPosition`, about 55° at noon so shadows are long enough to see). Sunlight patches are not drawn: the
  windows are on the far walls and the sun shines from the camera's side, so the sun's real shadows give the light in
  rooms instead.
- [x] **P10-17 Walk mode** (M, in v0.2 scope, after P10-26) — opt-in click-to-walk (`G`, HUD button; `Esc` or 60 s idle hands back
  to the director). No WASD, no perspective follow-cam. — done: core (arbiter, `walk-mode` command, `Sim.tickBoss`) and
  the UI: `G` and the Walk chip (`aria-pressed`), a crosshair cursor, `world.groundTile` and a ground click dispatching
  `go` (a blocked tile does nothing and shows no marker; a click on an agent still selects it), a ring marker that fades
  after 1.5 s (`render3d/tile-marker.ts`), Esc ends walk mode before it clears the selection, a quiet "The Boss is back
  on its own" toast on the 60 s timeout. `canWalk` keeps `G` silent with the Boss off or before the first snapshot.
  Presence (`ui/presence-dom.ts`: visibility, pointer and key input) feeds `sim.tickBoss` through
  `world.setPresence`; owner actions (`ui/owner-actions.ts`) are reported after a 2xx by the Allow, Deny, Answer and
  message sends (P10-16 emits). `J` now also opens the waiting agent's request card.
- [x] **P10-21 Housekeeping for v2** (S) — `assets-incoming/README.md` describes the real pack (`.gltf` + `.bin` +
  PNG), the asset pipeline reads `.gltf` folders, TASKS re-sliced — done: local sources `ubc-male`, `ubc-female`,
  `ubc-hair` in `scripts/assets/sources.ts` pin every file each `.gltf` references (SHA-256), `verifyLocal` in
  `scripts/assets/fetch.ts` names the missing or altered file, `assets:fetch` verifies them in place (tests in
  `test/assets.test.ts`).
- [x] **P10-22 Spike: Boss occlusion** (S) — a capsule Boss in the boss area and errand paths; can it hide a waiting
  marker at any theme, hour or rotation? `docs/spikes/boss-occlusion.md`. — done: no; markers are DOM labels above
  the canvas (`test/markers.test.ts`), and the Boss's label has the lowest declutter priority and never an alert
  (`render3d/labels.ts`); the boss corner (`boss_desk`, `boss_chair`, one `'boss'` spot) replaces the reception's
  east armchair corner (`BOSS_AREA_ID`, `core/layout/core.ts`), with kit fallbacks; `findFreeGroup` needs its `rng`.
- [x] **P10-23 The Boss actor, static** (M) — `sim.boss`, outside `sim.chars` (design R1); the Boss sits
  at the boss desk; honesty test (agents identical with and without the Boss); the Boss absent from lists, counts,
  widget and snapshot. — done: `core/boss/boss.ts` (`bossInfo`, `BossActor.seatAt`, no spot reservation), `Sim.boss`,
  `setBoss`, `drawables()`, re-seated on relayout and restyle; `world.ts` draws and labels `drawables()` and picks
  through `render3d/pick.ts` (agents only); `showBoss` option ("Show the Boss" in Settings); `core/boss/honesty.test.ts`
  runs 2 h of the seeded demo with and without the Boss (cold and warm start) and compares every agent every 100 ms.
- [x] **P10-24 Picking and the anchored card** (M) — `render3d/pick.ts` (ray → ground → tile, reusing
  `camera.groundAt`), `core/input/interactables.ts`, the one request card moved next to the agent (non-modal dialog,
  edge pinning, stale close), `J` = next agent that needs you (`n` already toggles names); action-safety tests (design R5).
  Done (wave 3, Task 10): `ui/card-anchor.ts` (pure `nextAnchor`, `placeCard`; tests), `createAnchoredCard` and the
  panel's `take`/`giveBack` in `ui/requests.ts` (the one card is moved, never cloned; "Open next to <name>" in the
  panel), `world.onRequestPick` and `world.projectHead` in `render3d/world.ts`, Esc closes the card first. Picking stays
  on today's screen-space pick (`render3d/pick.ts`); the ray → tile `core/input/interactables.ts` is not built, as the
  wave-3 plan doesn't need it. Checked in Playwright on the demo with interactive mode (`docs/progress/shots/p10-24-card.png`).
- [x] **P10-25 Visitor seams** (S) — snapshot field-classification coverage test, ADR 0012 (multiplayer non-goals and
  seams), Settings → Privacy → Reset local data, "Hide project names".
  Done (wave 5, Task 14): `shared/classification.ts` (a `satisfies Record<keyof X, FieldClass>` table per interface and
  `unclassifiedKeys`, a recursive walk; tests over the demo office and a snapshot with every optional field),
  [ADR 0012](docs/adr/0012-visitors-non-goals.md), `core/display-names.ts` (`displayRoomName`, `displayRoomPath`,
  `displayRoomText`; routed through the room label, the plaques, the sidebar and its search, the drawer, the feed and
  the notices), `hideProjectNames` in `core/options.ts`, `world.onOptions`, and Settings → Privacy (the toggle and Reset
  local data, `clearAppStorage` in `ui/dom.ts`). Checked in Playwright on the demo (`docs/progress/shots/p10-25-privacy.png`).
- [x] **P10-26 Input router and `PlayerCommand`** (M) — one router replaces the global keydown switch and the
  re-dispatch to the camera; Esc closes one layer per press; `PlayerCommand` + pure `dispatch` (design R4). Done (the
  router; `PlayerCommand` moved to P10-27, outside wave 2's Task 6): `ui/input-router.ts` (pure `routeKey`,
  `isTypingTarget`, `nextWaiting`), one listener in `ui/index.ts`, `cameraKey` exported from `render3d/camera.ts`
  (the canvas no longer handles keys in the office), `J` next agent that needs you, `L` collapses the list, `G`
  reserved for walk mode, help lists `J` and `L`.
- [x] **P10-18 Performance and close** (M) — `docs/perf.md` per tier, soak, screenshots, CHANGELOG, ASSETS, ADRs.
  Done (wave 5, Task 15): `docs/perf.md` "v2" (draw calls and triangles per tier at 30 sessions, the four golden means,
  the 8 h soak with the Boss on; all labelled software WebGL), `scripts/soak.ts` runs `sim.tickBoss` by default and
  checks the Boss never enters the per-agent state (`--no-boss` to compare; `server/test/soak.test.ts` covers 2 h),
  ADRs [0010](docs/adr/0010-boss-actor-and-commands.md) and [0011](docs/adr/0011-interaction-layer.md), "Update (v2)"
  notes on ADRs 0003, 0005, 0007 and 0009, CHANGELOG `## 0.2.0`, README (the Boss paragraph and the hero shot),
  ASSETS (rig profiles, the UBC licence text), the Phase 10 status below. `npm run release -- 0.2.0` is **not** run
  (see `docs/progress/v2-progress.md`).
- [x] **P10-27 `PlayerCommand` and `dispatch`** (S, split out of P10-26, before P10-17) — `core/boss/commands.ts`:
  `PlayerCommand` (`go`, `visit`, `return`, `walk-mode`) and a pure `dispatch(sim, cmd)`, the only way the player moves
  the Boss (design §1, R13).
  Done (wave 3, Task 11): `core/boss/commands.ts` (`PlayerCommand`, pure `dispatch`), `Sim.dispatch`, `BossActor.control`
  (`'director' | 'player'`); invalid commands return false and change nothing; `walk-mode` flips the control; `go`,
  `visit` and `return` queue steps on `boss.ch.queue` that wait for the Boss runner (P10-17); `commands.test.ts` reruns
  the honesty check with commands flowing (agents identical).

- [x] **P10-28 Blinking** (S) — the people blink at random intervals (the eyes close to the lid colour, no morph
  targets needed); off under reduced motion.
  Done: `render3d/blink.ts` (`BlinkState`: 2.5 to 6 s gaps from the seed, ~150 ms, 12% doubles; asleep = closed, reduced
  motion = open, a long gap restarts the schedule) and a per-character `uBlink` over the `_blink` eye mask (colour only: eyes mix
  to the skin colour x 0.8), updated only while on screen. Visible at the closest zoom (faintly, on light skin) and
  clearly in the drawer and close-ups; not at the overview zoom. Shots: `docs/progress/shots/p10-28-blink-*.png`.
- [x] **P10-29 Stride matching** (S) — walk and run clip speed follows the character's real ground speed, so feet
  don't skate.
  Done: `render3d/stride.ts` (`StrideTracker`, `strideScale`, clamp 0.6 to 1.7, teleport guard), `RigView` sets the walk and run
  `timeScale` from the position deltas (elapsed = `pending`, reset when hidden); `clips.walkSpeed`/`runSpeed` in the profiles
  (robot 1.15/2.1, humans 0.95/5.0 office m/s), checked against the real clips within 10% in `test/characters.test.ts`.
- [x] **P10-30 Hair plus beard** (S) — male models get a hairstyle together with the beard instead of a bald head with a
  beard (`human-m-*-beard`).
  Done: `human-m-{parted,buzzed,parted-beard,buzzed-beard}` (the build merges a list of hair parts onto `Head`; ≤ 6,000
  triangles, 23 joints, 1 draw call each; `human-m-beard` removed); the `_BLINK` eye mask for P10-28 built in the same
  rebuild (all six human GLBs once, ~1.1 MB in all); per-body hair counts (`HAIR_STYLE_COUNTS` m 4, f 3; Boss `hair` 0–3);
  the profile-name regex `^human-[mf]`. Existing seeds change hairstyle (3 to 4 male models); the Boss's `hair: 2` is
  now `parted-beard`. Shot: `docs/progress/shots/p10-30-beards.png`.
  Review fix: the buzzed cuts (`Hair_Buzzed*`, thin caps) are no longer decimated (`keepWhole`), so no skin shows through
  the crown; the body takes a slightly bigger cut to stay at 6,000 triangles. Shot: `p10-30-buzzed-fixed.png`. The jagged
  neckline stays a known issue (`docs/spikes/humans.md`; fixed in P10-36).
- [x] **P10-36 Smooth neckline** (S) — the skin/shirt edge at the neck (and the shirt hem, wrists and ankles) is a smooth
  line at the closest zoom, within the budget.
  Done: the sawtooth came from deciding regions per vertex and per triangle (not from decimation), so `bakeTextureRegions`
  now keeps each body vertex's weight per region and `splitByRegion` cuts the triangles along the contour where two regions'
  weights are equal (`cutAtContours`, `appendEdgeVertices` in `scripts/assets/pipeline.ts`); no shader change, no border
  locking needed. Hands and fingers are skin by joint (a dark texel left a patch on a finger). All seven human GLBs rebuilt:
  5,994 to 5,998 triangles, 23 joints, 1 draw call, 150 to 158 KB; the corner turn at the neck is at most 54 degrees (was
  147), at the hem 36 (was 144), asserted on the committed models in `test/assets.test.ts`. Shots:
  `docs/progress/shots/p10-36-*.png`. Notes: `docs/spikes/humans.md`.
- [x] **P10-31 SVG icon set** (S) — the top bar, drawer, desktop shell, request card and conversation view no longer use emoji.
  Done: `client/src/ui/icon-set.ts` (24 stroke icons on a 24 px grid, `currentColor`, `iconMarkup`; pure) and `ui/icons.ts` (`icon()` builds the
  element, `aria-hidden` unless it has a `label`); `dom.ts` gained `iconButton`, `iconText`, `iconLabelButton` and `lineNodes`; `model.ts` gained
  `agentLine` (the hand icon replaces the "needs you" emoji in the sidebar, the hover tip and the drawer). Kept on purpose: the server's activity
  icons (`ActivityDescription.icon`, content from the tool table, not chrome), the provider shape glyphs (a colour-blind cue) and the typographic
  marks `· … × ✓ ›`. Tests: `ui/icons.test.ts` (every icon is valid SVG that takes `currentColor`), `test/ui-icons.test.ts` (every icon a call
  site asks for exists, none is unused, no pictograph is left in `client/src/ui`).
- [x] **P10-32 Sidebar default** (XS) — on a first run (nothing saved) the sidebar starts collapsed when the window is narrower than
  1100 px and open otherwise; a saved choice always wins.
  Done: `ui/layout-prefs.ts` (`sidebarCollapsedInitially`, pure, `layout-prefs.test.ts`); `ui/sidebar.ts` reads and saves the user's own
  toggle under `agent-office:sidebar` (the automatic choice is not saved). Documented in `docs/art-direction.md`, the README and the 0.2.0
  CHANGELOG.

- [x] **P10-33 Layout at about 700 and 1280 px** (S) — the usage pill no longer wraps at 1280 px, and the panels keep their proportions in a
  narrow window.
  Done in `ui/ui.css` (plus `ui/panels.ts`, `sidebar.ts`, `index.ts`): the usage strip is one line that gives way before the counters (the
  5-hour window only below 1500 px, the percentage alone below 1100 px; the tooltip keeps everything); the counters' words and the
  connection text become visually hidden (not removed) in narrow windows; the top bar height is `--topbar-h` (56 px and 44 px buttons on touch
  screens) and the panels below it follow it, and so does the camera's top inset; a collapsed list is only its search row, gives its width
  back to the camera and lets the activity panel and the HUD sit at the left edge; at 761 to 1100 px the list and the details are slimmer;
  at 760 px and below the list hides while the details sheet is open (they used to overlap); the activity panel is at most 260 px tall.
  `scripts/shot.mjs` gained `--viewport WxH` and `--dialogs`. Tests: `test/ui-layout.test.ts`. Shots: `docs/progress/shots/p10-33-before-*.png`
  and `p10-33-after-*.png` (700x800, 1280x720, and 1000x700 after).

- [x] **P10-34 DOM test for the request card** (S) — acceptance criteria AC5 and AC6 of the v2 design, at DOM level.
  Done: `ui/request-card.test.ts` (19 tests) drives the real `createRequests` and `createAnchoredCard` and the real `OfficeStore` (fed by a fake
  event stream) over `ui/test-dom.ts`, a small fake DOM written for it (the repo has no jsdom or happy-dom and gains none). AC5: the card in the
  Requests panel and the one next to the agent are the same element with the same request id (moved, never cloned), only one set of buttons
  exists, the dialog takes the focus (not a button), and nothing is sent until Allow or Deny is pressed. AC6: a request answered elsewhere,
  replaced, or an agent that left closes the card in the same snapshot, with the right note, and the card goes back to the panel. Checked
  against a mutation (the snapshot handler disabled makes six tests fail).

- [x] **P10-35 A selectable Boss body** (S) — the Boss can be the male or the female body (it was always male).
  Done: `BossLook.body: 'm' | 'f'` in `shared/profile.ts` (additive: a stored or cached profile without it reads as `'m'`, and every validated
  look carries it; the hair style is the body's own, 0 to 3 male and 0 to 2 female, and the validator says which); `bossAppearance` maps the
  look onto `human-m-*` or `human-f-{buns,long,buzzed}` and clamps inside the body's styles; Settings → Boss has Body and Hairstyle selects
  (`ui/dialogs.ts`, `ui/boss-look.ts`: `withBody` keeps the style number when the new body has it); `server/profile.ts` needed no change (it
  validates through `validateProfile`) and `net/profile.ts` caches and sends the look as it is. The Boss still never enters per-agent state
  (`core/boss/honesty.test.ts` passes). Tests: validator, migration (server file, client cache, PUT without the field), appearance mapping,
  editor choices, the profile round trip.

**Exit:** humans by default (the robot as a setting), the Boss in their office reacting to your work, all five themes
updated, day and night both easy to read with windows that catch the sun, golden shots reviewed by you, and at
`medium` at most 300 draw calls for 30 agents and 15 rooms in CI and
60 fps on an integrated GPU.

---

## Backlog (unscheduled)

- Day timelapse (**Ref:** `server/history/timeline.ts`, `shared/timeline.ts`, `client/src/ui/timelapse.ts`).
- "My day" stats (**Ref:** `shared/daystats.ts`, `server/history/daystats.ts`).
- Character editor (**Ref:** `client/src/ui/character-editor.ts`). Planned as P10-13 for the Boss.
- Phone access with a login (**Ref:** `server/remote/*`).
- Multi-floor buildings, with elevators between floors.
- A WebXR / VR walk-through.
- AI theme generator: describe a space, any LLM drafts a `theme.json`, the schema validates it, and you preview it.
- More adapters: Aider, OpenCode, Cursor CLI, Copilot CLI.
- Claude Code cloud sessions (claude.ai/code): they run in Anthropic's containers, so no local files or hooks reach
  the office. Start with a spike: can a third-party app read your cloud sessions and their events (supported API,
  format, freshness, sign-in)? If yes, an opt-in `claude-code-cloud` adapter, with an ADR for the outbound call.
- Translations (i18n).
