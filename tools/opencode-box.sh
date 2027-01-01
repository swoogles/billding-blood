#!/usr/bin/env bash
# Makes a Linux machine, such as build-01, an OpenCode box: OpenCode's server runs all the time behind a password, on the
# tailnet only, and the Mac, a browser or the phone's app connect to it. Providers are connected to it once, in any of those.
# It runs on the machine itself, from the Mac:
#   ssh build-01 bash -s < tools/opencode-box.sh            installs it, or puts it right; Lab's "Set up OpenCode" does this
#   ssh build-01 bash -s upgrade < tools/opencode-box.sh    upgrades OpenCode and restarts its server
# It never prints the password, since Lab keeps what it prints. tools/opencode-remote.command reads it over SSH into Keychain.
set -euo pipefail
port=4096
conf="$HOME/.config/opencode-box"
env="$conf/env"
unit="$HOME/.config/systemd/user/opencode.service"
# One place to find it, for SSH commands that don't read the login shell's PATH.
link="$HOME/.local/bin/opencode"

find_opencode() {
  for c in "$(command -v opencode || true)" "$link" "$HOME/.opencode/bin/opencode"; do
    if [[ -n $c && -x $c ]]; then readlink -f "$c"; return 0; fi
  done
  return 1
}

if [[ ${1:-} == upgrade ]]; then
  oc=$(find_opencode) || { echo "OpenCode isn't here yet: run this without upgrade first." >&2; exit 1; }
  "$oc" upgrade
  systemctl --user restart opencode
  echo "OpenCode's server is $(systemctl --user is-active opencode)."
  exit 0
fi

oc=$(find_opencode || true)
if [[ -z $oc ]]; then
  echo "Installing OpenCode…"
  curl -fsSL https://opencode.ai/v2/install | bash
  oc=$(find_opencode) || { echo "OpenCode installed, but not where this looks. Link it to $link and run this again." >&2; exit 1; }
fi
mkdir -p "$(dirname "$link")"
[[ $(readlink -f "$link" 2>/dev/null) == "$oc" ]] || ln -sf "$oc" "$link"
echo "OpenCode: $("$oc" --version 2>/dev/null || echo "$oc")"

# Its own password, made once and kept where only this user reads it.
mkdir -p "$conf" "$(dirname "$unit")"
chmod 700 "$conf"
if [[ ! -s $env ]]; then
  (umask 077; printf 'OPENCODE_PASSWORD=%s\n' "$(openssl rand -base64 36 | tr -d '/+=\n')" > "$env")
  echo "Made its password, in $env."
fi

# On localhost only: tailscale serve, below, is the only way in.
cat > "$unit" <<UNIT
[Unit]
Description=OpenCode's server, for the Mac, a browser and the phone, over the tailnet
After=network-online.target

[Service]
EnvironmentFile=$env
ExecStart=$oc serve --hostname 127.0.0.1 --port $port
Restart=on-failure
RestartSec=5

[Install]
WantedBy=default.target
UNIT

# Lingering starts it with the machine, and keeps it going with nobody logged in.
if ! loginctl enable-linger "$USER" 2>/dev/null && ! sudo -n loginctl enable-linger "$USER" 2>/dev/null; then
  echo "It stops when you log out until you run, once: sudo loginctl enable-linger $USER" >&2
fi
systemctl --user daemon-reload
systemctl --user enable opencode >/dev/null 2>&1
systemctl --user restart opencode
sleep 3
state=$(systemctl --user is-active opencode || true)
echo "OpenCode's server is $state."
if [[ $state != active ]]; then journalctl --user -u opencode -n 20 --no-pager >&2 || true; exit 1; fi

# On the tailnet, over HTTPS, at https://<this machine>.<tailnet>.ts.net; nowhere else.
if ! tailscale serve --bg "$port" >/dev/null 2>&1 && ! sudo -n tailscale serve --bg "$port" >/dev/null 2>&1; then
  echo "tailscale serve wasn't let: run, once, sudo tailscale set --operator=$USER, and turn on HTTPS certificates in Tailscale's admin console (DNS). Then run this again." >&2
  exit 1
fi
name=$(tailscale status --json | python3 -c 'import json, sys; print(json.load(sys.stdin)["Self"]["DNSName"].rstrip("."))')
echo "OpenCode is at https://$name"
