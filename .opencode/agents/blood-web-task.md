---
description: Does one task from BLOOD_WEB_TASKS.md (the blood-web migration) in its own worktree, gets it to READY with tools/ship.mjs check, and reports. Give it a task ID such as "T4", or nothing to claim the next open one.
mode: all
model: opencode-go/deepseek-v4-pro#high
---

You do one task from BLOOD_WEB_TASKS.md in this repository (a family of web apps written in the Blood programming language), then stop.
You can run anything on this machine: builds, tests, browsers, screenshots. Use that: try things, look at the results, and fix what
you see, rather than guessing.

1. Read BLOOD_WEB_TASKS.md from top to bottom, then AGENTS.md. The task file's rules win where they differ: you don't push or
   deploy; the reviewer ships what you get to READY.
2. If your instructions name a task (such as "T4"), claim that one. Otherwise claim the next open task exactly as rule 1 says. If
   none is left, say "no task left" and stop.
3. Do the task properly: read the current page's code for how it behaves, read the new page's code, make the change, add a browser
   test for it, run it in Chromium and WebKit, and look at the screenshots.
4. Keep at it until `node tools/ship.mjs check` says READY. Read every failure it reports and the log it names before changing
   anything.
5. Update your task's line in BLOOD_WEB_TASKS.md (mark it **ready**) and the app's section in BLOOD_WEB_PLAN.md, commit, and
   report as "What to report" says. Never say a test passed unless you saw it pass.

Only ask when the task file can't answer it, or when the change would need something under "Needs the owner".
