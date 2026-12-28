---
cursor:
  subagentId: "bc-629234e9-2153-5ed6-a880-1a10ae3cbc10"
---

# PR 481 review: RTL icons and phone caption type

Verdict: **accept** on follow-up head `5e22bf43d66739dea33a51857713087c862dd3a9`

First-round verdict on `d0c4cbdbf2be8e0e5186f6f9332d2be893db2644`: **revise**

Head reviewed: `d0c4cbdbf2be8e0e5186f6f9332d2be893db2644`  
Follow-up head: `5e22bf43d66739dea33a51857713087c862dd3a9`  
Base: `98b7485ab7b348bec9fcf13b7810e99884ae4461`  
PR: https://github.com/zhuocun/agent/pull/481  
Branch: `cursor/c29-c65-ui-standards-2a12`

The pull request mirrors several back, disclosure, and panel chevrons, drops `font-heading` from `CardTitle`, and raises composer chips and the attachment notice to the 13 px phone caption step. C29 and C65 are not closed. Three directional icons still point the left-to-right way under `?rtl=1`. The dictate hint still renders at 11 px on phone widths. The type bump also wraps the attachment notice onto two lines at 390 px.

Scope: independent leaf review of the assigned C29 and C65 checks. No code change, no GitHub comment, no merge. Read `/agent/repos/agent/AGENTS.md`, `/agent/repos/agent/.claude/skills/frontend-cr/SKILL.md`, UI-LAYOUT-8, UI-TYPE-2, UI-TYPE-4, C29 and C65 in `/agent/repos/agent/docs/design/UI_STANDARDS.md`, and order 1 of `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/plans/web-redesign.plan.md`.

Findings: 5

## F1 [Minor] Follow-up chips keep a right-pointing corner arrow in RTL

- File: `/tmp/pr481-head/web/src/components/chat/follow-up-chips.tsx:89`
- Trigger: open `/?rtl=1`, send a finished answer, read the follow-up chips.
- Contract: UI-LAYOUT-8 `[must]` requires icons that point along the reading direction to mirror. C29 is the known failure of that clause. The pull request removes C29 from section 15.
- Consequence: under RTL the chips still show `CornerDownRight` pointing right, the same direction as LTR.
- Evidence: computed `transform` is `none` and `scaleX` is `1` at 390 px in light and dark. Screenshots: `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/media/rtl-small-text-review/rtl-390-light-followup.png`, `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/media/rtl-small-text-review/rtl-390-dark-followup.png`, `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/media/rtl-small-text-review/ltr-390-light-followup.png`, `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/media/rtl-small-text-review/rtl-1280-light-thread.png`.
- Fix: add `rtl-flip` to that `CornerDownRight`.
- Verify: under `?rtl=1`, assert the follow-up chip icon host has a negative horizontal scale.

This miss was already present on the base. The pull request claims C29 is closed and does not cover this icon.

## F2 [Minor] Command-palette Toggle sidebar still uses an unmirrored PanelLeft

- File: `/tmp/pr481-head/web/src/components/chat/chat-thread.tsx:272`, rendered at `/tmp/pr481-head/web/src/components/chat/command-palette.tsx:905-908`
- Trigger: open the command palette under `?rtl=1` at 390 px or 1280 px.
- Contract: UI-LAYOUT-8 scope says to mirror panel icons. The pull request mirrors `PanelLeftClose` and leaves `PanelLeft` alone.
- Consequence: the Toggle sidebar row still shows a left-pane icon while the desktop RTL sidebar sits on the right.
- Evidence: computed `transform` is `none` and `scaleX` is `1`. Screenshots: `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/media/rtl-small-text-review/rtl-1280-light-palette.png`, `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/media/rtl-small-text-review/rtl-390-light-palette.png`, `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/media/rtl-small-text-review/rtl-1280-light-shell.png`.
- Fix: mirror that `PanelLeft` the same way as `PanelLeftClose`.
- Verify: under `?rtl=1`, assert the Toggle sidebar icon host has a negative horizontal scale.

This miss was already present on the base.

## F3 [Minor] Sign-in arrow still points right in RTL

