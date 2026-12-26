import { expect, test, type Page, type Route } from "./coverage-fixture";

import { BE_URL, waitForBootstrap } from "./helpers";

async function produceStoppedTurn(
  page: Page,
  prompt: string,
): Promise<string> {
  const composer = page.getByTestId("composer-textarea");
  let partial = "";
  for (let attempt = 0; attempt < 8; attempt++) {
    if (attempt > 0) {
      await page.getByRole("button", { name: "New chat" }).first().click();
      await expect(page.getByTestId("user-message-text")).toHaveCount(0);
    }
    await composer.fill(prompt);
    await page.getByTestId("composer-send").click();
    try {
      const streaming = page.getByTestId("assistant-message").last();
      await expect(
        streaming.getByTestId("assistant-answer").first(),
      ).toContainText("part 5 ", { timeout: 10_000 });
      await page.getByRole("button", { name: "Stop generating" }).click();
      await expect(streaming).toHaveAttribute("data-status", "stopped", {
        timeout: 10_000,
      });
      await expect(streaming.getByTestId("stopped-chip")).toBeVisible();
      partial =
        (await streaming
          .getByTestId("assistant-answer")
          .first()
          .textContent()) ?? "";
      if (partial.trim()) return partial;
    } catch {
      continue;
    }
  }
  throw new Error("the stopped partial never landed");
}

async function openStoppedMenu(page: Page): Promise<void> {
  const stopped = page.getByTestId("assistant-message").last();
  await stopped.hover();
  await stopped.getByTestId("message-actions-overflow").click();
}

function isContinuePost(route: Route): boolean {
  if (route.request().method() !== "POST") return false;
  const body = route.request().postDataJSON() as { continueTurn?: boolean } | null;
  return body?.continueTurn === true;
}

async function interceptContinue(
  page: Page,
  handler: (route: Route) => Promise<void>,
): Promise<void> {
  await page.route("**/api/conversations/*/messages", async (route) => {
    if (!isContinuePost(route)) {
      await route.continue();
      return;
    }
    await handler(route);
  });
}

async function expectContinueFailureVisible(
  page: Page,
  partial: string,
  title: string,
): Promise<void> {
  const assistant = page.getByTestId("assistant-message").last();
  await expect(assistant.getByTestId("assistant-answer").first()).toContainText(
    partial.trim(),
  );
  await expect(page.getByTestId("assistant-message")).toHaveCount(1);
  await expect(page.getByTestId("assistant-error")).toBeVisible();
  await expect(page.getByTestId("assistant-error")).toContainText(title);
  await expect(page.getByTestId("assistant-error-retry")).toBeVisible();
}

test.describe("Continue failures", () => {
  test("a temporary chat hides Continue on a stopped answer", async ({
    page,
  }) => {
    await page.goto("/");
    await waitForBootstrap(page);
    await page.getByRole("button", { name: "Chat menu" }).click();
    await page.getByRole("menuitemcheckbox", { name: "Temporary chat" }).click();
    await expect(page.getByTestId("temporary-chat-banner")).toBeVisible();

    const partial = await produceStoppedTurn(
      page,
      "SLOW: tell me a long story so I can stop it",
    );
    await openStoppedMenu(page);
    await expect(
      page.getByRole("menuitemcheckbox", { name: "Helpful", exact: true }),
    ).toBeVisible();
    await expect(page.getByTestId("continue-turn")).toHaveCount(0);
    await expect(
      page.getByTestId("assistant-message").last().getByTestId("assistant-answer"),
    ).toContainText(partial.trim());
  });

  const failures: Array<{
    name: string;
    title: string;
    handle: (route: Route) => Promise<void>;
  }> = [
    {
      name: "a 400",
      title: "Invalid input",
      handle: async (route) => {
        await route.fulfill({
          status: 400,
          contentType: "application/json",
          body: JSON.stringify({
            error: {
              code: "INVALID_INPUT",
              severity: "error",
              title: "Invalid input",
              body: "Continue was refused.",
            },
          }),
        });
      },
    },
    {
      name: "a 500",
      title: "Server error",
      handle: async (route) => {
        await route.fulfill({
          status: 500,
          contentType: "application/json",
          body: JSON.stringify({
            error: {
              code: "INTERNAL",
              severity: "error",
              title: "Server error",
              body: "The server could not continue this answer.",
            },
          }),
        });
      },
    },
    {
      name: "network loss",
      title: "Network error",
      handle: async (route) => {
        await route.abort("failed");
      },
    },
    {
      name: "a usage limit",
      title: "Usage limit reached",
      handle: async (route) => {
        await route.fulfill({
          status: 429,
          contentType: "application/json",
          body: JSON.stringify({
            error: {
              code: "PLATFORM_BUDGET_EXCEEDED",
              severity: "warning",
              title: "Usage limit reached",
              body: "You've reached your usage budget for this period.",
              retryAfterMs: 60_000,
              actions: [{ label: "View usage", kind: "open_settings" }],
            },
          }),
        });
      },
    },
  ];

  for (const failure of failures) {
    test(`Continue ${failure.name} keeps the partial and shows Retry`, async ({
      page,
    }) => {
      test.setTimeout(120_000);
      await page.goto("/");
      await waitForBootstrap(page);
      const partial = await produceStoppedTurn(
        page,
        "SLOW: tell me a long story so I can stop it",
      );
      await interceptContinue(page, failure.handle);
      await openStoppedMenu(page);
      await page.getByTestId("continue-turn").click();
      await expectContinueFailureVisible(page, partial, failure.title);
    });
  }

  test("Retry after a failed Continue grows the same answer", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await page.goto("/");
    await waitForBootstrap(page);

    let capturedConvId: string | null = null;
    page.on("request", (req) => {
      const match = req
        .url()
        .match(/\/api\/conversations\/([0-9a-fA-F-]{36})\/messages/);
      if (match && !capturedConvId) capturedConvId = match[1]!;
    });

    const partial = await produceStoppedTurn(
      page,
      "SLOW: tell me a long story so I can stop it",
    );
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

    let refuseOnce = true;
    await interceptContinue(page, async (route) => {
      if (refuseOnce) {
        refuseOnce = false;
        await route.fulfill({
          status: 500,
          contentType: "application/json",
          body: JSON.stringify({
            error: {
              code: "INTERNAL",
              severity: "error",
              title: "Server error",
              body: "The server could not continue this answer.",
            },
          }),
        });
        return;
      }
      await route.continue();
    });

    await openStoppedMenu(page);
    await page.getByTestId("continue-turn").click();
    await expectContinueFailureVisible(page, partial, "Server error");

    await page.getByTestId("assistant-error-retry").click();
    await expect
      .poll(
        async () => {
          const texts = await page
            .getByTestId("assistant-message")
            .getByTestId("assistant-answer")
            .allInnerTexts();
          return texts.some((text) => text.includes("…continued: "));
        },
        { timeout: 15_000 },
      )
      .toBe(true);
    await expect(page.getByTestId("assistant-message")).toHaveCount(1);
    await expect(
      page.getByTestId("assistant-message").last().getByTestId("assistant-answer"),
    ).toContainText(partial.trim());
  });
});
