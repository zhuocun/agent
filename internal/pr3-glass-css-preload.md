---
cursor:
  subagentId: "bc-4b938c1e-0a7a-5d7b-9afe-6e26f6dc9113"
---

# glass.css size and early start on PR 3

Branch left unchanged at `6c671107c739e398636bd47b00485225f03474f5`. `/glass.css` stays render-blocking.

## File size

`web/public/glass.css` is 41,203 bytes raw and 7,667 bytes gzip. `next start` already serves it gzipped (7,747 bytes on the wire).

A whitespace minify drops that to 36,511 raw and 6,889 gzip. The file has only three comments.

Section gzip sizes:

| Section | Raw | Gzip |
| --- | ---: | ---: |
| Tokens and material | 16,417 | 3,991 |
| Shared controls | 15,604 | 3,168 |
| Shell, notices, toast | 9,182 | 1,656 |

## Why the file starts late

Production HTML of `/?glass=1` puts two Next stylesheets, eight links, and 20 scripts in `<head>` before `#olune-glass-flag`. The boot script sits at byte 3,677 of 22,742. The browser discovers those assets first. On Slow 4G, `/glass.css` started near 505–545 ms.

A static preload would fetch `/glass.css` when the flag is off. The flag lives in `localStorage`, so the server cannot emit a gated preload without a cookie mirror.

## Proxy measurement

A local proxy applied 150 ms latency and 1.6 Mbps down. Chromium used 4× CPU and a 390×844 phone viewport. Three flag-on runs each. Absolute LCP on this proxy is lower than the earlier Chromium Slow 4G lab, so only the deltas matter.

| Mode | FCP median | LCP median | glass.css start → end | Transfer |
| --- | ---: | ---: | --- | ---: |
| Current | 740 | 2148 | 505 → 703 | 8047 |
| Boot moved to start of `<head>` | 532 | 1960 | 212 → 406 | 8047 |
| Minified file | 732 | 2136 | 502 → 695 | 7203 |
| Early boot and minify | 536 | 1948 | 209 → 401 | 7203 |

Early boot won about 208 ms of first paint and about 188 ms of LCP. Minify won about 8 ms. Flag-off through the early-boot rewrite still requested no `/glass.css` and set no `data-glass`.

## Recommendation

Keep render-blocking. Do not minify for this 8 ms. The useful gain is to run the existing gated boot script before Next’s head assets, so `/glass.css` starts with the first CSS. That change belongs in the flag boot path and should wait for PR 3 review unless the coordinator asks for it now. Splitting first-paint tokens from the rest of the file is possible and not recommended: the first paint would still need the token sheet, and a late second sheet can flash incomplete glass.
