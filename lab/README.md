# Lab

Lab (`lab.billdingsoftware.com`, for the `lab` group and admins) tracks the home lab's setup steps and runs commands on its
machines. The steps are rows in `lab.steps`, first seeded by `migrations/lab/V1__lab.sql`.

## How commands run

Fly never reaches into the home network, so it needs no tailnet and no open port. A **runner** at home, such as the Mac, asks:

```text
Lab on Fly  ◄── POST /runner/next every 2 s, with its key ──  billding lab-runner on the Mac ── ssh / tailscale ──► build-01, kvm-01, …
```

- The runner's file lists what it may run. It tells Lab each command's name, device and title, never what it runs.
- The page can only ask for a command by that name. The runner refuses any name that isn't in its file, and runs the program
  and arguments without a shell.
- Only the key's SHA-256 is kept. Making a new key for a runner on the page stops the old one at once.
- A job the runner took when it stopped is marked lost when the runner starts again.

## Starting the runner

Lab's page walks through this at the top until the runner is running with a check, and ticks each part itself as the server
sees it happen. On a Mac it gives the line to paste in Terminal, with a button to copy it. The page remembers which runner the
device it's open on is (`?this=<runner>` in its address sets it, as `tools/lab-runner.command` does, and each runner has a
"This device is" button), and says so at the top.

By hand:

1. On Lab's page, choose **Connect a runner**, name it (`mac`) and keep the key in the password manager. It's shown once.
2. Write `~/.config/billding-lab/runner.json` (or point `LAB_RUNNER_CONFIG` elsewhere):

   ```json
   {
     "server": "https://lab.billdingsoftware.com",
     "commands": [
       { "name": "uptime", "device": "build-01", "title": "Uptime", "run": ["ssh", "build-01", "uptime"] },
       { "name": "reboot", "device": "build-01", "title": "Reboot", "confirm": true, "run": ["ssh", "build-01", "sudo", "systemctl", "reboot"] }
     ]
   }
   ```

   `confirm` makes the page ask for a second press. `timeout` is in seconds (600 unless set). Names use a-z, 0-9 and -.
   `step` (a step's id, such as `reach`) shows the command on that step, with how it last went. `every` (30 to 86400 seconds)
   makes a command a **check**: the runner runs it by itself that often, and the page shows its
   device as Up when all of its checks last passed, or Down naming the ones that didn't. Give a check a short `timeout`, since
   the runner takes no other work while it runs:

   ```json
   { "name": "ping-build", "device": "build-01", "title": "Ping", "every": 120, "timeout": 10, "run": ["ping", "-c", "1", "build-01"] }
   ```
3. `tools/lab-runner.command`. It builds `out/billding` if there's none, writes a starter runner file if there's none (checks
   for the Mac, kvm-01 and build-01, each on its step), asks for the key,
   keeps it in the login Keychain, copies `out/billding` to `~/Library/Application Support/billding-lab/`, and starts it as
   a LaunchAgent that starts again with the Mac and after a crash, then opens Lab's page as this machine. What it says goes to
   `~/Library/Logs/billding-lab-runner.log`.
   - `tools/lab-runner.command update` copies in a newer build and restarts it, keeping the key. Run it after changing the
     file, too, so the page shows the new commands.
   - `tools/lab-runner.command stop` stops it for good.
   - To try it by hand instead: `LAB_RUNNER_KEY=lab_… ./out/billding lab-runner`, with `--once` to ask once and stop.

Keep the commands themselves, host names beyond the examples, and the key out of this repository.

`apps/lab/tests/lab.cjs` runs a real runner against a test server.

## OpenCode on build-01

build-01 is an OpenCode box: OpenCode's server runs there all the time, and the Mac, a browser and the phone's app all use it.
Providers are connected to it once, with `/connect` in any of them, so their keys live on build-01 and `/models` switches
between them everywhere.

- `tools/opencode-box.sh` makes a Linux machine one, run on it over SSH (`ssh build-01 bash -s < tools/opencode-box.sh`, or
  **Set up OpenCode** on Lab's page). It installs OpenCode, makes a password of its own (`~/.config/opencode-box/env`, never
  printed, since Lab keeps what a command prints), runs `opencode serve` on 127.0.0.1:4096 as a systemd user service that
  starts with the machine, and puts it on the tailnet over HTTPS with `tailscale serve`. Once, on the box:
  `sudo tailscale set --operator=$USER`, and HTTPS certificates on in Tailscale's admin console. `bash -s upgrade` upgrades it.
- `tools/opencode-remote.command build-01` opens OpenCode on it from the Mac. The first time, it reads the password and
  address over SSH into the login Keychain and `~/.config/opencode-remote/`; `--forget` forgets them.
- The starter runner file has **Set up OpenCode**, **Upgrade OpenCode**, and a check that its server is running.

Fence build-01 off in Tailscale first (Lab's step): an agent there can read what's on build-01, including the providers' keys.
