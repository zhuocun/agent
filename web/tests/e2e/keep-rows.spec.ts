// The server's ids replace the local ones when an answer finishes. The rows
// stay the same elements, so a selection and focus inside them survive.

import { expect, test, type Page } from "./coverage-fixture";

import { gotoWithGlass } from "./glass-helpers";
import { holdAnswerAt, waitForBootstrap } from "./helpers";

async function open(page: Page, ui: "current" | "glass"): Promise<void> {
  if (ui === "glass") await gotoWithGlass(page);
  else await page.goto("/");
  await waitForBootstrap(page);
  if (ui === "glass") {
    await expect(page.locator('[data-glass-mount="composer-glass"]')).toBeAttached();
  }
}

async function send(page: Page, text: string): Promise<void> {
  const field = page.getByTestId("composer-textarea");
  await field.fill(text);
  await field.press("Enter");
}

// Remembers the rows on screen, to compare after the answer has finished.
async function markRows(page: Page): Promise<void> {
  await page.evaluate(() => {
    Object.assign(window, {
      rows: [...document.querySelectorAll('[data-testid="message-list-row"]')],
    });
  });
}

function rowsKept(page: Page): Promise<boolean[]> {
  return page.evaluate(() => {
    const before = (window as unknown as { rows: Element[] }).rows;
    const now = [...document.querySelectorAll('[data-testid="message-list-row"]')];
    return before.map((row, index) => now[index] === row);
  });
}

const answerOf = (page: Page) => page.getByTestId("assistant-message");

// Marks the rows of a slow answer on its way, then expects them to remain.
async function finishesInPlace(page: Page): Promise<void> {
  const answer = answerOf(page);
  await expect(answer).toHaveAttribute("data-status", "streaming");
  await expect(answer).toContainText("part 3 ", { timeout: 15_000 });
  await markRows(page);
  await expect(answer).toHaveAttribute("data-status", "done", {
    timeout: 15_000,
  });
  expect(await rowsKept(page)).toEqual([true, true]);
}

for (const ui of ["current", "glass"] as const) {
  test(`a finishing answer keeps its rows, selection and focus in the ${ui} UI`, async ({
    page,
  }) => {
    // Holds the end of the answer once its code block is on screen.
    const finish = await holdAnswerAt(page, "pixel.png");
    await open(page, ui);
    await send(page, "RICH_MARKDOWN: show me");
    const answer = page.getByTestId("assistant-message");
    const copy = answer.getByRole("button", { name: "Copy Code" });
    await expect(copy).toBeVisible({ timeout: 15_000 });
    await expect(answer).toHaveAttribute("data-status", "streaming");
    await markRows(page);
    await answer
      .getByText("Here is a snippet:")
      .evaluate((node) => getSelection()!.selectAllChildren(node));
    await copy.focus();

    await finish();
    await expect(answer).toHaveAttribute("data-status", "done", {
      timeout: 15_000,
    });
    // The actions come with the finished answer, which has the server's id.
    await expect(answer.getByRole("toolbar", { name: "Message actions" })).toHaveCount(1);

    expect(await rowsKept(page)).toEqual([true, true]);
    expect(await page.evaluate(() => getSelection()!.toString())).toBe(
      "Here is a snippet:",
    );
    await expect(copy).toBeFocused();
  });

  test(`Continue grows the stopped answer in its own row in the ${ui} UI`, async ({
    page,
  }) => {
    await open(page, ui);
    await send(page, "SLOW: write a long answer");
    const answer = page.getByTestId("assistant-message");
    await expect(answer).toContainText("part 3 ", { timeout: 15_000 });
    await page.getByRole("button", { name: "Stop generating" }).click();
    await expect(answer).toHaveAttribute("data-status", "stopped");
    await markRows(page);

    if (ui === "glass") {
      await answer.getByTestId("continue-turn").click();
    } else {
      await answer.getByRole("button", { name: "More actions" }).click();
      await page.getByRole("menuitem", { name: /continue/i }).click();
    }
    await expect(answer).toHaveAttribute("data-status", "done", {
      timeout: 15_000,
    });

    await expect(answer).toHaveCount(1);
    expect(await rowsKept(page)).toEqual([true, true]);
  });

  test(`Retry after a failed send finishes in its rows in the ${ui} UI`, async ({
    page,
  }) => {
    await open(page, ui);
    let failed = false;
    await page.route("**/api/conversations/*/messages", (route) => {
      if (failed || route.request().method() !== "POST") return route.fallback();
      failed = true;
      return route.fulfill({ status: 500, json: {} });
    });
    await send(page, "SLOW: fail once");
    await answerOf(page)
      .getByRole("button", { name: /^(Retry|Try Again)$/ })
      .click();
    await finishesInPlace(page);
  });

  test(`an edited and a regenerated answer finish in their rows in the ${ui} UI`, async ({
    page,
  }) => {
    await open(page, ui);
    await send(page, "SLOW: first words");
    await expect(answerOf(page)).toHaveAttribute("data-status", "done", {
      timeout: 15_000,
    });

    const edit = page.getByRole("button", { name: "Edit", exact: true });
    if (ui === "glass") {
      await page
        .getByRole("article", { name: "You" })
        .getByRole("button", { name: "More actions" })
        .click();
      await page.getByRole("menuitem", { name: "Edit", exact: true }).click();
    } else {
      await edit.click();
    }
    await page.getByTestId("user-message-edit").locator("textarea").fill("SLOW: other words");
    await page.getByRole("button", { name: /^(Save and resubmit|Send Again)$/ }).click();
    await finishesInPlace(page);

    await answerOf(page).getByRole("button", { name: "More actions" }).click();
    await page.getByRole("menuitem", { name: "Regenerate", exact: true }).click();
    await finishesInPlace(page);
  });

  test(`a temporary answer finishes in its rows in the ${ui} UI`, async ({
    page,
  }) => {
    await open(page, ui);
    if (ui === "glass") {
      await page.getByRole("button", { name: "Temporary chat" }).click();
    } else {
      await page.getByRole("button", { name: "Chat menu" }).click();
      await page.getByRole("menuitemcheckbox", { name: "Temporary chat" }).click();
    }
    await send(page, "SLOW: off the record");
    await finishesInPlace(page);
  });
}
