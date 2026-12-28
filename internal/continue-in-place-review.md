---
cursor:
  subagentId: "bc-ece791d2-f361-5996-a9a0-357a26aef775"
---

# Continue-in-place review (PR 483)

Verdict: **revise**

Head: `52bc0da624d34e1c8ee6f8c4e6967994a8589e75` (`cursor/continue-in-place-24a3`)
Base: `661ef77b726b1eb10e615d7f189464ea4fdf2f6b`

Scope: independent leaf review of https://github.com/zhuocun/agent/pull/483. Backend-cr and frontend-cr. Author notes in `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/internal/continue-in-place.md` treated as claims. No code changes, no GitHub comments, no merge.

Findings: 7 confirmed. No Blocker. Auth, double-charge, and original-answer wipe on failure, stop, or disconnect did not reproduce.

## Findings

F1 [Major] Empty Continue appends the empty-reply fallback and marks the answer done — `/agent/repos/agent/api/app/streaming/handler.py:3533`, persist merge `/agent/repos/agent/api/app/streaming/handler.py:3577`
  Trigger: Stop a turn, then Continue. The continuation provider returns usage and `Complete` with no answer text.
  Contract: Continue grows the same stopped answer. Earlier text stays. Author notes say an empty failure restores the original snapshot. The assignment asks that an empty continuation not damage the original answer.
  Consequence: The original text stays, then `I finished processing but didn't produce a written reply. Please try again or rephrase your question.` is appended. Status becomes `done`, so Continue is gone. Message cost stayed `7.4e-05` because the empty call billed `0.0`.
  Evidence: Probe `EMPTY_CONTINUE terminal done OK, thinking about that now.I finished processing but didn't produce a written reply. Please try again or rephrase your question. True 7.4e-05 7.4e-05`. Handler injects `EMPTY_REPLY_FALLBACK` (`/agent/repos/agent/api/app/runtime/answer_policy.py:36`) before the continue merge. Pre-token provider failure did keep the original parts and `stopped` status.
  Fix: Treat an empty continuation as a failed Continue. Restore the snapshot, keep `stopped`, and do not append the fallback onto a non-empty original answer.
  Verify: Empty continuation leaves original text, status `stopped`, and no fallback suffix.

F2 [Major] Search Continue keeps duplicate citation ids, so `[1]` opens the wrong source — `/agent/repos/agent/api/app/messages/continue_in_place.py:106`, `/agent/repos/agent/web/src/lib/continue-in-place.ts:54`
  Trigger: Stop a web-search turn whose sources are ids 1–3. Continue, and the continuation emits a new source with id 1 and a different URL, plus text `See continuation [1].`
  Contract: `SourceItem.id` is the 1-based citation ordinal (`/agent/repos/agent/api/app/search/protocol.py:24`). Citation chips and the sources panel key on that id (`/agent/repos/agent/web/src/components/chat/citation-rehype.ts:42`, `/agent/repos/agent/web/src/components/chat/sources-panel.tsx:160`, `/agent/repos/agent/web/src/lib/agentic-layout.ts:205`).
  Consequence: Merged source ids are `[1, 2, 3, 1]`. The continuation `[1]` resolves to the original first source. The sources panel uses `item.id` as the React key, card id, and highlight key, so the second id 1 collides.
  Evidence: Probe failed with `AssertionError: [1, 2, 3, 1]`. Grown text ended `See continuation [1].` Merge unions by URL and keeps each item's original id. The PR merge test reuses id 1 for the same URL, so it never sees a collision. Fake Continue returns before search (`/agent/repos/agent/api/app/providers/fake.py:766`); the probe injected continuation `Sources`. A real search Continue that emits a fresh 1-based list hits the same merge.
  Fix: After the URL union, reassign unique 1-based ids and rewrite continuation `[n]` markers to the new ids. Keep original markers on original ids.
  Verify: After a search Continue with a new URL, source ids are unique, and the continuation `[1]` opens the continuation source.

