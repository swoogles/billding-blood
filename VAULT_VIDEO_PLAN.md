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
| V01 | DONE | - | lead | contracts | plan-vault-video-V01 | Contracts below; signed 206 and browser probes, 7 tests passed. V02 next; V08/V10 must enforce storage gates. |
| V02 | DONE | - | worker | player,dance-tests | plan-vault-video-V02 | D and ship check passed (791 Blood, 34 browser suites). Both handles honor nudge; V12 sets 1 s in Vault. |
| V03 | DONE | - | worker | multipart | plan-vault-video-V03 | M and 3 Blood tests passed for simulated 20 GB; V04 next. V15 still needs controlled bucket evidence. |
| V04 | DONE | - | worker | bucket-tests | plan-vault-video-V04 | bucket_transfer passed Chromium and WebKit; use bucketStats(key) and resetBucketStats(key) in V10/V14. V05 next. |
| V05 | DONE | V01 | worker | grants,migrations,server-tests | plan-vault-video-V05 | vault V4 plus server/vault_grants.blood; S, 11 Blood tests and ship check passed. V06 (lead) wires identity and routes. |
| V06 | DONE | V05 | lead | grants,auth,server-tests | plan-vault-video-V06 | Member grant routes and recipient /watch, /api/vault/received; S all good, ship check passed. V07 and V08 next. |
| V07 | DONE | V06 | worker | vault-ui,vault-tests | plan-vault-video-V07 | Share to specific people, confirm with warning, revoke from Shared links; hidden unless window.vaultRecipients. V passed both browsers. V12 enables. |
| V08 | DONE | V06,V04 | worker | grants,server-tests | plan-vault-video-V08 | /media descriptors for members and recipients; links ≤300 s and grant-capped; version only after multipart. S 150 checks. |
| V09 | DONE | V01,V04 | worker | local-store | plan-vault-video-V09 | web/local-media.js; local_media passed Chromium and WebKit. V10 must lock per scope, measure write cost, avoid partial user files. |
| V10 | DONE | V09,V08 | worker | transfer | plan-vault-video-V10 | web/media-transfer.js; slice files in the V09 sink (256 MB: 8.5 s → 0.7 s); T both browsers. Join needs ~2× size free; V15 decides. |
| V11 | DONE | V09,V02 | worker | player,dance-tests | plan-vault-video-V11 | film.local, localError, keepOnStop in web/film.js; D plus film_local in both browsers. V12 wires Vault. |
| V12 | DONE | V08,V11,V07 | worker | vault-ui,vault-tests | plan-vault-video-V12 | Vault player nudge+keepOnStop+renewal; recipient /watch page (watch.js); V07 on. V both browsers. V13 next. |
| V13 | DONE | V10,V12 | worker | vault-ui,vault-tests | plan-vault-video-V13 | apps/vault/public/keep.js in both viewers; V save both browsers. V14 owes: lock test, two-account scene, watch@webkit Load-failed flake. |
| V14 | DONE | V13 | worker | vault-tests,bucket-tests | plan-vault-video-V14 | replay/failures/accounts suites: zero bucket requests on replay (Chromium); V13 gaps closed; watch@webkit flake fixed. V15 next (lead). |
| V15 | DONE | V14,V03 | lead | contracts | plan-vault-video-V15 | Reviewed; blockers split into V19–V23. Production range header exposure verified in V24. |
| V16 | DONE | V15,V19,V20,V23 | worker | migrations,multipart,server-tests,vault-ui,vault-tests | plan-vault-video-V16 | Originals up to 20,000,000,000 bytes: migration V5, shared vault.limits, single PUT ≤8 MiB. S M V passed. V17 next (human). |
| V17 | DONE | V16,V24 | human | devices | owner | Owner reported phone testing good (2027-01-01); per-case measurements not recorded. Open items in V18. |
| V18 | DONE | V17 | lead | docs | plan-vault-video-V18 | README Vault and Videos sections and VAULT_PLAN updated from measured results; open promises listed with reproducers in the log. |
| V19 | DONE | V15 | worker | multipart,server-tests | plan-vault-video-V19 | List 20 s a page, complete 120 s, client finish 240 s; lost completion publishes once. Timings unmeasured: V23. |
| V20 | DONE | V15 | worker | share-in,vault-ui | plan-vault-video-V20 | share-in refuses over shareMost or low room before staging; failed/cancelled sends drop it. Chromium-only worker paths. V16 raises shareMost with MOST. |
| V21 | DONE | V15 | worker | bucket-cors | plan-vault-video-V21 | Managed rule exposes Content-Range and Accept-Ranges, updated in place; 9 mocked tests. Not applied: V22. |
| V22 | DONE | V21 | human | bucket-ops | plan-vault-video-V23 | Owner authorized a controlled test bucket and experiments (2027-01-01). Production CORS moved to V24. |
| V23 | DONE | V22,V19 | lead | bucket-verify | plan-vault-video-V23 | Tigris: 20 GB shape lists in 2.6 s, completes in 1.8 s; range, expiry, V10 save pass from the Vault origin. Bucket destroyed. V16 next. |
| V24 | DONE | V23 | human | bucket-ops | - | Approved and applied in production. Rule readback and Vault-origin responses verified. |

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
Test a pending older upload after migration. Avoid allocating a real 20 GB buffer. The server refuses a
single-PUT ticket above the multipart threshold (8 MiB) and says so (V15: `vault_original` signs any
size; S3 refuses single PUTs over 5 GiB). Change the hard-coded cap in `vault_media_kind`, the
"up to 4 GB" copy, and `shareMost` in `web/apps/vault/app.json` (V20) too. Test 20,000,000,000 through the island (u64 from JSON) in **V**.

