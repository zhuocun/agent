---
cursor:
  subagentId: "bc-70e47e4c-2e30-572f-9ef9-f4ebd030e8e9"
---

# E2 review fixes and shared holds

Local head: `d8d278b6f9176ef88fed58f824158adb7ccd558a` on `cursor/glass-e2-dialogs-e8e9`. Not pushed. PR 528 still points at `5c0b1ca55e30f4182a557ea367b239dbdc39ea3b`. PR 519 is still open. `main` is still `cd78ab74df48df1b1e65ffd656197e56f213b3cd`. `web/tests/e2e/compare-web-search.spec.ts` was not edited.

## Finding 2

The shared PopoverGlass anchor and wide Tab trap are not required to close finding 2. `share-dialog-glass.tsx` traps Tab inside the wide Share popover. The local trap stays.

## Finding 4

`SettingsAccountAuth` now keeps the current `AuthDialog` if Sign in opened before the auth-dialog chunk published. It mounts `AuthDialogGlass` only when Sign in opens after the chunk is already published, or on the next open after the current dialog closes. Email and password are not passed through the mount.

The Chromium and WebKit check holds the `auth-dialog-glass` chunk, types `late@example.com`, releases the chunk, and asserts the email is still there on the current Sign in dialog.

## Local results

- Chromium `dialogs-e2-glass.spec.ts`: 15 passed
- WebKit `dialogs-e2-glass.spec.ts`: 15 passed
- `pnpm lint`: 0 errors, existing composer warning
- `pnpm build && pnpm check:bundle`: JS 379.4 KB gzip, 21 scripts, CSS 26.2 KB gzip

Waiting for PR 519 on main before merging main and pushing.
