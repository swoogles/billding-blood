-- Lab: setting up the home lab, and running commands on its devices through a runner at home (lab/runner.blood).
-- Emails are in the one spelling `canonical_email` gives them.

-- A step of the setup, in the order to do it. One ticked has `done_at`.
CREATE TABLE steps (
  id        text PRIMARY KEY,
  position  integer NOT NULL,
  stage     text NOT NULL,
  title     text NOT NULL,
  detail    text NOT NULL DEFAULT '',
  device    text NOT NULL DEFAULT '',
  done_at   timestamptz,
  done_by   text NOT NULL DEFAULT '',
  note      text NOT NULL DEFAULT ''
);

-- A machine at home that asks for work. Only its key's SHA-256 (base64url) is kept; the key is shown once. `commands` is what it
-- said it offers when it last started (lab.Command as JSON): names and titles, never what they run.
CREATE TABLE runners (
  name      text PRIMARY KEY CHECK (name ~ '^[a-z][a-z0-9-]{0,39}$'),
  key_hash  text NOT NULL UNIQUE,
  made_by   text NOT NULL,
  made_at   timestamptz NOT NULL DEFAULT now(),
  seen_at   timestamptz,
  commands  jsonb NOT NULL DEFAULT '[]'
);

-- One run of a command, asked for on the page and taken by its runner. Ids are made on the server.
CREATE TABLE jobs (
  id           text PRIMARY KEY,
  runner       text NOT NULL REFERENCES runners (name) ON DELETE CASCADE,
  command      text NOT NULL,
  title        text NOT NULL DEFAULT '',
  device       text NOT NULL DEFAULT '',
  state        text NOT NULL DEFAULT 'queued' CHECK (state IN ('queued', 'running', 'done', 'failed', 'refused', 'lost')),
  asked_by     text NOT NULL,
  asked_at     timestamptz NOT NULL DEFAULT now(),
  started_at   timestamptz,
  finished_at  timestamptz,
  exit         integer,
  output       text NOT NULL DEFAULT ''
);
CREATE INDEX jobs_waiting ON jobs (runner, asked_at) WHERE state = 'queued';
CREATE INDEX jobs_asked ON jobs (asked_at DESC);

INSERT INTO steps (id, position, stage, title, detail, device) VALUES
  ('backup',          10, 'Before delivery', 'Back up the desktop', 'Restore a sample file to prove it. Note the target disk''s model, size and serial number.', 'build-01'),
  ('hdmi-atx',        20, 'Before delivery', 'Check HDMI at boot and the front-panel header', 'Find the motherboard manual, photograph the front-panel wiring and compare it with the ATX board''s pinout.', 'build-01'),
  ('shelf',           30, 'Before delivery', 'Pick the shelf', 'Ventilated, two outlets, and a free LAN port on the ISP router for the Express 7.', ''),
  ('apps',            40, 'Before delivery', 'Phone and Mac ready', 'UniFi and WiFiman on the phone; Tailscale and an SSH key on the Mac; admin passwords in the password manager.', ''),
  ('installer',       50, 'Before delivery', 'Download and verify a Linux installer', 'Ubuntu Server LTS for amd64 unless there''s a reason otherwise. List what one real build needs.', 'build-01'),
  ('express',         60, 'Arrival day',     'Set up the Express 7', 'ISP LAN to its WAN. Keep household Wi-Fi as it is; make a separate lab network, join it from the Mac, update.', 'express-7'),
  ('bridge',          70, 'Arrival day',     'Adopt the bridge switch', 'Adopt it wirelessly near the Express, update it, then move it to the shelf and check it comes back.', 'bridge-01'),
  ('cables',          80, 'Arrival day',     'Cable the shelf and fit the ATX board', 'Bridge to desktop Ethernet, bridge PoE to the Comet. PC unplugged for the ATX board; then HDMI, USB and ATX to the Comet.', 'kvm-01'),
  ('comet',           90, 'Arrival day',     'Secure the Comet', 'Update it, give it its own password, turn on Tailscale. No port forwarding.', 'kvm-01'),
  ('recovery',       100, 'Recovery test',   'Recover with the desktop''s network unplugged', 'From the Mac: video, keyboard, power on and reset in the firmware, then boot the installer from the Comet.', 'kvm-01'),
  ('install',        110, 'Install',         'Install Linux, SSH and Tailscale', 'Check the target disk first. Reboot and reconnect over Tailscale.', 'build-01'),
  ('first-build',    120, 'Install',         'Run the first build', '', 'build-01'),
  ('fence',          130, 'Install',         'Fence the build host off', 'Before any agent runs: UniFi firewall rules and Tailscale policy keep build-01 away from the Comet and UniFi admin. Test from both sides.', 'build-01'),
  ('runner',         140, 'Lab app',         'Start the runner on the Mac', 'Make a key here, write ~/.config/billding-lab/runner.json, and run billding lab-runner.', 'mac'),
  ('first-command',  150, 'Lab app',         'Run a command from Lab', 'One that only reads, such as uptime over SSH.', 'build-01');