### V19 — Finish a large multipart upload within patience
Bucket calls share one 5 s budget (`PATIENCE_THERE`, `server/bucket.blood`), and finish lists
parts (1,000 a page, 3 pages for 20 GB's 2,385 parts) then completes, all inside the `FOR UPDATE`
transaction. Give list and `CompleteMultipartUpload` a patience sized for a 20 GB object (complete can
take tens of seconds), keep finish safe to retry (an object that exists already publishes, as
`vault_discard` does), and keep the client's 30 s control timeout consistent or longer for finish.
**S**/**M**: a stand-in bucket that delays complete by more than 5 s still finishes; 2,385 simulated
parts page correctly; a finish retried after a timeout publishes exactly once.

### V20 — Bound and clear share-in staging
`web/parts/share-in.js` copies every shared file into IndexedDB `shared-in` with no size or space
check, and only a successful send clears it, so a shared 20 GB video is a second full copy on disk
that can stay after a failure. Before staging, refuse files over the app's cap and check
`navigator.storage.estimate()`; say why on the page. Clear `shared-in` after a failed, cancelled or
over-limit send, or offer to drop it. **V**: oversize and low-space shares are refused without
staging; a failed send leaves nothing after dismiss; a normal share still uploads.

### V21 — Expose range headers in the CORS rule
`tools/bucket-cors.mjs` exposes only Content-Length and ETag, so V10 reads no `Content-Range` from a
real bucket and reports `unsupported`: Keep in this browser cannot work in production. Add
`Content-Range` and `Accept-Ranges` to the managed rule's ExposeHeaders, update
`tools/BUCKET_CORS.md` and `node --test tools/bucket-cors.test.mjs`. Do not apply it.

### V22 — HUMAN: apply CORS and authorize a test bucket
Operator reviews V21's printed before/after and applies it per `tools/BUCKET_CORS.md`. Authorize a
controlled test bucket (synthetic data only) and a cost ceiling for V23: about 6 GB uploaded once
(1,001+ parts of 5 MiB to cross a list page), a few range reads, then deletion.

### V23 — Verify on a controlled bucket
With V22's bucket and credentials kept out of the repository: from the Vault origin, a signed range
GET returns 206 with a readable Content-Range; an expired link is refused; a multipart upload of more
than 1,000 parts lists across pages and completes within V19's patience; abort leaves nothing billed;
V10 saves a synthetic file end to end. Measure list and complete times against V19's 20 s and 120 s,
and confirm a finish lasting over 60 s passes Fly's proxy and the server's own request handling to the
client (V19's 240 s). Record timings and costs, delete everything, then V16.

### V24 — HUMAN: apply the CORS rule in production
Only the operator holds production's bucket credentials. With them in the environment (never in
arguments or files), run `node tools/bucket-cors.mjs --bucket "$BUCKET_NAME"`; the managed rule's
ExposeHeaders should go from [Content-Length, ETag] to add Content-Range and Accept-Ranges, and nothing
else change. Then add `--apply "--confirm-bucket=$BUCKET_NAME"`. V23 proved the same rule on Tigris.

Applied with owner approval using the production app's storage connection. Readback confirmed only those
two exposed headers changed. From the canonical Vault origin, both the GET preflight (200) and a ranged
GET for a deliberately nonexistent key (404) exposed both headers. No video was read. V17 still needs
physical-device confirmation of a successful save and replay.

### V17 — HUMAN: long playback and saving
Record browser/OS, available space, transfer bytes and result per case on Pixel Chrome, iPhone Safari
and desktop, ordinary browser first; compare installed mode where available. Use synthetic 30+ minute
HD and near-limit files on suitable storage. Try interruption, background/lock, Wi-Fi change, resume
after URL expiry, late seeks, loop adjustments, phone restart, reconnect, offline exported playback,
wrong recipient and revocation. Share a near-limit video into Vault from each phone's share sheet
(V20: the worker buffers the whole body before its cap check). Record unsupported cases explicitly.
No automatic pass from CI.

### V18 — Publish supported behavior
Update README.md and VAULT_PLAN.md from measured results. Document destinations, resume limits,
privacy, platform exceptions, the new cap and recovery steps. Check all links and reconcile remaining
device issues with the original plan. Leave unresolved promises open with a reproducer.

## V01 contracts for V05–V13

### 1. One video per invitation (V05–V07)

V05 owns `migrations/vault/V4__video_grants.sql` and `server/vault_grants.blood`.
Use `vault.video_grants(id text primary key, item_id text references items(id) on delete cascade,
recipient text, made_by text, made_at timestamptz, expires_at timestamptz, revoked_at timestamptz)`.
Only `revoked_at` is nullable. Use a fresh random UUID per invitation. It locates a row; possession
grants no access. Index `(item_id,recipient)` unique where `revoked_at IS NULL`. In one transaction
lock the live video row, retire expired matches, and return the existing active grant unchanged on
duplicate creation. Otherwise insert for seven days by the database clock. Serialize trash on that
same row and revoke all grants alongside public links. Restore never clears revocation; reissue gets
a new ID. Purge cascades. No changes to auth grants, public links, past migrations or upload limits.
Helpers: `make_grant(item: str, recipient: str, who: str) -> Grant`, `active_grants() -> Vec<Grant>`,
`revoke_grant(id: str) -> ()`, `received_video(id: str, who: str) -> Option<GrantedVideo>`.
`Grant` carries the management fields below except `link`; `GrantedVideo` carries the joined
item metadata and grant expiry. Use `Db`, `DbFailed`, `Refusal` for invalid writes and random
IDs from `fresh_id`. V05 can test helpers through a disposable test driver before exposing routes.

V06: on the Vault host use `canonical_email` of `signed_in(config, req, "vault")` on every request.
The app session comes through `begin_ask`/`finish_ask` from verified Google email, verified primary
GitHub email or redeemed email sign-in. Dev login is a localhost fixture only. Never take the
viewer's identity from an invitation, request body or device record. For first-time nonmembers,
allow `may_get_link` before its membership check only for an unexpired signed Vault ask returning
exactly to `/watch/{grant}` and a matching active recipient. Keep mail throttling and identical
public replies. Recheck after sign-in. No directory lookup or automatic invitation mail.

* Member routes under `/api/vault` require `member` and `answer_vault`'s unlock check, including
  descriptor requests. Preserve same-origin write checks, 401/403 and 423 `{locked:true}`.
  `POST /items/{id}/grants` takes `{email}` (validate with `looks_like_email`, canonicalize);
  200 `{id,item,name,recipient,until,link}` (`until` UTC ISO 8601, `link` absolute from `site_url`
  plus `/watch/{id}`). Invalid input 400, missing/trashed/nonvideo 404. `GET /grants` → 200
  `{grants:[…]}` of that shape, active only, soonest expiry first. `DELETE /grants/{id}` → 204
  on revoking that one, 404 if absent or inactive. V07 defaults to specific people for video;
  show address and expiry before passing each link to `ops.share`. Keep creation hidden until V12.
  Explicit “Anyone with the link” retains `/links` and anonymous `/s/{token}` behavior.
* In `host.blood:app_at` dispatch only the Vault recipient GET routes before `member`.
  `GET /watch/{grant}` → 200 minimal HTML; signed out → 303 to `/auth/signin?return=` plus the
  encoded, reconstructed local watch path for a valid UUID. No user-supplied return target.
  `GET /api/vault/received/{grant}/media` → JSON below; signed out → 401. Join grant to item on
  each page, descriptor and renewal: exact canonical recipient, `expires_at > now()`, no revocation
  or deletion, video only. Wrong account, invalid, absent or inactive → identical 404 even for admins.
  No list, mutations, clip, member data, unlock refresh or MCP through this path. V06 can serve
  an authorized placeholder until V12; V08 adds the media response.
* Apply `Cache-Control: private, no-store`, `Referrer-Policy: no-referrer` on all new responses,
  including errors and redirects. Bypass worker caches. Use noindex, no framing, self scripts,
  restrict media/connect to self, blob media and configured bucket. Rate-limit recipient requests
  as for public shares (429). Generic empty errors except existing gate responses; outages 503.
  Exclude addresses, paths with IDs, auth parameters and signed URLs from logs and client reports.

### 2. Metadata and identity (V08)

`GET /api/vault/items/{id}/media` and the received route return 200
`{account,item,version,bytes,mime,name,width,height,duration,until}`. `account` is a stable
opaque account key (base64url HMAC under the signing key over `vault-local:` plus canonical email).
`bytes` is a positive safe integer, `name` a safe `download_name`, dimensions in pixels and
duration in seconds are numbers or null; `until` is grant expiry or null for members.
Show known metadata with **Watch now** and **Save to device**. Opening requests metadata only.
Keep existing `/file` unchanged.

On explicit action append `?use=stream`, `?use=save` (range GET), or `?use=download`
(`Bucket.download_at`, attachment). Return the same fields plus `{url,seconds}` compatible
with `linkTo`; sign for 300 s maximum, capped at whole remaining grant seconds (deny below one).
Reauthorize before issuing each URL. Revocation stops renewal immediately; a signed URL already
issued can start reads until its own expiry, and in-flight reads and exported copies can outlast it.
Explain that saved originals can be kept and forwarded.

Use `version = "v1:" + item` only for proven write-once originals. Never reuse an item ID or key.
V08 must establish finality: completed multipart with no further writes, or a sealed original
with no outstanding write capability. A 600 s single-PUT ticket can still write after confirmation;
row existence alone proves nothing. Where finality cannot be established, require a bucket immutable
version ID pinned in **every** signed GET (`"bucket:" + versionId`); if neither is available return
`version:null`, disable association and resumable save, allow only explicit stream, browser download
or unassociated local play. Reserve `items.multipart_complete boolean NOT NULL DEFAULT false`
in V05's migration. V08 sets it only in `vault_publish` on successful multipart completion.
Never infer it for legacy rows from size. No global full-file verification job.

For both new and legacy immutable objects, establish a trusted **device-local** reference on the
first explicit verified save. Read the entire authorized, version-bound HTTPS object in ordered
8 MiB ranges directly from storage. As in `sendParts`, SHA-256 each slice, then SHA-256 the
concatenated raw 32-byte digests in order, lowercase hex. Keep one slice plus digests. Store
the reference under the full scope below only after exact byte coverage and matching readback.
On every reopen or reselection recompute over the actual File snapshot, compare size and root,
then play that same snapshot. Never trust a name, timestamp, ETag, uploader-supplied fingerprint
or a digest computed only from a picked file. Without a trusted reference (including a fresh
browser or direct download), offer “Play selected file without verification” for this session
only. No silent binding, background comparison download or automatic fallback.

### 3–4. Local copies and transfer (V09, V10, V13)

Shared JS interfaces (async except `capabilities` and `transfer`). `d` is authorized metadata;
key records by `[location.origin,d.account,d.item,d.version]`. No signed links or email in storage.

* `web/local-media.js`: `capabilities()` → `{open,save,opfs,input,locks}` booleans;
  `resolve(d)` and `connect(d,fileOrHandle)` → `{state,file?,done}` with state `missing`,
  `partial`, `permission`, `changed`, `unverified` or `ready`; only ready supplies a verified File.
  `prepare(d,target)` → sink with `write(offset,bytes)`, `commit(done,digests)`, `finish(root)`,
  `abort()`; target is a user-selected handle or `"opfs"`. `remove(d)` and `clearAccount(account)`
  forget handles and delete owned browser copies/partials only. Never delete exports. Sweep inactive
  partials after seven days. Store metadata/handles in IndexedDB, never video blobs.
* Prefer a user-visible file. Test permission, handle persistence, writable close and reread;
  ask for permission only on a gesture. If safe staging and durable checkpoints are unavailable,
  offer browser download (no promised resume), **Use existing file** via file input, or opt-in
  **Keep in this browser**. Explain Downloads/Files, eviction and removal. Check quota including
  staging space; handle actual write failures. Never silently make a second copy.
* `web/media-transfer.js`: `transfer(d,target,renew,progress)` → `{result,pause,cancel}`;
  `result` resolves to `ready`, `paused`, `cancelled`, `denied`, `changed`, `quota`, `busy`,
  `unsupported` or `failed`. `renew()` returns a fresh save descriptor; `progress(done,total)`
  reports durable bytes. Resume by calling again. Require an exclusive Web Lock per scope and
  exclusive destination ownership. `sink.checkpoint()` → `{done,digests}` after rereading staged
  bytes. Recheck scope, size and committed slice hashes before resuming;
  truncate uncommitted tails. Use safe integer offsets, no bitwise arithmetic.
* Require 206 and readable `Content-Range: bytes start-end/total` exactly matching each request;
  bound streamed body length, reject short/extra data, 200 or 416. Renew before expiry or once
  on bucket 403, recheck identity/version and size; stop on denial or change. Flush/close each
  staged slice before committing its checkpoint and digest. Pause/interruption preserves durable
  progress; cancel discards staging. Publish only after full verification. Disable resume on sinks
  that expose partial exports or lack durable writes.
* V13 shares `apps/vault/public/viewer.js` with V12. `openViewer(path,role)` takes a metadata
  path and `"member"` or `"recipient"` and returns a controller with
  `watch()`, `save()`, `reconnect()`, `pause()`, `resume()`, `cancel()`, `remove()`, `close()`.
  Reauthorize online on reopen (including history restore) before resolving local state. Offer
  explicit stream and reconnect even on a fresh browser. A known save, failed local read or stale
  version requires a choice. Repeated Save offers the existing copy. Lock, denial and account
  change abort work and release playback across tabs; sign-out also clears private storage.

### 5. Shared player (V11–V12)

`films(options).show({...film,nudge:1,local:file})` uses a file-backed object URL exclusively;
`local` takes precedence over all preload, `stream`, retry and `fetchWhole` paths. On failure
call `options.localError()` and return to the choice. Revoke URLs and detach listeners on error,
replacement or `close(true)`. Only explicit streaming uses `{stream:true,path}` with `?use=stream`;
check renewed metadata against the open scope, preserve position, speed, loop and paused state.
Stop on denial. Keep Dance defaults. Vault uses original audio, no `within`, counts or song.
Support free drag, preview, ±1 s and ±0.1 s on both ends, stop retaining boundaries, resume and
clear independently (today Stop clears). No loop cap; member export remains 0.5–900 s.
Recipient page loads only the shared viewer/player, no member adapter, tools, actions or navigation.

### Fixtures and gates

* V05–V06 **S**: disposable member, two distinct `example.com` recipients, outsider, two videos
  and a photo. Race duplicate creates, expire one by SQL, revoke, trash/restore, purge and reissue.
  Test forwarded and wrong-host requests, fresh email sign-in, locked member and each denial above.
* V07/V12/V13 **V**: share separately, cancel/retry, revoke one, show unknown dimensions, loop
  1.3–4.7 s on synthetic video with audio, renew while paused and playing, test both roles and
  storage fallbacks. V11 **D** plus local read failure; assert zero bucket requests after resolve.
* V08 **S**, V09/V10 browser fixtures using V04: two 8 MiB slices plus 17 bytes, same-size
  one-byte substitution, expired URLs, malformed ranges, interrupted second slice, two tabs,
  quota/permission failure, eviction and account switch. Check only missing ranges on restart,
  simulate offsets above 4 GiB. V14 retains the full replay proof.
* Signed GET signs `host`, allowing Range. Local probe: `bytes=1-3` on six bytes returned 206
  and three correct bytes; Chromium saw no `Content-Range`. V04 must expose it on the test bucket
  and exercise the missing-header case. `tools/bucket-cors.mjs` permits Vault GET but exposes only
  Content-Length and ETag. V10 must keep managed range saves disabled without readable headers;
  require a reviewed rule/test update, operator application per `tools/BUCKET_CORS.md` and controlled
  bucket verification before claiming support. No live CORS change here.
* Playwright localhost probe: Chromium exposed both pickers and opened OPFS; WebKit exposed neither
  picker and `getDirectory()` rejected with `UnknownError`. Both exposed file input, estimates and
  locks. Catch runtime failures even when APIs exist. V15 storage checks, V17 physical tests and
  `VAULT_PLAN.md` first-release gates remain open.

## Log

2027-01-01 · Plan created. No implementation claimed. First independent tasks: V01–V04.

2027-01-01 · V01 CLAIMED → DONE on landing · plan-vault-video-V01, Astra, base 9946607.
Reviewed all five promises; signed range and Chromium/WebKit probes above. Queue and CORS unit
tests passed (7). Commit subject: `V01: Freeze Vault video access and replay contracts`.
Next V02; V05 can start independently. Keep unsupported storage paths disabled.

2027-01-01 · V02 CLAIMED → REVIEW → DONE on landing · plan-vault-video-V02, Sol, Astra review.
`V02: Make the film loop nudge configurable` (worker b5f136c). D passed on fresh disposable
databases after the old template lacked Dance's seconds column. Verified both handles' descriptions,
0.5 s default, 1 s override, 0.1 s fine steps, zero/duration bounds and counts. Ship check passed
791 Blood tests and 34 browser suites. Next V03; V12 opts Vault into one-second steps.

2027-01-01 · V03 CLAIMED → REVIEW → DONE on landing · plan-vault-video-V03, Sol, Astra review.
Worker 58574c2: 2,385 parts over three pages, offsets beyond 4 GiB, gap, lost reply, stale tag
and ordering passed M and `blood test server/vault_uploads_tests.blood`. Ship check: 793 Blood,
5 browser suites. No arithmetic blocker found. V04 next; V15 must verify real storage before
raising the unchanged 4 GB cap.

2027-01-01 · V04 CLAIMED → REVIEW → DONE on landing · plan-vault-video-V04, Sol, Astra review.
Worker cb0e730, ship check 793 Blood and 95 browser suites. Registered the fixture in suites.cjs;
reran both browsers and three app checks. Six bytes on 206, two before disconnect, zero on expiry;
counts measure socket writes. Verified exposed and hidden Content-Range locally. V05 next.

2027-01-01 · V05 CLAIMED → REVIEW → DONE on landing · plan-vault-video-V05, Sol until its usage
limit, another worker model to finish, Opus lead review. Worker 6002f8f: `vault.video_grants`,
`items.multipart_complete` (default false), helpers locked on the video row, trash revokes links
and grants in one transaction, restore revives none, purge cascades. Test driver refuses anything
but a local `_e2e_` database. 11 Blood tests, check, lint on changed files; ship check 793 Blood
and 95 suites (dance/carried@webkit passed on retry). Lead reran S alone on a fresh V4 template:
all good. No route yet. V06 next (lead); V09 independently eligible.

2027-01-01 · V06 CLAIMED → DONE on landing · plan-vault-video-V06, Opus lead. 9802bef: routes 1527–1531
in `server/vault_grants.blood`. Member POST/GET/DELETE grants behind the unlock; `/watch/{grant}` and
`/api/vault/received/{grant}/media` dispatched before `member` in `host.blood`. Identity only from the
Vault session. Signed out → 303 to a rebuilt local return, or 401. Wrong account, admin, forwarded,
expired, revoked, trashed or invalid → identical empty 404; 120/min per address (429). All no-store,
no-referrer; page CSP blocks framing, allows self scripts and the bucket. Email sign-in link only for an
active recipient whose ask returns exactly to their `/watch/{id}`. The media route is a metadata
placeholder until V08; the page a placeholder until V12. S all good (recipient non-member denied every
member route, no invitation ID logged); 49 Blood tests; ship check 793 Blood, 95 suites (three WebKit
passed on retry while V09 ran; vault/preview reran clean in both). V07 and V08 next; V09 in progress.

2027-01-01 · V09 CLAIMED → REVIEW → DONE on landing · plan-vault-video-V09, Haiku, Opus review.
Worker b61c9b1 (rebased): `web/local-media.js` per V01 plus `e2e/local_media.cjs` (Chromium and
WebKit). Same-size change, denied permission, quota, cleared storage, account isolation, sweep and zero
requests covered in Chromium; WebKit's rejected OPFS reports unsupported, so trust there needs a picked
file or V13's browser download fallback. Failures throw `LocalMediaError` with `.result`; `prepare`
refuses a complete copy (`exists`). For V10: hold a Web Lock per scope (the module takes none);
`write` reopens `createWritable({keepExistingData:true})` each call, which may copy the whole file
in Chromium, so measure on a large file and batch; a user-picked handle shows partial bytes, so stage
in OPFS or label it unresumable; every resolve rehashes the whole file (≈1 GB for 2 h). Ship check
793 Blood, 97 suites (five flaky on retry under concurrent load); lead reran local_media clean.

2027-01-01 · V11 CLAIMED → REVIEW → DONE on landing · plan-vault-video-V11, Haiku, Opus review.
Worker 8c8087b: `film.local` plays only from its object URL (no keptFile, fetchWhole, stream, retry or
expiry refresh); a local error calls `localError`, says so and fetches nothing; `letGo` revokes the URL
and detaches listeners on error, replacement and close. `keepOnStop` keeps the part on Stop (Resume,
✕ Clear); Dance's default Stop still clears. Under `keepOnStop` Stop also pauses the video; V12 confirms
that reads right in Vault. New `apps/dance/tests/film_local.cjs` asserts zero media requests after
show(). Lead reran film, film_local, film_counts and film_medley in Chromium and WebKit: all good.
Ship check 809 Blood, 36 suites.

2027-01-01 · V08 CLAIMED → REVIEW → DONE on landing · plan-vault-video-V08, Haiku, Opus review.
Worker 8b94e92: `server/vault_media.blood` (route 1532, member `/api/vault/items/{id}/media` behind the
unlock) and the recipient `/api/vault/received/{grant}/media`, both `{account,item,version,bytes,mime,
name,width,height,duration,until,url,seconds}`. `?use=stream|save|download` signs a link for at most
300 s, capped at a grant's whole seconds left (under one → 404); other `use` → 400; `save` with no
version → 409. `vault_publish` sets `multipart_complete`; every call follows a completed multipart
upload, so `version = "v1:"+item` only then; direct and legacy originals stay null. Links already
issued run up to 300 s after revocation (documented). Lead reran S (150 checks, all good) and 4
Blood tests; ship check 813 Blood. Real storage range/CORS still V15.

2027-01-01 · V07 CLAIMED → REVIEW → DONE on landing · plan-vault-video-V07, Haiku, Opus review.
Worker 03ebb4c: a video's Share defaults to one email; a refused address keeps what was typed and
shows the server's reason; the made invitation shows recipient, end day and the saved-copy warning
before `ops.share`. Cancel then revokes it. "Anyone with the link" is a separate button on the old
`/links` flow; photos unchanged. Shared links lists invitations, each revoked alone; 423 takes the
locked path. Hidden unless `window.vaultRecipients === true` (one shared build; nothing sets it):
V12 turns it on. Lead fix: the test's sheet reader waited out its timeout on a closed dialog, which
was the "slow revoke"; now none over 1 s. 18 client Blood tests; vault/preview and vault/recipients
all good in Chromium and WebKit; ship check 815 Blood. Warning unstyled until V12.

2027-01-01 · V10 CLAIMED → REVIEW → DONE on landing · plan-vault-video-V10, Haiku, Opus review.
Worker a483f75: `web/media-transfer.js` `transfer(d, target, renew, progress)` → `{result,pause,cancel}`,
one Web Lock per account+item+version (second tab `busy`). Each 8 MiB range must be 206 with the exact
Content-Range and total, and the version unchanged on renewal; 200, 416, a changed total or version →
`changed`, discarded. Renews 15 s before `seconds` runs out and once on 403; describe() 401/403/404/410
→ `denied`, nothing kept. Resume after reload or expiry asks only for missing slices (bucket counters).
Offsets above 4 GiB use plain Number arithmetic, tested on a simulated object. V09 sink now writes one
OPFS file per slice and joins them at finish: 256 MB in Chromium went from 8.5 s to 0.7 s writing, plus
0.8 s to join. Costs: peak staging about 2× size (`prepare` asks for 2·size−done), so 20 GB needs
~40 GB free, for V15/V16 to decide. A picked file is written in one stream committed only when whole:
no resume or progress, and no trusted reference, so V13 treats it as a browser-managed save and never
calls `prepare(handle)` for partial bytes. WebKit has no OPFS here, so only its unsupported path and
the arithmetic run. Tests use `/s/{token}/file` as describe(); V13 wires V08's `use=save`. V09-era
single-file partials restart from zero. Lead reran media_transfer and local_media in both browsers;
ship check 822 Blood, 105 suites.

2027-01-01 · V12 CLAIMED → REVIEW → DONE on landing · plan-vault-video-V12, Haiku, Opus review.
Worker 6f9928a (rebased 104251d): Vault's player gets `nudge: 1` and `keepOnStop`, and its stream comes
from V08's `/media?use=stream`. `web/film.js` renews a streamed link in its frame tick (one request at
a time) keeping position, speed and pause; a short link renews at half its life; 401/404 stops and calls
`denied`. `/watch/{grant}` is a shell under the same CSP loading `/next/watch.js` (plain JS, no island,
nothing of the vault): Watch, Save with size (a `use=download` attachment until V13), and "access has
ended" on denial. V07 is on (flag removed); the warning styled `.warn`. The stand-in bucket honours
`response-content-disposition`. New `apps/vault/tests/watch.cjs`: non-round loop, renewal mid-loop by
moving the page clock, stop on revocation, member clip controls, recipient isolation, stranger 404.
Renewal affects Dance's streamed films too; Dance film suites pass in both browsers. Not tested against
a real 300 s expiry or real S3 (V15). Worker: S, watch/preview/recipients and Dance film suites all good
in both browsers, ship check 821 Blood, 105 suites. Lead's own rebuild hung in `apps/lines/build.mjs`
(idle, unrelated) under heavy load, so the ship check's run stands as the lead's verification.

2027-01-01 · V13 CLAIMED → REVIEW → DONE on landing · plan-vault-video-V13, Haiku, Opus review.
Worker 78e240a (rebased f54031b): `apps/vault/public/keep.js` serves both the member viewer and
`/watch`. Opening re-asks the descriptor (the authorization check); a verified copy plays via
`film.local` with no bucket request; otherwise nothing streams until Watch now. Keep in this browser
runs V10 into OPFS with progress, Pause/Resume, Cancel, Remove; a repeated Save offers the copy. A
picked file goes only to `connect` (verified, or played for this visit unchecked), never `prepare`;
no OPFS (WebKit) or a picked destination means Download (`use=download`) with iPhone Files / Android
Downloads words. 401/403/404/410/423 stops and keeps nothing; quota asks for 2× free. Sign-out awaits
`forgetAll` (new `accountsKept()` in local-media.js) through `forgetFiles`, exported files untouched.
Member UX change: opening an uncopied video shows the choice first (no auto-stream, as V14 requires).
Harness `halfway` also holds ranged reads. Not covered, owed to V14: lock releasing playback (the
player hides Lock; only the relist timer), a two-account browser scene, and an unhandled WebKit
"TypeError: Load failed" right after the member closes the player in `vault/watch@webkit` (1 of 5
reruns at load 50–100; every Vault fetch catches, source not found). Lead: rebuild, then vault/*,
local_media, media_transfer in both browsers all good (watch and recipients WebKit passed on retry);
5× reruns: recipients 5/5. Ship check 826 Blood, 109 suites.

2027-01-01 · V14 CLAIMED → REVIEW → DONE on landing · plan-vault-video-V14, Haiku, Opus review.
Worker fc0816d: `apps/vault/tests/replay.cjs` (member and recipient: save, reset V04 counters, fresh
page with HTTP cache off, seek far apart, repeat a part ten times, change speed, reload, manual
reconnect: zero bucket GET/HEAD/range, preload included), `failures.cjs` (missing permission,
eviction, stale version, revocation: none auto-streams; Watch now streams only while authorized),
`accounts.cjs` (Ana's copy never shown to Bo; sign-out clears), interrupted save retried asks only
for missing slices (`hold.interruptOn`). Lock: a clip in `making` keeps the relist at 5 s, and the
real lock releases the player and every object URL (both browsers). Flake cause: `watch.js` awaited
`r.json()` unguarded while the test reloaded; now caught. Also a WebKit ResizeObserver loop in
`web/film.js`, now measured next frame. Replay and the copy branches are Chromium-only (no OPFS in
WebKit here). Worker: watch@webkit 10/10; ship check 826 Blood, 115 suites. Lead: rebuild, then
vault/* and Dance film/film_local in both browsers, 18 suites all good first try.

2027-01-01 · V15 DONE · plan-vault-video-V15, Opus lead. Results recorded: V03 20 GB multipart simulated
(2,385 × 8 MiB parts, under 10,000; ceiling ~83.9 GB); V10 resumable range saves with only missing
slices after reload or expiry, offsets above 4 GiB; V14 zero bucket requests on replay (Chromium).
Reviewed on main acc21aa. Fine: `list_parts` paginates (marker, IsTruncated; ≤10,000 parts, ≤5 GiB);
part size fixed at 8 MiB both sides; sizes are u64 on the server and island, bigint in SQL, and 20e9
is exact in JSON; the server never reads original bytes (finish builds a ~200 KB manifest from
ETags; file, /media and /s/ routes answer with links of 900/300/300 s); stale uploads abort after
7 days on the next uploads request; picked files upload slice by slice with per-slice hashes.
Blockers split out: V19 finish has one 5 s bucket budget inside the row lock; V20 share-in stages a
full copy in IndexedDB with no cap and keeps it after a failed send; V21–V23 the production CORS rule
exposes no Content-Range, so V10 reports `unsupported` and Keep in this browser falls back to
Download in production today; no controlled test bucket exists (only production's Fly secrets), so
real range, expiry and >1,000-part behaviour waits for the operator (V22). Folded into V16: the
server signs a single PUT of any size, and the cap is hard-coded in `vault_media_kind` and the copy.
Accepted, not blocking: peak local staging ≈2× size during join (`prepare` checks and says so);
no rate limit on member upload and /media routes (unlocked members only; grants and /s/ are
limited); `files.js` `fetchWhole` holds a whole file in memory but Vault never calls it.
Tigris (per VAULT_PLAN 10a) documents 10,000 parts of 5 MiB–5 GiB; to confirm in V23.

2027-01-01 · V21 CLAIMED → REVIEW → DONE on landing · plan-vault-video-V21, Haiku, Opus review.
Worker f586144: `tools/bucket-cors.mjs` managed rule `billding-blood-browser-origins-v1` exposes
Content-Length, ETag, Content-Range and Accept-Ranges; an existing managed rule is replaced where its
first copy stood (origins unioned, other rules untouched), a missing one appended. `BUCKET_CORS.md`
says why. 9 tests with the mocked CLI; no bucket or credentials touched. V22 (operator): dry run
`node tools/bucket-cors.mjs --bucket "$BUCKET_NAME"`, check the managed rule's ExposeHeaders go from
[Content-Length, ETag] to the four and nothing else changes, then add
`--apply "--confirm-bucket=$BUCKET_NAME"`.

2027-01-01 · V19 CLAIMED → REVIEW → DONE on landing · plan-vault-video-V19, Haiku, Opus review.
Worker e852e41: `multipart_request` takes a patience; ListParts 20 s a page, CompleteMultipartUpload
120 s, all other bucket calls keep 5 s. `web/files.js` finish waits `FINISH_MS` 240 s (3 pages × 20 +
120 = 180 s). A 404 from completion with the object present publishes (a lost reply), as the listing's
404 already did; `vault_publish` is idempotent. The `FOR UPDATE` lock stays across list and complete
on purpose (a cancel between could abort an upload S3 is completing); documented. The stand-in delays
complete 6.5 s in `e2e/multipart.cjs` and the 20 GB section still finishes (fails with 5 s); S adds a
finish the device gave up on at 1 s, completed at 6 s, retried to 204 with one item. Risks: budgets
unmeasured; a finish can hold a worker and its row ~180 s; a 10,000-part object would exceed 240 s
(V16 stays at 20 GB); the completion-404 branch isn't reached by a test. Lead reran multipart and S
(all good, 0 FAIL) after a rebuild; ship check 827 Blood, 115 suites.

2027-01-01 · V20 OPEN → REVIEW → DONE on landing · plan-vault-video-V20, Haiku, Opus review.
Worker 8c8dced (rebased f4f9467): each app's `shareMost` (app.json, Vault 4,000,000,000; 0 for apps
taking no files) is written into the worker by `tools/parts.mjs`. `web/parts/share-in.js` refuses a
file over it, or a share that would leave under 512 MiB of `estimate()` room, before staging; clears
`shared-in` and opens `?shared=0&why=big|room|failed`, which the island says. A failed or cancelled
send drops what was kept. New `apps/vault/tests/share_in.cjs` (worker paths Chromium-only; WebKit
checks the page's reasons). Left open: `request.formData()` still buffers the whole share body in
the worker before the cap check; whether a 20 GB share survives that is a V17 device check.
`shareMost` must match `MOST` (V16 changes both). Lead reran share_in and preview in both browsers
after a rebuild, all good; ship check 827 Blood, 117 suites.

2027-01-01 · V22 DONE, V23 DONE · plan-vault-video-V23, Opus lead. The owner authorized a test bucket and
experiments. Lead created org bucket `billding-vault-v23-test` (Tigris, not attached to the app;
credentials kept in a private file outside the repository, never printed). Applied V21's rule there
with `tools/bucket-cors.mjs`. Server-side part copies built the 20 GB shape without uploading it:
2,385 × 8 MiB = 20,006,830,080 bytes. ListParts 3 pages (1,000/1,000/385) at 0.8–1.0 s each, 2.6 s;
CompleteMultipartUpload 1.8 s (V19 allows 20 s a page and 120 s). Range read at 4 GiB + 12,345:
206, exact Content-Range, right bytes. Abort left no uploads. From Chromium at `vault.localhost:8090`:
signed range read 206 with Content-Range and Accept-Ranges readable; above 4 GiB 206; a 1 s link
refused (403) after 3 s; V10 saved two 8 MiB slices + 17 bytes into OPFS in 2.9 s with progress at
each slice, V09 then `ready` and byte-identical; no host asked but Tigris. Fly's proxy closes a
connection idle for 60 s (not configurable), so V19's 180 s worst case can't pass it; measured finish
≈4.4 s, and a finish cut at 60 s retries into V19's lost-reply path and publishes once. Accepted, no
change. Cost: ~2.4k requests and 20 GB stored under an hour. Everything deleted, bucket destroyed,
local credentials removed. The key had Tigris default permissions and may outlive the bucket: owner
to revoke it in `fly storage dashboard --org personal`. Production CORS is V24 (operator). V16 ready.

2027-01-01 · V16 CLAIMED → REVIEW → DONE on landing · plan-vault-video-V16, Haiku, Opus review.
Worker 6b04d71 (rebased 9f67f41): `migrations/vault/V5__larger_originals.sql` replaces
`uploads_bytes_check` with 1–20,000,000,000 (vault.items has no size check; old rows unchanged). New
package `vault_limits` (`vault.limits.ORIGINAL_MOST`, `PART_BYTES`) shared by the server and the
island, since the island can't import the server. `vault_media_kind` and the Add copy use it;
`vault_original` refuses a single-PUT ticket over 8 MiB; `shareMost` is 20,000,000,000. S: 0 refused,
4 GB + 1 and 20 GB accepted, 20 GB + 1 refused before any upload, single PUT over 8 MiB refused, an
upload begun under the old check resumes and finishes after V5. M ties its simulated 20 GB object to
the shared limit. V: new `apps/vault/tests/limits.cjs` (the island's `most` as JSON through
`sending.js`), `share_in.cjs` checks `shareMost` equals the limit. Not covered: a real 20 GB file
picked and fingerprinted on a phone (2,385 slices hashed first): V17. Lead reran S (all good), M and
vault/* (18 suites, first try) after rebasing onto the shared player look (683a869).

2027-01-01 · V17 DONE · owner. The owner tested on their phones and reported "All of the phone testing so far
is good" and "V17 is good". No per-device or per-case figures were recorded, so the cases below are open.

2027-01-01 · V18 DONE · plan-vault-video-V18, Opus lead. README's Vault section now gives the 20 GB cap
(`vault_limits`, V5), parts over 8 MiB, the measured 20 GB finish, where a copy lives (OPFS slices, not
Downloads or Files, evictable), the 2× space needed, resume limits (whole slices, one tab, a week),
the range and CORS requirement, recovery for each message, and named recipients (one video, a week,
five-minute links, saved copies stay theirs). Its test list names the real suites (`e2e/vault.cjs`
never existed). The Videos section gives `web/film.css` and the JS film options. VAULT_PLAN's cap row
and pointer updated. Other agents changed the flow after V13 (copies only, no stream or download for
videos; named cuts; per-video sharing), and the README already described it; claims checked against
`apps/vault/public/keep.js`, `server/vault_grants.blood`, `server/vault_media.blood` and
`web/local-media.js`. Every file the docs name exists.
Left open, unmeasured on a device (owner to run when wanted; none blocks use):
1. A near-20 GB original from a phone: pick it in Add and time the check before upload (2,385 slices
   hashed first) and the upload. Reproduce: a 19 GB synthetic video, Add, note minutes to first part.
2. A near-20 GB video shared into Vault from the phone's share sheet: `web/parts/share-in.js` reads
   `request.formData()` whole before its cap check. Reproduce: share a 19 GB file from Files/Photos;
   expect the offer page or `?shared=0&why=…`, not a crash.
3. Saving a near-20 GB copy needs ~40 GB free during the join. Reproduce: Keep in this browser on a
   19 GB video with under 38 GB free; expect "There isn't room… about N GB".
4. Eviction of a saved copy under storage pressure on iPhone Safari: reopen after filling storage;
   expect a fresh save offer, never a broken player.
