---
description: Turn a feature description into a tested, queued plan on main for subsequent /billd runs.
agent: build
subagent: false
---

Create or refine a plan for this request: $ARGUMENTS

Load `resumable-plan` in Plan mode. Read README.md and AGENTS.md, fetch origin/main and use a fresh
worktree. Inspect BILLD_QUEUE.txt, related plans, source and tests. Preserve existing work and IDs.
If no goal was supplied and none is clear from context, ask for it.

Follow the skill's publication procedure. Give every task enough context for a fresh `/billd` session
to implement and verify it without this conversation. Ship the plan and its queue entry together.
Report the path, first eligible task, gates and main commit. Stop before feature implementation.
