# Vault: measure uploads and saves, and make them fast

## Resume here

To run the whole plan, paste this into OpenCode:
`@resumable-plan run VAULT_UPLOAD_PLAN.md to completion using its worker models: claim, delegate, review and ship batch after batch without stopping between batches, until every row is DONE or BLOCKED, then report`.
A lead given that prompt keeps going after each landing: it reruns `ready.mjs`, claims the next eligible
rows, and stops only when none are left or one blocks with a recorded recovery step. No row needs the owner.
For one task only: `/billd VAULT_UPLOAD_PLAN.md U3` (replace the ID; run as lead, honor dependencies).
Read README.md ("Vault", "Videos"), AGENTS.md and [.opencode/skills/resumable-plan/SKILL.md](.opencode/skills/resumable-plan/SKILL.md).
Run `node .opencode/skills/resumable-plan/ready.mjs VAULT_UPLOAD_PLAN.md`. The table and log are authoritative.
The lead records claims on `plan-vault-upload-<ID>`, reviews and ships. Workers never update this file.
Delegate worker rows to the cheapest model the skill routes to (Opus lead → `claude-agent/haiku`, Astra →
`openai/gpt-6.2-sol`, confirmed rate limit → `opencode-go/deepseek-v4-pro`). Lead rows need bucket access,
review or judgment; keep them with the lead. The owner wants no part in the measuring: every row is the
lead's or a worker's, and real phone numbers come from production telemetry (U1) as the family uses Vault.
This plan follows [VAULT_VIDEO_PLAN.md](VAULT_VIDEO_PLAN.md), which is done.

## Goal

A 20-minute phone video took about ten minutes to upload on home Wi-Fi that uploads the same video to
YouTube much faster. The bytes go straight from the phone to the Tigris bucket (`web/files.js` `sendParts`);
Fly and Neon only sign links and record parts, so bigger machines wouldn't help. Measure where the time
goes, then make uploads approach the connection's real speed, and keep watching both promises below.
Saving a copy ("Keep in this browser", `web/media-transfer.js`) is slow the same way: it reads one 8 MiB
range at a time, and writes, hashes and records each (`sink.write`, `commit`) before asking for the next.
It reuses one link for up to 300 s, so there's no server trip per slice, but only one stream ever runs.

Three costs in `sendParts` today:
1. It hashes every 8 MiB slice before sending anything ("Checking file… n of N"), a whole extra pass.
2. It sends one part at a time: one stream rarely fills a home uplink.
3. Before each part it asks the server for that part's signed link (`POST /{id}/parts/{n}`): a Fly round
   trip per 8 MiB with nothing moving, about 480 for 4 GB.

## Invariants

- Resumable uploads stay correct: a part is counted only once the bucket has it; after any interruption
  the device asks the server what's there (`/resume`); finish lists the bucket's parts (V19 patience) and
  publishes exactly once. Part size stays 8 MiB (`vault.limits.PART_BYTES`), at most 10,000 parts.
- The upload identity (fingerprint) stays a hash of the whole file, so resume and duplicate detection
  can't be fooled by a same-size file. It may be computed while sending, but finish must not succeed
  before it's known, and the server must see it before the upload is trusted (see U5).
- No filenames, email addresses, signed URLs or person IDs in stats, logs or tests. Synthetic media only.
- Never upload to the production vault for testing. Use a test bucket and a local server.

## Tests

- **S** `node e2e/vault_server.cjs`, **M** `node e2e/multipart.cjs` (stand-in bucket; `DB_FROM=` a fresh
  `./local-db.sh <unique>`, PLAYWRIGHT from `../bb-blood-web/out/browser-tests/node_modules/playwright`,
  drop with `node e2e/copies.cjs drop <unique>`).
- **V** `node e2e/all.cjs vault/` (Chromium and WebKit), especially `share_in`, `limits`, `save`.
- **R** (real network, lead only): the bench in U2 against a Tigris test bucket from this Mac.
- Run long commands under a watchdog that kills a process tree idle (no CPU, no log growth) for N s:
  ship check ~6–12 min, build 3–6 min, a suite under 1 min. Inspect anything past twice its usual time.

## Tasks

