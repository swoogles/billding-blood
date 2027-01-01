# Bucket CORS operator tool

`node tools/bucket-cors.mjs --bucket BUCKET` reads the current CORS configuration and prints the proposed change; it does not write. The managed rule follows Scala `DanceApp.BrowserOrigins` and `ObjectStore.allowBrowsers`, and adds the canonical Sayings and Discuss sites for handoff, and Vault's, whose pages upload straight to the bucket. Its origins are:

- `https://dance.blood.billdingsoftware.com`
- `https://dance.billdingsoftware.com`
- `http://dance.localhost:8080`
- `http://dance.localhost:8090`
- `https://discuss.blood.billdingsoftware.com`
- `http://discuss.localhost:8090`
- `https://sayings.blood.billdingsoftware.com`
- `http://sayings.localhost:8090`
- `https://sayings.billdingsoftware.com`
- `https://discuss.billdingsoftware.com`
- `https://vault.billdingsoftware.com`
- `https://vault.blood.billdingsoftware.com`
- `http://vault.localhost:8090`

The rule permits GET/PUT/HEAD, any request header, exposes Content-Length, ETag, Content-Range and Accept-Ranges, and caches preflight for one hour. The tool only creates or updates its `billding-blood-browser-origins-v1` ID-tagged rule. An existing copy of that rule, including one still exposing only Content-Length and ETag, is updated in place: its position stays the same and its origins are kept. Every other rule is preserved exactly, even if its methods or wildcard headers overlap; no rules are coalesced. A malformed CORS response stops the operation before any write.

Why the range headers: browsers hide response headers from cross-origin scripts unless the bucket lists them in ExposeHeaders. Vault's resumable range saves (V10, `web/media-transfer.js`) read `Content-Range` from each 206 reply to check that the bytes are exactly the slice asked for. Without it they stop with `unsupported` and Keep in this browser cannot save in production. `Accept-Ranges` is exposed alongside so the browser can see that the bucket supports range reads.

To apply, set `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_REGION`, and `AWS_ENDPOINT_URL_S3` for the intended S3-compatible account (the same settings used by the app); AWS CLI credential/profile configuration is also supported. Do not put credentials in command arguments, files, or logs. Set `BUCKET_NAME` to the intended bucket, then use:

```sh
node tools/bucket-cors.mjs --bucket "$BUCKET_NAME" --apply "--confirm-bucket=$BUCKET_NAME"
```

The explicit confirmation must exactly match the target; a mismatch with `BUCKET_NAME` is refused. Inspect the printed before/after configuration before applying. Tests run locally with a mocked CLI and no AWS or bucket access: `node --test tools/bucket-cors.test.mjs`.
