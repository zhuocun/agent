// Answer links are real anchors: destination host visible, new-tab + noreferrer,
// and no confirmation step. The fake provider emits no markdown links, so each
// test rewrites the SSE answer the way UI-TRUST-13 describes.

import { expect, test, type Page, type Route } from "./coverage-fixture";

import { BE_URL, modelModeTrigger, signInAsNewAccount, waitForBootstrap } from "./helpers";

const GUIDE_LINK =
  "See [the guide](https://example.com/docs/page) and [paypal.com](https://evil.example/phish).";
const UNSAFE_LINK =
  "Safe [ok](https://example.com/ok) and bad [click](javascript:alert(1)).";
const LONG_HREF = `https://example.com/${"a".repeat(220)}`;
const LONG_LINK = `Read [the long note](${LONG_HREF}) and ${LONG_HREF}.`;
const CITATION_AND_LINK =
  "Based on the sources [1][2], see [the guide](https://example.com/docs/page).";
const HOST_SUFFIX_CASES = [
  "Bare https://example.com/docs/page.",
  "Host only [example.com](https://example.com/docs).",
  "Mismatch [https://paypal.com](https://evil.example/phish).",
  "Userinfo https://paypal.com@evil.example/phish.",
  "Lookalike [https://examp1e.com](https://example.com/docs).",
  "Subdomain [https://docs.example.com](https://example.com/docs).",
  "Unicode [https://exämple.com](https://xn--exmple-cua.com/docs).",
].join(" ");

