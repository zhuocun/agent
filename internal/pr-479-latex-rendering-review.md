---
cursor:
  subagentId: "bc-262fe830-cb3e-586c-8dac-0810207c7864"
---

# PR 479 correctness review

**Verdict: revise**

Head `fd99cd29a76fefa723af9214beee1f4838c1e18b` of [PR 479](https://github.com/zhuocun/agent/pull/479) renders closed `$$`, `\(...\)`, `\[...\]` and many conservative `$...$` formulas with lazy KaTeX. Three delimiter defects remain. The first one turns a Chinese price and a later formula on the same line into the wrong text. Confidence is high on those three because each was reproduced on this head in the rewrite function and in the browser.

## Issues

### F1. A Chinese price beside a later `$...$` on the same line becomes math

- Location: `/agent/repos/agent/web/src/lib/math-detect.ts:107-116` takes the next `$` on the line as the closer. `/agent/repos/agent/web/src/lib/math-detect.ts:128-144` accepts the span when it starts with a digit and also contains CJK, because the CJK guard at lines 142-143 requires the body to have no Latin letters, digits or TeX operators.
- Contract: zhuocun's decision and `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/plans/latex-rendering.plan.md` require a conservative `$...$` rule that never turns prices into formulas. The plan says that a missed formula is better than a damaged price. `/agent/repos/agent/docs/design/UI_STANDARDS.md:420` says prices stay literal.
- Reproduction: rewrite `价格是$5，公式是$x$。` to `价格是$$5，公式是$$x$。`. In the browser the answer text became `价格是5，公式是x$。` and the later `$x$` stayed source. Rewrite `这件$5的商品满足$E=mc^2$。` to `这件$$5的商品满足$$E=mc^2$。`. The browser showed `这件5的商品满足E=mc^2$。` and did not render `E=mc^2`. English `$5 and $m$` still survived because the false body ends with a space. Screenshot: `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/media/latex/review/desktop-light-chinese-price-formula.png`.
- Fix: reject a `$...$` body that starts with a digit and then contains CJK or Chinese punctuation such as `，。、；：`. Keep `$2x+1$`, `$10^5$` and `设$x$`. Add both Chinese lines to `/agent/repos/agent/web/src/lib/math-detect.test.mjs` and to `/agent/repos/agent/web/tests/e2e/markdown-math.spec.ts`, and assert that the price text stays and that the later formula still renders.

### F2. Bare URLs and autolinks rewrite `$...$` inside the address

- Location: `/agent/repos/agent/web/src/lib/math-detect.ts:5-24` masks fenced ``` blocks, inline code and markdown link destinations. It does not mask a bare `https://` URL or a `<https://...>` autolink.
- Contract: the approved plan says link addresses stay original text.
- Reproduction: rewrite `See https://ex.com/$id$/path now.` to `See https://ex.com/$$id$$/path now.`. The browser showed that rewritten URL, and the rendered `href` was `https://ex.com/$$id$$/path`. The same rewrite happened for `<https://ex.com/$id$/path>`. A markdown link `[id](https://ex.com/$HOME/path)` stayed protected. Screenshot: `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/media/latex/review/desktop-light-tilde-indent-url.png` and `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/media/latex/review/desktop-light-adversarial.png`.
- Fix: in `maskProtected`, hold bare `https?://` URLs and `<https?://...>` autolinks before delimiter rewrite. Add both cases to the delimiter tests and to the e2e case that already checks a markdown link `href`.

### F3. Tilde fences and indented code rewrite `$x$`

- Location: `/agent/repos/agent/web/src/lib/math-detect.ts:5` masks only ``` fences. `/agent/repos/agent/web/tests/e2e/markdown-math.spec.ts:94-118` checks only ``` fences, inline code, escaped dollars and markdown links.
- Contract: the approved plan says code blocks stay original text.
- Reproduction: rewrite a `~~~` fence that contains `$x$` to `$$x$$`. Rewrite a four-space indented line `    indented $y$` to `    indented $$y$$`. The browser showed `$$x$$` and `indented $$y$$` inside those code blocks, while a ``` fence kept `$z$`. Screenshot: `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/media/latex/review/desktop-light-tilde-indent-url.png`.
- Fix: mask `~~~` fences the same way as ``` fences, including an unclosed fence. Mask indented code lines that start with four spaces or a tab. Add both cases to the delimiter tests and to the e2e code case.

## What held

- Closed `$$E=mc^2$$`, `\(a+b\)`, a multi-line `\[ c+d \]`, `$x$`, `$2x+1$`, `$10^5$`, `设$x$`, table cells, lists and quotes rendered. Prices with spaces or no closer stayed text: `$5 and $10`, `$5-$10`, `$1,000`, `$5M`, `$5/mo`, `US$5`, and Chinese `$5 和 $10`. Escaped `\$`, inline code and ``` fences stayed source. Screenshot: `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/media/latex/review/desktop-light-core.png`.
- An unfinished `$$` stayed source with no `.katex` and no error flash. After the closer arrived, the formula rendered. A long answer with 160 formulas settled in about 1.7 s. Screenshots: `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/media/latex/review/streaming-unclosed.png` and `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/media/latex/review/streaming-closed.png`.
- `/agent/repos/agent/web/src/lib/math-plugin.ts:89-96` calls KaTeX with `trust: false`, `maxSize: 20` and `maxExpand: 1000`. `\href`, `\url`, `\includegraphics` and `\htmlClass` created no links or images. Invalid `\frac{1}{` and a macro bomb showed source. `\rule{500em}{500em}` measured 363 by 363 px. Screenshot: `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/media/latex/review/desktop-light-invalid-and-trust.png`.
- First load and a plain-text turn requested no math assets. A formula turn fetched the math plugin, KaTeX JavaScript and CSS, and self-hosted `KaTeX_Math-Italic` and `KaTeX_Main-Regular` woff2 files from the app origin. The shared shell measured 167.9 KB gzip and 556.0 KB raw. Local homepage HTML and the Vercel preview homepage HTML contained no `katex` string. Neither response sent a `Content-Security-Policy` header.
- At 375 px a wide display formula scrolled inside itself: overflow-x auto, scroll width 1993, client width 343, page 375/375. Dark mode formula color stayed readable. Forced colors used `rgb(0, 0, 0)`. Rendered formulas included MathML. Copy returned `Copy $x$ and $$E=mc^2$$ please.`. The share page rendered 2 KaTeX nodes and 2 MathML nodes. Print media kept the formula visible. Save as PDF wrote escaped source `Export $$E=mc^2$$ and $x$.` and no KaTeX markup. Word export uses the same HTML builder and was not downloaded.
- The new Playwright cases would fail if formulas stayed source. `/agent/repos/agent/web/src/lib/math-detect.test.mjs` is not in `package.json` or CI, and its 44 cases omit F1, F2 and F3. UI-STREAM-8, UI-LAYOUT-2 and UI-PERF-2 describe the intended behavior. The Chinese price case and the unmasked code and URL cases do not match that text.

## Formulas that stay plain text

These stayed source on this head, either by the conservative rule or because a defect consumed the delimiters:

- `$5$`, `$10$`, `$5.99$`, `$1,000$`
- `$HOME$`, `$PATH$`, `$USD$`, `$AB$`, `$FOO_BAR$`
- `$ x $`
- `$未知数$`
- a cross-line span `$x` then `+1$` on the next line
- `$x$` that appears after an unclosed `$$` in the same message
- `$x$` after F1 consumes the closer, as in `价格是$5，公式是$x$。`
- the outer formula in `$\text{面积 $\text{内}$}$`, which stayed source while the inner `$...$` rendered

`$\text{面积}$` without an inner dollar rendered.

## CI

On head `fd99cd29a76fefa723af9214beee1f4838c1e18b`, `changes` and `api` succeeded. Vercel Preview Comments succeeded. At 15:39 SGT, `web-e2e` and `web-coverage` were still in progress. This review did not wait for those two jobs and did not rerun the full suite.

## Unchecked

- No live screen reader was used. MathML was present in the rendered HTML.
- Word export was not downloaded. The PDF iframe used the same source-HTML builder.
- No Content-Security-Policy header was present on local or preview, so a policy pass could not be observed.
- `web-e2e` and `web-coverage` had not finished at the last poll.

## Screenshots

- `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/media/latex/review/desktop-light-chinese-price-formula.png`
- `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/media/latex/review/desktop-light-tilde-indent-url.png`
- `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/media/latex/review/desktop-light-adversarial.png`
- `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/media/latex/review/desktop-light-core.png`
- `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/media/latex/review/desktop-dark.png`
- `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/media/latex/review/phone-375-wide-formula.png`
- `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/media/latex/review/streaming-unclosed.png`
- `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/media/latex/review/streaming-closed.png`
- `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/media/latex/review/desktop-light-invalid-and-trust.png`
- `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/media/latex/review/share-page.png`
- `/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/media/latex/review/print-media.png`
