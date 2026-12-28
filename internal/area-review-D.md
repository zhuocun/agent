---
cursor:
  subagentId: "bc-a61f8351-86c8-5d87-a82a-b0c93ac508af"
---

# Area D review: research, tools and sources

Verdict: **Revise**

Head checked: `8d3cd997096b0941ef5ed539bdf49aff59c0ffbf`
Base: `main` `cd78ab74df48df1b1e65ffd656197e56f213b3cd`
Pull request: https://github.com/zhuocun/agent/pull/523
Branch: `cursor/glass-research-tools-51f1`

This review is read only. No repository file on the pull request branch was edited. No GitHub comment was posted. No merge was made.

The hidden second ResearchArea stays silent: two mounts, one Close details control, and no focusable node inside the hidden copy. Source links accept only http and https, open a new tab with `noopener noreferrer`, and leave `javascript:` and `data:` as plain text. Tool approval is a named group, Deny and Approve are 50 px, and Enter on Approve finishes the turn. Plan and run cost figures use `formatUsdMeter`, including `Estimated $0.4320. The run stops at $2.00.` and `Est. $0.4320 of $2.00 cap`. Flag off kept the current research chrome and loaded no glass chunk.

Four blocking defects remain. Starting a new chat leaves the previous chat's sources in the details pane. Wide Research Details drops the worker searches, served-model labels, and source list. A share-view citation opens the sources and leaves focus on the citation. The main-chat partial note still uses the current em-dash chip.

Known and handled elsewhere, so not findings: the Details pane order at 1280, the fixed "Details" sheet title, and the clarify e2e that waits for PR 519.

## Findings

F1 [Major] New chat keeps the previous chat's sources in the details pane — `web/src/components/chat/sources-panel-glass.tsx:41-61`, `web/src/components/chat/research-area-glass.tsx:72-77`
  Trigger: With `?glass=1` at 1440, finish a search, open 3 Sources, then press New chat.
  Contract: Review brief: wrong or leaked user data is blocking. The details pane must show the open chat. `paneState` is a module store. New chat does not call `publishResearchPane` with an empty state. `ResearchDetailsPane` prefers `pane.sources` over the live `sources` prop.
  Consequence: The welcome screen for the new chat stayed on screen while the details pane still listed `Result 1 for What is the latest on Playwright?` and the other two sources from the previous chat. Flag-off new chat showed no source cards.
  Evidence: `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/media/area-review/D/chromium-app-pane-after-new-chat-wide-light.png` and `chromium-app-pane-after-new-chat-retest-wide-light.png`. Flag-off retest: `sourcesCards: 0`.
  Fix: Clear the pane store when the open chat changes, and close the details pane. Do not keep painting `pane.sources` after the live chat no longer owns those sources.
  Verify: Open sources, press New chat, and confirm the previous titles are gone. Repeat after Research Details.

F2 [Major] Wide Research Details drops worker search, served model, and sources — `web/src/components/chat/subagent-panel-glass.tsx:232-347`, `web/src/components/chat/research-area-glass.tsx:138-166`
  Trigger: With `?glass=1` at 1280 or 1440, finish `DEEP_RESEARCH: alpha topic | beta topic` with Web Search on, then open the finished Deep Research card.
  Contract: Every existing function still works, compared with the current component. Current finished rows show `subagent-served-model` and nested `subagent-row-web-search`. Build-spec section 15 D: opening finished research at 768 and up uses the side panel titled Research Details. The prototype Research Details lists the workers and the source rows. Review brief: a lost function and a clear design mismatch are blocking.
  Consequence: Research Details showed the cost line and three worker rows only. The answer still had a 4 sources button. Flag-off expanded research showed `Fake` on Worker 1 and Worker 2, and `Web search · 2 sources` under each worker. Phone expand in place still showed nested search, so the loss is the wide finished path.
  Evidence: `chromium-app-research-details-wide-light.png`, `chromium-app-research-details-with-search-wide-light.png`, `webkit-app-research-details-wide-light.png`, against `chromium-proto-research-details-wide-light.png` and `chromium-app-flag-off-research-expanded-wide-light.png`. Live probe after open: details source cards 0, served-model nodes 0, nested search 0. Flag-off finished: served `["Fake","Fake"]`, nested search 2.
  Fix: Put the nested search and tool detail, the served-model label, and the answer sources into Research Details, or keep that detail reachable from the wide card. Pass the finished answer sources into the pane when research opens.
  Verify: Wide finished research details show each worker's search line, the served model, and the source rows. Phone expand still shows the nested search.

F3 [Major] A share-view citation does not move focus to its source — `web/src/components/chat/sources-panel-glass.tsx:253-256`
  Trigger: Open a glass share page for a searched answer, then press a `citation-marker`.
  Contract: Build-spec section 5: a citation moves focus to its source and back. Chat `revealSource` focuses the source card. Share `revealSource` only sets `shareOpen` true. Review brief: an accessibility failure is blocking.
  Consequence: The three source cards appeared. Focus stayed on `citation-marker`. Keyboard users do not land on the cited source.
  Evidence: Share probe after citation click: `{"tag":"BUTTON","testid":"citation-marker","sourceId":null,"cards":3}`. Screenshot `chromium-app-share-citation-wide-light.png`. Chat phone citation earlier focused `source-card`.
  Fix: After the share sources open, focus the cited card. Keep a return path to that citation.
  Verify: Share citation click focuses `source-card` with the matching `data-source-id`.

