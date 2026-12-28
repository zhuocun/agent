---
cursor:
  subagentId: "bc-ad0527c3-ab2c-5a14-a0c0-3c9e223625b8"
---

# Mobile LCP review (`cursor/mobile-lcp-a332`)

Verdict: **accept**

Head: `eb73593445b4d13ae2c23934cd4a488f2b305d70`
Previous head: `6dfcbf95bc6e48ca03709da7c54dc17c15f8b1ec`
Author note: `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/internal/mobile-lcp-welcome-and-glass-boot.md`

This recheck covers only the two commits after `6dfcbf95`. No code was changed. No GitHub comment was posted. The branch has no pull request.

Lab: production `next start` of this head, fake-provider API, Chromium. Phone checks used 390×844, 4× CPU, Slow 4G. Desktop New chat used 1280×844. Glass flag off and on.

## Send arrow

The disabled send arrow is visible on the first held paint. Flag off and flag on both showed send opacity 1 before ready. After ready the arrow stayed visible. A later send of `stream check` still worked.

## Waiting state

An early tap marks `html[data-preboot-wait]` and writes one status line. After hydration, the same control also gets `aria-busy`. Hydration did not announce the wait a second time.

- Open sidebar: `Open sidebar waiting`. A second tap kept one wait token. After ready the drawer opened, the wait attribute cleared, and the status line was empty.
- Connect your API key: waiting showed, then Settings opened once and the wait cleared.
- Search and commands: waiting showed, then the command palette opened once and the wait cleared.
- Chat menu: waiting showed, then the menu opened once and the wait cleared. Two early menu taps still left the menu open once.
- Turn off: waiting showed, then temporary mode ended and the wait cleared.
- Desktop New chat: waiting showed, then the history chat closed and the wait cleared.
- Keyboard Enter on Open sidebar showed the same wait, then opened the drawer.
- Glass on: an early sidebar tap showed the wait, then opened the drawer.

## Clear paths

- Action runs: every successful queued tap above cleared the wait.
- Action dropped: a forced Select tap, with search text already in the field, showed `Select waiting`. After ready the search text stayed, selection mode did not start, and the wait cleared.
- Start-up fails: a 500 bootstrap response cleared the wait and the status line. A bootstrap held past the timeout did the same. Try again after the 500 loaded the welcome screen and did not reopen the drawer.

## Queued action

Each successful early tap ran once after ready. Two Open sidebar taps opened one drawer. Two Chat menu taps left one open menu.

## Could not verify

- CI. This branch has no pull request.
- iPhone Safari, and a live Slow 4G path.
- A screen reader. The status line text and mutation count were checked in Chromium.
