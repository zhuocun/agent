---
cursor:
  subagentId: "bc-9fe91220-312f-5797-9dec-acdbfa468fd1"
---

# Review: guest web search block

**Verdict: accept**

PR https://github.com/zhuocun/agent/pull/502 at `90a42537bb27868cf781c7cab1083002ab3fb68a` against `main` `91644aa71ee018a2a3e11ac114fe66575bdd552f`. Review only. No product edits, GitHub comments, merge, or production contact.

Owner decision: guests must never use web search, enforced on the server. Guest messages must still be answered without error and without claiming a search. Signed-in users see no change.

## Blockers

None.

## Search sinks, then routes

Every live search call sits behind the turn flag `web_search`.

| Sink | Where it runs | Switch |
| --- | --- | --- |
| `FakeSearchProvider.search` | `api/app/providers/fake.py` ordinary path, multi-query path, Deep Research workers, and worker `TOOL_APPROVE` draft sources | `if web_search` |
| Injected backend `search` (`FakeSearchProvider` or `TavilySearchProvider`) | `api/app/providers/openai.py` after a `web_search` tool call | `search_active = web_search and self._search_provider is not None` |
| Anthropic hosted tool `web_search_20250305` | `api/app/providers/anthropic.py` | advertised only when `web_search` is true |

`get_search_provider` in `api/app/search/factory.py` builds the fake or Tavily backend. `PROVIDER_BACKEND=deepseek` and `PROVIDER_BACKEND=openai` both use `OpenAIProvider`. `PROVIDER_BACKEND=anthropic` uses the hosted tool. `PROVIDER_BACKEND=fake` uses the fake provider. Title, memory, and compaction call `provider.complete`, which sends no search tool.

The only HTTP entry that can start a search is `POST /api/conversations/{id}/messages`. That handler sets:

```2854:2858:api/app/routes/conversations.py
        effective_web_search = body.web_search and web_search_allowed_for_caller(
            is_anonymous=user.is_anonymous,
            binding=binding,
            settings=settings,
        )
```

`web_search_allowed_for_caller` returns false whenever `user.is_anonymous` is true. Both stream producers receive that gated flag. Deep Research workers inherit it. Planner, aggregator, and verifier force `web_search=False`. Provider fallback reuses the same turn flag. `GET .../stream/{stream_id}` only replays. `GET /api/share/{token}` returns a snapshot. `GET /api/conversations/search` searches stored chats. No scheduled chat or search job exists.

A guest `webSearch: true` still answers. The fake path emits no sources and does not prepend `Based on the sources`.

## Identity

`current_user` loads the signed session cookie. A missing, bad, unknown, or expired session mints a new `User(is_anonymous=True)`. The send gate reads that row's `is_anonymous` flag. It does not trust a client field.

`POST /api/auth/upgrade` flips `is_anonymous` to false on the same user id. After that, search is allowed. `POST /api/auth/login` to a different account switches the session. The next send uses the signed-in account. Sign-out revokes the session. The next request is a new guest, and the old conversation returns 404.

A turn already accepted keeps the flag computed on that POST. A later upgrade or sign-out does not rewrite an in-flight producer. A parked turn resumes through a new POST, which recomputes the flag from the current user and the current body. Guest park, then upgrade, then resume may search because the caller is signed in. Signed-in park, then sign-out, cannot resume: 404.

## Other required checks

- Signed-in search still works. API tests spy the backend. A browser send after upgrade posted `webSearch: true` and rendered `Based on the sources [1][2]`.
- Old clients: a guest POST with `webSearch: true` returned 200 and `done`, with no sources event and no source claim. Bootstrap adds optional fields. Schema defaults keep a missing field parseable. Tier `supportsWebSearch` stays the route capability.
- Bootstrap: guest `webSearchAvailable: false`, `webSearchUnavailableReason: "guest"`. After upgrade, available true and reason null.
- Picker: desktop row is a `menuitem` named `Web search Unavailable Sign in to search the web. Sign in to search`. Arrow keys reached it. Enter opened Sign in and focused the email field. Phone sheet row is a button with the same name. Enter opened Sign in. Glass uses the same picker and showed the guest row, not the toggle.
- After create-account, the e2e kept `webSearchDefault: true` and showed the toggle checked, with no manual reload.
- History projection sends only text and reasoning. The system prefix has memory, custom instructions, and the clock. It does not tell the model it can search. A guest conversation JSON contained no `web_search` transcript.
- Removing the guest check in `web_search_allowed_for_caller` made `test_guest_ordinary_send_never_searches` fail with `AssertionError: assert ['what is rust'] == []`. The file was restored.

## Backend review

Verdict: Mergeable
Scope: PR 502 at `90a42537`; send, bootstrap, auth identity, search sinks, resume, Deep Research, share, complete(); not covered: live Tavily, live OpenAI, live DeepSeek, live Anthropic hosted search (static trace only; tests use the fake provider)

Findings
None.

Stories: no story set given
Pre-existing (not this change's findings): none confirmed
Checked, no finding: authorization on `is_anonymous` from the session user; one send gate for ordinary, temporary, compare, edit, regenerate, continue, resume, Deep Research, and BYOK; missing or expired session becomes a guest; upgrade keeps the same user; silent degrade for a guest `webSearch: true`; signed-in search still reaches the fake backend
Not applicable / Not checked: live third-party search backends
Candidates: 6 checked — 0 confirmed, 0 uncertain, 6 not substantiated
Checks run: `env -u DEEPSEEK_API_KEY -u OPENAI_API_KEY -u ANTHROPIC_API_KEY uv run pytest -q` → 1692 passed, 3 skipped, 1 xfailed; `tests/test_guest_web_search.py` plus session probes → 28 passed; mutation of the guest check → ordinary guest send failed as quoted above
Workspace: review worktree `/tmp/review-502` restored to the PR commit; local `/agent/repos/agent` left on `main`
Pending gates: GitHub `web-e2e` and `web-coverage` were still running at review time. `api` had passed.

## Frontend review

Scope: PR 502 picker, composer, bootstrap parse, upgrade refresh; live, glass, desktop keyboard, phone sheet
Findings: no confirmed defects in reviewed scope
Stories: none given
Pre-existing: none confirmed
Test gaps / suggestions: e2e covers click sign-in and preference restore. It does not cover keyboard or accessible name. Those paths passed in a live Playwright probe.
Skipped / unavailable: screen-reader speech output. Accessible name and roles were read from the accessibility tree.
Checks: guest e2e 2 passed; desktop and phone keyboard probes; glass picker; guest send omitted `webSearch`; signed-in send searched
Workspace: unchanged product tree; pending checks: GitHub `web-e2e` and `web-coverage`

## Test gaps

- Author tests do not cover missing cookie, expired session, upgrade-then-search, or sign-out. Independent probes covered those paths and passed.
- Runtime tests spy the fake backend. Anthropic hosted search is covered by the shared `web_search=False` advertisement rule, not by a live Anthropic call.