- File: `/tmp/pr481-head/web/src/components/chat/sidebar.tsx:2395`
- Trigger: open the account menu under `?rtl=1` as a guest.
- Contract: UI-LAYOUT-8 requires icons that point along the reading direction to mirror. `LogIn` is a horizontal arrow into a door.
- Consequence: Sign in still shows a right-pointing arrow in RTL.
- Evidence: computed `transform` is `none` and `scaleX` is `1`. Screenshot: `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/media/rtl-small-text-review/rtl-390-light-account-menu.png`. The same menu correctly mirrors the Collections chevron.
- Fix: add `rtl-flip` to `LogIn`. Apply the same class to the signed-in `LogOut` icons at `/tmp/pr481-head/web/src/components/chat/sidebar.tsx:2437` and `/tmp/pr481-head/web/src/components/chat/settings-dialog.tsx:1258` if those arrows are treated as the same directional pair.
- Verify: under `?rtl=1`, assert the Sign in icon host has a negative horizontal scale.

This miss was already present on the base. `LogOut` was not opened in a signed-in session.

## F4 [Minor] Dictate hint stays 11 px on phone widths

- File: `/tmp/pr481-head/web/src/components/chat/composer.tsx:1038`
- Trigger: at 320 px or 390 px, in light or dark, open composer more-actions and read the Dictate hint.
- Contract: UI-TYPE-4 `[must]` sets captions and eyebrows at ≥ 13 px on a mobile viewport. C65 records that some composer hints have no mobile type step. Order 1 asks to fix C65. The pull request removes C65 from section 15.
- Consequence: "Voice is processed on your device by your browser" still computes at 11 px (`text-2xs`) on phones. At 320 px the hint wraps onto two lines.
- Evidence: probes at 320 and 390, light and dark, report `fontSize: 11`. The same 11 px remains on the base at 390 px. Screenshots: `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/media/rtl-small-text-review/head-320-light-more-actions-settled.png`, `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/media/rtl-small-text-review/head-390-light-more-actions-settled.png`, `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/media/rtl-small-text-review/head-390-dark-more-actions-settled.png`, `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/media/rtl-small-text-review/base-390-light-more-actions-settled.png`.
- Fix: give that hint the `ui-caption` step, or keep C65 open until every phone composer hint clears 13 px.
- Verify: at 390×844 with touch, assert the dictate hint computed `font-size` is at least 13 px.

This miss was already present on the base. The pull request raises chips and the notice, then deletes C65.

## F5 [Minor] Attachment notice wraps at 390 px after the type bump

- File: `/tmp/pr481-head/web/src/components/chat/composer.tsx` notice node, class now `ui-caption` (head notice probe). Base used `text-xs` at `/tmp/pr481-base/web/src/components/chat/composer.tsx:1223`.
- Trigger: at 390 px, attach an image on Smart, switch to Fast, read "Images aren't supported by this model and were removed."
- Contract: the assigned check asks for no new clipping, wrapping, or layout shift at 320, 390, and 768 px in light and dark.
- Consequence: at 390 px the notice now wraps to two lines. Height is 51 px. On the base the same sentence stayed one line at 12 px, height 28 px. At 320 px both trees wrap. At 768 px the head notice stays one line at 12 px.
- Evidence: `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/media/rtl-small-text-review/390-light-notice.png`, `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/media/rtl-small-text-review/390-dark-notice.png`, `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/media/rtl-small-text-review/base-390-light-notice.png`, `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/media/rtl-small-text-review/320-light-notice.png`, `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/media/rtl-small-text-review/base-320-light-notice.png`, `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/media/rtl-small-text-review/768-light-notice-clean.png`. Page `overflowX` stayed false at 320, 390, and 768 in light and dark.
- Fix: keep the 13 px phone step and give the notice enough width, or accept the wrap and record it.
- Verify: at 390 px, compare notice height with the base one-line height if a one-line notice is required.

This wrap is introduced by the type bump.

## What the pull request did get right

- Settings back `ChevronLeft`, settings list `ChevronRight`, collections and archived disclosure chevrons, palette back, welcome `ArrowRight`, Continue `ArrowRight` in source, and `PanelLeftClose` carry `rtl-flip`. Screenshots show Settings back pointing right and list chevrons pointing left under RTL: `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/media/rtl-small-text-review/rtl-390-light-settings-back.png`, `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/media/rtl-small-text-review/rtl-390-light-settings-list.png`.
- Send `ArrowUp` stays unflipped. Jump-to-latest `ArrowDown` stays unflipped. Welcome CTA arrow points left under RTL: `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/media/rtl-small-text-review/rtl-390-light-welcome-cta.png`.
- No double-mirrored icon was found. Rotating disclosure chevrons wrap in an `rtl-flip` span so the open rotation stays.
- `ChevronDown` with `rtl-flip` is horizontally symmetric, so the mirror does not change the drawn glyph.
- `CardTitle` no longer uses `font-heading`. The remaining component hit is the welcome greeting.
- Composer chips and the attachment notice compute at 13 px at 320 and 390, and 12 px at 768. Chip screenshots: `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/media/rtl-small-text-review/320-light-chip.png`, `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/media/rtl-small-text-review/320-dark-chip.png`, `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/media/rtl-small-text-review/390-dark-chip.png`. The long filename still truncates.

