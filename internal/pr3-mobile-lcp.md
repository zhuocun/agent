---
cursor:
  subagentId: "bc-4b938c1e-0a7a-5d7b-9afe-6e26f6dc9113"
---

# PR 3 mobile LCP on 6c67110

Lab: production `next start` of `cursor/glass-shell-notices-9113` at `6c671107c739e398636bd47b00485225f03474f5`, parent 490 `dcdc972`. Fake-provider API on port 8000. Chromium, viewport 390×844, 4× CPU, Slow 4G (150 ms, 1.6 Mbps down, 750 kbps up). Five runs each. Budget 2500 ms.

## Result

| Flag | Runs (ms) | Median |
| --- | --- | --- |
| Off | 2848, 2872, 2844, 2844, 2872 | 2848 |
| On | 2900, 3036, 3016, 2980, 2956 | 2980 |

Both miss 2500 ms. Flag-on is 132 ms slower at the median.

## LCP element

Chrome tracing names the node `DIV id='placeholder'`, type text, size 3174, on every throttled run. That node is the composer placeholder `Message Olune…` inside the textarea. The page observer reports a null element because the node lives in the textarea shadow tree. Canvas width of that string at 17px is 137 px.

The welcome heading `Got an idea?` does not set LCP. `.animate-welcome-enter` starts at opacity 0, and Chrome does not take that text as an LCP candidate. A probe that disabled the welcome fade moved LCP to the AI disclosure paragraph, size 12024, at 2892 ms. The time stayed in the same band.

## What delays it

One flag-off timeline:

- HTML TTFB 15.5 ms. Server wait is small.
- Instrument Serif font finished at 462 ms. First CSS finished at 526 ms. First contentful paint 572 ms, which is the spinner.
- Last script before bootstrap finished around the load event at 2488 ms.
- `/api/bootstrap` started at 2525 ms and ended at 2686 ms (161 ms).
- Composer and welcome mounted at 2864 ms. LCP followed at 2916 ms.

The server HTML of `/` contains the spinner and `Loading Olune…`. It does not contain the composer or the welcome heading. `ChatThread` returns that spinner until bootstrap resolves.

Flag-on adds `/glass.css` with `blocking=render` (ends ~891 ms) and `/glass-runtime.js`. First contentful paint moves from ~580 ms to ~916 ms. Bootstrap still starts only after first-load JS, around 2.5–2.6 s.

Fonts do not set LCP. The heading face is not the LCP element. The placeholder uses the system stack.

## Fixes, largest gain first

1. Paint the welcome shell and composer before `/api/bootstrap` returns, and put that shell in the server HTML. This is the change that can bring mobile LCP under 2500 ms. It lives in `chat-thread.tsx`, which this worker must not edit. Report only.
2. Start `/api/bootstrap` from the document boot so the request overlaps first-load JS. Local bootstrap is ~160 ms, so the lab gain is small. An earlier live baseline measured bootstrap near 1.9 s, so the live gain would be larger. First-load behaviour change. Report only.
3. Flag-on: stop `blocking=render` on `/glass.css`. Median flag-on LCP is 132 ms above flag-off. Removing the block would not close the 480 ms miss against 2500 ms, and it can flash unstyled glass. Report only.
4. Stop the welcome fade from starting at opacity 0. That changes which element sets LCP. A probe kept the time near 2892 ms. Welcome screen is outside PR 3. Report only.

No small safe change in the PR 3 shell, notices, or toast can bring this LCP under 2500 ms. Those surfaces mount only after the bootstrap gate. No LCP code change went into the branch.
