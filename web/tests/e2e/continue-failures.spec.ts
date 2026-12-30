import { execFile } from "node:child_process";
import { promisify } from "node:util";

import { expect, test, type Page, type Route } from "./coverage-fixture";

import { BE_URL, reloadIntoConversation, waitForBootstrap } from "./helpers";
import { DB_PATH } from "./shared-config";

const execFileAsync = promisify(execFile);
const CONTINUE_PREFIX = "…continued:";
const CONTINUE_REST = "and here is the rest of the answer.";
const CONTINUE_RETRY_PARTIAL = "still going.";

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

async function rewriteLastUserText(
  conversationId: string,
  text: string,
): Promise<void> {
  await execFileAsync("python3", [
    "-c",
    [
      "import json, sqlite3, sys",
      "con = sqlite3.connect(sys.argv[1])",
      "row = con.execute(",
      "    \"select id, parts from message where conversation_id = ? and role = 'user' order by rowid desc limit 1\",",
      "    (sys.argv[2],),",
      ").fetchone()",
      "if row is None:",
      "    raise SystemExit('missing user row')",
      "parts = json.loads(row[1])",
      "changed = False",
      "for part in parts:",
      "    if part.get('type') == 'text':",
      "        part['text'] = sys.argv[3]",
      "        changed = True",
      "        break",
      "if not changed:",
      "    raise SystemExit('missing user text')",
      "con.execute('update message set parts = ? where id = ?', (json.dumps(parts), row[0]))",
      "con.commit()",
    ].join("\n"),
    DB_PATH,
    conversationId,
    text,
  ]);
}

async function savedAssistantText(
  page: Page,
  conversationId: string,
): Promise<string> {
  const response = await page.request.get(
    `${BE_URL}/api/conversations/${conversationId}`,
  );
  expect(response.ok()).toBeTruthy();
  const body = (await response.json()) as {
    messages: Array<{
      role: string;
      parts?: Array<{ type: string; text?: string }>;
    }>;
  };
  const assistant = [...body.messages]
    .reverse()
    .find((message) => message.role === "assistant");
  return (assistant?.parts ?? [])
    .filter((part) => part.type === "text")
    .map((part) => part.text ?? "")
    .join("");
}