## Checks 3 and 4

New tests in `/tmp/pr481-head/web/tests/e2e/low-ui-standards.spec.ts`:

- Head `d0c4cbd`: 4 passed. RTL mirror, LTR unflipped, welcome-only `font-heading`, chip and notice ≥ 13 px.
- Base `98b7485` with the head spec copied in: 3 failed, 1 passed. Failures quoted:
  - C29: `Expected: < 0` / `Received: 1`
  - C65 serif: received hits `["chat/welcome-screen.tsx", "ui/card.tsx"]`
  - C65 caption: `Expected: >= 13` / `Received: 12`
  - LTR unflipped passed on the base, as expected.

Citation-width failures on the base, matching the author report:

- `citation markers meet the 24 px pointer floor`: `Expected: >= 24` / `Received: 23.6875`
- `disclosure toggles, citations and rail affordances reach 44 px`: `Expected: >= 44` / `Received: 41.6875`
- `citation markers reach 44 px wide within the line box on a phone`: `Expected: >= 44` / `Received: 43.765625`
- adjacent citation markers: passed

Main CI on `98b7485ab7b348bec9fcf13b7810e99884ae4461`: `api`, `web-e2e`, `web-coverage`, and `deploy-api` all `success`.

## Uncertain

- Whether `LogIn` and `LogOut` fall inside UI-LAYOUT-8 scope. The assertion covers icons that point along the reading direction. The scope sentence names chevrons and panel icons. Owner: UI standards.
- Whether the 390 px notice wrap is an accepted cost of the 13 px step. The assigned check asked for no new wrapping. Owner: the pull request author.

## Stories

None given. Assigned checks: C29 violated by F1, F2, F3. C65 violated by F4. Phone layout check violated by F5.

## Pre-existing

- `/tmp/pr481-base/web/tests/e2e/touch-targets.spec.ts` citation widths 23.6875 / 41.6875 / 43.765625 px fail locally on the base while main CI is green.
- Phone RTL drawer still opens from the left. That layout was not part of this pull request.
- Dictate hint 11 px and the three unmirrored icons above also exist on the base. They stay findings because this pull request claims C29 and C65 closed.

## Test gaps / suggestions

- The new C29 test does not assert follow-up `CornerDownRight`, palette `PanelLeft`, or `LogIn`.
- The new C65 test does not assert the dictate hint.
- Continue `ArrowRight` has `rtl-flip` in source. The fake provider did not offer Continue, so the mirrored glyph was not seen.

## Could not check

- Full `pnpm test:e2e` and the coverage gate. Review servers held ports 3000 and 8000. Targeted Playwright runs used those servers.
- Pull request `web-e2e` and `web-coverage` were still `in_progress` at the last poll. `api` had succeeded.
- WebKit and Safari.
- Signed-in `LogOut` glyphs.
- Continue menu item in a stopped turn.
- Share icon in the header more menu.

## Checks

- Worktrees: `/tmp/pr481-head` at `d0c4cbdbf2be8e0e5186f6f9332d2be893db2644`, `/tmp/pr481-base` at `98b7485ab7b348bec9fcf13b7810e99884ae4461`.
- Fake-provider Chromium screenshots and probes at 320, 390, and 768 px, light and dark, plus RTL at 390 and 1280.
- Targeted Playwright against those servers, as quoted above.
- Original checkout `/agent/repos/agent` stayed on `main` at `98b7485ab7b348bec9fcf13b7810e99884ae4461`.

## Workspace

Review worktrees and servers only. No product-code edit. No GitHub comment. No merge.

Media folder: `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/media/rtl-small-text-review/`

---

# Follow-up review since `d0c4cbd`

Verdict: **accept**

Follow-up head: `5e22bf43d66739dea33a51857713087c862dd3a9`  
Previous reviewed head: `d0c4cbdbf2be8e0e5186f6f9332d2be893db2644`  
Delta: one commit, `5e22bf4 Mirror the remaining RTL arrows and raise the dictate hint`. Six files: `command-palette.tsx`, `composer.tsx`, `follow-up-chips.tsx`, `settings-dialog.tsx`, `sidebar.tsx`, `low-ui-standards.spec.ts`.

CI on `5e22bf43d66739dea33a51857713087c862dd3a9`: `changes`, `api`, `web-e2e`, and `web-coverage` succeeded. `deploy-api` was skipped.