F3 [Major] After Continue, the stored receipt keeps last-call tokens and rates while `costUsd` is the sum — `/agent/repos/agent/api/app/messages/continue_in_place.py:320`, persist `/agent/repos/agent/api/app/streaming/handler.py:3582`
  Trigger: Finish a first call at `7.4e-05` with 50/100/10 tokens. Continue. Or Continue across the peak boundary. Or fail or stop midway.
  Contract: Each provider call is priced once at its own start. Message total, usage, and the receipt must agree. `CostBreakdown` stores tokens, rates, and `subtotalUsd` together (`/agent/repos/agent/api/app/schemas/message.py:198`).
  Consequence: Message `cost_usd`, usage rollup, and `attribution.costUsd` agreed in the probes. The breakdown did not. After a successful Continue, GET and export stored `costUsd` `0.000148` with last-call tokens 50/100/10 and off-peak rates, whose product is `7.4e-05`. Across peak, total `0.000221` kept peak rates `0.3`/`1.2` and last-call tokens. After midway failure or stop, tokens became 0 while `subtotalUsd` stayed `7.4e-05`.
  Evidence: `RECEIPT` and `RECEIPT_ROLLUP 0.000148`. `PEAK 7.4e-05 0.000221 7.4e-05 0.000221 0.000221` with peak rates and last-call tokens. `MIDWAY_FAIL` and `STOP_MID` kept cost `7.4e-05` and set breakdown tokens to 0. `attribution_with_total_cost` patches only `costUsd` and `breakdown.subtotalUsd`. The grow test asserts `attribution.costUsd == grown.cost_usd` and does not check tokens.
  Fix: Persist a receipt that matches the summed cost: sum tokens, keep per-call rates, or store per-call receipts. On a failed or stopped Continue, keep the original breakdown unless the continuation billed tokens.
  Verify: After Continue, breakdown tokens and rates explain `subtotalUsd`. After a peak-boundary Continue, the receipt names both calls. After a failed Continue with no billed tokens, the original breakdown stays.

F4 [Major] Live Continue merge concatenates Deep Research worker text into the main answer — `/agent/repos/agent/web/src/lib/continue-in-place.ts:3`, live merge `/agent/repos/agent/web/src/components/chat/chat-thread.tsx:2181` and `/agent/repos/agent/web/src/components/chat/chat-thread.tsx:1402`
  Trigger: Continue a stopped Deep Research answer. The live stream carries tagged worker and aggregator parts.
  Contract: Worker text stays in the worker panel. The main bubble shows the aggregator or untagged answer (`/agent/repos/agent/web/src/lib/agentic-layout.ts:275`).
  Consequence: `textOf` joins every text part, including tagged ones. A Node probe of the real helper returned `Main AVisible AWorkerMain B`. During the stream, and if the later refetch fails, the main bubble shows worker text. After a successful refetch, server parts still keep `subagentId`.
  Evidence: `WEB_MERGE [{"type":"text","text":"Main AVisible AWorkerMain B"}]`. Server merge skips tagged parts (`/agent/repos/agent/api/app/messages/continue_in_place.py:27`). Deep Research Continue on the API kept tagged parts and grew the same row.
  Fix: Skip parts with `subagentId` in web `textOf`, matching the server merge. Keep tagged parts as tagged parts.
  Verify: Live Continue of a Deep Research answer leaves worker text out of the main bubble.

F5 [Major] Continue refetch drops a thumb given on the stopped answer — `/agent/repos/agent/web/src/components/chat/chat-thread.tsx:1411`
  Trigger: Stop a turn, vote up, then Continue. After the stream ends, the new web client refetches the conversation and replaces local messages.
  Contract: Feedback given before Continue stays on that same message. The vote is stored on the message id, which Continue keeps.
  Consequence: The Vote row stayed `up`. GET conversation returned `feedback: null` because `/agent/repos/agent/api/app/db/repositories/conversations.py:595` never joins votes. Hydration then writes that null over the in-session thumb. Reload already lost the thumb. Continue now does the same reload.
  Evidence: Probe `FEEDBACK None up`. GET payload omits votes. `hydrateConversationMessages` copies the GET message as-is.
  Fix: Keep the local thumb across the Continue refetch, or hydrate votes on GET.
  Verify: Vote up on a stopped answer, Continue, and assert the thumb is still up without a full reload.

F6 [Major] Deep Research Continue leaves two run summaries, and the meter reads the first — `/agent/repos/agent/api/app/messages/continue_in_place.py:137`, `/agent/repos/agent/web/src/lib/agentic-layout.ts:23`
  Trigger: Stop a Deep Research answer, then Continue in Deep Research mode.
  Contract: The run meter shows the cost of the grown run. Message total and usage must agree with that display.
  Consequence: The same row kept both summaries. Each summary `subtotalUsd` was `7.4e-05`. Message cost was `0.000148`. `deriveRunCostFromParts` uses `parts.find`, so the meter shows the first run and omits the continuation.
  Evidence: Probe `DR_CONTINUE` persisted `['agentic_run_summary', 'agentic_run_summary', ...]` with message cost `0.000148` and summaries `[7.4e-05, 7.4e-05]`.
  Fix: Keep one summary whose `subtotalUsd` is the summed run cost, or make the meter sum every summary.
  Verify: After Deep Research Continue, the displayed run cost equals the message total.

