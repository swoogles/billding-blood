# For every agent working here

- Read README.md first: what's shared, and how to add an app. DEPLOY.md has the steps for Fly.
- Other agents push to `main` too. Work in a worktree, fetch and rebase before pushing or deploying, and deploy only what's on `main`.
- Always finish repository changes by testing, committing, pushing to `main`, and deploying production per `DEPLOY.md`. Verify the Fly release and `https://billdingsoftware.com/__health` before reporting completion. If blocked, report the blocker and which commit is live. The lead agent ships delegated work together.
  `node tools/ship.mjs ship`, run in your worktree, does all of this one branch at a time (`node tools/ship.mjs check` runs only the checks,
  with the browser suites your change can break; `--all` for every one). `ship` checks the same way, in `../bb-ship`, a worktree that
  stays so its build is warm; never remove it. `node tools/ship.mjs ship <branch>…` ships several as one.
- Other agents use the same Postgres too. Test and experiment on a database of your own, never on `billding_blood`: the browser tests make and drop theirs (`node e2e/all.cjs --changed` while working, or one suite by itself; `ship` runs the ones your change can break, and there's no need to run every one first), and `node e2e/copies.cjs make <what>` gives you one for anything else, with `node e2e/copies.cjs port` for a server of your own. Drop it when you're done.
- This repository is public: no secrets, family details or real people in code, tests or commits.

## Publish prototypes privately

For a standalone HTML prototype, use Tailscale Serve on the development Mac. Keep drafts outside the public repository.
Use a drawn dancer for Dance, never real footage. No secrets or personal details. Use inline scripts and styles and
`<link rel="stylesheet" href="/next/theme.css">` for the shared theme. The prototype server blocks external resources.

- `node tools/prototype.mjs ~/path/to/sketch.html` publishes one file, refreshes the theme, and prints its private HTTPS link.
  Use a short lowercase filename with digits or hyphens. The same filename updates the same link. Give the page a `<title>`
  for the index at `/`. Share the link with the requester only; anyone with tailnet access to this service can read it.
- To revise a published prototype, copy it from `~/Library/Application Support/billding-prototypes/site/` to a private draft,
  edit and republish. Remove its HTML file from `site/` to take it down. Keep this folder free of other files.
- A prototype alone needs no git commit, app build or Fly deployment. Never put it in `apps/*/public/` or enable Funnel.
  Changes to repository code, including the publishing tool, still follow the normal release process above.
- If unreachable, check `tailscale serve status` for HTTPS port 8443 forwarding to `127.0.0.1:18443`, and
  `launchctl print gui/$(id -u)/com.billdingsoftware.prototypes`. The Mac must be awake, logged in and connected.
  The LaunchAgent runs a copy of `tools/prototype.mjs --serve` in the folder above `site/`. After server changes,
  update that copy and run `launchctl kickstart -k gui/$(id -u)/com.billdingsoftware.prototypes`.

## Post a highlight when Blood shines

https://highlights.blood.billdingsoftware.com shows small pieces of this repository that show off the Blood language. **Adding to it is part
of finishing a piece of work, and nobody will remind you.** Before you say something is done, look back over what you wrote. If a piece of it is a
technique worth stealing, or models something so cleanly that the code is its own explanation, post it. One or two for a milestone is right,
and none is fine when nothing stands out. Not every commit has one.

What makes a good one:

- It shows something about the *language*: an enum that makes a wrong state impossible, `needs` and `fails` saying what a function touches, a `match`
  that reads like the rule, a linear type, a comprehension, a test that states a promise. Clever arithmetic isn't one.
- It isn't what another one already shows. Read the titles in `highlights/posts` first.
- Someone who has never seen this repository gets it from a phone, in half a minute.

How:

1. Commit and push the code first, so the link has a commit to point at.
2. Add `highlights/posts/<date>-<what-it-shows>.md`, in the shape of the ones there: a title that says the idea in plain words, `app:`,
   `source: <file>@<commit>`, a few sentences (70 words at most) on what it's for and what Blood does for it, then the code in one ```` ```blood ```` block.
   Copy the code exactly, 18 lines at most. A line of just `…` stands for some left out.
3. `node tools/highlights.mjs` checks that the code is in that file at that commit, and works out the link's line numbers.
4. If the highlight is something people do in an app (an Undo, a move, a check), have the page draw
   `v.el("i", key: "shine") { v => v.attr("data-shine", "<its id>"); v.attr("data-n", "${<a count that goes up each time>}") }`
   where it happens, so a drop in the bar leads them to it then (README.md, Highlights). If something already shines there, add
   your id to its `data-shine`, apart by a space: one thing on screen can be several highlights, and the drop offers each.
5. Say only what's true of the code shown. Commit, push, and deploy it with your next release, or now if there won't be one.

They also come up on the family's e-ink display, among the sayings and recipes.
