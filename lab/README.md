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
3. `./build.sh` (or `blood build server --release -o out/billding`), then
   `LAB_RUNNER_KEY=lab_… ./out/billding lab-runner`. Add `--once` to ask once and stop.
4. After changing the file, restart the runner so the page shows the new commands.

Keep the commands themselves, host names beyond the examples, and the key out of this repository.

`apps/lab/tests/lab.cjs` runs a real runner against a test server.
