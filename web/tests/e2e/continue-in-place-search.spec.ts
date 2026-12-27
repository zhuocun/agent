import { expect, test, type Page } from "./coverage-fixture";

import {
  BE_URL,
  modelModeTrigger,
  reloadIntoConversation,
  signInAsNewAccount,
  waitForBootstrap,
} from "./helpers";

async function enableWebSearch(page: Page): Promise<void> {
  await modelModeTrigger(page).click();
  await page.getByTestId("picker-advanced").click();
  const toggle = page.getByTestId("web-search-toggle");
  await expect(toggle).toBeVisible({ timeout: 5_000 });
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", "true");
  await page.keyboard.press("Escape");
}

async function citationIds(page: Page): Promise<string[]> {
  return page
    .getByTestId("assistant-message")
    .last()
    .getByTestId("citation-marker")
    .evaluateAll((nodes) =>
      nodes.map((node) => node.getAttribute("data-citation-id") ?? ""),
    );
}

async function sourceHref(page: Page, id: string): Promise<string> {
  const assistant = page.getByTestId("assistant-message").last();
  const sourcesPanel = assistant.getByTestId("sources-panel");
  const card = assistant.locator(`[data-source-id="${id}"]`).first();
  if (!(await card.isVisible().catch(() => false))) {
    await sourcesPanel.getByRole("button").first().click();
  }
  await expect(card).toBeVisible();
  return (await card.getAttribute("href")) ?? "";
}

async function expectChipOpensSource(
  page: Page,
  id: string,
  expectedHref?: string,
): Promise<string> {
  const assistant = page.getByTestId("assistant-message").last();
  const chip = assistant
    .locator(`[data-testid="citation-marker"][data-citation-id="${id}"]`)
    .first();
  await expect(chip).toBeVisible();
  const href = await sourceHref(page, id);
  expect(href.length).toBeGreaterThan(0);
  if (expectedHref) expect(href).toBe(expectedHref);
  await chip.click();
  const card = assistant.locator(`[data-source-id="${id}"]`).first();
  await expect(card).toBeVisible();
  await expect
    .poll(async () =>
      card.evaluate((el) => getComputedStyle(el).boxShadow),
    )
    .not.toBe("none");
  expect(await card.getAttribute("href")).toBe(href);
  return href;
}

async function expectCitationIds(
  page: Page,
  ids: string[],
): Promise<void> {
  await expect.poll(() => citationIds(page), { timeout: 10_000 }).toEqual(ids);
}

async function continueStoppedTurn(page: Page): Promise<void> {
  const stopped = page.getByTestId("assistant-message").last();
  await stopped.getByTestId("message-actions-overflow").click();
  await page.getByTestId("continue-turn").click();
}

async function waitForContinuation(page: Page, count: number): Promise<void> {
  await expect
    .poll(
      async () => {
        const texts = await page
          .getByTestId("assistant-message")
          .getByTestId("assistant-answer")
          .allInnerTexts();
        return texts.some(
          (text) => text.split("See continuation").length - 1 >= count,
        );
      },
      { timeout: 15_000 },
    )
    .toBe(true);
}

async function stopIfStreaming(page: Page): Promise<void> {
  const stop = page.getByRole("button", { name: "Stop generating" });
  if (await stop.isVisible().catch(() => false)) {
    await stop.click();
    await expect(page.getByTestId("assistant-message").last()).toHaveAttribute(
      "data-status",
      "stopped",
      { timeout: 10_000 },
    );
  }
}

async function visibleAnswerText(page: Page): Promise<string> {
  return (
    (await page
      .getByTestId("assistant-message")
      .last()
      .getByTestId("assistant-answer")
      .first()
      .innerText()) ?? ""
  );
}

async function savedAnswerText(
  page: Page,
  conversationId: string,
): Promise<string> {
  const response = await page.request.get(
    `${BE_URL}/api/conversations/${conversationId}`,
  );
  expect(response.ok()).toBe(true);
  const body = (await response.json()) as {
    messages: Array<{
      role: string;
      parts: Array<{ type: string; text?: string; subagentId?: string | null }>;
    }>;
  };
  const assistant = [...body.messages]
    .reverse()
    .find((message) => message.role === "assistant");
  return (assistant?.parts ?? [])
    .filter((part) => part.type === "text" && part.subagentId == null)
    .map((part) => part.text ?? "")
    .join("");
}

