# blood-web's browser runtime, for the blood-web apps (`apps/*`)

From [anomalyco/blood-web](https://github.com/anomalyco/blood-web) at
`84b98590412bd3a321cf437b4eb7f6838eec04ff` (MIT, `LICENSE`), the commit each `apps/*/client`
locks `pkg/web` to. The runtime and the Blood package must come from the same commit: they share
the `BWOP` wire format. These are the readable sources, not the `.min.js` bundles, so the build
needs no bundler.

| File | Upstream SHA-256 (`js/<file>` at that commit) | Here |
| --- | --- | --- |
| `blood-boot.js` | `3a886146ee204ddac173cb1be3222254d78cd057ebeceff6b6fe84d5b0b1d6e7` | unchanged |
| `blood-core.js` | `71757c218795363332b8c6576f3682df334a1d787a210e8bf65dd16a6676653a` | patched |
| `blood-net.js` | `655ce553503ddbc2d32c9dec441e692c73fa54d31390f8d287a1f544a7c3a3ed` | patched |
| `blood-motion.js` | `d95627bb71a637465db060f39cb02813fe87d87b8f114e15dcab589c650b75a9` | unchanged |

`blood-motion.js` loads only when an app uses springs (Lists and Bus do); every app's release carries it.

## The patch

`runtime.patch` is every change, as `diff -ru` against upstream, and each changed line says
`billding-blood patch`. The user approved it on 2026-12-29 (`BLOOD_WEB_PLAN.md`, H1), and offered it
upstream as [anomalyco/blood-web#66](https://github.com/anomalyco/blood-web/pull/66) (R2). That
version also gives `web.PointerEv` a `kind`. Keep this patch until a blood-web commit with #66 is
locked; then drop it, read `web.PointerEv.kind` in place of `highlights.client.Press`, and copy the
runtime unchanged.

- A route is `location.pathname + location.search`, not just the path. A link that changes only
  the query is a change. Without this, `?show=<id>` and `?screen=all` never reach Blood.
- The first route is the address the page opened on, sent when routing starts. Otherwise a
  client-only island has no way to learn it: `web.Env.path` and `query` are never filled.
- Pointer events end with one byte more, the kind of pointer (0 mouse, 1 touch, 2 pen).
  `web.PointerEv` ignores it; `highlights.client.Press` reads it, so only a finger swipes.

To check: in a clone of blood-web at that commit, `git apply <this folder>/runtime.patch`
leaves `js/blood-core.js` and `js/blood-net.js` identical to the files here.

To move to another commit: change `rev` in every `apps/*/client/package.blood`, copy those
files from it, apply `runtime.patch` again, update the table, and run
`apps/highlights/tests/runtime_smoke.cjs` and each app's suites.
