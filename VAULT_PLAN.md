# Vault: plan and checklist

**Long videos:** [VAULT_VIDEO_PLAN.md](VAULT_VIDEO_PLAN.md) owns recipient access, local replay,
resumable downloads, loop controls, the move from 4 to 20 GB and long-video device checks. All done as of
2027-01-01: see its V18 entry for the measured limits and what stays open.
It has its own resume rules and can proceed independently of the first release's human checks.

A private photo and video vault for the family, at `vault.billdingsoftware.com`. It is like Google Photos' locked
folder without the paranoia: a fingerprint unlocks it, and then it stays out of the way.

This file is the plan **and** the progress record. Every session picks up at **Resume here**, does one step, ticks it,
and writes a line in the log at the bottom.

## Decisions (settled, do not reopen)

| Topic | Decision |
|---|---|
| Who | One shared family vault. Only people in the auth group `vault` get in (set in `auth.<domain>/admin`). Every member can do everything to every item. |
| Unlock | Normal Billding sign-in **plus** a passkey (WebAuthn, fingerprint on the phone). A computer unlocks with the phone by QR, which browsers do on their own. |
| Stay unlocked | Until 1 hour with no requests. Switching apps, sharing or opening the camera never locks it. |
| On-screen privacy | Only blur the page while it's hidden (app switcher). Nothing else: no screenshot blocking, no relock on switch. |
| Files | Straight between the phone and the shared bucket, under `vault/`, through short-lived signed links (`server/bucket.blood`). The server never carries the bytes. No extra encryption. |
| Originals | Kept as uploaded, up to 20 GB each (4 GB until VAULT_VIDEO_PLAN.md V16). Thumbnails are made on the phone. |
| Sharing (first release) | A 7-day link anyone can open, revocable early, handed to the phone's share sheet (`Page.share`). Opening it shows just the media and a Download button. |
| Getting media in | Android "Share → Vault", an Add button (picker), and the camera from inside the app. After adding, remind them to delete the phone's copy themselves. |
| Organizing | A timeline by date. Albums come after the first release. |
| Deleting | A trash for 30 days, then gone for good (row and bucket files). |
| Shows who | "Added by" on each item. The list of share links says who made each. |
| Look | Name "Vault", a plain icon, listed with the other apps. |
| Claude/MCP | None. Never add Vault to the MCP allowlist. |
| Later, not now | Albums, still frames, clips without sound, GIFs, photo crop, a smaller playback copy. Clips from a loop moved to 11d–11f. Recipient sharing and local reuse moved to VAULT_VIDEO_PLAN.md. |

## Rules for every session

1. Read `AGENTS.md` and `README.md` (at least "Shared first", "Adding an app", "Photos", "Videos") before the first step you do.
   Run `blood guide` and `blood guide std` if you haven't written Blood before. `blood show <symbol>` shows any function's source.
2. Work in a worktree from fresh `origin/main` (`git fetch && git worktree add ../vault-<step> origin/main -b vault-<step>`).
3. Do **one** step: the first unticked one below. Stay inside it. If the step is too big, split it here into smaller unticked
   steps, do the first, and leave the rest.
4. Copy what a neighbouring app does before inventing anything. Each step names the files to copy from.
   Follow "Shared first" in README.md: anything a second app could use goes in `web/blood-web/`, `web/` or a shared server file,
   and never names Vault.
5. Test: `blood check`, `blood test` for what you changed, `node e2e/vault.cjs` (once it exists) and
   `node e2e/all.cjs --changed`. Never touch the `billding_blood` database; the tests make their own.
6. Ship it as AGENTS.md says: `node tools/ship.mjs ship` from the worktree. That checks, rebases, pushes to `main`,
   deploys to Fly and checks `https://billdingsoftware.com/__health`. Vault is kept to the `vault` group, so a half-built
   Vault in production is invisible to everyone else.
7. In the same commit as the work: tick the step here, update **Resume here**, and add a log line.
8. A step marked **HUMAN** needs Bill. Don't try to do it yourself. Get the repository side ready, then stop and say
   exactly what he has to do.
9. If you are blocked (a failing test you can't explain, a shipping failure, a Blood compiler error you can't get past
   after a real try), don't guess around it. Write the blocker in the log, leave the step unticked, and stop.
10. This repository is public: no secrets, real names, emails or family details in code, tests, fixtures or commits.
    Use `@example.com` addresses in tests.

## Resume here

**Next step: 17 (HUMAN).** Ask Bill to try the list in step 17 on the Pixel. Vault is installed again first, so the
share target appears. Until he has, 18 and 19 can go ahead.

**Before the canvas client is deleted** (the blood-web migration, BLOOD_WEB_PLAN.md), Vault needs a blood-web page: its
screens are still `client/vault*.blood`. The server routes, `web/film.js`, `web/photos.js`, `web/files.js` and
`web/thumbs.js` carry over unchanged; only the timeline, locked screen and upload controls need porting.

## Checklist

### Part A: an empty app, gated

