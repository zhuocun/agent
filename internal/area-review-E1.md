---
cursor:
  subagentId: "bc-1c0c77ef-889a-545a-9a11-e49dad6a5b4c"
---

# Area E1 review: Settings, usage and keys

Verdict: **Accept**

Head checked: `11d397ce3213e9a0be013c7898bed377d80a1b67`
Previous head: `8e9484e67bbbd9ba13d5e9192dadf8ba211233fe`
Base: `main` `cd78ab74df48df1b1e65ffd656197e56f213b3cd`
Pull request: https://github.com/zhuocun/agent/pull/525

This recheck is read only. No repository file on the pull request branch was edited. `glass-mounts.spec.ts` and `shell-glass.spec.ts` were not edited. No GitHub comment was posted. No merge was made.

The seven findings from the previous review are fixed in E1 files. Chromium and WebKit both show the fixes under `next dev` with `?glass=1`. Signed-in wide Settings naming the dialog Account matches the prototype. Later wide and tablet title changes still keep the first section name. That lag is a foundation follow-up on the shared sheet pages. Shared tests that still look for a dialog named Settings are the same foundation follow-up. The dialog name itself is correct.

## Dialog name

Signed-in wide Settings naming the dialog Account matches the design.

The prototype opens Settings with `PAGES[k||(S.signedIn?'account':'general')]()`. The Account page title is `Account`. A guest opens General. Phone Settings stays a sheet titled Settings. Build-spec section 15 says the first page at 768 and up is Account when signed in, and General for a guest.

Measured on this head:

- Prototype signed-in wide dialog name and header: Account. After Usage and Spend, the prototype header becomes Usage and Spend.
- App signed-in wide and tablet, Chromium and WebKit, light and dark: dialog name Account. `getByRole("dialog", { name: "Settings" })` count is 0. `getByRole("dialog", { name: "Account" })` count is 1.
- App guest wide: dialog name General.
- App phone: dialog name Settings.
- Flag off: current Settings dialog, name Settings.

Screenshots `recheck-chromium-proto-signed-settings-wide-light.png`, `recheck-chromium-app-signed-settings-wide-light.png`, `recheck-webkit-app-signed-settings-wide-light.png`, `recheck-webkit-app-guest-settings-wide-light.png`.

## Prior findings

F1 Phone project and tag Save. Fixed. At 390 px, header Save created Phone Project Recheck and Phone Tag Recheck. Header Save renamed the project to Phone Project Renamed and the tag to Phone Tag Renamed. Chromium and WebKit. Screenshots `recheck-chromium-app-rename-list-phone-light.png`, `recheck-webkit-app-rename-list-phone-light.png`, `recheck-chromium-app-tag-rename-list-phone-light.png`, `recheck-webkit-app-tag-rename-list-phone-light.png`.

F2 Name draft leak. Fixed. At 1440 px, New Project was filled with Keep Me, then left through Discard Changes. New Tag opened with an empty Tag name field. Chromium and WebKit. Screenshots `recheck-chromium-app-tag-after-project-draft-wide-light.png`, `recheck-webkit-app-tag-after-project-draft-wide-light.png`.

F3 Usage and Spend order. Fixed. The period switch, chart, Everything / Kept Chats Only, then Budget. Loading keeps the period switch and hides Budget. Failure shows Couldn't Load Usage and Check your connection, then try again. Chromium and WebKit, wide and phone. Screenshots `recheck-webkit-app-guest-usage-wide-light.png`, `recheck-webkit-app-signed-usage-wide-light.png`, `recheck-chromium-app-usage-loading-wide-light.png`, `recheck-chromium-app-usage-failed-wide-light.png`.

F4 Deep Research under `next dev`. Fixed. `/api/bootstrap` returned `agenticEnabled: true`. Signed-in Chat Defaults showed the Deep Research switch on Chromium and WebKit, wide, tablet, and phone. Screenshots `recheck-chromium-app-signed-defaults-wide-light.png`, `recheck-webkit-app-signed-defaults-wide-light.png`, `recheck-chromium-app-signed-defaults-tablet-light.png`, `recheck-chromium-app-signed-defaults-phone-light.png`.

