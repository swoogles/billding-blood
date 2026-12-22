# Putting this on Fly, beside the Scala version

Nothing here has been deployed. These are the steps, in order.

1. **Database.** A separate one, such as a new Neon database, so nothing here can touch the Scala
   apps' data. Tables are made at startup.
2. **Sign-in credentials.** At least one of these. Every app shares them, so this is once only:
   - Google (console.cloud.google.com, OAuth client, Web application):
     `https://auth.blood.billdingsoftware.com/callback/google`
   - GitHub (Settings, Developer settings, OAuth Apps):
     `https://auth.blood.billdingsoftware.com/callback/github`
3. **App and secrets.** `fly apps create billding-blood`, then `fly secrets set` for `DATABASE_URL`,
   `AUTH_SIGNING_KEY` (from `openssl rand -base64 32`), and the pair for each provider:
   `AUTH_GOOGLE_CLIENT_ID` and `AUTH_GOOGLE_CLIENT_SECRET`, `AUTH_GITHUB_CLIENT_ID` and
   `AUTH_GITHUB_CLIENT_SECRET`.
4. **Address.** Every app keeps its subdomain, with `blood` before `billdingsoftware.com`:
   `lines.billdingsoftware.com` is `lines.blood.billdingsoftware.com` here. One wildcard covers them
   all, and the sign-in site at `auth`: `fly certs add "*.blood.billdingsoftware.com"`, then the DNS records it asks for. An app two
   levels down, such as `hello.family`, needs a certificate of its own.
5. **Deploy.** `./build.sh`, `./linux.sh`, then `fly deploy --local-only`: the image holds files built here.

The server checks its settings at startup and says which one is wrong in its log.
