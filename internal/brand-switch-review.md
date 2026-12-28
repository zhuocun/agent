---
cursor:
  subagentId: "bc-5afd8c1e-5092-5779-b6e7-68270dba8f7f"
---

# Brand switch review: PR 492

**Verdict: revise**

Pull request: https://github.com/zhuocun/agent/pull/492  
Head reviewed: `0288626b0651c59b5f664d2421bfaabf69f751b9`  
Base: `origin/main` at `4b4df512146dfad39d7aa24a0f11b25cbb2c4e66`  
Constant in the commit: `GLASSBELL_RELEASED = false` in `web/src/lib/brand.ts`

The default-off production build keeps the current Olune titles, manifest, icons, visible copy, link-preview tags, first-load requests, cookie, and hosting names. Flipping the constant does not remove every user-visible Olune. Three strings in `web/src/components/chat/chat-thread.tsx` stay Olune, so one constant does not cover the rename.

## Findings

### F1. Flipping `GLASSBELL_RELEASED` leaves user-visible Olune on the chat surface

With the constant set to `true` and a production rebuild served at `http://127.0.0.1:3012`:

- Home title, application name, Apple web-app title, composer placeholder, settings label, install toast, status page, not-found page, and share metadata all switched to Glassbell.
- The welcome header still rendered a visible `Olune` span. Playwright found one exact `Olune` node: `SPAN` with `aria-hidden="true"` and the welcome wordmark classes. Source: `web/src/components/chat/chat-thread.tsx` line 4847.
- The first HTML of `/` still contained `Loading Olune…` in the boot spinner. Source: line 4677.
- Blocking `/api/bootstrap` with a 500 `Request failed` response showed `Something went wrong loading Olune. Please try again in a moment.` Source: line 431.

The built client chunk `web/.next/static/chunks/11wcntkc5h7bo.js` still contained those three Olune strings after the on build. `chat-thread.tsx` does not import `PRODUCT_NAME` or `Brand`.

This fails the on-state check that every user-visible Olune is gone. The release cannot be only a constant flip.

### F2. One constant does not cover every name and icon switch

`GLASSBELL_RELEASED` drives `web/src/lib/brand.ts`, the `Brand` component, layout, manifest, messages, install, settings, sidebar, share, status, and not-found. `scripts/apply-brand-assets.mjs` reads the same constant from that file and copies icons.

The three `chat-thread.tsx` strings sit outside that constant. The welcome greeting also never mounts `<Brand variant="icon" />`. After the on build, the home page requested `/brand/lockup-*.svg` on status and not-found, and requested no `/brand/icon-*.svg` on `/`.

`apply-brand-assets.mjs` matches the constant with `/export const GLASSBELL_RELEASED = (true|false);/`. A release edit that keeps that exact line will copy the Glassbell files. A different spelling would throw at build, or if the regex failed to match.

## Off-state checks against main

Both trees were production-built and served with the fake API.

| Check | Result |
| --- | --- |
| Home, status, not-found, and share titles | Same Olune titles and descriptions |
| `application-name` and Apple web-app title | `Olune` on both |
| Manifest JSON | Byte-equal. Name `Olune — multi-model AI chat`, short name `Olune`, three icons, no monochrome icon |
| `/icon.png`, `/apple-icon.png`, `/icon-192.png`, `/icon-512.png`, `/icon-512-maskable.png`, both splash files, `/sw.js` | Same SHA-256 as main |
| `/favicon.ico`, `/icon.svg`, `/opengraph-image.png`, `/icon-512-monochrome.png` | 404 on both |
| Link-preview tags | Neither build emits `og:title`, `og:image`, or Twitter tags |
| Visible text | Home placeholder `Message Olune…`, sidebar Olune, settings `Help improve Olune`, iOS toast `Install Olune`, status and not-found `Olune home` |
| First-load requests | No `/brand/` request on either home load. Non-`/_next/` request sets matched |
| Session cookie | `sid` on both `/api/bootstrap` responses |
| CSS first load | `pnpm check:bundle`: 26.1 KB gzip on both |

Measured first-load JS was not identical. `pnpm check:bundle` reported 363.5 KB gzip / 315.1 KB brotli on main and 364.1 KB gzip / 315.5 KB brotli on the PR with the constant off. CSS stayed 26.1 KB gzip. The off build still passed the size gate.

While the constant is off, `/brand/lockup-light.svg` and `/brand/icon-light.svg` return 200 on the PR and 404 on main. The home page did not request them.

## On-state checks

After a local flip to `true` and `pnpm build`:

- Titles, manifest name and short name, composer, settings, install toast, status, not-found, and share metadata used Glassbell.
- Served icons matched `web/brand/glassbell/` and the store files under `docs/brand/final/`.
- `/icon.png` became 404. `/icon.svg`, `/favicon.ico`, `/opengraph-image.png`, and `/icon-512-monochrome.png` appeared.
- Manifest gained the monochrome icon.
- Share image URL was `https://olune-agent.vercel.app/opengraph-image.png?...`.
- Status and not-found rendered the lockup images.
- Search of `web/src` found remaining Olune only in comments, storage keys, and the three `chat-thread.tsx` strings.
- Search of `api/app` found no `Olune` or `Glassbell` product name. FastAPI title is `API`. Export filename is `account-export.json`. A 404 share error body did not name the product. The verifier prompt contains the internal id `olune.verifier.v1`, which is not a user-facing product name.

