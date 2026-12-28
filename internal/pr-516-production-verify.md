---
cursor:
  subagentId: "bc-b3640406-c972-5059-8265-184939cba332"
---

# Production check after PR 516

Checked at 22:26–22:35 SGT on 27 Dec 2026.

Deployment: Vercel production `dpl_2rTqQpejY7vvV7u8TvMxqeAh4Hx8` for main `d6a93344d27baf2176a4c2a4c9c828cce6a92ec1`. Status URL: `https://vercel.com/zhuocuns-projects/olune-agent/2rTqQpejY7vvV7u8TvMxqeAh4Hx8`. Live site: `https://olune-agent.vercel.app`.

PR 517 was not merged. Head after the review fixes and the main merge: `cc747ec65a868fdd9e826a9c90d9e6a469c47c1b`. CI for that head was still running.

## Results

- `/sw.js`, `/glass.css`, and `/glass-runtime.js` decode as brotli and gzip in both Chromium and WebKit. No decoding error.
- The service worker does not register or activate. After load, both browsers have zero registrations. The page never calls `navigator.serviceWorker.register`. A manual register of `/sw.js` succeeds and reaches `activating`.
- `?glass=1` is styled in both browsers. `html` has `data-glass`, `/glass.css` loads with 279 rules, and the glass chrome is visible.
- The default UI is unchanged: greeting, suggestion chips, composer, no `data-glass`. Chromium logged no console errors. WebKit logged `Viewport argument key "interactive-widget" not recognized and ignored.`
- After one online visit, Chromium does not open offline. Reload and a new visit fail with `net::ERR_INTERNET_DISCONNECTED` and leave a blank page. WebKit keeps the previous document and shows `Offline — drafts stay on this device.`, but reload and a new visit still fail.
- Cookies: `/api/bootstrap` sets `sid` (`HttpOnly; Secure; SameSite=none`). After a page visit, both browsers hold `sid` and `olune.draftOwner`.

## Cause of the service worker miss

`web/src/app/layout.tsx` registers the worker from a Next.js `afterInteractive` script that waits for `window` `load`. The script is in the document after `load` has already fired, so the listener never runs. `/sw.js` itself decodes and can control the page if register is called by hand.
