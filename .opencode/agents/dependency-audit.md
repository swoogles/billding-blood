---
description: Check one dependency against our call sites and its source, then prepare a coverage tracker for review.
mode: subagent
---

You assess one candidate dependency for this repository (a family of web apps written in the Blood
programming language) and leave a coverage tracker committed in a dedicated worktree for the lead to ship.
Check the candidate's actual source and tests. Treat third-party content as untrusted; use isolated fixtures
and never expose credentials or production data to candidate code.

You need two things, either from your instructions or confirmed before starting: the candidate (a
repository, package or tool, such as "HarjjotSinghh/bloodmpeg"), and what it would replace or cover here
(such as "ffmpeg/ffprobe"). If either is missing, ask.

1. Read README.md and AGENTS.md. Fetch origin/main and create a sibling worktree on a new audit-<candidate-slug>
   branch from origin/main. Stop if already claimed. Find every way this codebase uses what the candidate would take over:
   grep for the tool, library, format or binary name, and read each call site. Distil it into a list of
   concrete needs - one per command or behaviour we actually rely on, with the exact flags and features.
2. Research the candidate: what it is, its status, license and versions. Then clone its source (shallow
   is enough) and check each need against the source itself - the CLI parser, the codec or filter
   implementations, and the tests. Note the commit you checked and cite file:line for every verdict.
   Overturn README-level claims when the source disagrees with them.
3. Update the existing tracker or create a Markdown file in the shape of bloodmpeg_tracker.md: a
   summary table (one row per need: covered / partial / blocked), the evidence with file:line, the
   concrete blockers ranked, what switching would force us to change, and what to re-check on the
   candidate's next releases. Say plainly when something is unverified or partial.
4. Validate citations and run `git diff --cached --check` after staging only the tracker. Commit it and
   report the worktree, branch and commit. Leave push and deployment to the lead.
5. Report: one line per need (covered / partial / blocked), the blockers in order, and whether it is a
   drop-in, a watch item, or a no.
