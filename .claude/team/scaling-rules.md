# Team Scaling Rules

Single source of truth for deciding **which roles** review a piece of work and **how deep** they go.
Used by `/team-setup`, `/team-mode`, `/team-brainstorm`, `/team-review`, `/team-verify` and `/team-cost`. Edit this file to change the policy.

Settings live in `.claude/team-profile.md` (created by `/team-setup`). Usage estimates live in `.claude/team/cost-estimates.md`.

---

## Step 0 — Scaling mode

Read `mode:` from `.claude/team-profile.md`. If the file or the setting is missing, use **auto**.

| Mode | What it does | When to use it |
|---|---|---|
| **auto** *(default)* | Roster and depth come from the tier × size tables and risk triggers below. | Almost always. |
| **lean** | Starts from the auto roster, then keeps at most **2 roles** (priority: roles added by risk triggers → QA → Engineer → Architect → UI/UX → PM), lowers depth one level (never below Light), and skips the plan review gate. Risk-trigger roles are never dropped, even if that means more than 2. | Low on usage, near a limit, or a throwaway prototype. |
| **full** | Every applicable role at every gate for every change size, XS included, at the tier's depth. (UI/UX still only when UI changes.) | Critical releases, audits, or to learn how the full team behaves. |
| **manual** | Computes the auto recommendation and its estimated cost, shows it as a checklist, and you pick the roles (and optionally depth) every time. | You want full control. |
| **off** | No team gates at all. Roles run only when you call them by name. | Pure experiments, or a temporary pause. |

Optional settings in the profile:

