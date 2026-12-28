---
cursor:
  subagentId: "bc-c7f283b4-787a-56f4-940a-efb5c0e5f516"
---

# Web performance baseline and Liquid Glass budgets

The current web app misses the performance the Liquid Glass refactor needs. The first load downloads 549.5 KB gzip of JavaScript, including Streamdown. On the live site, `/api/bootstrap` takes about 1.9 s before the composer appears. The budgets below are stricter than this baseline. CI can enforce the byte and row-count budgets.

Measured 2026-12-26 on repository commit `98b7485`. Local numbers use a production Next.js build, the fake provider, and SQLite. Live numbers are read-only page loads of `https://olune-agent-zhuocuns-projects.vercel.app`. No chat message was sent on the live site. Rerunnable scripts and raw JSON sit in `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/internal/web-performance-baseline/`.

## Setup

- **Local app.** Fake-provider API on port 8000. Production `next build` and `next start` on port 3000, with the `/api/*` rewrite pointed at the local API. This is the AGENTS.md fake-provider setup, using a production build rather than `next dev`.
- **Mobile lab.** Chromium, 390×844, 4× CPU slowdown, Slow 4G at 150 ms RTT, 1.6 Mbps down, 750 kbps up.
- **Desktop lab.** Chromium, 1280×800, no CPU or network throttle.
- **Glass lab.** The approved prototype at `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/docs/ios-redesign/index.html`, plus the current app, in Chromium and Playwright WebKit. Chromium glass runs used 4× CPU. WebKit has no CPU throttle in this lab.
- **Run counts.** Load metrics: 7 runs. Interactions, streaming, scroll, and glass: 5 runs. Live page loads: 7 runs. Tables report median, 75th percentile, and spread (max − min), except where a note says the value was taken once.
- **What “first-load JS” means here.** Every script tag in the HTML of `/`, not the six-file shell that the current CI gate measures.
- **Hydration.** This lab did not isolate React hydration. Time to composer is navigation start until the composer is visible. That interval includes download, parse, hydration, and bootstrap.
- **Chat switch timing.** The recorded switch time includes a fixed 50 ms wait after the click. Budgets that reuse this script must keep that wait, or subtract it from both the baseline and the budget.

## Baseline

Local production load, median / p75 / spread:

| Metric | Mobile | Desktop |
| --- | --- | --- |
| TTFB | 8.8 / 9.8 / 2.5 ms | 7.4 / 8.1 / 2.9 ms |
| FCP | 948 / 950 / 20 ms | 40 / 48 / 44 ms |
| LCP | 3,788 / 3,894 / 156 ms | 272 / 292 / 60 ms |
| CLS | 0 / 0 / 0 | 0 / 0 / 0 |
| Time to composer | 3,993 / 4,032 / 121 ms | 252 / 270 / 54 ms |
| Bootstrap duration | 164 / 164 / 4 ms | 18 / 19 / 6 ms |
| Load long-task time | 595 / 692 / 228 ms | 57 / 86 / 64 ms |

Live read-only load, median / p75 / spread:

| Metric | Mobile Slow 4G + 4× CPU | Desktop |
| --- | --- | --- |
| TTFB | 75 / 76 / 26 ms | 75 / 77 / 6 ms |
| FCP | 2,008 / 2,020 / 32 ms | 244 / 252 / 28 ms |
| LCP | 5,732 / 5,982 / 1,312 ms | 2,360 / 2,376 / 264 ms |
| CLS | 0 / 0 / 0 | 0 / 0 / 0 |
| Time to composer | 5,816 / 6,107 / 1,500 ms | 2,634 / 2,644 / 65 ms |
| Bootstrap duration | 1,890 / 2,187 / 1,226 ms | 1,860 / 1,867 / 232 ms |

Live HTML TTFB was 75 ms median. The live composer waits on `/api/bootstrap`, which took about 1.9 s even on an unthrottled desktop load. Local bootstrap was 18 ms median. The 1.9 s live wait is therefore on the production request path.

First-load assets from the local production HTML of `/`:

| Asset | Files | Raw | Gzip | Brotli |
| --- | --- | --- | --- | --- |
| JavaScript | 19 | 1,843.9 KB | 549.5 KB | 464.8 KB |
| CSS | 2 | 160.9 KB | 26.1 KB | 20.4 KB |
| Current CI shell gate | 6 | 556.5 KB | 168.2 KB | 145.3 KB |

First-load JavaScript by chunk, largest gzip first:

