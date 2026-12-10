---
description: Show or change the team scaling mode (auto | lean | full | manual | off), fixed tier/depth, and usage cap
argument-hint: [auto|lean|full|manual|off] [tier=T1|T2|T3|auto] [depth=light|standard|deep|auto] [max_cost=none|low|moderate|high]
---

Arguments: $ARGUMENTS

1. Read `.claude/team-profile.md`. If it doesn't exist, say so and offer to run `/team-setup` first. If I only want to set the mode, create a minimal profile from `.claude/team/team-profile.template.md` with `assessed_tier` left as "unknown".
2. **No arguments:** show the current settings as a small table (mode, tier, depth, max_cost, assessed tier and date), then the five modes with one line each and their usage compared with auto (from `.claude/team/cost-estimates.md`). Mark the current mode. Don't change anything.
3. **With arguments:** update only the settings I gave and leave everything else untouched. Valid values:
   - mode: `auto` (default) | `lean` | `full` | `manual` | `off`
   - `tier=`: `auto` | `T1` | `T2` | `T3`
   - `depth=`: `auto` | `light` | `standard` | `deep`
   - `max_cost=`: `none` | `low` | `moderate` | `high`
   Reject anything else and show the valid values.
4. If a fixed tier is lower than `assessed_tier`, warn me in one line (e.g. "Assessed T3 but fixed to T1: security reviews will be lighter than the app's stakes"), but still apply it.
5. Confirm the new settings in one line and show what a typical M feature would now cost in usage.
