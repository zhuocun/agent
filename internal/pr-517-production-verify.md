---
cursor:
  subagentId: "bc-b3640406-c972-5059-8265-184939cba332"
---

# Production check after PR 517

Checked at 01:13–01:19 SGT on 28 Dec 2026.

Deployment: Vercel production `dpl_FsYqWPAesCrdSS6tYDNraFtvRa4q` for main `1cd141c7b2928f364f2bc5fa71a90b7e05ce276f`. Status URL: `https://vercel.com/zhuocuns-projects/olune-agent/FsYqWPAesCrdSS6tYDNraFtvRa4q`. Live site: `https://olune-agent.vercel.app`. GitHub Vercel status for that SHA was `success` at 01:13 SGT. Live HTML and CSS still carried the same `dpl=` id after the checks.

Bootstrap was delayed in the browser only, by holding `window.fetch` for `/api/bootstrap` until the typed text or the held Send/Enter was in place. Playwright `page.route` held Chromium, but WebKit with the production service worker still reached `data-app-ready` because the worker fetch never entered the route. The fetch hold kept both browsers off `data-app-ready` until release.

Each send used a real `POST /api/conversations/.../messages`. Generation was stopped as soon as the user message appeared. Twelve short turns ran: six in Chromium and six in WebKit.

Throwaway accounts: `prod-517-1798391862135-8cnj0z@example.com` (Chromium) and `prod-517-1798391908717-sy66ka@example.com` (WebKit). Expired session was produced by deleting only the `sid` cookie. Production session rows were left untouched.

## Results

All checks passed in Chromium and WebKit.

- Guest, text typed before bootstrap, sent by click: POST text was only the typed text. The user message showed that same text.
- Guest, text typed before bootstrap, Enter held across ready: POST text was only the typed text.
- Guest, normal send after ready: POST text and the user message were the typed text.
- Account, saved draft `saved account draft`, text typed before bootstrap, Send held across ready, then click: during the hold the composer still showed only the typed text. POST text was only the typed text. After send the composer showed `saved account draft`.
- Account, same path with Enter: same result. POST text was only the typed text. After send the composer showed `saved account draft`.
- Account, normal send after ready: POST text and the user message were the typed text.
- After sign-out, with bootstrap held: first paint left the composer empty and did not show the old account draft. After typing `guest after signout` and releasing bootstrap, the composer kept only that typed text. The old draft stayed off the page.
- After an expired session (`sid` removed), same path: first paint and the post-ready composer never showed `expired account draft`. After typing, the composer kept only `guest after expiry`.