| Chunk | Raw KB | Gzip KB | Brotli KB | String hits in the file |
| --- | ---: | ---: | ---: | --- |
| `0yet9k0~q9qmf.js` | 407.9 | 123.3 | 101.9 | streamdown, mermaid, shiki, katex |
| `0t6on5rxgria0.js` | 439.8 | 117.4 | 93.2 | ChatThread, composer-textarea, MarkdownRenderer, base-ui |
| `024ly.7f73fh~.js` | 221.2 | 69.1 | 59.1 | react-dom |
| `03~yq9q893hmn.js` | 110.0 | 38.7 | 34.3 | |
| `070q9hy2x21~7.js` | 143.0 | 38.4 | 32.8 | |
| `04le_rqse1bk7.js` | 66.8 | 20.7 | 18.2 | |
| `0yjnk626ou.dp.js` | 69.5 | 20.6 | 18.1 | streamdown, mermaid, shiki, katex, MarkdownRenderer |
| `0hnr7a7ps1oju.js` | 55.6 | 18.7 | 16.7 | base-ui, lucide |
| `08v83edinsng_.js` | 54.0 | 18.6 | 16.4 | |
| `082~vfjb25xun.js` | 51.7 | 18.3 | 16.4 | base-ui |
| `0av05fn6.aawr.js` | 53.5 | 12.6 | 11.0 | |
| `14nl8epvql4w9.js` | 49.6 | 10.4 | 8.9 | |
| `0ub67nr2kuqfr.js` | 24.5 | 8.9 | 8.1 | base-ui |
| `01n1yostcu20k.js` | 26.7 | 8.3 | 7.2 | |
| `14_kniu9pvr-4.js` | 22.0 | 7.7 | 7.0 | base-ui |
| `0whcvssnlnno6.js` | 22.5 | 7.6 | 6.6 | react-dom |
| `turbopack-0gxcof14ux3tf.js` | 10.3 | 4.1 | 3.7 | |
| `0ja~wxc275-l_.js` | 9.6 | 3.6 | 3.1 | |
| `0pcfea8a20gy2.js` | 5.7 | 2.5 | 2.2 | |

First-load CSS by chunk:

| Chunk | Raw KB | Gzip KB | Brotli KB |
| --- | ---: | ---: | ---: |
| `09xd27i.701l2.css` | 159.8 | 25.6 | 20.0 |
| `074mfkj.wwv02.css` | 1.1 | 0.5 | 0.4 |

A string hit is not proof that the implementation shipped. Mermaid, Shiki, and KaTeX implementations load later. Streamdown itself is in the first-load HTML.

The live deploy is a different build. Its HTML also lists 19 scripts. Curl with brotli downloaded 562.7 KB of JavaScript and 26.4 KB of CSS. The live page’s resource timing recorded 527.6 KB of JavaScript transfer.

Interaction latency, click to visible result, median / p75 / spread:

| Action | Mobile | Desktop |
| --- | --- | --- |
| Open settings | 472 / 516 / 295 ms | 318 / 348 / 128 ms |
| Chat menu | 127 / 128 / 48 ms | 50 / 55 / 100 ms |
| Model picker | 93 / 97 / 25 ms | 61 / 61 / 11 ms |
| Switch chats | 172 / 188 / 40 ms | 94 / 103 / 16 ms |
| Type `hello latency` | 163 / 204 / 105 ms wall | 41 / 50 / 20 ms wall |

Streaming a `SLOW:` turn, median / p75 / spread:

| Metric | Mobile | Desktop |
| --- | --- | --- |
| First token | 3,054 / 3,071 / 62 ms | 2,858 / 2,859 / 36 ms |
| Stream finished | 3,229 / 3,249 / 97 ms | 2,972 / 2,976 / 32 ms |
| Type `xyz` during the stream | 113 / 121 / 16 ms | 81 / 84 / 9 ms |
| Long-task time | 184 / 189 / 63 ms | 0 / 0 / 0 ms |
| Body mutations per animation frame | 0.15 / 0.15 / 0.00 | 0.17 / 0.17 / 0.01 |

The fake provider emits a reasoning block, then 40 answer deltas with a 50 ms sleep before each delta. First-token time is therefore mostly that provider delay. Typing `xyz` used a 20 ms delay between keys, so the wall time includes that delay. Body mutations stayed well below one per frame, which matches the animation-frame buffer in `/agent/repos/agent/web/src/lib/stream-client.ts` lines 708–713. A `.chat-md` mutation count stayed 0 because the fake slow answer is plain text. React commit counts were not recorded.

