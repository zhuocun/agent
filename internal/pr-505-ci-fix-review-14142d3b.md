---
cursor:
  subagentId: "bc-95f92251-4467-5e5e-af17-f849b654d3ec"
---

# PR 505 CI-fix review: `14142d3b`

**Verdict: revise** [PR 505](https://github.com/zhuocun/agent/pull/505) at `14142d3ba215ff5a2b1ca7dd455c7886197a5fa1`.

Read-only. Range `f5ad9749fe2ff083203f7a292059e911aa465be8..14142d3b`. One commit: `14142d3` Keep the live chat column across the glass shell swap. No push. GitHub CI was not waited on.

The live composer node, typed text, cursor, attachment, and an in-flight answer survive the glass shell swap. Focus and the message scroll position do not. The phone-list test change matches the layout rule. Flag-off look matches the base. Flag-off first-load JavaScript grew by 0.5 KB gzip.

## Lab

Worktree `/agent/repos/review-505-1414` at `14142d3b`. Base worktree `/agent/repos/review-shell-f5ad` at `f5ad9749`. Production builds of both heads. Swap checks used `next dev` of this head on port 3032, origin `http://localhost`, so the held request URL still contains `app-shell-glass`. Production chunk names do not contain that string. Fake-provider API on port 8010. Chromium and Playwright WebKit. Measured 27 Dec 2026 afternoon SGT.

## Must change now

F1 [Major] The glass shell swap drops composer focus — `web/src/components/chat/app-shell.tsx:104-107`
  Trigger: Hold the `app-shell-glass` chunk. Focus the composer and type. Release the chunk so the glass shell replaces the current shell.
  Contract: This review asks that focus survive the swap.
  Consequence: The same textarea stays in the tree and keeps its text and selection. Focus moves to `BODY`. A later key press does not add text until the field is focused again.
  Evidence: Chromium and WebKit at 1280×800, and Chromium at 390×844. Before the swap, `data-shell-hold="1"`, value `kept across the shell swap`, selection 5–11, focus on the field. After the swap, the hold mark, value, and selection stay. Focus is `BODY`. After a second run that typed `focus hold`, a key press of ` more` left the value `focus hold`.
  Fix: After the host moves into the glass slot, restore focus and the selection when the composer held them before the move.
  Verify: Hold the shell chunk, focus the field, release the chunk, and assert the field is still focused and a key press still types.

F2 [Major] The glass shell swap resets the message scroll position — `web/src/components/chat/app-shell.tsx:104-107`
  Trigger: Hold the shell chunk. Send a long answer. Scroll the Messages region. Release the chunk.
  Contract: This review asks that scroll position survive the swap. UI-LAYOUT-6 also says a layout change keeps the reading position.
  Consequence: The reader jumps to the top of the thread when the glass shell arrives.
  Evidence: Chromium scrollTop 571 before the swap and 0 after. WebKit 543 before and 0 after. `scrollHeight` stayed 1431 and 1403. One composer remained. The current `main` was gone.
  Fix: Save the Messages `scrollTop` before the host moves, and restore it after the host is in the glass slot.
  Verify: Hold the shell chunk, scroll the thread, release the chunk, and assert `scrollTop` stays within a few pixels.

F3 [Minor] Flag-off first-load JavaScript grew — first load of `/`
  Trigger: Build this head and the base. Measure the scripts in the built HTML of `/` with the flag off.
  Contract: This review asks that flag-off first-load size stay unchanged.
  Consequence: This head downloads 368.4 KB gzip / 318.8 KB brotli. The base downloads 367.9 KB gzip / 318.3 KB brotli. Both use 20 scripts. CSS stayed 26.1 KB gzip. The gate still passed.
  Evidence: `pnpm build && pnpm check:bundle` on both heads. The new first-load code is the held shell in `app-shell.tsx`.
  Fix: Keep the flag-off first load at the base size, or record why the extra held-shell bytes must ship with the flag off.
  Verify: Rebuild both heads and assert flag-off first-load JS gzip and brotli match the base.

## What held

### Live column across the shell swap

`AppShellHeld` portals the sidebar and the chat column into stable hosts. When `AppShellGlass` replaces `AppShellCurrent`, those hosts move. The composer node is the same node.

Held chunk, Chromium and WebKit:

- Text `kept across the shell swap` stayed.
- Cursor selection 5–11 stayed.
- Attachment `notes.txt` stayed.
- One composer. One glass shell. The current `main` left. Phone leftover check: one `glass-main`, no drawer, one Open sidebar.

An answer that was still `submitted` stayed `submitted` across the swap. The same assistant node kept `data-stream-hold="1"`. Thinking stayed on screen. The answer later reached `done` with one assistant message.

The new test `composer text stays put when the glass shell replaces the current shell` checks the node mark, the text, and Send. It does not check focus or scroll.

### Open sidebar focus after the header swap

Held `app-header-glass`. Opened the phone list from the current Open sidebar button. Released the header chunk. The list stayed open. Escape closed it. Focus landed on Open sidebar. Chromium and WebKit.

The fallback runs only when the stored opener is gone. On a normal phone load, focus stayed on `BODY`. The new test covers this header-swap path.

### 1280×420 phone list

UI-LAYOUT-6: below 768 px wide, or below 480 px tall, Chats is its own screen. UI-TOUCH-5: a window under 768 wide or 480 high is the phone layout. `useLayout` uses the same 480 px height limit.

At 1280×420 with the flag on, Chromium and WebKit:

- No docked list. No list screen until Open sidebar.
- Open sidebar opens the Chats screen. New chat is on that screen.

The two thread tests that look up a conversation now call `openGlassList`. That matches the phone layout. It does not hide a docked list at 1280×420, because the product does not show one. The helper returns at once if a conversation row is already visible, so a later regression that docks the list at this size would still pass those tests.

### Flag off

Production 3031 of this head and 3029 of the base, Chromium:

- No `data-glass`, no `glass.css`, no glass shell.
- One composer. Draft `flag off draft` stayed.
- Chat menu lists Temporary chat only, same as the base.

`AppShell` still renders `AppShellCurrent` when the flag is off.

## Could not verify

- GitHub CI.
- The official Playwright suite. Ports 3000 and 8000 were already in use. The new tests were not run as Playwright cases. The same paths were measured in Chromium and WebKit.
- A real iPhone, Safari, or a live deploy.
- Production chunk hold. The swap measurements used the dev server, where the module URL contains `app-shell-glass`.

## Checks run

- Full diff of `f5ad9749..14142d3b`.
- Source read of the held shell, glass shell slots, and the two test files.
- Production builds and the bundle gate on this head and on `f5ad9749`.
- Held-chunk swap of text, focus, cursor, attachment, scroll, and an in-flight answer.
- Header-swap focus return.
- 1280×420 list layout.
- Flag-off first load and Chat menu on this head and on the base.

Workspace: review worktrees and servers only. The repository under review was not edited.

---

# Recheck at `d1674a4`

**Verdict: revise** [PR 505](https://github.com/zhuocun/agent/pull/505) at `d1674a495f57d09d75273dc3071545cc8560fa51`, rebased onto main `960105a2dc93c97e727c42fb31c970bdaa04a51f`.

Read-only. Only `d1674a4` Keep focus and scroll across the glass shell swap, apart from the rebase. `01ed985` has the same patch id as `14142d3`. No push. GitHub CI was not waited on.

Composer focus now survives the glass shell swap when the field still has focus. The restore also takes focus back after the user left the field, and it can pull focus back after the user moved on. Message scroll restore still fails on some runs. Phone Open sidebar focus held 20 of 20 on Chromium and 20 of 20 on WebKit. The rebase kept PR 504 and PR 507 behaviour. Flag-off first-load JavaScript is 370.4 KB gzip against 368.2 KB on this main. I see no cheap way to drop the holder from that first load without remounting the composer.

## Lab

Worktree `/agent/repos/review-505-d167` at `d1674a4`. Main worktree `/agent/repos/review-main-9601` at `960105a2`. Production builds of both. Swap checks used `next dev` of this head on port 3033, origin `http://localhost`. Fake-provider API on port 8010. Chromium and Playwright WebKit. Desktop 1280×800 and phone 390×844. Measured 27 Dec 2026 afternoon SGT.

## Must change now

F1 [Major] Focus restore steals focus after the user left the field — `web/src/components/chat/app-shell.tsx:205-210`, `web/src/components/chat/app-shell.tsx:140-142`, `web/src/components/chat/app-shell.tsx:166-168`
  Trigger: Hold the `app-shell-glass` chunk. Focus the composer. Move focus away, or open Settings. Release the chunk. Or, after the swap, focus Send before the delayed restore runs.
  Contract: This review asks that restore never steal focus, including after the user moved to another control or opened a menu or dialog, and that restore not close or reopen the phone keyboard.
  Consequence: Focus returns to a control the user already left. On a phone, focusing the composer again would reopen the keyboard.
  Evidence: After `blur()`, Chromium and WebKit, desktop and phone: focus was `BODY` before the swap and the composer textarea after. After the swap, focusing Send and waiting 80 ms put focus back on the composer on Chromium desktop and WebKit phone. Settings stayed open. Focus was a tab inside the dialog before the swap and the Account menu button after, on Chromium and WebKit desktop. The save path keeps the last in-host control when `activeElement` is no longer inside the host. The delayed restore calls `focus()` with no check of the current control. Chat menu and the model picker stayed open, and the composer was not focused, on all four size and browser pairs. After the header swap, a later click on the composer stayed on the composer on Chromium and WebKit phone.
  Fix: Record a blur that leaves the host. Restore focus only when the current control is still that saved control, or `BODY` because the swap itself blurred it. Skip the delayed restore when the user has already moved.
  Verify: Hold the shell chunk, blur the composer, release the chunk, and assert focus stays off the composer. Open Settings, release the chunk, and assert focus stays in the dialog. After the swap, focus Send and assert it keeps focus.

F2 [Major] Message scroll restore still misses on some swaps — `web/src/components/chat/app-shell.tsx:132-139`, `web/src/components/chat/app-shell.tsx:166-168`
  Trigger: Hold the shell chunk. Send a long answer. Scroll the Messages region to the middle or the bottom, or leave it at the bottom while the answer is still `submitted`. Release the chunk.
  Contract: This review asks that the message list keep its position, including staying at the bottom during a streaming answer, on Chromium and WebKit, phone and desktop.
  Consequence: The reader jumps away from the place they were reading when the glass shell arrives.
  Evidence: The Messages node stayed the same node. Mid position 240 held on Chromium desktop and WebKit phone in the first pass. Chromium phone mid later held 3 of 5 and jumped to 54 on 2 of 5. WebKit desktop mid later held 1 of 5 and moved to 216 on 4 of 5. Bottom restore in five repeats: Chromium desktop 5 of 5, Chromium phone 4 of 5 (one jump to 54), WebKit desktop 5 of 5, WebKit phone 4 of 5 (one jump to 209). Earlier single runs also jumped: Chromium desktop 631 to 58, Chromium phone 798 to 54, WebKit desktop 603 to 216. Chromium desktop stream-bottom without a swap stayed at gap 0 while `submitted`. With the swap, gap became 347 while still `submitted`. After `done`, Chromium phone also left the bottom with no swap, so that later jump is the glass pin, not this swap. WebKit phone left the bottom during `submitted` even with no swap.
  Fix: Keep the saved bottom pin until layout after the swap settles. Restore again after the glass list layout, and do not treat a mid scroll as restored when `scrollTop` moved by more than 8 px.
  Verify: Repeat mid, bottom, and stream-bottom swaps on Chromium and WebKit, phone and desktop, and assert the position stays within 8 px while the answer is still streaming.

## What held

### Composer and Send focus when those controls still had focus

Held chunk. Composer focused, value `focus hold`, selection 0–5. After the swap the same field stayed focused and kept that selection, on Chromium and WebKit, desktop and phone. A later key press added text. The probe left the selection at 0–5, so the typed result was ` more hold`. That is the probe, not a lost caret. Send kept focus on all four pairs.

The new tests cover composer focus and a mid scroll at 1280×800. They do not cover blur, a dialog, a delayed steal, phone scroll, or a streaming bottom.

### Phone Open sidebar after the header swap

Held `app-header-glass`. Opened the phone list. Released the header chunk. Escape closed the list. Focus landed on Open sidebar, and the list stayed closed. Chromium 20 of 20. WebKit 20 of 20. A later click on the composer kept composer focus on both engines.

### PR 504 and PR 507

Overlay implementation files match main: confirm, dialog, menu, popover, sheet, sheet pages, overlay motion, field, and collapsible. All 107 added `glass.css` lines from the 504 commit are still on this head. `--ct: 44px` and `--ct: 36px` remain. Gallery still imports ConfirmGlass. 507 product files match main. `thread-behaviour-glass.spec.ts` still has 20 tests. The only change is `openGlassList` before four conversation-row lookups. No conflict markers.

### First-load size

Flag-off first load of `/`: this head 370.4 KB gzip / 320.3 KB brotli, 20 scripts. Main 368.2 KB gzip / 318.5 KB brotli, 20 scripts. CSS 26.1 KB gzip on both. The gate passed. The holder and the restore live in first-load `AppShell`. A later load of that holder would mount the current shell first, then remount the composer into the held host. I see no cheap split that keeps the composer mounted and drops those bytes from the flag-off first load.

## Could not verify

- GitHub CI.
- The official Playwright suite as a suite run. The same paths were measured in Chromium and WebKit.
- A real phone keyboard, a real iPhone, Safari, or a live deploy. The keyboard claim rests on the composer taking focus again after blur.
- Production chunk hold. The swap measurements used the dev server, where the module URL contains `app-shell-glass`.

## Checks run

- Diff of `d1674a4` and patch-id compare of `01ed985` with `14142d3`.
- Source read of the held-state save and restore, and of the header focus observer.
- Held-chunk focus, Send, menu, picker, blur, dialog, delayed restore, mid scroll, bottom scroll, and stream-bottom, on Chromium and WebKit, phone and desktop.
- Bottom restore repeated five times per pair. Chromium phone mid repeated five times. WebKit desktop mid repeated five times.
- Header-swap Open sidebar focus, 20 repeats per engine, then a later composer click.
- 504 overlay files and CSS against main. 507 product files and thread tests against main.
- Production builds and the bundle gate on this head and on main `960105a2`.

Workspace: review worktrees and servers only. The repository under review was not edited.