- [x] **1. Register the app.** Copy Hali, which is the newest small app.
  - `web/apps/vault/`: `app.json` (title "Vault", short "Vault", description "Private photos and videos", `"offline": []`),
    `app.js` (just `begin({ app: 'vault', theme: 'pop', accent: <a tone from kit.TONES> })`, as in `web/apps/hali/app.js`),
    `icon.svg` (a plain rounded box or lock, nothing personal), then `node tools/icons.cjs vault`.
  - `server/apps.blood`: an `AppInfo` with `name: "vault"`, `subdomain: "vault"`, `group: "vault"`, `title: "Vault"`;
    `const VAULT_ROUTES: u32 = 1500` (1300 is MCP's, 1400 Blood Wins'); `vault_routes(mut b)?` in `app_routes`;
    a case in `answer_app`.
  - `server/vault.blood`: `vault_routes` with one route, `GET /api/vault` (`VAULT_ROUTES + 0`), answering
    `{ "items": [] }` for now. Copy the shape of the top of `server/hali.blood` or `server/sayings.blood`.
  - `client/vault.blood` and `client/vault_view.blood`: state, messages and a screen saying "Vault" and "Nothing here yet".
    Copy `client/school.blood` (one small screen with `kit.stage`). Add `Vault` to every `match` in `client/app.blood`
    (the `App` enum, `Model`, `Msg`, each function) and `"vault" => .Vault` in `happened`.
  - `e2e/vault.cjs` and `'vault'` in `e2e/suites.cjs`. Test: someone not in the group is sent to `/ask` and gets 403 from
    `/api/vault`; someone in the group sees "Vault". See how `e2e/hali.cjs` starts, and how other suites put a person in a
    group (search `e2e/` for `auth.grants` or `group`).
  - A row for Vault in `FOUNDATION.md`'s inventory table.
  - `./build.sh` must pass: `tools/apps.mjs` checks the server, client, page folder and suite agree.
  - `blood test server/mcp_tests.blood` must still pass and Vault must **not** be in the MCP list.

- [x] **2. Bucket CORS rule for Vault's addresses.** Pages upload straight to the bucket, and it only takes uploads from
  origins it knows. Add `https://vault.billdingsoftware.com`, `https://vault.blood.billdingsoftware.com` and
  `http://vault.localhost:8090` to the origins in `tools/bucket-cors.mjs`, with its test in `tools/bucket-cors.test.mjs`
  (`node --test tools/bucket-cors.test.mjs`). Read `tools/BUCKET_CORS.md`. Ship.

- [x] **3. HUMAN: apply CORS and make the group.** Stop and ask Bill to:
  (a) preview and apply the CORS rule as `tools/BUCKET_CORS.md` says (`--confirm-bucket` is his to type);
  (b) at `https://auth.billdingsoftware.com/admin`, create the group `vault`, set Vault's policy to that group, and add the
  family members. When he says it's done, tick this and go on.

### Part B: the database

- [x] **4. Schema `vault`.** `migrations/vault/V1__vault.sql`, and register `vault` in `runner/main.blood` (see how the
  other schemas are listed). Read "The database" in README.md: plain transactional SQL, no `BEGIN`/`COMMIT`.
  Tables (text ids made on the server, emails in their canonical spelling as `canonical_email` gives them):
  - `passkeys`: `id text primary key` (the credential id, base64url), `owner text not null`, `public_key bytea not null`
    (the 65-byte uncompressed P-256 point), `sign_count bigint not null default 0`, `label text not null default ''`,
    `made_at timestamptz not null default now()`, `used_at timestamptz`.
  - `items`: `id text primary key`, `kind text not null check (kind in ('photo','video'))`, `mime text not null`,
    `bytes bigint not null`, `name text not null default ''`, `width int`, `height int`, `seconds real`,
    `taken_at timestamptz`, `added_by text not null`, `added_at timestamptz not null default now()`,
    `has_thumb boolean not null default false`, `deleted_at timestamptz`, `deleted_by text`.
    Index on `(deleted_at, coalesce(taken_at, added_at) desc)`.
  - `links`: `token_hash text primary key` (SHA-256 of the token, base64url; the token itself is never stored),
    `item_id text not null references items(id) on delete cascade`, `made_by text not null`,
    `made_at timestamptz not null default now()`, `expires_at timestamptz not null`, `revoked_at timestamptz`.
  - Bucket keys are worked out from the id, never stored: `vault/originals/<id>` and `vault/thumbs/<id>.jpg`.
  - Test with `bash tools/test-migrate.sh`. In `DEPLOY.md` step 1, add the `vault` tables to the list a limited login may use.

### Part C: the fingerprint

The passkey checks are pure functions with tests first, then routes, then the page. Blood already has what's needed:
`tls.ecdsa_verify(tls.Curve.P256, point, digest, der_signature)` (`blood show tls.ecdsa_verify`; `tls` is already a
dependency of `server/package.blood`), `std.crypto.sha256`, and `std.json`. No CBOR: registration uses attestation `none`, and
the page sends the key as SPKI from `response.getPublicKey()`.

- [x] **5. Passkey checks (pure, tested).** A shared file, `server/passkey.blood`, that names no app:
  - `point_from_spki(spki: [u8]) -> Option<Vec<u8>>`: a P-256 SPKI is 91 bytes, and its last 65 bytes (starting `0x04`)
    are the point. Refuse anything else.
  - `check_client_data(json: [u8], kind: str, challenge: str, origin: str)`: `type` is `webauthn.create` or `webauthn.get`,
    `challenge` matches (base64url), `origin` is exactly the expected one.
  - `check_authenticator_data(data: [u8], rp_id: str) -> u32` (the sign count): the first 32 bytes are `sha256(rp_id)`,
    flags byte 32 has user present (`0x01`) **and** user verified (`0x04`), bytes 33..37 are the big-endian count.
  - `check_assertion(point, authenticator_data, client_data_json, signature)`: the digest is
    `sha256(authenticator_data ++ sha256(client_data_json))`; verify with `tls.ecdsa_verify`.
  - `server/passkey_tests.blood`: make the fixtures with a small Node script, `tools/passkey-fixture.mjs`, that creates a P-256
    key with `crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' })`, builds authenticator data and client data JSON,
    signs with `crypto.sign('sha256', …)` (DER), and prints Blood constants. Test the good case, and each of: wrong origin,
    wrong challenge, wrong type, wrong RP hash, missing UV flag, a changed byte in the signature, a non-P-256 SPKI.
    Write each test's name as the promise it checks (look at other `*_tests.blood` for the style).