A 200-message chat with a markdown table and a Python fence in every answer. Scroll metrics are median / p75 / spread over 5 runs. Open time and the first row count were taken once.

| Metric | Mobile | Desktop |
| --- | --- | --- |
| Open chat | 1,100 ms | 251 ms |
| Rows in the DOM after open | 4 | 5 |
| Rows during scroll | 4 / 8 / 5 | 5 / 7 / 4 |
| Scroll pass | 3,116 / 3,298 / 535 ms | 928 / 929 / 243 ms |
| p95 frame time | 233 / 233 / 67 ms | 83 / 83 / 17 ms |
| Long-task time | 2,499 / 2,781 / 488 ms | 477 / 527 / 309 ms |
| Longest long task | 291 / 352 / 218 ms | 79 / 88 / 60 ms |

Virtualization kept the mounted row count at 9 or fewer. Mobile scroll still produced long tasks above 200 ms. UI-PERF-6 asks for the same long-task check on a 300-message thread. This lab used 200 messages, as requested.

One Instrument Serif file, `e41d5df559864f9e-s.p.0gq7fw9.sy_5..woff2`, loaded on the local first visit. The file on disk is 15,040 bytes. `/agent/repos/agent/web/src/app/layout.tsx` lines 20–25 set `display: "optional"`, so a late font does not swap in.

## Biggest causes of slowness

Ranked by measured cost.

1. **The first load ships the whole chat client, including Streamdown, before any answer exists.** `/agent/repos/agent/web/src/app/page.tsx` mounts `ChatThread` as the only page body. `/agent/repos/agent/web/src/components/chat/chat-thread.tsx` line 1 is a client component. Lines 57–60 import settings, lines 79–81 import the command palette, and lines 65–70 import compare. `/agent/repos/agent/web/src/components/chat/assistant-message.tsx` line 26 statically imports the markdown renderer, and `/agent/repos/agent/web/src/components/chat/markdown-renderer.tsx` lines 14–25 statically import Streamdown. The largest first-load chunk is 123.3 KB gzip and contains the Streamdown strings. A second first-load chunk, 20.6 KB gzip, also contains those strings. The current CI gate never sees either chunk: `/agent/repos/agent/web/scripts/check-bundle-size.mjs` lines 82–93 measure only `rootMainFiles` and `polyfillFiles`, 168.2 KB gzip, while the HTML actually loads 549.5 KB gzip. Local mobile LCP was 3,788 ms median. Live mobile LCP was 5,732 ms median. This lab did not rebuild the app without Streamdown, so the LCP share of that chunk is unmeasured. Fix: keep the welcome shell small. Load Streamdown, settings, the palette, and compare only when a message or overlay needs them. Change the CI gate to sum every script in the HTML of `/`.

2. **Live first use waits on bootstrap before any chat chrome appears.** `/agent/repos/agent/web/src/components/chat/chat-thread.tsx` lines 816–835 start `/api/bootstrap` after hydration, and lines 4395–4408 render only a spinner until that payload arrives. Live bootstrap took a median 1,860 ms on desktop and 1,890 ms on mobile. Local bootstrap took 18 ms. Fix: paint the welcome shell from the static HTML, start bootstrap in parallel, and keep the 30 s timeout already in that file. A faster production API path is outside this web refactor. The spinner gate is in the web app.

3. **A 200-message thread with tables and code still drops frames on a throttled phone, even with virtualization.** `/agent/repos/agent/web/src/components/chat/message-list.tsx` line 45 starts virtualization after 80 messages, and lines 231–237 keep a window of rows. The lab confirmed 4–9 rows. Mobile p95 frame time was still 233 ms and the longest long task was 291 ms median. The mounted row count shows the cost is not 200 rows in the DOM. This lab did not isolate markdown, tables, code, or chrome as the remaining cause. Fix: keep virtualization. Measure table and code rows without forcing a full layout of every off-screen row. Do not rebuild glass maps or chrome layout when the window changes. UI-PERF-6 already asks that no long task exceed 200 ms under 4× CPU.

4. **Settings is the slowest measured overlay, and the dialog is imported up front.** `/agent/repos/agent/web/src/components/chat/chat-thread.tsx` lines 57–60 import `SettingsDialog` up front, and lines 4884–4886 mount it with the thread. Opening settings took 472 ms median on mobile and 318 ms on desktop, slower than the chat menu or model picker. This lab did not measure a lazy settings dialog, so the saving from a split is unmeasured. Fix: load the settings dialog on first open, and keep the first settings paint to the General tab.

