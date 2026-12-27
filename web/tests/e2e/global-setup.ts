// After Playwright starts the production e2e server, prove /api stays on the
// local test backend. The rewrite is baked at build time, so a reused CI
// `.next` would otherwise send bootstrap to Fly without failing the suite.

import { FE_PROD_URL } from "./shared-config";

export default async function globalSetup(): Promise<void> {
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
