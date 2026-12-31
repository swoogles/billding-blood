---
description: What's shipping, waiting to ship, passed its checks, or committed and not on main. Add --all for old worktrees too.
subagent: false
---

The shipping queue, from the newest main's `tools/ship.mjs queue`:

!`git fetch -q origin main && git show origin/main:tools/ship.mjs | node --input-type=module - queue $ARGUMENTS`

Show me that as it is. Then, in a sentence or two, point out only what needs someone: a lock whose process has ended,
a check that's stale because its branch moved on, or a branch that passed its checks and is waiting to be shipped.
Change nothing.
