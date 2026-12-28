---
cursor:
  subagentId: "bc-530a04a5-33c6-5513-981f-fae0d0db36a0"
---

# Glassbell brand gate

Pull request: https://github.com/zhuocun/agent/pull/492
Branch: `cursor/glassbell-brand-gate-36a0`
Head: `0288626b0651c59b5f664d2421bfaabf69f751b9`
Constant: `GLASSBELL_RELEASED = false` in `/agent/repos/agent/web/src/lib/brand.ts`

CI: required checks `api`, `web-e2e`, and `web-coverage` passed on `0288626b0651c59b5f664d2421bfaabf69f751b9`. `deploy-api` skipped, as it does on pull requests. The pull request is mergeable with a clean state. The Vercel preview still serves the Olune title, manifest, and `/icon.png`.

## Places changed

- `/agent/repos/agent/web/src/lib/brand.ts` — one constant and derived name strings
- `/agent/repos/agent/web/src/components/brand.tsx` — text name while off; Swing in Pearl lockup or icon while on
- `/agent/repos/agent/web/scripts/apply-brand-assets.mjs` — copies Olune or Glassbell files into Next.js icon slots
- `/agent/repos/agent/web/next.config.ts` — runs that copy before Next reads metadata files
- `/agent/repos/agent/web/src/app/layout.tsx` — title, application name, Apple web-app title; `metadataBase` only when on
- `/agent/repos/agent/web/src/app/manifest.ts` — name and short name; monochrome icon only when on
- `/agent/repos/agent/web/src/lib/i18n/messages.ts` — composer placeholder and input label
- `/agent/repos/agent/web/src/components/chat/install-app-row.tsx` — iOS install toast title
- `/agent/repos/agent/web/src/components/chat/sidebar.tsx` — list wordmark uses `Brand`
- `/agent/repos/agent/web/src/components/chat/settings-dialog.tsx` — "Help improve {name}"
- `/agent/repos/agent/web/src/app/not-found.tsx` — title, home label, `Brand` lockup
- `/agent/repos/agent/web/src/app/status/page.tsx` — title and description
- `/agent/repos/agent/web/src/app/share/[token]/page.tsx` — title and description
- `/agent/repos/agent/web/src/components/status/platform-status-view.tsx` — home label and lockup
- `/agent/repos/agent/web/src/components/share/public-conversation-view.tsx` — document title, home label, lockup
- `/agent/repos/agent/web/brand/olune/` and `/agent/repos/agent/web/brand/glassbell/` — source icon sets
- `/agent/repos/agent/web/public/brand/` — lockup and app-icon SVGs used only when the constant is on
- `/agent/repos/agent/web/tests/brand.test.ts` and `/agent/repos/agent/web/tests/e2e/brand.spec.ts`

Served Olune files stay in place while the constant is off: `/agent/repos/agent/web/src/app/icon.png`, `apple-icon.png`, and the current `public/icon-*.png` and splash files.

## Places left, with reason

- `/agent/repos/agent/web/src/components/chat/chat-thread.tsx` lines 431, 4677, 4847 — forbidden file. Wiring: use `PRODUCT_NAME` or `Brand` for the bootstrap error, the loading label, and the greeting wordmark.
- `/agent/repos/agent/web/src/components/chat/welcome-screen.tsx` — greeting icon slot is owned by the conversation area. Wiring: mount `<Brand variant="icon" />` when the redesign ships.
- `/agent/repos/agent/web/src/components/chat/app-header.tsx`, `app-shell.tsx`, banners, toast, `globals.css`, `components/ui/*` — forbidden; no product-name strings found there.
- `/agent/repos/agent/web/public/sw.js` — cache names `olune-shell-` and `olune-runtime-` stay. `VERSION` stays `v6` so this merge does not evict caches. The release that flips the constant must raise `VERSION`, because icon URLs stay the same and the worker caches PNG/SVG/ICO cache-first.
- Session cookie `sid`, `olune-offline`, `olune.*` storage keys, `oluneOverlays`, `olune:stream` — stored-data names stay.
- Web address `olune-agent.vercel.app`, API address, Vercel and Fly app names — hosting names stay.
- `/agent/repos/agent/web/src/app/layout.tsx` script id `olune-chunk-maps` — internal boot name, not shown.
- API: FastAPI title is `API`. Export file is `account-export.json`. Prompts do not name the product. Error envelopes do not name the product. No user-facing email sender name was found. No API change.
- Comments and docs (`web/README.md`, `use-pwa-install.ts`, `money.ts`, `welcome-screen.tsx`) — not shown to users.
- `/agent/repos/agent/web/scripts/shoot.mjs` and existing e2e strings that still say Olune — they match the shipped default.
- `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/docs/brand/reserve/letter-g/` — reserve mark, unused.

## Wiring needed in forbidden files

- `chat-thread.tsx`: "Something went wrong loading Olune.", "Loading Olune…", greeting "Olune"
- `welcome-screen.tsx` / greeting owner: 60×60 `Brand` icon
- Release PR: flip `GLASSBELL_RELEASED` and raise `public/sw.js` `VERSION`

## Verification

- Unit tests of both constant values: pass
- Default-off production HTML, manifest, favicon hash, Apple icon hash: match current Olune
- Flipped production build: Glassbell titles, favicon.svg, favicon.ico, apple icon, monochrome manifest icon, lockup, share image at `https://olune-agent.vercel.app/opengraph-image.png`
- First load with constant off: no `/brand/` requests; CSS 26.1 KB gzip, same as main
- Chromium installability errors: none, for both values
- iOS Safari UA: install toast "Install Olune" while off

## Not verified

- A real installed PWA or Add to Home Screen on a device
- Automatic service-worker registration in Playwright (`next start` served `/sw.js`; manual register created `olune-shell-v6`)
- What an already-installed app shows after the later release, beyond the cache rule above
- Link previews on Slack, iMessage, or other crawlers
- Real iPhone Safari chrome

## Already installed users, after this merge

This merge keeps the Olune name, icons, manifest, and cache version. An installed app should keep showing Olune. After the release flips the constant, installed apps can keep old cached icons until `VERSION` rises, because those icon URLs are cache-first.

## Screenshots

`/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/internal/brand-shots/`
