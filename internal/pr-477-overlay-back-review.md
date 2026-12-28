---
cursor:
  subagentId: "bc-2987b08e-af12-5923-9b42-33b357e95ad7"
---

# PR 477 correctness review

**Verdict: pass**

Head `2a66e9a788b45cff0b9aef3094a7c7d336100cdc` of [zhuocun/agent#477](https://github.com/zhuocun/agent/pull/477) meets UI-MOBILE-7. Back closes the topmost overlay and stays on the chat. The next Back navigates. No migration and no new dependency.

Confidence: high for Chromium on `next dev`, which is the CI path. Medium for untested browsers listed under Unchecked.

## Scope reviewed

- Diff of 14 files against `origin/main` `1ed9397af1d79af3a1772cf927c84f82250dc216`.
- Shared hook `/agent/repos/agent/web/src/lib/use-overlay-history.ts`.
- Wiring in `/agent/repos/agent/web/src/components/ui/dialog.tsx`, `/agent/repos/agent/web/src/components/ui/drawer.tsx`, and `/agent/repos/agent/web/src/components/chat/command-palette.tsx`.
- Overlay inventory in `web/src`. Every app Dialog and the Drawer are controlled booleans and use the shared primitives. The command palette is the only other modal primitive and registers the same hook. Dropdowns, popovers, slash-command lists, and template pickers are outside UI-MOBILE-7 scope. `/share/[token]` and `/status` mount no Dialog or Drawer.
- `/agent/repos/agent/docs/design/UI_STANDARDS.md` UI-MOBILE-7 rewrite and C14 removal. C29 and C65 stay.
- CI for this head: `changes`, `api`, `web-e2e` (298 passed, including all 10 overlay-history tests), `web-coverage` (298 passed, floor held: statements 77.35, branches 68.37, functions 78.79, lines 80.95).
- Local Chromium probes against the PR head on `http://localhost:3000` and a `main` baseline on `http://localhost:3001`.

## Required checks

1. **Coverage.** All in-scope overlays go through the shared hook. Omissions of menus and popovers match the standard.
2. **Close paths.** Escape, Close, backdrop, model-tier select, Share Back, New chat from the drawer, and choosing a chat leave no leftover overlay entry. The next Back leaves the chat. Palette → Settings replaces the palette entry with one Settings entry. First Back closes Settings and stays. Second Back leaves.
3. **Races and restore.** Nested drawer + Settings, nested drawer + Organize, nested Settings + memory-delete confirm, rapid palette open/close, immediate Back after palette open, Forward after Back, and reload with the drawer open all behaved as required. Strict Mode on `next dev` pushed one overlay id and grew `history.length` by one. Overlay entries kept Next.js `__NA`.
4. **App Router, URL, scroll, focus.** `/?action=settings` keeps Next history state after the query strip (`chat-thread.tsx` now passes `window.history.state`). Streaming a new chat left the URL at `/`. Thread `.chat-scroll` `scrollTop` 1426 survived palette Back. Focus after palette Escape lands on `BODY` on both `main` and this head, so this PR did not introduce that return-focus miss.
5. **Destructive confirm and Settings input.** Back cancelled conversation delete and account delete. After account-delete Back, bootstrap still returned the signed-in email. Settings custom instructions commit on close, including Back (`settings-dialog.tsx` `commitCustomInstructions`). The PR test asserts the PUT body.
6. **Tests and docs.** On `main`, mobile Back over Settings closed the drawer and left Settings open. Desktop Back over Settings left the page. Palette Back left the page. The new tests assert the opposite and passed on this head. UI-MOBILE-7 now matches the implemented behavior. C14 is gone.

## Issues

None that require a revision.

## Unchecked

- WebKit and real iOS or Android system Back. CI installs Chromium only. The optional WebKit project was not run here.
- Runtime Back on a production `next start` build. CI built production. Local probes used `next dev`.
- Inner Settings tab and create-dialog draft after Forward. Forward reopened the overlay. Tab and draft restore are outside the UI-MOBILE-7 assertion.

## Workspace

Review checkout `/agent/repos/agent` stayed at the PR head with a clean tree. No PR comment, push, or merge.
