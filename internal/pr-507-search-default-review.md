---
cursor:
  subagentId: "bc-25b935c0-3dcb-5c9f-adfc-a8a4faeeaf77"
---

# Review: pull request 507, always-on Web Search

**Verdict: accept**, with B2 moved out of this pull request by the owner.

Reviewed commit `8c0ea7d31367f0744b1768a81d8b1e29b326d581` (`Check the signed-in picker when Deep Research is off`) on `cursor/web-search-stay-on-f34b`. This is the current head. An earlier pass reviewed `16f3ceb20407296fda05fd8a62937aa32abd7add`. The branch was then rebased onto main `1eb41ad` and the Deep Research test was corrected. Review only. No product edits, GitHub comments, merge, or production contact.

The owner moved B2, "Answered without live sources", to a separate pull request that lands before the new UI is released. Flag-off behaviour is unchanged. This review found no other merge blocker on `8c0ea7d`.

## Moved finding

### B2. "Answered without live sources" still appears when search was requested and no search ran

Location: `api/app/streaming/handler.py:3528-3529`, `api/app/providers/openai.py:104` and `910-918`, `web/src/components/chat/assistant-message.tsx:470-471`. This pull request does not change these files. The same marker is still on `8c0ea7d`.

Trigger: a signed-in send with `webSearch: true` on the DeepSeek-compatible route. The adapter advertises the search tool with `tool_choice="auto"`. If the model answers without calling the tool, no `Sources` event arrives. The handler then emits an empty sources frame with `requested=True`. The UI shows "Answered without live sources".

Contract: the owner asked that this line show only when a search ran and found nothing usable, and that old clients still work.

Consequence: a turn that never searched can look like a search that found nothing. Old clients still read the existing empty `requested` sources part, so the current wire stays compatible. The requested narrower rule is absent.

Evidence: the handler synthesizes the marker from `web_search and not state.saw_sources`. The adapter stops with no `Sources` event when the model emits no tool call. The pull request body says this sources line is left for a separate pull request.

Fix: mark the turn ungrounded only after a search ran and returned nothing usable. Keep the empty `requested` sources part for that case so old clients still show the line. Do not emit it when search was requested and the model never searched.

Verify: a test where search is requested, the model does not call the tool, and the answer has no ungrounded marker. A second test where a search ran and returned no usable sources still shows the marker, including after reload.

## Earlier findings

F1 is fixed. A stale tab cannot turn a saved off back into unset.

- Incidental saves omit `webSearchChoice`. `putPreferences` deletes the field from the spread preferences object and sends it only when the caller passes `on` or `off`.
- The server keeps an existing `on` or `off` when a client sends `unset`. `api/app/db/web_search_choice.py:51-53`.
- A 409 retry reloads bootstrap and does not replay the stale choice.
- The choice rule and the preference write path are unchanged between `16f3ceb` and `8c0ea7d`. The earlier live probe on `16f3ceb` stored on, then off. A PUT with `webSearchChoice: "unset"` and `webSearchDefault: false` returned 204 and left `off`. An old-client body with no choice field also left `off`. A versioned PUT with a stale token returned 409 `PREFERENCES_STALE` and left `off`.
- `tests/test_preferences.py` passed again on `8c0ea7d`.

F2, the Settings control, is not a blocker for this pull request. Settings still has no Web Search row. `saveWebSearchDefault` is the write that row can call later.

B1 from the earlier head is fixed on `8c0ea7d`. The signed-in flag-off test now waits for `web-search-toggle`. A separate guest test still waits for `web-search-guest`. Local Playwright, one worker: both tests passed.

## Rebase, guest ban, and migration

The branch now contains current main `1eb41ad` (`#503`). That commit changes `web/src/components/ui/lazy-trigger.tsx` and adds `web/tests/e2e/deferred-menu-press.spec.ts`. Those files do not overlap the search change. GitHub reports the pull request mergeable against `1eb41ad`.

The guest ban still holds.

- `web_search_allowed_for_caller` still returns false for an anonymous caller. Ordinary send still uses that gate. `api/app/routes/conversations.py:2854-2858`.
- `api/tests/test_guest_web_search.py` passed on this head, including ordinary, temporary, compare, edit, regenerate, continue, resume, Deep Research, and BYOK.
- The earlier live probe on `16f3ceb` is still the live evidence: guest bootstrap reported `webSearchAvailable: false` and `webSearchUnavailableReason: "guest"`. A guest send with `webSearch: true` returned 200, with no search status and no sources event. The guest gate files are unchanged on `8c0ea7d`.

The migration is still the single head, and the upgrade is safe for the production data shape this review could exercise.

- `alembic heads` on this checkout: `0030_web_search_choice (head)`. It revises `0029_platform_budget_reservation`, which is main's head.
- The migration file is unchanged from the earlier head. The new column is nullable. Existing true rows become on. Existing false rows stay unset. The boolean column stays NOT NULL, so the previous app can still read and write it during the deploy window. Triggers copy a boolean change into the choice and leave an unchanged false echo unset.
- Earlier timings on the same migration file: SQLite upgrade 0.030s, downgrade 0.035s, longest concurrent read 0.004s, 2002 rows. Postgres upgrade 0.045s, downgrade 0.036s, longest concurrent read 0.022s, 2002 rows. `tests/test_web_search_choice_migration.py` passed again on this head.
- Fly runs `alembic upgrade head` in the release command before new machines start. This review did not run that command against production.

## Other requested behavior

| Request | Result |
| --- | --- |
| "Answered without live sources" only when a search ran and found nothing usable, old clients still working | Missing on this pull request. The owner moved this to a separate pull request. See B2. |
| Regenerate uses the chat's current setting | Present. Glass regenerate sends the current `effectiveSearchEnabled`. The earlier Playwright run on `16f3ceb` passed "Regenerate uses the chat's current Web Search setting". Retry does the same. Continue still uses the stopped answer. Those files are unchanged on `8c0ea7d`. |
| A chat stores its choice only while it differs from the default | Present. `writeChatSearchChoice` deletes the stored slot when the value matches the default. The earlier Playwright run passed "a chat stores Web Search only while it differs from the default". |
| When the provider cannot search, the choice is kept and that state is exposed | Present for the later composer. Glass no longer clears the choice when the selected route cannot search. `composerSearchState` returns `{ kind: "provider" }` and the thread passes it to the composer. The current picker ignores that prop and still hides the toggle. |
| Flag off, today's behaviour does not change | Holds for the paths checked. Current UI still seeds from `webSearchDefault`, still writes the saved default from the composer toggle, and still does not reset tools after send. Compare still sends no search on this pull request. |

## Checks run

- `cd api && env -u DEEPSEEK_API_KEY -u OPENAI_API_KEY -u ANTHROPIC_API_KEY uv run pytest -q tests/test_guest_web_search.py tests/test_preferences.py tests/test_web_search_choice_migration.py` on `8c0ea7d` — 54 passed.
- Playwright, one worker, on `8c0ea7d`: the two Deep Research flag-off tests — 2 passed.
- GitHub checks for `8c0ea7d` were still running when this review finished. This review did not wait for them.

## Workspace

Checkout moved to `8c0ea7d31367f0744b1768a81d8b1e29b326d581` for this re-review. No product files changed.
