---
# Copied to .claude/team-profile.md by /team-setup. Edit by hand or with /team-mode.

mode: auto          # auto | lean | full | manual | off
tier: auto          # auto (use "assessed_tier" below) | T1 | T2 | T3
depth: auto         # auto (follows tier) | light | standard | deep
max_cost: none      # none | low | moderate | high  (estimated Pro impact cap per run)

assessed_tier: T2   # written by /team-setup
assessed_on: 2026-12-09
---

# Team profile: Agent Office

## Tier assessment
| Signal | Answer | Tier it points to |
|---|---|---|
| Users | Just the owner (1–5). The GitHub repo is public and v0.1.0 has an installer, but that is incidental | T1 |
| Data sensitivity | Local only: masked agent activity, plus the owner's account email read from `.claude.json`. No accounts, database, payments or telemetry; binds to 127.0.0.1 | T1 |
| Money / reputation at stake | Nothing much if it breaks for a day | T1 |
| Availability expectation | A local tool; downtime is fine | T1 |
| Maintainers | Just the owner (with Claude) | T1 |
| Integrations | Hooks and file formats of three third-party CLIs (Claude Code, Gemini CLI, Codex) plus a custom-agent SDK | T2 |
| Lifespan | Hobby / experiment | T1 |

**Assessed tier:** T2 — by the "highest tier where any row applies" rule, from the three CLI integrations alone; every
other signal is T1. The owner chose T2 by the rule over a fixed T1.

## Re-tier when
- Down to T1: an integration is dropped, or reviews feel heavier than this hobby project needs (set `tier: T1`).
- Up to T3: the releases gain outside users who rely on it, the office starts sending data off the machine (remote
  access, cloud sessions), or another developer joins.