F5 Phone header Save for text and amount. Fixed. Custom Instructions shows header Save. The kept `custom-instructions-save` control is 1×1 px and clipped. Header Save wrote Keep answers short. Header Save wrote Monthly Budget $12.50. Header Save wrote Project Instructions On. Chromium and WebKit. Screenshots `recheck-chromium-app-instr-phone-light.png`, `recheck-webkit-app-instr-phone-light.png`, `recheck-chromium-app-amount-after-save-phone-light.png`, `recheck-webkit-app-amount-after-save-phone-light.png`, `recheck-chromium-app-pinstr-after-save-phone-light.png`.

F6 Phone row icons. Fixed. Chat Defaults, Custom Instructions, Memory, Prompt Templates, Projects and Tags, Keyboard Shortcuts, Models and Data Policies, Your API Keys, Activity, Privacy and Data, and Platform Status each show `.g-lead svg`. Chromium and WebKit, light and dark. Screenshots `recheck-chromium-app-guest-settings-phone-light.png`, `recheck-webkit-app-guest-settings-phone-light.png`, `recheck-chromium-app-signed-settings-phone-dark.png`.

F7 Wide and tablet header title. The first title is fixed. Signed-in opens Account. Guest opens General. Phone nested pages still update, including Chat Defaults, Custom Instructions, New Project, and Usage and Spend. After a later wide or tablet section click, the header keeps the first name. Signed-in Usage still reads Account. Guest Usage still reads General. Tablet Chat Defaults still reads Account. Wide New Tag still reads Account. The prototype updates those titles. E1 now passes `title={phone ? "Settings" : sectionTitle(section, nested)}` on the root page. `SheetGlassPages` copies that first child once and does not refresh the root title when the prop changes. E1 does not own `sheet-pages-glass.tsx`. This remaining mismatch is a foundation follow-up.

## Foundation follow-up

- Shared sheet pages should refresh the root title when E1 changes the current section or nested page. Until that lands, later wide and tablet titles stay on the first section.
- `glass-mounts.spec.ts` flag-on opens Settings after sign-in and asserts `getByRole("dialog", { name: "Settings" })`. On this head that dialog is named Account. The flag-off assertion in the same file still matches, because flag-off Settings stays named Settings.
- `shell-glass.spec.ts` `a slow glass shell does not steal focus or drop scroll` asserts the same Settings name at 1280 px. A guest wide dialog is named General. The 390 px pass still matches, because phone Settings stays named Settings.
- Those shared tests fail because they still look for Settings. The dialog names Account, General, and Settings match the design. This is not an E1 defect.

## Area checks

**Web Search default.** Held. Signed-in Chat Defaults shows `web-search-default`. Turning it off wrote `webSearchDefault: false` and `webSearchChoice: "off"`. After a fresh load, bootstrap still reported those values. Chromium and WebKit. A guest Chat Defaults page shows `defaults-tools-sign-in` and no search switch. Screenshot `recheck-chromium-app-guest-defaults-wide-light.png`.

**Delete Account typed confirmation.** Held. Empty and wrong text keep Delete account disabled. The signed-in email enables it. Chromium and WebKit. Screenshot `recheck-chromium-app-delete-signed-wide-light.png`.

**Flag off.** Held. With no `?glass=1`, `data-glass` is absent, glass mount count is 0, and Settings is the current dialog named Settings. Screenshot `recheck-chromium-app-flag-off-settings-wide-light.png`.

**File scope of this revision.** From `8e9484e` to `11d397c`, only `settings-dialog-glass.tsx`, `spend-analytics-panel-glass.tsx`, and `settings-e1-glass.spec.ts` changed.

## Non-blocking

- The Budget footnote still says Glassbell warns you at 80%.
- Guest Usage still shows the current credit meter. Build-spec keeps the current meter.
- Phone Memory still shows On or Off. Prompt Templates still shows no count. Platform Status still shows no Operational value.
- The official Playwright suite was not re-run in this review, because ports 3000 and 8000 were already in use. The seven fixes were confirmed with Chromium and WebKit probes against those servers.
- CI on this head: `api` failed in `tests/test_pricing.py` (`test_active_promo_reprices_at_promo_rates`, `test_lapsed_promo_is_inert`). This revision changes only web files. `web-e2e` and `web-coverage` were still running at recheck time.

## Screenshots

Recheck shots live under `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/media/area-review/E1/` with the `recheck-` prefix. Earlier review shots stay in the same folder.
