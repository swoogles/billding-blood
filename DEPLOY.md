# Putting this on Fly, beside the Scala version

Deployed 2026-12-22 as `billding-blood`, on the Scala apps' live database. These are the steps it took;
for a new version, only step 5.

1. **Database.** The Scala apps' own, or a copy of it (a Neon branch) to try things on first. Their
   migrations make the tables; nothing here changes the schema. On the live database this reads and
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
5. **Deploy.** `./build.sh`, `./linux.sh`, then `fly deploy --local-only --ha=false`: the image holds files built here.

The server checks its settings at startup and says which one is wrong in its log.

For optional Claude suggestions, run `tools/set-anthropic-key.command` in Terminal or double-click it in Finder.
Paste the key at the hidden prompt. The helper passes it to Fly over stdin; Fly restarts `billding-blood`.
The key is never sent to a browser. Reopen Lists and choose Move on a saved item to request a suggestion.
