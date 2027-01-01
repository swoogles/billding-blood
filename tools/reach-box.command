#!/bin/zsh -f
# Lets this Mac reach a freshly installed Ubuntu box over SSH by name, with its key: tools/reach-box.command build-01 [address]
#   1. Finds the box: an SSH server on the local network that says it's Ubuntu (or the address given, or asked for).
#   2. Asks the box's username (the one made in the installer), and puts `Host build-01` in ~/.ssh/config.
#   3. Makes this Mac an SSH key if it has none, and copies it to the box: the box's password, once.
#   4. Logs in with the key alone, to show it worked.
# Safe to run again. Once the box is on the tailnet, tools/opencode-remote.command points the same Host at its Tailscale name.
set -eu
name=${1:-build-01}
given=${2:-}
config="$HOME/.ssh/config"
begin="# >>> $name (tools/reach-box.command)"
end="# <<< $name"

say() { print -- "\n== $*" }

# Already done? Then just show it.
if ssh -o BatchMode=yes -o ConnectTimeout=5 "$name" true 2>/dev/null; then
  print "This Mac already reaches $name with its key: $(ssh -o BatchMode=yes "$name" 'echo "$(whoami)@$(hostname), $(. /etc/os-release && echo "$PRETTY_NAME")"')"
  exit 0
fi

say "Finding $name"
# The local network, from this Mac's address and mask: at most 1,024 addresses.
iface=$(route -n get default 2>/dev/null | awk '/interface:/ {print $2}')
mine=$(ipconfig getifaddr "$iface" 2>/dev/null || true)
mask=$(ipconfig getoption "$iface" subnet_mask 2>/dev/null || echo 255.255.255.0)
candidates=()
if [[ -z $given && -n $mine ]]; then
  ip2n() { local p=(${(s:.:)1}); print $(( (p[1] << 24) + (p[2] << 16) + (p[3] << 8) + p[4] )) }
  n2ip() { print $(( $1 >> 24 & 255 )).$(( $1 >> 16 & 255 )).$(( $1 >> 8 & 255 )).$(( $1 & 255 )) }
  m=$(ip2n $mask); net=$(( $(ip2n $mine) & m )); size=$(( (~m & 0xffffffff) + 1 ))
  (( size > 1024 )) && { net=$(( $(ip2n $mine) & 0xffffff00 )); size=256 }
  print "Looking on $(n2ip $net)–$(n2ip $(( net + size - 1 ))) for an SSH server that says it's Ubuntu (about 15 seconds)…"
  # Each address's SSH greeting, such as "SSH-2.0-OpenSSH_9.9p1 Ubuntu-3ubuntu3", 128 at a time.
  found=$(for (( i = 1; i < size - 1; i++ )); do n2ip $(( net + i )); done | grep -vx "$mine" |
    xargs -P 128 -I{} sh -c 'b=$(nc -G 2 -w 2 {} 22 </dev/null 2>/dev/null | head -n 1); case "$b" in *Ubuntu*) echo "{} $b";; esac' | sort -t . -k 4 -n)
  candidates=("${(@f)found}")
  [[ -z $found ]] && candidates=()
fi
if [[ -n $given ]]; then
  address=$given
elif (( ${#candidates} == 1 )); then
  address=${candidates[1]%% *}
  print "Found it at $address (${candidates[1]#* })."
else
  if (( ${#candidates} > 1 )); then
    print "More than one Ubuntu machine answers:"
    printf '  %s\n' "${candidates[@]}"
  else
    print "No Ubuntu machine answered. Is it on, installed, with OpenSSH on and its cable in?"
  fi
  print "Its address is on its screen after it starts, or log in there and run: ip -4 addr"
  read -r 'address?Its address: '
fi
[[ $address == [0-9]*.[0-9]*.[0-9]*.[0-9]* ]] || { print -u2 "That isn't an address like 192.168.4.20."; exit 1 }
nc -G 3 -z "$address" 22 2>/dev/null || { print -u2 "Nothing answers SSH at $address."; exit 1 }

say "Its login"
read -r "user?Your username on it, made in the installer [$USER]: "
user=${user:-$USER}

say "~/.ssh/config"
mkdir -p "$HOME/.ssh" && chmod 700 "$HOME/.ssh"
touch "$config" && chmod 600 "$config"
# Its own block, replaced each time; before `Host *`, since ssh keeps the first value it reads.
block="$begin
Host $name
  HostName $address
  User $user
  # Its key is known by this name, whatever address it's reached at, local or Tailscale.
  HostKeyAlias $name
$end"
rest=$(awk -v b="$begin" -v e="$end" '$0 == b {skip = 1} !skip && !(lead && /^$/) {print; lead = 0} $0 == e {skip = 0; lead = 1}' "$config")
print -r -- "$block"$'\n\n'"$rest" > "$config.new" && mv "$config.new" "$config"
print "Host $name is $user@$address."
# A box installed again has a new host key: forget the old one for this address and name.
ssh-keygen -R "$address" >/dev/null 2>&1 || true
ssh-keygen -R "$name" >/dev/null 2>&1 || true

say "This Mac's key"
key=""
for k in id_ed25519 id_ecdsa id_rsa; do [[ -s $HOME/.ssh/$k.pub ]] && { key="$HOME/.ssh/$k"; break }; done
if [[ -z $key ]]; then
  print "This Mac has no SSH key: making one. A passphrase is kept in Keychain; Return for none."
  key="$HOME/.ssh/id_ed25519"
  ssh-keygen -t ed25519 -f "$key" -C "$USER@$(scutil --get LocalHostName 2>/dev/null || hostname)"
  ssh-add --apple-use-keychain "$key" 2>/dev/null || true
fi
print "Copying ${key:t}.pub. It asks for your password on $name once; say yes to its fingerprint first."
ssh-copy-id -i "$key.pub" -o StrictHostKeyChecking=accept-new "$name"

say "Checking"
if ssh -o BatchMode=yes -o ConnectTimeout=8 "$name" true; then
  print "This Mac reaches $name with its key alone: $(ssh -o BatchMode=yes "$name" 'echo "$(whoami)@$(hostname), $(. /etc/os-release && echo "$PRETTY_NAME")"')"
  print "Next: Lab's step \"Make it an OpenCode box\"."
else
  print -u2 "The key didn't work. Run this again, or: ssh -v $name"
  exit 1
fi
