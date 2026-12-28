---
cursor:
  subagentId: "bc-88c8ae5a-898b-5f90-907f-313dbe8729f1"
---

# Production check after PR 518

Checked at 00:25–00:28 SGT on 28 Dec 2026.

PR 518 squash-merged at 00:25:05 SGT. Main is `5bd978618de8d3f06df9ebd338dc757cb491d3b2`. Vercel production status for that SHA succeeded at 00:25:39 SGT. Deployment: `dpl_8bUPAd7uDqC6KPWTNh3gR56KLQQi`. Status URL: `https://vercel.com/zhuocuns-projects/olune-agent/8bUPAd7uDqC6KPWTNh3gR56KLQQi`. Live site: `https://olune-agent.vercel.app`. The live HTML contains the `readyState === 'complete'` register snippet. `/sw.js` reports `VERSION = "v7"`.

## Results

- The service worker registers and activates by itself in Chromium and WebKit. After `load`, both browsers called `navigator.serviceWorker.register('/sw.js')` with `readyState` `complete`. Each had 1 registration. The controller state was `activated`. Scope was `https://olune-agent.vercel.app/`.
- After one online visit, Chromium offline reload and a new offline page both settled on `Can't reach the server` with `Try again`. After the network returned, `Try again` restored `Got an idea?` and the composer.
- After one online visit, WebKit offline reload threw `page.reload: WebKit encountered an internal error`, then settled on the same retry screen. A new WebKit page opened offline stayed `about:blank`. A same-tab offline `goto` then settled on the retry screen, with the extra banner `This part of the app did not load. Check your connection, then try again.` After the network returned, `Try again` restored the welcome screen.
- Caches after the online visit were `olune-shell-v7` and `olune-runtime-v7`. No `/api/` path was cached in Chromium or WebKit, including after recovery.
- `?glass=1` loaded in both browsers. `html` had `data-glass`, `/glass.css` had 279 rules, and the greeting and composer were visible. The default UI and `?glass=0` loaded with no `data-glass`.
- Online console: Chromium logged no errors on `/`, `?glass=1`, or `?glass=0`. WebKit logged only the existing `Viewport argument key "interactive-widget" not recognized and ignored.` Offline Chromium logged `Failed to load resource: net::ERR_INTERNET_DISCONNECTED`. Offline WebKit logged `Failed to load resource: WebKit encountered an internal error`.
- First-load timing is not worse than the previous production deploy. Baseline used the still-reachable previous unique URL `https://olune-agent-gr9wqu76w-zhuocuns-projects.vercel.app/` (`dpl_2rTqQpejY7vvV7u8TvMxqeAh4Hx8`, old load-only snippet, `v6`). Five desktop runs, median:

| Browser | Metric | Previous deploy | Live merge deploy |
| --- | --- | --- | --- |
| Chromium | load | 405 ms | 420 ms |
| Chromium | composer visible | 459 ms | 460 ms |
| Chromium | LCP | 392 ms | 364 ms |
| WebKit | load | 516 ms | 456 ms |
| WebKit | composer visible | 575 ms | 515 ms |
| WebKit | LCP | 411 ms | 399 ms |

Chromium load median rose by 15 ms. That sits inside the previous run range 382–505 ms and the live run range 366–562 ms. LCP and composer medians did not worsen.

## Notes

Playwright WebKit still cannot start a fresh document while the context is offline. The new-visit check used a same-tab navigation after that blank page. Chromium covered a true new page.
