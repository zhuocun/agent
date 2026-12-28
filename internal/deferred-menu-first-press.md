---
cursor:
  subagentId: "bc-b376099a-5f8a-5e11-be31-08cb8e956e4c"
---

# Deferred menu first press

## Cause

The first press of Conversation actions, Chat menu, or another deferred overlay trigger can leave the overlay closed. The overlay script finishes, React replaces the placeholder button, and the browser drops the click because pointer down and pointer up land on different nodes.

Current main already holds the swap if pointer down happens before the overlay is marked ready. The remaining bug is a press that starts after that ready mark, while the placeholder button is still on screen. The instance hold then starts too late, the swap still happens, and the click is lost.

A second bug appeared while testing the other overlay users. A finished press still armed a 500 ms fallback. If a later press started before that fallback ran, the fallback cleared the later hold, the swap ran during the later press, and that click was lost too.

## Branch and head

- Branch: `cursor/fix-deferred-menu-press-6e4c`
- Head: `2353bf303894514486ad33752f2367e86fe4bd52`
- Base: `91644aa71ee018a2a3e11ac114fe66575bdd552f` (`Reset tools after send and pin the new question behind the glass flag (#500)`)

## Pull request

- https://github.com/zhuocun/agent/pull/503
- Required checks `api`, `web-e2e`, and `web-coverage` succeeded on `2353bf3`.
- The pull request is mergeable and has no review comments.
- Do not merge until the coordinator asks.

## Product fix

`web/src/components/ui/lazy-trigger.tsx` keeps a module-level press hold so the real trigger cannot mount while a press is open, even if the overlay ready mark is already true. Each press has a generation, so a stale fallback cannot clear a later hold.

## Tests

`web/tests/e2e/deferred-menu-press.spec.ts` holds the ready step, presses the placeholder, releases the swap, then lets go.

- Without the press hold, the ready-step tests failed 6 of 6 under coverage.
- Without the generation guard, the later-press test failed 6 of 6 under coverage.
- With the fix, coverage and Turbopack runs of the press spec and `conversation.spec.ts` passed.
- Delete menu under coverage at 20x CPU: 8 of 8 opened.
