---
name: resumable-plan
description: Create or resume a file-backed implementation plan with small testable tasks, dependencies, parallel worktrees and provider-specific worker models. Use for farmable plans, delegated batches, model tiering and interrupted handoffs.
---

## Choose the mode from the request

- **Plan**: write or revise the tracker, validate and publish it as below, and report the first batch. Stop before assigning implementation. Preserve completed IDs, evidence, unrelated gates and active claims.
- **Status**: reconcile evidence read-only and report what can run, what's in progress and what's blocked.
- **Run/resume**: respect the requested IDs and batch limit. Delegate only when authorized. Use the model policy below when the user requested these models (including by invoking a plan that specifies them explicitly); otherwise respect the host's model selection rules. A solo run follows the same ownership and completion rules.

## Write one durable tracker

Read repository instructions, current code, adjacent tests and prior plans. Link from the old plan and remove duplicate work. Record the goal, defaults vs open decisions, invariants, exclusions, test commands and stop conditions. Map each requirement to observable evidence. Define shared interfaces before dependent work. Assign risky decisions and integration to the lead; isolate physical tests and approvals as human gates.

Use this exact table header and one row per task. Use `-` for empty fields, comma-separated IDs for dependencies and comma-separated write areas for exclusion. Use the same area name for every writer of a shared file. A task should fit one focused review. Split anything that needs several unrelated changes.

```md
| ID | State | Needs | Role | Areas | Owner/branch | Evidence or next action |
|---|---|---|---|---|---|---|
| A1 | OPEN | - | worker | parser | - | Reject empty input |
| A2 | OPEN | A1 | lead | api | - | Review compatibility |
| A3 | OPEN | A2 | human | phone | - | Check on device |

### A1 — Reject empty input
Start in <file/symbol>. Change <bounded behavior>. Preserve <invariant>.
Verify with <command and positive/negative assertions>. Stop if <specific ambiguity>.
```

Give each ID a heading like A1. Include a dated append-only log: ID, transition, branch/model, tests, commit or blocker and precise next action. Keep private session IDs, credentials and personal data out of public files. Run `node <skill-directory>/ready.mjs <tracker>` after edits. Inspect actual diffs for overlap too. The script lists candidates; it cannot reserve them.

## Publish for `/billd`

Unless the user requests a draft, work from fresh `origin/main` in a new worktree. Put the tracker in a
tracked Markdown file. Include a resume instruction (`/billd <path>`), context that would otherwise be lost
with the chat, and any approved delegation policy. Use document order for sequential priority. Put unresolved
decisions behind explicit human or blocked prerequisites. Append its repository-relative path once to
`BILLD_QUEUE.txt` unless another priority was requested. Never duplicate the task states there.

Run `node .opencode/skills/resumable-plan/ready.mjs --queue` and check the first task makes sense.
Commit tracker, links and queue together; `node tools/ship.mjs ship` per AGENTS.md. Fetch again and verify
the tracker with `git show origin/main:<path>` and the queue with `node .opencode/skills/resumable-plan/ready.mjs --main`.
Report publication failures explicitly. `/billd` uses the sequential rules in `.opencode/commands/billd.md`;
the batch rules below apply to explicitly requested batch runs.

## Assign and resume

1. Fetch main. Read the tracker, log, branch list, worktrees and outstanding reviews. Reconcile before scheduling. `OPEN` requires every dependency `DONE`; `BLOCKED` requires recorded resolution; `human` requires actual human evidence. `CLAIMED` and `REVIEW` reserve their areas. Never infer abandonment from age. Inspect unfinished commits, dirty files and prior results; confirm the previous writer has stopped before taking over. If deployment failed, resume verification/deployment of the pushed change first.
2. One lead writes the tracker. Reserve each ID with an exclusive, deterministic branch/worktree from fresh main (`git worktree add -b plan-<slug>-<id> ../plan-<slug>-<id> origin/main` here). Skip existing claims. For multiple machines publish reservations through a shared coordinator before dispatch. Persist `CLAIMED`, owner, branch, base and next step before launch. Keep the lead's tracker commit on a separate branch. Use up to three disjoint workers by default. Never assign a dependent task on the strength of an unreviewed patch.
3. Use the subagent tool with `agent: general` and the verified `model` when authorized. Send each worker the absolute worktree, ID, full task, relevant constraints/interfaces, allowed files, checks, stop conditions and this instruction: “Read local instructions. Work only here. No delegation, tracker edits, push or deploy. Test and commit only your change. Return branch, SHA, files, commands/results, risks and next step; on blockage preserve work and explain.” Pass the task text even if the worktree predates the latest tracker.
4. Record `REVIEW` with evidence or `BLOCKED` with recovery instructions after each result. Review the diff, reproduce acceptance checks, inspect privacy and negative cases, request corrections on the same branch. Integrate only accepted changes under repository rules. Here workers run `node tools/ship.mjs check`; lead runs `node tools/ship.mjs ship <branches…>` and verifies Fly and health. Confirm each change actually landed (hashes can change). Mark `DONE` only with integration evidence; ship the tracker update too. Report shipped vs pending, blockers and next batch. Never claim a human check from simulation.

## Worker routing (OpenCode)

Read the lead's actual provider and model. Look up active chat IDs with `tools.opencode.models` before dispatch, own provider first. These are the preferred IDs; if absent, pause that route and report available matches. No silent paid provider changes.

| Lead | Worker |
|---|---|
| OpenAI Astra | `openai/gpt-6.2-sol` |
| Anthropic Claude Opus | `claude-agent/haiku` (or `opencode-go/claude-haiku-5-5` for an OpenCode Go Opus lead) |
| Either worker explicitly rate-limited (429 or provider rate-limit response) | `opencode-go/deepseek-v4-pro` |

For unknown leads ask for a route before model-specific dispatch. On a confirmed worker limit, record the limit and retry window, route remaining affected assignments during that window to DeepSeek, then retry the primary after cooldown. For interrupted work confirm the worker is idle, inspect its branch and uncommitted edits, and launch a **new** worker once with the same claim and a precise continuation. If fallback is unavailable or limited, checkpoint and block. Test failures, authentication errors, context limits and timeouts require diagnosis. Don't change models for them. A skill cannot intercept a suspended lead session: another authorized lead can resume from the tracker.