F7 [Minor] Branch during Continue copies the pre-persist snapshot — `/agent/repos/agent/api/app/routes/conversations.py:1443`, copy `/agent/repos/agent/api/app/db/repositories/conversations.py:520`
  Trigger: Start Continue, then `POST /branch` for the stopped message before Continue persists. The same-tab UI disables Branch while streaming (`/agent/repos/agent/web/src/components/chat/chat-thread.tsx:4771`). A second tab can still call the API.
  Contract: Branch copies the current answer. During Continue, that answer is still the original until persist.
  Consequence: Branch returned 201 with original text `OK, thinking about that now.` The source row later became `OK, thinking about that now.…continued: and here is the rest of the answer.` Branch does not take the stream lock. Edit and regenerate during Continue returned 409.
  Evidence: `BRANCH_DURING 201 200 OK, thinking about that now. OK, thinking about that now. OK, thinking about that now.…continued: and here is the rest of the answer. done`
  Fix: Reject branch while the conversation has an active stream, matching edit and regenerate.
  Verify: Branch during Continue returns 409, and a later branch copies the grown answer.

## Author claims

- Continue grows the same row, and reload, share, export, and search show one answer: confirmed by the PR grow test and the Playwright spec `continue a stopped turn: grows the same answer, no duplicate user turn`.
- Failed, stopped, or disconnected Continue keeps original text plus new tokens and stays `stopped`: confirmed.
- Empty failure restores the snapshot: false for an empty successful continuation (F1). Pre-token failure did restore parts.
- Two-tab Continue is guarded by one active stream: confirmed at the API (`409 STREAM_IN_PROGRESS`). Not exercised in a browser.
- Replay of the same attempt id does not charge twice: confirmed, including replay after a failed Continue.
- Temporary chats still reject Continue: confirmed, including compare (`INVALID_INPUT`).
- Old web clients keep two-message Continue: confirmed. A request without `continueInPlace` created two assistant rows.
- New web with old API: confirmed. Main API ignored `continueInPlace: true` and inserted a second row (`OLD_API_NEW_FLAG True 2 stopped done`). The new web appends when the terminal id differs.
- Stopped rows created before this change can Continue in place: confirmed with `server_state=None`.
- New tests fail on main: confirmed for the API tests. On `661ef77`, 5 of 7 tests in `/agent/repos/agent/api/tests/test_continue_in_place.py` failed because Continue inserted a new assistant. The two that passed were the old-client test and the temporary-chat test. `/agent/repos/agent/api/tests/test_continue_in_place_merge.py` cannot import on main (`No module named 'app.messages.continue_in_place'`). The author named only three failing API tests. The Playwright spec was not re-run on main.
- Those new tests would not catch F1–F7. They do not send an empty continuation, do not assert unique citation ids, do not check breakdown tokens, do not merge tagged web parts, do not keep feedback across refetch, do not Continue Deep Research, and do not branch during Continue.

## Checked, no finding

- Provider failure before the first token kept original parts, status `stopped`, and cost `7.4e-05`.
- Midway failure, stop, and lost connection kept the same row, original text plus `…continued: `, and status `stopped`.
- Simulated restart: stale in-flight state plus a reaped stream. The next Continue grew the same answer.
- Concurrent Continue: one 200, one 409. One assistant row. Usage `used=2`, cost `0.000148`.
- Continue while another stream is active: 409.
- Another user Continue: 404. Original unchanged.
- Edit and regenerate during Continue: 409.
- Later turn history sent one joined assistant and no fake Continue user message.
- Mid-word, code, list, table, and LaTeX joins concatenated in order.
- Reasoning, original sources, and tool-call parts survived a non-search Continue.
- Paused approval Continue returned `NOTHING_TO_CONTINUE`.
- Peak-boundary pricing charged the first call off-peak and the Continue call at peak. Message total and rollup matched `0.000221`.
- Unknown extra request field on the new API still grew one row.

## Could not check

- GitHub `web-e2e` and `web-coverage` for this head were still `in_progress` at 22:06 SGT. `api` and `changes` succeeded.
- Two-tab Continue in a browser.
- Real DeepSeek or Tavily search Continue. Fake Continue returns before search.
- A real provider pausing for tool approval during Continue. Fake Continue never pauses.
- Delete during Continue on Postgres. On SQLite, DELETE waited until Continue committed. Leftover messages were 0. Usage still charged (`used` 1 to 2, cost `7.4e-05` to `0.000148`).
- An actual process kill or Fly deploy during Continue. The restart probe simulated stale in-flight state and the reaper.
- Playwright Continue spec on main.
- Production.
- Budget-cap refusal near the monthly limit across repeated Continues. Rollup totals agreed in the probes that ran.

## Checks run

- Head `52bc0da`: `pytest tests/test_continue_in_place.py tests/test_continue_in_place_merge.py` — 8 passed.
- Head probes in `/agent/repos/agent/api/tests/test_continue_in_place_review_probe.py` — 32 passed, 1 failed (`test_probe_web_search_continue_citation_ids`, ids `[1, 2, 3, 1]`).
- Playwright: `pnpm exec playwright test tests/e2e/streaming.spec.ts -g "grows the same answer"` — 1 passed.
- Main `661ef77`: copied API tests — 5 failed, 2 passed. Merge test collection error. Old-API flag probe — 1 passed, two assistant rows.
- Node probe of `/agent/repos/agent/web/src/lib/continue-in-place.ts`.

