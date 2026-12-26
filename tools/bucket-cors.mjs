#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

export const requiredRule = {
  AllowedOrigins: [
    "https://dance.blood.billdingsoftware.com",
    "https://dance.billdingsoftware.com",
    "http://dance.localhost:8080",
    "https://sayings.blood.billdingsoftware.com",
    "http://sayings.localhost:8090",
  ],
  AllowedMethods: ["GET", "PUT", "HEAD"],
  AllowedHeaders: ["*"],
  ExposeHeaders: ["Content-Length", "ETag"],
  MaxAgeSeconds: 3600,
};

export function mergeRules(current = []) {
  const matching = current.filter(rule =>
    JSON.stringify([...rule.AllowedMethods].sort()) === JSON.stringify([...requiredRule.AllowedMethods].sort()) &&
    JSON.stringify([...(rule.AllowedHeaders ?? [])].sort()) === JSON.stringify(["*"])
  );
  if (!matching.length) return [...current, structuredClone(requiredRule)];
  const merged = {
    ...matching[0],
    AllowedOrigins: [...new Set(matching.flatMap(rule => rule.AllowedOrigins ?? []).concat(requiredRule.AllowedOrigins))].sort(),
    AllowedMethods: [...new Set(matching.flatMap(rule => rule.AllowedMethods ?? []))].sort(),
    AllowedHeaders: [...new Set(matching.flatMap(rule => rule.AllowedHeaders ?? []))].sort(),
    ExposeHeaders: [...new Set(matching.flatMap(rule => rule.ExposeHeaders ?? []).concat(requiredRule.ExposeHeaders))].sort(),
    MaxAgeSeconds: Math.max(...matching.map(rule => rule.MaxAgeSeconds ?? 0), requiredRule.MaxAgeSeconds),
  };
  return [...current.filter(rule => !matching.includes(rule)), merged];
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
  const before = raw ? JSON.parse(raw).CORSRules ?? [] : [];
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