5. **Instrument Serif still downloads on first visit.** `/agent/repos/agent/web/src/app/layout.tsx` lines 20–25 load it for the welcome greeting. The approved design retires that face. The file is 15,040 bytes, far smaller than Streamdown, but it is unused work on the first visit once the serif is gone. Fix: remove the font with the welcome restyle.

Mermaid, Shiki, and KaTeX implementations are already lazy. `/agent/repos/agent/web/src/components/chat/markdown-renderer.tsx` lines 111–113, 357–361, and 377–384 import them only when a message needs them. They are not the first-load problem. Streamdown itself is.

The home route is a client page by construction. The useful split is to stop the welcome load from importing every overlay and the markdown stack.

## Cost of the design glass

The prototype uses one `.lg` material: blur, tint, rim, mask, and, in Chromium only, an SVG displacement map. `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/docs/ios-redesign/index.html` lines 125–132 add extra masked backdrop layers for the top and bottom edge fades. Line 677 enables the displacement filter only when the user agent contains `Chrome/` and `backdrop-filter: url(#x)` is supported. Lines 681–693 rebuild a map when a plate resizes. The current app does not use that displacement map. Its chrome uses the `chrome-frost` blur in `/agent/repos/agent/web/src/app/globals.css` lines 784–787.

Median p95 frame time:

| Surface | Chromium, 4× CPU | WebKit, no CPU throttle |
| --- | --- | --- |
| Prototype scroll, full lens | 16.8 ms | — |
| Prototype scroll, bevel fallback | 16.7 ms | 124 ms |
| Prototype scroll, no backdrop blur | 16.7 ms | 76 ms |
| Prototype stream, full lens | 16.7 ms | — |
| Prototype stream, bevel fallback | 16.7 ms | 110 ms |
| Prototype stream, no backdrop blur | 16.7 ms | 46 ms |
| Current app, stream and scroll, glass on | 16.8 ms | 143 ms |
| Current app, stream and scroll, blur off | 16.8 ms | 53 ms |

Chromium headless on this machine stayed at a 16.7 ms frame in every variant, including full SVG displacement. That lab cannot prove Chromium glass is free on a phone. It does show that this Chromium build did not drop frames under 4× CPU.

WebKit did show a cost. Turning blur off cut prototype scroll p95 from 124 ms to 76 ms, and prototype stream p95 from 110 ms to 46 ms. On the current app, blur off cut p95 from 143 ms to 53 ms. Playwright WebKit on Linux is not iPhone Safari. The prototype comparison includes the edge-fade backdrop layers. The current-app comparison turns off every backdrop filter. Both comparisons show that backdrop blur costs frames in this WebKit build.

How to keep the exact look at lower cost:

- Use one glass material, never stacked, never on messages, code, or tables. The design already requires this.
- Build each displacement map once per size and radius, and do not rebuild maps or filters on stream tokens. The prototype already caches maps; the app must not attach that work to the streaming message.
- Keep the bevel, blur, tint, rim, and shadow on Safari. That is the designed fallback.
- Keep edge fades, but do not add a second full-screen blur behind a plate that already blurs.

Some effects cannot be both exact and fast:

- **SVG displacement refraction cannot run in Safari or Playwright WebKit.** The exact Chromium look and a Safari refraction cannot both ship. The bevel fallback is the exact Safari design, not a temporary downgrade.
- **The Chromium refraction look cannot be copied into Safari by stacking more blur layers.** This lab turned off every backdrop filter. It did not isolate the edge-fade layers from the plate blur. Stacking extra blur layers would add more of the cost that the no-blur runs removed.
- **A real iPhone scroll with this many glass plates is still unmeasured.** Chromium Playwright cannot close that gap.

## Budgets for every refactor PR

These budgets are stricter than the baseline. Bundle budgets are exact and belong in CI. Timing budgets use the same lab as this report: production build, fake provider, 7 load runs or 5 interaction runs, and the median. A timing check fails only when the median misses the budget. One retry is allowed. Do not fail CI on a single max sample.