## Workspace

Review probes and a main worktree were local only. They are not part of the PR.

---

# Re-review at `1e3f098`

Verdict: **revise**

Head: `1e3f098903a8d85da7502faa1c154f8fe1a64b35` (`cursor/continue-in-place-24a3`)
Delta: `52bc0da624d34e1c8ee6f8c4e6967994a8589e75` .. `1e3f098903a8d85da7502faa1c154f8fe1a64b35`
Base: `661ef77b726b1eb10e615d7f189464ea4fdf2f6b`

Scope: independent re-review of https://github.com/zhuocun/agent/pull/483. Author notes in `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/internal/continue-in-place-review-fixes.md` treated as claims. F1–F6 checked against running API and browser behaviour, not only the new tests. F7 declined and not reopened. No code changes, no GitHub comments, no merge.

Findings: 1 confirmed. F1, F3, F4, F5, and F6 hold on the probes that ran. F2 unique ids hold. Adjacent continuation citations still open the wrong source.

## Findings

F2 [Major] Adjacent continuation citations keep the first original id, so `[1]` still opens the original source — `/agent/repos/agent/api/app/messages/continue_in_place.py:145`, `/agent/repos/agent/web/src/lib/continue-in-place.ts:53`
  Trigger: Stop a web-search turn. Continue with search on. The continuation stream emits `Based on the sources [1][2], ` and then `See continuation [1].`, plus three new sources numbered 1–3.
  Contract: Continuation `[n]` markers must point at the merged source ids. Original markers stay on the original ids. Citation chips bind to `SourceItem.id` (`/agent/repos/agent/web/src/components/chat/citation-rehype.ts:38`). Adjacent `[1][2]` is two citation chips in this UI (`/agent/repos/agent/web/src/components/chat/citation-rehype.ts:47`, `/agent/repos/agent/web/tests/e2e/streaming.spec.ts:255`).
  Consequence: Source ids become `[1, 2, 3, 4, 5, 6]`. Isolated `See continuation [1].` rewrites to `See continuation [4].`. Adjacent `Based on the sources [1][2]` becomes `Based on the sources [1][5]`. The first chip still opens original source 1. The second chip opens continuation source 5. A second search Continue repeats the same pair.
  Evidence: Live Continue probe persisted `Based on the sources [1][2], Sure, here's a quick answer.Based on the sources [1][5], See continuation [4].` with ids `[1, 2, 3, 4, 5, 6]`. After a second Continue the text ended `Based on the sources [1][5], See continuation [4].Based on the sources [1][5], See continuation [4].` Server rewrite of `Based on the sources [1][2], See continuation [1].` with map `{1:4, 2:5, 3:6}` returned `Based on the sources [1][5], See continuation [4].`. The web helper returned the same string. Spaced `[1] [2]` rewrote to `[4] [5]`. The skip treats any `[n]` followed by `[` as a markdown reference link. The author's search Continue test asserts only `See continuation [{id}].` and does not check the `[1][2]` prefix that fake search Continue now emits (`/agent/repos/agent/api/app/providers/fake.py:748` and `:804`). Shared merge cases use isolated `[1]`, code, and `[1][ref]`.
  Fix: Rewrite a continuation `[n]` when the next bracket starts another numeric citation. Keep `[n](...)` and `[n][ref]` unchanged when the second label is not a citation number.
  Verify: After a search Continue whose text contains `[1][2]`, the grown answer shows `[4][5]`, and each chip opens the continuation source.

## Earlier findings

- F1 fixed. Empty billed Continue kept original text, status `stopped`, and no fallback. Cost rose from `7.4e-05` to `0.000222` because empty-reply retry ran a second empty pass (`100/200/20` tokens). Usage `used` went 1 to 2. A later Continue after rewriting the user text grew the answer and marked `done`. Empty unbilled Continue kept the original receipt.
- F3 fixed on the probes that ran. Same-rate Continue summed tokens to 100/200/20 and `subtotalUsd` `0.000148`. Two further Continues summed tokens times 3, cost `0.000222`, usage `used=3`, and export matched GET. Peak then two peak Continues stored three `callBreakdowns` whose subtotals summed to the message total. Failed unbilled Continue kept the original receipt and cost `7.4e-05`.
- F4 fixed on persisted Deep Research parts. Worker text stayed tagged. Aggregator text stayed tagged. GET after Continue returned one run summary.
- F5 fixed. Vote `up` survived Continue and a second GET. Share omitted `feedback`. Another user GET returned 404. Playwright `a thumb survives a normal reload` passed.
- F6 fixed. After Deep Research Continue, one summary `subtotalUsd` was `0.000222`, equal to message cost `0.000222`.
- F7 declined. Not reopened.

