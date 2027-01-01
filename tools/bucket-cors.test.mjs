import test from "node:test";
import assert from "node:assert/strict";
import { main, mergeRules, requiredRule } from "./bucket-cors.mjs";

test("adds all requested origins without changing an unrelated overlapping rule", () => {
  const unrelated = {
    ID: "another-owner",
    AllowedOrigins: ["https://other.example"],
    AllowedMethods: ["GET", "PUT", "HEAD"],
    AllowedHeaders: ["*"],
    ExposeHeaders: ["X-Other"],
    MaxAgeSeconds: 123,
  };
  const result = mergeRules([unrelated]);
  assert.deepEqual(result[0], unrelated);
  assert.deepEqual(result[1], requiredRule);
  for (const origin of [
    "https://dance.blood.billdingsoftware.com",
    "https://dance.billdingsoftware.com",
    "http://dance.localhost:8080",
    "http://dance.localhost:8090",
    "https://discuss.blood.billdingsoftware.com",
    "http://discuss.localhost:8090",
    "https://sayings.blood.billdingsoftware.com",
    "http://sayings.localhost:8090",
    "https://sayings.billdingsoftware.com",
    "https://discuss.billdingsoftware.com",
    "https://vault.billdingsoftware.com",
    "https://vault.blood.billdingsoftware.com",
    "http://vault.localhost:8090",
  ]) assert.ok(result[1].AllowedOrigins.includes(origin), origin);
});

test("merging is idempotent and retains origins already in the managed rule", () => {
  assert.deepEqual(mergeRules(mergeRules([])), mergeRules([]));
  const existing = { ...requiredRule, AllowedOrigins: ["https://kept.example", requiredRule.AllowedOrigins[0]] };
  const result = mergeRules([existing]);
  assert.equal(result.length, 1);
  assert.ok(result[0].AllowedOrigins.includes("https://kept.example"));
  assert.equal(new Set(result[0].AllowedOrigins).size, result[0].AllowedOrigins.length);
  assert.deepEqual(mergeRules(result), result);
});

test("leaves existing unrelated rules unchanged, including overlapping rules", () => {
  const rules = [
    { AllowedOrigins: ["https://x.example"], AllowedMethods: ["POST"], AllowedHeaders: ["content-type"] },
    { AllowedOrigins: ["https://y.example"], AllowedMethods: ["GET", "PUT", "HEAD"], AllowedHeaders: ["*"] },
  ];
  assert.deepEqual(mergeRules(rules).slice(0, 2), rules);
});

test("defaults to a mocked read-only dry run", () => {
  const calls = [];
  const output = [];
  const unrelated = { AllowedOrigins: ["https://other.example"], AllowedMethods: ["GET"] };
  main(["--bucket", "mock-bucket"], {
    env: { AWS_ENDPOINT_URL_S3: "https://mock.invalid" },
    command(args) {
      calls.push(args);
      return JSON.stringify({ CORSRules: [unrelated] });
    },
    log(line) { output.push(line); },
  });
  assert.equal(calls.length, 1);
  assert.ok(calls[0].includes("get-bucket-cors"));
  assert.ok(output.some(line => line.includes("Dry run only")));
  assert.ok(output.some(line => line.includes("other.example")));
});

test("writes only with an exact bucket confirmation and preserves unrelated rules", () => {
  const calls = [];
  const unrelated = { AllowedOrigins: ["https://other.example"], AllowedMethods: ["GET", "PUT", "HEAD"], AllowedHeaders: ["*"] };
  const options = {
    env: { AWS_ENDPOINT_URL_S3: "https://mock.invalid", BUCKET_NAME: "mock-bucket" },
    command(args) {
      calls.push(args);
      return args.includes("get-bucket-cors") ? JSON.stringify({ CORSRules: [unrelated] }) : "";
    },
    log() {},
  };
  assert.throws(() => main(["--bucket", "mock-bucket", "--apply"], options), /requires --confirm-bucket/);
  assert.equal(calls.length, 0);
  main(["--bucket", "mock-bucket", "--apply", "--confirm-bucket=mock-bucket"], options);
  assert.equal(calls.length, 2);
  assert.ok(calls[1].includes("put-bucket-cors"));
  const payload = JSON.parse(calls[1].at(-1));
  assert.deepEqual(payload.CORSRules[0], unrelated);
  assert.deepEqual(payload.CORSRules[1], requiredRule);
});

test("fails closed on malformed CORS responses before writing", () => {
  const calls = [];
  const options = {
    env: { AWS_ENDPOINT_URL_S3: "https://mock.invalid", BUCKET_NAME: "mock-bucket" },
    command(args) {
      calls.push(args);
      return JSON.stringify({ CORSRules: [{ AllowedOrigins: ["https://bad.example"] }] });
    },
    log() {},
  };
  assert.throws(
    () => main(["--bucket", "mock-bucket", "--apply", "--confirm-bucket=mock-bucket"], options),
    /Malformed get-bucket-cors response/,
  );
  assert.equal(calls.length, 1);
  assert.ok(calls[0].includes("get-bucket-cors"));
});

test("exposes the range headers V10 reads, and keeps the existing ones", () => {
  assert.deepEqual(requiredRule.ExposeHeaders, ["Content-Length", "ETag", "Content-Range", "Accept-Ranges"]);
});

test("updates an existing managed rule with the old ExposeHeaders in place and keeps other rules", () => {
  const before = {
    ID: requiredRule.ID,
    AllowedOrigins: ["https://kept.example"],
    AllowedMethods: ["GET", "PUT", "HEAD"],
    AllowedHeaders: ["*"],
    ExposeHeaders: ["Content-Length", "ETag"],
    MaxAgeSeconds: 3600,
  };
  const first = { AllowedOrigins: ["https://first.example"], AllowedMethods: ["GET"] };
  const last = { ID: "another-owner", AllowedOrigins: ["https://other.example"], AllowedMethods: ["POST"], ExposeHeaders: ["X-Other"] };
  const result = mergeRules([first, before, last]);
  assert.equal(result.length, 3);
  assert.deepEqual(result[0], first);
  assert.deepEqual(result[2], last);
  assert.equal(result[1].ID, requiredRule.ID);
  assert.deepEqual(result[1].ExposeHeaders, ["Content-Length", "ETag", "Content-Range", "Accept-Ranges"]);
  assert.ok(result[1].AllowedOrigins.includes("https://kept.example"));
  assert.ok(result[1].AllowedOrigins.includes(requiredRule.AllowedOrigins[0]));
  assert.deepEqual(mergeRules(result), result);
});

test("dry run prints the proposed ExposeHeaders change without writing", () => {
  const calls = [];
  const output = [];
  const old = { ID: requiredRule.ID, AllowedOrigins: ["https://kept.example"], AllowedMethods: ["GET", "PUT", "HEAD"], ExposeHeaders: ["Content-Length", "ETag"] };
  main(["--bucket", "mock-bucket"], {
    env: { AWS_ENDPOINT_URL_S3: "https://mock.invalid" },
    command(args) {
      calls.push(args);
      return JSON.stringify({ CORSRules: [old] });
    },
    log(line) { output.push(line); },
  });
  assert.equal(calls.length, 1);
  assert.ok(calls[0].includes("get-bucket-cors"));
  const { before, after } = JSON.parse(output[1]);
  assert.deepEqual(before[0].ExposeHeaders, ["Content-Length", "ETag"]);
  assert.deepEqual(after[0].ExposeHeaders, ["Content-Length", "ETag", "Content-Range", "Accept-Ranges"]);
  assert.equal(after.length, 1);
  assert.ok(output.some(line => line.includes("Dry run only")));
});
