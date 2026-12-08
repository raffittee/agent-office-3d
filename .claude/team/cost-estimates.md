# Team Usage Estimates (reference: Claude Pro)

> **These are planning estimates, not measurements.** Anthropic does not publish Pro limits as token counts, and real usage depends on your codebase size, document length, model and time of day. Treat every number here as a starting point, then calibrate it with your own data (see "Calibrate" at the end) and edit this file.

## How Pro usage works (relevant parts)

- Pro has a **rolling 5-hour session limit** plus a **weekly limit**. Claude chat, the desktop app and Claude Code all draw from the same allowance.
- Every subagent sends its own requests on top of the main conversation. **Five reviewers in parallel use roughly five times the allowance, just faster.**
- Each fresh subagent pays a startup cost (system prompt, tool definitions, reading the codebase) before it does any useful work.
- Pro sessions are reported to drain faster during peak hours: **weekdays 5–11 a.m. Pacific Time, which is 8 p.m.–2 a.m. in Manila (PHT)** in winter. The weekly limit is not affected. Big team runs are cheaper outside that window.
- Check your real usage any time with `/usage` in Claude Code.

## Working assumptions

| Assumption | Value used below |
|---|---|
| Reviewer model | **Sonnet**: the kit's default for PM, Architect and QA. Engineer and UI/UX use `inherit` (they also implement), so if your session runs on Opus their reviews count at the Opus rate. |
| A full Pro 5-hour session | **≈ 1M tokens of Sonnet subagent work.** This is a rough guess to make the percentages concrete. Replace it with your calibrated number. |
| Opus instead of Sonnet | Uses the allowance faster; plan for **~1.5–2×** |
| Haiku instead of Sonnet | Uses the allowance slower; plan for **~0.3–0.5×** |

## Per-agent estimates (Sonnet, total tokens including cached input)

| Activity | Light (T1) | Standard (T2) | Deep (T3) |
|---|---|---|---|
| One reviewer (design or plan) | 30–50K | 50–90K | 90–150K |
| QA in VERIFY mode (runs tests) | 40–70K | 70–120K | 120–200K |
| One diff reviewer at verify (Architect / PM / UI) | 30–50K | 50–80K | 80–130K |
| Main session: sizing + consolidation | 15–25K | 20–35K | 30–50K |

## Pro impact bands

| Band | Share of one Pro 5-hour session | Meaning |
|---|---|---|
| **Low** | < 10% | Run freely. |
| **Moderate** | 10–25% | Fine a few times per session. |
| **High** | 25–50% | One or two of these per session, plus your actual coding. |
| **Very high** | > 50% | May hit the 5-hour limit. Consider lean mode, Haiku for some roles, or Max. |

---

## Design review (`/team-review`) — auto mode

| Size | T1 Personal (Light) | T2 Team (Standard) | T3 Business (Deep) |
|---|---|---|---|
| **XS** | — no review | — no review | — no review |
| **S** | 1 role · 45–75K · **Low** | 2–3 roles · 120–300K · **Moderate–High** | 3–4 roles · 300–650K · **High–Very high** |
| **M** | 3–4 roles · 105–225K · **Moderate** | 4–5 roles · 220–490K · **High** | 4–5 roles · 390–800K · **Very high** |
| **L** | 4–5 roles · 135–275K · **Moderate–High** | 4–5 roles · 250–500K · **High** | 4–5 roles · 400–800K+ · **Very high** |

The plan review gate costs about the same again, but only runs for M/L in T2/T3 and L in T1.

## Verification (`/team-verify`) — auto mode

| Size | T1 Personal (Light) | T2 Team (Standard) | T3 Business (Deep) |
|---|---|---|---|
| **XS** | QA · 50–85K · **Low** | QA · 85–145K · **Low–Moderate** | QA · 150–250K · **Moderate** |
| **S** | QA · 50–85K · **Low** | QA (+UI) · 85–225K · **Moderate** | QA, Architect (+UI) · 230–510K · **High** |
| **M** | QA (+UI) · 55–135K · **Low–Moderate** | QA, Architect (+UI) · 140–315K · **Moderate–High** | QA, Architect, PM (+UI) · 310–640K · **High–Very high** |
| **L** | QA, Architect (+UI) · 85–185K · **Moderate** | QA, Architect, PM (+UI) · 190–400K · **High** | QA, Architect, PM (+UI) · 310–640K · **High–Very high** |

