import { expect, test } from "@playwright/test";

import { rewriteMathDelimiters } from "../../src/lib/math-detect";

interface Case {
  id: string;
  input: string;
  output: string;
}

const CASES: Case[] = [
  { id: "dd-inline", input: "The formula $$E=mc^2$$ is famous.", output: "The formula $$E=mc^2$$ is famous." },
  { id: "dd-block", input: "$$\nE = mc^2\n$$", output: "$$\nE = mc^2\n$$" },
  { id: "paren", input: "Inline \\(E=mc^2\\) here.", output: "Inline $$E=mc^2$$ here." },
  { id: "bracket", input: "\\[\nE = mc^2\n\\]", output: "$$\nE = mc^2\n$$" },
  { id: "single-x", input: "Let $x$ be unknown.", output: "Let $$x$$ be unknown." },
  { id: "digit-start", input: "Solve $2x+1$ now.", output: "Solve $$2x+1$$ now." },
  { id: "power", input: "About $10^5$ items.", output: "About $$10^5$$ items." },
  { id: "times", input: "Speed $3 \\times 10^8$ m/s.", output: "Speed $$3 \\times 10^8$$ m/s." },
  { id: "text-kg", input: "Mass $5\\text{ kg}$ here.", output: "Mass $$5\\text{ kg}$$ here." },
  { id: "inequality", input: "Range $0 < x < 1$ holds.", output: "Range $$0 < x < 1$$ holds." },
  { id: "chinese-tight", input: "设$x$为未知数。", output: "设$$x$$为未知数。" },
  { id: "two-on-line", input: "Use $a$ and $b$ together.", output: "Use $$a$$ and $$b$$ together." },
  { id: "table", input: "| $x$ | $y$ |\n| --- | --- |", output: "| $$x$$ | $$y$$ |\n| --- | --- |" },
  { id: "mixed", input: "The fee is $5 and the slope is $m$.", output: "The fee is $5 and the slope is $$m$$." },
  { id: "prices-and", input: "This costs $5 and $10 today.", output: "This costs $5 and $10 today." },
  { id: "prices-cn", input: "这件商品价格是 $5 和 $10，请确认。", output: "这件商品价格是 $5 和 $10，请确认。" },
  { id: "range", input: "Budget $5-$10 per item.", output: "Budget $5-$10 per item." },
  { id: "thousands", input: "It costs $1,000 even.", output: "It costs $1,000 even." },
  { id: "us-prefix", input: "Pay US$5 now.", output: "Pay US$5 now." },
  { id: "per-month", input: "Plans are $5/month and $10/month.", output: "Plans are $5/month and $10/month." },
  { id: "millions", input: "Raised $5M last year.", output: "Raised $5M last year." },
  { id: "shell-home", input: "Echo $HOME and $PATH.", output: "Echo $HOME and $PATH." },
  { id: "escaped", input: "Price is \\$5 and \\$10.", output: "Price is \\$5 and \\$10." },
  { id: "fence", input: "```\n$$E=mc^2$$\n$x$\n\\(y\\)\n```", output: "```\n$$E=mc^2$$\n$x$\n\\(y\\)\n```" },
  { id: "inline-code", input: "Use `$x$` and `$$E=mc^2$$`.", output: "Use `$x$` and `$$E=mc^2$$`." },
  { id: "link-url", input: "See [id](https://ex.com/$HOME/path).", output: "See [id](https://ex.com/$HOME/path)." },
  { id: "unclosed-dd", input: "See $$\nE = mc^", output: "See $$\nE = mc^" },
  { id: "lone-dollar", input: "A lone $ does not eat later text.", output: "A lone $ does not eat later text." },
  { id: "spaced-single", input: "Not math: $ x $.", output: "Not math: $ x $." },
  { id: "pure-five", input: "The token $5$ stays a price.", output: "The token $5$ stays a price." },
  { id: "shell-closed", input: "Keep $HOME$ as a name.", output: "Keep $HOME$ as a name." },
  { id: "greek", input: "Angle $\\alpha$ here.", output: "Angle $$\\alpha$$ here." },
  { id: "capital-x", input: "Let $X$ be a matrix.", output: "Let $$X$$ be a matrix." },
  { id: "capital-a", input: "Let $A$ be a set.", output: "Let $$A$$ be a set." },
  { id: "chem", input: "Water is $H_2O$.", output: "Water is $$H_2O$$." },
  { id: "two-caps", input: "Let $AB$ be a matrix.", output: "Let $AB$ be a matrix." },
  { id: "unclosed-single", input: "Streaming $x + 1", output: "Streaming $x + 1" },
  { id: "cents", input: "The token $5.99$ stays a price.", output: "The token $5.99$ stays a price." },
  { id: "closed-thousands", input: "The token $1,000$ stays a price.", output: "The token $1,000$ stays a price." },
  { id: "closed-range", input: "Budget $5-$10$ per item.", output: "Budget $5-$10$ per item." },
  { id: "closed-month", input: "Plan $5/month$ stays a price.", output: "Plan $5/month$ stays a price." },
  { id: "digit-after", input: "Not math: $x$5.", output: "Not math: $x$5." },
  { id: "parens", input: "See ($x$) here.", output: "See ($$x$$) here." },
  { id: "subscript", input: "Index $x_1$ here.", output: "Index $$x_1$$ here." },
  { id: "equation", input: "Set $n=5$ now.", output: "Set $$n=5$$ now." },
  { id: "cjk-prose", input: "把$未知数$留作文字。", output: "把$未知数$留作文字。" },
  { id: "code-only", input: "Use `$x$` only.", output: "Use `$x$` only." },

  // F1: a price must not pair with a later formula's dollar.
  {
    id: "f1-cn-price-formula",
    input: "价格是$5，公式是$x$。",
    output: "价格是$5，公式是$$x$$。",
  },
  {
    id: "f1-cn-item-formula",
    input: "这件$5的商品满足$E=mc^2$。",
    output: "这件$5的商品满足$$E=mc^2$$。",
  },
  {
    id: "f1-en-price-formula",
    input: "It costs $5. The formula ($x$) follows",
    output: "It costs $5. The formula ($$x$$) follows",
  },
  {
    id: "f1-en-pay-then-solve",
    input: "Pay $5. Then solve $2x+1$.",
    output: "Pay $5. Then solve $$2x+1$$.",
  },
  {
    id: "f1-cn-budget-inequality",
    input: "预算$10，不等式是$0 < x < 1$。",
    output: "预算$10，不等式是$$0 < x < 1$$。",
  },
  {
    id: "f1-en-speed-and-cost",
    input: "Speed $3 \\times 10^8$ m/s and cost $5.",
    output: "Speed $$3 \\times 10^8$$ m/s and cost $5.",
  },
  {
    id: "f1-en-mass-and-price",
    input: "Mass $5\\text{ kg}$ and price $5.",
    output: "Mass $$5\\text{ kg}$$ and price $5.",
  },
  {
    id: "f1-cn-mass-and-price",
    input: "质量$5\\text{ kg}$，价格$5。",
    output: "质量$$5\\text{ kg}$$，价格$5。",
  },

  // F2: bare URLs and autolinks keep the address byte-for-byte.
  {
    id: "f2-bare-url",
    input: "See https://ex.com/$id$/path now.",
    output: "See https://ex.com/$id$/path now.",
  },
  {
    id: "f2-autolink",
    input: "See <https://ex.com/$id$/path> now.",
    output: "See <https://ex.com/$id$/path> now.",
  },
  {
    id: "f2-url-then-formula",
    input: "See https://ex.com/$id$/path and $x$.",
    output: "See https://ex.com/$id$/path and $$x$$.",
  },

  // F3: tilde fences, long fences, multi-backtick code, indented code.
  {
    id: "f3-tilde-fence",
    input: "~~~\n$x$\n~~~",
    output: "~~~\n$x$\n~~~",
  },
  {
    id: "f3-tilde-unclosed",
    input: "~~~\n$x$",
    output: "~~~\n$x$",
  },
  {
    id: "f3-long-backtick-fence",
    input: "````\n$x$\n````",
    output: "````\n$x$\n````",
  },
  {
    id: "f3-long-tilde-fence",
    input: "~~~~\n$x$\n~~~~",
    output: "~~~~\n$x$\n~~~~",
  },
  {
    id: "f3-multi-backtick-inline",
    input: "Use ``$x$`` here.",
    output: "Use ``$x$`` here.",
  },
  {
    id: "f3-unclosed-multi-backtick",
    input: "Use ``$x$",
    output: "Use ``$x$",
  },
  {
    id: "f3-backticks-inside-code",
    input: "Use `` `$x$` `` here.",
    output: "Use `` `$x$` `` here.",
  },
  {
    id: "f3-indented-code",
    input: "Intro.\n\n    indented $y$",
    output: "Intro.\n\n    indented $y$",
  },
  {
    id: "f3-tab-indented-code",
    input: "Intro.\n\n\tindented $y$",
    output: "Intro.\n\n\tindented $y$",
  },
  {
    id: "f3-list-item-formula",
    input: "- Solve $x$ here",
    output: "- Solve $$x$$ here",
  },
  {
    id: "f3-indented-list-item",
    input: "- parent\n    - nested $y$",
    output: "- parent\n    - nested $$y$$",
  },
  {
    id: "f3-list-continuation",
    input: "- item\n    continued $x$",
    output: "- item\n    continued $$x$$",
  },

  // Percentages, scheme-less addresses, and code nested in list items.
  {
    id: "percent",
    input: "A $5\\%$ coupon pays yearly.",
    output: "A $$5\\%$$ coupon pays yearly.",
  },
  {
    id: "percent-cn",
    input: "置信水平取 $95\\%$。",
    output: "置信水平取 $$95\\%$$。",
  },
  {
    id: "percent-bare",
    input: "The token $5%$ stays text.",
    output: "The token $5%$ stays text.",
  },
  {
    id: "percent-price",
    input: "It fell $5 (10\\%) and $x$ rose.",
    output: "It fell $5 (10\\%) and $$x$$ rose.",
  },
  {
    id: "www-url",
    input: "Mirror www.ex.com/$id$/path here.",
    output: "Mirror www.ex.com/$id$/path here.",
  },
  {
    id: "ftp-url",
    input: "Mirror ftp://ex.com/$id$/path here.",
    output: "Mirror ftp://ex.com/$id$/path here.",
  },
  {
    id: "url-then-code",
    input: "See https://ex.com/`$x$` here.",
    output: "See https://ex.com/`$x$` here.",
  },
  {
    id: "list-code-bullet",
    input: "- item\n\n      echo $x$\n",
    output: "- item\n\n      echo $x$\n",
  },
  {
    id: "list-code-deep",
    input: "- item\n\n        echo $x$\n",
    output: "- item\n\n        echo $x$\n",
  },
  {
    id: "list-code-tab",
    input: "- item\n\n\t\techo $x$\n",
    output: "- item\n\n\t\techo $x$\n",
  },
  {
    id: "list-code-ordered",
    input: "1. item\n\n       echo $x$\n",
    output: "1. item\n\n       echo $x$\n",
  },
  {
    id: "list-code-second-line",
    input: "- item\n\n      a\n\n      echo $x$\n\n  then $y$",
    output: "- item\n\n      a\n\n      echo $x$\n\n  then $$y$$",
  },
  {
    id: "list-paragraph",
    input: "- item\n\n    continued $x$",
    output: "- item\n\n    continued $$x$$",
  },
  {
    id: "ordered-paragraph",
    input: "1. item\n\n   continued $x$",
    output: "1. item\n\n   continued $$x$$",
  },
  {
    id: "nested-list-paragraph",
    input: "- a\n  - b\n\n      under b $x$",
    output: "- a\n  - b\n\n      under b $$x$$",
  },
  {
    id: "lazy-line-paragraph",
    input: "- item\nstill item\n\n    continued $x$",
    output: "- item\nstill item\n\n    continued $$x$$",
  },
  {
    id: "code-after-list",
    input: "- item\n\ntext\n\n    echo $x$",
    output: "- item\n\ntext\n\n    echo $x$",
  },
  {
    id: "placeholder-text",
    input: "`\u0000HOLD0\u0000` and $x$",
    output: "`\u0000HOLD0\u0000` and $$x$$",
  },
  {
    id: "list-tilde-fence",
    input: "- a\n  - b\n\n    ~~~\n    $x$\n    ~~~\n\n    $y$",
    output: "- a\n  - b\n\n    ~~~\n    $x$\n    ~~~\n\n    $$y$$",
  },
];

