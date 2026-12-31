# Deploying Billding Software on Fly

Production is `billding-blood` (canonical since 2026-12-26). For a new release see step 5.

1. **Database.** Test only on disposable copies. Production migrations run under Blood’s `/app/migrate up` release command. On the live database this reads and
   writes the family's real lists and recipes. A login limited to reading and writing the `auth` tables,
   `lines.scripts`, `feasts.recipes` and the `list`, `sayings`, `secret_santa`, `dance`, `distributed_discussion`, `openspaces`, `trmnl`, `help` and `vault` tables, and to reading the `school` ones, keeps it out of everything else.
2. **Sign-in credentials.** At least one of these. Every app shares them, so this is once only:
   - Google (console.cloud.google.com, OAuth client, Web application):
     `https://auth.billdingsoftware.com/callback/google`
   - GitHub (Settings, Developer settings, OAuth Apps):
     `https://auth.billdingsoftware.com/callback/github`
3. **App and secrets.** `fly apps create billding-blood`, then `fly secrets import` for `DATABASE_URL`
   (without Neon's `channel_binding`, which Blood refuses),
   `AUTH_SIGNING_KEY` (from `openssl rand -base64 32`), `AUTH_ADMIN_EMAILS` (as the Scala apps have it), and the pair for each provider:
   `AUTH_GOOGLE_CLIENT_ID` and `AUTH_GOOGLE_CLIENT_SECRET`, `AUTH_GITHUB_CLIENT_ID` and
   `AUTH_GITHUB_CLIENT_SECRET`. For photos, the bucket's five (`AWS_*` and `BUCKET_NAME`), the same as the Scala app's. For Help, `HELP_DATA_KEY`, which must be the Scala app's own. For Hali, `HALI_CALENDARS`: the private iCal addresses of the calendars it reads, apart by spaces or commas. Only events with #hali in their description or name are shown, each with a card Claude writes (`ANTHROPIC_API_KEY`; `LLM_MODEL_CREATIVE` picks the model, `claude-sonnet-5-5` unless set).
4. **Addresses.** Keep `BASE_DOMAIN=billdingsoftware.com` and `ALIAS_DOMAIN=blood.billdingsoftware.com` in `fly.toml`.
   Leave `APEX_APPS` and `SIGN_IN_DOMAIN` unset. The apex, wildcard, `auth`, and individual app records in Netlify
   point to `66.241.125.126` and `2a09:8280:1::269:77d5:0`. Keep the Fly DNS challenge CNAMEs for renewal, including
   `_acme-challenge` → `billdingsoftware.com.5x3mryq.flydns.net`. The wildcard covers `www` and short names;
   nested family names have dedicated certificates. Both domains use `https://auth.billdingsoftware.com` and each
   MCP endpoint checks its own audience. The old auth hostname redirects to the canonical one.
5. **Deploy.** `./build.sh`, `./linux.sh`, then `fly deploy --local-only --ha=false`: the image holds files built here.

## Canonical domain handoff (M7)

Fly release v187 uses Scala’s Google and GitHub OAuth client pairs. Keep Blood’s `AUTH_SIGNING_KEY`,
`SCALA_SIGNING_KEY`, `HELP_DATA_KEY` and `DANCE_GOOGLE_CLIENT_*` in place. Keep the former Blood OAuth apps available
for rollback. Before changing credentials, verify the callback URLs and test sign-in on both domains. The domains
have host-specific sessions and device storage. Former Scala MCP clients must authorize again.

For an emergency return to the previous sign-in host, restore the four previous Blood provider values via Fly secrets
import on stdin and stage `SIGN_IN_DOMAIN=blood.billdingsoftware.com` in the same release. Verify both provider
redirects and the MCP issuer. Rolling back the whole hosting configuration also requires matching `BASE_DOMAIN`
and `ALIAS_DOMAIN` settings. Never restore `APEX_APPS` alongside `ALIAS_DOMAIN`. Removing individual DNS records
can no longer restore Scala: the wildcard also belongs to Blood. Recheck `tools/BUCKET_CORS.md` after any restart
of Scala, which can overwrite the bucket’s CORS rules.

## Retired Scala server

`billding-software` machine `8d31e3ce96d198` is stopped with Fly autostart disabled. Keep its image, volume and
secrets for rollback. Its GitHub repository is archived. The private rehearsal app and database branch were removed.
The last pre-shutdown backup is `backup-before-scala-stop-2026-12-26`.

Before an approved rollback, take a new snapshot, check schema and data compatibility, and keep a single owner
for each job and migration. A manual `fly machine start 8d31e3ce96d198 -a billding-software` starts the preserved
server without moving DNS. Recheck CORS immediately and verify the intended hosts before routing traffic.

## Rehearse migrations before changing ownership

The image includes `/app/migrate` and the SQL files. Its default command starts only the server.
Since 2026-12-26 production runs `release_command = "/app/migrate up"` and Scala applies none. Keep `MIGRATIONS_OWNER=blood` on `billding-software`.
Use a separate Fly app connected only to an isolated database branch, with external effects disabled.
Run `/app/migrate validate` there first, compare history to the expected version of every schema,
then rehearse `[deploy]` with `release_command = "/app/migrate up"` in the test app's configuration.
Confirm a failing migration prevents rollout and leaves the preceding version serving. Rehearse
rollback and verify the migration role has DDL rights before disabling Scala migrations. Never
grant the normal server role extra rights just to run a release.

For optional Claude suggestions, run `tools/set-anthropic-key.command` in Terminal or double-click it in Finder.
Paste the key at the hidden prompt. The helper passes it to Fly over stdin; Fly restarts `billding-blood`.
The key is never sent to a browser. Reopen Lists and choose Move on a saved item to request a suggestion.
