---
cursor:
  subagentId: "bc-a7cac0d3-62d4-548d-b81e-0ef441f99088"
---

# PR 483 main deploy

Merge SHA: `1a8e5344d98d437e79b805706c338ba56e3771b0`
Run: https://github.com/zhuocun/agent/actions/runs/51984998803
Conclusion: success.

Started 2026-12-27 01:48 SGT. Finished 2026-12-27 02:05 SGT.

The earlier PR 486 run `51982912365` on `71f02911ceee8104f7be0ea051db065dc690ddb8` was not cancelled. It completed success, including `deploy-api`, before this run deployed.

| Job | Result | Job time | Key step |
| --- | --- | --- | --- |
| changes | success | 0.0 min | |
| api | success | 4.5 min | pytest 4.0 min |
| web-e2e-shard 1/4 | success | 6.0 min | tests 5.0 min |
| web-e2e-shard 2/4 | success | 9.1 min | tests 8.0 min |
| web-e2e-shard 3/4 | success | 3.7 min | tests 2.5 min |
| web-e2e-shard 4/4 | success | 6.8 min | tests 5.7 min |
| web-e2e | success | 0.0 min | |
| web-coverage-shard 1/4 | success | 13.2 min | tests 12.4 min |
| web-coverage-shard 2/4 | success | 12.6 min | tests 11.7 min |
| web-coverage-shard 3/4 | success | 4.6 min | tests 4.2 min |
| web-coverage-shard 4/4 | success | 10.2 min | tests 9.5 min |
| web-coverage | success | 2.2 min | merge 0.4 min, floor 1.4 min |
| deploy-api | success | 1.9 min | Fly deploy 1.8 min |

Deploy log: image `registry.fly.io/olune-agent-server:deployment-01MASRCCTHY6SB193T4WTFMXDE`. `release_command` completed successfully. Both machines reached a good state. Fly printed `WARNING The app is not listening on the expected address and will not be reachable by fly-proxy.` during the second machine check, then marked that machine good.

Production checks at 2026-12-27 02:06 SGT, read-only:

- `https://olune-agent-server.fly.dev/healthz` returned 200 and `{"status":"ok"}`.
- `https://olune-agent-zhuocuns-projects.vercel.app/api/bootstrap` returned 200, `via: 1.1 fly.io`, and `Set-Cookie: sid=...; HttpOnly; Path=/; SameSite=none; Secure` on the Vercel origin. Body included `account.id` `d85ad740-7599-4ee6-be54-2494a81ecda0`.
- Apex `https://olune-agent.vercel.app/api/bootstrap` also returned 200 with a first-party `sid` cookie and `account.id`.

See also `internal/main-486-deploy.md`.
