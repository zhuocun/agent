---
cursor:
  subagentId: "bc-6b81684b-52ad-5430-a5a2-b83716391281"
---

# Area G prep: full pages

Hold is in force. No area code written. Local branch `cursor/glass-full-pages-1281` has no unique commits and was not pushed.

## Component breakdown

- `public-page-header-glass.tsx`: sticky plain header. Lockup linked home, 24 px high and up to 132 px wide. Page label, appearance button, and the page action. Phone hides the label and uses the short action name.
- `public-conversation-view-glass.tsx`: client fetch of `/api/share/{token}`, same as today. States: loading, ready, link removed, fetch error with retry. Read-only thread, attachments, failed turn, empty conversation, AI notice.
- `public-attribution-row-glass.tsx`: cost-free byline. Served model, substitution, BYOK chip.
- `platform-status-view-glass.tsx`: client fetch of `/api/status`. Operational, degraded, loading, error with retry.
- `not-found-glass.tsx`: server-rendered message, with a client header for the appearance button.
- `full-pages-glass.css`: area styles under `:root[data-glass]`. Import from the glass views so the file loads with the on-demand chunk.
- Mounts: `web/src/app/share/[token]/page.tsx`, `web/src/app/status/page.tsx`, and `web/src/app/not-found.tsx`. Keep current metadata, titles, and link previews.
- `full-pages-glass.spec.ts`: shared chat, link removed, status, not found, print, and a long shared chat. Keep current test ids.

Answers keep using the current `AgenticAssistantParts` until the answer worker's glass files exist. Do not edit those files.

## Shared changes needed

- `Brand` in `web/src/components/brand.tsx`: glass pages must draw `lockup-light.svg` and `lockup-dark.svg` while the flag is on, even while `GLASSBELL_RELEASED` is false. Today `Brand` draws the text name until release. Area G will not edit `brand.tsx` or the logo files. The light lockup needs the amber rim from the brand pull request.
- Foundation mount points for the share page, the status page, and `not-found.tsx`. `GlassSeam` has no public-page surface today.
- `web/src/app/layout.tsx`: the current status-bar frost strip still paints on these routes. Public glass pages need that strip off, or a glass equivalent that does not add a blur.
- `web/public/glass.css`: prototype `.sec` (`color: var(--label2)`) is missing. Either add it there or Area G will scope it in the area CSS.
- Print: `web/src/app/globals.css` hides every `header`. Shared-chat print needs the title and messages, and must not clip a long thread. Area CSS can override this if foundation leaves print alone.

No `chat-thread.tsx` change. No token change beyond `.sec` if foundation wants one owner.

## Design questions

- Current public pages offer Light, Dark, and System. The prototype appearance button only flips light and dark.
- Current appearance name is "Change theme". The prototype uses "Use light appearance" and "Use dark appearance". The brief says keep accessible names.
- Prototype share citations are inert numbers. The current share page uses citation buttons that reveal sources.
- Prototype status page has the heading, three rows, and the updated line. Current page also has explanatory sentences under the heading, and a dated timestamp.
- Prototype has no loading or fetch-error state for these pages. Current pages have a spinner, retry, and error copy.
- Current not-found page has no header and no appearance control. The prototype adds both, and drops the "404" label.
- Glass copy uses Glassbell. Page titles stay on the current product name until the release pull request.
