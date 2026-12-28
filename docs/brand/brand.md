# Glassbell brand guide

The symbol is Swing, in Pearl: a glass bell mid-swing, with its clapper showing through the wall. The name is Glassbell. All files are in [`final/`](final/).

**Reserve mark:** Letter G, in [`reserve/letter-g/`](reserve/letter-g/index.html). It resembles the lowercase g of GlobalFoundries, a chip maker.

## Colours

| Use | On light | On dark |
| --- | --- | --- |
| Tile, top to bottom | `#FFFFFF` to `#E4E9F3` | `#232733` to `#080A0F` |
| Bell, three stops | `#FFC94D`, `#FB8F06`, `#FFB136` | `#FFD15C`, `#FF9D12`, `#FFB838` |
| Clapper | `#2F59F0` to `#0F2AA8` | `#8FB0FF` to `#4A78FF` |
| Clapper seen through the glass | `#93707E` to `#6F63A2` | `#D3B38F` to `#B39AA0` |
| Bell, when only one flat colour fits | `#FB8F06` | `#FF9D12` |
| Clapper, when only one flat colour fits | `#1F41CC` | `#6D94FF` |
| Name | `#0E2347` | `#F3F4F8` |

## Space and size

- **Clear space:** keep a quarter of the symbol's height empty on every side.
- **Smallest symbol:** 20 px high. Below that, use the 16 px favicon drawing.
- **Smallest symbol with name:** 24 px high.
- **Smallest name alone:** 12 px high.

## Which file to use

- **`logo/`**: `symbol`, `wordmark` (name) and `lockup` (both). Use `-light` on light backgrounds, `-dark` on dark ones, and `-black` or `-white` for one-colour print. `symbol-mono.svg` takes the text colour when placed inline. `bell-light.svg` and `bell-dark.svg` are the symbol for the home screen: on light the bell's rim is deep amber `#A95600` instead of white, so its edge shows on a pale page. The dark file is the same drawing as `symbol-dark.svg`. `lockup-light.svg` and the light splash screen have the same amber rim, thinned to 2 px in the splash screen because the bell is larger there.
- **`favicon/`**: browser tabs. `favicon.svg` switches between light and dark by itself. The 16 px file is a separate drawing with a gap between bell and clapper.
- **`web/`**: installed web app, share image and splash screens. `icon-192.png` and `icon-512.png` have a thin grey edge, so the white tile shows on a white screen. `icon-512-maskable.png` has a smaller bell, so round crops do not cut it.
- **`app-icon/`**: the iPhone app. Import the three `icon-composer/` layers in number order and set the tile colours as the background. Do not add corners or shadows, because Apple draws them.

The one-colour bell has a wider mouth and a gap above the clapper. Without them it looks like a hat.

## Motion

While Glassbell writes an answer, the symbol swings from its top. When the answer ends, it returns to the drawn position. Leave half the symbol's width free on its left.

```css
.answering .symbol {
  transform-origin: 24.9% 4.7%;
  animation: swing 1.5s cubic-bezier(.45, .05, .55, .95) infinite alternate;
}
@keyframes swing { to { transform: rotate(54deg); } }
@media (prefers-reduced-motion: reduce) {
  .answering .symbol { animation: none; }
}
```

These values are for `symbol-light.svg` and `symbol-dark.svg`. With reduced motion on, the bell stays still, so always show the word "Answering" beside it.

## Do not

- Recolour the bell or clapper, straighten the bell, or stretch it.
- Add an outline or another shadow.
- Shrink the app icon for a browser tab. Use the favicon files.
- Use the white symbol on a light background, or type the name in another font.
- Use files from `reserve/` in the product.

## What each file replaces in `web/`

Since [#492](https://github.com/zhuocun/agent/pull/492), the repository keeps the Glassbell files in two folders. At release, `scripts/apply-brand-assets.mjs` copies the first folder into `public/` and `src/app/`, so never edit those copies by hand.

| From `final/` | To `web/` | In the repository today |
| --- | --- | --- |
| `web/splash-1170x2532-light.png` | `brand/glassbell/`, same name | Old white rim; replace |
| `logo/lockup-light.svg` | `public/brand/`, same name | Old white rim; replace |
| `logo/bell-light.svg`, `bell-dark.svg` | `public/brand/`, same names | Missing; add. They replace `icon-light.svg` and `icon-dark.svg` there; delete those |
| `logo/lockup-dark.svg` | `public/brand/`, same name | Current |
| `web/splash-1170x2532-dark.png`, `apple-icon.png`, `opengraph-image.png`, all four `icon-*.png` | `brand/glassbell/`, same names | Current |
| `favicon/favicon.svg`, `favicon.ico` | `brand/glassbell/icon.svg`, `favicon.ico` | Current |

Three code edits go with the files. #492 already made the first and third, switched on by `GLASSBELL_RELEASED`; the second is still to do at release:

1. In `src/app/manifest.ts`, add the monochrome icon with `purpose: "monochrome"`. The other icon entries stay the same.
2. In `public/sw.js`, raise `VERSION` (now `v6`), or returning visitors keep the old icons.
3. In `src/app/layout.tsx`, set `metadataBase` to the live address, so the share image has a full link.

Changing the word Olune to Glassbell in the app is separate work.
