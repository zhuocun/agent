---
cursor:
  subagentId: "bc-95f92251-4467-5e5e-af17-f849b654d3ec"
---

# Area mounts recheck: `ca24d914`

**Verdict: revise** `cursor/glass-area-requests-9113` at `ca24d9141ddc36c2739dfe72b190d6f33d3e6662`.

Read-only. Range `f5ad9749fe2ff083203f7a292059e911aa465be8..ca24d914`. No push. GitHub CI was not waited on.

The three phone fixes hold. Flag-off look and behaviour match the base. Flag-off first-load JavaScript grew.

## Head

Base is shell core PR 505 at `f5ad9749`. Eleven commits sit on that base. The first ten are the area-request cherry-picks from `24a422f4`. The last commit is the fix commit.

| Cherry-pick | Source on `24a422f4` | Match |
| --- | --- | --- |
| `927ec56` | `513e298` | patch-id match |
| `f8187a3` | `c35e1c1` | patch-id match |
| `8354111` | `cd2859d` | source patch-id match. The test file adds `signInAsNewAccount`, which the base already requires |
| `3d399ea` | `cd01c17` | patch-id match |
| `13de6b7` | `fcfe1bd` | patch-id match |
| `dec0b67` | `c6b9c01` | patch-id match |
| `d570275` | `a2d4db3` | patch-id match |
| `ced5dfd` | `b3244cc` | patch-id match |
| `f99aed8` | `0b96d5d` | patch-id match |
| `b105575` | `24a422f` | patch-id match |

`ca24d91` changes `glass.css`, `app-shell-glass.tsx`, and `shell-glass.spec.ts`.

Lab: production `next start` of this head on port 3028 and of the base on port 3029. Gallery checks used `next dev` of this head on port 3030, origin `http://localhost`, because production `/glass-gallery` returns 404. Fake-provider API on port 8010. Chromium and Playwright WebKit. Measured 27 Dec 2026 afternoon SGT.

## Must change now

F1 [Major] Flag-off first-load JavaScript grew against the base — first load of `/`
  Trigger: Build this head and the base. Measure the scripts in the built HTML of `/` with the flag off.
  Contract: This recheck asks that the flag-off first-load bundle has not grown.
  Consequence: A flag-off visit downloads 374.9 KB gzip / 327.0 KB brotli in 21 scripts. The base downloads 367.9 KB gzip / 318.3 KB brotli in 20 scripts. The rise is 7.0 KB gzip and 8.7 KB brotli.
  Evidence: `pnpm build && pnpm check:bundle` on both heads. The gate still passed on this head. Flag-off first-load scripts on this head contain `GlassSeam`, `loadGlassSurface`, `Starting your session`, and `Couldn't Load This Chat`. They do not contain `SidebarGlass`, `AppShellGlass`, `closeDetails`, or `compareWasOpenRef`. The three-fix commit is not in those first-load scripts. The rise comes from the ten cherry-picks. CSS stayed 26.1 KB gzip on both heads.
  Fix: Keep the flag-off first load at the base size, or record why the extra seam bytes must ship with the flag off.
  Verify: Rebuild this head and the base. Assert flag-off first-load JS gzip and brotli are not above the base.

## The three fixes

### 1. Phone details close — held

On the gallery probe at 390, Chromium and WebKit:

- Open details mounts a dialog named Details, `aria-modal="true"`. The gallery `main` gets `aria-hidden="true"`.
- Escape, Close, browser Back, and a downward sheet swipe each unmount the dialog. The gallery `main` loses `aria-hidden`. Open details stays in the tree.
- After each of those closes, Open details opens the sheet again.
- Back leaves the address at `/glass-gallery?glass=1`.

`closeDetails` clears `detailsFromArea` and calls `onDetailsOpenChange?.(false)`. Escape, the sheet `onOpenChange`, and `setDetailsOpen(false)` all use that path. The gallery still opens details through the shell setter and still passes no `onDetailsOpenChange`.

The new test `phone details sheet closes and can reopen` covers Escape, Close, and Back. It does not cover the swipe.

### 2. Phone Compare composer — held

On a 390 flagged session, Chromium and WebKit:

- Compare screen y=54, height 658, bottom 712. `--dockb` is `132px`.
- Field 342×44 at y=724. Send 44×44 at (322, 768). Gap from the Compare bottom to the field is 12 px.
- A pointer press focuses the field. After the field has text, Send is enabled, `elementFromPoint` hits Send, and a mouse click on Send sends. The prompt appears. Compare stays open.
- An empty Send has `pointer-events: none`. That is the current disabled Send, not a Compare cover.

The new test `phone Compare leaves the composer reachable` fills the field before it checks the Send hit.

### 3. Chat menu focus — held

Escape from phone Compare closes the screen. Focus lands on Chat menu. Back to chat does the same. Chromium and WebKit.

The new test `leaving phone Compare returns focus to Chat menu` covers both paths.

## Flag off

Production 3028, Chromium and WebKit:

- No `data-glass`, no `glass.css`, no glass shell.
- Composer accepts `flag off draft`.
- Chat menu lists Temporary chat only. The base on 3029 lists the same item.
- `/glass-gallery` returns 404.

`glass.css` rules stay under `html[data-glass]`. `AppShellGlass` mounts only through the glass seam. The three-fix commit does not change flag-off rendering.

## Could not verify

- GitHub CI.
- The official Playwright suite. Ports 3000 and 8000 were already in use. The three new tests were not run as Playwright cases. The same paths were measured in Chromium and WebKit.
- A real iPhone, Safari, or a live deploy.

## Checks run

- Patch-id and range-diff of the ten cherry-picks against `24a422f4`.
- Source read of `ca24d91`.
- Production builds and the bundle gate on this head and on `f5ad9749`.
- Gallery details close and reopen, live phone Compare composer, and Chat menu focus, in Chromium and WebKit.
- Flag-off first load and Chat menu on this head and on the base.

Workspace: review worktrees and servers only. The repository under review was not edited.
