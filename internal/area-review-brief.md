# Review brief for the ten area PRs

One reviewer covers both code and design fidelity for one area PR. Read `area-prep-notes.md` ("Working rules for every area" and the area's section) and build-spec section 15 in `docs/web-redesign/` first.

Review only: no push, no PR comment, no merge. Run any subagent only on grok-4.7, reasoning_effort high, speed default. No model names in anything you write to the repository.

## Design fidelity

Run the PR and the approved prototype (`docs/web-redesign/index.html`) side by side with the same content. Measure, do not judge by eye alone: position, size, spacing, radius, font, colour, material and motion.

- Phone 390, tablet 820, wide 1440; Light and Dark; Chromium and WebKit; `?glass=1`.
- Every state the design shows for this area, plus loading, empty, error, slow, long text and long lists.
- Save paired screenshots under `media/area-review/<area>/` in the Project store.
- A difference is a finding unless the build-spec allows it, or the element belongs to another area.

## Code and behaviour

- Only the area's own files changed. No shared file, mount or other area's file.
- Flag off: same look, behaviour and requests as `main`; first load at most 380 KB gzip, and no glass chunk loaded.
- The glass chunk failing or arriving late leaves a working page: no lost text, focus, scroll position or duplicate elements.
- Every existing function still works: compare with the current component, prop by prop.
- Keyboard, focus order and return, screen reader names and roles, 44 px touch targets on the phone, contrast, reduced motion and reduced transparency.
- No account data shown before the session is confirmed. No new injection risk in rendered content.
- Tests check real behaviour, fail without the change, and are deterministic.

## Verdict

Accept or revise. Blocking: a lost or broken function, wrong or leaked user data, any flag-off change, an accessibility failure, a clear mismatch with the design, or a flaky test. List smaller points separately as non-blocking, so the author can fix them in the same round. Give all findings in one pass.

Write the report to `internal/area-review-<area>.md`, naming the head you checked. Then send the coordinator the verdict, the blocking findings and the full head SHA.
