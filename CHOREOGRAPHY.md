# Move the Butte: Scala to Blood

## Resume here

Base `1460e20`, plan `f85866d`. Use the isolated clone `../editor-main`
directly on main; `../billding-editor` was the initial staging worktree. Groceries first.
Local synthetic database `editor_1460e20` on 127.0.0.1:5432 from `./local-db.sh editor_1460e20`.
Use `PGHOST=127.0.0.1 DB=editor_1460e20 node e2e/<suite>.cjs`.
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

## Release checklist

- [ ] Independent Groceries release BEFORE dance work: full check target including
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
- [ ] **1 Read-only stage**: existing uploaded and leader plans, correct precedence
  and viewing access. Compatible models, full-screen accurate coordinates, wings,
  grid, center lines, audience below. Stable IDs/numbers, group colors and relative
  labels, optional names. Verify users can open existing pieces.
- [ ] **2 Browse whole piece**: two reusable horizontal snapping strips. Ordered cue
  names/times, counts, empty states and stage miniatures above; lettered formations
  with counts/precise times below. Active indication, auto-center, retain scroll and
  selection, reduced motion, update changed thumbnails only. Reserve add/context actions.
- [ ] **3 Safe editing**: taps including overlap chooser, multi-group toggles, partial
  and full counts, total and clear, highlights, single name follows dancer. Keep six
  selected through ten formations, section changes and previews. Move groups intact,
  swap exactly two. Gate production writes on leader authorization, durable sync,
  conflict handling and Undo below.
- [ ] **4 Trackpad**: separate reusable indirect pointer surface. Match Scala thresholds;
  relative translation, sensitivity, velocity acceleration, half-square precision,
  edge nudges, optional live/release snap and haptics. Lock two fingers to rotation
  or scale around selection or stage center; optional 15° steps and half-square
  finish, visible pivot/live feedback, constrain stage/wings, handle extra pointers,
  interruptions and cancel. Persist device preferences. Integrate ghosts. Ship
  each interaction family. Verify group precision and comfort against Scala on phone.
- [ ] **5 Lifecycle**: contextual sheets and all creation/copy/reset operations below.
  A leader can build an entire piece from scratch or from an upload.
- [ ] **6 Timing and preview**: implement clock, timing and scrub checklist below.
  Preview immediately against music from the current rehearsal position.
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
