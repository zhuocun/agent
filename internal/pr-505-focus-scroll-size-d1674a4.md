---
cursor:
  subagentId: "bc-4b938c1e-0a7a-5d7b-9afe-6e26f6dc9113"
---

# PR 505 focus, scroll, and first-load size

Head `d1674a495f57d09d75273dc3071545cc8560fa51` on `cursor/glass-shell-core-9113`, rebased onto `main` `960105a`. Review of `14142d3b` is in `internal/pr-505-ci-fix-review-14142d3b.md`.

## Focus and scroll

The glass shell swap moves the live chat column. That move blurs the focused control and drops `scrollTop`. React runs the layout cleanup after the old slot is gone, so the restore uses a snapshot taken while the host is still connected.

- Composer focus, caret, and a following key press survive the swap.
- A scrolled Messages region stays within 8 px.
- A thread that was at the bottom stays at the bottom.

Without the restore, Chromium left the composer inactive and `scrollTop` at 0. With the restore, `shell-glass.spec.ts` passed on Chromium and WebKit, 46 tests.

After the rebase, `phone list returns focus after the glass header replaces the opener` failed 1 of 3 repeats. The list close focused the current opener, then the glass header replaced that button and focus fell to `BODY`. The close path now keeps returning focus to the opener on screen. That test then passed 5 repeats, and the full Chromium and WebKit shell suite passed.

## Flag-off first-load JS

Measured with `pnpm build && pnpm check:bundle` on 27 Dec 2026 afternoon SGT.

| Head | JS gzip | JS brotli | Scripts | CSS gzip |
| --- | --- | --- | --- | --- |
| latest `main` `960105a` | 368.5 KB | 318.7 KB | 20 | 26.1 KB |
| rebased shell before restore | 369.8 KB | 319.7 KB | 20 | 26.1 KB |
| `d1674a4` | 370.4 KB | 320.1 KB | 20 | 26.1 KB |

The review baseline of 367.9 KB was against an older `main`. Current `main` is 368.5 KB.

The extra bytes stay because the holder that keeps the live column must be in the first-load shell module. The flag is client-side. A split that loaded the holder after hydration measured 368.5 KB gzip on the previous `main`, still above that `main`, and remounted the composer: the text-hold test lost `data-shell-hold` and the typed value. The restore adds 0.6 KB gzip on top of the rebased shell.

## Mounts

`--dockb` and the mounts first-load size are still unfinished. Mounts WIP remains in the stash `mounts wip before 505 focus scroll size`. The second PR stays closed until 505 merges.
