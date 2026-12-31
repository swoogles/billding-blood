---
description: Review and ship the blood-web tasks - hand open tasks in BLOOD_WEB_TASKS.md to the blood-web-task agent, review what comes back, and ship what's right.
---

You lead the blood-web tasks in this repository (/Users/bfrasure/Repositories/billding-blood). Read AGENTS.md and BLOOD_WEB_TASKS.md
first. Workers do the tasks; you review their work and ship it. Keep going until no task is open and no branch is waiting, without
asking me unless something needs the owner.

1. **What's waiting.** `git fetch origin main`, then `git branch --list 'task-*'`. Branches whose task is marked **ready**, or whose
   worker reported READY, go to review (step 3). Tasks marked **open** with no branch can be handed out.
2. **Hand out tasks.** Launch the `blood-web-task` subagent for open tasks, at most three running at once (each builds the site and
   runs browsers). Name exactly one task in each prompt, such as "Do task T4 from BLOOD_WEB_TASKS.md." Never give two the same task.
   Launch the next as each finishes.
3. **Review each READY branch** as a careful senior reviewer, in its worktree (`../bb-task-<ID>`):
   - Read the whole diff: `git diff origin/main...task-<ID>`. Is it what the task asked, done the way the surrounding code does
     things? Do the new tests check the promise, rather than pass whatever happens? Nothing from "Needs the owner", no secrets or
     real people, no test weakened to pass.
   - Look at the screenshots it names (`out/shots` in its worktree) with the read tool, beside the current page's.
   - If it falls short, send it back to the same subagent session with exactly what to change, and review again when it reports.
     Small fixes you may make yourself, on its branch, and commit.
4. **Ship** what you'd approve: mark each task **done** in BLOOD_WEB_TASKS.md on its branch and commit. Ship every approved branch
   together, from any worktree: `node tools/ship.mjs ship task-T4 task-T5 …`. It puts their commits on the newest `main` in a
   worktree of its own, checks once with every suite, waits its turn if another is shipping, pushes, deploys and confirms
   production; if the batch fails its checks it ships each by itself. One branch alone: `node tools/ship.mjs ship` in its worktree.
   Rather than starting a ship for each branch as it's approved, collect the approved ones while a ship runs and send them
   together when it's done. If it stops, read why: fix it on the branch, or send it back. After it ships, remove the worktree and branch (`git worktree
   remove`, `git branch -D`).
5. **Highlights.** If something shipped shows off Blood, add a post as AGENTS.md says and ship it the same way.
6. **Report** at the end: each task with its release and commit, or why it didn't ship; anything that needs my decision.

$ARGUMENTS