async function rewriteAnswer(
  page: Page,
  marker: string,
  answer: string,
): Promise<void> {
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

async function sendAndSettle(page: Page, prompt: string) {
  await page.getByTestId("composer-textarea").fill(prompt);
  await page.getByTestId("composer-send").click();
  const assistant = page.getByTestId("assistant-message").last();
  await expect(assistant).toHaveAttribute("data-status", "done", {
    timeout: 20_000,
  });
  return assistant;
}

async function enableWebSearch(page: Page): Promise<void> {
  await modelModeTrigger(page).click();
  await page.getByTestId("picker-advanced").click();
  const toggle = page.getByTestId("web-search-toggle");
  await expect(toggle).toBeVisible({ timeout: 5_000 });
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", "true");
  await page.keyboard.press("Escape");
}

test.describe("answer links", () => {
  test("a finished link is a real anchor that shows its real host", async ({
    page,
    context,
  }) => {
    await rewriteAnswer(page, "LINK_GUIDE", GUIDE_LINK);
    await context.route("https://example.com/**", (route: Route) =>
      route.fulfill({ body: "<title>ok</title>" }),
    );
    await page.goto("/");
    await waitForBootstrap(page);

    const assistant = await sendAndSettle(page, "LINK_GUIDE: show a link");
    const link = assistant.locator('.chat-md a[href="https://example.com/docs/page"]');
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute("target", "_blank");
    await expect(link).toHaveAttribute("rel", /noreferrer/);
    await expect(link).toHaveAttribute("rel", /noopener/);
    await expect(link.getByTestId("markdown-link-host")).toHaveText(
      "(example.com)",
    );
    await expect(assistant.locator('[data-streamdown="link-safety-modal"]')).toHaveCount(
      0,
    );
    await expect(assistant.locator('button[data-streamdown="link"]')).toHaveCount(0);

    const disguised = assistant.locator(
      '.chat-md a[href="https://evil.example/phish"]',
    );
    await expect(disguised).toContainText("paypal.com");
    await expect(disguised.getByTestId("markdown-link-host")).toHaveText(
      "(evil.example)",
    );

    const chatUrl = page.url();
    const popupPromise = context.waitForEvent("page");
    await link.click();
    const popup = await popupPromise;
    await popup.waitForLoadState("domcontentloaded");
    expect(await popup.evaluate(() => window.opener === null)).toBe(true);
    expect(await popup.evaluate(() => document.referrer === "")).toBe(true);
    expect(page.url()).toBe(chatUrl);
    await popup.close();
  });

  test("javascript: URLs never become anchors", async ({ page }) => {
    await rewriteAnswer(page, "LINK_UNSAFE", UNSAFE_LINK);
    await page.goto("/");
    await waitForBootstrap(page);

    const assistant = await sendAndSettle(page, "LINK_UNSAFE: drop bad urls");
    await expect(
      assistant.locator('.chat-md a[href="https://example.com/ok"]'),
    ).toBeVisible();
    await expect(assistant.locator('.chat-md a[href^="javascript:"]')).toHaveCount(
      0,
    );
    await expect(assistant.locator(".chat-md")).toContainText("click");
  });

  test("an unfinished link is not navigable and opens no confirmation", async ({
    page,
  }) => {
    await rewriteAnswer(
      page,
      "LINK_PARTIAL",
      "See [the guide](https://exam",
    );
    await page.goto("/");
    await waitForBootstrap(page);
    const assistant = await sendAndSettle(page, "LINK_PARTIAL: half a link");
    await expect(assistant.locator(".chat-md")).toContainText("the guide");
    await expect(assistant.locator('.chat-md a[href^="http"]')).toHaveCount(0);
    await expect(assistant.locator('a[href="streamdown:incomplete-link"]')).toHaveCount(
      0,
    );
    await expect(assistant.locator('[data-streamdown="link-safety-modal"]')).toHaveCount(
      0,
    );
  });

  test("a still-streaming link does not open a confirmation or a blank tab", async ({
    page,
  }) => {
    await page.route(`${BE_URL}/api/conversations/*/messages`, async (route) => {
      const req = route.request();
      if (
        req.method() !== "POST" ||
        !(req.postData() ?? "").includes("LINK_STREAM")
      ) {
        await route.fallback();
        return;
      }
      const resp = await route.fetch();
      const frames = (await resp.text()).replace(/\r\n/g, "\n").split(/\n\n/);
      const kept = frames.filter((f) => !/^event: answer_delta/m.test(f));
      const at = kept.findIndex((f) => /^event: terminal/m.test(f));
      const partial = `event: answer_delta\ndata: ${JSON.stringify({
        text: "See [the guide](https://exam",
      })}`;
      const rest = `event: answer_delta\ndata: ${JSON.stringify({
        text: "ple.com/docs/page).",
      })}`;
      const insertAt = at >= 0 ? at : kept.length;
      kept.splice(insertAt, 0, partial, rest);
      await route.fulfill({ response: resp, body: kept.join("\n\n") });
    });

    await page.goto("/");
    await waitForBootstrap(page);
    const assistant = await sendAndSettle(page, "LINK_STREAM: finish the link");
    await expect(assistant.locator('[data-streamdown="link-safety-modal"]')).toHaveCount(
      0,
    );
    const link = assistant.locator('.chat-md a[href="https://example.com/docs/page"]');
    await expect(link).toBeVisible();
    await expect(link.getByTestId("markdown-link-host")).toHaveText(
      "(example.com)",
    );
  });

  test("citation chips still jump to sources beside a real link", async ({
    page,
  }) => {
    await rewriteAnswer(page, "LINK_CITE", CITATION_AND_LINK);
    await page.goto("/");
    await waitForBootstrap(page);
    await signInAsNewAccount(page);
    await enableWebSearch(page);

    const assistant = await sendAndSettle(page, "LINK_CITE: cite and link");
    await expect(assistant.getByTestId("citation-marker").first()).toBeVisible();
    await assistant.getByTestId("citation-marker").first().click();
    await expect(assistant.getByTestId("source-card").first()).toBeVisible();
    await expect(
      assistant.locator('.chat-md a[href="https://example.com/docs/page"]'),
    ).toBeVisible();
  });

  test("a long URL wraps on a phone without hiding the host", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await rewriteAnswer(page, "LINK_LONG", LONG_LINK);
    await page.goto("/");
    await waitForBootstrap(page);

    const assistant = await sendAndSettle(page, "LINK_LONG: wrap the url");
    const links = assistant.locator(".chat-md a");
    await expect(links).toHaveCount(2);
    await expect(links.first().getByTestId("markdown-link-host")).toHaveText(
      "(example.com)",
    );
    await expect(links.nth(1)).toContainText(LONG_HREF);
    await expect(links.nth(1).getByTestId("markdown-link-host")).toHaveCount(0);
    const overflow = await assistant.locator(".chat-md").evaluate((el) => ({
      sw: el.scrollWidth,
      cw: el.clientWidth,
      doc: document.documentElement.scrollWidth,
      vw: window.innerWidth,
    }));
    expect(overflow.sw).toBeLessThanOrEqual(overflow.cw + 1);
    expect(overflow.doc).toBeLessThanOrEqual(overflow.vw);
  });

  test("a matching bare URL omits the host suffix and spoofed text still shows the real host", async ({
    page,
  }) => {
    await rewriteAnswer(page, "LINK_HOST", HOST_SUFFIX_CASES);
    await page.goto("/");
    await waitForBootstrap(page);

    const assistant = await sendAndSettle(page, "LINK_HOST: host suffix cases");
    const bare = assistant.locator(
      '.chat-md a[href="https://example.com/docs/page"]',
    );
    await expect(bare).toContainText("https://example.com/docs/page");
    await expect(bare.getByTestId("markdown-link-host")).toHaveCount(0);

    const hostOnly = assistant
      .locator('.chat-md a[href="https://example.com/docs"]')
      .filter({ hasText: /^example\.com$/ });
    await expect(hostOnly).toHaveCount(1);
    await expect(hostOnly.getByTestId("markdown-link-host")).toHaveCount(0);

    const mismatch = assistant.locator(
      '.chat-md a[href="https://evil.example/phish"]',
    );
    await expect(mismatch).toContainText("https://paypal.com");
    await expect(mismatch.getByTestId("markdown-link-host")).toHaveText(
      "(evil.example)",
    );

    const userinfo = assistant.locator(
      '.chat-md a[href="https://paypal.com@evil.example/phish"]',
    );
    await expect(userinfo).toContainText("paypal.com@evil.example");
    await expect(userinfo.getByTestId("markdown-link-host")).toHaveText(
      "(evil.example)",
    );

    const lookalike = assistant.locator(
      '.chat-md a[href="https://example.com/docs"]',
    ).filter({ hasText: "examp1e.com" });
    await expect(lookalike.getByTestId("markdown-link-host")).toHaveText(
      "(example.com)",
    );

    const subdomain = assistant.locator(
      '.chat-md a[href="https://example.com/docs"]',
    ).filter({ hasText: "docs.example.com" });
    await expect(subdomain.getByTestId("markdown-link-host")).toHaveText(
      "(example.com)",
    );

    const unicode = assistant.locator(
      '.chat-md a[href="https://xn--exmple-cua.com/docs"]',
    );
    await expect(unicode).toContainText("exämple.com");
    await expect(unicode.getByTestId("markdown-link-host")).toHaveText(
      "(xn--exmple-cua.com)",
    );
  });

  test("the public share page uses the same real links", async ({ page }) => {
    await rewriteAnswer(page, "LINK_SHARE", GUIDE_LINK);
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

    await sendAndSettle(page, "LINK_SHARE: persist a link");
    await expect.poll(() => createdConvoId, { timeout: 15_000 }).toBeTruthy();

    const shareResp = await page.request.post(
      `${BE_URL}/api/conversations/${createdConvoId}/share`,
    );
    expect(shareResp.status()).toBe(200);
    const share = await shareResp.json();

    await page.route(`**/api/share/${share.shareToken}`, async (route) => {
      const resp = await route.fetch();
      const body = await resp.json();
      for (const message of body.messages ?? []) {
        if (message.role !== "assistant") continue;
        for (const part of message.parts ?? []) {
          if (part.type === "text") part.text = GUIDE_LINK;
        }
      }
      await route.fulfill({ response: resp, json: body });
    });

    await page.goto(share.sharePath);
    const answer = page.getByTestId("public-assistant-answer").first();
    const link = answer.locator('.chat-md a[href="https://example.com/docs/page"]');
    await expect(link).toBeVisible({ timeout: 15_000 });
    await expect(link).toHaveAttribute("target", "_blank");
    await expect(link.getByTestId("markdown-link-host")).toHaveText(
      "(example.com)",
    );
    await expect(page.locator('[data-streamdown="link-safety-modal"]')).toHaveCount(
      0,
    );
  });
});
