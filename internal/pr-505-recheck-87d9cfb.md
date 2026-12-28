---
cursor:
  subagentId: "bc-95f92251-4467-5e5e-af17-f849b654d3ec"
---

# PR 505 recheck: `87d9cfb`

**Verdict: accept** [PR 505](https://github.com/zhuocun/agent/pull/505) at `87d9cfb33786b7e81eac47ccd29c24601feb6e40`.

Read-only. The delayed focus and scroll restore is gone. With the flag on, one frame holds the sidebar and the chat column. The glass chunk adds classes and sibling chrome. The earlier blockers from `d1674a4` did not reproduce. GitHub CI was not waited on.

## Lab

Worktree `/agent/repos/review-505-87d9` at `87d9cfb`. Main worktree `/agent/repos/review-main-616a` at `616a60c`. PR 501 worktree `/agent/repos/review-501-0bc0` at `0bc0a0e6`. Fake-provider API on port 8010. Head `next dev` on 3036 and production `next start` on 3037. Main `next dev` on 3038 and production `next start` on 3039. Chromium and Playwright WebKit. Desktop 1280×800 and phone 390×844. Measured 27 Dec 2026 evening SGT.

The slow-chunk checks held the `app-shell-glass` request. Each of Chromium and WebKit, phone and desktop, ran 5 times.

## Earlier blockers

Held glass chunk. The composer node, Send node, and Messages node stayed the same live nodes.

- Composer focus, value `typed before glass`, and the same textarea: 20 of 20.
- Send focus: 20 of 20.
- Body focus after blur: 20 of 20. The composer did not take focus back.
- Settings stayed open, and focus stayed inside the dialog: 20 of 20.
- Mid scroll: 20 of 20, within 8 px.
- Bottom scroll: 20 of 20.
- Streaming answer: 20 of 20. The list kept the position it had when the chunk was released, and the answer stayed `submitted` or `streaming`.

On some WebKit runs the pin had already moved the list off the bottom before release. The glass load then kept that pinned position. That move happened before the chunk arrived.

## Frame mount after hydration

On this head, ChatThread still waits for bootstrap before it renders `AppShell`. The first composer sample already sat in the frame, with the glass chunk still held, on Chromium and WebKit. After typing `typed at first composer`, the same textarea stayed focused and kept the text when the glass chunk arrived. Flag off never mounted the frame.

`AppShell` still renders the current shell until hydration, then mounts the frame. On this head that switch happens before the composer exists, so a person cannot type into the current shell first.

## Glass chunk failure

The `app-shell-glass` request was aborted. Chromium and WebKit, phone and desktop:

- One composer. Send was enabled.
- The draft `chunk fail draft` posted and appeared as a user message.
- The frame stayed. The glass shell test id stayed absent.
- Desktop New chat stayed visible. Phone Open sidebar still opened a usable list.

## Flag off

Production HTML of `/` with the flag off, this head and main:

- No `data-glass`, no `/glass.css` link, no glass shell, no frame.
- Draft `flag off draft` stayed.
- Chat menu listed Temporary chat only, same as main.

First-load JS: this head 370.4 KB gzip / 320.3 KB brotli / 20 scripts. Main 368.6 KB gzip / 318.8 KB brotli / 20 scripts. The head sits on the 370.4 KB gzip ceiling. First-load CSS: this head 26.2 KB gzip, main 26.1 KB gzip. The gate passed. The CSS budget is 26.2 KB gzip.

## Phone pin after a finished answer

Decision 23 in `docs/design/UI_STANDARDS.md`: a new question goes to the top of the view, and the page does not follow the answer. UI-STREAM-5 new design: on send, the question goes to the top, and the page never follows the answer.

Phone 390×844, flag on, after a long answer reached `done`:

- This head, Chromium and WebKit: pin spacer present, question top 0, `scrollTop` 54, gap from bottom 744.
- Main, Chromium and WebKit: pin spacer present, question top 0, `scrollTop` 64, gap from bottom 744.

Leaving the bottom after a finished phone answer matches the build spec and matches main. This PR does not change `message-list-glass.tsx` or `use-question-scroll-policy.ts` against its base `960105a2`.

## PR 501

PR 501 at `0bc0a0e6` paints `AppShell` and the composer before bootstrap. This PR still renders the current shell on the first client pass, then mounts the frame after hydration. Those two passes do not share a parent for the chat column.

A dry merge of either pull request onto the other completed with no file conflict. The two branches do not edit the same files against their bases.

Merge this PR first. Then PR 501 must keep early composer text, focus, and taps across the flagged switch from the current shell to the frame. If PR 501 merges first, this PR must stop that switch from remounting the preboot composer.

## Could not verify

- GitHub CI.
- The official Playwright suite as a suite run. The same paths were measured in Chromium and WebKit.
- A real phone keyboard, a real iPhone, Safari, or a live deploy.
- Production chunk hold. The slow-chunk measurements used the dev server, where the module URL contains `app-shell-glass`.
- A live merge of PR 501 onto this head. The conflict note rests on the source of both heads and a dry merge.

## Checks run

- Diff of `87d9cfb` against `d1674a4`, and source read of `app-shell.tsx`, `app-shell-frame.tsx`, and `GlassShellChrome`.
- Slow glass chunk, 5 repeats, Chromium and WebKit, phone and desktop: composer, Send, body, Settings, mid scroll, bottom, streaming answer, and live node identity.
- First composer node through glass load, with the chunk held.
- Aborted glass chunk, then send and sidebar.
- Flag-off draft, Chat menu, frame, and production first-load JS and CSS on this head and on main.
- Phone pin after a finished answer on this head and on main, against Decision 23 and UI-STREAM-5.
- Dry merge of `87d9cfb` with `0bc0a0e6` in both orders.

Workspace: review worktrees and servers only. The repository under review was not edited.