| ID | State | Needs | Role | Areas | Owner/branch | Evidence or next action |
|---|---|---|---|---|---|---|
| U1 | DONE | - | lead | upload-stats,share-in | vault-upload-metrics | Telemetry shipped with the plan: vault.upload_stats (V8), vault-upload log lines, share-in outcomes and share-in-died. U2 next. |
| U2 | CLAIMED | U1 | lead | bench | lead/plan-vault-upload-U2 | Opus lead: create test bucket, bench script, baseline |
| U3 | OPEN | U2 | worker | upload-client,upload-server | - | Send parts three or four at a time |
| U4 | OPEN | U3 | worker | upload-client,upload-server | - | Sign many parts per request |
| U5 | OPEN | U4 | worker | upload-client,upload-server | - | Hash while sending |
| U6 | OPEN | U5,U9 | lead | bench | - | Measure again, set defaults, delete the bucket |
| U7 | CLAIMED | U1 | worker | share-in | haiku/plan-vault-upload-U7 | Haiku worker: probe 1–19 GB shares in Chromium |
| U9 | OPEN | U2 | worker | save-client | - | Read several ranges at once when saving |
| U8 | OPEN | U6,U7 | lead | docs | - | Publish measured numbers and watch production |

### U1 — Review and ship the telemetry branch
Branch `vault-upload-metrics` (worker, see log). It adds (`migrations/vault/V8__upload_stats.sql`, V6 was taken; `vault.upload_stats`: bytes, parts, checked_ms, ticket_ms, put_ms, sessions, began/finished, browser),
`checked_ms` on begin/resume and a `timing` object on finish from `web/files.js`, a `vault-upload` log line
with MB/s and a `vault-upload-slow-check` warning over 120 s, and `/api/share-in` outcomes plus a
`reading` marker in `web/parts/share-in.js` whose staleness on the next page load becomes a
`share-in-died` breakage (admins told once a day). Review for privacy (no names or addresses), that stats
failures never fail an upload, and that old clients without timing still finish. Rerun S, M and
`vault/share_in`; ship; confirm the migration in production (`fly ssh console -C '/app/migrate status'`).

### U2 — Baseline on a Tigris test bucket from home Wi-Fi
Create an org bucket with `fly storage create --org personal --name <unique> --no-default-permissions --yes`
(never attached to the app), its credentials in a private file outside the repository, never printed.
Apply the managed CORS rule with `tools/bucket-cors.mjs` (needs `/opt/homebrew/bin` first on PATH). Run a
local server against it (BUCKET_* settings from that file) and drive the real Vault page in Chromium from
this Mac: upload synthetic videos of 1, 3 and 5 GB (generated, not real footage), three runs each. Record
from `vault.upload_stats` and wall time: check seconds, ticket vs PUT share, MB/s. Also an upload with CPU
throttled 4× (CDP `Emulation.setCPUThrottlingRate`) to estimate a phone's check. Measure the raw uplink to
Tigris with one large PUT for the ceiling. Then save each uploaded video with Keep in this browser in the
same Chromium (`web/media-transfer.js` into OPFS) and record seconds and MB/s, with one large GET for the
download ceiling. Commit the bench script under `tools/` (no credentials) so U6
repeats it exactly. Log the numbers here.

### U3 — Send parts three or four at a time
In `web/files.js` `sendParts`, keep up to `PARALLEL` (start with 4) PUTs in flight, each part still
counted only after a 2xx. Pause, cancel, offline and visibility handling must abort every in-flight part;
resume asks `/resume` as now. Progress counts durable bytes only. Server unchanged. M: a 20 GB simulated
upload with parallel parts still finishes; an interruption with several in flight resumes sending only
missing parts; parts finish out of order and finish lists them in order. S/V pass. Stop if the stand-in
bucket can't take concurrent PUTs.

### U4 — Sign many parts per request
Add `POST /api/vault/uploads/{id}/parts` taking `{fingerprint, parts:[n…]}` (at most 64) and returning
`{links:[{n,url}]}` for parts not yet received, with the same checks and 600 s lifetime as the single route
(keep that route for old pages). The client asks for a batch ahead of need and refreshes a link that has
under 60 s left. S: batch limits, refusal of foreign or finished uploads, expired-link refresh. M passes.

