---
cursor:
  subagentId: "bc-9aadafa8-77f9-5b0f-85d9-fadb091b84da"
---

# Area G review: shared chat, status, and not-found

Verdict: **Accept**

Head checked: `3d0353f38c9196958d5a61082bfbb36b564cfc1e`
Previous head: `a832bbbfb4d8d41b3a5b4411b2b00f35275226e4`
Base: `main` `cd78ab74df48df1b1e65ffd656197e56f213b3cd`
Pull request: https://github.com/zhuocun/agent/pull/521
Branch: `cursor/glass-area-g-pages-1281`

This review is read only. No repository file on the pull request branch was edited. No GitHub comment was posted. No merge was made.

The two blocking findings from the previous head are fixed. Shared-chat loading and fetch-error headers omit Start Your Own Chat. Ready and removed-link headers keep it. Flag-off first load is 21 scripts, CSS 26821 bytes gzip, matching `main`. The ThemeToggle side-effect import is harmless and is accepted.

## Recheck of previous findings

F1 is fixed. `PublicConversationViewGlass` passes `OwnChatButtonGlass` only when the load state is `ready` or `unavailable`. Loading and error pass `null`. Chromium and WebKit, wide and phone: loading and fetch-error headers show the lockup, Shared Chat, and Change theme. Ready, missing-token, and revoked-link headers keep Start Your Own Chat, or New Chat on the phone. `full-pages-glass.spec.ts` now asserts the action is absent on loading and fetch error, and present after a successful retry and on a removed link.

F2 is fixed. A production build of this head, then `pnpm check:bundle`, printed `JS 378.3 KB gzip / 326.8 KB brotli (1248.2 KB raw, 21 scripts)` and `CSS 26.2 KB gzip (161.3 KB raw, 2 stylesheets)`. The gate passed. Exact CSS gzip sum is 26821 bytes, under the 26828.8 byte budget. The two first-load stylesheets do not contain `.fp-page`. The 21 first-load scripts do not contain `public-conversation-view-glass`, `platform-status-view-glass`, `not-found-glass`, or `full-pages-glass`. Flag-off production share, status, and not-found kept the current chrome and requested neither `/glass.css` nor `/glass-runtime.js`.

A temporary build that removed the ThemeToggle side-effect import, then restored it, printed `JS 379.3 KB gzip / 327.7 KB brotli (1247.8 KB raw, 22 scripts)`. The import is load-bearing for the 21-script count.

## ThemeToggle import

Accept the import. Another approach is not required.

`public-conversation-view-glass.tsx` keeps `import "@/components/chat/theme-toggle"` with a comment that the current share view imports ThemeToggle, and that keeping that module in this async graph stops Turbopack from splitting one extra flag-off first-load script.

Nothing extra renders. The glass share page has one `Change theme` button. It has no current ThemeToggle dropdown. The built glass share chunk `0j5esff0lcwio.js` contains `public-conversation-view-glass` and `Change theme`, and does not contain `ThemeToggle`. The current share chunk `0o4ipz-ba3px-.js` does contain `ThemeToggle`. That chunk is absent from flag-off first load of `/`. The glass share page still requests it because the seam keeps the current view until the glass chunk arrives.

## Shared header and status bars

`public-page-header-glass.tsx` is the one shared header. Share, status, and not-found all use `PublicPageHeaderGlass`. Status and not-found no longer copy the lockup and appearance menu.

Status loading bars use `--fill2`. Computed background was `rgba(118, 118, 128, 0.22)` on Chromium and WebKit. Share loading bars use the same override, because `.fp-skel .sk` applies to both pages.

## Diff since a832bbbf

Seven files changed: `full-pages-glass.css`, `public-attribution-row-glass.tsx`, `public-conversation-view-glass.tsx`, new `public-page-header-glass.tsx`, `not-found-glass.tsx`, `platform-status-view-glass.tsx`, and `full-pages-glass.spec.ts`. Seams, `glass-full-pages.css`, and current page files are untouched. Versus `main`, the pull request still changes only those area G files.

