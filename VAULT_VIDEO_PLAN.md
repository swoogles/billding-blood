# Vault: share and replay long HD videos

## Resume here

In OpenCode: `@resumable-plan run one batch from VAULT_VIDEO_PLAN.md using its worker models`.
For one task use `/billd VAULT_VIDEO_PLAN.md V02` (replace the ID; run as lead, honor dependencies).
Read README.md, AGENTS.md and [.opencode/skills/resumable-plan/SKILL.md](.opencode/skills/resumable-plan/SKILL.md).
Run `node .opencode/skills/resumable-plan/ready.mjs VAULT_VIDEO_PLAN.md`. The table and log are authoritative.
The lead records claims on `plan-vault-video-<ID>`, reviews and ships. Workers never update this file.
For delegation use Opus → Haiku, Astra → Sol, confirmed rate limit → DeepSeek V4 Pro via OpenCode Go,
with the exact IDs and recovery rules in the skill. Keep auth decisions and release gates with the lead.
Split a task before assignment if its interfaces remain unclear. Preserve the first release checks in [VAULT_PLAN.md](VAULT_PLAN.md).

## What people should experience

1. Share one video with named, verified recipients. A forwarded invitation alone grants nothing.
   Proposed defaults: seven days, individually revocable, no Vault membership required. Existing anyone links
   stay usable until expiry/revocation; creating one is an explicit, separately labelled choice.
2. Show duration, size, resolution when known, **Watch now** and **Save to device** together.
   No install. Stream on play when there's no saved copy. Explain that a saved original can be kept and
   forwarded even after access ends. No automatic full download on open.
3. Prefer a user-visible local file with a reusable handle where supported. Else offer a browser download
   and **Use existing file**; optionally **Keep in this browser** for automatic reuse where quota permits.
   Avoid two copies by default. Explain where each lives, how to remove it and whether resume is available.
4. **Promise:** after access is checked, a readable verified complete copy plays, seeks, changes speed and
   loops with zero remote media requests, even after revisiting. Metadata/auth requests are allowed.
   Browsers cannot silently search Downloads. Permission, eviction, file moves, origin/profile and device
   changes can break automatic reuse. If local access fails, offer reconnect, pick file, resume or explicitly
   stream. Show this choice on a fresh browser too. Never silently fetch after a known save or local failure.
   Outside Vault, an exported file works offline. Inside Vault require fresh authorization on reopen;
   no offline sign-in or guaranteed background transfer. A PWA is optional.
5. Use the same `web/film.js` as Dance for members and named recipients. Choose arbitrary start/end,
   drag, preview, adjust either end by one second (fine 0.1 s), repeat, stop, resume and clear.
   Keep original audio. No beat grid, counts, backing track or recipient clip creation. A loop can be
   longer than the 15-minute export cap. Keep member clip export limits unchanged.

## Test keys and boundaries

Use synthetic media and disposable databases only. **S** = `node e2e/vault_server.cjs`;
**M** = `node e2e/multipart.cjs`; **V** = `node apps/vault/build.mjs` then
`node apps/vault/tests/preview.cjs` in Chromium and with `BROWSER=webkit`;
**D** = `node apps/dance/build.mjs` then `node apps/dance/tests/film.cjs` and
`node apps/dance/tests/film_counts.cjs`. Run `blood test <changed Blood file>` as applicable and
`node tools/ship.mjs check` before review. Add assertions to the named suites or register new ones
in `e2e/all.cjs`. No production media, private URLs, tokens or identities in evidence. No Vault MCP.
Keep bytes between browser and bucket. No whole-file buffering, `fetchWhole`, giant IndexedDB blobs,
or reliance on HTTP cache for local replay. Preserve Dance's existing storage and playback.

