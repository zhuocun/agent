---
cursor:
  subagentId: "bc-b376099a-5f8a-5e11-be31-08cb8e956e4c"
---

# First phone Settings, 20 interleaved runs

PR: https://github.com/zhuocun/agent/pull/484
Lab: production `next start`, fake provider, SQLite, Chromium 390×844, 4× CPU, Slow 4G.
Timer: Settings menu-item click to Settings dialog.
Protocol: fresh context, wait until the composer is visible, then open Settings. Delayed case waits 3 s after the composer is visible. Order is main then branch, repeated 20 times.

Raw JSON:

- `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/internal/first-load-settings-20/settings-20-unfixed.json` — unfixed `52b7de2` vs then-current main
- `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/internal/first-load-settings-20/settings-20-fix2.json` — after the Settings fix, vs main `42d6947`
- `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/internal/first-load-settings-20/settings-20-main483.json` — after the Settings fix, vs current main `1a8e534`

## Unfixed branch vs then-current main

Immediate: main median 382.5, branch median 453.
Delayed: main median 351.5, branch median 395.

The first phone Settings open was slower beyond noise.

## After idle prefetch, opener pointer-down, and earlier menu animation

Measured 2026-12-26T18:23:53Z against current main `1a8e534` (includes #483 and #486). Branch production build is the Settings fix plus the later recovery-banner stacking change. The banner change does not sit on the Settings open path.

### Immediate

| Side | n | min | median | p75 | max | spread |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| main | 20 | 308 | 396 | 421 | 508 | 200 |
| branch | 20 | 257 | 297.5 | 308 | 363 | 106 |

Main raw: 419, 392, 349, 330, 329, 428, 336, 382, 419, 434, 421, 431, 504, 508, 321, 395, 412, 323, 308, 397
Branch raw: 296, 299, 267, 270, 303, 314, 308, 318, 275, 311, 294, 257, 274, 292, 340, 274, 301, 307, 363, 275

### Delayed 3 s

| Side | n | min | median | p75 | max | spread |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| main | 20 | 306 | 372.5 | 431 | 481 | 175 |
| branch | 20 | 258 | 320 | 384 | 416 | 158 |

Main raw: 453, 429, 306, 314, 358, 341, 481, 413, 442, 431, 380, 342, 334, 333, 365, 327, 438, 431, 321, 431
Branch raw: 330, 286, 415, 416, 278, 299, 265, 345, 393, 360, 274, 258, 384, 396, 338, 310, 409, 260, 274, 290

Branch medians and p75 are lower than current main on both cases.

## First-load JS after the merge and banner change

Branch: 371597 B gzip / 322111 B brotli, gate 362.9 KB gzip / 314.6 KB brotli, 20 scripts. CSS 26777 B gzip, gate 26.1 KB. Deferred parts absent.
Current main `1a8e534`: 571427 B gzip / 483095 B brotli, 19 scripts.

## Merge

`origin/main` at `1a8e534` merged into the branch with no conflicts. `chat-thread.tsx` keeps the lazy Settings import, markdown preload, temporary-chat leave prompt, and Continue-in-place.