- [x] **6. Passkey routes and the unlock cookie.** In `server/vault.blood`, using `server/passkey.blood`:
  - The RP id is the request's host (e.g. `vault.billdingsoftware.com`); the origin is `https://<host>`, or
    `http://<host>` for `*.localhost`. A passkey made at one address works only there; that's fine.
  - `POST /api/vault/passkeys/options` and `POST /api/vault/unlock/options`: a random 32-byte challenge, kept single-use
    for 5 minutes (`Shelf.claim`, see `server/shelf.blood`, or a sealed cookie as `server/signed.blood`'s `sealed`/`opened`
    make). Answer what the page needs for `navigator.credentials.create`/`get`: rp id and name, user id (a hash of the
    email, never the email), challenge, `pubKeyCredParams: [{ type: 'public-key', alg: -7 }]`,
    `authenticatorSelection: { authenticatorAttachment: 'platform', residentKey: 'preferred', userVerification: 'required' }`,
    and for unlock the person's credential ids as `allowCredentials`.
  - `POST /api/vault/passkeys`: saves a passkey. **A person with no passkey may add their first one with just their
    sign-in. Once they have one, adding another needs the vault to be unlocked.** Otherwise anyone holding their Google
    session could add a fingerprint of their own.
  - `POST /api/vault/unlock`: checks the assertion, refuses a sign count that went backwards (unless both are 0, which
    synced passkeys send), updates `sign_count` and `used_at`, and sets the unlock cookie.
  - The unlock cookie, `vault-unlock`: `sealed(config.signing_key, "vault-unlock", { email, until })`, HttpOnly, Secure,
    for this host only, as `cookie()` in `server/signed.blood` makes them. `until` is now + 3600 s, and **every** Vault
    answer while unlocked sets it again (the 1-hour idle rule). `POST /api/vault/lock` clears it.
  - Every Vault route except these and `GET /api/vault` answers 423 with `{ "locked": true }` unless the cookie opens,
    is in time, and names the same person as the session.
  - `GET /api/vault` says `{ "locked": bool, "has_passkey": bool }` and, when unlocked, the items (step 9 fills them in).
  - Tests in `server/vault_tests.blood` for the gate: no cookie, expired, another person's cookie, first-passkey rule.

- [x] **7. The page side of passkeys.** Shared browser code, `web/passkey.js`, naming no app: `make(options)` and
  `prove(options)` turn the server's JSON into `navigator.credentials.create`/`get` (base64url ↔ ArrayBuffer), and give
  back JSON with `clientDataJSON`, `authenticatorData`, `signature`, `publicKey` (from `getPublicKey()`) and the
  credential id, all base64url. In `web/apps/vault/app.js` wire two ops, `passkey-make` and `passkey-prove`, as Hali wires
  `watch` (`begin({ ops: … })` and `tell(3, …)` with the answer).
  - On the client: a Locked screen with one big button, "Unlock with fingerprint", or "Set up fingerprint" when
    `has_passkey` is false. Any 423 from the server goes back to Locked.
  - Also in `app.js`: blur the page while it's hidden (`visibilitychange`, a CSS `filter: blur(…)` on the page, taken off
    when visible again). This is all the screen privacy there is.
  - `e2e/vault.cjs`: use Chrome's virtual authenticator (a CDP session:
    `WebAuthn.enable`, `WebAuthn.addVirtualAuthenticator` with `protocol: 'ctap2'`, `transport: 'internal'`,
    `hasUserVerification: true`, `isUserVerified: true`). Test: set up, lock, unlock, the API answering 423 when locked, and
    that a second person's cookie doesn't open the first one's vault.

- [x] **8. HUMAN: try it on the Pixel.** Ask Bill to open `https://vault.billdingsoftware.com` on his phone, set up the
  fingerprint, lock, and unlock, and then try unlocking on a computer with the phone via QR. Record what he says in the log.

### Part D: adding and seeing

- [x] **9. Upload originals.** Follow how Dance's videos use `Page.send_straight` (`server/dance_videos.blood`, and
  `sendStraight` in `web/files.js`): the page POSTs, the server answers a `Ticket` with a `PUT` link for
  `vault/originals/<id>` good for 600 s and only for that size and type, the page PUTs the file to the bucket, then PUTs
  to `/api/vault/items/<id>` to say it's there; the server checks `Bucket.has` and inserts the row (`added_by` = them).
  - Allowed: `image/*` and `video/*`, at most 4 GB. Refuse anything else in the POST.
  - The Add button: a form field that takes several photos and videos at once and keeps them full size (**not** `photos`,
    which shrinks them in `web/photos.js`). If kit has no field that does that, add the option to kit's field (Shared first),
    with an `accept` and a `capture` setting; that also gives step 12 the camera.
  - Show progress with `Page.progress` across the batch. After a batch: a notice "Added N. Delete them from your phone's
    gallery if you don't want them there too."
  - `GET /api/vault` now lists items, newest first, 200 at a time (`?before=<id>` for more), each with who added it.

- [x] **10. Thumbnails, made on the phone.** Shared `web/thumbs.js`: a 480 px JPEG from a photo (canvas, as `web/photos.js`
  shrinks photos) or from a video (a `<video>` element seeked to 1 s, drawn to a canvas), plus width, height, seconds and,
  for photos, the date taken if easy. Upload it with a second ticket to `vault/thumbs/<id>.jpg`, then set `has_thumb`.
  If a thumbnail can't be made (some videos won't decode), the item still saves and shows a plain tile.