| ID | State | Needs | Role | Areas | Owner/branch | Evidence or next action |
|---|---|---|---|---|---|---|
| V01 | OPEN | - | lead | contracts | - | Settle access and media identity |
| V02 | OPEN | - | worker | player,dance-tests | - | Configurable time nudge |
| V03 | OPEN | - | worker | multipart | - | Prove large upload arithmetic |
| V04 | OPEN | - | worker | bucket-tests | - | Measure media bytes |
| V05 | OPEN | V01 | worker | grants,migrations,server-tests | - | Grant lifecycle |
| V06 | OPEN | V05 | lead | grants,auth,server-tests | - | Recipient access boundary |
| V07 | OPEN | V06 | worker | vault-ui,vault-tests | - | Share and revoke |
| V08 | OPEN | V06,V04 | worker | grants,server-tests | - | Renewable media descriptors |
| V09 | OPEN | V01,V04 | worker | local-store | - | File handles and quota |
| V10 | OPEN | V09,V08 | worker | transfer | - | Resume range writes |
| V11 | OPEN | V09,V02 | worker | player,dance-tests | - | Local source before stream |
| V12 | OPEN | V08,V11,V07 | worker | vault-ui,vault-tests | - | Recipient player and stream renewal |
| V13 | OPEN | V10,V12 | worker | vault-ui,vault-tests | - | Save, reconnect and remove |
| V14 | OPEN | V13 | worker | vault-tests,bucket-tests | - | Prove zero media requests |
| V15 | OPEN | V14,V03 | lead | contracts | - | Check release prerequisites |
| V16 | OPEN | V15 | worker | migrations,multipart,server-tests,vault-ui,vault-tests | - | Raise cap together |
| V17 | OPEN | V16 | human | devices | - | Physical device evidence |
| V18 | OPEN | V17 | lead | docs | - | Close out with measured limits |

### V01 — Freeze the contracts
Read `server/vault_shares.blood`, `server/vault.blood`, `server/gate.blood`, `server/auth.blood`,
`web/files.js`, `web/film.js` and `apps/vault/public/adapter.js`. Append a contract section here with
exact routes, response shapes, verified identity source, migration ownership, expiry/revocation rules,
module names, function signatures and test fixtures for V05–V13. Review against the five promises above.
Require an immutable version and trustworthy content verification for reselected files (size/name and
multipart ETag alone are insufficient). Specify a bounded-memory verification path for legacy items;
if unavailable offer explicitly user-selected local playback separately, never silently associate it.
Check signed GET range/CORS support and local file API availability. Block unsupported guarantees.

### V02 — Configure one-second adjustments
In `web/film.js` make coarse adjustment an optional per-film setting defaulting to today's 0.5 s.
Use it for both end controls, labels and coarse keyboard actions. Keep fine adjustment, free dragging
and minimum length separate. **D**: exercise default and 1 s on both ends, clamp at zero/duration,
keep existing counts and music. V12 supplies the Vault option.

### V03 — Exercise 20 GB without enabling it
Extend `server/vault_uploads_tests.blood` and `e2e/multipart.cjs` with simulated parts for
20,000,000,000 bytes. Check first, last, extra, >4 GiB offsets, pages beyond 1,000 parts,
missing/retried parts and completion order. **M** plus Blood tests. Record any failures as prerequisite
fixes before V15. Leave production limits alone.

### V04 — Count transfers
Extend the local bucket in the `e2e/harness.cjs` test infrastructure with resettable per-object
request, range and byte counters, forced interruption and expiry. Extend `hold` and reuse `signedAfter`.
Use a separate fixture test (leave `e2e/multipart.cjs` to V03): prove 206 byte counts,
an interrupted read and a refused expired request are distinguishable. Keep signed query strings out of logs.

### V05 — Store one grant per recipient
Add a forward migration under `migrations/vault/` and server grant helpers alongside `vault_shares.blood`.
Bind one item to one verified identity per grant. Test duplicate creation, independent expiry/revoke,
trash and restore without resurrecting grants, and deletion. **S** with disposable rows. No public route yet.

### V06 — Enforce recipient identity
Implement V01's manage and recipient routes around V05. Only unlocked members manage grants.
Reuse sign-in with safe return to a single item. Verify identity on every grant lookup and renewal.
**S**: signed out, wrong account, forwarded link, expired, revoked and trashed all deny media;
right account sees only that item and cannot list, mutate, clip or share Vault items. Check no identity
enumeration, no token logging, no-store, referrer policy, and existing public-link semantics.

### V07 — Pick recipients
In `apps/vault/client/` and `apps/vault/public/adapter.js` extend Share and Shared links.
Default to specific people, validate recipient input, provide a shareable invitation per grant,
show expiry and saved-copy warning, revoke one at a time. **V**: two recipients, one revoked,
cancel and error recovery, public link requires explicit selection. Keep new flow hidden until V12.

### V08 — Issue fresh playback and download URLs
Use `server/vault_shares.blood` and `server/bucket.blood` for V01's descriptors for members and grantees.
Supply version, bytes, MIME, safe filename, dimensions/duration when known and short expiry.
**S**: range after expiry with fresh authorization, attachment headers, invalid grant refused.
Document the remaining lifetime of already issued URLs. Keep public links separate.