function prefixCount(text: string): number {
  return text.split(CONTINUE_PREFIX).length - 1;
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

  test("Retry after a Continue that saved text keeps one continuation", async ({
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

    const prompt = "SLOW: tell me a long story so I can stop it";
    const partial = await produceStoppedTurn(page, prompt);
    await expect.poll(() => capturedConvId).not.toBeNull();
    const conversationId = capturedConvId!;
    await rewriteLastUserText(conversationId, "FORCE_ERROR: continue then fail");

    await openStoppedMenu(page);
    await page.getByTestId("continue-turn").click();
    await expect(page.getByTestId("assistant-error")).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByTestId("assistant-error-retry")).toBeVisible();
    // The answer's text is drawn a frame or two after the error box.
    await expect(
      page.getByTestId("assistant-message").last().getByTestId("assistant-answer"),
    ).toContainText(CONTINUE_PREFIX);
    const failedLive =
      (await page
        .getByTestId("assistant-message")
        .last()
        .getByTestId("assistant-answer")
        .textContent()) ?? "";
    expect(failedLive).toContain(partial.trim());
    expect(prefixCount(failedLive)).toBe(1);
    await expect
      .poll(async () => prefixCount(await savedAssistantText(page, conversationId)))
      .toBe(1);

    await rewriteLastUserText(conversationId, prompt);
    await page.getByTestId("assistant-error-retry").click();
    await expect
      .poll(
        async () => {
          const text =
            (await page
              .getByTestId("assistant-message")
              .last()
              .getByTestId("assistant-answer")
              .textContent()) ?? "";
          return text.includes(CONTINUE_REST);
        },
        { timeout: 15_000 },
      )
      .toBe(true);
    const retriedLive =
      (await page
        .getByTestId("assistant-message")
        .last()
        .getByTestId("assistant-answer")
        .textContent()) ?? "";
    expect(retriedLive).toContain(partial.trim());
    expect(prefixCount(retriedLive)).toBe(1);
    expect(retriedLive).toContain(CONTINUE_REST);
    await expect(page.getByTestId("assistant-message")).toHaveCount(1);

    const saved = await savedAssistantText(page, conversationId);
    expect(prefixCount(saved)).toBe(1);
    expect(saved).toContain(CONTINUE_REST);

    await reloadIntoConversation(page, conversationId);
    const reloadedAnswer = page
      .getByTestId("assistant-message")
      .last()
      .getByTestId("assistant-answer");
    // Reload paints the thread after the conversation fetch. Reading
    // textContent immediately can catch an empty answer node.
    await expect(reloadedAnswer).toContainText(CONTINUE_PREFIX);
    await expect(reloadedAnswer).toContainText(CONTINUE_REST);
    const reloaded = (await reloadedAnswer.textContent()) ?? "";
    expect(prefixCount(reloaded)).toBe(1);
    expect(reloaded).toContain(CONTINUE_REST);
    expect(reloaded).toContain(partial.trim());
  });

  test("two Continue failures in a row keep one continuation after Retry", async ({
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

    const prompt = "SLOW: tell me a long story so I can stop it";
    const partial = await produceStoppedTurn(page, prompt);
    await expect.poll(() => capturedConvId).not.toBeNull();
    const conversationId = capturedConvId!;
    await rewriteLastUserText(conversationId, "FORCE_ERROR: continue then fail");

    await openStoppedMenu(page);
    await page.getByTestId("continue-turn").click();
    await expect(page.getByTestId("assistant-error")).toBeVisible({
      timeout: 15_000,
    });
    // The answer's text is drawn a frame or two after the error box.
    await expect(
      page.getByTestId("assistant-message").last().getByTestId("assistant-answer"),
    ).toContainText(CONTINUE_PREFIX);
    expect(
      prefixCount(
        (await page
          .getByTestId("assistant-message")
          .last()
          .getByTestId("assistant-answer")
          .textContent()) ?? "",
      ),
    ).toBe(1);

    await page.getByTestId("assistant-error-retry").click();
    await expect(page.getByTestId("assistant-error")).toBeVisible({
      timeout: 15_000,
    });
    await expect(
      page.getByTestId("assistant-message").last().getByTestId("assistant-answer"),
    ).toContainText(CONTINUE_RETRY_PARTIAL);
    const secondLive =
      (await page
        .getByTestId("assistant-message")
        .last()
        .getByTestId("assistant-answer")
        .textContent()) ?? "";
    expect(secondLive).toContain(partial.trim());
    expect(prefixCount(secondLive)).toBe(1);
    expect(secondLive).toContain(CONTINUE_RETRY_PARTIAL);
    await expect
      .poll(async () => savedAssistantText(page, conversationId))
      .toContain(CONTINUE_RETRY_PARTIAL);
    expect(prefixCount(await savedAssistantText(page, conversationId))).toBe(1);

    await rewriteLastUserText(conversationId, prompt);
    await page.getByTestId("assistant-error-retry").click();
    await expect
      .poll(
        async () => {
          const text =
            (await page
              .getByTestId("assistant-message")
              .last()
              .getByTestId("assistant-answer")
              .textContent()) ?? "";
          return text.includes(CONTINUE_REST);
        },
        { timeout: 15_000 },
      )
      .toBe(true);
    const retriedLive =
      (await page
        .getByTestId("assistant-message")
        .last()
        .getByTestId("assistant-answer")
        .textContent()) ?? "";
    expect(prefixCount(retriedLive)).toBe(1);
    expect(retriedLive).toContain(CONTINUE_RETRY_PARTIAL);
    expect(retriedLive).toContain(CONTINUE_REST);

    await reloadIntoConversation(page, conversationId);
    const reloadedAnswer = page
      .getByTestId("assistant-message")
      .last()
      .getByTestId("assistant-answer");
    await expect(reloadedAnswer).toContainText(CONTINUE_PREFIX);
    await expect(reloadedAnswer).toContainText(CONTINUE_RETRY_PARTIAL);
    await expect(reloadedAnswer).toContainText(CONTINUE_REST);
    const reloaded = (await reloadedAnswer.textContent()) ?? "";
    expect(prefixCount(reloaded)).toBe(1);
    expect(reloaded).toContain(CONTINUE_RETRY_PARTIAL);
    expect(reloaded).toContain(CONTINUE_REST);
  });
});