- `tier:` **auto** (default, from the profile's assessment) or a fixed `T1` / `T2` / `T3`.
- `depth:` **auto** (default, follows tier) or a fixed `light` / `standard` / `deep`.
- `max_cost:` **none** (default) or `low` / `moderate` / `high`. If a run's estimated Pro impact (see `cost-estimates.md`) is above this cap, switch that run to **lean** automatically and say so. If lean is still above the cap, ask before dispatching.

Per-run overrides always beat the profile (see "Overrides" at the end).

---

## Two axes (used by auto, lean and manual)

- **Project tier** = the stakes of the *application*. Set once per project, revisited when the app grows.
- **Change size** = the size of *this piece of work*. Decided every time.

A bug fix in a business-grade app is still a small change. A big feature in a personal app is still a personal app. Both axes matter.

### Axis 1 — Project tier

Pick the **highest** tier where any row applies.

| Signal | T1 Personal / Tiny | T2 Team / Internal | T3 Business-grade |
|---|---|---|---|
| Users | 1–5 people you know | ~5–100, internal or one small client | External customers, public, or 100+ |
| Data | No sensitive data | Some personal data (names, emails) | Health, financial, payment, IDs, minors, or regulated data |
| Money / reputation | Nothing lost if it breaks | Inconvenience, some work lost | Revenue, contracts, legal or reputational damage |
| Availability | Downtime is fine | Should work during working hours | Expected always-on / has an SLA |
| Maintainers | Just you | 1–3 people | A team, or handed over to others |
| Integrations | None or one simple API | A few internal/third-party APIs | Multiple external systems, payments, SSO |
| Lifespan | Experiment / hobby | Months to a few years | Years, actively evolving |

### Axis 2 — Change size

| Size | Typical work | Rough effort |
|---|---|---|
| **XS** | Bug fix, copy/style tweak, config change, one function | < 2 hours |
| **S** | Small feature in one area, a new endpoint or screen | ≤ 1 day |
| **M** | Feature spanning several components (DB + API + UI) | 2–5 days |
| **L** | New module/system, major refactor, new integration, re-architecture | 1+ weeks |

When in doubt between two sizes, pick the larger one.

---

## Roster — design / plan review (`/team-review`)

| Size | T1 Personal | T2 Team / Internal | T3 Business-grade |
|---|---|---|---|
| **XS** | No review | No review | No review |
| **S** | Engineer | Engineer, QA, (UI) | Engineer, QA, Architect, (UI) |
| **M** | PM, Engineer, QA, (UI) | PM, Architect, Engineer, QA, (UI) | Full team |
| **L** | PM, Architect, Engineer, QA, (UI) | Full team | Full team |

**Plan review** (after `writing-plans`) uses the same roster, but only for **M and L in T2/T3, and L in T1**. Otherwise skip it unless a risk trigger applies, which keeps small projects cheap.

## Roster — verification before merge (`/team-verify`)

| Size | T1 Personal | T2 Team / Internal | T3 Business-grade |
|---|---|---|---|
| **XS** | QA | QA | QA |
| **S** | QA | QA, (UI) | QA, Architect, (UI) |
| **M** | QA, (UI) | QA, Architect, (UI) | QA, Architect, PM, (UI) |
| **L** | QA, Architect, (UI) | QA, Architect, PM, (UI) | QA, Architect, PM, (UI) |

**(UI)** = include `senior-uiux-frontend` only if the work adds or changes user-facing screens, flows, forms or components. "Full team" also follows this rule.

---

## Brainstorm overview (`/team-brainstorm`)

A step before the design doc for **new projects and M/L features**: each area gives its perspective on the raw idea, in parallel. XS and S changes skip it (use plain `superpowers:brainstorming`) unless you override.

### Lenses

| Lens | Agent | Covers |
|---|---|---|
| Product & scope | `senior-pm` | Problem, users, MVP, non-goals, milestones, assumptions |
| Architecture | `senior-architect` (focus: architecture) | Solution shapes, stack, components, hosting, security basics |
| Data | `senior-architect` (focus: data) | Entities, storage, privacy, retention, reporting |
| UX & design | `senior-uiux-frontend` | Users, journeys, screens, design direction, frontend approach |
| Engineering & delivery | `senior-engineer` | Feasibility, hardest parts, build vs buy, build order, effort |
| Quality & risk | `senior-qa` | Failure modes, quality attributes, test strategy, early validation |

### Roster (auto mode)

| Scope | T1 Personal | T2 Team / Internal | T3 Business-grade |
|---|---|---|---|
| **M feature** | Product, Architecture + Data (one run), (UX) | Product, Architecture, Data, Engineering, (UX) | All lenses |
| **L feature / new project** | Product, Architecture + Data (one run), Engineering, (UX) | All lenses | All lenses |

**(UX)** = only if the work has a user-facing interface. "All lenses" also skips UX when there is no UI.

### Lens risk triggers (add these lenses at any tier)

| If the idea involves... | Add |
|---|---|
| Personal or sensitive data (including children's or students' data), payments, health | Data + Architecture, and Quality & risk |
| Screens or user-facing flows | UX & design |
| Unclear goal, several stakeholders, or a hard deadline | Product & scope |
| New third-party integrations or unfamiliar technology | Architecture + Engineering |

### Depth

Same as the project tier: **Light** (T1), **Standard** (T2), **Deep** (T3). A risk trigger raises the depth of that lens by one level.

### Modes

- **auto**: the roster above.
- **lean**: Product + Architecture (with Data in the same run) only, at Light depth, plus trigger lenses.
- **full**: all lenses (UX only with a UI) at the tier's depth, for any scope.
- **manual**: show all six lenses as a checklist with the auto recommendation pre-ticked.
- **off**: no overview.

Flags for `/team-brainstorm`: `--full`, `--lean`, `--lenses product,arch,data,ux,eng,qa`, `--tier`, `--depth`, `--skip`.

---

## Risk triggers — always add these roles (all modes except off)

| If the work touches... | Add |
|---|---|
| Authentication, authorization, roles/permissions | Architect + QA (security focus) |
| Payments, health, financial or other sensitive personal data | Architect + QA (security & privacy focus) |
| Secrets, API keys, environment/infrastructure config | Architect |
| Database schema migration, data deletion or bulk data changes | Architect + QA |
| A new external API or third-party integration | Architect |
| A new user-facing flow or a public page | UI/UX |
| Unclear goal, several stakeholders, or a hard deadline | PM |
| Code with no existing tests | QA |

Triggers can add roles to an XS change. Example: a one-line change to a permission check in T1 still gets Architect + QA, and that XS change gets a short review.

---

## Depth — how thorough each reviewer is

In auto mode depth follows the **project tier**. Pass it to every agent you dispatch.

| Depth | Default for | What it means |
|---|---|---|
| **Light** | T1 | Max 3 concerns, only things that would really hurt. No risk register, ADR table or NFR checklist beyond basic security. Bullet points, under ~250 words. |
| **Standard** | T2 | The agent's normal output format. Prioritised and practical; skip sections that clearly don't apply. |
| **Deep** | T3 | Full output format plus: security & privacy review, compliance considerations, observability, rollback/migration plan, failure modes, handover documentation. |

A risk trigger raises depth by one level **for that role only**. Example: in T1, a reviewer added because of an auth trigger reviews at Standard depth.

---

## Overrides — the user always wins

Written in plain words or as flags on `/team-review` and `/team-verify`:

- "full team" / `--full` → full mode for this run.
- "lean" / `--lean` → lean mode for this run.
- "only pm and qa" / `--roles pm,qa` → exactly those roles.
- `--size M` / `--tier T3` / `--depth deep` → override the computed value for this run.
- "skip review" / `--skip` → no agents; note in the summary that the review was skipped by choice.

To change the default permanently, use `/team-mode`.

---

## Announcing the decision

Before dispatching, always print:

```
Team sizing
- Mode: auto (profile)        · Max cost: none
- Project tier: T2 Team/Internal (profile)
- Change size: M — touches DB, API and two screens
- Risk triggers: schema migration → Architect + QA
- Roster: PM, Architect, Engineer, QA, UI/UX   ·   Depth: Standard
- Skipped: none
- Estimated usage: ~350–450K tokens · Pro impact: High (~25–45% of a 5-hour session, reviewers on Sonnet)
  Cheaper option: lean → QA + Architect at Light (~80–120K · Moderate)
```

List skipped roles with a one-line reason, e.g. `Skipped: UI/UX (no UI changes), PM (scope is small and clear)`.
Always show the estimate and, when the impact is Moderate or higher, one cheaper option. Take the numbers from `cost-estimates.md`.

- **XS / S with Low impact:** announce and proceed.
- **M / L, 4+ roles, or High / Very high impact:** announce and ask "Proceed with this team?" before dispatching.
- **manual mode:** always ask, as a checklist of roles.

## When to re-tier the project

Run `/team-setup` again when user count, data sensitivity, money at stake or team size has clearly moved into a higher tier, for example when a personal tool gets its first external users or starts storing health data.
