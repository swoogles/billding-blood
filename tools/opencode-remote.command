#!/bin/zsh -f
# OpenCode on an OpenCode box (tools/opencode-box.sh), from this Mac, over the tailnet:
#   tools/opencode-remote.command build-01            opens OpenCode's terminal interface on build-01's server
#   tools/opencode-remote.command build-01 --forget   forgets its password and address, to read them again next time
# The first time, it reads the box's password and address over SSH and keeps them: the password in the login Keychain, never on
# screen, in shell history or in an argument; the address in ~/.config/opencode-remote/. Providers connected there (/connect)
# are the box's, so /models switches between them from here, a browser or the phone's app alike.
set -eu
export PATH="$HOME/.opencode/bin:$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
host=${1:-build-01}
service="opencode-server-$host"
kept="$HOME/.config/opencode-remote/$host.url"

if [[ ${2:-} == --forget ]]; then
  security delete-generic-password -s "$service" -a "$USER" >/dev/null 2>&1 || true
  rm -f "$kept"
  print "Forgot $host's OpenCode password and address."
  exit 0
fi
if ! command -v opencode >/dev/null; then
  print -u2 "OpenCode isn't on this Mac: https://opencode.ai/docs/ says how to install it."
  exit 1
fi

if [[ ! -s $kept ]] || ! security find-generic-password -s "$service" -a "$USER" >/dev/null 2>&1; then
  print "Reading $host's OpenCode password and address over SSH, once…"
  password=$(ssh -o BatchMode=yes -o ConnectTimeout=10 "$host" 'sed -n "s/^OPENCODE_PASSWORD=//p" ~/.config/opencode-box/env')
  name=$(ssh -o BatchMode=yes -o ConnectTimeout=10 "$host" 'tailscale status --json' |
    plutil -extract Self.DNSName raw -o - - 2>/dev/null || true)
  if [[ -z $password || -z $name ]]; then
    print -u2 "$host has no OpenCode box yet, or isn't on the tailnet: make it one with tools/opencode-box.sh (Lab says how)."
    exit 1
  fi
  security add-generic-password -U -s "$service" -a "$USER" -l "OpenCode on $host" -w "$password"
  unset password
  mkdir -p "${kept:h}"
  print "https://${name%.}" > "$kept"
  # From now on, SSH to it (and Lab's runner) goes over the tailnet, from anywhere: the Host that reach-box.command made.
  cfg="$HOME/.ssh/config" begin="# >>> $host (tools/reach-box.command)"
  if grep -qxF "$begin" "$cfg" 2>/dev/null; then
    awk -v b="$begin" -v e="# <<< $host" -v n="${name%.}" '$0 == b {inside = 1} inside && $1 == "HostName" {$0 = "  HostName " n} $0 == e {inside = 0} {print}' "$cfg" > "$cfg.new"
    mv "$cfg.new" "$cfg" && chmod 600 "$cfg"
    print "SSH to $host now goes over the tailnet, as ${name%.}."
  fi
fi

url=$(<"$kept")
export OPENCODE_PASSWORD="$(security find-generic-password -s "$service" -a "$USER" -w)"
print "OpenCode on $host, at $url"
exec opencode --server "$url"
