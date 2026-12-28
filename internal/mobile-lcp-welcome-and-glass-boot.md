---
cursor:
  subagentId: "bc-b3640406-c972-5059-8265-184939cba332"
---

# Mobile LCP: first-load takeover fixes

Reviewer branch `cursor/mobile-lcp-a332` stays at `eb73593445b4d13ae2c23934cd4a488f2b305d70`.

PR 501 squash-merged. Main commit `4cb9e23b59af27981e2eb4da3f2df0cfb85ab450`. Pull request: https://github.com/zhuocun/agent/pull/501

## Main CI and deploy

Main CI run 52105164546 on `4cb9e23b` completed success. Checks `api`, `web-e2e`, `web-coverage`, all shards, and `deploy-api` succeeded. `deploy-api` finished at 20:27 SGT. Vercel production status for that SHA is success. Deployment URL `https://olune-agent-pkkjhhlon-zhuocuns-projects.vercel.app`. Fly `/healthz` returned `{"status":"ok"}`. `/api/bootstrap` through the FE proxy returned 200 with `via: fly.io` and `Set-Cookie sid`.

## Production phone measure

Same phone profile as before: Chromium 390×844, 4× CPU, Slow 4G, `?glass=0`, five runs, live `https://olune-agent.vercel.app`.

Before this change, previous deployment `https://olune-agent-h9ici03ez-zhuocuns-projects.vercel.app`:

- Composer visible runs 5098, 5081, 5098, 5076, 5085. Median 5085 ms.
- LCP runs 4916, 4824, 4856, 4788, 4828. Median 4828 ms.

After this change:

- Composer visible runs 867, 848, 828, 748, 768. Median 828 ms.
- LCP runs 812, 808, 788, 716, 732. Median 788 ms.
- All five after runs served the preboot shell. Flag stayed off.

## Production functional checks

- Guest draft `guest-draft-prod-check` survived a reload.
- Early typing `early-type-prod-check` started before `data-app-ready` and stayed after ready.
- Normal send of `prod send check 501` posted. The user bubble appeared and the composer cleared.
- Signed-in reload reserved the greeting and draft, then showed `Got an idea, prod-check-1798374605456-4owq4s?` and `signed-in-draft-prod-check` together. Composer y stayed 702. Jump 0 px. Greeting-only frames 0. Draft-only frames 0.
- `?glass=1` returned 200 and set `data-glass`, but the glass chrome was unstyled.

## Glass flag production failure

On the live alias and on the unique 501 deployment, `GET /glass.css` and `GET /glass-runtime.js` with `Accept-Encoding: br` or `gzip` return `Content-Encoding: br` or `gzip` and an uncompressed body. Chromium reports `net::ERR_CONTENT_DECODING_FAILED`. The glass stylesheet has 0 rules. Skip links and toolbar labels stay visible as plain text.

The previous 508 deployment URL still serves those two files as real brotli. Next CSS chunks on the new deploy are still real brotli. Identity requests for `glass.css` still return the 46469-byte file.

Cause: `web/src/proxy.ts` from PR 501 rewrites HTML so the glass boot script runs first. The matcher also catches `/glass.css` and `/glass-runtime.js`. For non-HTML, the proxy copies `upstream.headers` after `fetch` has already decompressed the body, so the encoding header no longer matches the bytes. The HTML path deletes `content-encoding`. The non-HTML path does not.

Flag-off first load does not request those two files.

## Flag-off production impact today

Live `https://olune-agent.vercel.app` after PR 501:

- Broken for people without the flag: `/sw.js`. The response claims `content-encoding: br`, and the body is uncompressed JavaScript starting `// Bump on each deploy`. Node brotli decode fails with `Decompression failed`. The layout registers this worker on every load, so service-worker registration fails.
- Flag-off OK: home, `/status`, share, and not-found HTML; `/manifest.webmanifest`; PNG icons; `/_next/static` fonts; `/api/bootstrap`; `/api/status`; `/api/account/export`; SSE `text/event-stream`. `/robots.txt` and `/favicon.ico` are 404 HTML and decode. `/api/*` is excluded from the proxy matcher and rewritten to Fly.
- Broken, but the current flag-off UI does not load them: `/glass.css`, `/glass-runtime.js`, `/brand/*.svg`, `/globe.svg`, `/next.svg`. `GLASSBELL_RELEASED` is false, so Brand renders the text `Olune`.

## Encoding fix PR

PR 516: https://github.com/zhuocun/agent/pull/516
Branch `cursor/proxy-encoding-a332`. Head `ef37f4e70695650952fb000016995186ea0f290d`. Base `main` `4cb9e23b`. Not merged.

The proxy matcher now skips paths whose last segment contains a dot. File requests return `NextResponse.next()`. HTML documents still move the glass boot script first. A rebuilt response drops `content-encoding` and `content-length`.

