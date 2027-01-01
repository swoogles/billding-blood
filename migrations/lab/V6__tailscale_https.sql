-- Its own step: tailscale serve, which puts OpenCode on the tailnet over HTTPS, needs two settings in Tailscale's admin console.
INSERT INTO steps (id, position, stage, title, detail, device, paste) VALUES
  ('tailscale-https', 61, 'Now, by hand', 'Turn on HTTPS in Tailscale',
   'In Tailscale''s admin console, DNS: MagicDNS on, then Enable HTTPS under HTTPS Certificates. The box''s Tailscale name (build-01.<tailnet>.ts.net) goes in a public certificate log, though nobody outside the tailnet can reach it.',
   '', 'open https://login.tailscale.com/admin/dns');