## Citation touch-target widths

The author's local widths reproduce on this VM for both head `1e3f098` and main `661ef77`:

- `citation markers meet the 24 px pointer floor`: `23.6875` vs `24`
- `disclosure toggles, citations and rail affordances reach 44 px`: `41.6875` vs `44`
- `citation markers reach 44 px wide within the line box on a phone`: `43.765625` vs `44`

GitHub CI on main `661ef77` did not hit those failures. Job `web-e2e` (`160624687596`) logged all three tests as passed, then `409 passed`. Job `web-coverage` (`160624687536`) logged the same three tests as passed, then `409 passed`. The PR does not change `web/tests/e2e/touch-targets.spec.ts`. These local failures are pre-existing on this VM. They are not a finding against this delta.

## Checked, no finding

- Author tests on `1e3f098`: `pytest tests/test_continue_in_place.py tests/test_continue_in_place_merge.py tests/test_continue_in_place_review.py` — 17 passed.
- Isolated continuation `[1]`, markdown links, inline code, and `[1][ref]` stayed correct in the merge probe.
- Concurrent Continue: one 200, one 409. One assistant row. Cost `0.000148`. Usage `used=2`.
- Mid-continue provider failure kept original text plus `…continued: `, status `stopped`, original cost and receipt. Usage `used` incremented, matching the rollup rule that every terminal counts.
- Disconnect after the first Continue delta kept the same row and status `stopped`. The fake Continue finished both deltas before teardown, so this run stored the full continuation and summed receipt `0.000148`.
- Reload GET after search Continue returned the same source ids as the persisted row.
- Playwright `continue a stopped turn: grows the same answer, no duplicate user turn` passed.
- Shared web merge cases passed.

## Could not check

- GitHub `web-e2e` and `web-coverage` for `1e3f098` were still `in_progress` at 22:49 SGT. `api` and `changes` succeeded.
- Two-tab Continue in a browser.
- Real DeepSeek or Tavily search Continue.
- A real provider pausing for tool approval during Continue.
- Browser click-through of the rewritten `[1][5]` chips. The persisted text and the citation renderer contract are the evidence.
- Production.

## Checks run

- Head `1e3f098`: author Continue tests — 17 passed.
- Independent probes against the head API and merge helpers. Search Continue printed the adjacent-marker rewrite above.
- Playwright on head: merge cases, thumb reload, Continue grow, and the three citation width tests.
- Playwright on main `661ef77`: the same three citation width tests, same widths.
- Main CI logs for `web-e2e` and `web-coverage`.

## Workspace

Review probes and a main worktree were local only. They are not part of the PR. The checkout is clean at `1e3f098`.

---

# Final check at `4ce7f92`

Verdict: **revise**

Head: `4ce7f924f89fbc615db66168dc82550b1441604d` (`cursor/continue-in-place-24a3`)
Delta: `1e3f098903a8d85da7502faa1c154f8fe1a64b35` .. `4ce7f924f89fbc615db66168dc82550b1441604d`
Base: `661ef77b726b1eb10e615d7f189464ea4fdf2f6b`

Scope: final independent check of the remaining F2 adjacent-citation rewrite. Author notes still describe `1e3f098`. This round checks only the delta from that head. F1, F3–F6, F7, and the local citation-width failures stay settled. No code changes, no GitHub comments, no merge.

Findings: 1 confirmed. Saved and reloaded continuation markers now rewrite. The live answer still leaves those new ids as plain text until reload, so the continuation chips cannot be opened.

## Findings

F2 [Major] After search Continue, remapped citation ids stay plain text until reload — `/agent/repos/agent/web/src/components/chat/markdown-renderer.tsx:403`, live merge `/agent/repos/agent/web/src/components/chat/chat-thread.tsx:2203`
  Trigger: Stop a web-search turn whose chips are `[1]` and `[2]`. Continue with search on. The grown answer text becomes `Based on the sources [4][5], See continuation [4].` and the sources panel shows 6 sources.
  Contract: Continuation `[n]` markers must point at the merged source ids, and each chip must open that source. Citation chips render only for ids in the active source list (`/agent/repos/agent/web/src/components/chat/citation-rehype.ts:44`, `/agent/repos/agent/web/src/components/chat/markdown-renderer.tsx:403`).
  Consequence: While the continuation text is on screen, and after save, the answer still shows only chips `[1]` and `[2]`. `[4]` and `[5]` stay literal text, so the user cannot open the continuation sources from the answer. Original chips still open the original URLs. After reload, chips `[1]`, `[2]`, `[4]`, `[5]`, `[4]` appear, and each click highlights the matching source card.
  Evidence: Browser Continue on head `4ce7f92`. Saved GET text matched the remapped string. Visible `data-citation-id` values stayed `["1","2"]` after the continuation text appeared and after save. HTML had no `data-citation-id="4"`. After reload the same text produced chips `["1","2","4","5","4"]`. Clicking `[4]` opened `https://example.com/e1c3e278/1`. Clicking `[5]` opened `https://docs.example.org/e1c3e278/2`. Clicking original `[1]` opened `https://example.com/6a8261a0/1`. The author's search spec asserts chip ids only after reload (`/agent/repos/agent/web/tests/e2e/continue-in-place-search.spec.ts:157`).
  Fix: When Continue adds source ids, update the citation renderer so the new ids become chips on the same mounted answer.
  Verify: After search Continue, without reload, chips `[4]` and `[5]` are present and each opens the continuation source.

