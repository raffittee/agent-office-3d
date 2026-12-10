# Changelog

Release notes for people who use Agent Office. The day-by-day development log is in [CHANGES.md](CHANGES.md).

## 0.2.0 — 2026-12-09

A new look, people instead of robots, and you in the office: the Boss.

### People and the Boss

- **People are the default characters.** Seven human models (four male hairstyles, two of them with a beard, and three
  female) with skin, hair and shirt colour from each agent's seed, and the Universal Animation Library's animations
  retargeted onto them. They blink every few seconds (not with reduced motion; asleep, the eyes stay closed), and their
  legs follow the speed they really walk at, so feet don't skate. Because there is one more male hairstyle, some
  existing agents get a different hairstyle after upgrading. Settings → Characters
  brings back the robots or the simple shapes (`?robots=1` forces the robot). Where the skin meets the shirt (neck,
  wrists) and the shirt meets the trousers, the edge is a smooth line, not a sawtooth, even at the closest zoom.
- **The Boss is you.** A corner office in the reception with a character who sits at the desk. Settings → Boss sets its
  name, body (male or female), hairstyle, outfit and hair colour (saved on the server in `profile.json`, so every browser
  and the desktop app share it). A Boss saved before the body existed stays male.
  - **A director with rules.** After you approve, deny, answer or message something from the office (and the server
    accepted it), the Boss walks over to that agent. It also checks in on an agent that is waiting, goes for coffee
    after a long quiet spell, and fades away when you step away from the screen. At most six errands an hour, and it
    never claims that you prompted anything.
  - **Walk mode.** Press `G` and click the floor to send the Boss there. Esc, or a minute without input, hands it back.
  - **It is never an agent.** The Boss is not in the list, the counts, the widget or the snapshot, and the agents
    behave exactly the same with and without it (tested over two simulated hours).

### Seeing and answering

- **A request card next to the agent.** Click a waiting agent in the office and its permission request or question
  opens right next to it (the same card as in the panel; Esc closes it). `J` jumps to the next agent that needs you
  and opens its request. Nothing is approved by a click: only the card's buttons answer.
- **A HUD.** Chips for Walk, Next needs you and Ambient mode, and a quiet "Reconnecting…" pill when the stream drops.
- **Ambient mode.** `H` hides the panels so you can just watch; `H` or Esc brings them back.
- **Light and colour.** A clay-day and lamplight-night palette from one set of tokens, and a "needs you" colour
  (magenta-pink) that nothing else uses.
- **Icons, not emoji.** The top bar, the details, the request card and the desktop widget bar use one set of line
  icons that follow the light and dark palettes. (The little icon the agents send with each tool call is theirs, and
  stays.)
- **The list fits the window.** On a first run the sidebar starts collapsed in a window narrower than 1100 px and open
  otherwise. Collapse or expand it yourself (the chevron, or `L`) and that choice is kept.
- **Fits narrow windows.** The plan-usage strip stays on one line (the 5-hour window only on narrower windows; the
  tooltip has the rest), the details sheet no longer lands on top of the list on a phone-sized window, and on a touch
  screen the buttons and rows are at least 44 px.
- **Keyboard.** New: `J` (next agent that needs you), `L` (collapse the list), `G` (walk mode), `H` (ambient mode).
  Esc closes one layer per press: dialog, request card, walk mode, ambient mode, then the selection. Keys typed into a
  field or a dialog no longer reach the office.

### Privacy

- **Settings → Privacy:**
  - **Hide project names** draws every room as "Room 1", "Room 2" and so on, and leaves out paths, in the office, the
    list, the details, the feed and the notifications. It doesn't hide task titles, commands or file names.
  - **Reset local data** clears what this browser saved (settings, sounds, the cached Boss profile). The server's
    profile is untouched.
- **Every field of the snapshot has a data class** (structure, opt-in, sensitive content, paths and identity, control),
  and a test fails when a field is added without one. It filters nothing today. It is the groundwork for letting
  someone else look at an office one day ([ADR 0012](docs/adr/0012-visitors-non-goals.md)).

### Post-processing on the highest tier

- **Ambient occlusion, bloom and SMAA on `high`** (Settings → Graphics quality, or `?quality=high`). A theme's
  `postfx` (`bloom` strength, `ao`) now takes effect there ([docs/themes.md](docs/themes.md)). The code loads only when
  `high` is picked: `low` and `medium` are unchanged and download nothing extra. The sky, the day and night levels and
  the tone mapping look the same as on `medium`.
- The pixel ratio cap on `high` is 1.5 while this chain runs (it was 2).

### Performance

- At 30 sessions in 6 rooms: 127 draw calls and about 520 k triangles on `medium` (budget: under 300 calls). People
  cost triangles, not draw calls. An eight-hour accelerated soak with the Boss on keeps the heap flat (+0.1 MB) and the
  Boss's tick under 0.2 ms per frame. Details and the software-rendering caveat: [docs/perf.md](docs/perf.md).

