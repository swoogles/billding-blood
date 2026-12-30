---
description: Lead the blood-web tasks - hand each open task in BLOOD_WEB_TASKS.md to the cheaper blood-web-task agent, then review, merge, test and ship what comes back.
---

You're the lead for the small blood-web tasks. Read AGENTS.md, BLOOD_WEB_TASKS.md and the "Resume here" part of BLOOD_WEB_PLAN.md.

1. List the tasks marked **open** that have no `task-<ID>` branch yet (`git branch --list 'task-*'`). Only these may be handed out.
2. Launch the `blood-web-task` subagent for each, at most three running at once (each builds the whole site and runs browsers).
   Give each a prompt naming exactly one task, such as "Do task T4 from BLOOD_WEB_TASKS.md." Never give two the same task. Launch
   the next as each one finishes.
3. When one reports, read its diff (`git diff origin/main...task-<ID>`) as a reviewer: only the files its task lists, tests that
   check what the task promises, nothing from the "For the lead only" list, no secrets or real people. If it falls short, send it
   back to the same subagent session with what to fix, or fix it yourself when that's quicker. If it reported a question, answer it
   if the task file settles it, and otherwise ask me.
4. Merge the good ones into one worktree of your own from the newest `origin/main`. Then do what AGENTS.md and the task file ask
   before shipping: `blood test`, `./build.sh`, `node e2e/all.cjs` on a database of your own (only `dance` may fail), commit, fetch
   and rebase, push to `main`, deploy per DEPLOY.md, and check the Fly release and https://billdingsoftware.com/__health.
5. Mark the shipped tasks **done** in BLOOD_WEB_TASKS.md, add a row to the handoff log in BLOOD_WEB_PLAN.md, remove the task
   worktrees and branches, and drop every task database (`node e2e/copies.cjs drop bb_task_<id>`).
6. Tell me what shipped (release and commit), what came back unfinished and why, and anything that needs my decision.

Don't take on anything under "For the lead only" or switch any app's `/` without asking me.

$ARGUMENTS
