// After Playwright starts the production e2e server, prove /api stays on the
// local test backend. The rewrite is baked at build time, so a reused CI
// `.next` would otherwise send bootstrap to Fly without failing the suite.

import { readdirSync } from "node:fs";
import path from "node:path";

import { FE_PROD_URL, FE_URL } from "./shared-config";

// `next dev` compiles a route on its first request. Under webpack that compile
// can force a full reload of whatever page a test has open, which aborts an
// in-flight `page.goto` (net::ERR_ABORTED). Compile every route up front.
// next.config.ts keeps them compiled for the length of the run.
async function compileDevRoutes(): Promise<void> {
  const appDir = path.resolve(__dirname, "..", "..", "src", "app");
  const routes = readdirSync(appDir, { recursive: true, encoding: "utf8" })
    .filter((file) => path.basename(file) === "page.tsx")
    .map((file) => `/${path.dirname(file)}`.replace(/^\/\.$/, "/"))
    // Any value matches a dynamic segment; the compile is what matters.
    .map((route) => route.replace(/\[[^\]]+\]/g, "warmup"));
  for (const route of [...routes, "/warmup-not-found"]) {
    const response = await fetch(`${FE_URL}${route}`);
    if (response.status >= 500) {
      throw new Error(`Compiling ${route} returned HTTP ${response.status}`);
    }
    await response.arrayBuffer();
  }
}

export default async function globalSetup(): Promise<void> {
  await compileDevRoutes();
  if (process.env.COVERAGE === "1") return;

  const response = await fetch(`${FE_PROD_URL}/api/bootstrap`);
  const via = response.headers.get("via") ?? "";
  const server = response.headers.get("server") ?? "";
  const cookie = response.headers.get("set-cookie") ?? "";
  const body = await response.text();

  if (/fly\.io/i.test(via) || /^Fly\//i.test(server)) {
    throw new Error(
      `E2E production server proxied /api/bootstrap to Fly (via=${via || "none"}, server=${server || "none"}). ` +
        "Rebuild .next-e2e-prod with BE_ORIGIN set to the local test API.",
    );
  }
  if (/samesite=none/i.test(cookie) && /;\s*secure/i.test(cookie)) {
    throw new Error(
      "E2E production server returned a production session cookie. The /api rewrite is not using the local test API.",
    );
  }
  if (!response.ok) {
    throw new Error(
      `E2E production server /api/bootstrap returned HTTP ${response.status}: ${body.slice(0, 200)}`,
    );
  }
}
