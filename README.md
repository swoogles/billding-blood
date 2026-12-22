# billding-blood

An experiment: billding-software's "Learn your lines", rewritten in [Blood](https://github.com/anomalyco/blood)
0.0.19, server and browser, to compare with the Scala version. Nothing here is deployed.

- `shared/`: the script parser and practice rules, used on both sides
- `server/`: picks an app by subdomain, keeps people's scripts in Postgres, serves the files
- `client/`: the browser app, compiled to WebAssembly and drawn on a canvas
- `web/`: the page around it, the plays, and Blood's browser host (`web/vendor`)

## Run it

    createdb billding_blood
    ./build.sh
    DATABASE_URL="postgres://$USER@127.0.0.1:5432/billding_blood?sslmode=disable" AUTH_DEV_LOGIN=true ./out/billding

Then open http://lines.localhost:8090 and sign in as any email. Signing in happens at auth.localhost:8090,
for every app, as in the Scala version. `blood test` runs the tests.

`./linux.sh` builds for Linux x86_64, which Fly runs; `./linux.sh aarch64` for ARM. It needs Rust's
toolchain, and Docker with an x86_64 image to take the C library from. DEPLOY.md has the steps for Fly.

## Settings

- `DATABASE_URL`: required
- `PORT` (8090), `BASE_DOMAIN` (localhost), `WEB_DIR` (web/dist)
- `AUTH_SIGNING_KEY`: signs sessions; at least 32 random bytes in base64. Changing it signs everyone out.
- `AUTH_GOOGLE_CLIENT_ID` and `_SECRET`, `AUTH_GITHUB_CLIENT_ID` and `_SECRET`: at least one pair
- `AUTH_DEV_LOGIN=true`: sign in by typing an email. It works only on localhost, needs no key or
  provider, and makes the server answer only this machine.

## Not done

- Signing in by emailed link, which the Scala apps have.
- Signing out covers that app and the sign-in site, not other apps already signed in to. A copied cookie works until it expires, 30 days on.
- Offline use and installing to the home screen, which the Scala app has.
- Script text is drawn on a canvas, so screen readers get the buttons but not the script, and it
  can't be selected or searched.
- Requests are answered one at a time, so a slow query, or a slow reply from Google or GitHub
  (given up on after 8 seconds each), holds up everyone.
- Blood calls its own TLS and cryptography pre-alpha and unaudited, and sign-in depends on both.
