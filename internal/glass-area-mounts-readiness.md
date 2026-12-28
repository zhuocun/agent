---
cursor:
  subagentId: "bc-19114282-de45-5e39-a848-5603df31cc1f"
---

# Area mounts readiness: `b884882`

**Verdict: not ready for all ten.** Nine areas can start from PR 515 at `b8848824eaa4ffbc51c799325ced38b13e459846`. C1 cannot start until the thread owner passes a real usual-cost median.

Read-only check. Local `http://localhost:3000/?glass=1`. Chromium and WebKit. Fake provider. Production `?glass=1` was not used. Throwaway visible changes were reverted. Working tree is clean at this head. Nothing was pushed.

Worker notes: `internal/area-prep-notes.md`.

## Per area

| Area | Verdict | Why |
| --- | --- | --- |
| A | ready | Sidebar and palette mounts are live. `listLoading` is true while bootstrap is held, then false. |
| B1 | ready | Message list, question and actions mounts are live. Pin props carry a real policy and question id. The scroller remount is B1's own file. |
| B2 | ready | Answer mount is live after a send. Nested B2 files stay on that path. |
| C1 | not ready | The live skin path works. `usualCostUsd` is still `null`. C1 does not receive loaded chats, so C1 cannot compute the median. |
| C2 | ready | Welcome and picker mounts are live. Temporary props and tier prices are real. |
| D | ready | Research mount is live. Sources went from 0 to 3. Stop is a function. A research plan passed live workers and run cost. |
| E1 | ready | Settings mount is live. Current settings props are present. |
| E2 | ready | Auth mount is live. Guest copy is `Sign in to use Web Search and Deep Research.` |
| F | ready | Compare mount is live. `layout` is `single`. Exit and model-select callbacks are functions. |
| G | ready | Not-found, status and shared-chat mounts are live. |

## What closed since `ed3ae0d`

- C1 can change the live composer from `composer-glass.tsx`. `ComposerArea` still keeps one live `Composer`. `composerGlassSkin` is the live skin. A throwaway skin raised the live field from 44 px to 120 px. One textarea stayed mounted. Flag off kept the field at 44 px.
- `tiers` now reach `ComposerGlass`, with Fast prices on this fake provider.
- The glass files load through `publishGlassAreas` after the flag is on.

## Live visible changes

Each area's glass file received a throwaway visible change. Chromium and WebKit both showed it with `?glass=1`.

| Area | Change | Result |
| --- | --- | --- |
| A | `A-LIVE` in `sidebar-glass.tsx` | visible, 280×40 |
| B1 | `B1-LIVE` in `message-list-glass.tsx` | visible after send, 644×40 |
| B2 | `B2-LIVE` in `assistant-message-glass.tsx` | visible after send, 612×39 |
| C1 | skin field 120 px and `C1-LIVE` in `composer-glass.tsx` | live field 120 px, one textarea |
| C2 | `C2-LIVE` in `welcome-screen-glass.tsx` | visible, 644×40 |
| D | `D-LIVE` in `research-area-glass.tsx` | visible in details, 340×40. Sources text went from 0 to 3 |
| E1 | `E1-LIVE` in `settings-dialog-glass.tsx` | visible after Settings opened |
| E2 | `E2-LIVE` in `auth-dialog-glass.tsx` | visible after Sign in opened. Copy was the guest line |
| F | `F-LIVE` in `compare-view-glass.tsx` | visible after Compare opened. Text showed `layout=single` and both callbacks |
| G | `G-LIVE`, `G-STATUS-LIVE`, `G-SHARE-LIVE` | visible on not found, `/status`, and a created share link |

Flag off showed none of those changes and no `data-glass-mount` node.

## Props with real data

- A: `listLoading` true, then false. A failed bootstrap still replaces the shell with "Can't reach the server". The list unmounts.
- B1: `scrollPolicy: "pin-question"` and a real `pinnedQuestionId` after send.
- C1: guest `composerSearch.kind` is `guest`. Signed-in kind is `on`. `resetToolsAfterSend` is true. `tiers` has four entries with prices. `usualCostUsd` is `null`.
- C2: `temporary: false` and a real `onTurnOffTemporary`. Picker tiers match the composer tiers.
- D: `sources` 0 then 3. `onStopResearch` is a function. Plan state passed a running planner and `liveRunCost.subtotalUsd`.
- E2: `guestSignInCopy` is the guest sign-in sentence.
- F: `layout: "single"`, `onExit` and `onSelectTier` are functions.
- Loaded assistant messages carried `attribution.costUsd` `0.000074`. The thread does not turn those costs into `usualCostUsd`.

## Shared files

No two ready areas need the same file. Each area can put styles in its own glass files. Shared stub CSS files, mounts, seams, `chat-thread.tsx` and foundation files stay closed.

C1 still needs a thread-owner change for the median. That request is open. It is not a file C1 can edit.

`tier-picker-glass.tsx` belongs to C2. E1's settings glass file already imports it. E1 must not edit it.

## First load

Independent production build of this head, flag off:

- 21 scripts
- 386215 bytes gzip, printed 377.2 KB
- limit 378 KB, which is 387072 bytes
- CSS 26821 bytes gzip
- flag-off HTML and scripts contained no area glass chunk
- flag on then loaded glass chunks
- flag off after load still requested no area glass chunk

The author's printed figure was 377.9 KB. Both figures sit under 378 KB.

## Parked branches

Reuse only that area's own glass files from the hold copies listed in `internal/area-prep-notes.md`. Do not continue those branches. Do not copy the foundation files those branches also changed. G has no parked commits.