test.describe("continue-in-place search citations", () => {
  test("streamed, saved, and reloaded search Continue citations agree", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await page.goto("/");
    await waitForBootstrap(page);
    await signInAsNewAccount(page);
    await enableWebSearch(page);

    let capturedConvId: string | null = null;
    page.on("request", (req) => {
      const match = req
        .url()
        .match(/\/api\/conversations\/([0-9a-fA-F-]{36})\/messages/);
      if (match && !capturedConvId) capturedConvId = match[1]!;
    });

    const composer = page.getByTestId("composer-textarea");
    let stopped = false;
    for (let attempt = 0; !stopped && attempt < 8; attempt++) {
      if (attempt > 0) {
        await page.getByRole("button", { name: "New chat" }).first().click();
        await expect(page.getByTestId("user-message-text")).toHaveCount(0);
        await enableWebSearch(page);
      }
      capturedConvId = null;
      await composer.fill("SLOW: search continue citations");
      await page.getByTestId("composer-send").click();
      try {
        const streaming = page.getByTestId("assistant-message").last();
        await expect(
          streaming.getByTestId("assistant-answer").first(),
        ).toContainText("Based on the sources", { timeout: 15_000 });
        await page.getByRole("button", { name: "Stop generating" }).click();
        await expect(streaming).toHaveAttribute("data-status", "stopped", {
          timeout: 10_000,
        });
        await expect.poll(() => capturedConvId).not.toBeNull();
        await expect
          .poll(
            async () => {
              const response = await page.request.get(
                `${BE_URL}/api/conversations/${capturedConvId}`,
              );
              if (!response.ok()) return false;
              const body = (await response.json()) as {
                messages: Array<{ role: string; status?: string | null }>;
              };
              return body.messages.some(
                (message) =>
                  message.role === "assistant" && message.status === "stopped",
              );
            },
            { timeout: 10_000, intervals: [250] },
          )
          .toBe(true);
        stopped = true;
      } catch {
        continue;
      }
    }
    expect(stopped, "the BE never persisted a stopped search turn").toBe(true);

    await continueStoppedTurn(page);
    await waitForContinuation(page, 1);
    await expectCitationIds(page, ["1", "2", "4", "5", "4"]);
    const href1 = await expectChipOpensSource(page, "1");
    const href4 = await expectChipOpensSource(page, "4");
    const href5 = await expectChipOpensSource(page, "5");
    expect(href4).not.toBe(href1);

    const streamedVisible = await visibleAnswerText(page);
    expect(streamedVisible).toContain("[4][5]");
    expect(streamedVisible).toContain("See continuation [4]");
    expect(streamedVisible).not.toContain("[1][5]");

    await stopIfStreaming(page);
    await expect(page.getByTestId("assistant-message").last()).toHaveAttribute(
      "data-status",
      "stopped",
      { timeout: 10_000 },
    );
    await expect(page.getByTestId("assistant-answer").last()).toContainText(
      "See continuation [4]",
    );

    // Stop can mark the bubble stopped before Continue persist finishes.
    // Poll the saved row so a GET in that window does not fail the test.
    await expect
      .poll(async () => savedAnswerText(page, capturedConvId!), {
        timeout: 10_000,
      })
      .toContain("[4][5]");
    const saved = await savedAnswerText(page, capturedConvId!);
    expect(saved).toContain("See continuation [4].");
    expect(saved).not.toContain("[1][5]");
    await expectCitationIds(page, ["1", "2", "4", "5", "4"]);
    await expectChipOpensSource(page, "4", href4);
    await expectChipOpensSource(page, "5", href5);

    await continueStoppedTurn(page);
    await waitForContinuation(page, 2);
    const secondIds = ["1", "2", "4", "5", "4", "4", "5", "4"];
    await expectCitationIds(page, secondIds);
    await expectChipOpensSource(page, "1", href1);
    await expectChipOpensSource(page, "4", href4);
    await expectChipOpensSource(page, "5", href5);
    await stopIfStreaming(page);
    await expect(page.getByTestId("assistant-message").last()).toHaveAttribute(
      "data-status",
      /stopped|done/,
      { timeout: 10_000 },
    );
    await expect
      .poll(async () => savedAnswerText(page, capturedConvId!), {
        timeout: 10_000,
      })
      .toContain("See continuation [4].");

    await reloadIntoConversation(page, capturedConvId!);
    await expect
      .poll(async () => visibleAnswerText(page), { timeout: 10_000 })
      .toContain("[4][5]");
    const reloadedVisible = await visibleAnswerText(page);
    const reloadedSaved = await savedAnswerText(page, capturedConvId!);
    expect(reloadedVisible).toContain("[4][5]");
    expect(reloadedVisible).toContain("See continuation [4]");
    expect(reloadedVisible).not.toContain("[1][5]");
    await expectCitationIds(page, secondIds);
    await expectChipOpensSource(page, "1", href1);
    await expectChipOpensSource(page, "4", href4);
    await expectChipOpensSource(page, "5", href5);
    expect(reloadedSaved).toContain("See continuation [4].");
    expect(reloadedSaved.split("See continuation").length - 1).toBe(2);
  });
});
