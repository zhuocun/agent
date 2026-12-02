# Anthropic illustration design spec

Apply this specification to every figure and page you create, edit or review in Anthropic's technical-illustration style: editorial, flat vector figures on warm stone neutrals, with a few semantic accent colors. It sets the visual style only: surface treatment, color roles, contrast, strokes, connectors, typography and the CSS tokens that carry them. Choose each figure's form, layout and proportions from its content, as for any page; this file does not prescribe diagram types. The rules hold for any subject and for text in English, Chinese or both.

- [Design philosophy and surface finish](#design-philosophy-and-surface-finish)
- [Color system and semantic roles](#color-system-and-semantic-roles)
- [Contrast and restraint rules](#contrast-and-restraint-rules)
- [Line, stroke and connector grammar](#line-stroke-and-connector-grammar)
- [Typography and labels](#typography-and-labels)
- [Anti-patterns](#anti-patterns)
- [CSS tokens](#css-tokens)

## Design philosophy and surface finish

- **Editorial minimalism.** Draw flat vector shapes with clean edges. Use no drop shadows, gradients, glows, grain or paper textures, decorative icons, clip art or 3D effects. Every color, line and shape carries a meaning; neutral stone carries the rest.
- **Figure-ground.** Separate surfaces by lightness steps between warm stone neutrals, not by shadows or heavy outlines. Use one of these two patterns per page:
  - **Card-on-mat.** For a figure that stands on its own as a plate, such as a figure set apart from the prose or meant for export, place a `#FAFAF8` card on a `#E8E6DC` mat. Use `--mat-inset` as a starting point and adapt it to the figure. Give the mat `--radius-mat` outer corners whatever the card's radius, and never enlarge them to be concentric with the card's corners; a standalone exported image may keep the mat's corners square. Round the card's corners subtly with `--radius-card`, and give the card no shadow and no border.
  - **Light-framed page.** For figures embedded in a warm-white document, use `#FAFAF8` as the page and card surface. Group related elements in `#E8E6DC` or `#F1F0EA` zones with rounded corners and no border. Draw a frame that conveys grouping or focus in `#4D4C48`. Use a quiet `#A3A199` frame only when it is redundant, because spacing, a label or the text inside already conveys the same grouping.
- **Containers.** Group with a filled zone or with open space before you add a border. Round the corners of every rectangular container, card and node except the mat that **Card-on-mat** governs, and preserve other shapes when they carry meaning. Use a dashed containment border only under the dashed-line meaning in [Line, stroke and connector grammar](#line-stroke-and-connector-grammar). Use full rounding for pill tags.

## Color system and semantic roles

### Warm-stone neutral ramp

| Token value | Role |
| --- | --- |
| `#FAFAF8` | Warm-white page, card and node surface. |
| `#F1F0EA` | Subtle band and the faintest grouping tint. |
| `#E8E6DC` | Warm-stone mat, grouping zone, and fill of neutral or baseline nodes. |
| `#D1CFC5` | Dividers, the deeper neutral fill, and the mat under a dot grid. |
| `#B7B5AC` | Dimmed non-text context in one state of a multi-state series, only when another figure on the page shows the same content at full contrast. |
| `#A3A199` | Quiet borders and secondary lines that another visible cue makes redundant. Never text. |
| `#73726C` | Muted text on `#FAFAF8`, neutral arrows and connectors, and axis lines. |
| `#5E5D59` | Muted text on `#F1F0EA`, `#E8E6DC` and the pastel tints `#E8F1FC`, `#EEEBFC`, `#E3F1EC`, `#F9ECEC` and `#F7EBE5`; not on `#F2CDBE`. |
| `#4D4C48` | Dark-gray stroke for key neutral gates, focal frames, emphasis boxes and frames that convey grouping, and muted text on `#D1CFC5` and `#F2CDBE`. |
| `#141413` | Primary ink: titles, primary labels, body text inside pastel cards, and key data points. Never a box outline. |

### Semantic accent families

Assign each family to a role in the subject at hand, never to a fixed product, language or vendor. For an accent shape with a pastel fill, draw the border in its family's stroke and fill it with its family's tint.

| Family and role | Stroke | Tint | Muted border | Text and solid badge |
| --- | --- | --- | --- | --- |
| **Cobalt**: new, target or active element | `#2A78D6` | `#E8F1FC` | `#86B6EF` | `#184F95` |
| **Violet**: secondary focal, automation, observation | `#6250D6` | `#EEEBFC` | `#B9B0EC` | `#4A3AA7` |
| **Emerald**: positive, pass, match, target state | `#138E65` | `#E3F1EC` | — | `#0F7A56` |
| **Crimson**: alert, discrepancy, error, return loop | `#B93535` | `#F9ECEC` | `#D99A9A` | `#B93535` |
| **Terracotta**: warm emphasis, single data series | `#B5532F` | `#F7EBE5` or `#F2CDBE` | `#E6C0AE` | `#8C3B1C` |

Apply these family-specific rules:

- **Cobalt.** Use `#86B6EF` for an outer enclosure border or a large area fill, not for a focal node's border.
- **Crimson.** Use the `#F9ECEC` tint sparingly, and mark alerts with dots, rings, return arrows and badges.
- **Terracotta.** Use `#D97757` only as a large-area fill, such as a bar, a block or an avatar, never for thin strokes or text, and only as **Below-threshold colors** permits, for example a bar outlined in `#B5532F` or with its value labeled. Put the label of a `#D97757` area next to the area in `#141413`.
- **Third category.** Use `#C98500` only as an optional third categorical fill, with a redundant letter label or a distinct position, and never for thin lines or text.

## Contrast and restraint rules

Use a 4.5:1 minimum for all text in this style. Use at least 3:1 against adjacent colors for graphic parts needed to understand the content. Do not convey meaning by color alone. Use the verified pairs in the **WCAG contrast table**:

| Foreground | Background | Ratio | Use |
| --- | --- | --- | --- |
| `#141413` | `#FAFAF8` | 17.64:1 | Any text |
| `#141413` | `#E8E6DC` | 14.73:1 | Any text |
| `#141413` | `#D1CFC5` | 11.80:1 | Any text |
| `#FFFFFF` | `#141413` | 18.43:1 | Counted-position numerals; see **Callouts** |
| `#73726C` | `#FAFAF8` | 4.62:1 | Muted text, connectors |
| `#73726C` | `#E8E6DC` | 3.86:1 | Not for text; use `#5E5D59` |
| `#73726C` | `#F1F0EA` | 4.23:1 | Not for text; use `#5E5D59` |
| `#5E5D59` | `#E8E6DC` | 5.27:1 | Muted text |
| `#5E5D59` | `#F1F0EA` | 5.77:1 | Muted text |
| `#5E5D59` | `#EEEBFC` | 5.63:1 | Muted text; the lowest of the five listed pastel tints |
| `#5E5D59` | `#D1CFC5` | 4.22:1 | Not for text; use `#4D4C48` |
| `#5E5D59` | `#F2CDBE` | 4.47:1 | Not for text; use `#4D4C48` |
| `#4D4C48` | `#D1CFC5` | 5.50:1 | Muted text |
| `#4D4C48` | `#F2CDBE` | 5.83:1 | Muted text |
| `#A3A199` | `#FAFAF8` | 2.48:1 | Redundant quiet borders and lines only |
| `#B7B5AC` | `#FAFAF8` | 1.97:1 | Dimmed non-text context only |
| `#2A78D6` | `#FAFAF8` | 4.23:1 | Strokes and markers only |
| `#2A78D6` | `#E8E6DC` | 3.53:1 | Strokes and markers only |
| `#184F95` | `#FAFAF8` | 7.75:1 | Text |
| `#184F95` | `#E8F1FC` | 7.11:1 | Text |
| `#FFFFFF` | `#184F95` | 8.10:1 | Text on a solid badge |
| `#6250D6` | `#FAFAF8` | 5.52:1 | Strokes and markers only |
| `#4A3AA7` | `#FAFAF8` | 8.19:1 | Text |
| `#4A3AA7` | `#EEEBFC` | 7.30:1 | Text |
| `#FFFFFF` | `#4A3AA7` | 8.56:1 | Text on a solid badge |
| `#138E65` | `#FAFAF8` | 3.95:1 | Strokes and markers only |
| `#138E65` | `#E8E6DC` | 3.30:1 | Strokes and markers only |
| `#0F7A56` | `#FAFAF8` | 5.10:1 | Text |
| `#0F7A56` | `#E3F1EC` | 4.59:1 | Text |
| `#FFFFFF` | `#0F7A56` | 5.33:1 | Text on a solid badge |
| `#B93535` | `#FAFAF8` | 5.55:1 | Strokes, markers and text |
| `#B93535` | `#F9ECEC` | 5.03:1 | Text |
| `#FFFFFF` | `#B93535` | 5.80:1 | Text on a solid badge |
| `#B5532F` | `#FAFAF8` | 4.74:1 | Strokes and markers only |
| `#8C3B1C` | `#FAFAF8` | 7.29:1 | Text |
| `#8C3B1C` | `#F7EBE5` | 6.52:1 | Text |
| `#8C3B1C` | `#F2CDBE` | 5.17:1 | Text |
| `#FFFFFF` | `#8C3B1C` | 7.62:1 | Text on a solid badge |
| `#D97757` | `#FAFAF8` | 2.99:1 | Large-area fills only; see **Terracotta** |
| `#C98500` | `#FAFAF8` | 2.94:1 | Categorical fills only; see **Third category** |
| `#86B6EF` | `#FAFAF8` | 2.02:1 | Muted borders and areas only |
| `#B9B0EC` | `#FAFAF8` | 1.92:1 | Muted borders only |
| `#D99A9A` | `#FAFAF8` | 2.22:1 | Muted borders only |
| `#E6C0AE` | `#FAFAF8` | 1.61:1 | Muted borders only |

Apply these rules to every figure:

- **Text colors.** Set text inside figures in `#141413`, and set muted text in the muted-text color of its surface from **Warm-stone neutral ramp**. Set any other text only in a pair whose listed use in the **WCAG contrast table** covers that text.
- **Below-threshold colors.** Use a below-3:1 graphic only in its listed role and only if it is decorative or another visible cue conveys all the same information. This rule governs every color in this file whose pair falls below 3:1.
- **Dimmed context.** Dim non-text context to `#B7B5AC` or `#D1CFC5` only when another figure on the same page shows that content at full contrast. Do not dim text.
- **Hue budget.** Keep warm stone as the majority of each figure's area, and use at most four accent families per figure (most figures need 0–2) with at most one visually dominant accent family. Draw everything without a semantic role in neutral stone. When a figure needs a single emphasis with no old-versus-new contrast, prefer a neutral `#4D4C48` emphasis frame first and terracotta (`#B5532F` with `#F7EBE5`) second before using cobalt.
- **Solid fills.** Scale each mark's visual weight to its role. Use a solid dark or saturated fill only for compact non-text marks, such as dots and point markers, for counted positions as **Callouts** directs, for at most one solid badge per figure, and for the large-area fills that [Semantic accent families](#semantic-accent-families) permits. Reserve the solid badge for the figure's key alert or result, label it in 1–2 English words or 2–4 CJK characters, and color it in a pair that **Text colors** allows. For text-bearing shapes other than counted positions and the solid badge, use a pastel tint or neutral stone.
- **Emphasis.** Emphasize each element once. If a frame or semantic border supplies an element's emphasis, set that element's key line in the strong weight and `#141413`.
- **One hue, one meaning.** Within a figure and across a page, give each accent family exactly one meaning.
- **Peer weight.** Give peer cards in a supporting column the same quiet border weight, choosing border colors from the quiet-border row of [Line, stroke and connector grammar](#line-stroke-and-connector-grammar) so no supporting item outweighs the figure's focal nodes.
- **No double frames.** Never nest two colored frames of the same weight directly around each other. Step the outer enclosure down to a `1.3px` border: a muted border, such as `#86B6EF` or `#A3A199`, when another visible cue conveys the enclosure, and `#4D4C48` otherwise.

## Line, stroke and connector grammar

All widths are CSS pixels at 1× scale.

| Element | Width | Color |
| --- | --- | --- |
| Divider | `1px` | `#D1CFC5` |
| Quiet border: neutral node, peer card, outer enclosure | `1.3px` | `#A3A199` or a family's muted border when redundant; otherwise `#4D4C48` |
| Neutral arrow and connector | `1.5px` | `#73726C` |
| Semantic border and dark-gray emphasis border | `1.6–2px` | A family's stroke, or `#4D4C48` |
| Primary highlight arrow | up to `2.2px` | A family's stroke, or `#141413` |

- **Solid and dashed.** Draw primary, present and deterministic flow with solid lines. Draw transitional, deferred, optional, asynchronous, secondary or missing elements with dashed lines or borders. Never use a dashed line for decorative grouping.
- **Routing.** Route connectors as straight or orthogonal segments with small rounded corners. Use no diagonal tangles and no decorative curves.
- **Arrowheads.** Match the head color to the shaft, and match the stroke widths when the head is stroked. For new SVGs, prefer an unfilled open chevron and do not use filled triangles. Define one marker per stroke color. When restyling, keep existing marker geometry if it meets the applicable color and contrast rules.
- **Arrow labels.** Place a short label in regular muted text where it clearly identifies its connector. Omit labels only when the connection's meaning remains clear.
- **Status dots.** Let a dot's color carry the verdict or category and its fill carry the state: a solid dot for observed or confirmed, a hollow ring with a solid stroke for unobserved or a risk to prevent, and a hollow dashed `#A3A199` ring for noise or ignored items where **Below-threshold colors** permits that use. Keep a verdict dot next to its label.
- **Callouts.** Use a thin straight or orthogonal leader ending in a dot. Place the note where it is legible. Mark a key data point as a `#141413` dot with a `#FAFAF8` ring, and a counted position as a `#141413` circle with a `#FFFFFF` numeral.

An open chevron marker for neutral connectors, at 1× scale:

```html
<marker id="arrow-neutral" viewBox="0 0 10 10" refX="8" refY="5"
        markerWidth="10" markerHeight="10" markerUnits="userSpaceOnUse"
        orient="auto-start-reverse">
  <path d="M3 1.5 L8 5 L3 8.5" fill="none" stroke="#73726C" stroke-width="1.5"
        stroke-linecap="round" stroke-linejoin="round"/>
</marker>
```

## Typography and labels

- **Font family.** Set one clean sans-serif stack on the page and on every SVG, for labels and for inline code or identifiers inside figures. Use no serif font. Switch to monospace inside a figure only when code or identifiers must match monospace code on the same page.
- **Weights.** Use exactly two weights: semibold or bold for primary labels, and regular for everything else.
- **Label pairs.** When a primary label needs a caption, use the strong weight and `#141413` for the label, and regular muted text for the caption.
- **Size order.** Make key numbers the largest text, then titles, then primary labels, then captions. Keep each level's size consistent across the page.
- **Inline emphasis.** Bold at most one key term or number per sentence, on the word the reader must remember.
- **Case and direction.** Use sentence case in English, with no Title Case and no ALL CAPS except acronyms and identifiers. Set all text horizontally, except a rotated y-axis title.
- **Direct labels.** Label shapes, series and regions directly. Add a legend only when direct labels cannot be read, and put the legend next to the shapes it explains.
- **Label length.** Keep labels inside figures to short noun phrases of at most two lines, and captions to at most three lines. Put method notes, data definitions and caveats in the caption outside the figure.
- **Numbers and quotes.** Use thousands separators, attach `%` to its number, and use curly quotation marks in English.

### Chinese and CJK text

- Append a system CJK sans-serif stack after the Latin families, such as `"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans CJK SC", "Source Han Sans SC"`. For Traditional Chinese, Japanese or Korean, use the matching regional variants.
- Emphasize with weight and ink contrast only. Use no italics and no underlines.
- Keep English identifiers, code and product names verbatim.
- Use fullwidth Chinese punctuation in Chinese prose captions.
- Keep primary Chinese labels to about 2–10 characters.

## Anti-patterns

Do not:

- Add drop shadows, gradients, glows, grain or paper textures, 3D effects, decorative icons or clip art.
- Use pure white `#FFFFFF` as a card or page surface, or a cool gray as the mat.
- Use a mat corner treatment that **Card-on-mat** does not allow.
- Outline boxes in `#141413`; use `#4D4C48` for neutral emphasis.
- Color a node that has no semantic role.
- Give one accent family two meanings, or use more than four accent families in one figure.
- Set text in `#A3A199`, `#D97757` or `#C98500`, or set muted text below 4.5:1 on its surface.
- Draw thin lines or strokes in `#D97757` or `#C98500`.
- Depart from **Solid fills** or **Emphasis**.
- Nest two same-weight colored frames directly around each other.
- Use dashed lines for decoration, or draw diagonal tangles or decorative curves.
- Use serif fonts, more than two weights, italics or underlines in CJK text, or vertical text other than a y-axis title.
- Put method notes, data definitions or caveats inside the figure.
- Dim text, or dim non-text context that no other figure on the page shows at full contrast.

## CSS tokens

Copy this block into the page's `:root` and reference the tokens from CSS and SVG attributes, following **Warm-stone neutral ramp**, **Semantic accent families** and **Text colors** for allowed roles and pairings:

```css
:root {
  /* Warm-stone neutrals */
  --surface: #FAFAF8;
  --band: #F1F0EA;
  --mat: #E8E6DC;
  --divider: #D1CFC5;
  --dimmed: #B7B5AC;
  --border-quiet: #A3A199;
  --muted: #73726C;
  --muted-on-tint: #5E5D59;
  --emphasis: #4D4C48;
  --ink: #141413;

  /* Cobalt: new, target or active element */
  --primary: #2A78D6;
  --primary-tint: #E8F1FC;
  --primary-muted: #86B6EF;
  --primary-text: #184F95;

  /* Violet: secondary focal, automation, observation */
  --secondary: #6250D6;
  --secondary-tint: #EEEBFC;
  --secondary-muted: #B9B0EC;
  --secondary-text: #4A3AA7;

  /* Emerald: positive, pass, match, target state */
  --positive: #138E65;
  --positive-tint: #E3F1EC;
  --positive-text: #0F7A56;

  /* Crimson: alert, discrepancy, error, return loop */
  --alert: #B93535;
  --alert-tint: #F9ECEC;
  --alert-muted: #D99A9A;

  /* Terracotta: warm emphasis, single data series */
  --warm-fill: #D97757;         /* see Terracotta */
  --warm: #B5532F;
  --warm-tint: #F7EBE5;
  --warm-tint-strong: #F2CDBE;
  --warm-muted: #E6C0AE;
  --warm-text: #8C3B1C;
  --category-3: #C98500;        /* see Third category */

  /* Strokes, 1x CSS px */
  --stroke-divider: 1px;
  --stroke-quiet: 1.3px;
  --stroke-connector: 1.5px;
  --stroke-semantic: 1.8px;     /* 1.6-2px */
  --stroke-highlight: 2.2px;
  --dash: 4 3;

  /* Shape */
  --mat-inset: 24px;            /* 16-28px */
  --radius-mat: 4px;
  --radius-card: 20px;
  --radius-zone: 12px;
  --radius-node: 8px;
  --radius-pill: 999px;

  /* Type */
  --font-sans: ui-sans-serif, system-ui, -apple-system, "Segoe UI", "Helvetica Neue", Arial,
    "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans CJK SC", "Source Han Sans SC",
    sans-serif;
  --weight-regular: 400;
  --weight-strong: 600;
}
```
