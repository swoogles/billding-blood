#!/bin/zsh -f
# Starts Lab's runner (`billding lab-runner`) with the Mac, and keeps it going. Double-click in Finder, or run from Terminal.
#   tools/lab-runner.command          builds the runner if there's none, writes a starter runner.json if there's none, asks for
#                                     the runner's key (hidden), keeps it in the login Keychain, starts the runner, and opens
#                                     Lab's page as this machine
#   tools/lab-runner.command update   copies a newer out/billding in and restarts it, keeping the key
#   tools/lab-runner.command stop     stops it and takes it out of the login items; the key stays in Keychain
# The key is never in shell history, an argument or a file. The commands stay in ~/.config/billding-lab/runner.json.
set -eu
cd "${0:A:h}/.."
label=com.billdingsoftware.lab-runner
home="$HOME/Library/Application Support/billding-lab"
plist="$HOME/Library/LaunchAgents/$label.plist"
log="$HOME/Library/Logs/billding-lab-runner.log"
domain="gui/$(id -u)"
config="${LAB_RUNNER_CONFIG:-$HOME/.config/billding-lab/runner.json}"

stop() { launchctl bootout "$domain/$label" 2>/dev/null || true }

if [[ ${1:-} == stop ]]; then
  stop
  rm -f "$plist"
  print "Stopped. The key is still in Keychain (billding-lab-runner); Keychain Access can delete it."
  exit 0
fi

if [[ ! -x out/billding ]]; then
  export PATH="$HOME/.blood/bin:$PATH"
  if ! command -v blood >/dev/null; then
    print -u2 "There's no out/billding to run, and no blood to build it with. Install Blood, or run ./build.sh."
    exit 1
  fi
  print "Building the runner (a few minutes the first time)…"
  blood build server --release -o out/billding
fi

# A starter file: checks for the lab's machines, each on the step it's about, which say Down until the machine is there.
if [[ ! -e $config ]]; then
  tailscale=$(command -v tailscale || print /Applications/Tailscale.app/Contents/MacOS/Tailscale)
  mkdir -p "${config:h}"
  cat > "$config" <<JSON
{
  "server": "${LAB_SERVER:-https://lab.billdingsoftware.com}",
  "commands": [
    { "name": "mac-tailscale", "device": "mac", "title": "Tailscale is up", "step": "apps", "every": 300, "timeout": 15, "run": ["$tailscale", "status"] },
    { "name": "mac-ssh-key", "device": "mac", "title": "An SSH key", "step": "apps", "every": 3600, "timeout": 5, "run": ["sh", "-c", "ls ~/.ssh/id_*.pub"] },
    { "name": "ping-kvm", "device": "kvm-01", "title": "Ping", "step": "comet", "every": 120, "timeout": 10, "run": ["ping", "-c", "1", "-t", "5", "kvm-01"] },
    { "name": "ping-build", "device": "build-01", "title": "Ping", "step": "reach", "every": 120, "timeout": 10, "run": ["ping", "-c", "1", "-t", "5", "build-01"] },
    { "name": "build-uptime", "device": "build-01", "title": "Uptime over SSH", "step": "first-command", "timeout": 20, "run": ["ssh", "-o", "BatchMode=yes", "-o", "ConnectTimeout=8", "build-01", "uptime"] },
    { "name": "setup-opencode", "device": "build-01", "title": "Set up OpenCode", "step": "opencode-box", "timeout": 1800, "run": ["sh", "-c", "scp -q -o BatchMode=yes \"\$0\" build-01:opencode-box.sh && ssh -o BatchMode=yes build-01 bash opencode-box.sh", "$PWD/tools/opencode-box.sh"] },
    { "name": "box-info", "device": "build-01", "title": "How the box is", "step": "opencode-box", "timeout": 30, "run": ["ssh", "-o", "BatchMode=yes", "-o", "ConnectTimeout=8", "build-01", "opencode-box", "info"] },
    { "name": "opencode-up", "device": "build-01", "title": "OpenCode's server", "step": "opencode-box", "every": 300, "timeout": 15, "run": ["ssh", "-o", "BatchMode=yes", "-o", "ConnectTimeout=8", "build-01", "systemctl", "--user", "is-active", "opencode"] },
    { "name": "upgrade-opencode", "device": "build-01", "title": "Upgrade OpenCode", "step": "opencode-box", "confirm": true, "timeout": 600, "run": ["ssh", "-o", "BatchMode=yes", "build-01", "opencode-box", "upgrade"] }
  ]
}
JSON
  print "Wrote $config, with checks for the lab's machines and OpenCode on build-01. Change it as the lab grows, then run this again with update."
fi

if [[ ${1:-} != update ]]; then
  read -rs 'key?Paste the runner key Lab made (hidden), then press Return: '
  print
  if [[ $key != lab_?* || $key == *[[:space:]]* ]]; then
    print -u2 'Expected a key beginning with lab_. Nothing changed.'
    exit 1
  fi
  # -U replaces one already there. Only `security` is let read it without asking.
  security add-generic-password -U -s billding-lab-runner -a "$USER" -w "$key"
  unset key
elif ! security find-generic-password -s billding-lab-runner -a "$USER" >/dev/null 2>&1; then
  print -u2 'No key in Keychain yet: run this without "update" first.'
  exit 1
fi

# Its own copy, so rebuilding or switching branches here never changes what's running.
mkdir -p "$home" "${plist:h}" "${log:h}"
cp out/billding "$home/billding.new" && mv -f "$home/billding.new" "$home/billding"
cat > "$home/start" <<START
#!/bin/zsh -f
# What launchd runs: the key from Keychain, into the runner's environment only.
set -eu
export LAB_RUNNER_KEY="\$(security find-generic-password -s billding-lab-runner -a "$USER" -w)"
export LAB_RUNNER_CONFIG="$config"
exec "$home/billding" lab-runner
START
chmod 700 "$home/start"

cat > "$plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$label</string>
  <key>ProgramArguments</key><array><string>$home/start</string></array>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>ThrottleInterval</key><integer>30</integer>
  <key>ProcessType</key><string>Background</string>
  <key>EnvironmentVariables</key><dict>
    <key>PATH</key><string>/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin</string>
  </dict>
  <key>StandardOutPath</key><string>$log</string>
  <key>StandardErrorPath</key><string>$log</string>
</dict>
</plist>
PLIST

stop
launchctl bootstrap "$domain" "$plist"
sleep 3
print "Running, and it starts again with the Mac. What it says goes to $log:"
tail -n 5 "$log" 2>/dev/null || true

# Lab's page, as this machine: the key goes to curl on its standard input, never as an argument.
if [[ ${1:-} != update ]]; then
  server=$(plutil -extract server raw -o - "$config" 2>/dev/null || true)
  name=$(security find-generic-password -s billding-lab-runner -a "$USER" -w | sed 's/^/Authorization: Bearer /' |
    curl -fsS --max-time 15 -H @- "$server/runner/me" 2>/dev/null | plutil -extract name raw -o - - 2>/dev/null || true)
  if [[ $name == [a-z]* ]]; then
    open "$server/?this=$name"
  else
    print -u2 "The server didn't take the key. Make a new one on Lab's page, and run this again."
  fi
fi