const STREAM_CASES = [
  "价格是$5，公式是$x$。",
  "这件$5的商品满足$E=mc^2$。",
  "It costs $5. The formula ($x$) follows",
  "Pay $5. Then solve $2x+1$.",
  "预算$10，不等式是$0 < x < 1$。",
  "Speed $3 \\times 10^8$ m/s and cost $5.",
  "Mass $5\\text{ kg}$ and price $5.",
  "质量$5\\text{ kg}$，价格$5。",
  "See https://ex.com/$id$/path now.",
  "See <https://ex.com/$id$/path> now.",
  "See https://ex.com/$id$/path and $x$.",
  "~~~\n$x$\n~~~",
  "~~~~\n$x$\n~~~~",
  "````\n$x$\n````",
  "Use ``$x$`` here.",
  "Use ``$x$",
  "Intro.\n\n    indented $y$",
  "Intro.\n\n\tindented $y$",
  "- parent\n    - nested $y$",
];

function priceBecameMath(
  input: string,
  got: string,
  amount: string,
): boolean {
  if (!input.includes(`$${amount}`)) return false;
  // `$5\text{ kg}$` rewrites to `$$5\text{ kg}$$`. That is a formula, not a
  // price. A rewritten price is `$$5` followed by a closer or by prose.
  return new RegExp(`\\$\\$${amount}(?:$|[^0-9A-Za-z\\\\^_])`).test(got);
}

test.describe("math delimiter rewrite", () => {
  for (const { id, input, output } of CASES) {
    test(id, () => {
      expect(rewriteMathDelimiters(input)).toBe(output);
    });
  }

  test("a streaming prefix never invents a formula or rewrites a price", () => {
    for (const input of STREAM_CASES) {
      const full = rewriteMathDelimiters(input);
      for (let n = 1; n <= input.length; n += 1) {
        const prefix = input.slice(0, n);
        const got = rewriteMathDelimiters(prefix);
        if (!full.includes("$$") && !prefix.includes("$$")) {
          expect(got, prefix).not.toContain("$$");
        }
        expect(priceBecameMath(input, got, "5"), prefix).toBe(false);
        expect(priceBecameMath(input, got, "10"), prefix).toBe(false);
      }
    }
  });
});