The Tailwind utilities `size-[22px]`, `sr-only`, `size-3.5`, `size-3`, and `shrink-0` moved into `full-pages-glass.css` as `.fp-theme-slot`, `.fp-sr`, `.fp-icon-sm`, `.fp-icon-xs`, and `.fp-icon-xs-lead`. Attribution icons use the new classes. No new regression showed in privacy, titles, status codes, appearance, citations path, or flag-off look.

## Coordinator note: first paint

With `?glass=1`, the first paint of share is still the current page. Chromium, at `DOMContentLoaded`, showed `Olune · shared chat` and `Start your own chat`. After the glass chunk arrived, the glass page replaced it. That path is the seam contract. Area G must not edit those seams.

## What held

**Privacy.** `/api/share/{token}` returned keys `id`, `title`, and `messages`. The payload had no cost keys. The settled glass page had no `$` amount and no composer. After revoke, the API returned 404. Chromium and WebKit showed "This Shared Conversation Is No Longer Available" and did not show the old title or the old message.

**Removed links.** A missing or revoked token rendered the glass unavailable state. The heading, body, and Start Your Own Chat matched the prototype.

**Titles and status codes.** Share HTTP 200, title `Shared conversation · Olune` before load, then `{conversation title} · Olune`. Status HTTP 200, title `Platform status · Olune`. Unknown path HTTP 404, title `Page not found · Olune`. A gone share URL stayed HTTP 200 with title `Shared conversation · Olune`.

**Appearance menu.** Button name `Change theme`. Items Light, Dark, System. Moon in light. Menu layer `z-index` 51, above the full page at 50. Escape closed the menu and returned focus to Change theme. Dark mode swapped to the dark lockup.

**Ready pages.** Phone hid Shared Chat and used New Chat. Phone Change theme and New Chat measured 44 px. Phone title 28 px. Status kept the heading sentence, the three rows, the dated timestamp, and Back to Chat. Not-found dropped the `404` label and used heading Page Not Found.

**Flag off look.** Production flag-off share, status, and not-found kept the current chrome, including the `404` label.

## Non-blocking

- Prototype `.sk` uses `--fill` (`rgba(118, 118, 128, 0.13)`). Share and status loading bars now use `--fill2` (`0.22`). The bars are darker than the prototype skeleton.
- Prototype status loading draws a card with three inner bars. The app draws one 156 px bar for the card. Build-spec waiting-for-data asks for bars for the heading and one card.
- Prototype loading announces "Loading shared conversation". The app announces "Loading chat", which matches the build-spec waiting-for-data line.
- Shared answers still render through `AgenticAssistantPartsGlass`.
- First-load JavaScript is 378.3 KB gzip. The previous `main` measurement was 378.2 KB. The count stays 21 scripts, and the size stays under 380 KB.

## Test gaps

- The spec does not hold or abort the glass chunks.
- The spec does not check HTTP status codes or document titles.
- This review did not re-run `full-pages-glass.spec.ts` locally. Playwright's backend command binds port 8000, and the leftover API already holds that port.
- CI `web-e2e-shard (1/4)` and `web-e2e-shard (3/4)` succeeded on this head. Shard 3 printed 187 passed and 1 flaky `medium-a11y` copy-target test. Other e2e and coverage shards were still in progress at the last poll.

## Checks

- Checkout: detached HEAD `3d0353f38c9196958d5a61082bfbb36b564cfc1e`.
- Diff since `a832bbbf`: 7 files, +213/−309.
- Local production build of this head: `pnpm build` passed. `pnpm check:bundle` passed as quoted above. CSS gzip 26821 bytes.
- Live glass pages: production `next start` on port 3001, with the `/api/*` rewrite pointed at the local API on 8000. Chromium and WebKit. Phone 390 and wide 1440. Light and Dark.
- CI on this head at the last poll: `changes` success, `api` success, `web-e2e-shard (1/4)` success, `web-e2e-shard (3/4)` success. Other shards in progress. Required checks `web-e2e` and `web-coverage` had not all reported.
- Screenshots: `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/media/area-review/g/`, including the `r2-` and `r2b-` files.

## Workspace

Review only. Product files unchanged. Local `api-dev-server` and `web-dev-server` left running. Production preview left on port 3001. Untracked `web/.next-g-review/` is the local-proxy production build used for live checks. The CI-parity bundle measurement used `web/.next`.
