---
cursor:
  subagentId: "bc-074ba451-e34c-582b-8060-26b8c193a148"
---

# Area E2 code-correctness review

Head checked: `5c0b1ca55e30f4182a557ea367b239dbdc39ea3b`
Base: `main` `cd78ab74df48df1b1e65ffd656197e56f213b3cd`
Pull request: https://github.com/zhuocun/agent/pull/528

Read-only. No repository file edited. No push, comment, or merge. Official Playwright `dialogs-e2-glass.spec.ts` was not re-run: ports 3000 and 8000 were already serving this head, and the suite sets `reuseExistingServer: false`. Runtime checks used Chromium against those servers.

PR 520 is **Draw glass answer content behind the flag** and does not touch `memory-dialog.tsx`. The Escape-after-save check below is against current `memory-dialog.tsx` on this head, not against PR 520.

## Verdict

**Revise.** Scope, guest copy, share create/copy/preview/remove, phone share focus trap, memory Escape-after-save, and flag-off E2 imports hold. Blocking: memory hides the fact list and add path while memory is off; failed share revoke and failed memory delete close the confirm; the three workarounds work on this head and still need the named shared changes.

## Files changed

Only the ten E2 own files, vs base:

- `web/src/components/chat/auth-dialog-glass.tsx`
- `web/src/components/chat/share-dialog-glass.tsx`
- `web/src/components/chat/memory-dialog-glass.tsx`
- `web/src/components/chat/template-library-dialog-glass.tsx`
- `web/src/components/chat/model-directory-dialog-glass.tsx`
- `web/src/components/chat/shortcuts-dialog-glass.tsx`
- `web/src/components/chat/activity-dialog-glass.tsx`
- `web/src/components/chat/key-caps-glass.tsx`
- `web/src/components/chat/dialogs-e2-glass.css`
- `web/tests/e2e/dialogs-e2-glass.spec.ts`

Current counterparts (`auth-dialog.tsx`, `share-dialog.tsx`, `memory-dialog.tsx`, and the other current bodies) are unchanged vs base.

## Prop comparison

**Auth.** Current `AuthDialogProps`: `open`, `onOpenChange`, `onSuccess`. Glass accepts those plus mount `current` and optional `guestSignInCopy`. Flag-off mount strips the extra prop:

```42:44:web/src/components/chat/settings-account-area.tsx
  const { guestSignInCopy: _guestSignInCopy, ...authProps } = props;
  void _guestSignInCopy;
  return <AuthDialog {...authProps} />;
```

**Share.** Current props: `open`, `onOpenChange`, `conversationId`, `conversationTitle`. Glass accepts all four and discards the title:

```137:147:web/src/components/chat/share-dialog-glass.tsx
export function ShareDialogGlass({
  current: Current,
  open,
  onOpenChange,
  conversationId,
  conversationTitle,
}: ComponentProps<typeof ShareDialog> & {
  current: ComponentType<ComponentProps<typeof ShareDialog>>;
}): JSX.Element {
  void Current;
  void conversationTitle;
```

**Memory body.** `active`, `memoryEnabled`, `onMemoryEnabledChange`, `onDirtyChange` match `MemoryBodyProps`.

**Templates body.** `active`, `onDirtyChange` match `TemplateLibraryBodyProps`.

**Shortcuts body.** Glass types against `ShortcutsBody` but does not read `editable` or `KeyCapsComponent`. Editability is inferred from handlers:

```48:61:web/src/components/chat/shortcuts-dialog-glass.tsx
export function ShortcutsBodyGlass({
  shortcuts,
  effectiveBindings,
  labelFor,
  onRebind,
  onResetAction,
  onResetAll,
}: ComponentProps<typeof ShortcutsBody>): JSX.Element {
  const { isMac } = usePlatform();
  const [capturingId, setCapturingId] = useState<ShortcutId | null>(null);
  const [error, setError] = useState<string | null>(null);
  const canEdit =
    effectiveBindings != null && onRebind != null && onResetAction != null;
```

Spec E2 asks to press a shortcut to change it, so dropping the Customize step matches the spec. `chat-thread.tsx` still passes `shortcutsEditable={false}`; current body starts read-only until Customize.

**Activity body.** `active`, `onSwitchRoute` match.

**Models body.** `active` matches.

**Key caps.** `shortcut`, `variant`, `className` match. `variant="row"` does not add the current `+` separators.

## Guest copy and deleted-chats warning

Held.

`chat-thread.tsx` passes the exact guest line when search or Deep Research is blocked for a guest:

```5942:5946:web/src/components/chat/chat-thread.tsx
        guestSignInCopy={
          guestSearchBlocked || guestDeepResearchBlocked
            ? "Sign in to use Web Search and Deep Research."
            : null
        }
```

