---
cursor:
  subagentId: "bc-4b908c13-b9fc-59ae-8d0e-e8e6fccecef5"
---

# Guest web search block

PR: https://github.com/zhuocun/agent/pull/502
Branch: `cursor/guest-web-search-block-cef5`
Head: `fac23c14dff0ab3de205b0cccbd999c3aeaf063d`
Base: `91644aa` on `main`
CI: green on `fac23c14dff0ab3de205b0cccbd999c3aeaf063d`. Required checks `api`, `web-e2e`, and `web-coverage` passed. Mergeable state is clean. Do not merge from this worker.

## Shared gate

Every HTTP send that can search goes through `POST /api/conversations/:id/messages`. That handler computes `effective_web_search` with `web_search_allowed_for_caller` in `api/app/providers/tiers.py`. Guests always get `False`. The handler, Deep Research workers, and both stream producers inherit that flag. Planner, aggregator, and verifier already force search off.

Hosted provider search and the injected search backend both sit behind the same `web_search` flag.

## Paths closed

- Ordinary send
- Temporary chat
- Compare (two temporary sends on the same messages endpoint)
- Edit
- Regenerate
- Continue
- Resumed turns, including tool-approval resume and Deep Research worker approval
- Deep Research and its workers
- Guests who try to bring their own API key (`PUT /api/account/byok` is 403 for guests; a seeded key still cannot search)

A guest `webSearch: true` still answers. The answer has no sources and does not claim to have searched. Old clients do not get an error.

## Bootstrap and UI

Bootstrap adds `webSearchAvailable` and `webSearchUnavailableReason: "guest"`. Defaults keep old clients parsing. Tier `supportsWebSearch` stays the route capability so the guest row can show instead of hiding the control.

The shared model/mode picker shows Web search as Unavailable with Sign in to search. Both the current UI and the glass UI use that picker. Creating an account refreshes bootstrap in place and keeps the saved preference. Signing into a different existing account still uses the existing full reload; after that reload, search is available.

## Deep Research

On the fake provider with tools and agentic mode on, a guest Deep Research turn finished `done` with no sources. Workers still ran and the aggregator synthesized their findings. Those findings were ungrounded canned text, not live sources. Recommendation: keep Deep Research available to guests, block its searches, and leave a later product choice if Deep Research must mean live sources. It remains useful for stable knowledge questions and weak for current events.

## Tests

`api/tests/test_guest_web_search.py` covers bootstrap plus every path above, guest vs signed-in, and spies the search backend. A fail-without-change probe removed the guest check and `test_guest_ordinary_send_never_searches` failed with the search query recorded.

`web/tests/e2e/guest-web-search.spec.ts` covers the guest row, create-account without a manual reload, and the saved preference.

Local: ruff, mypy, pytest 1684 passed / 3 skipped / 1 xfailed with provider keys unset; web lint and build; related Playwright specs passed with one worker. `touch-targets.spec.ts` citation-width checks failed on this machine on `main` with the same measurements.

## Screenshots

- `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/media/guest-web-search/guest-picker.png`
- `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/media/guest-web-search/signed-in-picker.png`

## Reviewers

The only repository collaborator is `zhuocun`, who is also the pull request author. No review request was sent.
