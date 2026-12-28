---
cursor:
  subagentId: "bc-25b935c0-3dcb-5c9f-adfc-a8a4faeeaf77"
---

# Review: Web Search stay-on default

**Verdict: revise**

Branch `cursor/web-search-stay-on-f34b` at `29fed0fb73d986ae186ef4e4dba515ffe81f16e7` against main `91644aa`. Review only. No product edits, GitHub comments, merge, or production contact.

## Blockers

### F1. A stale preferences save turns an explicit off back into unset, and the new UI then searches

Location: `api/app/db/web_search_choice.py:48-49`, `web/src/lib/apiClient.ts:470-476`, `web/src/components/chat/chat-thread.tsx:3774-3776`, `web/src/lib/web-search-seed.ts:20-21`.

Trigger: Tab A loads bootstrap while the choice is unset. Tab B turns Search on, then off, in the current UI. Stored choice becomes `off`. Tab A then changes Send on Enter. `putPreferences` spreads the whole preferences object, including the stale `webSearchChoice: "unset"`. The server accepts any present choice over the boolean-change rule. After the save, bootstrap reports `unset`. A later glass visit treats unset as on and sends `webSearch: true`.

Contract: the owner asked that a later explicit off is remembered. The background note says a new client that sends `webSearchChoice` keeps that explicit choice. An incidental save is not that choice.

Consequence: the remembered off is lost. The new UI searches on the next default send. The current UI still seeds from `webSearchDefault: false`, so the current UI stays off until the user opens the new UI.

Evidence:

- Browser probe `stale_tab_unrelated_save_after_off`: after the other tab stored off, the stale tab PUT `webSearchDefault: false`, `webSearchChoice: "unset"`, `sendOnEnter: false`. Bootstrap then returned `webSearchChoice: "unset"`.
- API probe `stale_echo_unset_after_off` stored unset. The versioned path returned 409, then the front-end-style retry of the same unset snapshot stored unset again (`stale_unset_retry_after_off`).
- The same tab, after a fresh load, echoed `off` on an unrelated save and left off in place (`current_ui_on_then_off_then_unrelated_save`).

The boolean-change rule holds only when the client omits `webSearchChoice`. The shipped front end does not omit it. A first save with `updatedAt: null` also skips the stale-token check, so the stale unset write can land with no 409.

Fix: treat `webSearchChoice` as an explicit write only when the client means to change the saved default. Incidental saves should omit the field, the same way old clients omit it. On a 409, reload preferences before retrying. Do not replay a stale snapshot.

Verify: a test that stores off, then PUTs an unrelated save whose body still carries `webSearchChoice: "unset"` from an older bootstrap, and asserts the stored choice stays `off`. A browser test with two tabs should fail on this revision.

### F2. Settings has no Web Search default control

Location: `web/src/components/chat/settings-dialog.tsx` (no search control), `web/src/components/chat/chat-thread.tsx:3873-3884`.

Trigger: a signed-in user opens Settings in the new UI and looks for the saved Web Search default.

Contract: the owner asked that a user can turn Search off for one chat or change the default in Settings.

Consequence: in the new UI the composer toggle writes only the per-chat client choice. The saved default stays unset, which the new UI treats as on. The user cannot change that default in Settings. The current UI composer still writes the saved default, which is a leftover path, not the requested Settings control.

Evidence: the glass Settings dialog text contains no “search” string. Settings source has no Web Search row. Glass e2e never opens Settings for this default.

Fix: add a Settings control for the three-state default, or for on and off if the owner accepts that unset is only the migration start. The control must write `webSearchChoice`, not only the boolean.

Verify: a signed-in glass session opens Settings, sets the default off, reloads a new chat, and the composer starts with Search off. That test fails on this revision.

## Migration and triggers

Upgrade and downgrade ran on SQLite and on Postgres 16.

- Existing false became unset. Existing true stayed on.
- SQLite, 2002 rows: upgrade 0.040 s, downgrade 0.037 s, longest concurrent read 0.019 s.
- Postgres, 2002 rows: upgrade 0.054 s, downgrade 0.049 s, longest concurrent read 0.026 s.
- Old boolean-only insert of false stayed unset. Insert of true became on.
- An unchanged false echo left unset. Current UI on then off in the deploy window stored off.
- An old false echo after explicit off left off.
- Downgrade dropped the choice column. On stayed true. Off and unset stayed false.

Fly runs `alembic upgrade head` in `release_command` before new machines start. Old app code therefore runs on the new schema. Old code reads and writes only `web_search_default`. The new nullable column does not break that.

Triggers are justified for that window and for a rollback to the old server. Without triggers, an old-app write of false left `web_search_default=false` and `web_search_choice=true` on both engines. The new app would then read on. A simpler app-only rule cannot see those old writes.

Keep the triggers until the old server can no longer write the boolean alone, and until rollback to that server is closed. After that, drop the triggers in a later migration. The new app already writes both columns.

