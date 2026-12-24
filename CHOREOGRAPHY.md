# Move the Butte: Scala to Blood

## Resume here

Base `1460e20`, plan `f85866d`. Use the isolated clone `../editor-main`
directly on main; `../billding-editor` was the initial staging worktree. Plan extended `eaf0cd9`.
Next: M5 lifecycle operations. Preserve the one-commit-per-gesture
boundary and keep live motion off the network. Scala compatibility test `bdd8e9c`,
Blood models and cue timing `4127aa7`. `GET /api/dance/stage/{piece}` is a
signed-in on-demand snapshot (no writes). Test DB `editor_stage_4127`.
The local Scala host was exercised via Chromium; the actual editor still needs a
synthetic playable song and a walkthrough (the music page mounts StageMap only once playable).
Leader position edits enabled for existing playable blocking only. Uploaded
plans remain read-only until imported. No schema changes.
Local synthetic database `editor_1460e20` on 127.0.0.1:5432 from `./local-db.sh editor_1460e20`.
Use `PGHOST=127.0.0.1 DB=editor_1460e20 node e2e/<suite>.cjs`.
On this Mac `export NODE_PATH=$TMPDIR/opencode/editor/node_modules` (Playwright
1.49.1 for cached browsers), `BROWSER=webkit` for WebKit, `SHOTS` for screenshots.
Use a fresh DB per Feasts run (existing groceries change which item appears first).
Concurrent changes through `f49debe` include a parallel harness and leader/calendar
features. Run `PGHOST=127.0.0.1 DB=editor_counts_52 E2E_PORT=9121 node e2e/all.cjs stage stage_edit positions dance dance_music`
using the isolated empty template database; the runner drops its own test copies.
Direct runs default to 8090. Scala reference uses 8186.

### Release log

- 2026-12-24 Video song clock + editor play `f0986a1`, Fly image
  `deployment-01MAKKEBYE6GJJZ87GA74EKAWP`. Health 200, six web assets match.
  Chromium+WebKit dance_film_song, stage_play; Chromium stage, stage_edit, positions,
  dance_music, dance_film. 88 Blood tests.

- 2026-12-23 Add/remove `347638a`, Fly v51 `01MAJC1536CSZF0J3HJH9VNWFE`.
  Health and twelve matching assets. Integrated schedule `128260d` for the
  following timing work. Synthetic template editor_counts_52 includes Scala
  origin/main V15__schedule.sql and the local-db.sh schedule fixture.

- 2026-12-23 Empty sections `c568038`, Fly v50 `01MAJBSVA8HD62N5H678VCNK8C`.
  Fly and HTTP healthy, twelve matching assets.

- 2026-12-23 Adjacent copy `cf4593e`, Fly v48 `01MAJB5W2PSE3Q5F2QKXDYA8PN`.
  Health and twelve assets verified. Concurrent video changes through `9a9cb2c`
  integrated before empty-section work.

- 2026-12-23 Turn and pinch `454e5e9`, Fly v47 `01MAJB042M3P65EQQXFKZXEJK0`.
  Fly and HTTP healthy, twelve matching assets. 225 Blood tests passed.

- 2026-12-23 One-finger trackpad `98e2dc4`, Fly v46 `01MAJAHS0DSPB6DC5GAB6YJEKR`.
  Fly and HTTP healthy, twelve matching assets.

- 2026-12-23 Leader editing `795c743`, Fly v45 `01MAJA776R2A3QAAA5J4PXZ65E`.
  Health passing, unsigned stage request 401, eleven matching assets.

- 2026-12-23 Offline snapshots `882c5b4`, Fly v44 `01MAJ9GTCENKGX8YH3WV2G65BB`.
  Passing Fly and HTTP checks and ten matching assets. Verified Chromium and
  WebKit reopening and browsing with local server stopped. Snapshots use IndexedDB
  keys including owner and path and share sign-out cleanup with rehearsal files.

- 2026-12-23 Local conditional saves `c8dff70`, Fly v43
  `01MAJ9ASC5VKNZQ1ES3HFNSRQ1`. Health and nine stage assets verified.
  Write route guarded by `config.dev_login`; deployed app remains read-only.

