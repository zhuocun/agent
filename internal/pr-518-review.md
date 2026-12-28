---
cursor:
  subagentId: "bc-ad0527c3-ab2c-5a14-a0c0-3c9e223625b8"
---

# PR 518 review (`7d6ac1b`)

Verdict: **revise**

Head checked: `7d6ac1b5f94dff5081999e61e69b404c2ab69e23`
Base: `main` `d6a93344d27baf2176a4c2a4c9c828cce6a92ec1`
Pull request: https://github.com/zhuocun/agent/pull/518
Merge: **blocked** by F1.

This review is read only. No repository file on the pull request branch was edited for the review. Temporary probe edits were restored. No GitHub comment was posted. No merge was made.

The registration fix works. On production `next start`, Chromium and WebKit both registered `/sw.js` after `document.readyState === "complete"`. Main `d6a9334` stayed at 0 registrations on the same path. The in-use checks for cache isolation, streaming, upload, sign-in, redirects, first load, deploy claim, glass updates, bad-worker recovery, and the Chromium offline retry screen held.

The new production Playwright server does not use the test backend in CI. The e2e job already runs `pnpm build` with no `BE_ORIGIN`. The new server then skips rebuild because `.next/BUILD_ID` exists. `next start` keeps the baked rewrite. A CI-like build proxied `/api/bootstrap` to Fly even when `BE_ORIGIN=http://127.0.0.1:8004` was set at start.

## Findings

F1 [Major] CI service-worker tests talk to the live API — `web/playwright.config.ts:148-156`, `.github/workflows/ci.yml:156-158`, `web/next.config.ts:11-12`
  Trigger: Open the pull request. The `web-e2e-shard` job runs `pnpm build` with no `BE_ORIGIN`. Playwright then starts `if [ ! -f .next/BUILD_ID ]; then pnpm build; fi; pnpm exec next start -p 3002`. `BUILD_ID` already exists, so the CI build is reused. Shard 1 log: production server `Ready in 104ms` at `http://localhost:3002`.
  Contract: The new spec is meant to prove registration and offline reopen against the test stack. `web/.env.example` says local same-origin proxy needs `BE_ORIGIN` at build time. The review asked that the tests fail on main and stay deterministic.
  Consequence: The CI service-worker visit bootstraps against production. The spec can pass while the local rewrite is wrong. CI also creates production guest sessions. Production `Set-Cookie` is `SameSite=none; Secure`, which `http://localhost:3002` does not store.
  Evidence: A `next build` of head with no `BE_ORIGIN`, output dir `.next-ci-sim`, wrote rewrite destination `https://olune-agent-server.fly.dev/api/:path*`. `next start` of that build on port 3026, with `BE_ORIGIN=http://127.0.0.1:8004`, returned `/api/bootstrap` with `server: Fly/4477299af`, `via: 1.1 fly.io`, `providerId` `deepseek`, and `Set-Cookie: ... SameSite=none; Secure`. The lab build with `BE_ORIGIN=http://127.0.0.1:8004` returned the local fake provider. Local fail-on-main and head repeats used that lab build, not the CI build.
  Fix: Always rebuild the production Playwright server with `BE_ORIGIN` set to the test backend. Do not reuse a CI `.next` that was built without that origin. Example: `BE_ORIGIN=http://localhost:8000 pnpm build && pnpm exec next start -p 3002`.
  Verify: In CI, `curl -i http://localhost:3002/api/bootstrap` must show the local fake provider and must not show `via: fly.io`. The service-worker spec must still fail on main and pass on head.

## Required checks

Registration: Head Chromium and WebKit each had 1 registration and a controller after load. Main Chromium and WebKit stayed at `Expected: > 0 Received: 0`. Head Chromium passed 3/3. Head WebKit registered 2/2.

Deploy: An open tab on `v7` stayed usable after a `v8` worker claimed it. Caches changed from `olune-shell-v7` / `olune-runtime-v7` to `v8`. Reload then served the new CSS hashes. `/glass.css` and `/glass-runtime.js` are network-first. After a second glass visit they entered `olune-runtime-v7`. A later glass.css byte change appeared on reload and on an open-tab fetch.

Cache isolation: After online use, upgrade, share, and login, no cache key started with `/api/`. Cached HTML did not contain the account email or the sent message. A second browser context stayed a guest with no conversations. Sign-out then reload showed a guest, not the previous account.

Streaming, upload, sign-in, redirects, first load: `POST /api/conversations/:id/messages` completed with the worker in control. A PNG attach and send completed. Upgrade, sign-out, and login completed. `/status` and a missing share token rendered. Chromium first-load ready times were head 182 / 184 / 183 ms and main 215 / 192 / 194 ms.

