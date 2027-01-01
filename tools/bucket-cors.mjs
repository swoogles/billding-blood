#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

export const requiredRule = {
  ID: "billding-blood-browser-origins-v1",
  AllowedOrigins: [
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
  ].sort(),
  AllowedMethods: ["GET", "PUT", "HEAD"],
  AllowedHeaders: ["*"],
  ExposeHeaders: ["Content-Length", "ETag", "Content-Range", "Accept-Ranges"],
  MaxAgeSeconds: 3600,
};

export function mergeRules(current = []) {
  const matching = current.filter(rule => rule.ID === requiredRule.ID);
  if (!matching.length) return [...current, structuredClone(requiredRule)];
  const merged = {
    ...structuredClone(requiredRule),
    AllowedOrigins: [...new Set(matching.flatMap(rule => rule.AllowedOrigins ?? []).concat(requiredRule.AllowedOrigins))].sort(),
  };
  // The managed rule takes the place of its first copy, so its position in the list stays the same.
  const [first] = matching;
  return current.flatMap(rule => rule === first ? [merged] : matching.includes(rule) ? [] : [rule]);
}

function parseRules(raw) {
  if (raw === null) return [];
  const response = JSON.parse(raw);
  if (!response || typeof response !== "object" || !Array.isArray(response.CORSRules))
    throw new Error("Malformed get-bucket-cors response: CORSRules must be an array.");
  for (const [index, rule] of response.CORSRules.entries()) {
    const badArray = key => rule?.[key] !== undefined &&
      (!Array.isArray(rule[key]) || rule[key].some(item => typeof item !== "string"));
    if (!rule || typeof rule !== "object" || Array.isArray(rule) ||
        !Array.isArray(rule.AllowedOrigins) || rule.AllowedOrigins.some(item => typeof item !== "string") ||
        !Array.isArray(rule.AllowedMethods) || rule.AllowedMethods.some(item => typeof item !== "string") ||
        ["AllowedHeaders", "ExposeHeaders"].some(badArray) ||
        (rule.ID !== undefined && typeof rule.ID !== "string") ||
        (rule.MaxAgeSeconds !== undefined && (!Number.isInteger(rule.MaxAgeSeconds) || rule.MaxAgeSeconds < 0)))
      throw new Error(`Malformed get-bucket-cors response: invalid CORSRules[${index}].`);
  }
  return response.CORSRules;
}

function cli(args) {
  const result = spawnSync(process.env.AWS_CLI ?? "aws", args, { encoding: "utf8" });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    if (args[0] === "s3api" && args[1] === "get-bucket-cors" &&
        /NoSuchCORSConfiguration|The CORS configuration does not exist/i.test(result.stderr ?? "")) return null;
    throw new Error((result.stderr || result.stdout || `aws exited ${result.status}`).trim());
  }
  return result.stdout;
}

export function main(argv, { command = cli, env = process.env, log = console.log } = {}) {
  const apply = argv.includes("--apply");
  const bucketArg = argv.findIndex(arg => arg === "--bucket");
  const bucket = bucketArg >= 0 ? argv[bucketArg + 1] : env.BUCKET_NAME;
  if (!bucket || bucket.startsWith("--")) throw new Error("Pass --bucket NAME (or set BUCKET_NAME).");
  if (env.BUCKET_NAME && env.BUCKET_NAME !== bucket)
    throw new Error(`Target mismatch: --bucket ${bucket} differs from BUCKET_NAME.`);
  if (apply && !argv.includes(`--confirm-bucket=${bucket}`))
    throw new Error(`Apply requires --confirm-bucket=${bucket} to guard the target.`);
  const endpoint = env.AWS_ENDPOINT_URL_S3;
  if (!endpoint) throw new Error("Set AWS_ENDPOINT_URL_S3 to the intended S3-compatible endpoint.");
  const common = ["--bucket", bucket, "--endpoint-url", endpoint, "--output", "json"];
  const raw = command(["s3api", "get-bucket-cors", ...common]);
  const before = parseRules(raw);
  const after = mergeRules(before);
  log(`Target: ${bucket} at ${endpoint}`);
  log(JSON.stringify({ before, after }, null, 2));
  if (!apply) {
    log("Dry run only. Add --apply --confirm-bucket=<exact bucket> to write.");
    return;
  }
  command(["s3api", "put-bucket-cors", ...common, "--cors-configuration", JSON.stringify({ CORSRules: after })]);
  log("CORS configuration applied.");
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  try { main(process.argv.slice(2)); }
  catch (error) { console.error(`bucket-cors: ${error.message}`); process.exitCode = 1; }
}
