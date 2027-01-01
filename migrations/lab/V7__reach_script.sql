-- Reaching the box is one pasted line: tools/reach-box.command finds it, names it in ~/.ssh/config and copies the Mac's key.
UPDATE steps SET title = 'Reach it from the Mac',
  detail = 'With Ubuntu installed and the desktop on its cable, paste this on the Mac. It finds the desktop on the local network (or asks for the address on its screen), asks your username there, adds Host build-01 to ~/.ssh/config, and copies the Mac''s key over: it asks for the desktop''s password once. It ends by logging in with the key. Later, Open it from the Mac moves the same Host to Tailscale.',
  paste = '~/Repositories/billding-blood/tools/reach-box.command build-01'
  WHERE id = 'reach';
