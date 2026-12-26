// Lazy syntax highlighting for fenced code. The highlighter must stay off the
// initial load, leave source readable while it loads or if it fails, keep
// layout still when tokens arrive, and meet 4.5:1 in both themes. Math stays
// literal: this change does not add a math renderer.

import { expect, test, type Page } from "./coverage-fixture";

import { BE_URL, waitForBootstrap } from "./helpers";

const PYTHON_SNIPPET = 'print("hello")';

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

function relLum([r, g, b]: [number, number, number]): number {
  const f = (c: number) => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

function contrast(
  a: [number, number, number],
  b: [number, number, number],
): number {
  const L1 = relLum(a);
  const L2 = relLum(b);
  const lighter = Math.max(L1, L2);
  const darker = Math.min(L1, L2);
  return (lighter + 0.05) / (darker + 0.05);
}

async function highlightedTokenCount(page: Page): Promise<number> {
  return page.locator('[data-streamdown="code-block-body"] span').evaluateAll(
    (spans) => {
      const body = spans[0]?.closest('[data-streamdown="code-block-body"]');
      if (!body) return 0;
      const base = getComputedStyle(body).color;
      return spans.filter((span) => {
        const text = span.textContent ?? "";
        if (!text.trim()) return false;
        return getComputedStyle(span).color !== base;
      }).length;
    },
  );
}

async function assertTokenContrast(page: Page) {
  const samples = await page
    .locator('[data-streamdown="code-block-body"]')
    .evaluate((body) => {
      const toRgb = (color: string): [number, number, number] => {
        const canvas = document.createElement("canvas");
        canvas.width = 1;
        canvas.height = 1;
        const ctx = canvas.getContext("2d");
        if (!ctx) return [0, 0, 0];
        ctx.fillStyle = "#000";
        ctx.fillStyle = color;
        ctx.fillRect(0, 0, 1, 1);
        const data = ctx.getImageData(0, 0, 1, 1).data;
        return [data[0], data[1], data[2]];
      };
      const bg = toRgb(getComputedStyle(body).backgroundColor);
      const spans = Array.from(body.querySelectorAll("span"));
      return spans
        .map((span) => ({
          text: (span.textContent ?? "").trim(),
          color: getComputedStyle(span).color,
          fg: toRgb(getComputedStyle(span).color),
          bg,
        }))
        .filter((row) => row.text.length > 0);
    });
  expect(samples.length).toBeGreaterThan(0);
  for (const sample of samples) {
    expect(
      contrast(sample.fg, sample.bg),
      `${sample.text} ${sample.color}`,
    ).toBeGreaterThanOrEqual(4.5);
  }
}

function isHighlighterUrl(url: string): boolean {
  return /streamdown[_/-]?code|@streamdown\/code|\/shiki[@/]|shiki_/i.test(url);
}

test.describe("code highlighting", () => {
  test("a python fence gains coloured tokens without shifting the block", async ({
    page,
  }) => {
    await page.goto("/");
    await waitForBootstrap(page);

    await page.getByTestId("composer-textarea").fill("RICH_MARKDOWN: snippet");
    await page.getByTestId("composer-send").click();
    const assistant = page.getByTestId("assistant-message").last();
    const body = assistant.locator('[data-streamdown="code-block-body"]');
    await expect(body).toBeVisible({ timeout: 15_000 });
    await expect(body).toContainText(PYTHON_SNIPPET);

    // The highlighter replaces the unhighlighted block. `boundingBox()` is
    // null while that swap is in flight, so wait until a box exists, then
    // keep the same size checks against the highlighted block.
    await expect
      .poll(async () => (await body.boundingBox()) !== null, { timeout: 15_000 })
      .toBe(true);
    const before = await body.boundingBox();
    expect(before).not.toBeNull();

    await expect
      .poll(() => highlightedTokenCount(page), { timeout: 15_000 })
      .toBeGreaterThan(0);

    await expect(body).toBeVisible();
    await expect
      .poll(async () => (await body.boundingBox()) !== null, { timeout: 15_000 })
      .toBe(true);
    const after = await body.boundingBox();
    expect(after).not.toBeNull();
    expect(Math.abs(after!.height - before!.height)).toBeLessThanOrEqual(1);
    expect(Math.abs(after!.width - before!.width)).toBeLessThanOrEqual(1);
    await expect(body).toContainText(PYTHON_SNIPPET);
  });

  test("token colours meet 4.5:1 in light and in dark", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "light" });
    await page.goto("/");
    await waitForBootstrap(page);
    await sendAndSettle(page, "RICH_MARKDOWN: light contrast");
    await expect
      .poll(() => highlightedTokenCount(page), { timeout: 15_000 })
      .toBeGreaterThan(0);
    await assertTokenContrast(page);

    await page.emulateMedia({ colorScheme: "dark" });
    await expect(page.locator("html")).toHaveClass(/dark/);
    await expect
      .poll(() => highlightedTokenCount(page), { timeout: 15_000 })
      .toBeGreaterThan(0);
    await assertTokenContrast(page);
  });

  test("plain text does not fetch the highlighter; a code fence does", async ({
    page,
  }) => {
    const scripts: string[] = [];
    page.on("request", (req) => {
      if (req.resourceType() === "script") scripts.push(req.url());
    });

    await page.goto("/");
    await waitForBootstrap(page);
    await sendAndSettle(page, "NO_REASONING: plain prose only");
    expect(scripts.filter(isHighlighterUrl)).toEqual([]);

    await sendAndSettle(page, "RICH_MARKDOWN: fetch highlighter");
    await expect
      .poll(() => scripts.filter(isHighlighterUrl).length, { timeout: 15_000 })
      .toBeGreaterThan(0);
  });

  test("code stays readable when the highlighter chunk fails", async ({
    page,
  }) => {
    await page.route("**/*", async (route) => {
      const req = route.request();
      if (req.resourceType() === "script" && isHighlighterUrl(req.url())) {
        await route.abort();
        return;
      }
      await route.fallback();
    });

    await page.goto("/");
    await waitForBootstrap(page);
    const assistant = await sendAndSettle(page, "RICH_MARKDOWN: fail open");
    const body = assistant.locator('[data-streamdown="code-block-body"]');
    await expect(body).toContainText(PYTHON_SNIPPET);
    expect(await highlightedTokenCount(page)).toBe(0);
  });

  test("streaming shows the source before tokens arrive", async ({ page }) => {
    await page.route("**/*", async (route) => {
      const req = route.request();
      if (req.resourceType() === "script" && isHighlighterUrl(req.url())) {
        await new Promise((resolve) => setTimeout(resolve, 2500));
      }
      await route.fallback();
    });

    await page.goto("/");
    await waitForBootstrap(page);
    await page.getByTestId("composer-textarea").fill("RICH_MARKDOWN: stream");
    await page.getByTestId("composer-send").click();

    const assistant = page.getByTestId("assistant-message").last();
    const body = assistant.locator('[data-streamdown="code-block-body"]');
    await expect(body).toContainText(PYTHON_SNIPPET, { timeout: 15_000 });
    expect(await highlightedTokenCount(page)).toBe(0);

    await expect(assistant).toHaveAttribute("data-status", "done", {
      timeout: 20_000,
    });
    await expect
      .poll(() => highlightedTokenCount(page), { timeout: 15_000 })
      .toBeGreaterThan(0);
  });

  test("an unsupported language stays unhighlighted and math stays literal", async ({
    page,
  }) => {
    await rewriteAnswer(
      page,
      "HL_PLAIN",
      "```brainfuck\n+++\n```\n\nThe formula $$E=mc^2$$ stays.",
    );
    await page.goto("/");
    await waitForBootstrap(page);
    const assistant = await sendAndSettle(page, "HL_PLAIN: no highlight");
    const answer = assistant.getByTestId("assistant-answer");
    await expect(answer).toContainText("+++");
    await expect(answer).toContainText("$$E=mc^2$$");
    await expect(page.locator(".katex")).toHaveCount(0);
    expect(await highlightedTokenCount(page)).toBe(0);
  });

  test("the public share page highlights a persisted fence", async ({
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

    await sendAndSettle(page, "RICH_MARKDOWN: share highlight");
    await expect.poll(() => createdConvoId, { timeout: 15_000 }).toBeTruthy();

    const shareResp = await page.request.post(
      `${BE_URL}/api/conversations/${createdConvoId}/share`,
    );
    expect(shareResp.status()).toBe(200);
    const share = await shareResp.json();

    await page.goto(share.sharePath);
    const answer = page.getByTestId("public-assistant-answer").first();
    await expect(answer).toContainText(PYTHON_SNIPPET, { timeout: 15_000 });
    await expect
      .poll(() => highlightedTokenCount(page), { timeout: 15_000 })
      .toBeGreaterThan(0);
  });
});