### Known

- **Needs your GPU.** The 60 fps check was done in software rendering only. Open `/?stats=1` on your machine
  (`&robots=1` to compare with the robot).
- A blink is faint at the closest office zoom on dark skin and not visible in the overview.
- **The five themes were refreshed** for the new light and the people (Cozy Cabin, Industrial Loft, Startup and
  Traditional Office in particular: lighter, warmer, with their own brightness floors in the golden-shot checks).
  Startup's neon moved from pink to violet so that the only pink in an office is an agent that needs you.
- The widget in the desktop app is still a status view: the Boss and walk mode are in the full window only.
- The Boss uses the page's own activity (not the system idle time) to know you are away.

## 0.1.0 — 2026-10-25

The first release: a 3D office in your browser that shows what your AI coding agents are doing, live.

### Watch your agents

- **Claude Code, Gemini CLI (≥ 0.65) and Codex** are supported, plus your own agents through the TypeScript and
  Python SDKs (or `POST /api/events`).
- **Rooms and characters:**
  - each project with an open session becomes a room, and each agent and subagent is a character;
  - agents type while working, raise a hand when they need you, and wait at their desk for a background command;
  - subagents carry their result to their parent, and characters leave when the session ends.
- **Panels:**
  - a sidebar with search;
  - details for each agent: current activity, tasks, subagents, timeline and stats;
  - a live activity feed and toasts;
  - plan-usage bars for Claude Code and Codex.

### Life and looks

- **Idle life:** idle agents hang out (TV, ping-pong, arcade, coffee, chats). Each has a personality, and some are
  friends or rivals.
- **Day and night** follow your local time.
- **Room effects:** rooms throw a party when a PR is opened or merged or a release is published, and sound an alarm
  on red CI.
- **Themes:** five built-in themes (modern, industrial loft, traditional, startup, cozy cabin), Halloween and holiday
  decorations, and your own theme packs ([docs/themes.md](docs/themes.md)).
- **Optional:** sounds, browser notifications, and a "(n) Agent Office" tab title when agents need you.

### Act from the office (off by default, local only)

Turn these on with `AGENT_OFFICE_INTERACTIVE=1`:

- approve or deny Claude Code's permission requests, and answer its questions;
- message Claude Code (with the `agent-office-messages` plugin), Codex and SDK agents;
- read any agent's conversation and browse recent sessions.

Read [docs/interactive.md](docs/interactive.md) for setup and risks.

### Run it

- **Windows desktop app:** `Agent-Office-Setup-<version>.exe` installs for your user (no administrator prompt, no
  Node.js needed). It has a full window, a small always-on-top **widget**, a tray icon that shows when an agent needs
  you, notifications, and a dialog to install the Gemini CLI, Codex and Claude Code hooks. Windows may warn about an
  unknown publisher: the installer isn't signed yet. See [docs/desktop.md](docs/desktop.md).
- **Install a release (command line):** download the `.zip` (Windows) or `.tar.gz` (Linux, macOS), unpack it, and run `install.ps1` or
  `install.sh`. It sets up an `agent-office` command and, on Windows, a Start Menu shortcut. Details are in the package's
  README.
- **From source:**
  - `npm ci && npm run build && npm start`;
  - `npm run demo` shows simulated agents.
- **In Docker:** `npm run docker:up`. It mounts only what the office reads, read-only, and publishes on 127.0.0.1
  only.
- **Hooks:** `npm run hooks:install -- --provider gemini-cli | codex | claude-code`, with backups and `uninstall`.

### Privacy and security

- **Local and read-only:** binds to 127.0.0.1, reads agent folders read-only, and never opens credential files.
- **No leaks:** masks secrets, and sends no telemetry.
- **Hardened page:** a strict Content-Security-Policy, CSRF and DNS-rebinding guards, and local-only interactive
  routes.
- **Threat model:** [docs/security.md](docs/security.md).

### Accessibility

- **Keyboard:** the panels work from the keyboard (arrow keys in the agent list).
- **Shapes as well as colors:** provider badges have shapes (●, ◆, ■, ▲).
- **Screen readers:** agent rows read as one sentence, and alerts are announced.
- **Motion:** reduced motion follows your system or a setting.

### Known limits

- Gemini CLI tool calls can't be approved from the office: its hooks can't approve
  ([docs/spikes/gemini-approvals.md](docs/spikes/gemini-approvals.md)).
- The 60 fps budget was checked in software rendering only; check `?stats=1` on your GPU
  ([docs/perf.md](docs/perf.md)).
- In Docker on Windows, the host paths don't exist in the Linux container; use `npm start` there.