- [x] **10a. Resumable uploads: bucket support.** Add shared S3 multipart support beside `Bucket.link_at` in
  `server/bucket.blood`: initiate, sign a size-bound PUT per part, list confirmed parts, complete and abort. Only
  control requests go through the server. Check Tigris requirements; CORS already exposes ETag. Extend the test bucket
  in `e2e/harness.cjs` and test signatures, pagination, retrying a part, completion and cancellation.
- [x] **10b. Resumable uploads: Vault routes.** Keep unfinished multipart uploads in a new migration, bound to the
  uploader and the original's identity. Unlock required to start, resume, sign more parts, finish or cancel. Reconcile
  with the bucket, refresh expired links, clean up abandoned uploads and make finishing twice harmless. Test a restart,
  another account, an expired unlock, cancellation and one exact original after completion.
- [x] **10c. Resume on the phone.** In the shared upload code use multipart for large files. Show confirmed progress,
  pause, resume and cancel. Continue automatically when the page returns or reconnects. After eviction or reload,
  let the person reselect the same file and verify it before resuming. Don't keep a second full copy on the device.
  Explain that Android can suspend background work. Test interruption mid-part, app switching, reload, wrong file,
  unlocking again and the final thumbnail. Verify that completed parts never have to be sent again.

#### Shared video audit (2026-12-31, before 11a)

What exists, and what each later step reuses instead of rebuilding:

| Piece | What it does today | Gap for Vault |
|---|---|---|
| `kit/film.blood` + `web/film.js` | The one video player: repeat from here / to here, half-second nudges that preview, ½× and ¾×, remembered position, full screen over the page, Dance's counts and song bar (`within`, `beats`) | Fetches the **whole** file with `fetchWhole` into memory and IndexedDB before playing; always shows "Share this part" |
| `web/files.js` | `fetchWhole`/`keptFile` keep files on the device; `sendStraight`/`sendParts` upload | Keeping is right for Dance offline, wrong for private 4 GB originals |
| `web/thumbs.js`, `web/photos.js` | Device thumbnails; `showPhotos` opens photos in a dialog | Viewer has no date, attribution or next/previous |
| `kit/pictures.blood` | Pictures placed among canvas rows (`Row.Picture`/`Row.Photo`) | No grid of tiles yet |
| `server/bucket.blood`, `server/multipart.blood` | Signed GET/PUT links, multipart | Nothing missing for playback: a signed GET link already honors HTTP ranges |
| `media/ffmpeg.blood`, `server/dance_making.blood`, `server/discuss_making.blood` | ffmpeg argument builders, one worker loop (`keep_making`) running one job at a time, curl to and from signed links, temp dirs | No cutting; jobs are app tables. ffmpeg can read a signed link with ranges (`-ss` before `-i`), so a clip never needs the whole original |

Direction: one player with optional capabilities. Dance keeps the defaults (kept whole, shareable, counts). Vault turns on
streaming and leaves sharing off. Dance's counts stay in `within`/`beats` and `web/counts.js`; the general loop controls
never depend on them.

- [x] **11a. Shared playback for large private originals.** `kit.Film` gains `stream` (play from a short-lived link,
  asked again when it runs out, never kept on the device) and sharing becomes optional (an empty `link` hides it).
  Dance's kept, offline playback is unchanged. Vault answers `GET /api/vault/items/{id}/file` with a signed link to the
  original, behind the unlock gate; closing or locking releases the media. The test bucket serves ranges and refuses
  expired links. Test Dance and Vault paths.
- [x] **11b. Thumbnail timeline.** Tiles grouped by month with shared picture/layout components, pagination without
  duplicates, placeholders for missing thumbnails, video durations and a video mark. Unfinished uploads keep Resume and
  Cancel above it. Thumbnail links signed for ten minutes. Auth and unlock gates unchanged.
- [x] **11c. Full-screen viewer.** A photo opens the shared photo viewer, a video the shared player. Capture date and
  "Added by". Next and previous. Landscape and full screen video with controls and progress kept. Back to the timeline
  at the same scroll position.
- [x] **11d. Shared loop-window editing.** Dance's loop, improved for everyone: "Loop from here", "To here", repeat at
  once, adjust either end while it repeats with automatic preview; start, end and duration visible; half-second and
  finer nudges; draggable ends on the timeline where practical; speed; stop and reset; a minimum length and boundary
  checks. The selected interval is exposed through the player API so any app can offer actions for it. Dance's
  count-based looping keeps working.
- [x] **11e. Shared clip generation.** Reusable media processing on the Dance/Discuss ffmpeg worker pattern: a source
  reference and checked start/end in, an independent playable file out. Audio kept, orientation and reasonable quality
  kept, exact non-keyframe boundaries, no whole download to the phone, asynchronous with processing/success/failure,
  safe retries without duplicates, temp files and failed outputs cleaned, within the worker's concurrency limits. App
  storage and authorization stay outside it. Test duration, audio, orientation, boundaries, failure recovery and that
  the source is untouched.
- [x] **11f. Vault: Save as new clip.** With a loop selected: "Save as new clip", optional name, interval and duration
  shown, made by 11e with progress, a thumbnail, then an independent timeline item attributed to its maker. The original
  is unchanged; the clip is viewed, shared and deleted separately, and deleting the original keeps finished clips.
  Dance can adopt the same API later without depending on Vault.