Glass renders that prop and the deleted-chats line on Sign In when the guest has chats:

```199:202:web/src/components/chat/auth-dialog-glass.tsx
          {guestSignInCopy ? (
            <p className="e2-lead" data-testid="guest-sign-in-copy">
              {guestSignInCopy}
            </p>
          ) : null}
```

```281:285:web/src/components/chat/auth-dialog-glass.tsx
            {isSignIn && guestHasChats ? (
              <p className="e2-foot" data-testid="guest-chats-deleted">
                {GUEST_CHATS_LINE}
              </p>
            ) : null}
```

Chromium: Account menu Sign in with no chats showed `Sign in to use Web Search and Deep Research.` and `guest-chats-deleted` count 0. After minting a conversation, the deleted-chats line was the spec sentence. Title was Account. Create Account hid the deleted-chats line.

## Share create / copy / preview / remove

Create, copy, wide preview, phone preview, and remove confirmation work.

- Wide: Create Link, Copy Link showed Copied, Preview Shared Page opened `/share/<token>` in a new tab, Remove Link opened ConfirmGlass with stamped `share-revoke-cancel` / `share-revoke-confirm`.
- Phone: sheet titled Share Chat; after create, Preview Shared Page opened an in-sheet iframe `src=/share/<token>` with heading Shared Page and a Back control named Share Chat.
- Remove asks first. Spec ids are present after the stamp workaround.

Failed revoke does not keep the confirm open. See bugs.

## Focus trap, Escape top layer, return focus

**Auth.** Previous Chromium pass: Tab cycled Sign In / Email / Password / Show entered text / Sign In / Close. Escape closed a clean dialog and returned focus to Account menu. Dirty Escape opened Discard Changes; confirm z 45 over the Account dialog; second Escape closed only the confirm and kept the typed email. Discard then close returned focus to `Guest, Free, Account menu`.

**Phone share.** After create, tabbables were Make sheet smaller, Close, Public share link, Copy Link, Preview Shared Page, share-remove-link. Ten Tabs stayed inside the dialog and wrapped.

**Wide share.** Popover is non-modal (`PopoverGlass` sets `modal={asSheet}`). Tab left the popover: Skip to message, Collapse sidebar, New chat, Search conversations. Escape closed share and returned focus to Share chat.

**Memory delete confirm.** Escape closed only the confirm. Settings stayed open. Focus returned to `memory-delete-button`. Confirm z-index 60 over Settings z-index 50; `elementFromPoint` hit `confirm-content`.

**Memory dirty Escape.** Discard Changes opened. Settings heading remained in the DOM and was `aria-hidden`. Keep Editing was present.

**Phone preview Escape.** One Escape closed both Shared Page and Share Chat and returned focus to Chat menu. Preview is the same DialogGlass, not a nested overlay, so this is sheet-close rather than a missed top layer. Back still returns to Share Chat.

## Workaround verdicts

### (a) Share self-positions because `PopoverGlassContent` has no anchor

Works on this head. Wide share popover opacity was 1 and sat by Share chat. **Needs a shared change before this workaround can be deleted.**

Exact shared change: add an `anchor` (or equivalent trigger ref) to `PopoverGlass` / `PopoverGlassContent`, pass the Share chat button, and let Base UI position the popup. Then delete `placeWideSharePopover`, `shareAnchor`, `sharePopover`, and the rAF loop in `share-dialog-glass.tsx`.

Current workaround:

```94:126:web/src/components/chat/share-dialog-glass.tsx
// PopoverGlassContent has no anchor prop. Without a trigger, Base UI leaves
// the positioner at opacity 0 and at the viewport corner. Place the open
// share popover by the Share chat button until the shared primitive can
// take an anchor.
function placeWideSharePopover(): void {
  ...
  positioner.style.opacity = "1";
  positioner.style.position = "fixed";
  positioner.style.inset = `${Math.round(top)}px auto auto ${Math.round(left)}px`;
  positioner.style.transform = "none";
}
```

`PopoverGlassContent` has `title` and `width` only. Wide content has no Tab trap.

Safe to ship the workaround on this head for placement. It is not a substitute for the shared anchor.

### (b) E2 CSS raises `--z-menu` to 60

Works on this head while Memory or Templates is mounted. Memory confirm z 60, Settings z 50, confirm on top. Template confirm same. **Needs a shared change** so nested confirms do not depend on a page-level token override.

Exact shared change, either:

