---
cursor:
  subagentId: "bc-ab9a59fb-6ad4-5cd1-95ee-a2730b4ef498"
---

# Area F prep: compare

Hold is in force. Three unfinished files were written before the hold, then committed and pushed on `cursor/glass-compare-f498` at `c2e4bbc`. They are not mounted. When the foundation is on `main`, start from `main` and do not continue from this branch.

## Component breakdown

- `compare-view-glass.tsx`: owns the two-column surface, fan-out, `stopAll`, and `setCompareOpen(true)` while mounted. Phone: one answer at a time with a switch; both columns stay mounted so the hidden stream keeps running. Wide: two columns up to 1160 px, one scroll, question above the pair. Empty state, stale-model notice, phone Change Models.
- `compare-column-glass.tsx`: one `useApiStream` per column, same `isTemporary` invariant as today. States: waiting, streaming, done, stopped, failed. Stopped or failed keeps any text, shows the design note and Try Again for that column only. With no text there is no Copy and no model line.
- `CompareTierBar` glass export: current `chat-thread.tsx` still mounts this above the composer. Design moves model choice into the phone sheet, the wide column pills, and the composer pill. Keep the export so the lazy compare module stays a drop-in.
- `compare-glass.css`: area styles under `:root[data-glass]`. Next.js will not take a global CSS import from these client files, so the file has to load on demand another way, or foundation has to allow the import.
- `compare-glass.spec.ts`: Compare models; Compare, stopped early; one side failing while the other continues; stop one or both; very different answer lengths; both sides streaming. Keep current test ids: `compare-view`, `compare-column`, `compare-column-tier`, `compare-tab`, `compare-tier-bar`, `compare-slot-0`, `compare-slot-1`.
- Answers inside a column keep using current `AssistantMessage` and `UserMessage` until area B's glass files exist. Do not edit those files.

## Shared changes needed

- `chat-thread.tsx`: pass `compareOpen={compareMode}` into `AppShell`. Mount the glass compare files when the flag is on. Pass `modelTiers`, `compareTierIds`, `onSelectTier`, and `onExit`. Stop rendering the current `CompareTierBar` above the composer when the flag is on. Changing models today calls `resetCompareTurn()`; the prototype keeps the current answers until the next send.
- `app-header-glass.tsx`: phone Compare is its own screen with Back to chat and the title Compare. Wide Compare replaces the chat title with Close Compare, and hides Share and the chat menu. Header does not read compare state today except `compareOpen` for layout.
- Shell: `AppShell` already accepts `compareOpen`, and `useLayout` already hides the list when Compare needs 700 px. Phone Back, swipe back, and overlay history for Compare are not wired. `use-overlay-history.ts` has no compare entry. Spec: Back closes the top layer, then leaves the chat; the address stays `/`.
- Composer (area C) and `chat-thread.tsx`: in Compare the prototype hides Plus, shows the pill `Fast + Pro` with accessible name `Models being compared. Change.`, and opens the same Compare Models sheet. Dictate is off; Send stays available with an empty draft only as a disabled send.
- On-demand load: `loadCompareView` in `lazy-overlay.ts` still imports `compare-view`. Foundation mount points should import `compare-view-glass` when the flag is on, and leave the current file for flag off.
- `SegmentGlass`: phone switch needs `data-testid="compare-tab"` on each option, or the glass spec has to use the radio role. Area F will not edit `segment-glass.tsx`.
- Tokens: none beyond what `glass.css` already has, unless foundation wants a shared `.sec` colour.

## Design questions

- Current picker swaps the two slots when you pick the tier already on the other side. The prototype disables that option.
- Current compare is one turn. The prototype keeps a list of turns.
- Prototype compare cells are markdown, a stopped or failed note, and a short footer. Current columns keep reasoning, tools, sources, attribution, and the full action row. Keep every current feature, or match the prototype cell.
- Spec accessible names on the current tabs are the tier labels. Prototype phone switch is a radio group named `Model to show`.
- Prototype phone compare draft key is `cmp`. Current compare drafts are off.
- One prompt is sent to both columns, so `FORCE_ERROR:` fails both. A one-side failure needs a per-request intercept in the spec, unless the fake provider grows a per-tier marker.
- Wide model pills sit in the toolbar over each column. That chrome is header or shell, not the scrolling compare body.