Bad worker: A replacement `/sw.js` that returned 503 for navigations took control. Restoring the real `/sw.js` and calling `registration.update()` recovered the composer. The app has no unregister control. Recovery is the next `/sw.js` byte change. `/sw.js` is served `Cache-Control: public, max-age=0`.

Offline: Chromium reload and a new offline visit settled on `Can't reach the server` / `Try again`. `Try again` after the network returned restored the composer. Offline glass also settled on that retry screen. Offline share stayed on the share URL and showed `Couldn't load this conversation`.

## Stories

S1 deploy and mixed assets: met
S2 no API, account, share, or cookie cache leak: met
S3 streaming, upload, sign-in, redirects, first load: met
S4 recovery after a bad worker: met
S5 offline retry screen and reconnect: met on Chromium
S6 tests fail on main and are deterministic: violated F1 for the CI server. Local lab runs failed on main and passed 3/3 on head Chromium.

## Test gaps / suggestions

- `web/tests/e2e/service-worker.spec.ts:68-70` accepts `Got an idea` or `Can't reach the server`. Chromium settled on the retry screen. The spec would still pass if the welcome composer stayed.
- Playwright WebKit `page.reload()` and `page.goto()` while offline threw `WebKit encountered an internal error`. A `window` marker survived `location.reload()`, so the document did not change. The spec then accepts the still-open welcome page. CI runs Chromium only.
- The spec does not cover deploy claim, glass updates, account switch, or bad-worker recovery.

## Checks

- Production `next start` of head `7d6ac1b` on `127.0.0.1:3024` and main `d6a9334` on `127.0.0.1:3025`, fake API on `127.0.0.1:8004`, `BE_ORIGIN` baked at build.
- Chromium and WebKit registration, cache dump, send, share, upgrade, sign-out, login, offline, and reconnect probes.
- Simulated `v7` to `v8` deploy with an open tab. Glass byte-change probe. Bad-worker recovery probe.
- CI-like build with no `BE_ORIGIN`, then `next start` with runtime `BE_ORIGIN`. Bootstrap went to Fly.
- Local registration assertion: main Chromium and WebKit failed with `Received: 0`. Head Chromium passed 3/3.
- CI at review time: `api`, `web-e2e-shard (1/4)`, `web-e2e-shard (3/4)`, and `web-coverage-shard (3/4)` succeeded. Other shards were still running. Required `web-e2e` and `web-coverage` had not finished.

## Workspace

Review worktrees: `/tmp/review-pr518-7d6ac1b` at `7d6ac1b`, `/tmp/review-pr518-main` at `d6a9334`. Head source matches the pull request head after probe restores. Untracked lab files: `api/.venv`, `web/.next-ci-sim/`. Overlay lab servers were left running. Pending: remaining CI shards.

---

# PR 518 recheck (`6f5dfc4`)

Verdict: **accept**

Head checked: `6f5dfc4787af98e02a5e23de74d551deb96fce2e`
Previous head: `7d6ac1b5f94dff5081999e61e69b404c2ab69e23`
Base: `main` `d6a93344d27baf2176a4c2a4c9c828cce6a92ec1`
Pull request: https://github.com/zhuocun/agent/pull/518
Merge: **F1 is fixed.** Required CI checks were still running at recheck time.

This recheck is read only. Scope is F1 and the new commit `6f5dfc4`. No repository file on the pull request branch was edited. No GitHub comment was posted. No merge was made.

The e2e production server now always rebuilds `.next-e2e-prod` with the local test origin. After a CI-like `pnpm build` with no `BE_ORIGIN`, `.next` still rewrites `/api` to Fly. The e2e dist dir rewrites `/api` to the local fake API. Bootstrap through the e2e production server returned `server: uvicorn` and `SameSite=lax`. The lab API logged those requests. The origin assert and the bootstrap guard both fail on a Fly rewrite.

## Findings

No confirmed defects in the recheck scope.

F1 [Major] CI service-worker tests talk to the live API — **fixed** at `6f5dfc4`.
  Previous trigger: `web-e2e-shard` ran `pnpm build` with no `BE_ORIGIN`. Playwright reused `.next` because `BUILD_ID` existed. `next start` kept the Fly rewrite.
  Fix in this head: Playwright always runs `pnpm build` into `.next-e2e-prod` with `BE_ORIGIN` set to the test API, then `scripts/assert-e2e-prod-origin.mjs`, then `next start`. `globalSetup` fetches `/api/bootstrap` and throws on Fly headers or a production cookie. Coverage skips the production server and returns from `globalSetup`.
  Evidence: see Checks.

## Recheck claims

