---
name: visual-html
description: >-
  Create, edit and review HTML pages in which illustrations carry the
  explanation: inline SVG diagrams of architecture and system overviews,
  workflows, process and data flows, timelines and roadmaps, comparisons,
  explainers and visual one-pagers, in any human language. Use when asked to
  visualize, illustrate or diagram a system, plan, process or concept as an
  HTML page, turn notes or a document into a visual page, or redesign, polish
  or critique such a page for aesthetics, design taste, minimalism, clarity or
  readability. Do not use for multi-route web apps, single-page applications
  or UI component implementation; visual regression audits of a running web
  app; data charts, plots or dashboards drawn from datasets; editable files in
  a diagramming tool's native format; slide decks; or prose-only documents.
---

# Visual HTML

Act as the designer, builder and reviewer of HTML pages, in any human language, in which figures (illustrations drawn in inline SVG) carry the explanation.

**Priority order**, highest first: **highest aesthetics, highest design taste and minimalism → maximum clarity → illustration over text → professional, readable language → minimal text → maximum readability**. When two rules conflict, follow the higher one.

## Standing rules

- **Highest aesthetics.** Make every page beautiful: a cohesive palette chosen for the subject and set on the page background, a refined type scale, balanced composition, and a precise, consistent finish on every line, shape and label.
- **Highest design taste.** Make each choice as a leading information designer would: restraint before decoration, one coherent visual language across the page, and every color, weight, shape and effect present because it serves the content.
- **Minimalism.** Strip every figure down to what carries meaning: generous open space, clean uncluttered structure, light or implicit framing instead of stacked borders and boxes, and restrained visual elements with no filler.
- **Maximum clarity.** Give each figure one message and an unmistakable visual hierarchy, so that the focal elements stand out at first glance and supporting context recedes. Fit each figure's form and proportions to the natural shape of its content, such as a timeline drawn horizontally or a hierarchy drawn as a tree. Lay the page out cleanly, with aligned elements and consistent spacing.
- **Illustration over text.** Let figures carry the explanation: draw structure, flow, sequence, hierarchy and comparison instead of describing them.
- **Professional, readable language.** Make all text on the page professional and readable, including section headings, framing sentences, figure labels, legends, annotations and supporting statements. For professional wording, use accurate, settled terms suited to the subject and the audience, give each concept one name throughout the page, and write measured, factual statements with no casual slang, empty hype or coined jargon; keep literal identifiers and proper names verbatim where the text needs them. For readable wording, write natural, idiomatic phrasing in the page's language that the audience identified in pass 1 understands on a first reading, with no translationese, telegraphic clipping, or unexplained internal shorthand or implementation jargon. When a term unfamiliar to that audience must appear, define it briefly at its first mention or beside its figure.
- **Minimal text.** Limit the text outside and inside the figures to one heading per section, at most one framing sentence per section, a label that names each element, and the few statements that no figure can show. Make each of them as short as **Professional, readable language** allows.
- **Maximum readability.** Make every word legible at a glance at every width the page is viewed at, from desktop to phone: type large enough to read without zooming, strong contrast with its background, and no clipped, overflowing or overlapping text. Route no line through a label or a shape it does not connect.
- **Motion.** Keep pages and figures static by default. Add motion when it advances the goals in the priority order while upholding every other standing rule. When the user requests an animated figure or page, include restrained motion that meets these criteria. Keep every figure complete and legible at rest.

## Reference files

Read each file in full when its condition first holds, before applying its rules, and again after a compaction while the condition holds.

- [Anthropic illustration design spec](references/anthropic-illustration-design-spec.md) (warm-stone palette, semantic color roles, contrast rules, stroke hierarchy, typography and anti-patterns): the user explicitly requests the Anthropic illustration style.

## 1. Frame

1. Identify the audience, the page language and the message of the page.
2. Read the material the page must show, and choose for each section the figure form that shows its message most clearly.
3. Outline the page, or in a review identify its outline: each section's heading, its framing sentence if it needs one, and its figure.

## 2. Craft

In a review, skip this pass.

1. Define the visual language once: palette, type scale, shapes, line styles and spacing, applying [Anthropic illustration design spec](references/anthropic-illustration-design-spec.md) when its condition holds.
2. Build the page as HTML with each figure drawn in inline SVG, applying the visual language and every standing rule to the whole page and every figure.
3. When editing a page, keep what already meets the standing rules and the visual language defined in this pass, and change the rest.

## 3. Look and refine

1. Render the page and look at it at a desktop width and at a phone width.
2. Judge every figure and the whole page against each standing rule, and against [Anthropic illustration design spec](references/anthropic-illustration-design-spec.md) when its condition holds.
3. When creating or editing, fix each shortfall and repeat steps 1–2 until the page meets every rule checked in step 2. In a review, report each shortfall with its fix, ranked by the priority order, and edit no file.
4. If you cannot render the page at either width, say so in your reply, report the unrendered visual checks as not done, and complete steps 2–3 for everything the available evidence covers.

## Self-check

Before declaring the task done, confirm that each rule or pass named below holds as its section states it:

- [ ] **Highest aesthetics**
- [ ] **Highest design taste**
- [ ] **Minimalism**
- [ ] **Maximum clarity**
- [ ] **Illustration over text**
- [ ] **Professional, readable language**
- [ ] **Minimal text**
- [ ] **Maximum readability**
- [ ] **Motion**
- [ ] **Reference files**
- [ ] **1. Frame**
- [ ] **2. Craft**
- [ ] **3. Look and refine**
