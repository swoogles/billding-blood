# Putting this on Fly, beside the Scala version

Deployed 2026-12-22 as `billding-blood`, on the Scala apps' live database. These are the steps it took;
for a new version, only step 5.

1. **Database.** The Scala apps' own, or a copy of it (a Neon branch) to try things on first. Their
   migrations still manage production. The Blood server never runs the separate migration command on startup. On the live database this reads and
   writes the family's real lists and recipes. A login limited to reading and writing the `auth` tables,
   `lines.scripts`, `feasts.recipes` and the `list`, `sayings`, `secret_santa`, `dance`, `distributed_discussion`, `openspaces`, `trmnl` and `help` tables, and to reading the `school` ones, keeps it out of everything else.
2. **Sign-in credentials.** At least one of these. Every app shares them, so this is once only:
   - Google (console.cloud.google.com, OAuth client, Web application):
     `https://auth.blood.billdingsoftware.com/callback/google`
   - GitHub (Settings, Developer settings, OAuth Apps):
     `https://auth.blood.billdingsoftware.com/callback/github`
3. **App and secrets.** `fly apps create billding-blood`, then `fly secrets import` for `DATABASE_URL`
   (without Neon's `channel_binding`, which Blood refuses),
   `AUTH_SIGNING_KEY` (from `openssl rand -base64 32`), `AUTH_ADMIN_EMAILS` (as the Scala apps have it), and the pair for each provider:
   `AUTH_GOOGLE_CLIENT_ID` and `AUTH_GOOGLE_CLIENT_SECRET`, `AUTH_GITHUB_CLIENT_ID` and
   `AUTH_GITHUB_CLIENT_SECRET`. For photos, the bucket's five (`AWS_*` and `BUCKET_NAME`), the same as the Scala app's. For Help, `HELP_DATA_KEY`, which must be the Scala app's own. For Hali, `HALI_CALENDARS`: the private iCal addresses of the calendars it reads, apart by spaces or commas. Only events with #hali in their description or name are shown, each with a card Claude writes (`ANTHROPIC_API_KEY`; `LLM_MODEL_CREATIVE` picks the model, `claude-sonnet-5-5` unless set).
4. **Address.** Every app keeps its subdomain, with `blood` before `billdingsoftware.com`:
   `lines.billdingsoftware.com` is `lines.blood.billdingsoftware.com` here. One wildcard covers them
   all, and the sign-in site at `auth`: `fly certs add "*.blood.billdingsoftware.com"`, then the records it asks for, in Netlify DNS (`*.blood` and `_acme-challenge.blood`). The wildcard leaves out `blood` itself, which leads to the page of apps:
   it has its own certificate, and its own `A` and `AAAA` records. An app two
   levels down needs a certificate of its own: `fly certs add "list.family.blood.billdingsoftware.com"`, and the same for `feasts.family` and `school.family`.
   **An app at its old address** (`openspaces.billdingsoftware.com`; the wildcard and the bare domain stay on Scala). No new
   OAuth callbacks are needed, since people still sign in at `auth.blood.billdingsoftware.com`. In this order:
   1. Deploy a version with `APEX_APPS` (README, Settings).
   2. `fly certs add openspaces.billdingsoftware.com -a billding-blood`. In Netlify DNS, add only the `_acme-challenge.openspaces`
      CNAME it prints, so the certificate is issued while the name still leads to Scala. Wait for `fly certs show
      openspaces.billdingsoftware.com -a billding-blood` to say it's issued.
   3. `fly secrets set APEX_APPS=openspaces -a billding-blood`, which restarts it. Check
      `curl -sI --resolve openspaces.billdingsoftware.com:443:<billding-blood's IPv4> https://openspaces.billdingsoftware.com/`
      answers 200, and that `lines.billdingsoftware.com` resolved the same way answers 404.
   4. In Netlify DNS, give `openspaces` its own record, a CNAME to `billding-blood.fly.dev`. It overrides the wildcard for that one name.
      Undo: delete the record, and the wildcard leads back to Scala.
   On the rehearsal app, which has no public IP, steps 2 and 4 can't be tried. Set `APEX_APPS=openspaces` there and use
   `fly proxy 8080:8080 -a billding-rehearsal`, then `curl -H 'Host: openspaces.billdingsoftware.com' http://127.0.0.1:8080/`
   for 200, and the same with `Host: lines.billdingsoftware.com` for 404. Signing in through the proxy can't work: the browser needs https on real names.
5. **Deploy.** `./build.sh`, `./linux.sh`, then `fly deploy --local-only --ha=false`: the image holds files built here.

The server checks its settings at startup and says which one is wrong in its log.

## Rehearse migrations before changing ownership

The image includes `/app/migrate` and the SQL files. Its default command starts only the server.
Since 2026-12-26 production runs `release_command = "/app/migrate up"` too, and Scala applies none (`MIGRATIONS_OWNER=blood` on `billding-software`; unset it to give them back).
Use a separate Fly app connected only to an isolated database branch, with external effects disabled.
Run `/app/migrate validate` there first, compare history to the expected version of every schema,
then rehearse `[deploy]` with `release_command = "/app/migrate up"` in the test app's configuration.
Confirm a failing migration prevents rollout and leaves the preceding version serving. Rehearse
rollback and verify the migration role has DDL rights before disabling Scala migrations. Never
grant the normal server role extra rights just to run a release.

For optional Claude suggestions, run `tools/set-anthropic-key.command` in Terminal or double-click it in Finder.
Paste the key at the hidden prompt. The helper passes it to Fly over stdin; Fly restarts `billding-blood`.
The key is never sent to a browser. Reopen Lists and choose Move on a saved item to request a suggestion.