1. Raise `ConfirmGlass` positioner z-index above current Settings `z-50` (for example `--z-full` 50 is not enough; Settings content is `z-50`, so ConfirmGlass needs a value above 50), or
2. Host Settings in `DialogGlass` at `--z-sheet` 31 so default `--z-menu` 45 already stacks above it.

Then delete the `:has(memory/template mount) { --z-menu: 60 }` rule in `dialogs-e2-glass.css`.

```1:6:web/src/components/chat/dialogs-e2-glass.css
/* Current Settings still uses z-50. ConfirmGlass sits at --z-menu (45), so a
   nested confirm paints behind that dialog. Raise the token while these
   bodies are on screen. */
:root[data-glass]:has([data-glass-mount="memory-dialog-glass"]),
:root[data-glass]:has([data-glass-mount="template-library-dialog-glass"]) {
  --z-menu: 60;
}
```

Safe to ship the CSS raise on this head. It lifts every `--z-menu` overlay while those bodies are mounted, including unrelated menus.

### (c) ConfirmGlass test-ids stamped after open

Works on this head. Memory, template, and share confirm ids appeared after open. Stamp gives up after 30 animation frames. **Needs a shared change.**

Exact shared change: add `cancelTestId` and `actionTestId` (or `data-testid` props) on `ConfirmGlassContent`, and put those ids on the Cancel and action buttons. Then delete the rAF stamp effects in `share-dialog-glass.tsx`, `memory-dialog-glass.tsx`, and `template-library-dialog-glass.tsx`.

```188:199:web/src/components/ui/confirm-glass.tsx
  const actionButton = (
    <button
      ref={actionRef}
      type="button"
      className={cn("g-btn g-conf-btn", safe ? "pri" : "des")}
      onClick={() => {
        close();
        onConfirm?.();
      }}
    >
      {action}
    </button>
  );
```

Safe to ship the stamp on this head for the current ids. Tests that click `share-revoke-confirm` / `memory-delete-confirm` depend on it.

## Memory Escape-after-save

Glass does **not** have the leftover-dirty Discard Changes bug.

Glass dirty is true only off the list page:

```56:60:web/src/components/chat/memory-dialog-glass.tsx
  useEffect(() => {
    const dirty =
      page.kind !== "list" &&
      draft.trim() !== (page.kind === "edit" ? page.fact.content : "");
    onDirtyChange?.(dirty);
  }, [draft, onDirtyChange, page]);
```

Successful save calls `goList()`, which sets `page.kind` to `"list"`. Chromium: after add-save, Escape closed Settings with Discard Changes count 0. After edit-save, same. Dirty edit then Escape opened Discard Changes.

Current `memory-dialog.tsx` on this head clears the add draft after save and clears the editor after edit-save, so the same Escape-after-save path is already clean there. PR 520 is unrelated.

## Bugs

**B1 [Major] Memory hides facts and add while memory is off** — `web/src/components/chat/memory-dialog-glass.tsx:245-254`, `286-311`

Trigger: open Memory with Use Memory off, including after facts already exist.

Contract: current `MemoryBody` always shows the add field, Add fact, and the fact list. Spec E2: list plus add/edit page.

Consequence: Chromium with memory off showed only the switch and helper copy. `memory-add-button`, `memory-add-input`, and `memory-fact` counts were 0. After saving a fact and turning memory off, the list disappeared.

```245:254:web/src/components/chat/memory-dialog-glass.tsx
      {memoryEnabled ? (
        <div className="e2-toolbar">
          <ButtonGlass
            type="button"
            onClick={openNew}
            data-testid="memory-add-button"
          >
            Add a fact
          </ButtonGlass>
        </div>
      ) : null}
```

Fix: keep the list and Add a fact available while memory is off, matching current.

**B2 [Major] Failed share revoke closes the confirm** — `web/src/components/ui/confirm-glass.tsx:193-196`, `web/src/components/chat/share-dialog-glass.tsx:274-304`

Trigger: create a link, Remove Link, confirm, DELETE `/api/conversations/:id/share` returns 500.

Contract: current share keeps the confirm open and shows the error there.

Consequence: Chromium: confirm count 0, public link still present, alert `HTTP 500 with unexpected body shape.` Retry needs Remove Link again.

Fix: keep ConfirmGlass open until revoke succeeds, or reopen it from `handleRevoke` on failure. Shared ConfirmGlass currently closes before `onConfirm`.

**B3 [Major] Failed memory delete closes the confirm** — `web/src/components/chat/memory-dialog-glass.tsx:157-171`, same ConfirmGlass close-before-callback

Trigger: edit a fact, Delete Fact, confirm, DELETE `/api/account/memory/:id` returns 500.

Consequence: confirm count 0, still on the edit page, alert `Couldn't delete that fact. Please try again.`