Side effect while triggers remain: a new-app write of unset while the stored boolean is true becomes off, because the update trigger copies the boolean. Probe `write_unset_while_on` stored off on both engines. That path is the stale unset echo after on, or any write of unset while on.

New account rows: bootstrap does not insert a preferences row. The first PUT creates one. Guest upgrade keeps the same user id and kept explicit off. Export included `webSearchChoice: "off"`. Delete removed the row. The next bootstrap was a fresh guest with unset.

API pytest and Playwright `init_test_db` build schema with `create_all`, so those suites never install the triggers. The migration test does. CI has no Postgres, and `psycopg` is not a project dependency, so the Postgres migration test skips in CI.

## Boolean-change sequences

The rule in `resolve_choice` is: a present `webSearchChoice` wins; otherwise true means on; false while the stored boolean is true means off; false while the stored boolean is already false leaves unset or off.

| Sequence | Result |
| --- | --- |
| Current UI, omit choice, false echo on unset | stays unset |
| Current UI, omit choice, on then off | stores off |
| Current UI, omit choice, false retry after off | stays off |
| Current UI toggle on then off, then unrelated save after reload | stays off; the live PUT echoed `off` |
| Old boolean echo after explicit off | stays off |
| Stale tab echoes `unset` after off | **off becomes unset (F1)** |
| Versioned stale unset retry | **off becomes unset (F1)** |
| Two unversioned PUTs, false and true | last writer wins; this run stored off |
| Concurrent boolean writes on SQLite / Postgres | last writer wins; trigger follows the boolean |
| Incoming `off` with boolean true | choice wins; stored off |

An explicit off is lost when a client sends `webSearchChoice: "unset"` after that off. The new UI then treats unset as on.

An incidental false write is not recorded as off when the client omits `webSearchChoice`. The current UI toggle now sends `on` or `off` on purpose. An unrelated save after a fresh load echoes the stored choice, which is safe. An unrelated save from a stale tab is F1.

Retries of the same omitted-choice false write are safe. Retries of a stale unset snapshot are not.

## Current UI search

Until the new UI flag is on, signed-in unset still seeds from `webSearchDefault`, which is true only for on.

Browser probes on this revision:

- Guest, current UI: toggle absent, send had no `webSearch`.
- Signed-in, current UI, unset: toggle off, first and second send had no `webSearch`.
- Signed-in, glass: toggle on, send had `webSearch: true`, stored choice still unset.

No current-UI request in those probes searched when it would not have searched on main. Guest toggle hiding is the requested guest rule. Server-side guest ban is out of scope.

Glass compare now sends search. Current UI compare still omits it.

## Per-chat choice

Glass e2e, 19 passed with one worker: stay-on after send, per-chat off and on, draft reload, reload with no draft, chat switch, temporary chat memory with no storage, compare, regenerate, continue, edit, retry, guest hide.

Browser probe: glass first send searched; turning Search off stayed off after switch-back and reload; a new chat started on; sign-out left `olune.chatSearch` in localStorage under the previous account key. Guest after sign-out had no toggle. Owner keys isolate accounts. Leftover storage is untidy. It did not restore the previous account’s choice onto the guest.

`handleNewChat` seeds from preferences, then applies a stored new-chat choice when one exists. Temporary leave clears in-memory choices.

## Tests

These fail on main when copied onto `91644aa`:

- `test_false_echo_keeps_unset_and_on_to_off_is_explicit`: `KeyError: 'webSearchChoice'`
- `test_explicit_choice_is_kept_after_a_later_boolean_echo`: `KeyError: 'webSearchChoice'`
- `test_sqlite_upgrade_and_downgrade_with_existing_rows`: `Can't locate revision identified by '0030_web_search_choice'`

On this revision those tests pass. The two preference tests omit `webSearchChoice`, so they prove the old-client path and miss F1.

Glass stay-on tests would fail on main because main still turns Search off after send when the glass flag is on.

Missing:

- A test that the shipped front end’s echoed `webSearchChoice` cannot undo off.
- A two-tab or stale-retry test.
- A Settings default test.
- Trigger coverage in API pytest. `create_all` skips Alembic.
- Postgres migration in CI.

Local Playwright with two workers hit `sqlite3.OperationalError: database is locked` and two unrelated timeouts. The same two tests passed with `CI=1` and one worker. That flake is the local worker count, not this change.

## Other notes

- `web-search-seed.ts` treats a missing choice plus boolean false as off. If the new front end arrives before the new API, glass would start Search off for unset users until the API ships. Same-push deploy still has that order risk.
- Concurrent unversioned preference writes remain last-writer-wins, as before.
- Guest server enforcement is a separate change, as requested.

## Checks run

- `tests/test_web_search_choice_migration.py`: 2 passed. SQLite and Postgres timings above.
- Preference choice tests on this revision: passed.
- The same new tests copied onto main: 3 failed, as listed.
- Glass `thread-behaviour-glass.spec.ts`: 19 passed, one worker.
- Isolated SQLite and Postgres probes, API sequence probes, and browser probes described above.

Workspace: review checkout stayed detached at `29fed0fb`. No product files changed.
