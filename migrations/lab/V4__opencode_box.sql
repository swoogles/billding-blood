-- What the desktop is for: an OpenCode box. Its server runs all the time behind a password, on the tailnet only; providers are
-- connected to it once, and every client (OpenCode on the Mac, its web page, the phone's app) uses them and switches between
-- them. A step can say what to paste in Terminal on the Mac for it.
ALTER TABLE steps ADD COLUMN paste text NOT NULL DEFAULT '';
UPDATE steps SET position = 80 WHERE id = 'fence';
INSERT INTO steps (id, position, stage, title, detail, device, paste) VALUES
  ('opencode-box', 82, 'OpenCode on build-01', 'Make it an OpenCode box',
   'Run "Set up OpenCode" here, or paste this. It installs OpenCode, keeps its server running with the machine behind a password of its own, and puts it on the tailnet over HTTPS. Tailscale''s HTTPS certificates must be on (admin console, DNS).',
   'build-01', 'ssh build-01 bash -s < ~/Repositories/billding-blood/tools/opencode-box.sh'),
  ('opencode-mac', 84, 'OpenCode on build-01', 'Open it from the Mac',
   'The first time, this keeps its password in Keychain, never on screen. After that it''s the same line, from anywhere on the tailnet.',
   'mac', '~/Repositories/billding-blood/tools/opencode-remote.command build-01'),
  ('opencode-providers', 86, 'OpenCode on build-01', 'Connect your providers to it',
   'In OpenCode on build-01, /connect each provider you use. Their keys stay on build-01, and every client switches between them with /models.',
   'build-01', '');
UPDATE steps SET position = 88, stage = 'OpenCode on build-01', title = 'Run the first build from OpenCode',
  detail = 'From OpenCode on the Mac, working on build-01.'
  WHERE id = 'first-build';
