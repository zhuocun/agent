---
cursor:
  subagentId: "bc-b376099a-5f8a-5e11-be31-08cb8e956e4c"
---

# PR 484 main deploy

Merge SHA: `4b4df512146dfad39d7aa24a0f11b25cbb2c4e66`
Subject: `Lighten the first load of the web app (#484)`
Merged by zhuocun at 2026-12-27 04:10 SGT.
Pre-merge head: `360b253d762379028f4737bb51cad68a18d68d58`
Tree: `2972eb37c8dd56619fa47ead083de1749dad7596` (same tree as the accepted head).

CI run: https://github.com/zhuocun/agent/actions/runs/52002041796
Conclusion: failure. Started 2026-12-27 04:10 SGT. Updated 2026-12-27 04:26 SGT.

| Job | Result |
| --- | --- |
| changes, api, all four web-e2e shards, web-e2e | success |
| web-coverage-shard 1/4, 2/4, 3/4 | success |
| web-coverage-shard 4/4, web-coverage | failure |
| deploy-api | skipped |

The API deploy job did not run. Vercel reported `Deployment has completed` for this SHA at 2026-12-27 04:10 SGT. Deployment id `dpl_FR8B7fCbEbFgc3zmH65VNLBxiGvK`.

## Coverage failure

Job `160784415152`, `web-coverage-shard (4/4)`. One test failed both attempts. 120 other tests in that shard passed.

Test: `web/tests/e2e/streaming.spec.ts:161`, `web search: status line shows while streaming, sources render after done, sources part persists`.

First attempt, 19.5 s, error at line 224:

```
Error: expect(locator).toBeVisible() failed
Locator: getByTestId('assistant-message').last().getByText('Searching the web…')
Expected: visible
Timeout: 15000ms
Error: element(s) not found
```

Retry, 22.7 s, error at line 221:

```
Error: expect(locator).toHaveAttribute(expected) failed
Locator: getByTestId('assistant-message').last()
Expected pattern: /submitted|streaming/
Received string: "done"
Timeout: 15000ms
```

The server finished both turns. First attempt conversation `851e6861-a067-429d-8137-7156dab00931`, `turn_ms` 555, `turn.done` at 2026-12-26T20:18:09.659Z. Retry conversation `04a0da41-e0b5-44fb-a8ae-4675f07a78b5`, `turn_ms` 560, `turn.done` at 2026-12-26T20:18:32.617Z. A search turn of about 550 ms matches the fake provider hold. The later tests in the same shard, `web-search-panel.spec.ts:21` and `:58`, passed and also look for `Searching the web…`.

The same streaming test passed on:

- PR coverage for `360b253`, shard 4/4, 4.5 s, run `52000090573`
- previous main `1a8e534` coverage shard 4/4, 5.0 s, run `51984998803`
- this merge's production-build e2e shard 4/4, 3.3 s, job `160784415151`

Local coverage repeats on `360b253`, retries 0: 8 passed with 2 workers, then 16 passed with 1 worker. The CI miss did not repeat here.

The fake provider keeps the active label for 350 ms in test, then the page shows `Searched the web` while the turn can still be `streaming`. A late first paint can miss `Searching the web…` and still see `data-status="streaming"`. A later check sees `done`. That matches the two CI errors. A local sampler with search on saw the settled panel text `Web search 1 query · 3 sources` and did not catch the active phrase between 16 ms samples.

No code was changed.

## Production, read-only, 2026-12-27 04:27 SGT

- `https://olune-agent-server.fly.dev/healthz` returned 200 and `{"status":"ok"}`. `via: 2 fly.io`.
- `https://olune-agent-zhuocuns-projects.vercel.app/api/bootstrap` returned 200, `via: 1.1 fly.io`, and `Set-Cookie: sid=...; HttpOnly; Path=/; SameSite=none; Secure` on the Vercel origin. Body `account.isAnonymous` was true.
- Live `/` HTML, deployment `dpl_FR8B7fCbEbFgc3zmH65VNLBxiGvK`, has 20 scripts. Node `gzipSync` total 372332 bytes (363.6 KB). Node `brotliCompressSync` total 322767 bytes (315.2 KB). CSS gzip 26812 bytes (26.2 KB). Branch gate after the click-hold fix was 363.7 KB gzip and 315.3 KB brotli, CSS 26.1 KB. Pre-merge main in `first-load-perf-pr.md` was 571427 bytes gzip and 483095 bytes brotli. The strings `streamdown` and `settings-dialog` are absent from those first-load scripts.
- Fresh guest session, no conversation POST: the model menu opened, the account menu opened, and the Settings dialog showed `Platform credits`. Screenshots: `/opt/cursor/artifacts/prod-guest-menu.png`, `/opt/cursor/artifacts/prod-guest-settings.png`.
