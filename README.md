# billding-blood

An experiment: billding-software's "Learn your lines" and Lists, rewritten in [Blood](https://github.com/anomalyco/blood)
0.0.19, server and browser, to compare with the Scala version. It runs on Fly as `billding-blood`, beside it and on the same database:
https://lines.blood.billdingsoftware.com and https://list.family.blood.billdingsoftware.com.

- `shared/`: the script parser and practice rules, used on both sides
- `list/`: how Lists reads what's typed, adds amounts up, and orders a store; also used on both sides
- `server/`: picks an app by subdomain, keeps scripts and lists in Postgres, serves the files
- `client/`: both browser apps in one module, compiled to WebAssembly and drawn on a canvas
- `web/`: the page around it, the plays, and Blood's browser host (`web/vendor`)

## Run it

    ./local-db.sh
    ./build.sh
    DATABASE_URL="postgres://$USER@127.0.0.1:5432/billding_blood?sslmode=disable" AUTH_DEV_LOGIN=true ./out/billding

Then open http://lines.localhost:8090 or http://list.family.localhost:8090 and sign in as any email. Lists is
for people with a grant: set `AUTH_ADMIN_EMAILS` to the email you'll type. Signing in happens at auth.localhost:8090,
for every app, as in the Scala version. `blood test` runs the tests.

`./linux.sh` builds for Linux x86_64, which Fly runs; `./linux.sh aarch64` for ARM. It needs Rust's
toolchain, and Docker with an x86_64 image to take the C library from. DEPLOY.md has the steps for Fly.

## The database

The Scala apps own the schema: their migrations make and change every table, and nothing here does.
Both versions can use one database, so choosing one later means moving no data. Until then, a
migration over there must keep this version working too. `local-db.sh` builds a local database from
the migrations in `../billding-software`.

`list/scala_tests.blood` holds what the Scala code answered for 402 inputs. Items merge by the key
both versions work out, so a change to those rules must be made in both.

## Live updates

A page with a list open hears about changes over `/api/lists/{id}/live` (`server/live.blood`, `web/live.js`),
with the Scala apps' rules: a beat every 10 seconds, a silent connection replaced after 25, a notice while
reconnecting, and "Ana added eggs" during a trip. It's server-sent events, not a WebSocket: only the server talks.

Changes made here are sent at once. Changes made in the Scala app are found by asking the database every
3 seconds while a page is listening, and the Scala app finds changes made here the same way (its page stops
asking 30 minutes after the list last changed). A page stops listening a minute after it's hidden, or after 30 minutes untouched.

## With no signal

Lists opens and works offline once it's been opened online on that device. Every change is drawn at once by
`list/local.blood`, kept on the device by `web/outbox.js`, and sent in order when there's a connection, even
if the page was closed meanwhile. A strip at the top says how many are waiting. A change the server refuses is
dropped and said, and the list loads again.

- Lists that were never opened on the device can't be shown, only their names.
- Ids are made on the page, so sending a change twice is harmless. A piece added offline may join an item someone
  else added; checking it off then checks off that item (`item_behind`).
- `web/sw.js` keeps the page's files, all from one build. A new version loads the next time Lists is opened, or
  while it's out of sight with nothing typed or waiting.
- It installs to the home screen (`web/list.webmanifest`). In a browser tab, Safari may clear what's kept after a week
  without a visit. The PNG icons are drawn from `web/list-icon.svg`, with square corners for iOS and the maskable one.
- Signing out needs a connection, and clears what's kept.

## Settings

- `DATABASE_URL`: required
- `PORT` (8090), `BASE_DOMAIN` (localhost), `WEB_DIR` (web/dist)
- `AUTH_SIGNING_KEY`: signs sessions; at least 32 random bytes in base64. Changing it signs everyone out.
- `AUTH_GOOGLE_CLIENT_ID` and `_SECRET`, `AUTH_GITHUB_CLIENT_ID` and `_SECRET`: at least one pair
- `AUTH_ADMIN_EMAILS`: people who may use every app, with commas between. Everyone else needs a row in
  `auth.grants`, which the Scala apps' admin page manages.
- `AUTH_DEV_LOGIN=true`: sign in by typing an email. It works only on localhost, needs no key or
  provider, and makes the server answer only this machine.

## Not done

- In Lists: taking a recipe's items off, the "someone's shopping" notification, adding from Siri,
  and where stores are.
- Signing in by emailed link, which the Scala apps have.
- Signing out covers that app and the sign-in site, not other apps already signed in to. A copied cookie works until it expires, 30 days on.
- Lines offline, or on the home screen.
- Script text is drawn on a canvas, so screen readers get the buttons but not the script, and it
  can't be selected or searched.
- Requests are answered one at a time, so a slow query, or a slow reply from Google or GitHub
  (given up on after 8 seconds each), holds up everyone.
- Blood calls its own TLS and cryptography pre-alpha and unaudited, and sign-in depends on both.