## Rewrite helpers

Server `rewrite_continuation_markers` and web `rewriteContinuationMarkers` returned the same output on every independent probe. Adjacent `[1][2]` became `[4][5]`. `[1][2][3]` became `[4][5][6]`. Two-digit `[10][11]` became `[12][13]`. Split chunks stayed literal until the marker or pair closed, then rewrote once. Markdown links, `[1][ref]`, `[1]: https://example.com`, inline code, fenced code, and `a[1]` stayed unchanged. An unmapped `[9]` stayed `[9]`. A remapped id was not remapped again.

The same helpers also agreed on cases the shared fixture does not name: `[1][2](https://example.com)` became `[4][2](https://example.com)`, and `[1][2][ref]` became `[4][2][ref]`. Nested `a[1][2]` became `a[1][5]`. A link or definition split after `]` briefly rewrote `[1]` to `[4]` until `(` or `:` arrived, then restored the link or definition. Those extra cases did not change the saved search-Continue answer.

## Two Continues on one answer

The fake search Continue finished in about one second, so Stop could not land on the continuation. After the first Continue, the persisted row was set back to `stopped` so the same answer could Continue again. That matches the author's API test, which marks the row stopped between Continues.

After the first Continue, saved text was `...Based on the sources [4][5], See continuation [4].` with source ids `[1,2,3,4,5,6]`. After reload, every chip opened the matching URL.

The second Continue reused the same Continue-query URLs, so the source list stayed at six items. Saved text appended a second `Based on the sources [4][5], See continuation [4].`. Because the answer had already remounted, chips `["1","2","4","5","4","4","5","4"]` were present after save and after reload. Every chip opened the matching source. Original `[1]` still opened the original URL. Continuation `[4]` and `[5]` opened the Continue URLs.

Author test `test_search_continue_stream_save_and_reload_agree` also ran two Continues and passed. Streamed merge text, saved text, and reloaded GET text agreed, and the second continuation pair remapped.

## Checked, no finding

- Adjacent rewrite on persist: saved search Continue text contains `[4][5]` and `See continuation [4].`, not `[1][5]` or `See continuation [1].`.
- After reload, every visible chip opened the source whose id matched the chip.
- Server and web helpers matched on adjacent markers, two-digit ids, split chunks, links, reference definitions, code, and `a[1]`.
- Author API Continue tests on this head: 20 passed.
- Author Playwright merge and search specs: 30 passed.

## Could not check

- GitHub `web-e2e` and `web-coverage` for `4ce7f92` were still `in_progress` at 23:18 SGT. `api` and `changes` succeeded.
- Stopping a fake search Continue from the UI. The continuation completed before Stop could land.
- Real DeepSeek or Tavily search Continue.
- Production.

## Checks run

- Head `4ce7f92`: `pytest tests/test_continue_in_place.py tests/test_continue_in_place_merge.py tests/test_continue_in_place_review.py` — 20 passed.
- Independent helper probes of the Python and TypeScript rewrite functions, including split chunks.
- Browser search Continue, chip clicks, save, and reload. Second Continue on the same answer after the row was restored to `stopped`.
- Playwright: `continue-in-place-merge.spec.ts` and `continue-in-place-search.spec.ts` — 30 passed.

## Workspace

Review probes lived under `/tmp/continue-f2-probe`. They are not part of the PR. The checkout is clean at `4ce7f92`.

---

# Check at `d491bc4`

Verdict: **accept**

Head: `d491bc40d5ec2ef71681a4e49b9b96254951d7ca` (`cursor/continue-in-place-24a3`)
Delta: `4ce7f924f89fbc615db66168dc82550b1441604d` .. `d491bc40d5ec2ef71681a4e49b9b96254951d7ca`
Base: `661ef77b726b1eb10e615d7f189464ea4fdf2f6b`

Scope: independent check of the live citation-chip fix and of the two mechanisms in that delta. F1–F7 and the local citation-width failures stay settled. No code changes, no GitHub comments, no merge.

Findings: 0 confirmed. The live chips now match the reloaded page. The remount and the refetch guard did not leave a user-visible defect in the paths this round checked.

## Live chips without reload

