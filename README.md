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
    DATABASE_URL="postgres://$USER@127.0.0.1:5432/billding_blood?sslmode=disable" DEV_USER=you@example.com ./out/billding

Then open http://lines.localhost:8090. `blood test` runs the tests. `./linux.sh` builds for Linux.

Settings: `DATABASE_URL` (required), `PORT` (8090), `BASE_DOMAIN` (localhost), `WEB_DIR` (web/dist).
`DEV_USER` signs every request in as that person. It works only on localhost, and then the server
answers only this machine.

## Not done

- Real sign-in. Without `DEV_USER`, saved scripts answer 401.
- Offline use and installing to the home screen, which the Scala app has.
- Script text is drawn on a canvas, so screen readers get the buttons but not the script, and it
  can't be selected or searched.
- One database query at a time, on the thread that answers requests: a slow query holds up everyone.
