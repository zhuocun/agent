import { expect, test, type Page } from "./coverage-fixture";

import {
  BE_URL,
  modelModeTrigger,
  reloadIntoConversation,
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

    const stoppedMessage = page.getByTestId("assistant-message").last();
    await stoppedMessage.getByTestId("message-actions-overflow").click();
    await page.getByTestId("continue-turn").click();
    await expect
      .poll(
        async () => {
          const texts = await page
            .getByTestId("assistant-message")
            .getByTestId("assistant-answer")
            .allInnerTexts();
          return texts.some((text) => text.includes("See continuation"));
        },
        { timeout: 15_000 },
      )
      .toBe(true);

    const streamedVisible = await visibleAnswerText(page);
    expect(streamedVisible).toContain("[4][5]");
    expect(streamedVisible).toContain("See continuation [4]");
    expect(streamedVisible).not.toContain("[1][5]");

    const saved = await savedAnswerText(page, capturedConvId!);
    expect(saved).toContain("[4][5]");
    expect(saved).toContain("See continuation [4].");
    expect(saved).not.toContain("[1][5]");

    await reloadIntoConversation(page, capturedConvId!);
    const reloadedVisible = await visibleAnswerText(page);
    const reloadedSaved = await savedAnswerText(page, capturedConvId!);
    expect(reloadedSaved).toBe(saved);
    expect(reloadedVisible).toContain("[4][5]");
    expect(reloadedVisible).toContain("See continuation [4]");
    expect(reloadedVisible).not.toContain("[1][5]");
    const reloadedIds = await citationIds(page);
    expect(reloadedIds).toContain("4");
    expect(reloadedIds).toContain("5");
    expect(reloadedIds.filter((id) => id === "1")).toHaveLength(1);
  });
});
