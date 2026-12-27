// Fail if a Next production build would proxy /api to the wrong backend.
//
// `next start` keeps the rewrite baked in at `next build`. A CI `pnpm build`
// with no BE_ORIGIN writes `https://olune-agent-server.fly.dev`. Setting
// BE_ORIGIN only when the server starts does not change that rewrite.

import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const distDir = process.env.NEXT_DIST_DIR || ".next";
const expectedOrigin = process.env.BE_ORIGIN;
const manifestPath = resolve(process.cwd(), distDir, "routes-manifest.json");

function fail(message) {
  console.error(`e2e production origin check failed: ${message}`);
  process.exit(1);
}

if (!expectedOrigin) {
  fail("BE_ORIGIN is unset. The e2e production build must bake the local test API origin.");
}

let manifest;
try {
  manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
} catch (cause) {
  fail(`could not read ${manifestPath}: ${cause}`);
}

const rewrites = [
  ...(manifest.rewrites?.beforeFiles ?? []),
  ...(manifest.rewrites?.afterFiles ?? []),
  ...(manifest.rewrites?.fallback ?? []),
];
const apiRewrite = rewrites.find((entry) => entry.source === "/api/:path*");
if (!apiRewrite) {
  fail(`${manifestPath} has no /api/:path* rewrite.`);
}

const expected = `${expectedOrigin.replace(/\/$/, "")}/api/:path*`;
if (apiRewrite.destination !== expected) {
  fail(
    `${manifestPath} rewrites /api to ${apiRewrite.destination}, expected ${expected}. ` +
      "Rebuild with BE_ORIGIN set to the local test API. Do not reuse a build made for another origin.",
  );
}

if (/olune-agent-server\.fly\.dev/i.test(apiRewrite.destination)) {
  fail(`${manifestPath} still points /api at the live Fly API.`);
}

console.log(`e2e production origin check passed: ${apiRewrite.destination}`);
