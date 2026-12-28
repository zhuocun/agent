---
cursor:
  subagentId: "bc-95f92251-4467-5e5e-af17-f849b654d3ec"
---

# PR 515 recheck at `83229cc`

**Verdict: accept.**

PR: https://github.com/zhuocun/agent/pull/515
Head: `83229cce29924d88b8316f0bd7e2e9f9d53b57b9`
Previous reviewed head: `b8848824eaa4ffbc51c799325ced38b13e459846`
Base GitHub reports: `main` `5bd978618de8d3f06df9ebd338dc757cb491d3b2`
PR 517 accepted head: `1c662f88c919acf8f10f3c7b5c7acf4450b4b002`
Read only. Rechecked 28 Dec 2026, about 01:00 SGT.

The two changes since `b884882` are the ones the author named. Stored-draft restore is unconditional again, as on `main`. The phone Compare hit test hides `nextjs-portal` before the check. Removing the restore guard does not bring back lost keys. The restore still fits PR 517. The glass skin puts Send on the left on the phone. That layout is wrong against the approved design. Send stays reachable in the production build, so this is C1's to fix and not a blocker.

CI on this head was still running at the time of this recheck. `changes` and Vercel Preview Comments had passed. `api`, the four `web-e2e-shard` jobs, and the four `web-coverage-shard` jobs were still in progress. GitHub reported the pull request mergeable, `mergeable_state` unstable.

## Changes since `b884882`

`git diff b8848824..83229cce` touches two files.

- `web/src/components/chat/composer.tsx`: the stored-draft branch is `applyIfCurrent(opened.stored)` again. The `b884882` guard `valueRef.current === valueAtLoadStart` is gone from that branch. The empty-draft clear still uses that guard, as on `main`.
- `web/tests/e2e/shell-glass.spec.ts`: `phone Compare leaves the composer reachable` hides `nextjs-portal` before the hit check.

`keepTypedValue` remains. It is a document `input` listener that writes the typed value back after React restores a controlled textarea. It is absent on `main` and on PR 517.

## 1. Fast typing after the guard removal

The lost-key fix is the product listener, not the restore guard. Removing the guard does not remove that listener.

Live Chromium and WebKit, production `next start` on port 8046 and `next dev` on port 8047, fake provider:

| Run | Flag | Misses |
| --- | --- | --- |
| Chromium production, 8 repeats plus 6 at 8× CPU | off | 0 |
| Chromium production, 8 repeats plus 6 at 8× CPU | on | 0 |
| Chromium `next dev`, same | off | 0 |
| Chromium `next dev`, same | on | 0 |
| WebKit production, 8 repeats | off | 0 |
| WebKit production, 8 repeats | on | 0 |
| WebKit `next dev`, 8 repeats | off | 0 |
| WebKit `next dev`, 8 repeats | on | 0 |
| Hold `app-shell-glass` and `composer-glass`, then type while they load | on | Chromium and WebKit kept `typed before the shell moremoremoremoremore` on production and `next dev` |

`main` production flag-off also kept every key. The typed string was `abcdefghijklmnopqrstuvwxyz0123456789 FAST TYPE` with `delay: 0`.

## 2. Stored draft restore

The F1 path types `TYPED-BEFORE-LOAD` while IndexedDB `get` is delayed 800 ms, then waits for the stored `DRAFT-B`.

Chromium production and `next dev`, flag off: `main` and this head both restored `DRAFT-B`, kept it on reopen, and left `TYPED-BEFORE-LOAD` out of IndexedDB. Flag on, this head production did the same.

WebKit production, three repeats, flag off: `main` and this head restored `DRAFT-B` on every repeat. WebKit `next dev` still races on both heads: some repeats kept `TYPED-BEFORE-LOAD`. That race is on `main` as well, so it is not a regression from removing the guard.

The previous head `b884882` kept `TYPED-BEFORE-LOAD` on this Chromium path and overwrote IndexedDB. This head matches `main` again.

## 3. Trial merge with PR 517

Worktree `/tmp/merge-515-517-8322` merged `83229cc` with `1c662f88`. The only conflict is the React import: this head needs `CSSProperties`, PR 517 needs `useSyncExternalStore`. After both imports stay, the merged `composer.tsx` has:

- unconditional `applyIfCurrent(opened.stored)`
- `keepTypedValue`
- `visibleComposerText` on the send path

PR 517's own restore is already unconditional, matching `main`. PR 517 does not contain `keepTypedValue`. The two changes sit on different paths: 517 holds the saved new-chat draft join while Send is pressed and sends the visible text. 515 restores a chat's stored draft when that chat opens, and keeps fast keys. This recheck inspected the merged source. It did not build or run the merged tree.

## 4. Glass skin Send position

The author's statement is true. On a 390×844 production page with the flag on, Send sits at x=24. The plus control sits at x=322. The picker sits at x=72. Flag off, Send sits at x=322, matching `main`.

The approved design puts Send on the right.

- Build spec: the prototype wins for look and layout. Area C covers the composer.
- Prototype composer row in `docs/web-redesign/index.html`: plus, tools (`.tls` with `flex:1`), model pill, then Send.
- Flag-off live composer: plus on the left, Send on the right with `ml-auto`.
- Glass skin in `composer-glass.tsx`: `toolbarOrder: ["send", "picker", "more"]`. CSS `order` then places Send first. `ml-auto` applies only when Send is last in that order.

That left-side Send is wrong against the approved design. C1 owns `composer-glass.tsx`.

Production reachability, flag on, 390×844:

- Chat: field hit true, Send hit true, no `nextjs-portal`.
- Compare: field hit true, Send hit true, no `nextjs-portal`.
- `next dev` Compare: Send hit false, hit target `NEXTJS-PORTAL`. After hiding the portal, Send hit true.

Send is reachable in production. The left position is not a blocker.

## Block criteria

No flag-off regression from these two files. No lost or wrong draft on the F1 Chromium path or on WebKit production. Fast typing keeps every key with the flag on or off. The ten areas are unchanged by this head. The Send layout defect is C1's and does not make Send unreachable in production.
