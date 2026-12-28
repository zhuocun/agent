---
cursor:
  subagentId: "bc-2917080d-7621-58d0-82a4-df85d4c325c2"
---

# Memory and template delete confirmation

PR: https://github.com/zhuocun/agent/pull/464
Branch: `cursor/confirm-memory-template-delete-25c2`
Head: `0fb5d4870f77919f10bbd18ece2fad4bb3ecd161`

## Choice

Confirm, not undo. Conversations, projects, tags, keys, and accounts already ask first. Memory facts and templates have no restore API, so undo could not put the same record back after the dialog closed, the page reloaded, or the request failed.

## Other saved-data deletes left unfixed

- Bulk delete of selected conversations still deletes on the first click (`sidebar-bulk-delete`).
- Removing a public share link still revokes on the first click.

## Evidence

- Desktop and phone screenshots: `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/media/memory-template-delete-confirm/`
- Local e2e: 221 passed; three pre-existing citation-marker touch-target failures.
- CI: api, web-e2e, and web-coverage passed. deploy-api skipped on the pull request, as expected.
- Mergeable state: clean. No review comments.
- Not merged. The user must approve.
