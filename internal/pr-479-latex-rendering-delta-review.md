---
cursor:
  subagentId: "bc-6c5c95b8-368b-5422-9654-1b032247a123"
---

# PR 479 delta correctness review

**Verdict: revise**

Head `3aca90ac5bbe5c20f2a8d2d2e384fc783db2ad73` fixes the three defects from the first review of `fd99cd29a76fefa723af9214beee1f4838c1e18b`. Three remaining defects still break the delta brief. A common `$n\%$` formula stays plain. A `www.` autolink href changes. Indented code that follows a list item is rewritten. Confidence is high because each defect was reproduced in `rewriteMathDelimiters` and in Chromium on this head.

This review does not repeat the first review's proofs of KaTeX trust, lazy load, share, print, copy, or the original F1–F3 reproductions, except where this delta claimed to close them.

## Issues

### D1. `$n\%$` stays plain, and the browser drops the backslash

- Location: `/tmp/pr479-new/web/src/lib/math-detect.ts:287-295`. `digitStartLooksLikeMath` treats TeX as `/\\[A-Za-z]+/`. `\%` is not a letter command, so a body such as `100\%` has no TeX, operator, or variable and is rejected. `/tmp/pr479-new/web/src/lib/math-detect.ts:277-280` then refuses every digit-start span that fails that check.
- Contract: the plan and this brief say a missed formula is a problem when it is common in real answers. `$5\%$`, `$100\%$` and `$95\%$` are common in finance and statistics answers. The old head rendered them.
- Reproduction: rewrite `The return is $100\%$ of principal.` to the same source. In Chromium the answer text was `The return is $100%$ of principal.` with 0 `.katex` nodes. The same miss happened for `A $5\%$ coupon pays annually.` and `置信水平取 $95\%$`. Screenshot: `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/media/latex/review-delta/desktop-percent-display.png`.
- Fix: in `digitStartLooksLikeMath`, count `\%` as TeX evidence, for example `const hasTex = /\\(?:[A-Za-z]+|%)/.test(body)`. Keep `$5%` without a backslash as plain text. Add `$5\%$`, `$100\%$` and `$95\%$` to `/tmp/pr479-new/web/src/lib/math-detect.test.mjs` and to the Playwright price-and-formula case, and assert that those spans render.

### D2. A `www.` autolink href is rewritten

- Location: `/tmp/pr479-new/web/src/lib/math-detect.ts:6-7` masks only `https?://` URLs and `<https?://...>` autolinks. `/tmp/pr479-new/web/src/lib/math-detect.ts:26-27` never holds a `www.` address. Streamdown then autolinks the rewritten text.
- Contract: this brief says bare URLs and autolinks stay untouched and the href stays byte-for-byte the same.
- Reproduction: rewrite `Mirror www.ex.com/$id$/path here.` to `Mirror www.ex.com/$$id$$/path here.`. Chromium showed that rewritten address. The rendered `href` was `http://www.ex.com/$$id$$/path`. The same page kept `https://ex.com/$id$/path` byte-for-byte. Screenshot: `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/media/latex/review-delta/desktop-www-href.png`.
- Fix: in `maskProtected`, hold `www.` autolinks the same way as bare `https?://` URLs, before delimiter rewrite. Add `www.ex.com/$id$/path` to the delimiter tests and to the Playwright href assertion.

### D3. Indented code after a list item is rewritten

- Location: `/tmp/pr479-new/web/src/lib/math-detect.ts:80-94`. `inList` stays true across a blank line. A later indented line is therefore not treated as code, even when the markdown parser renders it as a code block. Four-space list continuation still needs to render, and it does. Six or more spaces after `- item` is code in this parser, and the detector still rewrites `$x$`.
- Contract: this brief says indented code stays untouched, while formulas inside indented list items still render.
- Reproduction: rewrite `- item\n\n        echo $x$\n` to `- item\n\n        echo $$x$$\n`. Chromium showed a code block whose text was `echo $$x$$`. The rewrite function also changed a 6-space indent and `1. item` the same way. A 4-space continuation `- item\n\n    continued $x$` correctly rendered `x`. After a list that had already ended with a paragraph, `    echo $x$` stayed source. Screenshots: `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/media/latex/review-delta/desktop-list-8space-code.png` and `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/media/latex/review-delta/desktop-list-end-para-indent.png`.
- Fix: while `inList` is true, still mask a line as indented code when it is indented by at least 6 spaces, or by a tab, and `LIST_MARKER` does not match `line.trimStart()`. Keep 4-space list continuation unmasked so `- parent\n    - nested $y$` and `- item\n    continued $x$` still render. Add the 6-space and 8-space cases to the delimiter tests and to the Playwright code case.

## What held

