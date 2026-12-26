# Bucket CORS operator tool

`node tools/bucket-cors.mjs --bucket BUCKET` reads the current CORS configuration and prints the proposed merge; it does not write. The requested rule follows Dance's Scala `DanceApp.BrowserOrigins` and `ObjectStore.allowBrowsers`: GET/PUT/HEAD, any request header, expose Content-Length and ETag, and a one-hour preflight cache. It also includes the Blood Dance public origin.

To apply, set `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_REGION`, and `AWS_ENDPOINT_URL_S3` for the intended S3-compatible account (the same settings used by the app); AWS CLI credential/profile configuration is also supported. Do not put credentials in command arguments, files, or logs. Set `BUCKET_NAME` to the intended bucket, then use:

```sh
node tools/bucket-cors.mjs --bucket "$BUCKET_NAME" --apply "--confirm-bucket=$BUCKET_NAME"
```

The explicit confirmation must exactly match the target; a mismatch with `BUCKET_NAME` is refused. The tool preserves unrelated CORS rules and merges origins into an existing compatible GET/PUT/HEAD rule. Inspect the printed before/after configuration before applying. Tests run locally without AWS or bucket access: `node --test tools/bucket-cors.test.mjs`.
