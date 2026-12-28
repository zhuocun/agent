---
cursor:
  subagentId: "bc-95f92251-4467-5e5e-af17-f849b654d3ec"
---

# Glass integration review

**Verdict: revise** `cursor/glass-integration-9113` at `24a422f4484553555b958e4d579070b887548a1f`.

Read-only review. No GitHub comments. No merge. GitHub CI was not waited on. A designer reviews the look separately. The visual pass on this same head is in `internal/glass-integration-visual-review.md`.

## Head

The branch is rebuilt from `origin/main` `91644aa`. It merges PR 490 at `e3c61305`, not the later F20 heads `2145f0d5` or `4f114372`. It merges the accepted shell core at `ec7ab85b`.

Commits on the accepted shell merge:

- `513e298` Add on-demand glass mounts for each area file
- `c35e1c1` Split glass mounts so each area surface loads on its own
- `cd2859d` Apply shell and thread area requests behind the glass flag
- `cd01c17` Use the large title on the phone Chats screen
- `fcfe1bd` Travel the phone Chats screen with the stack spring
- `c6b9c01` Hide the wide list by translating it at full width
- `a2d4db3` Put Compare Models in the flagged phone Chat options
- `b3244cc` Draw phone Compare with the Back to chat chevron
- `0b96d5d` Open phone details in the shared glass sheet
- `24a422f` Keep the Chats screen hold without a setState effect

Range-diff against the earlier head `dfc2f6c5`: `513e298` is new on this rebuild. `ea15880` matches `c35e1c1`. `dfc2f6c` matches `cd2859d`. The seven fidelity commits sit on `cd2859d8`. Their diff is 7 files, +267/−51.

Lab: production `next start` of this head on port 3025. Gallery checks used `next dev` on port 3027, because production `/glass-gallery` returns 404. Fake-provider API on port 8010. Chromium and Playwright WebKit. Measured 27 Dec 2026 morning SGT.

## Must change now

F1 [Blocker] Phone details sheet does not dismiss — `web/src/components/chat/app-shell-glass.tsx:61`, `:236`, `:260`, `:386`, `:520`
  Trigger: On the gallery probe at 390, press Open details. Then press Escape, Close, or browser Back.
  Contract: Spec section 5: Esc closes only the top layer. Focus returns to the button that opened the dialog. Spec section 7: Back closes the top sheet. Spec section 1: phone details are a sheet.
  Consequence: The sheet slides off screen. The dialog stays mounted and `aria-modal="true"`. The page behind it stays blocked. Open details cannot reopen the sheet from the accessibility tree.
  Evidence: Chromium and WebKit. Open sheet 374×524 at y=312, radius 36. After Escape, Close, and Back the dialog stays, y=874. Address stays `/glass-gallery?glass=1`. Gallery opens details through `shell.setDetailsOpen(true)`, which sets `detailsFromArea`. Close, Escape, and overlay history call only `onDetailsOpenChange?.(false)`. The gallery does not pass that callback. `detailsOpen = detailsOpenProp || detailsFromArea` stays true. Live phone chat currently has 0 details or sources buttons, and `chat-thread.tsx` never calls `setDetailsOpen(true)`. The same close path will keep the sheet open when area D opens details through the shell setter. The new test `phone details open as the shared sheet` checks size and radius. It does not close the sheet. Overlay history for details now runs only while the panel floats, so the phone sheet depends on `SheetGlass`.
  Fix: Clear `detailsFromArea` on every close path. Keep the parent callback. Cover Escape, Close, and Back on the gallery probe.
  Verify: Open phone details from the gallery, then Escape, Close, and Back. Assert the dialog unmounts and Open details can open it again, in Chromium and WebKit.

F2 [Blocker] Phone Compare covers the composer — `web/public/glass.css:858`, `web/src/components/chat/app-shell-glass.tsx:479`
  Trigger: On a 390 flagged session, open Chat menu, then Compare Models.
  Contract: Spec section 1: the composer stays at the bottom in every chat. Prototype phone Compare empty copy is "Send a message below." The composer stays on that screen.
  Consequence: The Compare pane is `position: fixed` from y=54 to the bottom, 390×790. The chat composer stays in the tree at y=724, height 44. Send stays 44×44 at (322, 768). `elementFromPoint` on the field and on Send hits the Compare pane. A pointer press on the field times out. Tab can still focus the covered field. Typing and Enter still send. After that send the field stays hidden. A phone reader has no visible field and no pointer path to Send.
  Evidence: Chromium and WebKit. Wide glass Compare at 1280 still shows the composer and Close Compare. The fidelity commit kept `children` mounted under Compare. The earlier shell hid those children. The Compare columns are still the current view. That content stays area F. The missing visible composer is the phone Compare place.
  Fix: Leave the composer visible and reachable on phone Compare. Keep Back to chat and the title Compare.
  Verify: Open phone Compare. Assert the composer and Send receive a pointer press, and that the empty copy can be followed, in Chromium and WebKit.

