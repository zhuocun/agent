---
cursor:
  subagentId: "bc-ad0527c3-ab2c-5a14-a0c0-3c9e223625b8"
---

# PR 516 review (`ef37f4e7`)

Verdict: **revise**

Head: `ef37f4e70695650952fb000016995186ea0f290d`
Base: `main` `4cb9e23b59af27981e2eb4da3f2df0cfb85ab450`
Pull request: https://github.com/zhuocun/agent/pull/516
Preview: https://olune-agent-git-cursor-proxy-encoding-a332-zhuocuns-projects.vercel.app
Production at review time: https://olune-agent.vercel.app still serves `4cb9e23b`.

This review is read only. No repository file was edited. No GitHub comment was posted.

The encoding bug is fixed on the preview. `/sw.js`, `/glass.css`, and `/glass-runtime.js` decode. The service worker registers. `?glass=1` loads `glass.css`. A same-origin lab recovered from the broken encoding without clearing storage.

One requested check fails. A page route can still end with a dotted last segment. `/share/abc.def` is an HTML share page. On the preview, that URL skips the proxy, so the glass boot script is no longer moved to the front of the document.

## Findings

F1 [Major] Dotted share URLs skip first-paint handling — `web/src/proxy.ts:16-18`, `web/src/proxy.ts:65`
  Trigger: Open `/share/abc.def`. The matcher `/((?!_next/static|_next/image|api/|.*\\.[^/]+$).*)` excludes any path whose last segment contains a dot. `isHtmlDocumentPath` uses the same test. The share route is `/share/[token]` and returns HTML for that URL.
  Contract: The review asked that no page route can contain a dot in its last segment, for example a share token, and so lose first-paint handling. PR 501 moves the glass boot script before the first stylesheet on HTML documents.
  Consequence: On the preview, `/share/plainToken` still places `olune-glass-flag` at index 180, before `rel="stylesheet"` at 1081. `/share/abc.def` places the stylesheet at 326 and the glass boot script at 3693. Production `4cb9e23b` still moves the script on `/share/abc.def` (script 180, stylesheet 1081). A flagged visit can attach `/glass.css` later than on main.
  Evidence: Preview and production HTML fetched with `Accept-Encoding: identity`. Browser open of preview `/share/abc.def?glass=1` set `data-glass` and loaded `glass.css`, with boot index 4068 and stylesheet index 714 in the live document. Minted tokens use `secrets.token_urlsafe(24)`, alphabet `A-Za-z0-9-_`. 200 generated tokens contained no dot. A real minted share link therefore keeps first-paint handling. The route still accepts a dotted last segment.
  Fix: Keep HTML document routes inside the proxy. Skip only known static file extensions, or skip a path only when the last segment looks like a file and the response is not `text/html`.
  Verify: Fetch preview or local HTML for `/share/abc.def` and `/share/plainToken`. Both documents must place `olune-glass-flag` before the first stylesheet.

## Check 1: files pass through, dotted page routes

Public files with an extension now pass through. Preview `/sw.js`, `/glass.css`, `/glass-runtime.js`, and `/brand/lockup-light.svg` return real brotli or gzip bodies. Production returns the uncompressed bytes with `Content-Encoding: br` or `gzip`.

Page routes without a dot keep first-paint handling: `/`, `/status`, `/share/plainToken`, and the 404 page.

A page route can contain a dot. See F1.

## Check 2: HTML, redirects, 304, HEAD, cookies, cache, loop, API headers

Preview `/` and `/status` return `200`, `content-type: text/html`, `content-encoding: br`, and `cache-control: private, no-cache, no-store, max-age=0, must-revalidate`. Production HTML uses the same cache-control.

`HEAD /` on the preview returns `200` and the same HTML cache-control. The proxy itself skips non-GET methods, same as main.

`GET /sw.js` with `If-None-Match` of the current ETag returns `304`.

`/status/`, `/sw.js/`, and `/share/plainToken/` return `308` to the slashless path.

HTML `/` does not set `sid`. `GET /api/bootstrap` still sets `sid` and returns gzip JSON. The matcher still excludes `api/`, so the extra HTML fetch does not sit on the API path.

The extra fetch still sets `x-olune-glass-boot-placed: 1` and `redirect: "manual"`. Preview HTML returns in one response. No loop appeared.

Cookie forwarding on the extra HTML fetch was read in code: the proxy copies `request.headers`. A live proof that a request `Cookie` header reaches the HTML origin was not captured. HTML `/` does not need `sid` for first paint.

## Check 3: the new test on main `4cb9e23b`

The mock case `proxy leaves a compressed script body decodable` fails on main with `Error: Decompression failed`. The same case passes on `ef37f4e7`, because `/sw.js` now returns `NextResponse.next()`.

The live public-file cases can pass on main under local `next start`. Local main `next start` on port 3016 served valid gzip for `/sw.js`, `/glass.css`, and `/glass-runtime.js`. With `Accept-Encoding: br`, those files were uncompressed and had no `Content-Encoding`. The live cases fail on Vercel production, where the body is uncompressed and still labelled `br` or `gzip`.

So the mock case fails on main without Vercel. The live cases fail on Vercel production and can pass on local main.

## Check 4: preview service worker, offline, glass

Preview `/?glass=0`: `/sw.js` registered, state `activated`, controller set.

After the worker controlled the page, offline navigation to `/` returned `200` from the cached document. The app then showed `Can't reach the server` because `/api/bootstrap` failed offline. That is the session-load error, not a decode failure.

Preview `/?glass=1`: `html` had `data-glass`. `/glass.css` loaded with 279 rules.

Production `/?glass=1` failed `/glass.css` and `/glass-runtime.js` with `net::ERR_CONTENT_DECODING_FAILED`. `/sw.js` did not register. Cache Storage stayed empty.

## Check 5: recovery without clearing

Production is still broken, so a production reload cannot prove recovery.

A same-origin lab served the production bug: uncompressed `/sw.js` and `/glass.css` labelled `gzip`, ETag `W/"same-etag-as-prod"`. Chromium failed to register the worker and failed to decode `glass.css`. The lab then served valid gzip with the same ETag. A reload, with no cache clear, registered the worker as `activated` and decoded `glass.css`.

A production Chromium visit left Cache Storage empty and left no registered worker. The bad responses used `cache-control: public, max-age=0, must-revalidate`. After a deploy, a normal reload should revalidate. The lab is the recovery evidence. A production recovery after this pull request merges was not run.

## Could not verify

- iPhone Safari.
- Production recovery after merge.
- Whether the extra HTML fetch forwards every request header on Vercel. Code copies `request.headers`.
- Required checks `web-e2e` and `web-coverage`. `api` passed. Some Playwright shards were still running.

## Checks

- Read `web/src/proxy.ts` on `4cb9e23b` and `ef37f4e7`.
- Production and preview header and decode probes.
- Playwright mock case on main and on the pull request head.
- Local main `next start` decode probes.
- Preview and production Chromium visits.
- Same-origin broken-then-fixed recovery lab.

Findings: 1 confirmed defect in reviewed scope
Stories: none given
Pre-existing: production encoding break from PR 501
Workspace: review worktrees only; the main checkout was not edited
Pending checks: `web-e2e` and `web-coverage`
