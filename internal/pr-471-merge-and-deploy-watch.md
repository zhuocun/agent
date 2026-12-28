---
cursor:
  subagentId: "bc-2917080d-7621-58d0-82a4-df85d4c325c2"
---

# PR 471 merge and post-merge watch

## Merge

- I did not merge #471. No subagent of mine merged it or enabled auto-merge.
- GitHub records `merged_by` as `zhuocun` and `auto_merge` as null.
- Merge commit: `9c0255e` at 00:35 Singapore time.

## Checks

- PR head `d3653c5`: `api`, `web-e2e`, `web-coverage`, and Vercel preview passed. `deploy-api` skipped, as expected on a pull request.
- Main `9c0255e`: `api`, `web-e2e`, and `web-coverage` passed.
- Main `deploy-api` failed at 01:00 Singapore time.
- Quoted error: `Error: failed to acquire leases: Unrecoverable error: Machine 784539dc154348 changed while acquiring leases, rerun the deploy`
- The previous main commit `a7e3d99` (#466) started `deploy-api` at 00:58 Singapore time. That job was cancelled at 00:59 Singapore time when #471's deploy entered the `deploy-api` concurrency group.
- #471 changed only frontend files and one docs line. The Fly image build reused cache. The release command succeeded. The failure is a machine-lease race with the overlapping deploy, not a defect in #471.

## Production

- Vercel status on `9c0255e`: `Deployment has completed`. Production HTML references `dpl_4cjNrCPDSmqM9CzDgxYnzsHWgMXi`.
- `GET /healthz` returned 200 `{"status":"ok"}`.
- Frontend proxy `/api/bootstrap` returned 200, `via: fly.io`, and a first-party `sid` cookie.

## Action not taken

- No re-run, fix, merge, or rollback. A re-run of `deploy-api` needs approval.