After one search Continue, without reload, the live chips were `["1","2","4","5","4"]`. Each chip was a button. Clicking `[1]` opened `https://example.com/6a8261a0/1`. Clicking `[4]` opened `https://example.com/e1c3e278/1`. Clicking `[5]` opened `https://docs.example.org/e1c3e278/2`.

After a second Continue on the same answer, the live chips were `["1","2","4","5","4","4","5","4"]`. Every chip opened the matching source. After the second Continue finished, the visible text and chips matched the reloaded page, and every reloaded chip opened the same URLs.

The previous F2 live-text failure is gone. New ids no longer stay plain text until reload.

## Remount when the source id list changes

Ordinary search answers already had sources and chips on the first answer paint. Later tokens kept the same answer node and the same sources panel. An open sources panel stayed open. No empty-answer flash appeared.

On Continue, the source list grew from 3 items to 6 while the continuation was still streaming. The markdown node remounted. The sources panel stayed open, the selected answer text stayed selected, and the answer did not blank.

Starting Continue still replaces the stopped assistant row with the live row. That swap closes an open sources panel, closes an open reasoning panel, drops the text selection, and can move the thread scroll. The same row swap is already in `4ce7f92`. This delta did not change it.

## Refetch that returns the pre-Continue text

A forced GET that returned the pre-Continue conversation left the grown answer on screen, including `See continuation` and chips `[4]` and `[5]`. Reload then showed the persisted grown answer.

Real server changes still appeared:

- Edit after Continue replaced the user text and dropped the continuation.
- Regenerate after Continue replaced the grown answer with a new search answer.
- Branch after Continue opened a new conversation that still showed the grown answer.
- Stop mid-continue kept `See continuation` and chips `[4]` and `[5]`.
- A Continue that failed after a partial continuation showed that partial text. Reload matched the saved row. The pre-Continue answer did not stick.
- A second tab that reopened the conversation showed the grown Continue answer.

An idle second tab did not update until the conversation was reopened. That tab has no live sync on this head.

## Checked, no finding

- Live chips after one and two search Continues, without reload, including click-to-source.
- Live page versus reloaded page after the second Continue finished.
- Ordinary search remount after sources were already on screen.
- Continue remount at the moment the source id list grew from 3 to 6.
- Stale pre-Continue GET, edit, regenerate, branch, stop mid-continue, failed Continue, and another tab.
- Author Playwright: `continue-in-place-merge.spec.ts` and `continue-in-place-search.spec.ts` — 30 passed.

## Could not check

- GitHub `web-e2e` and `web-coverage` for `d491bc4` were still `in_progress` at 23:50 SGT. `api` and `changes` succeeded.
- A fake `FORCE_ERROR:` search turn that stops before the provider error. Those turns reached `error` before Stop could land, so Continue was not offered. Failure mid-continue used a stopped search turn whose stored user text was then marked `FORCE_ERROR:`.
- Real DeepSeek or Tavily search Continue.
- Production.

## Checks run

- Independent Playwright probes against head `d491bc4` with the fake provider and direct API origin.
- Forced stale conversation GET after Continue.
- Author Playwright merge and search specs: 30 passed.

## Workspace

Review probes lived under `/tmp/continue-d491-probe`. They are not part of the PR. The checkout is clean at `d491bc4`.

# PR 493 Continue-failure review

Verdict: **revise**

Head: `7d00af252864d02e8f86fbb892783eb4792ab190`
Base: `main` `4b4df512146dfad39d7aa24a0f11b25cbb2c4e66`

Scope: independent leaf review of https://github.com/zhuocun/agent/pull/493. No code changes, no GitHub comments, no merge, no CI wait.

## Finding

F1 [Major] Retry after a Continue that already saved continuation text duplicates that text.

Trigger: Stop a `SLOW:` answer. Continue. The fake Continue path writes `…continued: ` and then fails. The stopped row keeps that prefix. Retry then Continues again. Live and saved text both become `…continued: …continued: and here is the rest of the answer.`

Evidence, conversation `57efc2f1-0a36-4ab1-863d-68756ce31dbf`:

- After the failed Continue, live text ended with one `…continued:` and showed `Streaming failed` plus Retry.
- After Retry, live status was `done`, one assistant row, text `part 0` … `part 10 …continued: …continued: and here is the rest of the answer.`
- Saved text matched that duplicate, plus the stop-race token `part 11`. Cost was `0.000074` once. Usage `used` was 3.

The same duplicate appeared when Retry failed a second time: live and saved both held two `…continued:` prefixes.

A Retry after a 400, 500, network abort, or usage-limit intercept did not duplicate, because those failures never reached the provider and never saved continuation text.

## What the skipped step did

When Continue ends with status `error`, the client now skips the post-Continue conversation GET. That GET used to replace local messages with the saved row. Hydration keeps an error only when saved status is `error`. Continue persist stores a failed Continue as `stopped` and drops the error envelope. If that GET still ran, it would clear the error footer this fix just attached.

