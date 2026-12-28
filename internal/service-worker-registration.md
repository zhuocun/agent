---
cursor:
  subagentId: "bc-88c8ae5a-898b-5f90-907f-313dbe8729f1"
---

# Service worker registration

Checked 27 Dec 2026, about 22:35–23:10 SGT.

Production: `https://olune-agent.vercel.app`, main `d6a93344d27baf2176a4c2a4c9c828cce6a92ec1`, deploy `dpl_2rTqQpejY7vvV7u8TvMxqeAh4Hx8`.

Fix: [PR 518](https://github.com/zhuocun/agent/pull/518), branch `cursor/sw-register-after-load-29f1`, head `6f5dfc4787af98e02a5e23de74d551deb96fce2e`. Squash-merged to main `5bd978618de8d3f06df9ebd338dc757cb491d3b2`. Production check: `internal/pr-518-production-verify.md`.

## Cause

The production page never calls `navigator.serviceWorker.register`.

`web/src/app/layout.tsx` injects the register snippet with Next.js `afterInteractive`. That script can land after `window` `load`. The snippet only did `window.addEventListener('load', ...)`. A `load` listener added after `load` has already fired never runs, so register is never called.

Current production Chromium probe, 27 Dec 2026 about 23:02 SGT:

- `load` at 461.3 ms, `readyState` `complete`
- `#sw-register` seen at 525.6 ms, `data-nscript=afterInteractive`, `loadFiredWhenScriptRan` true
- snippet text still the load-only listener
- `registerCalls` `[]`
- registrations `0` at load and again after a 10 s wait
- a manual `navigator.serviceWorker.register("/sw.js")` then returned 1 registration

Earlier repeats on the same deploy: Chromium 5/5 and WebKit 5/5 had `late=true`, `calls=0`, `regs=0`. Load/script pairs included Chromium `597.4/682.9` and WebKit `483/565`.

The 10 s wait rules out reading registrations too early. `/sw.js` itself loads. PR 516 already fixed the compressed-body decode error. Manual register still works.

## Introducing commit and production history

The load-only snippet landed in `cf5ff1e` on 29 May 2026 (`FE feature burst: error UX, account surface, PWA P0, chat polish`). `git log -S "window.addEventListener('load'"` on `web/src/app/layout.tsx` returns only that commit. Blame of the load line on main is `cf5ff1e7`. The same snippet is still on main `d6a9334`.

No later commit was proven to flip Chromium from always-working to always-failing. Chromium registered on none of the surviving production samples from 1 Dec 2026 through current main. May–September unique deploy URLs returned 404, so those older deploys could not be measured.

The failure is a race, not a hard always-late path. WebKit sometimes won:

- 17 Dec 2026, `a0b42e930c10`: WebKit registered when the script ran before load (`loadAt` 477, `scriptAt` 469, `registerCalls` 1). Later repeats: Chromium 5/5 regs 0; WebKit 1/5 regs 1, then 8 more WebKit all regs 0.
- 17 Dec 2026 evening, `002c8a16c62f`: WebKit 1/5 regs 1.
- 26 Dec 2026, `4b4df512146d` (`#484`): WebKit 1/6 regs 1.

After `#501` (`4cb9e23b59af`), even a won race could fail with `TypeError: Script https://olune-agent-pkkjhhlon-zhuocuns-projects.vercel.app/sw.js load failed`. PR 516 fixed that decode error. The remaining current failure is the load race.

So the worker did register in production, but only when the race went the other way, and mainly in WebKit samples. Chromium did not register in the surviving samples.

## Fix

Branch from main `d6a9334`. Files:

- `web/src/app/layout.tsx`: if `document.readyState === 'complete'`, register now; otherwise wait for `load`. Strategy stays `afterInteractive`, and the snippet still runs only when `NODE_ENV === "production"`.
- `web/public/sw.js`: `VERSION` `v7`. Install precaches `/` plus the hashed `/_next/static` URLs named by that HTML. Hashed build output stays cache-first. Unhashed public files are network-first with cache fallback. `/api/` is still bypassed. Documents stay network-first. Activate deletes caches that are not the current shell or runtime cache.
- `web/playwright.config.ts` and `web/tests/e2e/shared-config.ts`: production `next start` on port 3002, skipped under `COVERAGE=1`.
- `web/tests/e2e/service-worker.spec.ts`: waits until `readyState` is `complete`, requires a registration, then checks offline reload and a new offline visit.

PRs 515 and 517 do not touch these files. 515 changes glass UI files. 517 changes `composer.tsx`, `composer-send-draft.spec.ts`, and `preboot-shell.spec.ts`.

## Safety of activating the worker

Local production server `http://localhost:3002`, Chromium, HTTP cache disabled for the cache dump.

- After one online visit, caches were `olune-shell-v7` (`/`, `/manifest.webmanifest`, splash PNGs) and `olune-runtime-v7` (hashed `/_next/static` CSS and JS only). No `/api/` URL was cached.
- Server HTML greeting is the generic `Got an idea?`. The named form `Got an idea, ` appears only as a client template that concatenates `pendingName`. `@` hits in the HTML are CSS `@supports` / `@media` / `@layer`. Account name and draft come from `localStorage`, gated by the `olune.draftOwner` cookie, after the page loads.
- HTML `Cache-Control` is `private, no-cache, no-store, max-age=0, must-revalidate`. Hashed `/_next/static/chunks/074mfkj.wwv02.css` is `public, max-age=31536000, immutable`. `/glass.css`, `/glass-runtime.js`, and `/sw.js` are `public, max-age=0`.
- After a controlled reload, changing `/glass.css` on disk made the next online fetch return the new bytes and update `olune-runtime-v7`. An offline fetch then returned those new bytes. Old cache names `olune-shell-v6` and `olune-runtime-v6` were gone after activate; remaining keys were `olune-runtime-v7` and `olune-shell-v7`.
- Offline Chromium settles on `Can't reach the server` / `Try again`. That is the app retry screen after `/api/bootstrap` fails. API responses stay uncached on purpose, so one account's bootstrap payload is not stored for another account.

Residual risks:

- `skipWaiting` plus `clients.claim` can let a new worker control an already open page. The next navigation is network-first for HTML, so a reload picks up the new document. An already loaded page keeps the JavaScript it already executed.
- Offline, hashed chunks from the last successful online visit can still run. That is required for offline open. A later online visit fetches a new HTML document and new hashed URLs.
- Unhashed files requested on the first visit can load before the worker controls the page, so they enter the runtime cache on a later controlled navigation. While online they are network-first.
- Offline bootstrap cannot restore the signed-in session. The user sees the retry screen, not another account's chats.

## Tests

The default e2e server is `next dev`, which does not register the worker. The new spec uses `next start` on port 3002.

Fail-on-main: rebuilt with the main load-only snippet, kept the new spec.

- Chromium: 2/2 failed. `Expected: > 0`, `Received: 0`, timeout 15000 ms at `waitForActivatedWorker`.
- WebKit: 1/1 failed with the same registration assertion.

After the fix, settled offline screen required (`Got an idea` or `Can't reach the server`):

- Chromium 8/8, then 3/3 after the final rebuild
- WebKit 8/8, then 3/3 after the final rebuild

Playwright WebKit throws `page.reload: WebKit encountered an internal error` on offline reload, then still shows the app document. A fresh WebKit page opened while offline stays `about:blank`. The spec then does a second offline `goto` in the open tab. Chromium covers a true new page.

`cd web && pnpm lint`: 0 errors, 1 pre-existing `composer.tsx` warning. `pnpm build` succeeded.

CI on the registration commit `7d6ac1b` was still running when this section was first written. Later CI on the origin-fix head is recorded below.

## CI origin fault (review F1)

Review of `7d6ac1b` found that the new production Playwright server reused the CI `.next` build. That build runs with no `BE_ORIGIN`, so the baked `/api` rewrite is `https://olune-agent-server.fly.dev/api/:path*`. Setting `BE_ORIGIN` only at `next start` does not change the rewrite.

Local reproduction of that old path, after `env -u BE_ORIGIN pnpm build`:

- `.next/routes-manifest.json` destination: `https://olune-agent-server.fly.dev/api/:path*`
- `next start` of that build on port 3003 with `BE_ORIGIN=http://localhost:8000` returned `/api/bootstrap` with `server: Fly/4477299af (2026-12-18)`, `via: 1.1 fly.io, 1.1 fly.io`, and `Set-Cookie: ... SameSite=none; Secure`

Fix on head `6f5dfc4`:

- The e2e production server always rebuilds into `.next-e2e-prod` with `BE_ORIGIN=http://localhost:8000`.
- `web/scripts/assert-e2e-prod-origin.mjs` fails if the baked rewrite is not that origin. Against the CI-like `.next` it printed: `rewrites /api to https://olune-agent-server.fly.dev/api/:path*, expected http://localhost:8000/api/:path*`.
- `web/tests/e2e/global-setup.ts` fails the run if `/api/bootstrap` on port 3002 comes back from Fly or with a production session cookie.

After the same CI-like `pnpm build`, Playwright rebuilt `.next-e2e-prod`. That rewrite was `http://localhost:8000/api/:path*`. `/api/bootstrap` on port 3002 returned `server: uvicorn` and `SameSite=lax`. The local test API logged the request. The CI-like `.next` rewrite stayed on Fly. Chromium registration passed 1/1.

Fail-on-main under that same CI build order: main's load-only snippet, Chromium `Expected: > 0`, `Received: 0`.

Existing production-build users on main:

- `pnpm check:bundle` starts `next start` of the CI `.next` and fetches only `/` HTML. It does not call `/api`.
- `pnpm audit:ui` builds `.next-audit` with `BE_ORIGIN=http://localhost:8000` and `NEXT_PUBLIC_API_BASE_URL=http://localhost:8000`, then checks the inlined API URL.
- Default e2e uses `next dev`, not the production build.

No existing main test had the same live-API fault. The fault started with this pull request's production Playwright server.

CI for head `6f5dfc4787af98e02a5e23de74d551deb96fce2e` finished green at about 23:51 SGT on 27 Dec 2026. Required checks `api`, `web-e2e`, and `web-coverage` succeeded. `deploy-api` was skipped on the pull request, as expected.

Shard `web-e2e-shard (3/4)` logged `e2e production origin check passed: http://localhost:8000/api/:path*`. The local test API then logged `GET /api/bootstrap` 200. The service-worker spec passed on that shard in 2.6 s. All four e2e shards passed, so the bootstrap origin check in global setup also passed on every shard.

## PR overlap

No file overlap with open PRs 515 or 517.
