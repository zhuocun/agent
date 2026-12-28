# Glassbell brand guide

The symbol is a barn owl. Its heart-shaped face collects sound, so it can hunt in the dark by hearing alone. The name is Glassbell. All files are in [`final/`](final/).

## Colours

| Use | On light | On dark |
| --- | --- | --- |
| Face | Pale gold `#F2DFA7` | `#F2DFA7` |
| Body | Night blue `#1B4B8F` | `#2A62B4` |
| Wings | `#6A98DB` | `#7FA9E6` |
| Eyes | Ink `#0E2347` | `#0E2347` |
| Name | Ink `#0E2347` | `#F3F4F8` |
| App icon background | `#86B2F0` to `#5B8FDC` | `#0C1730` to `#04080F` |

## Space and size

- **Clear space:** keep a quarter of the symbol's height empty on every side.
- **Smallest symbol:** 20 px high. Below that, use the 16 px favicon drawing.
- **Smallest symbol with name:** 24 px high.
- **Smallest name alone:** 12 px high.

## Which file to use

- **`logo/`**: `symbol`, `wordmark` (name) and `lockup` (both). Use `-light` on light backgrounds, `-dark` on dark ones, and `-black` or `-white` for one-colour print. `symbol-mono.svg` takes the text colour when placed inline.
- **`favicon/`**: browser tabs. `favicon.svg` switches between light and dark by itself.
- **`web/`**: installed web app, share image and splash screens. Only the Android icon (`icon-512-maskable.png`) has a wider body, so round crops stay clean.
- **`app-icon/`**: the iPhone app. Import the four `icon-composer/` layers in number order. Do not add corners or shadows, because Apple draws them.

## Do not

- Change the face, move the eyes, recolour the owl or add a bell.
- Remove the light strips beside the body in the app icon. They are part of the drawing.
- Use anything in `svg/1-barn-owl/not-chosen/`. Those drawings were not chosen.
- Stretch, tilt, outline or add a shadow to the owl.
- Shrink the app icon for a browser tab. Use the favicon files.
- Use the white symbol on a light background, or type the name in another font.

## What each file replaces in `web/`

| From `final/` | To `web/` | Today |
| --- | --- | --- |
| `web/icon-192.png` | `public/icon-192.png` | Replace |
| `web/icon-512.png` | `public/icon-512.png` | Replace |
| `web/icon-512-maskable.png` | `public/icon-512-maskable.png` | Replace |
| `web/splash-1170x2532-light.png`, `-dark.png` | `public/`, same names | Replace |
| `web/apple-icon.png` | `src/app/apple-icon.png` | Replace |
| `favicon/favicon.svg` | `src/app/icon.svg` | Replaces `src/app/icon.png`; delete it |
| `favicon/favicon.ico` | `src/app/favicon.ico` | New |
| `web/opengraph-image.png` | `src/app/opengraph-image.png` | New |
| `web/icon-512-monochrome.png` | `public/icon-512-monochrome.png` | New |

`logo/` and `app-icon/` replace nothing. The web app shows its name as plain text today.

Three code edits go with the files:

1. In `src/app/manifest.ts`, add the monochrome icon with `purpose: "monochrome"`. The other icon entries stay the same.
2. In `public/sw.js`, raise `VERSION` (now `v6`), or returning visitors keep the old icons.
3. In `src/app/layout.tsx`, set `metadataBase` to the live address, so the share image has a full link.

Changing the word Olune to Glassbell in the app is separate work.