- F1 held in the rewrite function and in the browser. `价格是$5，公式是$x$。`, `这件$5的商品满足$E=mc^2$。`, `It costs $5. The formula ($x$) follows`, `Pay $5. Then solve $2x+1$.`, `预算$10，不等式是$0 < x < 1$。`, `Speed $3 \times 10^8$ m/s and cost $5.` and `Mass $5\text{ kg}$ and price $5.` kept the price and rendered the later formula. `$2x+1$`, `$3 \times 10^8$`, `$5\text{ kg}$` and `$0 < x < 1$` rendered. Screenshot: `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/media/latex/review-delta/desktop-f1-mixed.png`.
- F2 held for `https://`, `http://`, `<https://...>` and markdown links. Those hrefs stayed `https://ex.com/$id$/path`, `http://ex.com/$id$/path` and `https://ex.com/$HOME/path`. A later `$x$` after a bare URL still rendered. Screenshot: `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/media/latex/review-delta/desktop-f2-urls.png`.
- F3 held for `~~~` fences, four-backtick fences, multi-backtick inline ``$q$``, four-space and tab indented code after a paragraph, and nested list formulas. Screenshot: `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/media/latex/review-delta/desktop-f3-code.png`.
- Streaming `MATH_MIX_STREAM:` kept `价格是$5，公式是$x` as source with 0 `.katex` nodes. After the closer, both `$x$` formulas rendered and both prices stayed text. Screenshots: `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/media/latex/review-delta/streaming-mid.png` and `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/media/latex/review-delta/streaming-done.png`.
- 101 realistic Chinese and English lines from finance, physics, statistics, shell and programming produced no price-to-formula rewrite. The only formula misses that matter are the `$n\%$` cases in D1. `$HOME`, `$PATH`, `$1`, fenced `$x$`, inline `` `$id$` `` and `echo $HOME` stayed text. Screenshot: `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/media/latex/review-delta/desktop-realistic-pack.png`.
- The new table has 70 exact-output cases plus streaming prefixes. `node --experimental-strip-types src/lib/math-detect.test.mjs` passed on `3aca90a` and failed on `fd99cd2` for F1, F2, F3 and the streaming price checks. `/tmp/pr479-new/web/src/lib/math-detect.test.mjs` is still absent from `package.json` and CI.
- A 20,388-character mixed answer rewrote in 8.83 ms. Rewriting every 200-character streaming prefix of that answer took 57.13 ms in total. Hostile inputs of 16k–96k characters, including long `$` runs, backtick runs, URLs, TeX chunks and links, finished in under 21 ms. Doubling those inputs about doubled the time. No exponential blow-up appeared.

## Formulas that stay plain text

These stayed source on this head:

- `$5$`, `$10$`, `$5.99$`, `$1,000$`, `$3.14$`, `$0.05$`
- `$5\%$`, `$100\%$`, `$95\%$`, `$5%$`
- `$HOME$`, `$PATH$`, `$USD$`, `$AB$`, `$FOO_BAR$`
- `$ x $`
- `$未知数$`
- `$5 kg$`, `$5kg$`, `$5 USD$`, `$5-10$`, `$5/month$`
- `$1e-9$`
- a cross-line span `$x` then `+1$` on the next line
- `$x$` after an unclosed `$$` in the same message

`$2x+1$`, `$10^5$`, `$3 \times 10^8$`, `$5\text{ kg}$`, `$0 < x < 1$`, `$1/2$`, `$2^n$`, `$30^\circ$` and `$1.6\times 10^{-19}$` rendered.

## CI

On head `3aca90ac5bbe5c20f2a8d2d2e384fc783db2ad73`, `changes` succeeded at 15:47 SGT, `api` succeeded at 15:51 SGT, and Vercel Preview Comments succeeded. At the last poll, `web-e2e` and `web-coverage` were still in progress. This review did not rerun the full suite.

## Unchecked

- `web-e2e` and `web-coverage` had not finished.
- No live screen reader was used.
- Share, print, copy, dark mode and phone overflow were not rechecked. The delta does not change those renderer paths.
- `ftp://ex.com/$id$/path` was rewritten by the function and was not opened in the browser.

## Screenshots

- `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/media/latex/review-delta/desktop-f1-mixed.png`
- `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/media/latex/review-delta/desktop-f2-urls.png`
- `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/media/latex/review-delta/desktop-www-href.png`
- `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/media/latex/review-delta/desktop-f3-code.png`
- `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/media/latex/review-delta/desktop-list-8space-code.png`
- `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/media/latex/review-delta/desktop-list-end-para-indent.png`
- `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/media/latex/review-delta/desktop-percent-display.png`
- `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/media/latex/review-delta/desktop-percent-and-keepers.png`
- `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/media/latex/review-delta/desktop-realistic-pack.png`
- `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/media/latex/review-delta/streaming-mid.png`
- `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/media/latex/review-delta/streaming-done.png`
