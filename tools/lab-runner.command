#!/bin/zsh -f
# Starts Lab's runner (`billding lab-runner`) with the Mac, and keeps it going. Double-click in Finder, or run from Terminal.
#   tools/lab-runner.command          asks for the runner's key (hidden), keeps it in the login Keychain, and starts the runner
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
  print -u2 "Build it first: ./build.sh (or blood build server --release -o out/billding)."
  exit 1
fi
if [[ ! -r $config ]]; then
  print -u2 "Write $config first. Lab's page and lab/README.md say what goes in it."
  exit 1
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
