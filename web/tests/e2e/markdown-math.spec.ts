// Assistant answers render closed LaTeX. Prices, code, URLs and unclosed
// delimiters stay source. The math chunk stays off the first load.

import { expect, test, type Page } from "./coverage-fixture";

import { BE_URL, waitForBootstrap } from "./helpers";

async function sendAndSettle(page: Page, prompt: string) {
  await page.getByTestId("composer-textarea").fill(prompt);
  await page.getByTestId("composer-send").click();
  const assistant = page.getByTestId("assistant-message").last();
  await expect(assistant).toHaveAttribute("data-status", "done", {
    timeout: 20_000,
  });
  return assistant;
}

async function rewriteAnswer(page: Page, marker: string, answer: string) {
  await page.route(`${BE_URL}/api/conversations/*/messages`, async (route) => {
    const req = route.request();
    if (req.method() !== "POST" || !(req.postData() ?? "").includes(marker)) {
      await route.fallback();
      return;
    }
    const resp = await route.fetch();
    const frames = (await resp.text()).replace(/\r\n/g, "\n").split(/\n\n/);
    const kept = frames.filter((f) => !/^event: answer_delta/m.test(f));
    const at = kept.findIndex((f) => /^event: terminal/m.test(f));
    const delta = `event: answer_delta\ndata: ${JSON.stringify({ text: answer })}`;
    if (at >= 0) kept.splice(at, 0, delta);
    else kept.push(delta);
    await route.fulfill({ response: resp, body: kept.join("\n\n") });
  });
}

function isMathUrl(url: string): boolean {
  return /katex|streamdown[_/-]?math|@streamdown\/math|math-plugin/i.test(url);
}

async function openWithAnswer(page: Page, marker: string, answer: string) {
  await rewriteAnswer(page, marker, answer);
  await page.goto("/");
  await waitForBootstrap(page);
  return sendAndSettle(page, `${marker}: math`);
}

