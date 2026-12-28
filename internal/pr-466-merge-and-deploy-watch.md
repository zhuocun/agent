---
cursor:
  subagentId: "bc-90311b9e-dfdf-54a0-a2fd-99540635d787"
---

# PR 466 merge and post-merge watch

## Merge

- Rebased #466 onto `main` after #463 (`f644572`). The only conflict was `docs/design/UI_STANDARDS.md` section 15. Resolution kept the section 15 removals already on `main` and dropped C31.
- Unstacked the pull request and set its base to `main`. #465 did not merge during this work, so a second rebase was not needed.
- Squash-merged #466 from head `485b44b99accccc3ec1f34cef67ce5d54d6d6d72` after required checks passed and no review finding was open.
- Merge commit: `a7e3d99fd7c840748bb36a0f80287e90fc52975a` at 00:34 Singapore time on 2026-12-26.
- Current `main` is `9c0255eb85169fb50557c5c7e53b4141a95ee60b` (#471), whose parent is `a7e3d99`.

## Checks on the merge commit

- `a7e3d99`: `changes`, `api`, `web-e2e`, and `web-coverage` passed.
- `deploy-api` job `160198692462` (run `51815311639`) started at 00:58 Singapore time and was cancelled at 00:59 Singapore time. The log shows the image build and the release command completed, then machine updates started. One machine reached a good state. The job then logged `##[error]The operation was canceled.`
- The cancel happened when #471 landed on `main` and its `deploy-api` job started.

## Checks on current main

- `9c0255e`: `changes`, `api`, `web-e2e`, and `web-coverage` passed.
- `deploy-api` job `160199253882` (run `51815495097`) failed at 01:00 Singapore time.
- Quoted error: `Error: failed to acquire leases: Unrecoverable error: Machine 784539dc154348 changed while acquiring leases, rerun the deploy`
- The image build reused cache. The release command completed successfully. The failure is a machine-lease race with the overlapping cancelled deploy, not a defect in #466.
- Vercel status on `9c0255e`: `Deployment has completed`. Production HTML on both `https://olune-agent.vercel.app/` and `https://olune-agent-zhuocuns-projects.vercel.app/` references `dpl_4cjNrCPDSmqM9CzDgxYnzsHWgMXi`.

## Smoke tests

Run at 01:01 Singapore time.

- `GET https://olune-agent-server.fly.dev/healthz` returned 200 `{"status":"ok"}`.
- `GET https://olune-agent-zhuocuns-projects.vercel.app/api/bootstrap` returned 200, `via: 1.1 fly.io, 1.1 fly.io`, and `Set-Cookie: sid=...` on the Vercel origin.
- `flyctl` is not installed in this environment, so the live Fly image identity is unverified.

## Action not taken

- No re-run of `deploy-api`, no fix push, and no rollback. A re-run needs approval.