Preview: `https://olune-agent-git-cursor-proxy-encoding-a332-zhuocuns-projects.vercel.app`

- `/sw.js`, `/glass.css`, `/glass-runtime.js`, and `/brand/lockup-light.svg` decode as real brotli and gzip.
- Manifest, PNG icons, and fonts decode.
- API JSON and export decode. Bootstrap still sets `sid`.
- SSE streamed: first bytes at 2.1 s, later bytes until 6.9 s, `text/event-stream`, no `content-encoding`.
- HTML cache-control matches production: `private, no-cache, no-store, max-age=0, must-revalidate`.
- `?glass=1` loaded `glass.css` with 279 rules. Screenshot `/opt/cursor/artifacts/preview-glass-on.png`.
- `?glass=0` registered `/sw.js` as activated. Screenshot `/opt/cursor/artifacts/preview-glass-off.png`.

CI on head `ef37f4e` was still in progress after preview verification. Required checks `api`, `web-e2e`, and `web-coverage` had not finished.

## Early-send draft race on main `4cb9e23`

This is a product defect, not only a test race. Checked on local `next dev` of main `4cb9e23` with Playwright WebKit and Chromium. Real Safari was not available.

Held bootstrap, type `typed first`, then click Send as soon as Send is enabled:

- The field can still show only `typed first` when Send becomes enabled.
- The click can land after the combine step. The field then shows `saved account draft\ntyped first`, the POST body is that combined text, and the composer is empty. The saved draft is no longer in the composer.
- WebKit hold: 1 of 6 runs sent the combined text. WebKit with bootstrap delayed 800 ms: 4 of 6. Chromium hold: 6 of 6. Chromium delay: 6 of 6.
- When the in-page click ran in the same turn as Send enabling, WebKit sent only `typed first` and restored `saved account draft`.

If the person waits until the combined text is visible, Send posts that combined text. That combine is the intended 501 handover.

The test `sending early typed text restores the saved account draft` waits until the field is exactly `typed first` and Send is enabled. If combine wins first, that wait never succeeds. The product race above is the user-visible defect.

PR 517 is open for this defect: https://github.com/zhuocun/agent/pull/517. Head `8b7c947245b9a6f3735b7bdee7b2d816523b829e`. Base `main` `4cb9e23b`. Do not merge.

Local proof on that head: held and natural timing, 20 repeats each, Chromium and WebKit, 14 passed. Old restore test 20 of 20. The new tests fail on main `4cb9e23b`. CI for 517 was still running at 22:04 SGT.

PR 516 remains open at `ef37f4e7`. Required checks `api`, `web-e2e`, and `web-coverage` are success. Do not merge.

## Account session first paint

The readable owner cookie cannot prove that `sid` is still valid. Before bootstrap confirms the session, an account first frame reserves the greeting and draft layout and keeps the account name and draft text out of the page. When bootstrap confirms the same owner, the text appears in place. If the owner does not match or bootstrap fails, the reserved space clears.

Guests keep the instant draft. The owner marker max-age is 30 days minus 300 seconds. Bootstrap rewrites the marker when the owner changes.

## Early typing and signed-in handover

If a person types before the account draft appears, both texts stay. After the owner is confirmed, the composer shows the saved draft, a line break, then the typed text. The caret stays in the typed text. Composition waits for `compositionend`. If the early text was already sent, the saved draft returns to the empty composer. If the owner does not match, only the typed text stays.

The reserved greeting, token line, and Send stay until the saved draft is in the composer. Greeting, draft, token line, and Send then appear in the same frame.

## Account draft hold

The hold used to release only from the welcome composer handover. An early send restored the saved draft, then left welcome before that handover ran, so `data-app-ready` stayed unset. The hold now has one DOM release that every outcome reaches: draft placed, no draft, early send, owner mismatch, failed bootstrap, conversation switch, and unmount. Overlay boot also releases the hold when the path is not `/`.

## Flagged frame switch

PR 505 mounts the current shell on the first client pass, then the permanent frame after hydration. PR 501 paints the composer before that switch. The remount dropped text typed before the frame. The composer now saves value, caret, and focus across that remount. An early Open sidebar tap treats the flagged `Chats` dialog as the opened sidebar, so the waiting state can clear.

The flag-on tablet jump stays unfixed. First paint uses the current shell sidebar at 288 px. The glass list is 264 px plus margin. That is not a one-line first-paint CSS match.

## Phone lab

Production `next start`, fake-provider API, Chromium 390×844, 4× CPU, Slow 4G, flag off, five runs, head `4b2ce43`.

- Composer visible median 658 ms
- LCP median 624 ms
- Typed text kept median 3079 ms, kept on 5 of 5
- Send posts median 4119 ms
- Sidebar opens median 3007 ms
- Flag-on LCP median 668 ms