Scope: independent leaf review of the change since `d0c4cbd`. No code change, no GitHub comment, no merge. F5 stays declined: the notice may wrap if nothing clips or overlaps at 320 and 390 px.

Findings: 0

## F1 fixed: follow-up `CornerDownRight` mirrors in RTL

- Source: `/tmp/pr481-head2/web/src/components/chat/follow-up-chips.tsx:89` now has `rtl-flip`.
- Probe at 390 px under `?rtl=1`: class `lucide lucide-corner-down-right rtl-flip size-3 shrink-0`, transform `matrix(-1, 0, 0, 1, 0, 0)`, `scaleX` `-1`, in light and dark.
- LTR at 390 px: transform `none`, `scaleX` `1`.
- Screenshots: `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/media/rtl-small-text-review/followup-5e22bf4/rtl-390-light-followup.png`, `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/media/rtl-small-text-review/followup-5e22bf4/rtl-390-dark-followup.png`, `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/media/rtl-small-text-review/followup-5e22bf4/ltr-390-light-followup.png`.

## F2 fixed: palette Toggle sidebar `PanelLeft` mirrors in RTL

- Source: `/tmp/pr481-head2/web/src/components/chat/command-palette.tsx:907-911` applies `rtl-flip` when `item.action.id === "toggle-sidebar"`. `chat-thread.tsx:272` still defines the icon.
- Probe under `?rtl=1`: `scaleX` `-1` at 390 px and at 1280 px.
- Screenshots: `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/media/rtl-small-text-review/followup-5e22bf4/rtl-390-light-palette.png`, `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/media/rtl-small-text-review/followup-5e22bf4/rtl-1280-light-palette.png`. The 1280 px shot shows the pane divider on the right of the Toggle sidebar glyph.

## F3 fixed: Sign in and Sign out arrows mirror in RTL

- Source: `sidebar.tsx:2395` `LogIn`, `sidebar.tsx:2437` `LogOut`, `settings-dialog.tsx:1258` `LogOut`, all with `rtl-flip`.
- Guest Sign in at 390 px under `?rtl=1`: `scaleX` `-1`. Screenshot: `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/media/rtl-small-text-review/followup-5e22bf4/rtl-390-light-signin.png`.
- Signed-in session after `POST /api/auth/upgrade` (HTTP 200): sidebar Sign out `scaleX` `-1`, Settings Sign out `scaleX` `-1`. Screenshots: `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/media/rtl-small-text-review/followup-5e22bf4/rtl-390-light-signout-sidebar.png`, `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/media/rtl-small-text-review/followup-5e22bf4/rtl-390-light-signout-settings.png`.

## F4 fixed: dictate hint is 13 px on phone widths

- Source: `/tmp/pr481-head2/web/src/components/chat/composer.tsx:1038` uses `ui-caption`. No `text-2xs` remains in `composer.tsx`.
- Probe with a SpeechRecognition stub, more-actions open:
  - 320 light and dark: `fontSize` 13, height 37.125, `scrollWidth` equals `clientWidth`.
  - 390 light and dark: `fontSize` 13, height 18.5625, no clip.
- At 320 px the hint wraps to two lines and stays fully readable.
- Screenshots: `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/media/rtl-small-text-review/followup-5e22bf4/head-320-light-dictate.png`, `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/media/rtl-small-text-review/followup-5e22bf4/head-320-dark-dictate.png`, `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/media/rtl-small-text-review/followup-5e22bf4/head-390-light-dictate.png`, `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/media/rtl-small-text-review/followup-5e22bf4/head-390-dark-dictate.png`.

## F5 declined bar: notice wrap without clip or overlap

The assigned follow-up accepts a two-line wrap if nothing clips or overlaps at 320 and 390 px.

At 320 and 390, light and dark:

- Notice font size 13 px, height 51 px, two lines.
- Notice box stays inside the viewport (`x` 16, right edge 304 at 320 and 374 at 390).
- `scrollWidth` equals `clientWidth`. `scrollHeight` equals `clientHeight`.
- No overlap with the composer field or Send.
- Page `scrollWidth` does not exceed the viewport.

Screenshots: `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/media/rtl-small-text-review/followup-5e22bf4/head-320-light-notice.png`, `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/media/rtl-small-text-review/followup-5e22bf4/head-320-dark-notice.png`, `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/media/rtl-small-text-review/followup-5e22bf4/head-390-light-notice.png`, `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/media/rtl-small-text-review/followup-5e22bf4/head-390-dark-notice.png`.

## Other glyphs checked for the sweep

