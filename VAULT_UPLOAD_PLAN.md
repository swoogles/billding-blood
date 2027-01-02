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
| U2 | DONE | U1 | lead | bench | lead/plan-vault-upload-U2 | `tools/vault_bench.cjs`; baseline in the log. One PUT stream is 92% of this uplink; saves 62% of a GET |
| U3 | DONE | U2 | worker | upload-client,upload-server | haiku/plan-vault-upload-U3 | `PARALLEL = 4` lanes in `sendParts`; put_ms is now wall time with a PUT in flight |
| U4 | DONE | U3 | worker | upload-client,upload-server | haiku/plan-vault-upload-U4 | `POST …/parts` signs 1–64 links; lanes share one batch; refresh under 60 s; 403 re-asks once |
| U5 | BLOCKED | U4,U8 | worker | upload-client,upload-server | - | Lead: not worth its risk at ~0.25% of upload time; reopen if U8 shows phone checks >5% of an upload |
| U6 | OPEN | U4,U9 | lead | bench | - | Measure again, set defaults, delete the bucket |
| U7 | DONE | U1 | worker | share-in | haiku/plan-vault-upload-U7 | Chromium empties a shared file past ~2.1 GB, dies at 19 GB; now refused as failed. U10 next |
| U9 | DONE | U2 | worker | save-client | haiku/plan-vault-upload-U9 | `PARALLEL = 4` range reads, in-order commits, one link check before keeping; `vault-save` log line |
| U10 | DONE | U7 | worker | share-in | haiku/plan-vault-upload-U10 | `why=carry` says to use Add; a died share with no Content-Length says size unknown |
| U8 | OPEN | U6,U7,U10 | lead | docs | - | Publish measured numbers and watch production |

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

Lead decision (2027-01-02): BLOCKED. The identity rules are not settled cheaply: uploads are matched on
`UNIQUE (owner, fingerprint)` (migrations/vault/V2), and resume after a reload needs the whole-file hash before any part
is trusted. Hashing while sending needs the server to keep each part's digest (a migration), a provisional identity that
can't resume, a duplicate check at fingerprint time that aborts one multipart upload, and finish gated on it. U2 measured
the check at ~1 s per GB on this Mac and ~2–3 s per GB with the CPU 4× slower, against ~416 s per GB to send here: about
0.25–0.7% of an upload. To reopen: U8's production `vault.upload_stats` shows real phones' `checked_ms` above 5% of
`finished_at - began_at` (or any `vault-upload-slow-check` warnings). Then split into U5a (server keeps part digests and a
provisional identity; S tests) and U5b (client hashes per part while sending; M, V), lead reviewing U5a first.

### U6 — Measure again, set defaults, delete the bucket
Repeat U2's bench exactly, uploads and saves, with U3, U4 and U9 landed (U5 is blocked, see its section); try PARALLEL 2, 4 and 6 for each and keep the best that doesn't hurt a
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

### U10 — Tell a share too big for the share sheet to use Add
U7 found Chromium's share worker gets a file past about 2.1 GB as 0 bytes (and dies near 19 GB); the worker now refuses such
a share as `failed`, which says only "couldn't be kept on this device". Give it its own reason: in `web/parts/share-in.js`
an empty named file becomes `why=carry` (outcome `carry` in the log), and the Vault page (apps/vault/client, beside `big`,
`room`, `failed`) says the share sheet can't carry a file that big here and to open Vault and use Add, which has no such
limit. The `reading` marker's `bytes` is 0 when Chromium gives no Content-Length: send `null` and have the died report say
"size unknown" instead of "0 bytes" (server/trouble.blood or wherever `share-in-died` detail is made). V: `vault/share_in`
in both browsers (the stood-in empty form data case now expects `carry` and its words). Keep Blood and JS comment style.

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

