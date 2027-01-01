-- opencode-box now sets the whole machine up the way t3os would, for OpenCode, and joins it to the tailnet. It runs once by
-- hand, for the sudo password, right after the Mac can reach the box; Lab can run it again after that.
UPDATE steps SET detail = 'Monitor, keyboard and Ethernet on the desktop. Boot the stick from the firmware''s boot menu, check the target disk''s model and serial against your notes before wiping it, and turn on OpenSSH in the installer (it can take your keys from GitHub).'
  WHERE id = 'install';
UPDATE steps SET detail = 'Put its address on the local network (the installer shows it) in the Mac''s ~/.ssh/config as Host build-01, then copy the Mac''s key to it. The next step joins it to Tailscale.',
  paste = 'ssh-copy-id build-01'
  WHERE id = 'reach';
UPDATE steps SET position = 62, title = 'Make it an OpenCode box',
  detail = 'It asks for the sudo password once, and for a Tailscale login if it isn''t on yet. Then it sets the machine up as t3os would, for OpenCode: dev tools and Chrome, no sleeping, keys-only SSH, a firewall, and OpenCode''s server on the tailnet over HTTPS (turn on HTTPS certificates in Tailscale''s admin console first). After this, Set up OpenCode here runs it again.',
  paste = 'scp ~/Repositories/billding-blood/tools/opencode-box.sh build-01: && ssh -t build-01 bash opencode-box.sh'
  WHERE id = 'opencode-box';
UPDATE steps SET detail = 'Before any provider is connected to it: a Tailscale policy lets the Mac reach build-01, and build-01 reach nothing else of yours. Test from both sides.'
  WHERE id = 'fence';