The welcome `Brand` icon is unused, so the greeting still shows the old wordmark rather than Swing in Pearl.

## Names that must stay

The PR does not change these, and the off and on builds kept them:

- Web address in `LIVE_ORIGIN`: `https://olune-agent.vercel.app`
- API rewrite default: `https://olune-agent-server.fly.dev`
- Session cookie name: `sid`
- Service-worker caches: `olune-shell-v6` and `olune-runtime-v6`
- `public/sw.js` `VERSION`: `v6`
- Stored-data names such as `olune-offline`, `olune.*`, `oluneOverlays`, and `olune:stream`

## Installed apps and cached icons

Raising `VERSION` in `public/sw.js` at release is necessary and is enough for the service-worker caches. It is not enough for every installed-app surface.

Evidence from the on build:

- `sw.js` caches `.png`, `.svg`, and `.ico` cache-first. Icon URLs stay `/icon-192.png`, `/icon-512.png`, `/apple-icon.png`, and the splash paths.
- A manual registration created `olune-shell-v6` and `olune-runtime-v6`. The shell cache stored `/`, `/manifest.webmanifest`, and both splash files. After a fetch, the runtime cache stored `/splash-1170x2532-light.png`.
- `VERSION` stayed `v6` after the on build. Activate deletes only caches whose names differ from the current shell and runtime names. With `VERSION` unchanged, old Olune icon and splash responses can stay in those caches.

What users will see after a later release:

- A browser tab loads new HTML from the network, so titles and in-app copy update on the next visit, apart from the F1 leftovers.
- An installed app that already cached the old PNG and splash files can keep showing Olune icons until `VERSION` rises and the new worker activates.
- After `VERSION` rises, the new worker deletes `olune-shell-v6` and `olune-runtime-v6`, then caches the new files. In-app icons and splash screens can update.
- iOS Add to Home Screen often keeps the icon that was saved at install. Raising `VERSION` does not rewrite that home-screen icon. Those users may need to remove and re-add the app. This review did not run a real installed iOS or Android app.
- Manifest `id` stays `/`, and the address stays `olune-agent.vercel.app`, so the installed app remains the same app.

This merge, with the constant off and `VERSION` still `v6`, should leave installed apps on Olune.

## API and web deploy separately

The API has no product-name switch. The web constant cannot disagree with an API flag, because the API has no such flag.

A normal merge to `main` still deploys both halves from the same push: Vercel for `web/`, and the `deploy-api` job for Fly. The release PR should keep that path. Flip the web constant, raise `VERSION`, wire the leftover chat strings, and update tests that still expect Olune. No API rename, migration, or secret is required for the name change.

If the two deploys finish at different times, users can briefly see a new web name against the current API, or the reverse. The API does not send the product name today, so that window does not show mixed Olune and Glassbell API copy. Keep the address, cookie, and stored-data names unchanged so sessions and drafts survive the split deploy.

## Other checks

- No Alembic revision, Fly secret, or API file is in the PR diff.
- Letter G files under `docs/brand/reserve/letter-g/` are absent from the PR. No PR PNG, SVG, or ICO matched those reserve hashes.
- Glassbell copies match `docs/brand/final/` for favicon, apple icon, share image, PWA icons, splash files, lockups, and app icons.
- Olune copies in `web/brand/olune/` match the current main served files.
- The PR adds `web/tests/brand.test.ts` and `web/tests/e2e/brand.spec.ts`. It does not edit existing tests. Existing Olune assertions stay valid while the constant is off.
- `node --import ./tests/register-ts.mjs --test tests/brand.test.ts` passed 3 tests. CI does not run that unit file. The e2e suite runs only the default-off path.
- At review time, GitHub checks `api` and `changes` had passed. Several `web-e2e-shard` and `web-coverage-shard` jobs were still running.

## Release PR must

1. Set `GLASSBELL_RELEASED` to `true` with the exact line `export const GLASSBELL_RELEASED = true;`.
2. Raise `VERSION` in `web/public/sw.js`.
3. Replace the three `chat-thread.tsx` Olune strings with `PRODUCT_NAME` or equivalent gated copy: the bootstrap error, `Loading Olune…`, and the welcome wordmark.
4. Mount the greeting `Brand` icon if the redesign requires Swing in Pearl on that surface.
5. Update tests and scripts that still expect Olune, including `web/tests/e2e/brand.spec.ts`, `web/tests/e2e/settings.spec.ts` (`Help improve Olune`), `web/scripts/shoot.mjs`, and `web/tests/e2e/print-conversation.spec.ts`.
6. Rebuild the web app so `apply-brand-assets.mjs` copies the Glassbell icons. A constant flip without a rebuild leaves the old files in place.
7. After deploy, check titles, manifest, icons, share image, and the chat welcome. Tell iOS home-screen users that the saved icon may stay until they re-add the app.
8. Keep the web address, hosting names, stored-data names, cache name prefixes, and `sid` cookie unchanged.

## Could not verify

- A real installed PWA or iOS Add to Home Screen, and the icon those users see after a later release.
- Automatic service-worker registration in this Playwright run. Manual `navigator.serviceWorker.register('/sw.js')` created `olune-shell-v6`.
- Link previews in Slack, iMessage, or other crawlers. Local HTML was inspected only.
- Real iPhone Safari chrome.
- The full Playwright suite and coverage gate on this head. Those CI jobs were still running.
- Production Vercel and Fly after merge. This review used local production builds only.
