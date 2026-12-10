---
description: Size the work, pick the right senior roles (auto-scaled by project tier and change size), show the usage estimate, then review a design doc or plan in parallel and consolidate the findings
argument-hint: <path to design doc or plan> [--full | --lean | --roles pm,qa,... | --size S | --tier T2 | --depth deep | --skip]
---

Arguments: $ARGUMENTS
If no path was given, use the most recently modified design doc or plan under `docs/`, and tell me which file you picked.

## 1. Size the work

1. Read `.claude/team/scaling-rules.md` and `.claude/team/cost-estimates.md`.
2. Read `.claude/team-profile.md` for `mode`, `tier`, `depth` and `max_cost`. If it doesn't exist, use mode **auto**, infer a provisional tier from the codebase, and suggest running `/team-setup` afterwards.
3. If `mode: off` and no override flag was given, say the team is off and stop.
4. Read the target document. Decide:
   - the **gate**: design review or plan review. If it's a plan review and the rules say to skip it for this tier/size, say so and stop unless I override.
   - the **change size** (XS/S/M/L) with a one-line reason
   - the **risk triggers** that apply
   - whether the work changes **UI**
5. Compute the roster and depth from the mode, tier, size, triggers and any override flags. Then estimate usage from `cost-estimates.md` and apply `max_cost`.
6. Print the **Team sizing** block exactly as described in `scaling-rules.md`, including the estimate, the skipped roles with reasons, and a cheaper option when the impact is Moderate or higher. If an overview exists, the cheaper option can also be "skip roles whose lens already ran in the overview" (T1/T2 only; at T3 never skip).
7. Proceed or ask, following the "Announcing the decision" rules. In **manual** mode, show the roles as a checklist (pre-ticked with the auto recommendation) and let me choose.

## 2. Dispatch

In a SINGLE message, dispatch the chosen subagents in parallel. Give each one:
- the file path and a 2–3 line project summary
- `Mode: REVIEW — do not edit any files.`
- `Depth: <Light | Standard | Deep>` (per role, since risk triggers can raise depth for one role)
- `Focus: <trigger focus, if any, e.g. "security & privacy — handles health data">`
- If a project overview exists under `docs/overview/` for this work, pass its path as extra context and tell reviewers not to repeat it, only to review the concrete document.

Agents: `senior-pm`, `senior-architect`, `senior-engineer`, `senior-uiux-frontend`, `senior-qa`.

## 3. Consolidate into ONE report

Scale the report to the depth. At Light depth, keep the whole report under ~300 words and drop empty sections.

```
# Team Review: <document>
Team: <roles> · Depth: <depth> · Mode: <mode>

## Team verdict
One line per reviewer: role — verdict — the single most important point.

## Conflicts between reviewers
Both positions + your recommendation. (Omit if none.)

## Must fix before moving on
Deduplicated, ranked; tag each with the role(s) that raised it.

## Should fix / consider

## Decisions I need to make
Numbered questions with options and the team's recommendation.

## Acceptance criteria (from QA, if QA reviewed)
```

## 4. After the report

- Do NOT edit the document yet. Wait for my decisions.
- After I answer, update the document, summarise the changes briefly, and continue with the next Superpowers step: writing-plans after a design review, execution after a plan review.
- If I re-review after edits, dispatch only the roles whose must-fix items were addressed, unless I ask for the full roster again.
