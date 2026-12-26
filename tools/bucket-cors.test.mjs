import test from "node:test";
import assert from "node:assert/strict";
import { main, mergeRules, requiredRule } from "./bucket-cors.mjs";

test("adds the Dance/Sayings browser rule without replacing unrelated rules", () => {
  const unrelated = { AllowedOrigins: ["https://other.example"], AllowedMethods: ["GET"] };
  const result = mergeRules([unrelated]);
  assert.deepEqual(result[0], unrelated);
  assert.deepEqual(result[1], requiredRule);
});

test("extends a matching rule and retains its existing origins", () => {
  const existing = { ...requiredRule, AllowedOrigins: ["https://kept.example", requiredRule.AllowedOrigins[0]] };
  const result = mergeRules([existing]);
  assert.equal(result.length, 1);
  assert.ok(result[0].AllowedOrigins.includes("https://kept.example"));
  assert.equal(new Set(result[0].AllowedOrigins).size, result[0].AllowedOrigins.length);
});

test("leaves existing unrelated rules unchanged", () => {
  const rules = [{ AllowedOrigins: ["https://x.example"], AllowedMethods: ["POST"], AllowedHeaders: ["content-type"] }];
  assert.deepEqual(mergeRules(rules)[0], rules[0]);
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
  const unrelated = { AllowedOrigins: ["https://other.example"], AllowedMethods: ["GET"] };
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
  assert.ok(calls[1].at(-1).includes("other.example"));
});
