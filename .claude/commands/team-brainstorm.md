---
description: Get a multi-perspective overview of a new project or bigger feature. Product, architecture, data, UX/design, engineering and quality each give their view in parallel, then one consolidated overview with the decisions you need to make
argument-hint: <your idea, or path to a rough brief> [--full | --lean | --lenses product,arch,data,ux,eng,qa | --tier T2 | --depth deep | --skip]
---

Idea: $ARGUMENTS

This is the first step for a new project or an M/L feature, before `superpowers:brainstorming` and before any design doc. Each lens is a different senior role looking at the same idea from its own area.

## 1. Frame the idea

1. Read the "Brainstorm overview" section of `.claude/team/scaling-rules.md`, `.claude/team/cost-estimates.md` and `.claude/team-profile.md`.
   - No profile yet: ask me 3 quick questions (who will use it, the most sensitive data it will hold, who maintains it), set a provisional tier, and offer to run `/team-setup` afterwards to save it.
   - `mode: off` and no override flag: say the team is off and stop.
2. If the project already has code, skim it (README, structure, stack, existing patterns) so the lenses build on what exists. If the folder is empty, skip this.
3. Write a short **idea brief** (max 10 lines): the problem, who it's for, what it should do, known constraints (time, budget, stack, devices, offline), and what is still unknown.
   - Ask me at most 3 quick questions, only if the answer would change the overall direction or which lenses run. Don't interview me: the lenses will raise more questions. If my idea is already detailed, ask nothing.
4. Decide the **scope**: new project, L, M, S or XS. For XS/S, say the overview isn't worth the usage and continue with `superpowers:brainstorming` instead, unless I override with a flag.

## 2. Pick the lenses and show the cost

Compute the lenses and depth from the mode, tier, scope, risk triggers and any flags (rules in `scaling-rules.md`, estimates in `cost-estimates.md`). Print:

```
Brainstorm sizing
- Mode: auto (profile)  · Tier: T1 (profile)  · Scope: new project
- Risk triggers: stores learners' personal data → Data + Architecture
- Lenses: Product & scope, Architecture + Data (one run), Engineering & delivery, UX & design   ·   Depth: Light
- Skipped: Quality & risk (T1, no trigger)
- Estimated usage: ~90–205K tokens · Pro impact: Low–Moderate
  Cheaper option (when Moderate or higher): lean → Product + Architecture/Data at Light (~65–115K)
```

Proceed or ask "Proceed with these lenses?" following the "Announcing the decision" rules. In **manual** mode, show all six lenses as a checklist, with the auto recommendation pre-ticked.

## 3. Dispatch in parallel (single message)

| Lens | Agent | Focus passed |
|---|---|---|
| Product & scope | `senior-pm` | product and scope |
| Architecture | `senior-architect` | architecture |
| Data | `senior-architect` | data |
| UX & design | `senior-uiux-frontend` | UX and design |
| Engineering & delivery | `senior-engineer` | engineering and delivery |
| Quality & risk | `senior-qa` | quality and risk |

When Architecture and Data both apply at T1, use ONE architect run with `Focus: architecture and data`.

Give every agent: `Mode: BRAINSTORM — no document exists yet; do not edit any files`, the idea brief, notes on the existing project (if any), its `Lens`, `Depth` (per lens, since risk triggers can raise one) and any trigger focus. Tell them they work independently and may disagree. That is useful.

## 4. Consolidate and save

Write ONE overview file to `docs/overview/YYYY-MM-DD-<short-name>-overview.md` (create the folder if needed). At Light depth keep it to about two pages.

```
# Project overview: <name>
Lenses: <list> · Depth: <depth> · Tier: <tier> · Date: <today>

## Idea brief

## The short version
5–8 lines: what we'd build, for whom, the recommended shape, and the biggest risk.

## Where the perspectives agree

## Where they disagree or pull apart
For each: the positions by lens + your recommendation.

## Perspectives
One condensed section per lens (their one-line take, recommendation, top risks).
Include the architecture and data sketches if the agents produced them.

## Proposed MVP and first slices

## Decisions I need to make
Numbered. Each with options and the team's recommendation.

## Open questions

## Decisions made
(Empty. Filled in after I answer.)
```

Be honest in "The short version": if the lenses together suggest the idea is too big for its tier or needs cutting, say so plainly and propose a smaller first version.

## 5. Present and continue

1. In chat, show: the file path, the lenses that ran, the top agreements, the conflicts with your recommendation, and the numbered decisions. Don't paste the whole file.
2. Do NOT start designing or building. Wait for my decisions.
3. After I answer, record them under "Decisions made" and update the MVP section if it changed.
4. Then, if Superpowers is installed, continue with `superpowers:brainstorming`. Tell it to use the overview file as its starting context and to ask only about what is still open, not to re-ask what the lenses already covered. Its design doc then goes through `/team-review` as usual. If Superpowers isn't installed, ask me whether to turn the overview into a design doc.
