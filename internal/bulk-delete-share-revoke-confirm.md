---
cursor:
  subagentId: "bc-2917080d-7621-58d0-82a4-df85d4c325c2"
---

# Bulk delete and share-link revoke confirmation

Branch: `cursor/confirm-bulk-delete-share-revoke-25c2`
Base: latest `main` after #464 merged.

## What changed

- Bulk conversation delete asks first and names the selected count.
- Share-link revoke asks first and says the existing link stops working.
- Cancel, Escape, focus return, pending state, and failure states follow the memory and template confirmation pattern from #464.
- A bulk delete that removes only some selected conversations keeps the rest and leaves the confirmation open.

## Other first-click actions left unfixed

- Archive and bulk archive are reversible.
- Composer attachment remove drops an unsent draft, not saved stored data.

## Evidence

- Screenshots: `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/media/bulk-delete-share-revoke-confirm/`
- Local lint and build passed.
- Targeted confirmation tests passed.
- Full local e2e: 240 passed; three pre-existing citation-marker touch-target failures.
- Not merged. The user must approve.
