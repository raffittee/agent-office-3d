---
description: Assess this project's tier (T1 personal → T3 business-grade) and create or update .claude/team-profile.md with the team scaling settings
argument-hint: [optional: short description of the app and who uses it]
---

Set up (or re-assess) the senior team profile for this project.

1. Read `.claude/team/scaling-rules.md`, and `.claude/team-profile.md` if it already exists (keep its current `mode`, `tier`, `depth` and `max_cost` unless I change them).
2. Look at the codebase briefly (README, package/dependency files, auth, database schema, integrations) to infer what you can about the tier signals. Use $ARGUMENTS as extra context.
3. Ask me only about the signals you could not infer, in ONE short batch (use multiple-choice questions if available):
   - How many people will use it, and who are they?
   - What is the most sensitive data it stores?
   - What happens if it's down or loses data for a day?
   - Who maintains it?
   - How long should it live?
4. Determine the tier using the "highest tier where any row applies" rule. Show the filled-in signal table and your conclusion in one line.
5. Ask which scaling mode I want, with **auto** as the default and recommended option. Show the other modes (lean, full, manual, off) with one line each. Also ask whether I want a `max_cost` cap (default: none).
6. Write `.claude/team-profile.md` from `.claude/team/team-profile.template.md`, filled in. Set `assessed_on` to today.
7. Finish with a short summary: tier, mode, cap, the typical usage of an S and an M feature for this tier (from `.claude/team/cost-estimates.md`), and when to re-run `/team-setup`.