### U5 — Hash while sending
Start sending parts before the whole-file fingerprint is known: begin with a provisional identity the
server accepts only for a new upload (it can't resume or match another), hash each slice as it's sent,
and send the fingerprint before finish; the server checks it against existing uploads (duplicate → keep
one, abort the other) and refuses finish without it. Resume after reload still needs the full hash, as
today. Lead reviews the identity rules before the worker starts; split this row if they aren't settled.
S: provisional begin, duplicate detected at fingerprint time, finish refused without it. M, V pass.

### U6 — Measure again, set defaults, delete the bucket
Repeat U2's bench exactly, uploads and saves, with U3–U5 and U9 landed; try PARALLEL 2, 4 and 6 for each and keep the best that doesn't hurt a
throttled run. Record before/after per size. Delete every object, `fly storage destroy`, remove the local
credentials, and revoke the key in `fly storage dashboard --org personal` if the CLI left one.

### U7 — Simulate a near-20 GB share into the worker
`web/parts/share-in.js` reads `request.formData()` whole. In Chromium, POST a generated multipart body of
increasing size (1, 5, 10, 19 GB, streamed from disk, not built in memory) to the share-in URL through the
service worker, and record memory, time and outcome (kept, refused `big`/`room`, or the worker dying, which
U1's marker should turn into a `share-in-died` report on the next load). If it dies well under the cap,
propose refusing from `Content-Length` before `formData()` and implement it with a V test.

### U9 — Read several ranges at once when saving
In `web/media-transfer.js` `copyKept`, keep up to `PARALLEL` (start with 4) 8 MiB range GETs in flight on
the same link, each still checked exactly (206, exact `Content-Range`, exact length) before it's written.
Record progress only as a contiguous prefix: `sink.commit(done, digests)` moves forward only when every
slice before it is written and hashed, so a resume after an interruption is as safe as today. Renewal,
403-once, denial, pause and cancel must stop every in-flight read. Keep one Web Lock per scope and the
sink's slice files (`web/local-media.js`); don't change its on-disk layout. Picked-file saves
(`copyPicked`) stay sequential. Also report each finished save, as U1 does for uploads: POST
`/api/vault/save-stats` `{bytes, seconds, slices, resumed}` (no item, name or account), logged as stage
`vault-save` with MB/s. Tests: `e2e/media_transfer.cjs` (out-of-order completion commits in order; an
interruption with several in flight resumes only missing slices; bucket counters show no slice read
twice), `e2e/local_media.cjs`, V `vault/save` and `vault/replay`.

### U8 — Publish measured numbers and watch production
Update README's Vault section with U2/U6 numbers, uploads and saves, and what the stats record. Read production's
`vault.upload_stats` and `fly logs | grep -E 'vault-upload|vault-save|share-in'` for the family's real phone uploads;
log them here with device and size only. If real phones check slower than 120 s or share-in dies, open
new rows with a reproducer.

## Log

2027-01-01 · Plan created by the Opus lead after the owner's 20-minute upload took ~10 minutes on home
Wi-Fi. U1's branch was written by a Haiku worker and is under its ship check; the lead reviews next.

2027-01-01 · U1 REVIEW → DONE on landing · vault-upload-metrics, Haiku, Opus review. Worker b8aaca2 and
bec953d: `migrations/vault/V8__upload_stats.sql`, `server/vault_upload_stats.blood` (4 Blood tests);
begin, resume and finish record stats after their transactions, and a failed stats write is only
logged. `web/files.js` sends `checked_ms` and a finish `timing` (ticket vs PUT ms, parts this session);
old pages without it still finish. Log lines `vault-upload` (MB/s, ticket share) and
`vault-upload-slow-check` over 120 s. `/api/share-in` logs `share-in` outcomes (warn for big, room,
failed); a `reading` marker older than 2 minutes on the next Vault load becomes a `share-in-died`
breakage, and admins are told once a day. Known gaps: a share still being read when another Vault
page loads would be reported as died; the `failed` outcome and device-side timing have no browser test.
Lead also fixed `e2e/bucket_transfer.cjs` and `e2e/media_transfer.cjs`, broken on main since b13b7d4
(shared video file routes answer a descriptor, only for save or download). Worker's ship check flagged
`vault/save`, but the lead reproduced the same failure on plain main run alone and saw it pass through
`e2e/all.cjs` on the branch (load, not this change). S 179 checks, M, vault/save, share_in, replay,
bucket_transfer and media_transfer in both browsers, all good.

2027-01-01 · U2 OPEN → CLAIMED · lead, plan-vault-upload-U2 from bc35860. U7 OPEN → CLAIMED ·
`claude-agent/haiku`, plan-vault-upload-U7 from bc35860. Next: lead builds the bench; worker probes share-in.
