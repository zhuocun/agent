---
cursor:
  subagentId: "bc-b376099a-5f8a-5e11-be31-08cb8e956e4c"
---

# Live search label flake

## Ruling

A real user on production can still see that a search is in progress. The coverage failure is a test race. The product path was left unchanged.

## Evidence

- Latest `main` at the start of the fix was `34c78f22738ecd0e6b95ff94f6316db3eec1330d`.
- The failing coverage run on `4b4df51` finished the fake search turn in 555 ms and 560 ms. The first attempt failed with `expect(locator).toBeVisible()` for `Searching the web…`. The retry saw `data-status` `done`.
- Playwright end-to-end tests call the API directly through `NEXT_PUBLIC_API_BASE_URL`. They do not use the production rewrite.
- PR 484 defers the markdown renderer until send. The search panel is a static import in `assistant-message.tsx`.
- A live production search on `https://olune-agent-zhuocuns-projects.vercel.app` streamed in several chunks. From about 4.2 s after send, the assistant bubble showed `Web search 1 query … · searching…` while `data-status` was `streaming`. The turn later reached `done`. The exact phrase `Searching the web…` did not appear in that production dump. The live row still showed the searching state.
- Local `next start` through the rewrite delivered one fake-search body after the turn ended, and the searching label never painted. That local rewrite path is not the Playwright path, and it is not the live Vercel measurement above.

## Fix

- Pull request: https://github.com/zhuocun/agent/pull/495
- Branch: `cursor/hold-search-status-6e4c`
- Head: `5de531e60d03e1e97a0649ab683d19250416a8f5`
- `HOLD_SEARCH:` keeps the fake single-search label active for 8 seconds in the test environment.
- `streaming.spec.ts` and `web-search-panel.spec.ts` send that marker. The assertions are unchanged.
- The multi-query search test waits only for `done`, so it was left alone.
- No retries, longer timeouts, or looser checks were added.

## Local verification

- API: ruff, mypy, and pytest passed. Pytest: 1663 passed, 3 skipped, 1 xfailed.
- Web: `pnpm lint` and `pnpm build` passed.
- Coverage, retries 0, workers 1: both live-search tests passed. Three repeats of each test passed. Three repeats of the same assertions with 4x CPU throttle passed.

## CI

CI on pull request 495 was still running when this note was written. Do not merge.
