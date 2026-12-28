---
cursor:
  subagentId: "bc-5afd8c1e-5092-5779-b6e7-68270dba8f7f"
---

# PR 498 review: bell alone in the released brand mark

**Verdict: accept**

Reviewed `zhuocun/agent` pull request 498 at `2fe74c04c59ded9b4a687dc9e236b9a60f785f93`, against base `02b75f961de827c993d115d26c4ee24b442c9bc8`. Read only. Sources: Project store `docs/brand/final/` and `docs/web-redesign/build-spec.md` sections 1 and 9.

## Checks

### Files match the store by sha256

| File | sha256 | Result |
| --- | --- | --- |
| `public/brand/bell-light.svg` vs `logo/bell-light.svg` | `e621e7da0eb5d26962d1069859d8169209c658dee5eb97ed3a05d2491718b44b` | match |
| `public/brand/bell-dark.svg` vs `logo/bell-dark.svg` | `2219b2f07a724bbb6e9c717d131457da80be21ef9ee2b2e3f765c539d7579875` | match |
| `public/brand/lockup-light.svg` vs `logo/lockup-light.svg` | `3a927606426c1d865db1af4fac3011e205dc3fabaeb5580f8f8d341dd05b197b` | match |
| `brand/glassbell/splash-1170x2532-light.png` vs `web/splash-1170x2532-light.png` | `3147de342b75f575c22de7ae55217b84a13e9dd787d4151a6c38412175cfa67e` | match |

`bell-dark.svg` is byte-identical to store `logo/symbol-dark.svg`. `bell-light.svg` is not identical to `symbol-light.svg`, which is expected: the light bell uses amber rim `#A95600`. `lockup-light.svg` also contains `#A95600`. Unchanged Glassbell copies (`icon.svg`, `favicon.ico`, apple icon, Open Graph image, four `icon-*.png`, dark splash, `lockup-dark.svg`) still match the store.

### Constant false and glass flag off

`GLASSBELL_RELEASED` stays `false`. Production builds of main and the pull request were served with the glass flag off (`data-glass` absent, `localStorage` `olune.glass` unset).

- Served light splash on both: `5e152a04d0f8bcd6f971e1d15ae9e10f38179fce4b04a665011d4da8605ab0ef`, the current Olune image. Dark splash also unchanged.
- Titles stayed Olune. Status and not-found still show the Olune home link.
- Home, status, and not-found screenshots were pixel-identical at 1280 light, 1280 dark, and 390 light.
- Neither build requested `/brand/` files on those pages.
- `Brand` still returns null for `icon` and text for `name` and `lockup` while the constant is false.

Direct URLs `/brand/bell-light.svg` and the new `/brand/lockup-light.svg` are reachable on the pull request build. The shipped pages do not load them while the constant is off.

### Brand script in both states

`scripts/apply-brand-assets.mjs` is unchanged. Next.js still runs it from `next.config.ts`.

- Constant false: public light splash stayed the Olune file `5e152a04…`. Glassbell `icon.svg`, `favicon.ico`, Open Graph image, and monochrome icon stayed absent.
- Constant true: public light splash became the store file `3147de34…`. Favicon, apple icon, Open Graph image, and the four install icons matched the store. A flipped production build served that splash and the title `Glassbell — multi-model AI chat`.

### Deleted tile files

`public/brand/icon-light.svg` and `icon-dark.svg` are gone. The only remaining mentions are assertions in `web/tests/brand.test.ts` that those files and names are absent. `public/sw.js` `SHELL_ASSETS` lists `/`, the manifest, and the two splash PNGs. It does not list `/brand/` files or the deleted tiles. `VERSION` stays `v6`.

### Light, dark, and forced colours

`Brand` `icon` draws `bell-light.svg` and `bell-dark.svg` at 54.65 by 58, with no tile. The swap CSS is the same as the prototype: light image by default, dark image under `.dark`. `welcome-screen.tsx` still does not mount this variant, as the pull request states.

A page that uses that markup and those files:

- light: `bell-light.svg` shown, slot 54.64 by 58
- dark: `bell-dark.svg` shown
- forced colours with light scheme: `bell-light.svg` shown
- forced colours with dark scheme: `bell-dark.svg` shown

Sampled pixels differ between the light and dark bells in the way the brand guide describes: light clapper near `#2F59F0`, dark clapper near `#8FB0FF`. On the flipped status page, the lockup used `lockup-light.svg` in light and forced-light, and `lockup-dark.svg` in dark and forced-dark. `next-themes` set `.dark` from `prefers-color-scheme` in both forced-colour cases.

## Other notes

- `node --import ./tests/register-ts.mjs --test tests/brand.test.ts`: 6 passed.
- Home with the constant on still shows no bell, because `welcome-screen.tsx` is unchanged. That is outside this pull request's stated scope.
- Full `pnpm lint`, full Playwright, and CI were not re-run in this review.
