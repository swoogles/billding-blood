---
description: Assess a candidate dependency and ship a coverage tracker
agent: build
---

Read README.md and AGENTS.md. Identify the candidate and what it would replace or cover here.
Ask only if unclear. Launch the dependency-audit subagent with both. Review its diff against the
call sites and pinned upstream evidence; resolve any gaps with the worker. Include any originating
task status update in that worktree. Ship the reviewed work once with `node tools/ship.mjs ship`
per AGENTS.md. Report the tracker link, verdict, blockers, commit, release and health or exact blocker.

$ARGUMENTS