- 2026-12-23 Selection `318a5e3`, Fly v42 `01MAJ8XP3F6EKXX9KFHPKN4PDZ`,
  built on `f49debe` after concurrent releases. Fly and dance health passing,
  nine assets including stage, filmstrip and shared WASM compared byte-for-byte.
  Inspected phone and landscape screenshots. Read-only, no stage writes.

- 2026-12-23 Two-level browsing `a602a1a`, Fly v35 `01MAHYYSKCC3CNYNHBXD2KS1D0`.
  Fly and dance health passed, compared nine assets including filmstrip.js and
  stage files. Chromium/WebKit stage and Chromium dance_music passed, 167 Blood
  tests. Includes discovery without song, empty cues, chapter timestamps and
  counts, lettered parts, thumbnails, touch scrolling, keyboard and centering.
  Uploads without active blocking use one card per uploaded pose. Add/context
  actions remain gated on safe editing. Navigation resets on close to media time.

- 2026-12-23 Stage viewer `68a529b`, Fly v34 `01MAHYPB7H27JS5H7WJKBDDBNP`.
  Passing health checks, compared WASM, page.js, theme.css, dance app.js, stage.js,
  stage.css and sw.js. Chromium and WebKit stage tests passed; inspected phone,
  landscape and tablet screenshots. Chromium dance_music passed. View formations
  works without a song from a music URL. Opens on the pose at the sampled time;
  synchronized animation and offline access remain outstanding.

- 2026-12-23 Stage API `42f1bc5`, Fly v33 `01MAHYCBKECVPWAC7PTJJHABX1`.
  Passing Fly check; dance health ok, anonymous stage GET 401. Verified dance
  service worker, WASM, CSS and form JS against build. No production test writes.

- 2026-12-23 Groceries `fce77ce`, Fly v32 `01MAHY0JETWN7XXQE8VFTTSW8Q`.
  Fly check passing, Lists `/__health` ok; compared surface.wasm, page.css, form.js
  and sw.js byte-for-byte. 165 Blood tests, check, both builds, Chromium/WebKit
  display + feasts passed. Phone screenshots caught and verified fix for dark
  detail backgrounds. Lint exits 1 with existing warnings including silent catches.
  Sheet uses native shared form picker and resolves item ID after live changes.
  Store-like lists get ⋯; wrapped check targets shared across apps.
Update this section and the checklist each increment. Record commit, release, verification, outstanding risks and next action.

Every session: load the Blood skill; read README.md and DEPLOY.md. Check worktrees,
dirty files, remote branches and recent changes. Fetch origin, use an isolated worktree
from latest main, preserve concurrent changes. Test only on synthetic isolated data.
Run blood test, check, lint and builds. Commit working slices and push to main without
force. Fetch and reconcile before push and deploy; rebuild after any code change.
Always ship each usable improvement immediately: `./build.sh`, `./linux.sh`,
`fly deploy --local-only --ha=false` (billding-blood). Verify Fly health and compare
live assets to local build each time. Production shares real Scala data; no test writes.
Continue without routine approval. Keep production usable between releases.

## Video, song clock and editor push (started 2026-12-24)

Owner's asks: keep building the formation editor and music-timed animation; a video should
show the formation moving with it (the Scala version does); always show where a video is in the
whole song, even when it is only a part of it. Song time = video time + `dance.videos.song_offset`
(Scala AudioSync; NULL when unmatched, then no stage). No song length is stored anywhere: the
page measures it from the kept song file when it has one.

- [x] V1 Server reads `song_offset` into `dance.Video.songOffset`.
- [x] V2 Shared film player (`kit.Within`, `web/film.js`): song time and current cue, bar for the
  whole song with the video's stretch, cue ticks and playhead, cue buttons inside the stretch,
  tap the bar to seek, shared-link text includes song time.
- [x] V3 Stage in step with the video (`dance.StagePlan.spans/moment_at/spots_at`, `filmStage`
  op in `web/apps/dance/stage.js`), caption "Chorus → Chorus B", tap a dancer to follow
  (remembered per piece on the device).