### V09 — Remember local sources
Implement V01's shared storage module under `web/`. Feature-detect reusable file handles,
file input and origin-private storage. Scope metadata by origin, account, item and version.
Track partial vs complete, permission status and verified identity. Estimate space, handle quota
errors, clean stale partials and provide removal. Test with synthetic files: changed same-size file,
denied permission, low space, cleared storage, sign-out and different account. No remote reads.

### V10 — Resume a large save
Implement the shared transfer module under `web/`. Stream bounded ranges to a resumable sink;
checkpoint only durable bytes. Prevent concurrent writers. Renew via V08, verify 206, Content-Range,
version, length and final integrity. Handle 200/416, changed source, interruption, pause, cancel,
quota and revocation safely. Test against V04: restart after reload and expiry requests only missing
ranges; no appending a whole response or exposing incomplete files. Simulate offsets above 4 GiB.
If a sink cannot preserve partial writes, label it as a browser-managed download without promised resume.

### V11 — Play a local file
Add a local source to `web/film.js` using a file-backed object URL. Resolve before assigning remote
`src` or preload. Disable stream retries and expiry refresh in local mode. Release URLs/listeners
on close, lock, source change or error. **D** plus a local fixture: seek, loop, switch speed and
trigger read failure without network fallback. Preserve Dance's kept-file path.

### V12 — Wire both viewers
Use `apps/vault/client/vault.blood` and `apps/vault/public/adapter.js` to configure V02 and V11.
Serve named recipients a minimal page using the shared player and V08, with no member controls or
library data. Show Watch and direct Save with size. Enable V07. **V**: loop a non-round interval,
renew an expired stream mid-loop preserving position, boundaries, speed and pause state; stop on denial.
Check original audio, member clip controls and recipient isolation. Keep legacy anonymous shares minimal.

### V13 — Make reuse obvious
Connect V09–V10 to both viewers. Show save destination, progress, pause/resume, cancel, remove,
saved status and reconnect. Recheck authorization and resolve local before playing. A repeated Save
offers the existing file. Lock releases playback; sign-out clears private references and browser copies,
never deletes exported files. **V**: run through supported handle, browser storage and file-picker
fallback paths, denial, low space and account change. Explain mobile Downloads/Files behavior.

### V14 — Enforce the replay promise
In `apps/vault/tests/preview.cjs` reset V04 counters after saving. Reopen in a fresh page with
browser HTTP cache disabled, seek far apart, repeat a subsection ten times, change speed and reload.
**V**: assert zero bucket video requests including preload for both roles, and after manual reconnect.
Simulate missing permission, eviction, stale version and revocation. No auto-stream; explicit stream
works only when authorized. Verify interrupted save requests only missing bytes after retry.

### V15 — Review before increasing cost
Lead records V03, V10 and V14 results here. Verify actual bucket limits, range headers/CORS,
multipart pagination, client/WASM numeric widths, memory bounds, timeouts, cleanup and rate limits.
Use a controlled test bucket with synthetic data and authorized costs only. Check `web/files.js`
and share-in staging for extra copies. Split blockers into new prerequisite rows before enabling 20 GB.

### V16 — Raise the original limit
New forward migration replacing the `vault.uploads.bytes` check from V2; preserve old rows.
Update `server/vault.blood`, `apps/vault/client/vault.blood` (`MOST`), `view.blood`, validation and
tests together. Keep the original full size and require multipart for large files. **S**, **M**, **V**:
0 rejected, old limit + 1 accepted, 20,000,000,000 accepted, one byte more refused before upload.
Test a pending older upload after migration. Avoid allocating a real 20 GB buffer.

### V17 — HUMAN: long playback and saving
Record browser/OS, available space, transfer bytes and result per case on Pixel Chrome, iPhone Safari
and desktop, ordinary browser first; compare installed mode where available. Use synthetic 30+ minute
HD and near-limit files on suitable storage. Try interruption, background/lock, Wi-Fi change, resume
after URL expiry, late seeks, loop adjustments, phone restart, reconnect, offline exported playback,
wrong recipient and revocation. Record unsupported cases explicitly. No automatic pass from CI.

### V18 — Publish supported behavior
Update README.md and VAULT_PLAN.md from measured results. Document destinations, resume limits,
privacy, platform exceptions, the new cap and recovery steps. Check all links and reconcile remaining
device issues with the original plan. Leave unresolved promises open with a reproducer.

## Log

2027-01-01 · Plan created. No implementation claimed. First independent tasks: V01–V04.
