---
cursor:
  subagentId: "bc-54f16ec0-65fa-5a6b-9c02-e6ded4b951f1"
---

# Area D preparation (research, tools, sources)

Hold is in force. Draft files already on `cursor/glass-area-d-research-51f1` at `f733202` are unfinished and untested. They are not the build. After the foundation is on `main`, start from `main` and rewrite against the mount points.

## Component breakdown

| File | Prototype surface | Current features to keep |
| --- | --- | --- |
| `tool-part-glass.tsx` | Pending approval card; research plan card; questions-before-research card | Approve/deny, plan steps and cost, optional clarify answers, reserved-key stripping, test ids |
| `subagent-panel-glass.tsx` | Deep Research card: title, worker count, cost meter, worker rows | Live workers, outcomes, nested search/tools, run-cost honesty attributes, resume/stop/fail/partial |
| `sources-panel-glass.tsx` | “N sources” with monograms; phone sheet; wide details panel | Citation `revealSource`, provenance, http(s)-only links, chosen source |
| `web-search-panel-glass.tsx` | Search lines for the work line, including failures | Live “Searching the web…”, query list, source counts, failed searches |
| `tool-group-panel-glass.tsx` | Settled tool lines for the work line | Group summary, per-run detail, failed count |
| `agentic-assistant-parts-glass.tsx` | Partial note; share-view assembly of the parts above | Partial/budget copy, ungrounded empty sources, empty-reply fallback |

Area B owns the answer and the shared work line. Area D must not draw a second work line. Settled searches and tools belong in B’s work line; D supplies the nested search and tool detail those lines expand.

Prototype states: Sources; approval; questions; plan; running research; finished partial research. Also cover stopped and failed research, and approval by keyboard and screen reader.

Fake-provider drivers already in e2e: `TOOL_APPROVE:`, `DEEP_RESEARCH: a | b`, `FAIL_WORKER`, `HOLD_WORKER`, `HOLD_SEARCH:`. Clarify needs `AGENTIC_CLARIFY_BEFORE_PLAN` and a `CLARIFY:` prompt; the Playwright BE env does not set that flag today.

## Shared changes needed

**Shell (`app-shell-glass.tsx`, shell CSS):** `detailsOpen` / `setDetailsOpen` already exist and already make the list step aside. The shell still draws no details pane. Need:

- one details landmark after the composer
- docked pane from 908 px, floating pane under 908, sheet on the phone layout
- conversation min 560 px beside the pane
- floating pane closes on conversation, toolbar or composer press or focus, and on Esc
- `--details-w` 340 / 380
- list step-aside between 908 and about 1200 already follows `detailsOpen`

Area D should fill that pane. It should not portal its own aside.

**Mount points:** on-demand imports of the six `-glass` files from `assistant-message` (area B) and from the share view (area G). `chat-thread.tsx` already passes `onToolDecision`. Citation clicks already call `sourcesPanelRef.revealSource`.

**Shared UI:** use `ButtonGlass`, `IconButtonGlass`, `SheetGlass` / `DialogGlass`, `Glass`, `useSpring` (`SPRING.panel`), `useLayout`. Do not add a second details chrome.

**Tokens / `glass.css`:** no token edits requested. Area CSS stays in one file under `:root[data-glass]`, loaded with the glass chunks.

**Test helpers:** foundation owns `shared-config.ts`. Clarify in e2e needs `AGENTIC_CLARIFY_BEFORE_PLAN=true` there, or a documented local BE override.

## Design questions

1. Dark approval/plan cards: prototype `.dark .block` is `#1a1b1f`; `--code` is `#141519`. Spec table says code is `#141519`. Which fill do approval and plan cards use in dark?
2. Partial note copy: prototype `Partial answer. 1 worker failed.` Current app and unflagged tests use an em dash. Glass can follow the prototype; confirm.
3. Work line split: confirm B renders the work-line summary and D only renders approval/plan/clarify/research cards, sources, and any nested detail B asks for.
4. Finished research at 1024 and up: prototype opens Research Details in the side panel instead of expanding the card. Spec section 4 says details open in the side panel. Confirm that click target.
5. Phone sources: prototype sheet uses grouped cells; wide inspector uses `.sc` rows. Confirm both.
6. Clarify fields: spec wants a 3 px outline at offset 0 whenever focused. Shared `.g-field` hides the ring except Increase Contrast. Area CSS can override; a shared field variant would be cleaner.

## Draft defects to discard or rewrite later

The pushed draft is incomplete: it draws its own details pane, reads `window.innerWidth`, and is not mounted. Do not review it as the area build.