Current keeps the confirm open with the error.

**B4 [Major] Wide share does not trap Tab** — `web/src/components/ui/popover-glass.tsx:100`, `web/src/components/chat/share-dialog-glass.tsx:446-450`

Trigger: 1440 px, open Share chat, press Tab.

Contract: current share is a modal dialog. Review brief: keyboard, focus order and return.

Consequence: Tab left the popover into the page. Spec asks for a popover, which is often non-modal; current function still trapped focus.

**B5 [Minor] Share drops the conversation title** — `share-dialog-glass.tsx:147`

Current description: `Create a public link to "${conversationTitle}".` Glass voids the prop and never shows the title.

**B6 [Minor] Empty model directory copy is missing** — `model-directory-dialog-glass.tsx:114-206`

Current: `No provider routes are configured.` Glass maps `entries` and, when empty, shows only `Prices are per million tokens.` Live directory had 6 providers, so this path was read, not runtime-hit.

**B7 [Minor] Memory empty copy names a plus button that is not on the page** — `memory-dialog-glass.tsx:291`

`Add a fact with the plus button.` The control is `Add a fact`.

**B8 [Minor] `KeyCapsGlass` ignores `variant="row"` separators** — `key-caps-glass.tsx:21-43`

Both branches render the same caps with no `+`. Current row variant inserts `+`.

## Lost functions

- Memory add/list/edit/delete while memory is off (B1).
- Failed revoke/delete confirm stays open with the error (B2, B3).
- Wide share modal focus trap (B4).
- Share conversation title in the description (B5).
- Empty model-directory sentence (B6).
- Current memory delete confirm names the fact; glass says `Delete this fact?` without the fact text. Spec asks delete to ask first; naming is current behaviour.
- Current share revoke error stays in the confirm; glass puts `revokeError` on the share body after the confirm has already closed.

Not lost: guest copy, deleted-chats line, Account title, password-manager fields, share create/copy/preview/remove ids, memory/template list+page, shortcut rebind/reset ids, activity `activity-switch-route` / `activity-load-more`, model `data-policy` / `policy-unavailable` / `directory-tier-price`.

## Tests

`dialogs-e2-glass.spec.ts` has 8 tests. They drive real glass mounts and would fail if those mounts or ids were missing.

Gaps:

- Share test never clicks Preview Shared Page, on wide or phone.
- Phone share test only checks the sheet and Create Link.
- No Escape, focus trap, or return-focus assertions.
- No memory-off list/add assertion, so B1 would not fail the suite.
- No failed revoke or failed delete.
- No Escape-after-save Discard Changes assertion.
- Guest copy test opens Account menu Sign in, which matches the mount passing `guestSignInCopy` for any guest with tools blocked.
- Share test depends on the stamp workaround and the self-position workaround (`opacity` 1 and popover aligned to Share chat). Those assertions fail without the workarounds.
- Memory delete test depends on the stamp and on `--z-menu: 60` for the confirm to be clickable.

PR body claims Chromium and WebKit 8 passed. This review did not re-run that suite.

Tests look deterministic: they mint conversations through the API, wait for mounts, and do not use fixed sleeps except the suite's normal Playwright waits. Clipboard Copied is Chromium-only.

## Flag-off

E2 glass modules are imported only from:

- `glass-areas-glass.ts` dynamic `auth-dialog-glass` and `share-dialog-glass`
- `settings-dialog-glass.tsx` static nested bodies
- the E2 glass files themselves (`dialogs-e2-glass.css`, `key-caps-glass.tsx`)

`chat-thread.tsx` loads `thread-behaviour-glass` only when `useGlassAttr()` is true. Flag-off first-load HTML at `http://localhost:3000/` contained no `auth-dialog-glass`, `share-dialog-glass`, `memory-dialog-glass`, `dialogs-e2-glass`, or `key-caps-glass`. Flag-off mount still renders current `AuthDialog` / `ShareDialog`.

Dev first-load HTML did include `not-found-glass`, which is area G, not E2.

## Checks run

- `git diff --name-only` vs base: 10 E2 files
- Source compare of each glass file with its current component
- Chromium probes on existing `:3000` / `:8000` for guest copy, share create/copy/preview/remove, failed revoke, phone preview and Tab trap, wide Tab, memory off/on, Escape-after-save, dirty Escape, delete confirm z and Escape, failed delete, Back discard, templates Escape-after-save and delete confirm z, shortcuts, activity, models
- Flag-off HTML script list
- GitHub PR 520 and PR 528 metadata

Not run: official `pnpm test:e2e` for `dialogs-e2-glass.spec.ts`; WebKit; production bundle measurement.
