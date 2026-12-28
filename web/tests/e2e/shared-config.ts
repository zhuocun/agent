// Shared config for the FE↔BE E2E suite.
//
// Single source of truth for ports, URLs, the ephemeral SQLite path, and the BE
// env block.
//
// DB path rationale: Playwright starts webServer processes before tests run, so
// DB setup must happen in the API webServer command itself. Use a fixed file
// under gitignored test-results and always launch fresh web servers (see
// playwright.config.ts) so the API process and DB file stay coupled.

import path from "node:path";

export const FE_PORT = Number(process.env.FE_PORT ?? 3000);
export const BE_PORT = Number(process.env.BE_PORT ?? 8000);
// Production `next start` for the service-worker spec. The default e2e server
// is `next dev`, which never registers `/sw.js` (`NODE_ENV !== "production"`).
export const FE_PROD_PORT = Number(process.env.FE_PROD_PORT ?? 3002);
// Separate from `.next` so the e2e production server never reuses a CI build
// whose `/api` rewrite points at Fly.
export const FE_PROD_DIST_DIR = ".next-e2e-prod";
export const FE_URL = `http://localhost:${FE_PORT}`;
export const FE_PROD_URL = `http://localhost:${FE_PROD_PORT}`;
export const BE_URL = `http://localhost:${BE_PORT}`;

// Resolved against the repo `web/` dir so the file lands under
// web/test-results/.playwright-db/ regardless of where the playwright command
// is invoked from. `__dirname` here is `web/tests/e2e/`, so `../..` is `web/`.
const WEB_DIR = path.resolve(__dirname, "..", "..");
export const DB_DIR = path.join(WEB_DIR, "test-results", ".playwright-db");
// Stable filename for one E2E invocation. The API webServer command resets it
// before uvicorn starts.
export const DB_PATH = path.join(DB_DIR, "test.sqlite3");
// SQLAlchemy sqlite+aiosqlite URL — note the FOUR slashes for an absolute path.
export const DATABASE_URL = `sqlite+aiosqlite:///${DB_PATH}`;

// Env that both init_test_db and the BE webServer must see. Centralized here so
// the two stay in lock-step.
export const BE_ENV = {
  ENV: "test",
  PROVIDER_BACKEND: "fake",
  // Blank any real keys from the parent env: a request that names a provider
  // uses its real adapter whenever a key is set, even with the fake backend.
  DEEPSEEK_API_KEY: "",
  OPENAI_API_KEY: "",
  ANTHROPIC_API_KEY: "",
  // Enable web search against the deterministic FakeSearchProvider so the
  // capability lights up (supportsWebSearch=true) and the fake provider emits
  // the status/sources frames the web-search e2e asserts. Mirrors the
  // SEARCH_BACKEND=fake set in api/tests/conftest.py for the pytest suite.
  SEARCH_BACKEND: "fake",
  // Enable tools so the HITL tool-approval e2e (tool-approval.spec.ts) can
  // drive the fake provider's tool markers (TOOL_APPROVE / TOOL_TIME). The fake
  // provider only emits tool calls on those markers, so this is a no-op for
  // every other test — no stray tool parts without a marker.
  TOOLS_ENABLED: "true",
  // Agentic mode (agentic.spec.ts): surfaces `agenticEnabled` on bootstrap so
  // the Deep Research toggle renders, and routes `agenticMode` sends into the
  // orchestrator. Inert for every other test — the BE runs the agentic path
  // ONLY when a send carries `agenticMode`.
  AGENTIC_ENABLED: "true",
  // Plan-approval HITL gate: a deep-research turn pauses on the plan before
  // any fan-out. Scoped to `agenticMode: "deep_research"` sends, so this too
  // is a no-op for every other test.
  AGENTIC_PLAN_APPROVAL: "true",
  // Clarify-before-plan: a deep-research turn can pause on questions first.
  // The fake provider pauses only when the user text contains `CLARIFY:`, so
  // existing Deep Research tests that omit that marker stay on the plan path.
  AGENTIC_CLARIFY_BEFORE_PLAN: "true",
  // Fake billing so specs that need a Pro entitlement (e.g. settings.spec.ts)
  // can grant it over HTTP. Deep Research itself is NOT Pro/BYOK-gated — it
  // uses the platform provider key; spend stays gated by usage quotas. The
  // fake provider's /api/billing/webhook accepts unsigned Stripe-shaped events.
  BILLING_BACKEND: "fake",
  // The auth + BYOK routes are IP-rate-limited (5/min upgrade+login, 10/min
  // BYOK — see api/app/config.py). The whole e2e suite shares one BE on
  // 127.0.0.1, and several specs (auth-dialog, settings, agentic, spend,
  // provider-selection) do real upgrade/login/BYOK round-trips that bunch well
  // past the prod defaults within a single 60s window. No e2e asserts the real
  // 429 path (those tests stub the route), so relax the limits here to keep the
  // suite deterministic; the limiter itself is covered by the pytest suite.
  RATE_LIMIT_UPGRADE: "10000/minute",
  RATE_LIMIT_LOGIN: "10000/minute",
  RATE_LIMIT_BYOK: "10000/minute",
  DATABASE_URL,
  CORS_ALLOWED_ORIGINS: FE_URL,
  // Long-and-fixed; assert_prod_safe() requires >=32 chars in prod, dev/test
  // accepts anything but we use a deterministic value so a flaky test cannot
  // be blamed on cookie-signature drift.
  SESSION_SECRET: "playwright-e2e-session-secret-fixed-and-long-enough",
  COOKIE_SECURE: "false",
  COOKIE_SAMESITE: "lax",
  // All-zeros dev KEK; assert_prod_safe() rejects it when ENV=production but
  // is happy with ENV=test. See api/app/config.py.
  BYOK_ENCRYPTION_KEK: "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=",
} as const;