F4 [Major] Main-chat partial note keeps the current em-dash chip — `web/src/components/chat/assistant-message-slotted.tsx:425-439`
  Trigger: With `?glass=1`, finish `DEEP_RESEARCH: alpha topic | FAIL_WORKER beta topic`.
  Contract: Build-spec section 15 D partial copy is `Partial answer. 1 worker failed.` The prototype wins for visible wording. Area D prep assigns partial copy to this area. The live chat note is drawn by the slotted assistant message, which this pull request does not edit. Share view uses `agentic-assistant-parts-glass.tsx` and already has the period sentences.
  Consequence: The finished failed-worker chat showed a warning chip reading `Partial answer — 1 worker failed.` Research Details correctly marked Worker 2 Failed.
  Evidence: `chromium-app-partial-wide-light.png` and `chromium-app-failed-worker-details-wide-light.png`.
  Fix: Draw the section 15 partial sentences in the main chat. If that note can change only in `assistant-message-slotted.tsx`, ask the coordinator for that shared edit. Do not leave the chip as the glass partial state.
  Verify: Glass failed-worker, budget halt, stopped, and unfinished research each show the matching period sentence. Flag-off copy stays unchanged.

## What held

**Scope.** The pull request changes the seven D glass files, `glass-area-d.css`, and `research-tools-glass.spec.ts`. It does not edit `research-area.tsx`, `chat-thread.tsx`, or B2 answer files.

**Hidden ResearchArea.** Chromium wide sources open: two `research-area-glass` mounts, one Close details button, zero focusable nodes in the hidden copy. The hidden copy renders only the mount marker after the layout check. WebKit wide plan had one mount while details were closed.

**Source links.** Live https cards are `<a target="_blank" rel="noopener noreferrer">`. After rewriting a reloaded chat, `javascript:alert(1)` and `data:text/html,hi` rendered as `DIV` with `tabIndex=-1` and no href. `  HTTPS://example.com/safe` stayed a link. Screenshot `chromium-app-unsafe-urls-wide-light.png`.

**Tool approval.** Group role and name `Create calendar event needs approval`. Approve height 50. Enter on Approve reached `done`. Plan group name is `Review research plan`. Clarify fields measured a 3 px accent outline at offset 0. Clarify e2e remains out of scope.

**Cost figures.** Plan meter: `data-confidence=estimate`, `data-phase=plan`, `aria-valuenow=0.432`, `aria-valuemax=2`, visible `Est. $0.4320 of $2.00 cap`. Plan copy: `Estimated $0.4320. The run stops at $2.00.` Finished research: `$0.0001 of $2.00 cap`. Light card fill `rgb(255, 255, 255)`, radius 22 px. Dark plan fill was previously measured `rgb(26, 27, 31)`.

**Sources layout.** Phone sheet uses grouped `g-d-cell` rows of height 145. Wide pane uses separate rows. Closed phone control shows up to four monograms. Citation on chat opened the pane and highlighted source 1. Screenshot `chromium-app-citation-retest-wide-light.png`.

**Search and tools.** Failed search kept `Failed: FAIL_SEARCH: backend down · Search backend unavailable.` Tool group kept `2 calls` and both results. Failed worker marked Failed in Research Details.

**Flag off.** Flag-off plan and finished research kept Agent activity chrome. Flag-off first visit requested no glass chunk. Chunk abort left the composer and sources button working.

**Stop.** CI `web-e2e` on this head succeeded, including the glass stop test. Local HOLD fan-out stayed on Thinking for 20 s on both flag-off and glass, so local stop landed before workers appeared. That local hang is not treated as a glass-only defect.

**Hidden and share.** Share sources expand in place with https links. Phone sheet title `Details` is the shared-shell item named in the assignment.

## Non-blocking

- The glass run-cost meter accessible name is only `Run cost`. The current meter name includes the formatted amounts. The visible cost line still shows the figures.
- During plan review the live planner still draws a Deep Research card above the plan. The prototype plan scene omits that card. The planner data is live existing activity.
- `research-tools-glass.spec.ts` does not assert new-chat pane clearing, Research Details sources or nested search, share citation focus, or non-http source URLs.

## Checks

- Live Chromium and WebKit against head `8d3cd997096b0941ef5ed539bdf49aff59c0ffbf` with `?glass=1`, phone 390, tablet 820, wide 1440, Light and Dark, plus flag-off comparisons.
- Prototype scenes from `docs/web-redesign/index.html`.
- GitHub checks on this head: `api` success, `web-e2e` success. `web-coverage` was still queued after its shards when last read.
- Local Playwright webServer was not started, because ports 3000 and 8000 were already serving this review.

## Screenshots

Paired and state shots are under `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/media/area-review/D/`. Use the `chromium-proto-*` files beside the matching `chromium-app-*` files. Later evidence includes `chromium-app-pane-after-new-chat-retest-wide-light.png`, `chromium-app-unsafe-urls-wide-light.png`, `chromium-app-share-citation-wide-light.png`, `chromium-app-research-details-with-search-wide-light.png`, `chromium-app-flag-off-research-expanded-wide-light.png`, `webkit-app-sources-open-phone-light.png`, and `webkit-app-research-details-wide-light.png`.