test.describe("math rendering", () => {
  test("closed delimiters render and prices stay text", async ({ page }) => {
    const assistant = await openWithAnswer(
      page,
      "MATH_CORE",
      [
        "Display $$E=mc^2$$ and inline $x$.",
        "TeX \\(a+b\\) and",
        "\\[",
        "c+d",
        "\\]",
        "Solve $2x+1$ and $10^5$.",
        "设$x$为未知数。",
        "Use $a$ and $b$ together.",
        "This costs $5 and $10 today.",
        "这件商品价格是 $5 和 $10，请确认。",
        "Budget $5-$10 per item.",
        "It costs $1,000 even.",
        "Pay US$5 now.",
        "Plans are $5/month and $10/month.",
        "Raised $5M last year.",
        "Echo $HOME and $PATH.",
        "The fee is $5 and the slope is $m$.",
        "价格是$5，公式是$x$。",
        "这件$5的商品满足$E=mc^2$。",
        "It costs $5. The formula ($x$) follows",
        "Pay $5. Then solve $2x+1$.",
        "预算$10，不等式是$0 < x < 1$。",
        "Speed $3 \\times 10^8$ m/s and cost $5.",
        "Mass $5\\text{ kg}$ and price $5.",
      ].join("\n\n"),
    );
    const answer = assistant.getByTestId("assistant-answer");
    await expect(answer.locator(".katex").first()).toBeVisible({
      timeout: 15_000,
    });
    await expect(answer.locator(".katex")).toHaveCount(17);
    await expect(answer.locator(".katex-display")).toHaveCount(1);
    const inlineFlags = await answer.locator(".katex").evaluateAll((nodes) =>
      nodes.map((node) => node.closest(".katex-display") === null),
    );
    expect(inlineFlags.filter(Boolean).length).toBe(16);
    await expect(answer).toContainText("This costs $5 and $10 today.");
    await expect(answer).toContainText("这件商品价格是 $5 和 $10，请确认。");
    await expect(answer).toContainText("Budget $5-$10 per item.");
    await expect(answer).toContainText("It costs $1,000 even.");
    await expect(answer).toContainText("Pay US$5 now.");
    await expect(answer).toContainText("Plans are $5/month and $10/month.");
    await expect(answer).toContainText("Raised $5M last year.");
    await expect(answer).toContainText("Echo $HOME and $PATH.");
    await expect(answer).toContainText("The fee is $5 and the slope is");
    await expect(answer).toContainText("价格是$5，公式是");
    await expect(answer).toContainText("这件$5的商品满足");
    await expect(answer).toContainText("It costs $5. The formula (");
    await expect(answer).toContainText("Pay $5. Then solve");
    await expect(answer).toContainText("预算$10，不等式是");
    await expect(answer).toContainText("m/s and cost $5.");
    await expect(answer).toContainText("and price $5.");
    await expect(answer.locator("math")).not.toHaveCount(0);
  });

  test("code, escaped dollars and link URLs stay literal", async ({ page }) => {
    const assistant = await openWithAnswer(
      page,
      "MATH_CODE",
      [
        "```",
        "$$E=mc^2$$",
        "$x$",
        "\\(y\\)",
        "```",
        "Use `$x$` and `$$E=mc^2$$`.",
        "Price is \\$5 and \\$10.",
        "See [id](https://ex.com/$HOME/path).",
        "See https://ex.com/$id$/path now.",
        "See <https://ex.com/$id$/path> now.",
        "~~~",
        "$x$",
        "~~~",
        "````",
        "$z$",
        "````",
        "Use ``$q$`` here.",
        "",
        "    indented $y$",
        "- parent",
        "    - nested $n$",
        "          echo $c$",
        "See www.ex.com/$id$/path now.",
        "The interval is $95\\%$.",
      ].join("\n\n"),
    );
    const answer = assistant.getByTestId("assistant-answer");
    await expect(answer).toContainText("$$E=mc^2$$");
    await expect(answer).toContainText("$x$");
    await expect(answer).toContainText("\\(y\\)");
    await expect(answer).toContainText("Price is $5 and $10.");
    await expect(answer).toContainText("$z$");
    await expect(answer).toContainText("$q$");
    await expect(answer).toContainText("indented $y$");
    await expect(answer.getByRole("link", { name: "id (ex.com)" })).toHaveAttribute(
      "href",
      "https://ex.com/$HOME/path",
    );
    const hrefs = await answer.locator("a").evaluateAll((nodes) =>
      nodes.map((node) => (node as HTMLAnchorElement).getAttribute("href")),
    );
    expect(hrefs.filter((href) => href === "https://ex.com/$id$/path")).toHaveLength(
      2,
    );
    expect(hrefs).toContain("http://www.ex.com/$id$/path");
    await expect(answer.locator("pre").filter({ hasText: "echo $c$" })).toHaveCount(1);
    await expect(answer.locator(".katex")).toHaveCount(2);
  });

  test("table cells render formulas", async ({ page }) => {
    const assistant = await openWithAnswer(
      page,
      "MATH_TABLE",
      "| $x$ | $y$ |\n| --- | --- |\n| 1 | 2 |",
    );
    const answer = assistant.getByTestId("assistant-answer");
    await expect(answer.locator("table .katex")).toHaveCount(2, {
      timeout: 15_000,
    });
  });

  test("an unclosed formula stays source and a lone dollar leaves later text", async ({
    page,
  }) => {
    const assistant = await openWithAnswer(
      page,
      "MATH_OPEN",
      "See $$\nE = mc^\n\nA lone $ does not eat later text.",
    );
    const answer = assistant.getByTestId("assistant-answer");
    await expect(answer).toContainText("E = mc^");
    await expect(answer).toContainText("A lone $ does not eat later text.");
    await expect(answer.locator(".katex")).toHaveCount(0);
  });

  test("streaming shows formula source until the closer arrives", async ({
    page,
  }) => {
    await page.goto("/");
    await waitForBootstrap(page);
    await page.getByTestId("composer-textarea").fill("MATH_STREAM: mid formula");
    await page.getByTestId("composer-send").click();
    const assistant = page.getByTestId("assistant-message").last();
    const answer = assistant.getByTestId("assistant-answer");
    await expect(answer).toContainText("E = mc^", { timeout: 15_000 });
    // `E = mc^` is also a prefix of the closed `E = mc^2`, so require the
    // unclosed source and the absence of the closer while the stream is open.
    await expect(answer).toContainText("$$");
    await expect(answer).not.toContainText("mc^2");
    await expect(answer.locator(".katex")).toHaveCount(0);
    await expect(assistant).toHaveAttribute("data-status", "done", {
      timeout: 20_000,
    });
    await expect(answer.locator(".katex").first()).toBeVisible({
      timeout: 15_000,
    });
  });

  test("streaming keeps a price as text and renders the later formula", async ({
    page,
  }) => {
    await page.goto("/");
    await waitForBootstrap(page);
    await page.getByTestId("composer-textarea").fill("MATH_MIX_STREAM: mixed");
    await page.getByTestId("composer-send").click();
    const assistant = page.getByTestId("assistant-message").last();
    const answer = assistant.getByTestId("assistant-answer");
    await expect(answer).toContainText("价格是$5，公式是$x", { timeout: 15_000 });
    await expect(answer).not.toContainText("公式是x");
    await expect(answer.locator(".katex")).toHaveCount(0);
    await expect(assistant).toHaveAttribute("data-status", "done", {
      timeout: 20_000,
    });
    await expect(answer).toContainText("价格是$5，公式是");
    await expect(answer).toContainText("It costs $5. The formula (");
    await expect(answer.locator(".katex")).toHaveCount(2, { timeout: 15_000 });
  });

  test("invalid LaTeX stays readable source and trust stays off", async ({
    page,
  }) => {
    const assistant = await openWithAnswer(
      page,
      "MATH_BAD",
      "Bad $$\\frac{1}{$$ and $$\\href{javascript:alert(1)}{click}$$ and $$\\rule{500em}{500em}$$.",
    );
    const answer = assistant.getByTestId("assistant-answer");
    await expect(answer.locator(".katex-error").first()).toBeVisible({
      timeout: 15_000,
    });
    await expect(answer).toContainText("\\frac{1}");
    await expect(answer.locator("a")).toHaveCount(0);
    const rule = answer.locator(".katex-rule");
    await expect(rule).toBeVisible();
    const size = await rule.evaluate((el) => ({
      width: (el as HTMLElement).offsetWidth,
      height: (el as HTMLElement).offsetHeight,
    }));
    expect(size.height).toBeLessThan(500);
    expect(size.width).toBeLessThan(500);
  });

  test("plain text does not fetch math; a formula does", async ({ page }) => {
    const scripts: string[] = [];
    page.on("request", (req) => {
      if (req.resourceType() === "script" || req.resourceType() === "stylesheet") {
        scripts.push(req.url());
      }
    });
    await page.goto("/");
    await waitForBootstrap(page);
    await sendAndSettle(page, "NO_REASONING: plain prose only");
    expect(scripts.filter(isMathUrl)).toEqual([]);

    await rewriteAnswer(page, "MATH_LAZY", "The formula $$E=mc^2$$ is famous.");
    await sendAndSettle(page, "MATH_LAZY: fetch math");
    await expect
      .poll(() => scripts.filter(isMathUrl).length, { timeout: 15_000 })
      .toBeGreaterThan(0);
  });

  test("a long display formula scrolls inside the column on a phone", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const long = Array.from({ length: 40 }, (_, i) => `x_{${i}}`).join("+");
    const assistant = await openWithAnswer(page, "MATH_WIDE", `$$\n${long}\n$$`);
    const display = assistant.locator(".katex-display");
    await expect(display).toBeVisible({ timeout: 15_000 });
    await expect
      .poll(async () =>
        display.evaluate((el) => getComputedStyle(el).overflowX),
      )
      .toBe("auto");
    const metrics = await display.evaluate((el) => ({
      overflowX: getComputedStyle(el).overflowX,
      overscroll: getComputedStyle(el).overscrollBehaviorX,
      scrollWidth: el.scrollWidth,
      clientWidth: el.clientWidth,
      whiteSpace: getComputedStyle(el.querySelector(".katex")!).whiteSpace,
    }));
    expect(metrics.overflowX).toBe("auto");
    expect(metrics.overscroll).toBe("contain");
    expect(metrics.whiteSpace).toBe("nowrap");
    expect(metrics.scrollWidth).toBeGreaterThan(metrics.clientWidth);
    const pageFits = await page.evaluate(
      () =>
        document.scrollingElement!.scrollWidth <=
        document.scrollingElement!.clientWidth + 1,
    );
    expect(pageFits).toBe(true);
  });

  test("copy writes markdown source, print keeps the formula, dark and forced colors stay readable", async ({
    page,
    context,
  }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    const assistant = await openWithAnswer(
      page,
      "MATH_COPY",
      "Copy $x$ please.",
    );
    await expect(assistant.locator(".katex")).toBeVisible({ timeout: 15_000 });
    await assistant.getByTestId("copy").click();
    await expect
      .poll(() => page.evaluate(() => navigator.clipboard.readText()))
      .toContain("$x$");

    await page.emulateMedia({ media: "print" });
    await expect(assistant.locator(".katex")).toBeVisible();
    await page.emulateMedia({ media: "screen" });

    await page.evaluate(() => document.documentElement.classList.add("dark"));
    const dark = await assistant.locator(".katex").evaluate((el) => {
      const color = getComputedStyle(el).color;
      const bg = getComputedStyle(document.body).backgroundColor;
      return { color, bg };
    });
    expect(dark.color).not.toBe(dark.bg);

    await page.emulateMedia({ forcedColors: "active" });
    const forced = await assistant.locator(".katex").evaluate((el) => {
      return getComputedStyle(el).color;
    });
    expect(forced).not.toBe("rgba(0, 0, 0, 0)");
  });

  test("the public share page renders a persisted formula", async ({
    page,
  }) => {
    await page.goto("/");
    await waitForBootstrap(page);

    let createdConvoId = "";
    page.on("response", (response) => {
      if (createdConvoId) return;
      const m = response
        .url()
        .match(/\/api\/conversations\/([^/]+)\/messages$/);
      if (m && response.request().method() === "POST") createdConvoId = m[1];
    });

    await sendAndSettle(page, "MATH: share math");
    await expect.poll(() => createdConvoId, { timeout: 15_000 }).toBeTruthy();

    const shareResp = await page.request.post(
      `${BE_URL}/api/conversations/${createdConvoId}/share`,
    );
    expect(shareResp.status()).toBe(200);
    const share = await shareResp.json();

    await page.goto(share.sharePath);
    const answer = page.getByTestId("public-assistant-answer").first();
    await expect(answer.locator(".katex").first()).toBeVisible({
      timeout: 15_000,
    });
    await expect(answer.locator(".katex")).toHaveCount(2);
    await expect(answer.locator("math")).toHaveCount(2);
  });
});