No test request reaches Fly under the CI build order: met. After `pnpm build` with no `BE_ORIGIN`, `.next/routes-manifest.json` still named `https://olune-agent-server.fly.dev/api/:path*`. The later e2e build wrote `http://127.0.0.1:8004/api/:path*` into `.next-e2e-prod`. `curl` of `/api/bootstrap` on the e2e server at `127.0.0.1:3027` returned `server: uvicorn`, no `via: fly.io`, and `Set-Cookie: ... SameSite=lax`. Lab API `pr518-be` logged request id `f0e1824e-5579-43b4-82e0-a8830461aafb` for that bootstrap. The head service-worker spec then passed against that server, and the lab API logged further `/api/bootstrap` and `/api/status` hits.

The production build is unaffected: met. After the e2e rebuild, `.next/BUILD_ID` hash `8f9f0ec9…` and `.next/routes-manifest.json` hash `a3b936fa…` were unchanged. Serving that CI `.next` on `127.0.0.1:3028` still returned `server: Fly/4477299af (2026-12-18)`, `via: 1.1 fly.io, 1.1 fly.io`, and `SameSite=none; Secure`.

The tests still fail on main's code: met. The head spec against main `d6a9334` on `127.0.0.1:3025` failed with `Expected: > 0` / `Received: 0`. The same spec against head on `3027` passed in 876 ms.

`.next-e2e-prod` is ignored by git: met. `web/.gitignore:21` is `/.next-e2e-prod/`. `git check-ignore -v web/.next-e2e-prod/BUILD_ID` matched that rule. After both builds, `git status --short` showed only untracked `api/.venv`.

Coverage is undisturbed: met. `COVERAGE=1` omits the production `webServer`. `globalSetup` returns when `COVERAGE=1`. The service-worker spec skips under coverage (`1 skipped`). The coverage job does not run `pnpm build` and does not set `NEXT_DIST_DIR`.

The bundle check is undisturbed: met. `pnpm check:bundle` reads `.next/` only. After the CI-like build it passed: JS 375.5 KB gzip / 324.5 KB brotli, CSS 26.2 KB gzip. After the e2e rebuild it passed with the same numbers. CI shard 1 had already passed `Web bundle-size gate` before Playwright started.

Mismatch guards fail closed: met. The assert script against CI `.next` with local `BE_ORIGIN` exited 1: `rewrites /api to https://olune-agent-server.fly.dev/api/:path*, expected http://127.0.0.1:8004/api/:path*`. The same script against `.next-e2e-prod` with `BE_ORIGIN=http://localhost:8000` exited 1 because the baked origin was `http://127.0.0.1:8004`. The bootstrap guard against the CI `.next` server failed on `via: 1.1 fly.io, 1.1 fly.io` and `server: Fly/4477299af (2026-12-18)`. Against the e2e server it passed.

## Stories

S6 tests fail on main and are deterministic: met for F1. Local CI-order replay kept the e2e production server on the fake API. Main still failed registration. Head passed.

First-round stories S1–S5 were outside this recheck. The new commit did not change `sw.js`, `layout.tsx`, or `service-worker.spec.ts`.

## Test gaps / suggestions

Unchanged from the first review. The spec still accepts `Got an idea` or `Can't reach the server`. Playwright WebKit offline navigation is still limited. CI still runs Chromium only.

## Checks

- Worktree `/tmp/review-pr518-6f5dfc4` at `6f5dfc4`. Fake API on `127.0.0.1:8004`.
- CI-like `pnpm build` with no `BE_ORIGIN`, then `pnpm check:bundle`.
- E2e rebuild: `BE_ORIGIN=http://127.0.0.1:8004 NEXT_DIST_DIR=.next-e2e-prod NEXT_PUBLIC_API_BASE_URL= pnpm build`. Lab ports differed from CI defaults `3002` / `8000` because those ports were busy. The isolation contract is the baked local origin, not the port number.
- `next start` of `.next-e2e-prod` on `3027`. `next start` of CI `.next` on `3028`.
- Origin assert, bootstrap guard, git check-ignore, bundle check after the e2e rebuild.
- Head spec on `3027`: passed. Main spec on `3025`: `Received: 0`. Coverage skip: `1 skipped`.
- CI at recheck time: `changes` and Vercel succeeded. `web-e2e-shard (1/4)` had passed lint, production build, and bundle-size gate. Playwright and the other required jobs were still in progress. GitHub had not published shard logs yet.

## Workspace

Review worktree `/tmp/review-pr518-6f5dfc4` at `6f5dfc4`. Untracked lab file: `api/.venv`. Generated `.next`, `.next-e2e-prod`, and `next-env.d.ts` stayed gitignored. Recheck servers on `3027` and `3028` were left running with the earlier overlay labs. Pending: remaining CI shards.
