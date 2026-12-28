---
cursor:
  subagentId: "bc-4b938c1e-0a7a-5d7b-9afe-6e26f6dc9113"
---

# PR 505 permanent frame

Head `87d9cfb33786b7e81eac47ccd29c24601feb6e40` on `cursor/glass-shell-core-9113`. Recheck of `d1674a49` is in `internal/pr-505-ci-fix-review-14142d3b.md`. This report does not edit that review.

## Approach

Option 1, a permanent frame.

The flag-off path still renders the current shell. After hydration, the flagged path mounts one frame. That frame owns the sidebar host and the chat column host. Those hosts stay in the frame for the rest of the page load.

When the glass chunk loads, the frame changes classes and adds chrome as siblings. The chrome portals list material into a list pane and the top fade into an edge host. It does not move the live hosts. The delayed focus and scroll restore is gone.

Option 2 was tried as a later load of the frame. The server snapshot cannot see `data-glass`, so the first client render must match the server. Loading the frame after the user can type remounted the composer. That path failed the hold tests.

The flagged page still paints the current shell until hydration, then mounts the frame. The slow-chunk tests start after bootstrap, so they cover the glass chunk load.

## Glass pin

Chromium phone leaving the bottom after a finished answer, with no shell swap, is the glass pin. After send, the list pins the new question to the top and stops following the bottom. The thread-behaviour test requires that pin. A pin test now checks that a finished answer on a phone stays off the bottom while the pin spacer is present. Pin was left unchanged.

## Tests

Local runs on 27 Dec 2026 afternoon SGT.

- Chromium `shell-glass.spec.ts`: 25 passed
- WebKit `shell-glass.spec.ts`: 25 passed
- Slow glass chunk, 20 repeats, phone and desktop, covering typing, blur, Send, Settings dialog, mid scroll, bottom, and a streaming answer: Chromium 20/20, WebKit 20/20
- Chromium pin test, 20 repeats: 20/20
- Flag-off Chromium `app-shell.spec.ts`: 5 passed
- `pnpm lint`: clean
- `pnpm build && pnpm check:bundle`: JS 370.4 KB gzip / 320.2 KB brotli / 20 scripts. CSS 26.2 KB gzip.

CI on `87d9cfb` was still running when this report was written.

## Mounts

Mounts work stays paused. The stash is `mounts wip paused for 505 swap cause fix`. The second PR stays closed until 505 merges.
