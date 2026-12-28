# Building an area of the new UI

For every worker that builds an area. Your own message names your area, files and branch.

## Standard

The result must match the approved design exactly. The authority is `docs/web-redesign/index.html` (the working prototype) and `docs/web-redesign/build-spec.md`, both in this store. Read the build spec's sections 1 to 9 and 13 before you start. `internal/web-redesign-inventory.md` lists the features that must keep working. `plans/web-redesign.plan.md`, section "Decisions", lists zhuocun's decisions and wins over older text.

Don't invent design. Where the design is silent, contradicts itself or can't work as drawn, choose the closest existing pattern, carry on, and list it as a design question in your report.

## Hold: shared foundation first (zhuocun, 2026-12-27)

Don't write area code until the coordinator says the foundation is on `main`: shared components and their remaining interactions, chat thread split, chat behaviour, shell and notices, and the mount points. Until then do read-only preparation only. This hold overrides "Starting point" below; when it lifts, start from `main`.

## Starting point

You start from `cursor/glass-shell-notices-9113`: flag, tokens, glass, springs, shared components and shell. It lacks the latest shared component fixes and the chat behaviour changes. bc-4b938c1e is building `cursor/glass-integration-9113`, which has all of it plus one on-demand mount point for each `-glass` file. You will be told when it is ready; then move only your own commits onto it. Until then, build and test your components in your own files, and use a temporary mount that you don't commit where you need the real app.

## Rules

- Create `-glass` files beside the current ones. Leave the current files as they are, and never change what people see with the flag off.
- Edit only the files your message gives you, your `-glass` files and your own `*-glass.spec.ts`. Put styles for your area in one CSS file of its own, scoped under `:root[data-glass]`, not in `glass.css`. Tell me if that can't load on demand.
- To change shared components, tokens, `glass.css`, the shell or `chat-thread.tsx`, send me the exact change you need. Don't copy or work around a shared component. Known shared faults being fixed on PR 490: phone menu glass is drawn wrong, sheets ignore height changes, and part-height sheets block mouse clicks on controls.
- Use `Glass`, `useSpring`, `useLayout` and `components/ui/*-glass`. Never write `backdrop-filter` or read the window width yourself.
- Keep existing test ids, accessible names and every current feature. Load your files on demand, and keep token streaming free of layout work outside the streaming message.
- Imports go at the top of the file. Switches over unions end in a `never` check.

## Before you report

- Compare with the prototype side by side at 390, 768, 1024, 1280 and 1440, light and dark, touch and mouse, for every state listed for your area. Measure bounds, spacing, type, colour and motion instead of judging by eye, and look at the screenshots.
- Use each control for real with touch, mouse and keyboard, including interrupting animations and resizing while something is open.
- Check AX5 text, Reduce Motion, Reduce Transparency, Increase Contrast and forced colours, in Chromium and WebKit.
- Tests must measure what is drawn in the real app (bounds, on screen, not covered, focus), not only state, and must fail without your code.
- Run lint, build, the bundle size check and your own specs. Don't run the full e2e suite; CI does.

Commit in logical steps and push your branch. **Don't open a PR** until I ask: the foundation must be on `main` first, and this keeps CI free. Never name AI models in commits or code.

Report: branch and head, what is done, any measured difference from the design that is left, design questions, changes you need in files you don't own, and what you could not check. Keep it short.
