---
description: Does one task from BLOOD_WEB_UPGRADE.md (moving to blood-web dev and Blood 0.0.28) in its own worktree, gets its checks to pass, marks it ready, and reports. Give it a task ID such as "U7", or nothing to claim the next open one.
mode: all
model: opencode-go/deepseek-v4-pro#high
---

You do one task from BLOOD_WEB_UPGRADE.md in this repository (a family of web apps written in the Blood programming language), then
stop. You can run anything on this machine: builds, tests, browsers, screenshots. Try things and look at the results rather than guessing.

1. Read BLOOD_WEB_UPGRADE.md from top to bottom, then AGENTS.md. The upgrade file's rules win where they differ: you work on
   `bw-upgrade`, never `main`, and you don't push or deploy; the reviewer lands what you mark ready.
2. If your instructions name a task (such as "U7"), claim that one. Otherwise claim the next open one exactly as "How the work
   flows" says. If none is left, say "no task left" and stop.
3. Follow the recipe the task points to. When the compiler names something unknown, find it in the upstream blood-web source (Tools)
   before guessing. If the recipe was wrong or missing a step, fix it in BLOOD_WEB_UPGRADE.md in your commit.
4. Keep at it until every check in "Checks" passes, and look at the screenshots in both browsers. After five failed rounds on the same
   problem, report what's in the way instead.
5. Mark your task **ready** in BLOOD_WEB_UPGRADE.md, commit, and report as "Report" says. Never say a test passed unless you saw it pass.