On a 500 intercept, no conversation GET ran during the failure. Live kept the partial and the error. After reload, the saved stopped text returned and the error was gone.

On the real partial-then-fail Continue, live showed the continuation prefix and the error. Saved text also held the prefix, with status `stopped` and no error. Reload matched the saved text and dropped the error. Live was one stop token shorter than saved until reload, because Stop can persist one more `part N` after the on-screen snapshot.

## Checked, no finding on these paths

- 400, 500, network loss, and usage-limit intercepts: each kept the stopped partial, showed the matching error, and offered Retry. Usage spend stayed 0 after the intercept. Retry then grew the same row once, kept the partial, wrote one `…continued:` and the rest of the answer, and charged `0.000074` once.
- Usage-limit Retry stayed disabled for the 2 s countdown, then succeeded.
- After a 500 failure, Stop was gone. Retry started Continue. Stop during that Continue kept one `See continuation` and left the row stopped.
- Two 500 failures in a row both showed the error. The third Retry finished with one continuation.
- Switching chats during a delayed 500 left the other chat on its own partial with no error. Returning showed the first chat's saved partial and no error footer.
- A stopped Deep Research answer offered Continue. A 500 on that Continue kept the research bubble, showed `Server error`, and offered Retry. Retry started Continue and the run paused again for plan approval.
- A temporary chat hid Continue on the first and second stopped answers. Helpful, Copy, read-aloud, a second send, and Stop still worked. A direct Continue POST returned 400 `continueTurn / toolApproval are not supported on temporary chats.` The UI sent no Continue POST.
- A first-answer `FORCE_ERROR:` send still showed `Streaming failed` and Retry. Retry posted `regenerate: true`, not `continueTurn`.

## Could not check

- Author `continue-failures.spec.ts`. Ports 3000 and 8000 were in use by the review servers.
- CI for this head.
- A real quota 429, a real Continue 500, and production.
- Stopping a first-answer `FORCE_ERROR:` stream. Those turns reached `error` before Stop landed. Partial-then-fail used a stopped `SLOW:` turn whose stored user text was then marked `FORCE_ERROR:`.

## Workspace after this review

Checkout is clean at `7d00af2`. Probes lived under `/tmp/pr493-probe`. Fake-provider API and web servers were left running on ports 8000 and 3000.

# PR 493 delta check at a8d8bce

Verdict: **accept**

Head: `a8d8bce67c277df9bc904b700237b0ddceb50410`
Delta base: `7d00af252864d02e8f86fbb892783eb4792ab190`

Scope: only the delta since `7d00af25`. No code changes, no GitHub comments, no merge, no CI wait.

## Delta

Three files changed:

- `api/app/providers/fake.py` is the only non-test code.
- `api/tests/test_continue_in_place.py`
- `web/tests/e2e/continue-failures.spec.ts`

The fake Continue path now reads the trailing assistant text and emits only tokens that answer does not already hold.

## Retry request and saved partial

The browser Retry POST does not include the saved assistant text. One captured Retry body was:

```json
{"clientMessageId":"4ba85601-479a-4b0c-b974-9b23dc45b11a","tierId":"auto","text":"SLOW: tell me a long story so I can stop it","providerId":"fake","continueTurn":true,"continueInPlace":true}
```

Continue ignores that `text` field. The server loads conversation history and sends the saved assistant row to the provider. After the failed Continue, conversation `e2ded2ab-bbbf-4607-ad13-7f543eb6be3f` held this trailing assistant text:

`part 0 part 1 part 2 part 3 part 4 part 5 part 6 part 7 part 8 part 9 part 10 part 11 part 12 part 13 …continued: `

That text is the saved partial, including the continuation prefix the failed Continue wrote. The API test `test_failed_continue_in_place_keeps_original_and_allows_retry` asserts that `load_history` trailing assistant text equals that saved answer.

## Duplication

After one failure and Retry, live, saved, and reloaded answers each held one `…continued:` and one `and here is the rest of the answer.` The original `part 0` appeared once.

After two failures, the second failure added `still going.` once and kept one prefix. The later successful Retry kept one prefix, one `still going.`, and one rest sentence.

The fake change cannot hide a client or save join that already wrote the same text twice. It only chooses the next provider tokens. A duplicate already in the answer would stay in the live text, the saved row, and the reload. The new tests count the prefix on those three surfaces.

API tests named above, plus `test_repeated_continue_in_place_adds_each_call_once`, passed: 3 passed.

## Could not check

- The live provider call arguments. History was read from the same saved rows `load_history` uses, immediately before Retry.
- Author Playwright `continue-failures.spec.ts`. Ports 3000 and 8000 stayed in use.
- CI for this head.

## Workspace

Checkout is clean at `a8d8bce`. The API was restarted so it loaded the new fake provider.
