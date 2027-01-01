-- The desktop is wiped and set up by hand now, with a monitor and keyboard, before the KVM and the UniFi gear arrive; they come
-- after. Starting the runner is walked through at the top of the page, and ticks itself when the runner first asks for work.
-- Steps keep their ids, so whatever was ticked stays ticked.
UPDATE steps SET position = 10, stage = 'Now, by hand' WHERE id = 'backup';
UPDATE steps SET position = 20, stage = 'Now, by hand',
  detail = 'Ubuntu Server 26.04 LTS for amd64: the same base t3os builds on, so its parts can come later without wiping again. Check the SHA-256, write it to a USB stick.'
  WHERE id = 'installer';
UPDATE steps SET position = 30, stage = 'Now, by hand', title = 'Mac ready',
  detail = 'Tailscale and an SSH key on the Mac; admin passwords in the password manager.'
  WHERE id = 'apps';
UPDATE steps SET position = 40, stage = 'Now, by hand',
  detail = 'The guide at the top of this page walks through it: a key, then one line pasted in Terminal. This ticks itself when the runner first asks for work.'
  WHERE id = 'runner';
UPDATE steps SET position = 50, stage = 'Now, by hand', title = 'Install Linux by hand',
  detail = 'Monitor, keyboard and Ethernet on the desktop. Boot the stick from the firmware''s boot menu, check the target disk''s model and serial against your notes before wiping it, and turn on OpenSSH in the installer.'
  WHERE id = 'install';
INSERT INTO steps (id, position, stage, title, detail, device) VALUES
  ('reach', 60, 'Now, by hand', 'Reach it from the Mac', 'Join it to Tailscale, SSH in over Tailscale with your key, and turn off password logins. Then the monitor can go.', 'build-01');
UPDATE steps SET position = 70, stage = 'Now, by hand', detail = 'One that only reads, such as Uptime over SSH, shown here once build-01 answers.' WHERE id = 'first-command';
UPDATE steps SET position = 80, stage = 'Now, by hand' WHERE id = 'first-build';
UPDATE steps SET position = 90, stage = 'Now, by hand', title = 'Fence it off in Tailscale',
  detail = 'Before any agent runs on it: a Tailscale policy lets the Mac reach build-01, and build-01 reach nothing else of yours. Test from both sides.'
  WHERE id = 'fence';
UPDATE steps SET position = 100, stage = 'Before the gear arrives' WHERE id = 'hdmi-atx';
UPDATE steps SET position = 110, stage = 'Before the gear arrives' WHERE id = 'shelf';
UPDATE steps SET position = 120 WHERE id = 'express';
UPDATE steps SET position = 130 WHERE id = 'bridge';
UPDATE steps SET position = 140 WHERE id = 'cables';
UPDATE steps SET position = 150 WHERE id = 'comet';
INSERT INTO steps (id, position, stage, title, detail, device) VALUES
  ('fence-lan', 160, 'Arrival day', 'Fence it off on the network', 'UniFi firewall rules keep build-01 away from the Comet, UniFi admin and the household network. Test from both sides.', 'build-01');
UPDATE steps SET position = 170,
  detail = 'From the Mac, with the desktop''s network unplugged: video, keyboard, power on and reset in the firmware, then boot the installer from the Comet and back out without installing.'
  WHERE id = 'recovery';
