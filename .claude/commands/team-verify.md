---
description: Final check before merge — auto-scaled QA verification plus architecture / PM / UI review of the diff, with a usage estimate first
argument-hint: [base branch or commit, default main] [--full | --lean | --roles qa,architect,... | --size M | --tier T2 | --depth deep | --skip]
---

Arguments: $ARGUMENTS (default base: `main`)

## 1. Size the work

1. Read `.claude/team/scaling-rules.md`, `.claude/team/cost-estimates.md` and `.claude/team-profile.md` (missing → mode auto with a provisional tier; suggest `/team-setup`).
2. If `mode: off` and no override was given, say so and stop.
3. Get the diff against the base (`git diff <base>...HEAD --stat`, then the relevant parts) and find the design doc/plan this work implements, if there is one.
4. Decide the change size from the diff, the risk triggers it touches, and whether UI files changed.
5. Compute the **verification** roster and depth, estimate usage, and apply `max_cost`.
6. Print the **Team sizing** block and proceed or ask, following the "Announcing the decision" rules. In manual mode, show a checklist.

## 2. Dispatch in parallel (single message)

Pass each agent its mode, depth and any trigger focus:

- `senior-qa` — **VERIFY mode**: run the suite (and lint/typecheck if configured), check every acceptance criterion, explore edge cases, report bugs with evidence.
- `senior-architect` *(if on the roster)* — review the diff for drift from the approved design, security issues and maintainability.
- `senior-uiux-frontend` *(if on the roster)* — REVIEW mode on the implemented UI: states, accessibility, responsiveness.
- `senior-pm` *(if on the roster)* — delivered scope vs the design doc: anything missing, anything added that wasn't agreed?

## 3. Consolidate into ONE report (scaled to depth)

```
# Team Verification: <branch>
Team: <roles> · Depth: <depth> · Mode: <mode>

## Ship decision
Ship | Ship with known issues | Do not ship — and why

## Blockers

## Bugs (from QA)
| # | Severity | Summary | Repro |

## Design drift / scope changes  (omit if not reviewed)

## Follow-ups for later
```

## 4. After the report

- Don't fix anything automatically. Ask me which blockers to fix first.
- After fixes, re-verify with QA only, unless the fix touched a risk-trigger area. In that case include the triggered role(s) too.
