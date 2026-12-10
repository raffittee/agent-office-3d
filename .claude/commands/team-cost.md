---
description: Estimate the Claude Pro usage of a team review/verify for this project — for a given change size, or for all sizes and modes
argument-hint: [optional: size XS|S|M|L, or a description of the planned change]
---

Arguments: $ARGUMENTS

1. Read `.claude/team-profile.md` (default: mode auto, tier unknown → ask or show all tiers), `.claude/team/scaling-rules.md` and `.claude/team/cost-estimates.md`.
2. **If I described a change or gave a size:** size it, check risk triggers, and show the same "Team sizing" block that `/team-review` would show, for the overview (brainstorm), review and verify gates, plus the whole-feature total. Then show a comparison:

```
| Mode   | Roles (review / verify) | Est. tokens | Pro impact |
| auto   | ...                     | ...         | ...        |
| lean   | ...                     | ...         | ...        |
| full   | ...                     | ...         | ...        |
```

3. **If there are no arguments:** show this project's tier row from the review, verify and whole-feature tables in `cost-estimates.md`, plus the mode comparison.
4. Always end with:
   - "Estimates assume reviewers on Sonnet and a Pro 5-hour session ≈ <value from cost-estimates.md>. Check real usage with /usage."
   - How many calibrated entries exist in `.claude/team/cost-log.md`. If there are 5 or more, offer to recalibrate `cost-estimates.md` from them.
5. Don't dispatch any agents. This command only estimates.
