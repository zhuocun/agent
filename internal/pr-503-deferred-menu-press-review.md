---
cursor:
  subagentId: "bc-b8e113b9-62fa-534f-bd84-b73e1b18ed0e"
---

# PR 503 review: deferred menu first press

**Verdict: accept.**

Head `2353bf303894514486ad33752f2367e86fe4bd52`. Base `91644aa71ee018a2a3e11ac114fe66575bdd552f`. Diff is `web/src/components/ui/lazy-trigger.tsx` and `web/tests/e2e/deferred-menu-press.spec.ts`. Background: `internal/deferred-menu-first-press.md`. Required checks `api`, `web-e2e`, and `web-coverage` succeeded on this head.

Lab: webpack `next dev` on 3020 (head) and 3021 (base plus a review harness that adds only the test hold). Fake API on 8020. Chromium. Measured 27 Dec 2026 afternoon SGT. No product edits, no GitHub comments, no merge.

## Cause and fix

A press that starts after the overlay ready mark can still lose the click. React swaps the placeholder while the pointer is down, and pointer down and pointer up land on different nodes.

The head keeps a module-level press hold, so the real trigger cannot mount while any lazy trigger press is open. Each press gets a generation, so a finished press's 500 ms fallback cannot clear a later hold. `mountImpl` also stays false while `overlayPressHeld` is true (`lazy-trigger.tsx` 31–48, 164–176, 277–286).

The lazy trigger is the placeholder for `DropdownMenuTrigger`, `DialogTrigger`, `DrawerTrigger`, and `PopoverTrigger`. Dialog close and drawer close use the same placeholder without a pointer hold.

## Checks that held

Head `deferred-menu-press.spec.ts`: 7 passed.

- Ready-step release during the press still opens Conversation actions, Chat menu, More actions, and the mobile model sheet.
- Mouse click, Enter, Space, and touch each open Conversation actions once.
- A press that slides off does not open the menu. A later click opens it once.
- A later More actions press still opens after an earlier Chat menu fallback.

Extra probes on the head:

- Touch hold, then ready-step release, then touch end: placeholder stayed `data-slot="button"`, one menu, Delete visible.
- Enter down, ready-step release, Enter up: one menu, Delete visible.
- Open, Escape, open again: one menu each time.
- Slide off during a held ready step: no menu. The next click opened one menu.
- Phone Open sidebar, ready-step release during the press: Navigation dialog opened.

## Fail without the fix

The shipped tests need the test hold events. Base `91644aa` has no such events, so a raw run against base does not exercise the race.

A review harness on the base worktree added only that test hold, and left the old pointer ref in place. Then the ready-step tests and the later-press test ran 6 times. All 6 runs failed all 5 of those tests. Conversation actions, Chat menu, and More actions left `getByRole('menu')` missing. The model sheet left `Model and reasoning` missing.

The later-press test on that harness also lacks the fallback-hold event, so that one failure is not a generation-only check. The four ready-step failures are the click-loss bug.

## Smaller points

- The 500 ms fallback stays in `pendingPressFallbacks` after the click listener runs. The timer can call `finish` again. The generation guard stops that call from clearing a later press hold.
- `window` click ends the fallback for any click, not only the trigger click.
- Test holds (`olune:overlay-mount-hold`, fallback hold and flush) register only when `NODE_ENV !== "production"`.
- No product file besides the lazy trigger uses `DrawerTrigger`. The drawer placeholder still shares the same hold.

## Could not verify

- WebKit. The suite is Chromium by default. CI is Chromium.
- A production build of the test holds. Production does not register them.
- Official Playwright `webServer` on ports 3000 and 8000. Those ports already had other servers, so this review used 3020, 3021, and 8020.

## Workspace

Review worktrees: `/tmp/review-pr503-2353bf3` and `/tmp/review-pr503-base-91644aa`. The product checkout stayed unchanged.