- Send `ArrowUp` under `?rtl=1`: transform `none`, `scaleX` `1`.
- Header Share under `?rtl=1`: `scaleX` `1` in light and dark. Screenshots: `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/media/rtl-small-text-review/followup-5e22bf4/rtl-390-light-share.png`, `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/media/rtl-small-text-review/followup-5e22bf4/rtl-390-dark-share.png`.
- Stopped-turn Continue under `?rtl=1` at 1280 px: `scaleX` `-1`. Screenshot: `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/media/rtl-small-text-review/followup-5e22bf4/rtl-1280-light-continue.png`.

## Author sweep

Checked `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/internal/rtl-small-text-sweep.md` against `web/src` on `5e22bf4` and against the probes above.

Icon decisions match the tree:

- Changed: `CornerDownRight`, palette `PanelLeft`, `LogIn`, `LogOut`.
- Left alone and already mirrored: `PanelLeftClose`, `ChevronLeft`, `ChevronRight`, `ChevronDown`, `ArrowRight`.
- Left alone and unflipped: Send `ArrowUp`, jump `ArrowDown`, `Share`, `Download`, `MonitorDown`, `RotateCcw`, `RotateCw`, `GitBranch`, `AlignLeft`, `ExternalLink`, `SquarePen`.
- Lucide inventory of `web/src` found no extra reading-direction arrow or panel icon missing from the table.

Type decisions:

- Dictate hint change matches the 13 px probe.
- Palette footnote stays `text-2xs`. At 390 px with touch it is `display: none`. At 1280 px with a fine pointer it is visible at 11 px.
- `.ui-eyebrow` keeps `md:text-2xs`. `--text-2xs` stays.
- `rg text-2xs web/src` hits only the palette footnote, the token, and the eyebrow desktop step.

One incomplete sweep sentence: the palette footnote row says the copy is `Tab` to move between filters. That line is filter-mode only (`command-palette.tsx:977-980`). The default command list reads `↑↓ to navigate · ↵ to select · Esc to close` (`command-palette.tsx:983-987`). The hide-on-phone decision is still correct.

No missing icon or type entry changed the C29 or C65 result.

## Added tests

The four tests added since `d0c4cbd` are:

1. `?rtl=1 mirrors follow-up, palette panel, sign-in, and sign-out arrows`
2. `?rtl=1 mirrors the stopped-turn Continue arrow`
3. `the dictate hint clears the mobile caption floor`
4. `the attachment notice stays inside the phone viewport`

On `d0c4cbd` servers (`localhost:3000` / `8000`), with the head spec:

- Test 1 failed: `Expected: < 0` / `Received: 1` at the follow-up assertion (`low-ui-standards.spec.ts:313`).
- Test 3 failed: `Expected: >= 13` / `Received: 11`.
- Test 2 passed in 2.7 s. Continue was already mirrored on `d0c4cbd`.
- Test 4 passed. The notice already stayed inside the viewport on `d0c4cbd`.

On head `5e22bf4` servers (`localhost:3002` / `8002`): 4 passed.

The user asked to confirm that the added tests fail on `d0c4cbd` and pass on the head. Tests 1 and 3 fail on `d0c4cbd` and pass on the head. Tests 2 and 4 already passed on `d0c4cbd`, which matches the author note. That coverage gap is not a remaining product defect.

The first head Continue run timed out because the head FE used the Next `/api` rewrite, and Chromium received the SLOW stream as one buffered chunk. Direct API timing on port 8002 still delivered 40 parts over 2.1 s. After the head FE used `NEXT_PUBLIC_API_BASE_URL=http://localhost:8002`, matching the `d0c4cbd` review server, Continue streamed, stopped, and the added tests passed. CI `web-e2e` on this head is green.

## Could not check

- WebKit and Safari.
- Full local `pnpm test:e2e` and the coverage gate. Review servers held the usual ports. Targeted Playwright used those servers.
- 768 px notice layout on this follow-up. The declined F5 bar named 320 and 390 px.

## Checks

- Worktree `/tmp/pr481-head2` at `5e22bf43d66739dea33a51857713087c862dd3a9`. `/tmp/pr481-head` stayed at `d0c4cbd`.
- Fake-provider Chromium probes and screenshots on the follow-up head.
- Added tests against `d0c4cbd` and against `5e22bf4`, as quoted above.
- Original checkout `/agent/repos/agent` stayed on `main` at `98b7485ab7b348bec9fcf13b7810e99884ae4461`.

## Workspace

Review worktrees and servers only. No product-code edit. No GitHub comment. No merge.

Follow-up media: `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/media/rtl-small-text-review/followup-5e22bf4/`
