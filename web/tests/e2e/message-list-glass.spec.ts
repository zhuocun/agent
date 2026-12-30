import { expect, test, type Page } from "./coverage-fixture";

import { enableGlass, gotoWithGlass } from "./glass-helpers";
import { waitForBootstrap } from "./helpers";

async function sendAndSettle(page: Page, text: string): Promise<void> {
  await page.getByTestId("composer-textarea").fill(text);
  await page.getByTestId("composer-send").click();
  await expect(page.getByTestId("assistant-message").last()).toHaveAttribute(
    "data-status",
    "done",
    { timeout: 20_000 },
  );
}

// Keeps the first answer from finishing: the app gets the stream up to the event
// with `text`, and the rest once the returned function is called.
async function holdAnswerAt(page: Page, text: string): Promise<() => Promise<void>> {
  await page.addInitScript((marker) => {
    const real = window.fetch.bind(window);
    let release: () => void = () => undefined;
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    let held = false;
    Object.assign(window, { finishAnswer: () => release() });
    window.fetch = async (input, init) => {
      const response = await real(input, init);
      const url = input instanceof Request ? input.url : String(input);
      if (held || init?.method !== "POST" || !url.endsWith("/messages")) {
        return response;
      }
      held = true;
      const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader();
      const encoder = new TextEncoder();
      let pending = "";
      const body = new ReadableStream<Uint8Array>({
        async start(controller) {
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            // Whole events only, so the marker cannot be split across reads.
            const events = (pending + value).split(/(?<=\r?\n\r?\n)/);
            pending = /\n\r?\n$/.test(events.at(-1)!) ? "" : events.pop()!;
            for (const event of events) {
              if (event.includes(marker)) await released;
              controller.enqueue(encoder.encode(event));
            }
          }
          if (pending) controller.enqueue(encoder.encode(pending));
          controller.close();
        },
      });
      return new Response(body, response);
    };
  }, text);
  return () =>
    page.evaluate(() =>
      (window as unknown as { finishAnswer: () => void }).finishAnswer(),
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

// Extra lines: the list has to be long enough to scroll. A model request is not
// auto-routed, so its answer carries no routing note and is shorter.
const LONG_QUESTION = "SLOW: write a long answer" + "\nanother line".repeat(6);

// Leaves a finished chat scrolled down, then lets the glass list arrive while it
// is still short, as before its rows have their height. `grow` gives it back.
async function arriveShort(
  page: Page,
  width: number,
  { streaming = false, earlier = false } = {},
) {
  await page.setViewportSize({ width, height: 330 });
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
  if (earlier) {
    await sendAndSettle(page, LONG_QUESTION);
    await page
      .getByRole("button", { name: "New chat" })
      .filter({ visible: true })
      .click();
    await expect(page.getByTestId("assistant-message")).toHaveCount(0);
  }
  if (streaming) {
    await page.getByTestId("composer-textarea").fill(LONG_QUESTION);
    await page.getByTestId("composer-send").click();
    await expect(page.getByTestId("assistant-message")).toContainText("part 12 ", {
      timeout: 15_000,
    });
  } else {
    await sendAndSettle(page, LONG_QUESTION);
  }
  const scroller = page.getByRole("region", { name: "Messages" });
  // A place that the glass list can reach only at its full height.
  const place = await scroller.evaluate((node) => {
    node.scrollTop = 150;
    return node.scrollTop;
  });
  expect(place).toBe(150);
  const short = await page.addStyleTag({
    content:
      ".g-msg-col { max-height: 400px; min-height: 0 !important; overflow: hidden; }",
  });
  releaseList?.();
  await expect(
    page.locator('[data-glass-mount="message-list-glass"]'),
  ).toBeAttached({ timeout: 15_000 });
  // `by` scrolls up in the same task as the growth, with no input event.
  const grow = (by = 0) =>
    short.evaluate(async (style, up) => {
      if (up) {
        document.querySelector('[role="region"][aria-label="Messages"]')!
          .scrollTop -= up;
      }
      (style as Element).remove();
      for (let frame = 0; frame < 5; frame += 1) {
        await new Promise((resolve) => requestAnimationFrame(resolve));
      }
    }, by);
  return { scroller, place, grow };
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
    const finishAnswer = await holdAnswerAt(page, "part 20 ");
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
    await finishAnswer();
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
    await sendAndSettle(page, LONG_QUESTION);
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

  for (const width of [390, 1280]) {
    test(`a late list restores the place once it is tall enough at ${width}`, async ({
      page,
    }) => {
      const { scroller, place, grow } = await arriveShort(page, width);
      // Longer than a frame, which is all the list used to wait.
      await page.waitForTimeout(200);
      const cut = await scroller.evaluate((node) => node.scrollTop);
      expect(cut).toBeLessThan(place - 20);
      await grow();
      await expect
        .poll(() => scroller.evaluate((node) => node.scrollTop))
        .toBe(place);
    });
  }

  test("a late list keeps the place while the answer gets its saved ids", async ({
    page,
  }) => {
    const { scroller, place, grow } = await arriveShort(page, 390, {
      streaming: true,
    });
    await expect(page.getByTestId("assistant-message")).toHaveAttribute(
      "data-status",
      "done",
      { timeout: 20_000 },
    );
    await grow();
    await expect
      .poll(() => scroller.evaluate((node) => node.scrollTop))
      .toBe(place);
  });

  for (const how of ["the button", "Enter"]) {
    test(`sending with ${how} while a late list grows drops the held place`, async ({
      page,
    }) => {
      const { scroller, place, grow } = await arriveShort(page, 390);
      const field = page.getByTestId("composer-textarea");
      await field.fill("SLOW: another question");
      if (how === "Enter") await field.press("Enter");
      else await page.getByTestId("composer-send").click();
      await expect(page.getByTestId("assistant-message")).toHaveCount(2);
      await grow();
      expect(await scroller.evaluate((node) => node.scrollTop)).not.toBe(place);
    });
  }

  test("another chat does not get the place held for the one before", async ({
    page,
  }) => {
    const { scroller, place, grow } = await arriveShort(page, 1280, {
      earlier: true,
    });
    // The window is short, so the chat list is behind its button.
    await page.getByRole("button", { name: "Open sidebar" }).click();
    const links = page.getByTestId("sidebar-conversation-link");
    await expect(links).toHaveCount(2);
    await links.and(page.locator(":not([aria-current])")).click();
    await expect(page.getByTestId("assistant-message")).toHaveCount(1);
    await grow();
    expect(await scroller.evaluate((node) => node.scrollTop)).not.toBe(place);
  });

  test("a press that does not scroll still gets the held place back", async ({
    page,
  }) => {
    const { scroller, place, grow } = await arriveShort(page, 390);
    await page.getByTestId("composer-textarea").click();
    await page.keyboard.type("a draft");
    const row = page.getByTestId("assistant-message");
    for (const type of ["pointerdown", "touchstart", "pointerup", "click"]) {
      await row.dispatchEvent(type);
    }
    await grow();
    await expect
      .poll(() => scroller.evaluate((node) => node.scrollTop))
      .toBe(place);
  });

  for (const how of ["the wheel", "no input event", "a key", "a touch drag"]) {
    test(`a reader who scrolls with ${how} while a late list grows stays there`, async ({
      page,
    }) => {
      const { scroller, grow } = await arriveShort(page, 390);
      const cut = await scroller.evaluate((node) => node.scrollTop);
      expect(cut).toBeGreaterThan(30);
      if (how === "the wheel") {
        await scroller.hover();
        await page.mouse.wheel(0, -30);
        await expect
          .poll(() => scroller.evaluate((node) => node.scrollTop))
          .toBe(cut - 30);
        await grow();
      } else if (how === "no input event") {
        await grow(30);
      } else {
        if (how === "a key") await scroller.press("PageUp");
        else await scroller.dispatchEvent("touchmove");
        await grow();
        expect(await scroller.evaluate((node) => node.scrollTop)).not.toBe(150);
        return;
      }
      expect(await scroller.evaluate((node) => node.scrollTop)).toBe(cut - 30);
    });
  }

  test("jump to latest moves to the newest content and keeps its name", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 500 });
    await enableGlass(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await sendAndSettle(page, LONG_QUESTION);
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
    // Wait for the menu: Escape before it is up is lost, and nothing can be
    // pressed past an open menu.
    const menu = page.getByRole("menu");
    await expect(
      menu.getByRole("menuitem", { name: "Regenerate", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("menuitem", { name: "Continue" }),
    ).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);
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

  test("Regenerate With lists models and efforts without a runtime error", async ({
    page,
  }) => {
    await enableGlass(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await sendAndSettle(page, "Name the colours");
    const answer = page.getByTestId("assistant-message").last();
    await answer.getByRole("button", { name: "More actions" }).click();
    await page.getByRole("menuitem", { name: "Regenerate With" }).click();
    for (const effort of ["off", "low", "high", "max"]) {
      await expect(
        page.getByTestId(`regenerate-with-deepseek-flash-${effort}`),
      ).toBeVisible();
    }
    // A guest has one row for V4 Pro, which signs in. There is no Provider.
    await expect(
      page.getByRole("menuitem", { name: /Sign in to use V4 Pro\./ }),
    ).toHaveCount(1);
    await expect(
      page.getByTestId("regenerate-with-deepseek-v4-pro-high"),
    ).toHaveCount(0);
    await expect(page.getByText("Provider", { exact: true })).toHaveCount(0);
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

  // A question long enough to push the approval card under the composer.
  const tallQuestion = (height: number) =>
    `TOOL_APPROVE: book it\n${Array.from(
      { length: Math.floor((height - 330) / 26) },
      (_, line) => `detail ${line}`,
    ).join("\n")}`;

  // Pixels from the bottom of the button row up to the top of the composer.
  const aboveComposer = (page: Page) =>
    page.evaluate(() => {
      const row = document.querySelector("[data-testid='tool-approve']")!;
      const composer = document
        .querySelector("[data-testid='composer-textarea']")!
        .closest(".group\\/composer")!;
      return (
        composer.getBoundingClientRect().top -
        row.parentElement!.getBoundingClientRect().bottom
      );
    });

  const listTop = (page: Page) =>
    page
      .getByRole("region", { name: "Messages" })
      .evaluate((node) => node.scrollTop);

  async function askForApproval(
    page: Page,
    viewport: { width: number; height: number },
    questionHeight = viewport.height,
  ) {
    await page.setViewportSize(viewport);
    await enableGlass(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await expect(page.getByTestId("app-shell-glass")).toBeVisible();
    await page
      .getByTestId("composer-textarea")
      .fill(tallQuestion(questionHeight));
    await page.getByTestId("composer-send").click();
  }

  for (const viewport of [
    { width: 375, height: 667 },
    { width: 390, height: 844 },
    { width: 1280, height: 800 },
  ]) {
    test(`waiting buttons are brought clear of the composer at ${viewport.width}`, async ({
      page,
    }) => {
      await askForApproval(page, viewport);
      const approve = page.getByTestId("tool-approve");
      await expect(approve).toBeVisible();
      await expect
        .poll(async () => Math.abs((await aboveComposer(page)) - 68))
        .toBeLessThan(2);
      for (const id of ["tool-approve", "tool-deny"]) {
        const onTop = await page.getByTestId(id).evaluate((node) => {
          const box = node.getBoundingClientRect();
          return [box.top + 2, box.bottom - 2].every((y) =>
            node.contains(document.elementFromPoint(box.x + box.width / 2, y)),
          );
        });
        expect(onTop).toBe(true);
      }
      expect(
        await page.evaluate(() =>
          Boolean(document.activeElement?.closest(".g-d-block")),
        ),
      ).toBe(false);
      await expect(
        page.locator('button[aria-label="Jump to latest"]'),
      ).toHaveAttribute("aria-hidden", "true");
      await approve.click();
      await expect(page.getByTestId("assistant-message").last()).toContainText(
        "calendar event was created",
      );
    });
  }

  // Safari before 27 has no scroll anchoring, so the list does it there. It
  // must neither stop the reveal nor leave the buttons where growth put them.
  test("without scroll anchoring, growth above during the reveal leaves the buttons clear", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      const supports = CSS.supports.bind(CSS) as (...args: string[]) => boolean;
      CSS.supports = (...args: string[]) =>
        args[0] === "overflow-anchor" ? false : supports(...args);
      addEventListener("DOMContentLoaded", () => {
        const style = document.createElement("style");
        style.textContent = "* { overflow-anchor: none !important }";
        document.head.append(style);
      });
      const scrollTo = Element.prototype.scrollTo as (to: ScrollToOptions) => void;
      let grown = false;
      Element.prototype.scrollTo = function (this: Element, to: ScrollToOptions) {
        scrollTo.call(this, to);
        if (grown || to.behavior !== "smooth") return;
        grown = true;
        setTimeout(() => {
          const block = document.createElement("div");
          block.style.height = "200px";
          document.querySelector('[data-testid="message-list-row"]')!.prepend(block);
          document.documentElement.dataset.grown = "";
        }, 30);
      } as typeof Element.prototype.scrollTo;
    });
    await askForApproval(page, { width: 390, height: 844 });
    await expect(page.locator("html[data-grown]")).toBeAttached();
    await expect
      .poll(async () => Math.abs((await aboveComposer(page)) - 68))
      .toBeLessThan(2);
  });

  test("buttons that arrive while the composer is still moving down rest clear of it", async ({
    page,
  }) => {
    // Stretch the move from the middle of a new chat, and put off the tidy-up
    // that ends it, so the buttons arrive in the middle of the move.
    await page.addInitScript(() => {
      const real = window.setTimeout.bind(window);
      window.setTimeout = ((handler: TimerHandler, ms?: number) =>
        real(handler, ms === 480 ? 4_000 : ms)) as typeof window.setTimeout;
      document.addEventListener("DOMContentLoaded", () => {
        const style = document.createElement("style");
        style.textContent =
          '[data-home="leaving"] { transition-duration: 3s !important; }';
        document.head.append(style);
      });
    });
    await askForApproval(page, { width: 1280, height: 800 });
    await expect(page.getByTestId("tool-approve")).toBeVisible();
    await expect(page.locator('[data-home="leaving"]')).toHaveCount(1);
    await expect(page.locator('[data-home="false"]')).toHaveCount(1, {
      timeout: 10_000,
    });
    await expect
      .poll(async () => Math.abs((await aboveComposer(page)) - 68))
      .toBeLessThan(2);
  });

  test("a card too tall for the room stops with its title under the toolbar", async ({
    page,
  }) => {
    await askForApproval(page, { width: 390, height: 330 });
    const title = page.getByRole("heading", { name: "Create calendar event?" });
    await expect
      .poll(async () => {
        const bar = await page
          .locator('header[aria-label="Chat toolbar"]')
          .boundingBox();
        const box = await title.boundingBox();
        return box && bar ? Math.abs(box.y - (bar.y + bar.height) - 20) : 99;
      })
      .toBeLessThan(2);
    expect(await aboveComposer(page)).toBeGreaterThanOrEqual(12);
    // Read once: Jump leaves by itself after two seconds, over the buttons until then.
    await page.waitForTimeout(300);
    expect(
      await page
        .locator('button[aria-label="Jump to latest"]')
        .getAttribute("aria-hidden"),
    ).toBe("true");
  });

  test("opening a chat that already waits for approval leaves the list alone", async ({
    page,
  }) => {
    // A long question, so there is list to scroll before the card arrives.
    await askForApproval(page, { width: 1280, height: 800 }, 1900);
    await expect(page.getByTestId("tool-approve")).toBeVisible();
    // Holds the card back, so the reader is above it when its buttons arrive.
    let releaseCard: (() => void) | undefined;
    const cardHeld = new Promise<void>((resolve) => {
      releaseCard = resolve;
    });
    await page.route(
      (url) =>
        url.href.includes("assistant-message-glass") &&
        !url.href.includes(".css"),
      async (route) => {
        await cardHeld;
        await route.continue();
      },
    );
    await page.reload();
    await waitForBootstrap(page);
    await page.getByTestId("sidebar-conversation-link").click();
    await expect(page.getByTestId("user-message-text")).toBeVisible();
    await page.waitForTimeout(1_000);
    const glassButtons = page.locator(".g-d-btns[data-tool-call-id]");
    await expect(glassButtons).toHaveCount(0);
    // Not a wheel or touch: those alone would already hold the list still.
    // The list learns of the move from the scroll event. Let it run before the
    // card makes the list taller.
    await page.getByRole("region", { name: "Messages" }).evaluate(
      (node) =>
        new Promise((resolve) => {
          node.addEventListener("scroll", () => requestAnimationFrame(resolve), {
            once: true,
          });
          node.scrollTop -= 150;
        }),
    );
    const before = await listTop(page);
    expect(before).toBeGreaterThan(100);
    releaseCard?.();
    await expect(glassButtons).toBeAttached();
    await page.waitForTimeout(1_500);
    expect(await listTop(page)).toBe(before);
    expect(await aboveComposer(page)).toBeLessThan(12);
    await expect(
      page.locator('button[aria-label="Jump to latest"]'),
    ).toHaveAttribute("aria-hidden", "false");
  });

  test("a reader who scrolled keeps their place and Jump stays up", async ({
    page,
  }) => {
    // Holds the reply back so the scroll comes before the pause.
    await page.route("**/api/conversations/*/messages", async (route) => {
      if (route.request().method() === "POST") {
        await new Promise((resolve) => setTimeout(resolve, 1500));
      }
      await route.continue();
    });
    // Short enough that the button row ends within 12 px of the composer.
    await askForApproval(page, { width: 390, height: 840 });
    const scroller = page.getByRole("region", { name: "Messages" });
    await expect(page.getByTestId("user-message-text")).toBeVisible();
    await page.waitForTimeout(500);
    await scroller.hover();
    await page.mouse.wheel(0, -200);
    const before = await listTop(page);
    await expect(page.getByTestId("tool-approve")).toBeAttached();
    // Longer than Jump to latest normally stays.
    await page.waitForTimeout(3_500);
    expect(await listTop(page)).toBe(before);
    expect(await aboveComposer(page)).toBeLessThan(12);
    const jump = page.locator('button[aria-label="Jump to latest"]');
    await expect(jump).toHaveAttribute("aria-hidden", "false");
    await jump.click();
    await expect
      .poll(async () => Math.abs((await aboveComposer(page)) - 68))
      .toBeLessThan(2);
    await expect(jump).toHaveAttribute("aria-hidden", "true");
  });

  test("tabbing to a waiting button shows it above the composer", async ({
    page,
  }) => {
    await page.route("**/api/conversations/*/messages", async (route) => {
      if (route.request().method() === "POST") {
        await new Promise((resolve) => setTimeout(resolve, 1500));
      }
      await route.continue();
    });
    await askForApproval(page, { width: 1280, height: 800 });
    const scroller = page.getByRole("region", { name: "Messages" });
    await expect(page.getByTestId("user-message-text")).toBeVisible();
    await page.waitForTimeout(500);
    await scroller.hover();
    await page.mouse.wheel(0, -200);
    await expect(page.getByTestId("tool-approve")).toBeAttached();
    expect(await aboveComposer(page)).toBeLessThan(12);
    await scroller.focus();
    const deny = page.getByTestId("tool-deny");
    for (let press = 0; press < 12; press += 1) {
      await page.keyboard.press("Tab");
      if (await deny.evaluate((node) => node === document.activeElement)) break;
    }
    await expect(deny).toBeFocused();
    await expect
      .poll(() => aboveComposer(page))
      .toBeGreaterThanOrEqual(56);
  });

  test("unread answer text above the next card holds the list still", async ({
    page,
  }) => {
    // The first pause gets a long text, and the resume pauses a second time.
    const text = Array.from({ length: 30 }, (_, line) => `line ${line}`).join(
      "\\n\\n",
    );
    let card = "";
    await page.route("**/api/conversations/*/messages", async (route) => {
      if (route.request().method() !== "POST") return route.continue();
      const response = await route.fetch();
      let body = await response.text();
      if (!card) {
        card = /event: tool_call\r?\ndata: (.*?)\r?\n/.exec(body)![1]!;
        body = body.replace(
          "event: tool_call",
          `event: answer_delta\r\ndata: {"text":"${text}"}\r\n\r\nevent: tool_call`,
        );
      } else {
        body = body
          .replace(
            "event: terminal",
            `event: tool_call\r\ndata: ${card.replace("fake_cal_1", "fake_cal_2")}\r\n\r\nevent: terminal`,
          )
          .replace(/"status": ?"done"/, '"status":"awaiting_approval"');
      }
      await route.fulfill({ response, body });
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await enableGlass(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await page.getByTestId("composer-textarea").fill("TOOL_APPROVE: book it");
    await page.getByTestId("composer-send").click();
    await expect(page.getByTestId("assistant-answer")).toContainText("line 29");
    await page.getByTestId("tool-approve").click();
    await expect(page.getByTestId("assistant-message")).toHaveCount(2);
    await expect(page.getByTestId("tool-approve")).toBeAttached();
    await page.waitForTimeout(1_000);
    expect(await listTop(page)).toBe(0);
    expect(await aboveComposer(page)).toBeLessThan(12);
    await expect(
      page.locator('button[aria-label="Jump to latest"]'),
    ).toHaveAttribute("aria-hidden", "false");
  });

  test("approving keeps the reader's place", async ({ page }) => {
    await askForApproval(page, { width: 375, height: 667 });
    await expect(page.getByTestId("tool-approve")).toBeVisible();
    await expect
      .poll(async () => Math.abs((await aboveComposer(page)) - 68))
      .toBeLessThan(2);
    const before = await listTop(page);
    expect(before).toBeGreaterThan(40);
    await page.getByTestId("tool-approve").click();
    await expect(page.getByTestId("assistant-message").last()).toContainText(
      "calendar event was created",
    );
    await page.waitForTimeout(800);
    // The settled card is shorter than the waiting one; the list does not
    // return to the question.
    expect(await listTop(page)).toBeGreaterThan(before - 40);
  });

  test("reduced motion moves to the waiting buttons at once", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.addInitScript(() => {
      const scrollTo = Element.prototype.scrollTo;
      const seen: string[] = [];
      Object.assign(window, { seenBehaviors: seen });
      Element.prototype.scrollTo = function (
        this: Element,
        ...args: unknown[]
      ) {
        const options = args[0] as ScrollToOptions;
        if (this.getAttribute("aria-label") === "Messages") {
          seen.push(options.behavior ?? "auto");
        }
        (scrollTo as (this: Element, to: ScrollToOptions) => void).call(
          this,
          options,
        );
      } as typeof scrollTo;
    });
    await askForApproval(page, { width: 390, height: 844 });
    await expect(page.getByTestId("tool-approve")).toBeAttached();
    await expect
      .poll(async () => Math.abs((await aboveComposer(page)) - 68))
      .toBeLessThan(2);
    const seen = await page.evaluate(
      () => (window as unknown as { seenBehaviors: string[] }).seenBehaviors,
    );
    expect(seen).toContain("auto");
    expect(seen).not.toContain("smooth");
  });
});
