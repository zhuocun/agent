import { expect, test, type Page } from "./coverage-fixture";

import { enableGlass, gotoWithGlass } from "./glass-helpers";
import { BE_URL, waitForBootstrap } from "./helpers";

async function sendAndSettle(page: Page, text: string): Promise<void> {
  await page.getByTestId("composer-textarea").fill(text);
  await page.getByTestId("composer-send").click();
  await expect(page.getByTestId("assistant-message").last()).toHaveAttribute(
    "data-status",
    "done",
    { timeout: 20_000 },
  );
}

async function userRowTop(page: Page): Promise<number> {
  return page.evaluate(() => {
    const scroller = document.querySelector<HTMLElement>(
      '[role="region"][aria-label="Messages"]',
    );
    const row = scroller?.querySelector<HTMLElement>(
      '[data-message-role="user"]',
    );
    if (!scroller || !row) return Number.POSITIVE_INFINITY;
    return row.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
  });
}

test.describe("glass message list", () => {
  test("a new question pins to the top and the spacer keeps the space below", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await enableGlass(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await page.getByTestId("composer-textarea").fill("SLOW: write a long answer");
    await page.getByTestId("composer-send").click();
    await expect(page.getByTestId("pin-question-spacer")).toBeVisible({
      timeout: 15_000,
    });
    await expect
      .poll(async () => {
        const top = await userRowTop(page);
        const toolbar = await page
          .locator('header[aria-label="Chat toolbar"], header')
          .first()
          .evaluate((node) => node.getBoundingClientRect().bottom);
        return top - toolbar;
      })
      .toBeGreaterThan(-4);
    const firstTop = await userRowTop(page);
    expect(firstTop).toBeGreaterThan(40);
    await expect(page.getByTestId("assistant-message").last()).toHaveAttribute(
      "data-status",
      "streaming",
    );
    await expect
      .poll(async () => Math.abs((await userRowTop(page)) - firstTop))
      .toBeLessThan(8);
    await expect(page.getByTestId("assistant-answer").last()).toContainText(
      "part 8 ",
      { timeout: 10_000 },
    );
    expect(Math.abs((await userRowTop(page)) - firstTop)).toBeLessThan(8);
    const scroller = page.getByRole("region", { name: "Messages" });
    const gap = await scroller.evaluate(
      (node) => node.scrollHeight - node.scrollTop - node.clientHeight,
    );
    // The spacer holds the space below, and there is nothing to scroll past it.
    const spacer = await page.getByTestId("pin-question-spacer").boundingBox();
    expect(spacer!.height).toBeGreaterThan(8);
    expect(gap).toBeLessThan(2);
  });

  for (const viewport of [
    { width: 390, height: 844 },
    { width: 1280, height: 800 },
  ]) {
    test(`a second question pins where the first one sat at ${viewport.width}`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      await enableGlass(page);
      await gotoWithGlass(page);
      await waitForBootstrap(page);
      await expect(page.getByTestId("app-shell-glass")).toBeVisible();

      const questionOffset = () =>
        page.getByRole("region", { name: "Messages" }).evaluate((node) => {
          const rows = node.querySelectorAll('[data-message-role="user"]');
          return (
            rows[rows.length - 1]!.getBoundingClientRect().top -
            node.getBoundingClientRect().top
          );
        });
      // The first question needs no scroll, so it shows where a question rests.
      let restingAt = 0;

      for (const turn of [0, 1]) {
        await page.getByTestId("composer-textarea").fill("SLOW: write a long answer");
        await page.getByTestId("composer-send").click();
        const answer = page.getByTestId("assistant-message").nth(turn);
        await expect(answer).toHaveAttribute("data-status", "streaming", {
          timeout: 15_000,
        });
        // Past the entrance animation, while the answer is still streaming.
        await page.waitForTimeout(500);
        if (turn === 0) restingAt = await questionOffset();
        else expect(Math.abs((await questionOffset()) - restingAt)).toBeLessThan(2);
        await expect(answer).toHaveAttribute("data-status", "streaming");
        await expect(answer).toHaveAttribute("data-status", "done", {
          timeout: 20_000,
        });
      }
    });
  }

  for (const viewport of [
    { width: 390, height: 844 },
    { width: 1280, height: 800 },
  ]) {
    test(`the pin spacer only fills what the answer leaves at ${viewport.width}`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      await enableGlass(page);
      await gotoWithGlass(page);
      await waitForBootstrap(page);
      await expect(page.getByTestId("app-shell-glass")).toBeVisible();
      // The second turn has history above it, so the pinned list is scrolled.
      await sendAndSettle(page, "SLOW: write a long answer");
      await page.getByTestId("composer-textarea").fill("SLOW: write a long answer");
      await page.getByTestId("composer-send").click();
      const answer = page.getByTestId("assistant-message").nth(1);
      await expect(answer).toHaveAttribute("data-status", "streaming", {
        timeout: 15_000,
      });

      const scroller = page.getByRole("region", { name: "Messages" });
      const measure = () =>
        scroller.evaluate((node) => {
          const rows = node.querySelectorAll<HTMLElement>("li[data-message-id]");
          const last = rows[rows.length - 1]!.getBoundingClientRect();
          const question = rows[rows.length - 2]!.getBoundingClientRect();
          const spacer = node.querySelector<HTMLElement>(
            "[data-testid='pin-question-spacer']",
          )!;
          const box = node.getBoundingClientRect();
          const column = node.querySelector(".g-msg-col")!;
          return {
            question: question.top - box.top,
            scrollTop: node.scrollTop,
            answer: last.height,
            spacer: spacer.getBoundingClientRect().height,
            // Space between the newest content and the composer's line.
            foot:
              box.bottom -
              Number.parseFloat(getComputedStyle(column).paddingBottom) -
              last.bottom,
          };
        });
      const scrollToEnd = () =>
        scroller.evaluate((node) => {
          node.scrollTop = node.scrollHeight;
          return node.scrollTop;
        });
      // Stands in for a longer or shorter answer than the fake provider writes.
      const setExtra = (height: number) =>
        answer.evaluate((node, height) => {
          let extra = node.querySelector<HTMLElement>("[data-test-extra]");
          if (!extra) {
            extra = document.createElement("div");
            extra.dataset.testExtra = "";
            node.append(extra);
          }
          extra.style.height = `${height}px`;
        }, height);

      await page.waitForTimeout(500);
      const early = await measure();
      await expect(answer).toHaveAttribute("data-status", "done", {
        timeout: 20_000,
      });
      await page.waitForTimeout(500);
      const pinned = await measure();
      expect(Math.abs(pinned.question - early.question)).toBeLessThan(2);
      // The spacer gave up what the answer gained while it streamed.
      expect(pinned.answer).toBeGreaterThan(early.answer);
      expect(
        Math.abs(pinned.spacer + pinned.answer - (early.spacer + early.answer)),
      ).toBeLessThan(2);
      // A short answer leaves nothing to scroll past the pinned question.
      const end = await scrollToEnd();
      expect(Math.abs(end - pinned.scrollTop)).toBeLessThan(2);

      await setExtra(100);
      await expect
        .poll(async () => pinned.spacer - (await measure()).spacer)
        .toBeCloseTo(100, 0);
      expect((await measure()).scrollTop).toBe(end);

      // Longer than the screen: no spacer, and the list does not follow.
      await setExtra(1200);
      await expect.poll(async () => (await measure()).spacer).toBe(0);
      expect((await measure()).scrollTop).toBe(end);
      await expect(
        page.getByRole("button", { name: "Jump to latest" }),
      ).toBeVisible();
      await scrollToEnd();
      expect(Math.abs((await measure()).foot)).toBeLessThan(2);

      // Shorter again: the question returns to its resting place.
      await setExtra(0);
      await expect
        .poll(async () => Math.abs((await measure()).question - pinned.question))
        .toBeLessThan(2);
    });
  }

  test("a reader at the end stays put when the answer finishes", async ({
    page,
  }) => {
    // Short enough that the streaming answer runs past the screen.
    await page.setViewportSize({ width: 390, height: 330 });
    await enableGlass(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await expect(page.getByTestId("app-shell-glass")).toBeVisible();
    await page.getByTestId("composer-textarea").fill("SLOW: write a long answer");
    await page.getByTestId("composer-send").click();
    const answer = page.getByTestId("assistant-message");
    await expect(answer).toContainText("part 12 ", { timeout: 15_000 });
    const scroller = page.getByRole("region", { name: "Messages" });
    const resting = await userRowTop(page);
    const end = await scroller.evaluate((node) => {
      node.scrollTop = node.scrollHeight;
      return node.scrollTop;
    });
    expect(end).toBeGreaterThan(20);
    await expect(answer).toHaveAttribute("data-status", "streaming");
    await expect(answer).toHaveAttribute("data-status", "done", {
      timeout: 20_000,
    });
    await page.waitForTimeout(500);
    expect(await scroller.evaluate((node) => node.scrollTop)).toBe(end);

    // A new answer to the same question still brings the question back up.
    await answer.getByRole("button", { name: "More actions" }).click();
    await page.getByRole("menuitem", { name: "Regenerate", exact: true }).click();
    await expect
      .poll(async () => Math.abs((await userRowTop(page)) - resting))
      .toBeLessThan(2);
  });

  test("the Messages scroller keeps its node and scroll when the glass list arrives", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    // Short enough that one answer overflows, so there is a scroll position to keep.
    await page.setViewportSize({ width: 1280, height: 290 });
    let releaseList: (() => void) | undefined;
    const listHeld = new Promise<void>((resolve) => {
      releaseList = resolve;
    });
    await page.route(
      (url) =>
        url.href.includes("message-list-glass") && !url.href.includes(".css"),
      async (route) => {
        await listHeld;
        await route.continue();
      },
    );
    await enableGlass(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await sendAndSettle(page, "SLOW: write a long answer");
    await expect(page.locator('[data-glass-mount="message-list-glass"]')).toHaveCount(
      0,
    );
    const scroller = page.getByRole("region", { name: "Messages" });
    await expect(scroller).toBeVisible();
    await scroller.evaluate((node) => {
      node.setAttribute("data-b1-scroller", "held");
      node.scrollTop = Math.min(180, Math.max(0, node.scrollHeight - node.clientHeight));
    });
    const before = await scroller.evaluate((node) => ({
      top: node.scrollTop,
      marked: node.getAttribute("data-b1-scroller"),
    }));
    expect(before.marked).toBe("held");
    expect(before.top).toBeGreaterThan(40);
    releaseList?.();
    await expect(
      page.locator('[data-glass-mount="message-list-glass"]'),
    ).toBeAttached({ timeout: 15_000 });
    const after = page.getByRole("region", { name: "Messages" });
    await expect(after).toHaveAttribute("data-b1-scroller", "held");
    await expect
      .poll(async () => after.evaluate((node) => node.scrollTop))
      .toBeGreaterThan(before.top - 8);
    expect(
      Math.abs((await after.evaluate((node) => node.scrollTop)) - before.top),
    ).toBeLessThan(8);
  });

  test("jump to latest moves to the newest content and keeps its name", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 500 });
    await enableGlass(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await sendAndSettle(page, "SLOW: write a long answer");
    const scroller = page.getByRole("region", { name: "Messages" });
    await scroller.hover();
    await page.mouse.wheel(0, 1600);
    await expect
      .poll(async () => scroller.evaluate((node) => node.scrollTop))
      .toBeGreaterThan(40);
    await page.mouse.wheel(0, -4000);
    await expect
      .poll(async () => scroller.evaluate((node) => node.scrollTop))
      .toBeLessThan(8);
    const jump = page.locator('button[aria-label="Jump to latest"]');
    await expect(jump).toHaveAttribute("aria-hidden", "false");
    await expect(jump).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Jump to latest" }),
    ).toBeVisible();
    const box = await jump.boundingBox();
    expect(box).not.toBeNull();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
    await jump.click();
    await expect
      .poll(async () =>
        scroller.evaluate((node) => {
          const spacer = node.querySelector<HTMLElement>(
            "[data-testid='pin-question-spacer']",
          );
          if (!spacer) {
            return node.scrollHeight - node.scrollTop - node.clientHeight;
          }
          return (
            spacer.getBoundingClientRect().top -
            node.getBoundingClientRect().bottom
          );
        }),
      )
      .toBeLessThan(16);
    // The newest content lands above the composer, not underneath it.
    await expect
      .poll(async () =>
        page.evaluate(() => {
          const end = document.querySelector(
            "[data-testid='pin-question-spacer']",
          );
          const composer = document
            .querySelector("[data-testid='composer-textarea']")
            ?.closest(".group\\/composer");
          if (!end || !composer) return Number.POSITIVE_INFINITY;
          return (
            end.getBoundingClientRect().top -
            composer.getBoundingClientRect().top
          );
        }),
      )
      .toBeLessThanOrEqual(0);
    await expect(jump).toHaveAttribute("aria-hidden", "true");
  });

  test("Continue is a visible button on the last stopped answer", async ({
    page,
  }) => {
    await enableGlass(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await page.getByTestId("composer-textarea").fill("SLOW: write a long answer");
    await page.getByTestId("composer-send").click();
    const assistant = page.getByTestId("assistant-message").last();
    await expect(assistant.getByTestId("assistant-answer").first()).toContainText(
      "part 5 ",
      { timeout: 10_000 },
    );
    await page.getByRole("button", { name: "Stop generating" }).click();
    await expect(assistant).toHaveAttribute("data-status", "stopped", {
      timeout: 15_000,
    });
    const continueButton = page.getByTestId("continue-turn");
    await expect(continueButton).toBeVisible();
    await expect(continueButton).toHaveText("Continue");
    await assistant.getByTestId("message-actions-overflow").click();
    await expect(
      page.getByRole("menuitem", { name: "Continue" }),
    ).toHaveCount(0);
    await page.keyboard.press("Escape");
    await continueButton.click();
    await expect(assistant).toHaveAttribute("data-status", "done", {
      timeout: 20_000,
    });
  });

  test("question and answer actions keep Copy and More actions", async ({
    page,
  }) => {
    await enableGlass(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await sendAndSettle(page, "Name the colours");
    const question = page.getByRole("article", { name: "You" }).first();
    await expect(question.getByTestId("user-message-text")).toBeVisible();
    await question.getByRole("button", { name: "More actions" }).click();
    await expect(page.getByRole("menuitem", { name: "Copy" })).toBeVisible();
    await expect(page.getByRole("menuitem", { name: "Edit" })).toBeVisible();
    await page.keyboard.press("Escape");
    const answer = page.getByTestId("assistant-message").last();
    await expect(answer.getByRole("button", { name: "Copy" })).toBeVisible();
    await answer.getByRole("button", { name: "More actions" }).click();
    await expect(
      page.getByRole("menuitem", { name: "Regenerate", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("menuitemcheckbox", { name: "Read Aloud" }),
    ).toBeVisible();
    await expect(
      page.getByRole("menuitem", { name: "Edit Question" }),
    ).toBeVisible();
  });

  test("edit field and actions span the question column", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await enableGlass(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await sendAndSettle(page, "Name the colours");
    const question = page.getByRole("article", { name: "You" }).first();
    await question.getByRole("button", { name: "More actions" }).click();
    await page.getByRole("menuitem", { name: "Edit" }).click();
    const edit = page.getByTestId("user-message-edit");
    await expect(edit).toBeVisible();
    const widths = await page.evaluate(() => {
      const column = document.querySelector<HTMLElement>(".g-msg-col");
      const field = document.querySelector<HTMLElement>(
        "[data-testid='user-message-edit'] textarea",
      );
      const buttons = document.querySelector<HTMLElement>(".g-edit .g-btns");
      if (!column || !field || !buttons) return null;
      const style = getComputedStyle(column);
      const columnInner =
        column.getBoundingClientRect().width -
        Number.parseFloat(style.paddingLeft) -
        Number.parseFloat(style.paddingRight);
      return {
        columnInner,
        field: field.getBoundingClientRect().width,
        buttons: buttons.getBoundingClientRect().width,
      };
    });
    expect(widths).not.toBeNull();
    expect(Math.abs((widths?.field ?? 0) - (widths?.columnInner ?? 0))).toBeLessThan(
      2,
    );
    expect(
      Math.abs((widths?.buttons ?? 0) - (widths?.columnInner ?? 0)),
    ).toBeLessThan(2);
  });

  test("the replace note shows only when a later question exists", async ({
    page,
  }) => {
    await enableGlass(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await sendAndSettle(page, "Name the colours");
    const first = page.getByRole("article", { name: "You" }).first();
    await first.getByRole("button", { name: "More actions" }).click();
    await page.getByRole("menuitem", { name: "Edit" }).click();
    await expect(
      page.getByText("Sending again replaces everything after this message."),
    ).toHaveCount(0);
    await page.getByRole("button", { name: "Cancel" }).click();
    await sendAndSettle(page, "Name the shapes");
    await first.getByRole("button", { name: "More actions" }).click();
    await page.getByRole("menuitem", { name: "Edit" }).click();
    await expect(
      page.getByText("Sending again replaces everything after this message."),
    ).toBeVisible();
  });

  test("Regenerate With lists tiers and providers without a runtime error", async ({
    page,
  }) => {
    await enableGlass(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await sendAndSettle(page, "Name the colours");
    const answer = page.getByTestId("assistant-message").last();
    await answer.getByRole("button", { name: "More actions" }).click();
    await page.getByRole("menuitem", { name: "Regenerate With" }).click();
    await expect(page.getByTestId("regenerate-with-tier-fast")).toBeVisible();
    const boot = await page.request.get(`${BE_URL}/api/bootstrap`);
    expect(boot.status()).toBe(200);
    const payload = (await boot.json()) as {
      modelTiers?: Array<{
        id: string;
        providerOptions?: Array<{ status: string }>;
      }>;
    };
    const fast = payload.modelTiers?.find((tier) => tier.id === "fast");
    expect(fast).toBeDefined();
    const availableProviders =
      fast?.providerOptions?.filter((option) => option.status === "available")
        .length ?? 0;
    if (availableProviders > 1) {
      await expect(page.getByText("Provider", { exact: true })).toBeVisible();
    } else {
      await expect(page.getByText("Provider", { exact: true })).toHaveCount(0);
    }
    await expect(page.getByRole("heading", { name: "Application error" })).toHaveCount(
      0,
    );
  });

  test("Cancel asks before discarding a dirty edit", async ({ page }) => {
    await enableGlass(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await sendAndSettle(page, "Name the colours");
    const question = page.getByRole("article", { name: "You" }).first();
    await question.getByRole("button", { name: "More actions" }).click();
    await page.getByRole("menuitem", { name: "Edit" }).click();
    await page.getByRole("button", { name: "Cancel" }).click();
    await expect(page.getByTestId("user-message-edit")).toHaveCount(0);
    await expect(question.getByTestId("user-message-text")).toHaveText(
      "Name the colours",
    );

    await question.getByRole("button", { name: "More actions" }).click();
    await page.getByRole("menuitem", { name: "Edit" }).click();
    await page.getByLabel("Edit message").fill("Name the colours, edited");
    await page.getByRole("button", { name: "Cancel" }).click();
    await expect(page.getByRole("alertdialog", { name: "Discard Changes?" })).toBeVisible();
    await expect(
      page.getByText("Your original message stays as it was."),
    ).toBeVisible();
    await page.getByRole("button", { name: "Keep Editing" }).click();
    await expect(page.getByLabel("Edit message")).toHaveValue(
      "Name the colours, edited",
    );
    await page.getByRole("button", { name: "Cancel" }).click();
    await page.getByRole("button", { name: "Discard Changes" }).click();
    await expect(page.getByTestId("user-message-edit")).toHaveCount(0);
    await expect(question.getByTestId("user-message-text")).toHaveText(
      "Name the colours",
    );
  });
});