| Metric | Baseline | Budget | How to enforce | Why this number |
| --- | --- | --- | --- | --- |
| First-load JS of `/`, gzip | 549.5 KB | ≤ 430 KB | Extend `scripts/check-bundle-size.mjs` to sum every script in the built HTML of `/` | Removing the 123.3 KB Streamdown chunk leaves about 426 KB. 430 KB is that saving, with 4 KB of slack. |
| First-load JS of `/`, brotli | 464.8 KB | ≤ 365 KB | Same script, brotli | Same split, measured brotli. |
| First-load CSS of `/`, gzip | 26.1 KB | ≤ 26.2 KB | Same script | No growth above the measured 26.12 KB. Glass tokens must replace old glass CSS. |
| Streamdown on a welcome load | Present in first-load HTML | Streamdown absent from the HTML script list and from the welcome network log | Playwright network log on `/` | The welcome screen has no answer to render. UI-PERF-2 already keeps Mermaid, the highlighter, and math off the first load. |
| Current CI shell JS | 168.2 KB gzip | Keep measuring it, but stop treating it as the first-load budget | Existing `pnpm check:bundle` until the script is extended | The shell gate passed while the page loaded 549.5 KB. |
| Local mobile LCP, p75 of 7 | 3,894 ms | ≤ 2,500 ms | Playwright, Slow 4G, 4× CPU | Core Web Vitals “good”, and stricter than 3,894 ms. |
| Local desktop LCP, median of 7 | 272 ms | ≤ 272 ms | Playwright, no throttle | No regression. |
| Live mobile LCP, p75 of 7, read-only | 5,982 ms | ≤ 4,500 ms | Optional post-deploy check, not PR CI | Live bootstrap is about 1.9 s. 4,500 ms is stricter than 5,982 ms and still leaves room for that request. |
| CLS, load and session | 0 | ≤ 0.05 | Playwright layout-shift observer | Stricter than the 0.1 “good” line, and the baseline is 0. |
| Time to composer, local mobile median | 3,993 ms | ≤ 2,700 ms | Playwright | Follows the LCP cut. |
| Settings open, mobile median | 472 ms | ≤ 350 ms | Playwright | Settings is the slowest measured overlay. |
| Chat menu, mobile median | 127 ms | ≤ 127 ms | Playwright | No regression. |
| Model picker, mobile median | 93 ms | ≤ 100 ms | Playwright | INP “good” is 200 ms; this stays tighter. |
| Chat switch, mobile median | 172 ms | ≤ 150 ms | Playwright, same 50 ms wait as this lab | Stricter than 172 ms, still above the desktop 94 ms. |
| Typing `hello latency`, mobile wall median | 163 ms | ≤ 150 ms | Playwright | Stricter than 163 ms. |
| Stream body mutations per frame | 0.15 | ≤ 0.25 | Playwright during `SLOW:` | Keeps the animation-frame buffer. |
| 200-message rows in the DOM | 4–9 | ≤ 20 | Playwright | Virtualization must stay on. |
| 200-message mobile longest long task, median | 291 ms | ≤ 200 ms | Playwright, 4× CPU | UI-PERF-6, and stricter than 291 ms. |
| WebKit current-app stream+scroll p95, median | 143 ms | ≤ 80 ms | Playwright WebKit | Stricter than 143 ms, and above the 53 ms result with blur off, so the budget does not require removing blur. |

Avoiding flaky limits:

- Gate bytes, row counts, and “chunk present” in CI. Those did not vary across runs.
- For timing, use the median of at least 5 runs, not the max. Mobile settings spread was 295 ms; a max-based gate would flake.
- Keep Slow 4G and 4× CPU only on the mobile project. Desktop stays unthrottled.
- Do not put live-network LCP in PR CI. Live bootstrap spread was more than 1 s.
- Do not put a real-iPhone glass check in CI. Record it as a release check.

A PR that cannot meet a timing budget on this lab must say which budget, the measured median, and the run count. Raising a byte budget needs the same evidence.

## What this lab could not measure

- A real iPhone, Safari on iOS, or Safari on macOS.
- Field LCP, INP, or CLS. The product still collects no field vitals.
- GPU time and memory for SVG displacement.
- Isolated React hydration time. Time to composer includes download, parse, hydration, and bootstrap.
- React commit counts. Streaming cost here is DOM mutations, long tasks, and typing during a stream.
- Event Timing as INP. Mobile Event Timing reported 400 ms on every typing run, which did not match the 163 ms wall time, so typing budgets use wall time.
- The LCP saving from removing Streamdown. That split was not built or measured.
- A 300-message UI-PERF-6 scroll. This lab scrolled 200 messages.
- Live chat, live settings, or a live 200-message thread. Those would have sent messages or changed live state.
- Whether Chromium on a mid-tier Android phone keeps 16.7 ms frames with the prototype lens. This Chromium build did.

The repository was not changed.
