import { rewriteMathDelimiters } from "./math-detect.ts";

/** @typedef {{ id: string, input: string, expect: "math" | "literal", note?: string }} Case */

/** @type {Case[]} */
const CASES = [
  { id: "dd-inline", input: "The formula $$E=mc^2$$ is famous.", expect: "math" },
  { id: "dd-block", input: "$$\nE = mc^2\n$$", expect: "math" },
  { id: "paren", input: "Inline \\(E=mc^2\\) here.", expect: "math" },
  { id: "bracket", input: "\\[\nE = mc^2\n\\]", expect: "math" },
  { id: "single-x", input: "Let $x$ be unknown.", expect: "math" },
  { id: "digit-start", input: "Solve $2x+1$ now.", expect: "math" },
  { id: "power", input: "About $10^5$ items.", expect: "math" },
  { id: "chinese-tight", input: "设$x$为未知数。", expect: "math" },
  { id: "two-on-line", input: "Use $a$ and $b$ together.", expect: "math" },
  { id: "table", input: "| $x$ | $y$ |\n| --- | --- |", expect: "math" },
  { id: "mixed", input: "The fee is $5 and the slope is $m$.", expect: "math" },
  { id: "prices-and", input: "This costs $5 and $10 today.", expect: "literal" },
  { id: "prices-cn", input: "这件商品价格是 $5 和 $10，请确认。", expect: "literal" },
  { id: "range", input: "Budget $5-$10 per item.", expect: "literal" },
  { id: "thousands", input: "It costs $1,000 even.", expect: "literal" },
  { id: "us-prefix", input: "Pay US$5 now.", expect: "literal" },
  { id: "per-month", input: "Plans are $5/month and $10/month.", expect: "literal" },
  { id: "millions", input: "Raised $5M last year.", expect: "literal" },
  { id: "shell-home", input: "Echo $HOME and $PATH.", expect: "literal" },
  { id: "escaped", input: "Price is \\$5 and \\$10.", expect: "literal" },
  { id: "fence", input: "```\n$$E=mc^2$$\n$x$\n\\(y\\)\n```", expect: "literal" },
  { id: "inline-code", input: "Use `$x$` and `$$E=mc^2$$`.", expect: "literal" },
  { id: "link-url", input: "See [id](https://ex.com/$HOME/path).", expect: "literal" },
  { id: "unclosed-dd", input: "See $$\nE = mc^", expect: "literal" },
  { id: "lone-dollar", input: "A lone $ does not eat later text.", expect: "literal" },
  { id: "spaced-single", input: "Not math: $ x $.", expect: "literal" },
  { id: "pure-five", input: "The token $5$ stays a price.", expect: "literal" },
  { id: "shell-closed", input: "Keep $HOME$ as a name.", expect: "literal" },
  { id: "greek", input: "Angle $\\alpha$ here.", expect: "math" },
  { id: "capital-x", input: "Let $X$ be a matrix.", expect: "math" },
  { id: "capital-a", input: "Let $A$ be a set.", expect: "math" },
  { id: "chem", input: "Water is $H_2O$.", expect: "math" },
  { id: "two-caps", input: "Let $AB$ be a matrix.", expect: "literal" },
  { id: "unclosed-single", input: "Streaming $x + 1", expect: "literal" },
  { id: "cents", input: "The token $5.99$ stays a price.", expect: "literal" },
  { id: "closed-thousands", input: "The token $1,000$ stays a price.", expect: "literal" },
  { id: "closed-range", input: "Budget $5-$10$ per item.", expect: "literal" },
  { id: "closed-month", input: "Plan $5/month$ stays a price.", expect: "literal" },
  { id: "digit-after", input: "Not math: $x$5.", expect: "literal" },
  { id: "parens", input: "See ($x$) here.", expect: "math" },
  { id: "subscript", input: "Index $x_1$ here.", expect: "math" },
  { id: "equation", input: "Set $n=5$ now.", expect: "math" },
  { id: "cjk-prose", input: "把$未知数$留作文字。", expect: "literal" },
  { id: "code-only", input: "Use `$x$` only.", expect: "literal" },
];

const wrong = [];
for (const c of CASES) {
  const output = rewriteMathDelimiters(c.input);
  const rewritten = output !== c.input;
  const alreadyClosed = /\$\$[\s\S]+\$\$/.test(c.input) && !c.input.includes("```") && !/`[^`]*\$\$/.test(c.input);
  const got = rewritten || alreadyClosed ? "math" : "literal";
  const ok = got === c.expect;
  console.log(
    `${ok ? "ok" : "FAIL"} ${c.id} expect=${c.expect} got=${got}\n  in:  ${JSON.stringify(c.input)}\n  out: ${JSON.stringify(output)}`,
  );
  if (!ok) wrong.push({ ...c, output, got });
}

if (wrong.length) {
  console.error("\nStill wrong:", wrong.map((w) => w.id).join(", "));
  process.exit(1);
}
console.log(`\n${CASES.length} cases passed`);