2027-01-02 · U2 CLAIMED → DONE on landing · lead, plan-vault-upload-U2 0c0f148. Test bucket
`bb-upload-bench-…` (org personal, no default permissions, not attached to any app; credentials in a private file outside the
repository; managed CORS rule applied). `tools/vault_bench.cjs`: the real Vault page in Chromium, a local server on :8090,
synthetic videos (colour bars + random bytes), stats from `vault.upload_stats`. Run
`SIZES=1,1,1,3 CHECK_ONLY=1,3,5 THROTTLED=1,3` (lead's call: one 3 GB and no 5 GB full runs, since at this uplink the full
matrix is ~3 h of upload and MB/s was flat across sizes). Ceilings from this Mac on home Wi-Fi: one 1 GiB PUT 2.6 MB/s,
`aws s3 cp` multipart (10 streams) 2.7 MB/s, one GET 18.1 MB/s; production `/__health` round trip 0.33–0.53 s fresh.
Uploads (wall, MB/s): 1 GB 433 s 2.31, 416 s 2.40, 412 s 2.43; 3 GB 1232 s 2.43. Check 1.05 s/GB (3.4 s for 3 GB), ticket
0.45–1.4 s in all (0.1–0.2% of time against the local server; production's round trip makes it ~3–10% of a 3.2 s part), PUT
the rest. Check only: 1 GB 1.8 s, 3 GB 3.9 s, 5 GB 6.1 s; CPU 4× slower 1 GB 2.9 s, 3 GB 6.1 s (native SHA-256, so throttling
barely shows; real phones come from U1 telemetry). Saves (Keep in this browser, 1 GB): 80.7 s 12.4 MB/s, 89.5 s 11.2, 90.9 s
11.0, against an 18.1 MB/s GET. The 3 GB save was not measured: a test browser's context keeps ~4 GB for a site and a save
first asks for twice its size free; the bench now stands in for the estimate (saves up to ~3 GB) and stops on "isn't room".
Reading: on this link one stream already fills the uplink, so U3's gain will show on faster or higher-latency links, not
here; U9 has the clearest headroom. Bucket stays for U6. Local `billding_blood` lacks the vault schema: run tests and ship
with `DB_FROM=` a fresh `./local-db.sh <name>` (U7's worker found the same).

2027-01-02 · U7 CLAIMED → DONE on landing · plan-vault-upload-U7 d06d739, Haiku, Opus review.
`apps/vault/tests/share_in_big.cjs` probe (SIZES GB, default 0.2, not in a suite). Chromium, 64 GB Mac: 1 GB kept 1.1 s,
peak 1.2–1.7 GB RSS; 2.1 GB kept whole; 2.14–10 GB the file reached the worker as 0 bytes and was "kept" empty (peak 4–11 GB
RSS); 19 GB the worker died (page crashed; share-in-died reported on next load). Chromium gives the worker no Content-Length
for a navigation form POST, so refusing before `formData()` is impossible. Fix: a named empty file is refused as `failed`,
nothing kept; V case with stood-in empty form data. share_in Chromium 40 ok, WebKit 15 ok; worker's ship check READY. U10
opened for a clearer reason and for the died report's "0 bytes".

2027-01-02 · U2, U7 and the tracker landed one at a time: 095a1e1 v418, 4bbb2b4 v419, 7b11681 v420, health 200 (the batch
stopped on `vault/save` alone, the load flake U1 saw; each passed by itself, 121 suites). U3 and U9 OPEN → CLAIMED from
bc35860, U10 OPEN → CLAIMED from 7b11681, all `claude-agent/haiku`. Next: review each as it returns.

2027-01-02 · U10 CLAIMED → DONE on landing · plan-vault-upload-U10 fe71baf, Haiku, Opus review. A named empty shared file is
refused as `carry` ("the share sheet can't carry a file this big here. Open Vault and use Add instead"); the reading marker keeps
bytes null without Content-Length and the died report says "size unknown". Blood client 21/21, share_in Chromium 40 ok and
WebKit good, worker's ship check READY (highway, vault/share_in flaky once). The worker dropped another run's ship databases
while cleaning up (likely U3's check); U3's worker was told to rerun if its check failed on that. U9 REVIEW → back to worker:
`node e2e/all.cjs vault/save` fails 3/3 on its branch (a denied or stopped save leaves a copy) and passes 3/3 on main.

2027-01-02 · U3 CLAIMED → DONE on landing · plan-vault-upload-U3 804857b, Haiku, Opus review. `web/files.js` sends missing
parts in PARALLEL (4) lanes, each PUT with its own controller; interrupt aborts all and the loop asks /resume; the first failure
aborts the rest and throws once, so retry/backoff runs once. `put_ms` is now wall time with any PUT in flight and `ticket_ms`
time a ticket was out with none: parallel stats aren't comparable to sums from before (U6, U8). New `apps/vault/tests/parallel.cjs`
(peak concurrency, out-of-order answers, interruption resends only missing parts) in both browsers; multipart.cjs order-free;
the stand-in bucket counts open PUTs. vault/ 20 suites good; worker's ship check READY (vault/save flaky under load). Known
gap: a pause doesn't abort a ticket request in flight. U4 next.

2027-01-02 · U3 landed a942546 v422, health 200. U9 REVIEW → DONE on landing · plan-vault-upload-U9 99d5f82 + de49772,
Haiku, Opus review. `copyKept` keeps up to PARALLEL (4) range reads in flight on one link, writes, hashes and commits strictly
in order (a contiguous prefix), shares one renewal among readers (a 403 renews only if its link is still current), and the first
real failure wins over stops unless the person paused or cancelled. The first version kept a copy whose reads all went out before
a revocation (`all.cjs vault/save` 3/3 red on the branch, 3/3 green on main); fixed by one renewal before `sink.finish`, so a
revoked original ends `denied` (new media_transfer scene, shown to fail without it). Each finished kept save POSTs
`/api/vault/save-stats` {bytes, seconds, slices, resumed}, logged as `vault-save` (e.g. "1000 MB in 80 s, 12.5 MB/s, 120 slices,
resumed"), nothing stored; behind the unlock gate. media_transfer, local_media, vault/save, vault/replay twice in both browsers;
vault_server; worker's ship check READY (838 Blood tests, 121 suites). U4 OPEN → CLAIMED from a942546, `claude-agent/haiku`.

2027-01-02 · U9 landed 23b3ef8 + 11309aa, tracker 2818a74, v424, health 200. U5 OPEN → BLOCKED by the lead (see its section:
~0.25–0.7% of upload time measured, against a migration and new identity rules); it reopens on U8's phone numbers. U6 now
needs U4 and U9.

2027-01-02 · U4 CLAIMED → DONE on landing · plan-vault-upload-U4 3f702b9, Haiku, Opus review, plus lead 1738c54.
`POST /api/vault/uploads/{id}/parts` {fingerprint, parts} → {links:[{n,url,size}]}: 1–64 parts, a repeat refused, same checks
and 600 s links as the single route (kept), route id 1540. Deviation: it doesn't skip received parts, since that needs a bucket
list per batch; the page asks only for parts /resume and its own sends say are missing. `web/files.js` keeps n → {url, until},
one batch in flight shared by the lanes, re-asks a link with under 60 s left, and re-asks once on a 403. S 187 checks (limits
0/65/64, repeats, foreign and finished refused, X-Amz-Expires=600), M, parallel.cjs (6 parts → 1 batch, pause/resume, clock-forward
refresh, 403) in both browsers. `vault/save` in Chromium had turned red on main since U9 (0/3 via all.cjs; 1/2 with U9's client
reverted): a race in the test, not Vault. A closed panel's status keeps its last words, and the blocked-storage and blocked-write
notes share "allow site data", so the wait passed at once on the old text and closeAll ran before the new panel drew. The wait
now also needs the panel shown (1738c54): 4/4 good. U6 next (lead).