## Brainstorm overview (`/team-brainstorm`) — auto mode

Per lens run (Sonnet): Light 25–45K · Standard 45–80K · Deep 80–140K. The main session adds 15–25K / 20–40K / 40–60K for framing the idea and writing the overview.

| Scope | T1 Personal (Light) | T2 Team (Standard) | T3 Business (Deep) |
|---|---|---|---|
| **M feature** | 2–3 runs · 65–160K · **Low–Moderate** | 4–5 runs · 200–440K · **Moderate–High** | 6 runs · 520–900K · **Very high** |
| **L feature / new project** | 3–4 runs · 90–205K · **Low–Moderate** | 6 runs · 290–520K · **High** | 6 runs · 520–900K · **Very high** |

- **lean:** about 65–115K (Product + Architecture/Data at Light).
- The overview is **not** included in the whole-feature totals below. Add it if you use it.
- To avoid paying twice at T1/T2: after a full overview, run the follow-up design review with `--lean`.
- It runs once per project or big feature, so it's usually a smaller cost than the reviews you do repeatedly.

---

## Other modes, compared with auto

| Mode | Usage vs auto | Notes |
|---|---|---|
| **lean** | ~30–50% of auto | Max 2 roles (plus risk-trigger roles), one depth lower, no plan review. Typical run: T1 45–110K · T2 70–180K · T3 120–300K. |
| **full** | ~1–2.5× auto | Biggest difference on XS/S changes and in T1, where auto would use few roles. |
| **manual** | Whatever you pick | The estimate is shown before you confirm. |
| **off** | ~0 | Only the roles you call by name. |

## What a whole feature costs in team overhead (auto mode)

Design review + plan review (where it applies) + verification. **Implementation is not included**: that is the normal Superpowers execution cost, and it is often larger than all the reviews combined.

| Feature | T1 | T2 | T3 |
|---|---|---|---|
| XS bug fix | ~50–85K · Low | ~85–145K · Low–Moderate | ~150–250K · Moderate |
| S feature | ~95–160K · Moderate | ~205–525K · Moderate–High | ~530K–1.2M · Very high (spread over 2 sessions) |
| M feature | ~160–360K · Moderate–High | ~580K–1.3M · Very high | ~1.1–2.2M · Very high (multiple sessions) |

**What this means on Pro:**
- **T1** (1–5 users) fits Pro comfortably, even for medium features.
- **T2** fits Pro if you spread the gates across sessions, e.g. design review today and verification tomorrow.
- **T3 full-team work is tight on Pro.** Use lean mode for small changes, put the PM and UI/UX reviewers on Haiku, run each gate in a fresh session, or consider Max for business-grade projects.

## Ways to cut usage

1. Use **lean** mode, or set `max_cost: moderate` in `.claude/team-profile.md` so expensive runs downgrade automatically.
2. Put cheap roles on Haiku: set `model: haiku` in `senior-pm.md`, or for Light-depth reviews in general.
3. Keep design docs short. Every reviewer reads the whole document.
4. Run big gates outside peak hours (see above), in a fresh session (`/clear` first).
5. Don't re-run the whole team after small edits. Re-run only the role whose concern you addressed (`--roles architect`).

---

## Calibrate (recommended after your first 5 team runs)

1. Before a team run, note the session % from `/usage`.
2. After the run, note it again. Optionally run `npx ccusage@latest` to see token totals.
3. Add a line to `.claude/team/cost-log.md`:
   `2026-12-07 | T1 | M | auto | PM,Eng,QA | Light | /usage 12% → 27% (+15%)`
4. After about 5 runs, compare with the tables above, then update the "full Pro 5-hour session ≈ …" assumption and the bands in this file. The announcements in `/team-review` and `/team-verify` will then use your real numbers.
