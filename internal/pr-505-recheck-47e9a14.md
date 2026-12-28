---
cursor:
  subagentId: "bc-95f92251-4467-5e5e-af17-f849b654d3ec"
---

# PR 505 recheck: `47e9a14`

**Verdict: accept** [PR 505](https://github.com/zhuocun/agent/pull/505) at `47e9a14f3d72233ee59769bf73e46fee2687955f`, rebased onto main `616a60cc2bdc0f965e8aa870d588d907ab423e05`.

Read-only. The nine accepted commits are unchanged. Temporary chat in the glass Chat menu is now a checkbox and reports its state. Blocking the temporary-chat banner chunk logged `ChunkLoadError`, and the person still kept the message and a usable chat. That chunk does not exist on main. The welcome-screen miss from the author's WebKit run did not reproduce. GitHub CI was not waited on.

## Lab

Worktree `/agent/repos/review-505-47e9` at `47e9a14`. Main worktree `/agent/repos/review-main-616a` at `616a60c`. Fake-provider API on port 8010. Head `next dev` on 3040. Main `next dev` on 3038. Chromium and Playwright WebKit. Desktop 1280×800 and phone 390×844. Measured 27 Dec 2026 evening SGT.

## Rebase

`git range-diff 960105a2..87d9cfb 616a60cc..47e9a14` marks the nine accepted commits as unchanged. The only new commit is `47e9a14` Make Temporary chat a checkbox in the glass Chat menu. That commit edits only `web/src/components/chat/app-header-glass.tsx`.

`requireSearchRanForUngrounded` still matches main:

- Compare receives `requireSearchRanForUngrounded={glass}` from `chat-thread.tsx`.
- The glass chat column sets `requireSearchRanForUngrounded` on each assistant message in `conversation-area-glass.tsx`.
- The current chat column in `conversation-area.tsx` leaves the prop at its default, matching main.

## Temporary chat checkbox

Glass Chat menu, Chromium and WebKit, desktop and phone:

- Before the toggle, Temporary chat is `menuitemcheckbox` with `aria-checked="false"`.
- After the toggle, the banner appears and `aria-checked` is `"true"`.
- After Turn off, the banner is gone and `aria-checked` is `"false"`.
- The label stays Temporary chat. The old glass item changed its label to Turn off temporary chat.

The only toggle in that menu is Temporary chat. After a send, Copy conversation, Download Markdown, Download Word (.docx), and Save as PDF are plain `menuitem` rows. Flag-off Chat menu on this head matches main.

## Blocked temporary-chat banner chunk

The `temporary-chat-banner-glass` request was aborted. Flag on, Chromium and WebKit, desktop:

- The console logged `ChunkLoadError` for `temporary-chat-banner-glass.tsx`.
- The current temporary-chat banner still appeared, with Turn off.
- Send posted `keep this temporary message`. The user message and an assistant message stayed on screen.
- The composer stayed visible. The welcome screen did not stay up.
- The glass shell stayed mounted.

Flag off on this head, and flag on main with `?glass=1`, did not request that chunk and did not log `ChunkLoadError`. Main has no `temporary-chat-banner-glass` seam. The chunk load is new in 505. The asked failure, a send that leaves the welcome screen, did not happen when the chunk was blocked. The person kept the message and a usable chat.

`GlassSeam` does not catch the failed import. The current banner still rendered because the seam keeps the current component until the glass component loads.

## Could not verify

- GitHub CI.
- The official Playwright suite as a suite run. The same paths were measured in Chromium and WebKit.
- The author's one WebKit miss in 32. A later blocked-chunk run kept the message.
- A real phone, Safari, or a live deploy.
- Production chunk abort. The blocked-chunk measurements used the dev server.

## Checks run

- Range-diff of the accepted commits, and the new commit diff.
- Source read of `requireSearchRanForUngrounded` on this head and on main.
- Glass and flag-off Chat menu state on Chromium and WebKit, desktop and phone.
- Aborted `temporary-chat-banner-glass` chunk, then Temporary chat and send, on this head and on main.

Workspace: review worktrees and servers only. The repository under review was not edited.
