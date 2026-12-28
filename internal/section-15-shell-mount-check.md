---
cursor:
  subagentId: "bc-4b938c1e-0a7a-5d7b-9afe-6e26f6dc9113"
---

# Section 15 check of shell and mount work

Spec sha256 `6948e24431fdf3d8b2f4e2362fedf1b974578af47e6264c1708abb97eb359843`. Prototype sha256 `cbf33157e27000b33a2bb30e27a62081634573157d6e0981a89c7114cdb7e34e`. Both match the hashes given for this check.

Accepted shell core: `cursor/glass-shell-notices-9113` at `ec7ab85b46856d463b976116658efca952391e10`. Not edited for this check.

## Accepted core versus section 15

Section 15 does not require a change to the fade, forced colours, notices, or toast in `ec7ab85b`.

One landmark question needs a decision before the accepted core is edited:

- Section 15 A says the landmark is `Conversation history` on both layouts.
- Section 15 also says landmarks keep today's names.
- The sidebar already exposes `nav` named `Conversation history`.
- The accepted shell wraps that list in `aside` named `Chats`, on the wide list, the floating list, and the phone list dialog.

That `Chats` name is on `ec7ab85b`. It was left unchanged.

The accepted header names the icon-only list button `Open sidebar`. Section 15 says an icon-only control keeps today's name. The prototype markup says `Show sidebar`. Section 15 wins for accessible names, so `Open sidebar` on the accepted core matches the spec.

## Items that touch this worker

Finished research opens the details panel at every width from 768 up. `useLayout` already places the details panel as floating under 908 and docked from 908. The accepted shell records `detailsOpen` so the list can step aside, and it does not draw the panel. Uncommitted integration work starts drawing the docked, floating, and sheet places. On the phone, section 15 says finished research expands in the card. Sources on the phone stay a sheet, from section 1. Area D decides when `detailsOpen` is set.

Share is a sheet on the phone and a popover on wide. The mount loads `ShareDialogGlass` with the current props. That glass file still renders the current dialog. Area E2 draws the sheet and the popover. The wide header already has the `Share chat` button the popover sits by.

Compare swaps the two models and keeps the answers until the next send. `handleSelectCompareTier` already swaps when the chosen model is the other column. It also calls `resetCompareTurn()`, which clears the answers. Section 15 says the answers stay until the next send. That change belongs in `chat-thread.tsx`, behind the flag. The accepted header has no slot for the model buttons. Section 15 F says those buttons are F's component in a slot the header provides.

Tools sit in the composer's plus menu. The current picker still owns `web-search-toggle`, `json-mode-toggle`, and `deep-research-toggle`. Area C moves them. The thread still has to pass tool state and reset the tools after a send.

Public pages have four new loading and failure states. The share, status, and not-found routes already mount the glass seams. The thin glass files still render the current views, which use a spinner and the current error copy. Area G draws the new states.

Shared answers keep their steps, sources, and working citations. The current public view still mounts `AgenticAssistantParts` and reads sources from the answer parts. The glass file still renders that view, so those parts stay until area G replaces the view.

## Uncommitted work that section 15 rejects

The uncommitted integration tree renames the icon-only list button to `Show sidebar` and points the phone list test at that name. Section 15 keeps `Open sidebar`. That rename should be put back. The accepted core was not changed.

## Other section 15 items for the foundation, outside this check's six

- Answer fields want a 3 px accent outline at offset 0 whenever focused. `.g-field:focus-visible` currently sets `outline: none`, and the 3 px outline appears only under Increase Contrast, at offset 2.
- Dark card fill `#1a1b1f` is a token for area D's cards.