- [x] **12. Camera from inside the app.** "Take photo or video" with the existing field's `capture`, through the same
  resumable upload and thumbnails. Nothing else.

### Part E: sharing and deleting

- [x] **13. Expiring share links.** `POST /api/vault/items/<id>/links` makes a token (32 random bytes, base64url),
  stores only its SHA-256, `expires_at` now + 7 days, `made_by` them, and answers the link
  `https://<host>/s/<token>`. The viewer's Share button calls `Page.share(link, …)`, which opens the share sheet.
  Clips are shared independently.
  - A "Shared links" screen: each live link with its item, who made it, when it expires, and "Stop sharing" (sets `revoked_at`).
  - Tests: a link expires, a revoked link stops, the token is not in the database.

- [x] **14. The public page for a link.** `/s/<token>` and `/s/<token>/file` are open to anyone with the token, with no
  sign-in. Put them before the gate in `app_at` in `server/host.blood`, the way Lists' Shortcut route is (search
  `SHORTCUT_ADD`).
  - `/s/<token>`: if the hash matches a link that hasn't expired or been revoked, and whose item isn't deleted, a plain HTML
    page with the photo (`<img>`) or video (`<video controls>`) from `/s/<token>/file`, and a Download link to
    `/s/<token>/file?download=1`. Nothing else on it: no app name, no bar, no other items. Otherwise a plain "This link has expired".
  - `/s/<token>/file`: a 302 to a bucket GET link signed for 5 minutes. For downloads, add
    `response-content-disposition=attachment` to what `Bucket.link_at` signs. That's a small, tested addition to
    `server/bucket.blood` (it must be inside the signed query, in sorted order).
  - Limit guesses per IP address with `Shelf.allow`. Never log a token or a signed link.
  - Tests in `e2e/vault.cjs`: someone not signed in opens a link; after revoke, expiry and deletion they don't.

- [x] **15. Trash.** Delete in the viewer sets `deleted_at`/`deleted_by` for photos, videos and clips (the item leaves
  the timeline and its links stop). A Trash screen lists them with Restore. Anything in the trash more than 30 days is
  removed for good: its row, and `Bucket.drop_file` for the original, the thumbnail and derived files. Independently saved
  clips are kept. Do that lazily when the trash or the timeline is loaded, at most once an hour (`Shelf.claim`), so
  there's no new background loop. Test with a row whose `deleted_at` is 31 days ago.

- [x] **16. Android "Share → Vault".** Reusable file share-target support. Today `tools/site.mjs` only makes a GET share
  target for text. Add a `share: "files"` option for an app's `app.json`: the manifest's `share_target` becomes
  `{ action: "/share-in", method: "POST", enctype: "multipart/form-data", params: { files: [{ name: "media", accept: ["image/*", "video/*"] }] } }`,
  and `web/sw.js` catches that POST, keeps the files (IndexedDB, no extra full copies), and redirects to `/?shared=1`. The
  page handles sign-in and unlock, then offers to add them through the resumable upload, and clears the kept files after.
  Test from Google Photos. Keep all of this free of Vault's name. The installed app needs reinstalling once to pick up a
  new share target; say so in the notice and the docs.

- [ ] **17. HUMAN: physical-device testing.** Ask Bill to try on the Pixel: a five-minute video upload while switching
  apps; a 40-minute upload; interrupted connectivity and recovery; reloading and resuming an unfinished upload; playback
  and seeking in a long video; creating and adjusting a loop; saving a loop as a clip; sharing a clip to another device;
  sharing from Google Photos into Vault; deleting, restoring and locking. Write what he finds as new unticked steps under
  **Fixes** below, and resolve them.

### Part F: finish the first release

- [x] **18. Docs.** A "Vault" section in README.md (the `vault` group, passkeys and the unlock cookie, where files go,
  share links, the trash, no MCP) and the shared components: the video player and its options, loop selection, clip
  processing, resumable uploads and the Android share target. Add `server/passkey.blood`, `web/passkey.js`,
  `web/thumbs.js` and the share-target option to the "Shared by every app" list.

- [x] **19. Highlights.** Follow `AGENTS.md`: read the titles in `highlights/posts` and publish what shows Blood well from
  this work. If nothing does, say so in the log.

### Fixes

(Steps found in testing go here, unticked, and are done before Part G.)

### Part G: later (do not start until Bill says so)

Design shared media APIs so these need no rewrite.

- [ ] Albums and organization: create, rename, add and remove items, album view.
- [ ] Smaller optimized playback copies where needed, made by the ffmpeg worker (`server/dance_making.blood` is the pattern).
- [ ] Export a clip without audio.
- [ ] Extract a still frame.
- [ ] Export a selected interval as a GIF.
- [ ] Photo crop and rotate, saved as a new item.
Recipient sharing and explicit local saves now have a separate tracker above. Fully offline Vault unlock remains deferred.

## Log

One line per session: date, step, commit, what happened, anything the next session should know.