- [x] V4 Video rows say "Song from 1:05 · Chorus".
- [x] V5 From a video: open the full formations editor at the current song time (pause the video),
  and come back to the same place.
- [x] V6 Formations editor plays: play/pause with the rehearsal song (or silently) from the
  shown formation, dots walk on the song clock, filmstrips follow, stop leaves you editing
  the formation on screen.
- [x] V7 Music player bar (`kit` `Page.player` marks) shows each cue as a tick; the editor
  and the video show whole-song position. (Current formation on the music screen: open
  View formations and press Play.)
- [x] V8 Paths toggle (remembered): ghost of the previous formation and an arrow for each walk
  in, selected only when some are selected. `dance/paths.blood` finds pairs closer than 0.6
  on the walk (closed form) or standing; warning line names the closest, marks it on the
  stage, Select them, hide per formation. Scala has neither paths nor checks.
- [x] V9 Names… (leaders): kit form with one field per dancer; `dance/names.blood` tidies and
  checks; queued with the draft to `PUT /api/dance/stage/{piece}/names`, which compares the
  names under lock (retry is a no-op, another leader's change is 409). e2e `stage_names`.
- [x] V12 Spread into grid (Scala `Blocking.grid`: number order, ~√(n·w/d) columns, half
  squares when gap ≥ 1), selected only when some are selected, from the formation menu.
- [x] V13 Start a piece from scratch (groups + counts, ≤60, rows 1.5 apart) or from the upload
  (`Blocking.from`, sample each cue at +0.01), and "Start this piece over…" keeping names.
  `dance/blocking.blood` (groups line "Girls 6, Boys 4", Scala `problems`), `PUT
  /api/dance/stage/{piece}/blocking` insert-if-none or replace-if-seen. Leaders with no
  blocking get the Make form when opening formations ("Just look" keeps the upload view).
  Fixed: a late close of an old panel cleared the new panel's state.
- [x] V14 "Which one are you?" select in the editor and tap-to-follow on the video stage share
  `dance.me.<piece>` on the device; that dot grows (video also tags their name).
- [x] V15 Print: every formation (cue, letter, count, song time) two to a row, with the
  roster, through a hidden iframe. Editor label shows each formation's song time. Phone
  portrait video+stage sized to share the screen. (Video already resumes where left.)
- [x] V10 Unmatched video says so in its row ("Not lined up with the song"); leaders also see `note`.
- [x] V11 Scrub: the editor's song bar (formation ticks, cue lines, shaded walks, playhead); drag to
  see any moment, release opens the nearest formation.

- [x] V16 Phone editor kept its stage: occasional controls (Show names, Which one are you?,
  Names…, Pad settings, Print, Start over…) moved to a More… sheet; visible row is
  Formation… · Paths · More… (+ Drafts when relevant). Fixed the roster list showing
  whenever any option was `:checked`. stage_edit asserts the map ≥180px at 390×844.

- [x] V17 Leaders remove a video (Edit → Remove, confirmed; `DELETE /api/dance/videos/{id}`
  sets `removed_at` as Scala does). Move up is now a choice in the Edit form. Space plays
  and stops the formations when focus isn't on a control.

- [x] V18 Video rows show the whole stretch of song once this device has opened the video
  ("Song 0:08–2:00 · Chorus"): film.js reports its length as Key("FilmLength:<key> <s>").

- [x] V19 Fewer rows, more motion (user picked layout B + C). Arrow buttons gone (trackpad
  edges and arrow keys nudge); Swap appears only for exactly two picked; Clear is the ✕ on
  the "N selected" pill; group chips fill as they're picked; Undo/Redo sit in the bottom row;
  ‹ › gone: Play is a round button beside the timeline, and a sideways swipe on the stage or
  ←/→ steps formations; a section's formations are letter chips. Motion: dots glide between
  formations (Web Animations on an inner `.body`, so `transform` stays exact for tests),
  picked dots pop and breathe, a light follows the picked, paths' dashes walk, close passes
  pulse, timeline ticks light as reached with a glowing playhead, "✓ Saved" lifts and fades,
  trackpad text becomes ✥ after three uses. Off under reduced motion or the Minimal setting.
  Then: floor lit from the front (gradient + purple lip at the audience edge), dancers with
  a soft shadow, comet tails while playing, a ripple from everyone as each formation lands.
  Note: e2e screenshots lag one build (the service worker serves the old assets first).

- [x] V20 Real 3D stage (own WebGL2, no Three.js). `web/view3d.js` is shared with the traffic
  simulator (its camera `aim/orbit`, `seeing` matrix, `seen` projection, `programs`,
  `buffer`, `layout`, `box`; plus `lathe`, `ease`); traffic now imports it.
  `web/apps/dance/stage3d.js`: lit floor with boards, wings, glowing front lip, coloured
  light pools, a cyclorama, a follow light on the picked; lathe figures in group colours;
  shadows, breathing pick rings, gold "me" rings; HTML number tags. Cameras: Top, Balcony,
  Front row, Wings, My view (over your own shoulder, drag to turn), Director (overhead as a
  formation lands, low and to one side on each walk), and Free (drag/pinch/wheel). Ribbons:
  everyone's path through the song rising with time, with a bead at now. Taps pick dancers
  or send the floor point as the flat stage's `tap`, so trackpad editing works in 3D. The
  device remembers 3D and the seat. Fixed: the glide never ran (number regex matched "e").

- [x] V21 Spots on the video: "Line up…" asks for the stage's four corners on a paused frame
  (back left, back right, front right, front left), solves the floor homography (8×8
  elimination, `homography`/`homographyAt` in stage.js), keeps it per video on the device,
  and draws each dancer's ring and number (the followed one by name) where their feet should
  be, in step with the video. The video's stage can also switch to 3D (tap follows).
- [x] Every app's bar: Update is always there (`web/install.js`, `web/parts/bar.html`). A tap
  looks for a release and takes it; with nothing newer it says "Up to date"; if the server's
  sw.js VERSION isn't the kept cache, it unregisters, clears caches and reloads from the server.

- [x] V22 Live floor: More… → Live floor opens the phone's camera full screen; the first time
  it asks for the floor's four corners, then draws everyone's spot (yours by name) where
  they stand, stepping ‹ › and playing with the formations. Kept per piece on the device;
  Line up redoes it. The video and the camera share `floorSpots` in stage.js.
- [x] V23 Mirror, as in the studio (More…): the flat floor flips left to right with its words
  turned back; taps, arrow nudges, trackpad slides/edges/twists are flipped before Blood sees
  them, so editing goes the way it looks. Coach me while it plays (More…, needs "Which one are
  you?"): speaks "downstage left, 4 counts" (stage directions from the dancer's side) 1.6 s
  before each of your walks, "Hold. <formation>" when you stay, and clicks each count of the
  walk (higher on the last) with WebAudio.
- [x] V24 Record a clip (More…): a hidden 1280×720 3D stage from the Director's chair, with the
  song decoded from the device's kept copy (or fetched), composited with numbers, title and
  song time onto a canvas, recorded with MediaRecorder (mp4 where supported, else webm) from
  the formation on screen to the end or Stop; shared via the share sheet, else downloaded.
  Playwright's WebKit encodes nothing: the app then says it couldn't, rather than save an
  empty file. Not yet tried in real Safari.
- [x] V25 A leader's line-up is kept for everyone: `dance.video_lineups` (Scala migration
  V16__video_lineups.sql, only Blood reads/writes it; applied by hand to local billding_blood),
  `PUT /api/dance/videos/{id}/lineup` (leaders, eight numbers in or near the picture), corners
  come with each video. A device's own line-up wins over the shared one; a dancer's stays on
  their device. Until the Scala app has run V16 on a database, the videos go without line-ups
  (`to_regclass` check) and a leader's save says "this device only".

- [x] V26 The video's stage opens in 3D (Balcony) for everyone, so a shared link shows it that
  way; switching to flat is remembered on that device (`dance.film3d`). Without WebGL2 it stays
  flat and the 3D button is hidden.

- [x] V27 A wrong line-up is easy to throw away: Clear (beside Line up…) forgets this device's,
  stops showing the shared one here, and for a leader deletes it for everyone
  (`DELETE /api/dance/videos/{id}/lineup`). Spots turned off stay off after a reload
  (`dance.lineup.<film>.off`). A shared line-up made or cleared elsewhere reaches an open video
  when the fresh list arrives (`filmLineup`).

Next ideas (not started): formation names/notes; copy a formation to another section;
mirror is excluded (no generation tools); per-dancer counts view; music-screen mini stage;
keyboard shortcuts for play (Space) and scrub;.

## Release checklist

- [x] Independent Groceries release BEFORE dance work: full check target including
  informational attribution; ⋯ shared sheet for recipe(s), move, edit, aisle and
  remove. Preserve Undo, relationships, offline sync. No swipe actions.
- [ ] **0 Compatibility**: inventory Scala behavior, contracts, validation, permissions,
  styles, migrations and tests. Observe locally if possible. Map Blood gaps and
  reusable boundaries; commit synthetic fixtures and executable parity tests.
  Scala `../billding-software/apps/dance`: client FormationEditor, StageMap,
  Playback, Music, Clip, VideoFiles, LeaderAdmin, Main; shared Blocking; server
  StagePlans; platform client Trackpad and Strip. Blood `dance/`, client dance,
  dance_view, dance_music, app; server dance and dance_music; kit and web
  bottom-bar, bar JS/CSS, page, touch and sound.
- [x] **1a Read API**: synthetic Scala upload and blocking read by Blood, matching
  cue timing and fallback. `node e2e/stage.cjs` passes Chromium and WebKit on a
  fresh local DB, 167 Blood tests pass. Existing cue data for uprising must be
  absent, so run separately from dance_music.
- [x] **1b Read-only stage**: existing uploaded and leader plans, correct precedence
  and viewing access. Compatible models, full-screen accurate coordinates, wings,
  grid, center lines, audience below. Stable IDs/numbers, group colors and relative
  labels, optional names. Verify users can open existing pieces.
- [x] **2 Browse whole piece**: two reusable horizontal snapping strips. Ordered cue
  names/times, counts, empty states and stage miniatures above; lettered formations
  with counts/precise times below. Active indication, auto-center, retain scroll and
  selection, reduced motion, update changed thumbnails only. Reserve add/context actions.
- [x] **3 Basic editing**: taps including overlap chooser, multi-group toggles, partial
  and full counts, total and clear, highlights, single name follows dancer. Keep six
  selected through ten formations, section changes and previews. Move groups intact,
  swap exactly two. Gate production writes on leader authorization, durable sync,
  conflict handling and Undo below.
  - [x] Read-only selection: `kit/selection.blood` with 22px/min .55 reach and .6
    tie, shared sheet for overlap, partial and multiple groups, clear, keyboard
    roster, highlight and following name. Selection survives chapter and part
    changes including empty chapters; closing clears it. 220 Blood tests, check,
    scoped lint, both builds, stage/dance/dance_music in Chromium and WebKit.
  - [x] `c4c52b1` `dance/movement.blood` pure translation/swap, bounds and no-op tests.
    Serializable cross-section history uses cue ID/count and before/after points,
    checks all affected people before replay. `blood test dance/movement_tests.blood`,
    check and scoped lint passed. Not yet connected to browser or persistence.
  - [x] Verify identity against group and stage changes; keep original section
    plus target cue and part for conditional writes.
  - [x] Exercise conditional writes locally as two leaders plus a simulated Scala writer:
    compare section and roster under lock; patch only changed spots so optional
    keys survive. Test lost response + retry, changed cues, removed roster, denied
    leader, conflicting edits and independent sections. No production write route
    until the safety gates are met.
    `PUT /api/dance/stage/:piece/positions` checks authenticated account and
    piece leadership. Tested Chromium/WebKit positions: 204 retry without write,
    409 on changed cue, roster, section or lost race, 403 on wrong user,
    independent changes both saved and unknown JSON fields preserved. 222
    Blood tests passed, check, scoped lint, both builds. `E2E_PORT` avoids
    colliding with another session using the harness default port 8101.
  - [x] Local transaction, recovery, visible conflict UI, pending/resend and
    cross-section inverse replay. `node e2e/all.cjs stage_edit stage positions`
    on isolated template (`PGHOST`, `DB`, `NODE_PATH`, `E2E_PORT` above).
    Both browsers tested offline reload, mixed Undo/Redo across sections, restart,
    reconnect, swap, intervening Scala-style change, review draft, archive and
    reopen. `dance` and `dance_music` also passed; fixed test waiting for admin
    before account data arrived. Blood 222 tests, check, scoped lint, both builds.
    Drafts saved per account+piece via IndexedDB before conditional requests.
    Conflicts pause that piece; export JSON or archive draft and reopen latest.
    No automatic merge or backup import yet. Sign-out clears local data.
    Current commits serialize the whole working document; profile larger pieces
    and move toward incremental storage. Verify six selected through ten poses
    and physical phone usability during trackpad work.
- [ ] **4 Trackpad**: separate reusable indirect pointer surface. Match Scala thresholds;
  relative translation, sensitivity, velocity acceleration, half-square precision,
  edge nudges, optional live/release snap and haptics. Lock two fingers to rotation
  or scale around selection or stage center; optional 15° steps and half-square
  finish, visible pivot/live feedback, constrain stage/wings, handle extra pointers,
  interruptions and cancel. Persist device preferences. Integrate ghosts. Ship
  each interaction family. Verify group precision and comfort against Scala on phone.
  - [x] One pointer: shared `kit/trackpad.blood` and `web/trackpad.js`,
    edge taps, keyboard arrows, speed, boost, snap, starting positions and
    optional vibration. Chromium/WebKit `stage_edit` verifies live preview,
    cancellation on blur, one PUT on release, Undo, edge nudge and keyboard.
    Inspected 375×667, 390×844 and 844×390. Physical device testing pending.
  - [x] Two fingers: 8°/8% lock, 0.2–4× scale, optional 15° turn and half-square
    finish, pivot marker, stage or selection centre, clamped stage and wings.
    Chromium CDP touch and WebKit synthetic pointers exercise preview, cancel,
    release, Undo and saved pinch. A second finger replaces the uncommitted
    slide; either lift finishes the gesture. Lift both to slide again. A third
    pointer cancels. This differs from Scala's automatic slide continuation.
- [ ] **5 Lifecycle**: contextual sheets and all creation/copy/reset operations below.
  A leader can build an entire piece from scratch or from an upload.
  - [x] Copy positions from adjacent playable formations into an existing part,
    skipping empty cues and crossing sections. Preview selected-only or everyone;
    same conditional position save and Undo, no timing changes.
  - [x] Start an empty cue from the previous or next playable pose and its
    transition count. Requires existing playable blocking. Undo compares raw
    JSON to preserve extensions and refuses to erase the last playable cue.
    227 Blood tests, check, scoped lint, both builds; Chromium and WebKit
    stage_edit, positions, stage and dance_music passed including offline
    creation, reload, reconnect, Undo/Redo, conflicting insert and safe refusal.
  - [x] Formation menu adds a copy of the final pose after its walk plus four
    counts, using the next count when space is tight. Remove B–Z with confirmation.
    Undo/Redo targets count and cue; deletion refuses unrecognized Scala fields.
    Preserve dormant subs; display ordered by count regardless of storage order.
- [ ] **6 Timing and preview**: implement clock, timing and scrub checklist below.
  Preview immediately against music from the current rehearsal position.
  - [x] Formation menu edits walk counts and later starts. Carry later poses,
    pack at limits, keep dormant entries and raw Scala extensions, focus moved
    part on Undo/Redo. 230 Blood tests, check, scoped lint and both builds.
    stage_edit, positions, stage and dance_music passed Chromium/WebKit.
- [ ] **7 Offline and history**: finish queues, recovery and history below. Prove
  offline edit → close → reopen → continue → safe sync, including interrupted saves.
- [ ] **8 Named selections**: integrate shared subsets below; handle roster changes
  safely. Reuse across a whole piece without reselecting members.
- [ ] **9 Visualization**: paths and timed warnings below in playback and scrubbing.
  Inspect individual transitions before rehearsal.
- [ ] **10 Video**: existing and new rehearsal footage, offline where practical,
  speed/loop controls, synchronized follow-self stage, edit at current video time.
  Move between footage, stage and editing without losing place.
- [ ] **11 Refinement**: compare workflows directly with Scala; resolve parity gaps,
  accidental gestures and accessibility issues. Refine shortcuts, layouts, motion,
  responsiveness and battery usage continuously. Demonstrate an improved phone
  workflow from media through precise editing, review, sharing and later resumption.

## Cross-cutting requirements and remaining releases

These requirements apply throughout. No generation tools (circles, arcs,
lines, distribution, alignment, mirroring or choreography suggestions).

- [ ] Round-trip Scala → Blood → Scala losslessly. Scala owns migrations; coordinate
  additive schema changes there. Preserve unknown data and unrelated sections.
  Autosave sections and names independently; flush on exit. Persist whole-piece
  drafts locally before network, recover after reload/crash, retry on reconnect,
  show pending/save state, detect competing updates explicitly including Scala writes.
  Independent sections should merge. Never silently overwrite another leader.
- [ ] Persistent cross-section Undo/Redo: one effective completed gesture per entry,
  no intermediate events. Recoverable pre-destruction snapshots. Check remote
  intersections before replay and preserve unrelated changes.
- [ ] Shared piece selections for authorized leaders: stable IDs, overlapping,
  independent of groups; create, rename, update, delete.
- [ ] Start from uploads or named groups/counts with Scala limits and evenly spaced
  grid. Name dancers, populate empty sections, copy previous/next across boundaries
  including selected-only, add from existing, remove, reset individual/grid, guarded
  restart, printable sheets. Optional previous and movement-origin ghosts.
- [ ] Cue sections and count starts; transitions 2/4/8/16, adjust later times with
  feedback, enforce order and available space, hold then interpolate.
- [ ] Shared actual media clock for rehearsal, cues, transitions, video and manual
  scrubbing. Enter at current time, animate whole section with music or silently,
  follow self, pause anywhere, resume, stop immediately, return to relevant edit
  context. Optional directional paths including selection only. Dismissible warnings
  for overlaps and timed close passes/crossings; allow artistic choices.
- [ ] Portrait phone first (stage, strips, pad), landscape alongside, tablet persistent
  controls, desktop expanded; keyboard and mouse throughout. Maximize clear stage,
  thumb controls outside it. Extend shared bottom bar with Scala icon labels, active
  states, circular primary, compact accessible targets; centralize persistent/context
  actions, sheets and future gesture, collapse and scroll behavior.
- [ ] Reuse kit/web for gestures, strips, selection, bar, history, drafts, timeline
  and clock. Blood owns rules, state, geometry, timing, validation and persistence
  decisions; JS bridges browser facilities. Exercise offline, permissions, concurrent
  edits, crash recovery and device layouts before marking each relevant slice done.

## Verification matrix (add evidence as each lands)

- [ ] Blood: conversions, translation/bounds, rotation/scale, snapping/rounding,
  gesture thresholds, persistent selections, memberships, copying, timing,
  interpolation, Undo/Redo, serialization, conflicts and authorization.
- [ ] Chromium and WebKit: open choreography, select one and several groups, retain
  across sections, pad move, multi-pointer rotate/scale, selection-only copy,
  add/remove sub-formations, edit timing, music preview, scrub, cross-section
  Undo/Redo, pending reload, offline reconnect, concurrent leaders, denied writes.
- [ ] Inspect screenshots and actual hit targets on portrait/landscape phones and
  larger displays. Measure maximum roster and many formations. No full editor or
  unrelated thumbnail rebuilds on movement, mid-gesture writes, repeated expensive
  animation serialization, clock drift or layout jumps as controls change.

## Reference notebook — Scala c720242

`node e2e/stage-reference.cjs` passed against the locally staged Scala host with
a fresh disposable DB. Tests unauthenticated denial, signed-in viewer read and
403 on write, admin section write preserving siblings, cue precedence, missing
defaults, note, names, wing positions, sub timing and orphan retention. Inspected
390×844 Scala home: Home/Practice, raised round +, Pieces/Schedule, icons above
labels, active pill. Keep `web/bottom-bar.js` in charge of actions and scrolling,
`bar.js` for Account, `kit` for shared controls. Avoid `touch.js` scroll capture
on the pad. `web/sound.js` owns media; expose frame samples through the page
bridge. Blood `client/dance_music` already owns cue selection and player state.

- V12 `dance.stage_plans`, V13 `stage_blocking`, V7 `cue_sheets`: one row per
  piece, JSONB body, updated_by/at. V8 piece_leaders. Scala StagePlans GET
  `/api/stage/:piece` returns piece, plan, canEdit, blocking. Unknown piece 404.
  PUT/DELETE base upload, PUT blocking, PUT names, PUT/DELETE sections/:cue.
  1 MiB input. Missing blocking for section/names 409. Leaders.need checks piece;
  admins and explicit app grantees lead all. Reuse Blood server/dance `leads_of`;
  signed-in read independent of chosen pieces. Never trust cached canEdit.
  Scala jsonb_set replaces section or names without version check. Blood must
  compare expected subtree and roster atomically, retain other keys, surface
  mismatch with draft intact; timestamps alone conflict across unrelated edits.
  `web/outbox.js` drops 409 and falls back to in-memory storage on quota errors;
  do not use it alone for edits. Prefer an account-scoped IndexedDB transaction
  for affected section, inverse, redo state and pending operation before send.
  Keep a conflicting operation until explicit resolution. Verify commit completed,
  handle storage failure visibly, check account switches and sign-out. `web/files.js`
  shows transaction completion and `web/page.js` leave() handles sign-out cleanup.
- StageSize half_width/half_depth positive ≤30, wing defaults 0 (0–10); new
  stage 7/5/2. Origin center, +u right, +v down. StageMap viewBox starts
  (-w-wing,-d-.3), size (2(w+wing),2d+1.4). CSS in dance/server/src/main/tailwind.
  Group color order by smallest ID then name; label = team + sorted 1-based rank.
  Blocking: 1–60 unique numeric dancers, ≤5 groups (12 chars), names ≤24 trimmed,
  ≤200 sections keyed by cue ID (1–64). Exact roster of [u,v] pairs per part,
  wing/floor tolerance .01. Up to 25 subs plus A, distinct starts 1–512.
  Counts 1–64, default A=4/sub=2. Upload ≤500 formations with hold and transition
  in seconds; preserve optional note. Upload validation differs from blocking.
- Blocking.moments sorts cues and subs, excludes starts ≥ next cue minus .01s
  without removing stored data. Any playable moment supersedes upload. Start
  in first pose; following target's counts × beat clipped at next movement,
  linear interpolation after hold. Import samples at cue + .01. Editor room
  floor(delta/beat − .01), min 1, last 128. Shift carries later starts and
  packs to one-count gaps. New roster uses centered 1.5-unit rows; grid reset
  uses aspect ratio and numeric order. Scala debounces names/sections 700ms.
- FormationEditor hit radius max(.55, fingertip), ambiguity .6. Trackpad defaults
  8 units/width (2× speed), boost 1+min(2.5,1.2×pixels/max(1,ms)), snap .5.
  Tap travel <10px; nearest edge <25%. Lock rotation first above 8°, otherwise
  pinch above 8% change, minimum initial distance 20px, scale .2–4. Remaining
  finger resumes without tap. Strip centers inline, respects reduced motion.
  Scala Music samples currentTime; Main adds video songOffset, subtracts on
  seek. Clip loops at end, Playback samples every 2s, VideoFiles invalidates
  by version. Blood currently lists videos and signs downloads; needs offset,
  looping, clock and offline cache integration. No new generation tools.