F3 [Major] Escape and Back from phone Compare do not return focus to Chat menu — `web/src/components/chat/app-shell-glass.tsx:226`, `:261`, `web/src/components/chat/app-header-glass.tsx:116`
  Trigger: Open phone Compare from Chat menu. Press Escape, or press Back to chat.
  Contract: Spec section 5: focus returns to the button that opened the layer. Chats Escape already returns focus to Open sidebar.
  Consequence: Escape closes Compare. Focus then lands on `BODY`. Back to chat closes Compare. Focus then lands on Open sidebar.
  Evidence: Chromium and WebKit, with no typing before Escape. The earlier visual pass recorded welcome text after Escape. This pass recorded `BODY`. Both results miss Chat menu.
  Fix: Store Chat menu as the opener. Restore that button after Escape and after Back to chat.
  Verify: Open phone Compare from Chat menu. Escape, then Back to chat on a second open. Assert focus is on Chat menu both times.

## Checks that held

Flag off, production 3025, Chromium and WebKit:

- No `data-glass`, no `glass.css`, no glass shell.
- Composer accepts a draft.
- Phone Chat menu has no Compare Models.
- `/glass-gallery` returns 404.

Flag-off first load of `/` from the built HTML: 374.3 KB gzip / 326.5 KB brotli, 21 scripts. CSS 26.1 KB gzip. The bundle gate passed. Same gate on `main` `91644aa`: 366.3 KB gzip / 317.0 KB brotli, 20 scripts. The extra 8.0 KB gzip is seam and flagged thread code: `GlassSeam`, `loadGlassSurface`, `Starting your session`, `Couldn't Load This Chat`, `__oluneComposerLiveDraft`. Flag-off first-load scripts do not contain `SidebarGlass` or the other `-glass` implementations. Flag-off users do not need those implementations. They still download the seam, because the same first-load HTML serves both flag states. The gate still passes. This extra cost is not a merge blocker on this head.

Flag on, welcome, Chromium and WebKit:

- `data-glass` is set. The glass shell mounts.
- Chat-list, composer, and settings area tokens are `1`. Conversation, research, compare, and full-pages stay empty.
- Welcome loads chat-list, composer, and settings glass. It does not load message-list glass, compare glass, research glass, or Streamdown.
- After a send, conversation CSS and the conversation glass files load. `--glass-area-conversation` becomes `1`. Research stays empty.

Failed and slow chunks:

- A held `glass-lazy-entry` leaves the current composer usable. The draft typed during the hold stays. The glass shell mounts after release.
- An aborted `glass-lazy-entry` leaves the current composer usable. The draft stays. The glass shell stays unmounted.
- An aborted `message-list-glass` after a send leaves the composer, the assistant message, and the Messages region.
- A flagged chat load failure shows "Couldn't Load This Chat" and Try Again. The welcome does not appear.

Drafts, focus, and scroll:

- Composer draft `keep this draft` and focus on `composer-textarea` survive the composer glass load.
- Mid-scroll stays: Chromium 313, WebKit 299, before and after the delayed message-list glass load. Focus on the Messages region stays.

Seven fidelity commits, Chromium and WebKit:

- Phone Chats title `Chats` is 34/41/700.
- Phone Chats travel in. Reduce Motion keeps the identity transform.
- Wide hide at 1280 keeps width 280 and translates the list.
- Phone Chat menu lists Compare Models. Back to chat is 44×44 at (16, 10). Title Compare. Back to chat closes the screen.
- Phone details open as the shared sheet with the measured size and radius. Dismiss is F1.

Worker files:

- Each area fills its own `-glass` files, its own CSS file, and its own mounts under `web/src/lib/glass-mounts/`.
- Composer, model picker, welcome, and sidebar keep the current instance and load the glass chunk on demand.
- Thin glass files still render the current screens until the area fills them.
- Shared files that stay with this branch: `glass.css`, `chat-thread.tsx`, `app-shell-glass.tsx`, `glass-lazy-entry.ts`, `glass-seam.tsx`.

## Left or rejected requests

These match `internal/area-prep-notes.md` and the author note `internal/glass-integration-area-mounts.md`. They are not merge blockers on this head.

- `SidebarProps` still has no list-loading, list-failed, or Try Again props. `chat-thread.tsx` does not pass them. Area A adds them.
- Startup mounts "Starting your session…". List loading bars stay with area A.
- Usual-cost API is not added.
- Hidden `.g-page-title` stays until the flagged welcome is mounted.
- Welcome still receives `suggestions`, `onPromptSelect`, `onConnect`, and `compact`.
- `ResearchArea` still returns null. Live phone chat cannot open details.
- Dark `--grp` stays `#000`.
- Overlay gaps stay outside this worker.
- `Show sidebar` on the icon-only list button stays rejected. The name stays `Open sidebar`.

## Could not verify

- GitHub CI.
- A real iPhone, Safari, or a live deploy.
- Area contents that still show the current screens.
- The popover sheet path on this branch. This branch still carries 490 at `e3c61305`.

## Checks run

- Source diff of `cd2859d8..24a422f4`, plus the mount, seam, sidebar, and details close paths.
- Bundle gate on this head and on `main` `91644aa`.
- Flag-off and flag-on probes on Chromium and WebKit, including slow and failed chunks, draft, focus, and mid-scroll.
- Gallery details dismiss, live phone Compare cover, and Compare focus return.

Workspace: review worktrees and servers only. The repository under review was not edited.