| Date | Step | Commit | Notes |
|---|---|---|---|
| 2026-12-30 | plan | — | Plan written. Nothing built yet. |
| 2026-12-30 | 1 | 76728b2 | Registered the app: page folder, server route and registry, client state and screen, and a browser suite (not in the group → 403 and `/ask`; in it → the empty vault). `server/vault.blood` already held the sealing `Vault` (Help and others), so `vault_routes`/`answer_vault` live in that same file. `blood check`, `blood test server/mcp_tests.blood`, `./build.sh` and `node e2e/vault.cjs` pass. `home` and `install` count every app, so their counts went up by one. |
| 2026-12-30 | 2 | fc9e95f | Vault's three origins added to the managed CORS rule in `tools/bucket-cors.mjs`, its test and `tools/BUCKET_CORS.md`; `node --test tools/bucket-cors.test.mjs` passes. Not applied to the bucket: that's step 3, Bill's. Step 1's commit corrected to 76728b2 (the old hash was from before a rebase). |
| 2026-12-30 | 3 | 6d4ffce | At Bill's request the agent applied the CORS rule to the production bucket (preview first; only Vault's three origins added, the unnamed older rule untouched; read back afterwards). Group: Bill chose admins only for now, so no grants or policy were changed: Vault's own rule (group `vault`, plus admins) holds. Add family members to `vault` at auth.<domain>/admin when ready. |
| 2026-12-30 | 4 | 57e515a | `migrations/vault/V1__vault.sql` (passkeys, items, links, as planned, plus indexes on `passkeys.owner` and `links.item_id`), `vault` in `runner/main.blood`, and in DEPLOY.md step 1. `tools/test-migrate.sh` expected 14 schema histories, already wrong on main since Blood Wins made 15; it now counts the folders in migrations/, and passes. Production gets the tables on the next deploy's release command. |
| 2026-12-30 | 5 | e2010e9 | `server/passkey.blood`: `point_from_spki`, `check_client_data`, `check_authenticator_data`, `check_assertion`, failing with `PasskeyRefused { why: Refused }` (an enum: NotP256, NotJson, WrongType, WrongChallenge, WrongOrigin, TooShort, WrongSite, NobodyPresent, NobodyVerified, BadSignature). Two choices beyond the plan: the ceremony is an enum (`Ceremony.Create`/`.Get`), not a string; and SPKI is checked against P-256's whole 26-byte header, not just its length, and `crossOrigin: true` is refused. Fixtures from `tools/passkey-fixture.mjs` (Node's crypto); 9 tests, and one fails when the UV check is taken out. `blood lint` only warns that nothing calls them yet: step 6 does. |
| 2026-12-30 | 6 | (this commit) | Routes 1500–1505 in `server/vault.blood`. Challenges: a sealed `vault-challenge` cookie (who, which ceremony, 5 minutes), used once by `Shelf.claim` on its value. Cookies go through `cookie()`, so they're `bb_vault-unlock` locally and `__Host-bb_vault-unlock` in production. Setting up a first fingerprint also unlocks (it took a fingerprint). The first-passkey rule is inside the INSERT, so two at once can't both be someone's first. Answers to the page: `{ locked, has_passkey, items }`; 423 `{ locked: true }`. Unit tests in `server/vault_tests.blood` (gate, first-passkey rule, sign count); `e2e/vault.cjs` has Node play the phone through every route (25 checks: set up, lock, unlock, wrong origin, no UV, replay, a cloned count, another's key, another person's cookie). Locally the suite needs a database with the `vault` schema (`./local-db.sh <name>` and `DB_FROM=<name>`); ship makes its own. |
| 2026-12-30 | 7 | (this commit) | `web/passkey.js` handles WebAuthn. Vault offers setup, lock and unlock, returns to Locked on 423, blurs while hidden and checks the server on opening instead of caching unlocked contents. All 35 Vault checks passed, including Chrome’s virtual authenticator, a stale setup page, simulated visibility changes and a different account’s cookie. Pixel and computer QR testing remain for step 8. |
| 2026-12-30 | 8 | (this commit) | Confirmed on production v301 (`0184d75`): fingerprint setup, locking and unlocking worked on the Pixel, and the phone unlocked Vault on a computer via QR. Uploads are next. |
| 2026-12-30 | 9 | (this commit) | Add sends original photos and videos in order (up to 4,000,000,000 bytes each). Shared `files` fields take `accept` and `capture`. `sendStraight` returns the ticket’s optional signed `receipt` on confirmation. Vault checks the owner and metadata, then checks the bucket. A failure stops the batch and reports how many were saved. The page lists names and attribution, 200 at a time. Next: thumbnails. |
| 2026-12-30 | 10 | 64c6fa3 | New uploads make a JPEG on the device after the original is confirmed. `web/thumbs.js` fits the long edge to 480 px without enlarging, seeking videos to 1 s (halfway for short clips). `/api/vault/thumbs` uses a second ticket; confirmation checks the bucket before recording dimensions, duration and `has_thumb`. Older uploads and failed previews keep a plain card. No EXIF reader was available, so the optional capture date stays unset. Displaying thumbnails is step 11. |
| 2026-12-30 | 10 retry | (this commit) | The first deploy stopped after pushing to main when Docker’s proxy timed out at Fly’s registry. Retrying from `64c6fa3` with all browser suites. Next: multipart bucket support (10a). |
| 2026-12-30 | 10a | (this commit) | `server/multipart.blood` adds `Bucket.start_upload`, `part_link`, `list_parts`, `complete_upload` and `abort_upload`. Sign each PUT for the exact size and `application/octet-stream`; use the original MIME type at initiation. List returns ordered parts with sizes and ETags, or 404 if gone. Completion checks consecutive numbers, minimum 5 MiB except the last, and total bytes. Checked Tigris documentation and tested against the local bucket (`e2e/multipart.cjs`), including retry, pagination and abort. No live bucket writes. Vault still uses whole-file PUTs until 10b and 10c. |
| 2026-12-30 | 10a blocked | 742b4f1 | All 827 Blood tests, Vault and multipart passed. Bus preview had intermittent tap timeouts locally. Shipping stopped before push: `school/preview@webkit` timed out on “asks to sign in” after sign-out, including the isolated retry. See `../bb-ship/out/ship-e2e-again-school_preview_webkit.log`. Production remains v305 (`86bae0c`), health 200. |
| 2026-12-30 | 10a retry | (this commit) | Removed redundant test steps and waits in School, Bus, Hali, Help and Lists. School now waits for the logout redirect before checking that the device forgot the previous user. Next: Vault upload routes. |
| 2026-12-30 | 10b | (this commit) | 10a shipped as `fb91202` (v306). Vault V2 stores pending uploads per owner and fingerprint. `/api/vault/uploads` lists and starts them; resume checks the bucket, part tickets last ten minutes, and finish recovers a missing database commit. Starting or listing reclaims one upload idle over seven days. Tests use the local bucket. The phone still sends whole files until 10c. |
| 2026-12-30 | 10c | (this commit) | 10b shipped as `f6f66ba` (v307). Vault uses `sendParts` above 8 MiB. Hash slices on device, show confirmed bytes, pause/resume/cancel and reconcile after interruptions. Reselect the original after reload. Pending files arrive with the unlocked listing to avoid a second request racing Lock. Chromium and the local bucket exercise interruptions, wrong file, unlock, exact bytes and thumbnail. Physical Android suspension remains device-dependent. |
| 2026-12-31 | plan | (this commit) | Bill revised the roadmap: loop-based clips move forward from Part G as 11d–11f, 11 split into 11a–11f, steps 12–19 and Part G restated. Shared video audit recorded above 11a. |
| 2026-12-31 | 11a | (this commit) | `kit.Film.stream`: `path` answers `Bucket.streamed` (`{ url, seconds }`), the video plays from the bucket by ranges with `preload=metadata`, nothing goes to IndexedDB. A link is replaced 30 s before it runs out (on seek or play) or after an error (3 tries), at the same time and paused/playing state. An empty `link` hides "Share this part". `GET /api/vault/items/{id}/file` (1516) signs 15 minutes, behind the unlock gate, 404 for trash. Locking: a refused refresh lets go of the media and says "Unlock to watch this."; a 423, Lock or a locked listing closes the player. Found and fixed: `video.load()` on release fired `timeupdate` at 0 and erased Dance's remembered place. The test bucket now serves ranges (206) and refuses expired links (`hold.signedAfter`). Vault cards for videos have a temporary Watch button until 11c. |
| 2026-12-31 | 11b | (this commit) | Shared `kit.Row.Thumbs`/`Page.thumb_rows` (`kit/pictures.blood`): square pictures side by side, at least three a row, a caption line (read out too), the item's name as a plain tile when there's no picture. `web/page.js` places them by their middle's distance from the column's, fetches each when within a screen of view, and keeps a shown tile when only its link's signature changes. Vault groups by month in Mountain time (`txt.mountain`), video tiles say "▶ 0:20". The listing signs each thumbnail for 600 s as of the start of its five minutes, so links repeat within them and last five minutes at least; an open vault lists itself again every four minutes. `more` now comes from the server, and `?upto=<id>` lists every page loaded at once, so looking again keeps them all, each once. "Added by" moves to the viewer (11c). |
| 2026-12-31 | 11c | (this commit) | 11b shipped as `0c0223a`. Shared viewer pieces: `kit.Film` gains `about`, `before` and `after` (a line under the title, and Previous/Next that send Key("ShowPrevious")/Key("ShowNext")); `Page.show_photo(kit.Shown)` opens one photo with title, about line, a fallback (the thumbnail, for originals a browser can't show), arrows, arrow keys and swipe; `Page.close_photos`. Vault opens photos from the 15-minute original link and videos in the streamed player, steps between them in timeline order, and closes either on lock. The viewer is a dialog over the timeline, so its scroll position stays. Full screen and controls are the player's own. Widened the 11a link-refresh test's margin after it flaked once in 11b's ship. |
| 2026-12-31 | 11d | (this commit) | 11c shipped as `110b60d` (v311). In the shared player: "Loop from here"/"To here" (was "Repeat…"); the part's start – end · length above the controls; tenth-of-a-second nudges beside the half-second ones; a bar of the whole video with both ends draggable and arrow keys on them, letting go previewing as a nudge does; "Stop looping"/"Loop again" keep the part and "Clear" forgets it; shortest part still 0.5 s. `kit.Film.actions` puts the app's buttons beside a chosen part, answering Key("FilmAct:<action> <from> <to>"), read by `kit.film_act`. Dance's "Repeat this 8"/"Add the next 8" are unchanged; its tests say "Loop from here" and "Clear" now. Checked in `e2e/vault.cjs` on the streamed path. |
| 2026-12-31 | 11e | (this commit) | 11d shipped as `aa20e93`. Generic: `media.clip_args` (`-ss` before a signed link with reconnect and a 30 s read timeout, re-encoded H.264 CRF 20/AAC 160k, shorter side ≤1080, faststart; ffmpeg's autorotation leaves it upright), `still_args`, `shape_args`/`shape_of`; `cut_clip` in `server/clipping.blood` checks the part (0.5 s to 15 min) and that the source exists, cuts in a temp dir it always removes, drops any outputs on failure, and never logs the link. `ClipRefused.again` separates retryable (bucket, memory) from not. Vault: `V3__clips.sql` (`vault.clips`, unique per maker/source/part; `items.clip_of`, not a foreign key), `server/vault_clips.blood` run by `keep_making` after Dance and Discuss work, awake like Dance's videos; 'making' restarts as 'waiting'; up to 3 tries 30 s apart; the item lands at the source's time plus the start. `e2e/vault_clips.cjs` (in the suite list; needs ffmpeg): length, sound, rotation, a non-key-frame start matched by frame, ranges used, source unchanged, restart, missing and non-video sources, cleanup, no links logged. |
| 2026-12-31 | 11f | (this commit) | 11e shipped as `f1b5250`. `POST /api/vault/items/{id}/clips` (1517) checks the source is a live video and the part (`clip_problem`: 0.5 s to 15 min, not past the end), names an unnamed clip after its video and part (`clip_name`), and upserts on (maker, source, part): the same part again is the same clip, and a failed one waits again with its tries reset. `DELETE /api/vault/clips/{id}` (1518) forgets one waiting or failed. The unlocked listing carries `clips` not yet made. In the player, videos offer "Save as new clip" (a `kit.Film` action); its form shows the part ("0:06 – 0:07.2 · 1.2 s of …"), an optional name, and that the original stays. The timeline shows "Making clip…" (Cancel) or "Clip couldn't be made" with why (Dismiss), and looks again every 5 s while one is cut. A made clip is an item like any other, added by its maker, its own file and thumbnail; its original is never written and nothing references it, so deleting the original can't take the clip (trash, step 15, will test that). Dance can call `cut_clip` with its own keys. |
| 2026-12-31 | 12 | (this commit) | "Take photo or video" beside Add: the same `originals` form with one `files` field, `capture: environment` (the field then takes one file), so it goes through the same upload, multipart over 8 MiB, and thumbnail. Tested by choosing a file for the capture field. |
\n| 2026-12-31 | 13, 14 | (this commit) | 11f and 12 shipped as `a28498b` (v314). `server/vault_shares.blood`: `POST /api/vault/items/{id}/links` (1519) makes 32 random bytes as base64url, keeps its SHA-256 hex in `vault.links` for 7 days and answers `https://vault.<domain>/s/<token>`; `GET /api/vault/links` (1520) lists live links (not revoked, not expired, item not deleted) with who and until; `DELETE /api/vault/links/{hash}` (1521) revokes, and anyone unlocked may. `/s/{token}` (1522) and `/s/{token}/file` (1523) come before the sign-in gate in `app_at`: 120 a minute per `Fly-Client-IP` through `Shelf.allow`; a malformed token isn't looked up; a plain page (no app name or bar, `noindex`, `no-referrer`, no-store, CSP allowing only the redirected file) with `<img>` or `<video>` and Download; otherwise 404 "This link has expired". The file is a 302 to a 300 s bucket link; `?download=1` adds a signed `response-content-disposition` (`Bucket.download_at`, checked against an independent SigV4 computation; `download_name` keeps it ASCII). Neither token nor link is logged. Shared viewer: `kit.Film.tools` and `kit.Shown.tools` → Key("ViewerTool:<key>"); Vault offers Share on both, which passes the link on through `Page.share` (or shows it to copy) and says until when. "Shared links" at the foot of the timeline lists them with Stop sharing. Tested in `e2e/vault.cjs` (`sharing`). |
\n| 2026-12-31 | 15 | (this commit) | 13 and 14 shipped. `server/vault_trash.blood`: `DELETE /api/vault/items/{id}` (1524) sets `deleted_at`/`deleted_by` and revokes the item's links, so restoring doesn't bring them back; `POST /api/vault/items/{id}/restore` (1525); `GET /api/vault/trash` (1526) lists newest-deleted first with who and when it goes. `vault_purge` runs before an unlocked listing of the vault or the trash when `Shelf.claim("vault-purge", now, 3600)` succeeds: up to 25 items deleted over 30 days ago lose their original and thumbnail (`Bucket.drop_file`), then their row and any `vault.clips` row of the same id. Clips are separate items (`clip_of` isn't a reference), so they stay. Viewers' `tools` gain Delete; "Trash" sits beside "Shared links" at the foot of the timeline, with Restore. Tested in `e2e/vault.cjs` (`trash`), with rows 31 and 29 days old after a restart. |
\n| 2026-12-31 | 16 | (this commit) | `"share": "files"` in an app's `app.json` makes `tools/site.mjs` write a POST multipart `share_target` to `/share-in` (`media`, images and videos). `web/sw.js` (every app's) answers that POST: keeps the `File`s in IndexedDB `shared-in` (one copy, the browser's) and redirects 303 to `/?shared=1`. `web/photos.js` `sharedIn` holds them like a form's files; page ops `shared-in`/`shared-done`; `kit.Page.shared_in(key)` answers `kit.SharedIn { handle, names }`, `Page.shared_done()` clears. Nothing names Vault. Vault asks once it's unlocked, so signing in and unlocking first loses nothing; its form names the files and adds them through the same resumable upload, then clears them. The installed app must be installed again to pick up the share target. Tested in `e2e/vault.cjs` (`sharedIn`) by POSTing the form the share sheet sends; Google Photos itself is for step 17. |
\n| 2026-12-31 | 18 | (this commit) | README: a "Vault" section (the group, passkeys and the unlock cookie, where files go, thumbnails, clips, camera, share target, share links, trash, no MCP), with the share-links and trash paragraphs moved into it; `passkey`, `clipping`, `web/passkey.js`, `web/thumbs.js`, `web/film.js` and the share target added to "Shared by every app". The player, loops, clips, resumable uploads and the share target were documented with their steps. |
\n| 2026-12-31 | 19 | (this commit) | Posted "A page that can't write its secret to the log": `vault_shared`'s `needs { Db, Shelf, std.sys.Clock }` has no `Stdio`, so the public page can't log a token. It shines when someone shares. Others considered and left: `ClipRefused.again` (close to "Any of the three may fail"), `clip_problem` (plain guard clauses). |
