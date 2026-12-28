---
cursor:
  subagentId: "bc-a7cac0d3-62d4-548d-b81e-0ef441f99088"
---

# PR 486 main deploy

Merge SHA: `71f02911ceee8104f7be0ea051db065dc690ddb8`
Run: https://github.com/zhuocun/agent/actions/runs/51982912365
Conclusion: success. The later PR 483 push did not cancel this run.

Started 2026-12-27 01:30 SGT. Finished 2026-12-27 01:48 SGT.

| Job | Result | Job time | Key step |
| --- | --- | --- | --- |
| changes | success | 0.0 min | |
| api | success | 4.2 min | pytest 3.8 min |
| web-e2e-shard 1/4 | success | 7.4 min | tests 6.2 min |
| web-e2e-shard 2/4 | success | 8.9 min | tests 7.8 min |
| web-e2e-shard 3/4 | success | 3.3 min | tests 2.2 min |
| web-e2e-shard 4/4 | success | 6.7 min | tests 5.6 min |
| web-e2e | success | 0.1 min | |
| web-coverage-shard 1/4 | success | 8.0 min | tests 7.5 min |
| web-coverage-shard 2/4 | success | 12.2 min | tests 11.5 min |
| web-coverage-shard 3/4 | success | 3.8 min | tests 3.3 min |
| web-coverage-shard 4/4 | success | 11.4 min | tests 10.8 min |
| web-coverage | success | 2.5 min | merge 0.2 min, floor 1.4 min |
| deploy-api | success | 2.0 min | Fly deploy 1.9 min |

Deploy log: image `registry.fly.io/olune-agent-server:deployment-01MASQBYX4AMXYTEXEN2VAM2PX`. `release_command` completed successfully. Both machines reached a good state. Fly printed `WARNING The app is not listening on the expected address and will not be reachable by fly-proxy.` during the second machine check, then marked that machine good.

Production checks at 2026-12-27 01:51 SGT, read-only:

- `https://olune-agent-server.fly.dev/healthz` returned 200 and `{"status":"ok"}`.
- `https://olune-agent-zhuocuns-projects.vercel.app/api/bootstrap` returned 200, `via: 1.1 fly.io`, and `Set-Cookie: sid=...; HttpOnly; Path=/; SameSite=none; Secure` on the Vercel origin. Body included `account.id` `6a54cac1-81f2-4edb-958b-a7fe803e022e`.
- Apex `https://olune-agent.vercel.app/api/bootstrap` also returned 200 with a first-party `sid` cookie and `account.id`.

PR 483 merge SHA `1a8e5344d98d437e79b805706c338ba56e3771b0` started run 51984998803. That run was still in progress when these 486 checks ran.
