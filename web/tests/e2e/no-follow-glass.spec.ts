// The glass page never follows a generating answer (UI-STREAM-5). The chats are
// reopened, so no question was sent from this page.

import { expect, test, type Locator, type Page } from "./coverage-fixture";

import { gotoWithGlass, hideNextDevOverlay, holdScript } from "./glass-helpers";
import { holdAnswerAt, openFromSidebar, waitForBootstrap } from "./helpers";
import { BE_URL } from "./shared-config";

const LINES = Array.from({ length: 40 }, (_, line) => `line ${line}`).join("\n");

const lastAnswer = (page: Page) => page.getByTestId("assistant-message").last();
const messages = (page: Page) => page.getByRole("region", { name: "Messages" });
const jump = (page: Page) => page.getByRole("button", { name: "Jump to latest", includeHidden: true });
const top = (list: Locator) => list.evaluate((el) => el.scrollTop);
const below = (list: Locator) =>
  list.evaluate((el) => el.scrollHeight - el.scrollTop - el.clientHeight);

async function open(page: Page): Promise<void> {
  await hideNextDevOverlay(page);
  await gotoWithGlass(page);
  await waitForBootstrap(page);
}

// A saved chat with these questions, each answered.
async function saveChat(page: Page, questions: string[]): Promise<string> {
  const made = await page.request.post(`${BE_URL}/api/conversations`, {
    data: { selectedTierId: "fast" },
  });
  expect(made.ok()).toBe(true);
  const { id } = (await made.json()) as { id: string };
  for (const text of questions) {
    const sent = await page.request.post(`${BE_URL}/api/conversations/${id}/messages`, {
      data: { clientMessageId: crypto.randomUUID(), tierId: "fast", text },
    });
    expect(sent.ok()).toBe(true);
  }
  return id;
}

async function reopen(page: Page, id: string): Promise<void> {
  await page.reload();
  await waitForBootstrap(page);
  await openFromSidebar(page, id);
  await settle(messages(page));
}

// Waits until the list has stopped scrolling.
async function settle(list: Locator): Promise<void> {
  await list.evaluate(async (el) => {
    let last = -1;
    let same = 0;
    while (same < 10) {
      await new Promise((done) => setTimeout(done, 50));
      same = el.scrollTop === last ? same + 1 : 0;
      last = el.scrollTop;
    }
  });
}

// Every place the list is painted at from now on, as the distance from here.
async function watch(list: Locator): Promise<() => Promise<number>> {
  await list.evaluate((el) => {
    const from = el.scrollTop;
    const seen = window as Window & { farthest?: number };
    seen.farthest = 0;
    const frame = () => {
      seen.farthest = Math.max(seen.farthest!, Math.abs(el.scrollTop - from));
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  });
  return () => list.page().evaluate(() => (window as Window & { farthest?: number }).farthest!);
}

async function finish(page: Page, release: () => Promise<void>): Promise<void> {
  await release();
  await expect(lastAnswer(page)).not.toHaveAttribute("data-status", /streaming|submitted/, {
    timeout: 20_000,
  });
  // The footer and follow-ups come with the end.
  await page.waitForTimeout(1000);
}

// Short steps up stay where they land, also after more of the answer arrives.
async function stepUp(page: Page, list: Locator, release: () => Promise<void>): Promise<void> {
  await list.hover();
  for (const step of [4, 10, 30]) {
    const from = await top(list);
    await page.mouse.wheel(0, -step);
    await expect.poll(async () => Math.abs(from - step - (await top(list)))).toBeLessThanOrEqual(1);
  }
  const moved = await watch(list);
  await finish(page, release);
  expect(await moved()).toBeLessThanOrEqual(1);
}

async function moreMenu(page: Page): Promise<void> {
  await lastAnswer(page).getByRole("button", { name: "More actions" }).click();
}

const AGAIN = [
  {
    name: "Regenerate",
    question: `SLOW: ${LINES}`,
    hold: "part 5 ",
    press: async (page: Page) => {
      await moreMenu(page);
      await page.getByRole("menuitem", { name: "Regenerate", exact: true }).click();
    },
  },
  {
    name: "Regenerate With",
    question: `SLOW: ${LINES}`,
    hold: "part 5 ",
    press: async (page: Page) => {
      await moreMenu(page);
      await page.getByRole("menuitem", { name: "Regenerate With" }).click();
      await page.getByTestId("regenerate-with-deepseek-flash-low").click();
    },
  },
  {
    name: "Try Again",
    question: `FORCE_ERROR: ${LINES}`,
    hold: "event: error",
    press: async (page: Page) => {
      await page.getByTestId("assistant-error-retry").click();
    },
  },
];

for (const { name, question, hold, press } of AGAIN) {
  test(`${name} in a reopened glass chat rests on its question`, async ({ page }) => {
    const release = await holdAnswerAt(page, hold);
    await open(page);
    await reopen(page, await saveChat(page, ["Earlier question", question]));
    await press(page);
    await expect(lastAnswer(page)).toHaveAttribute("data-status", "streaming");
    const list = messages(page);
    await settle(list);
    const asked = page.locator('[data-message-role="user"]').last();
    await expect
      .poll(async () => (await asked.boundingBox())!.y - (await list.boundingBox())!.y)
      .toBeLessThan(150);
    const moved = await watch(list);
    await finish(page, release);
    expect(await moved()).toBeLessThanOrEqual(1);
  });
}

for (const [name, width, height] of [
  ["wide", 1280, 800],
  ["phone", 390, 844],
] as const) {
  test(`Jump goes to the end of a generating answer once on ${name}`, async ({ page }) => {
    const release = await holdAnswerAt(page, "part 5 ");
    await open(page);
    await reopen(page, await saveChat(page, ["Earlier question", `SLOW: ${LINES}`]));
    await page.setViewportSize({ width, height });
    await AGAIN[0].press(page);
    await expect(lastAnswer(page)).toHaveAttribute("data-status", "streaming");
    const list = messages(page);
    await settle(list);
    await expect(jump(page)).toHaveAttribute("aria-hidden", "false");
    await jump(page).click();
    await expect.poll(() => below(list)).toBeLessThan(2);
    await settle(list);
    await stepUp(page, list, release);
    expect(await below(list)).toBeGreaterThan(48);
  });
}

test("Continue leaves a reopened glass chat where it is", async ({ page }) => {
  const release = await holdAnswerAt(page, "continued");
  await open(page);
  const id = await saveChat(page, ["Earlier question"]);
  await reopen(page, id);
  const field = page.getByTestId("composer-textarea");
  await field.fill(`SLOW: ${LINES}`);
  await field.press("Enter");
  await expect(lastAnswer(page)).toContainText("part 5 ");
  await page.getByRole("button", { name: "Stop generating" }).click();
  await expect(lastAnswer(page)).toHaveAttribute("data-status", "stopped");
  await reopen(page, id);
  await page.getByTestId("continue-turn").click();
  await expect(lastAnswer(page)).toHaveAttribute("data-status", "streaming");
  const list = messages(page);
  await settle(list);
  await stepUp(page, list, release);
});

test("an approved call leaves a reopened glass chat where it is", async ({ page }) => {
  const release = await holdAnswerAt(page, "tool approved");
  await open(page);
  await reopen(page, await saveChat(page, [`TOOL_APPROVE: ${LINES}`]));
  await page.getByTestId("tool-approve").click();
  const list = messages(page);
  await settle(list);
  await stepUp(page, list, release);
});

// The list opens on an answer that is already being written, so nothing about it
// is left to settle.
test("a glass list that arrives during an answer does not follow it", async ({ page }) => {
  const release = await holdAnswerAt(page, "tool approved");
  await open(page);
  const id = await saveChat(page, [`TOOL_APPROVE: ${LINES}`]);
  const arrive = await holdScript(page, "message-list-glass");
  await reopen(page, id);
  await page.getByTestId("tool-approve").click();
  await expect(lastAnswer(page)).toHaveAttribute("data-status", /streaming|submitted/);
  await arrive();
  await expect(page.locator('[data-glass-mount="message-list-glass"]')).toBeAttached();
  const list = messages(page);
  await settle(list);
  const moved = await watch(list);
  await finish(page, release);
  expect(await moved()).toBeLessThanOrEqual(1);
});

test.describe("with touch", () => {
  test.use({ hasTouch: true });

  // Jump hides 2.2 s after the last scroll, and a finger can be on it then.
  test("a press on Jump to latest that outlasts its timer still jumps", async ({
    page,
    browserName,
  }) => {
    test.skip(browserName !== "chromium", "touch events are sent over CDP");
    await open(page);
    await reopen(page, await saveChat(page, ["Earlier question", LINES]));
    await page.setViewportSize({ width: 390, height: 844 });
    const list = messages(page);
    await settle(list);
    await list.evaluate((el) => {
      el.scrollTop -= 600;
    });
    const scrolled = Date.now();
    await expect(jump(page)).toHaveAttribute("aria-hidden", "false");
    const box = (await jump(page).boundingBox())!;
    const session = await page.context().newCDPSession(page);
    const touch = (type: "touchStart" | "touchEnd") =>
      session.send("Input.dispatchTouchEvent", {
        type,
        touchPoints:
          type === "touchEnd" ? [] : [{ x: box.x + box.width / 2, y: box.y + box.height / 2 }],
      });
    await page.waitForTimeout(scrolled + 2000 - Date.now());
    await touch("touchStart");
    // Past the timer, and short of a long press.
    await page.waitForTimeout(350);
    await touch("touchEnd");
    await expect.poll(() => below(list)).toBeLessThan(2);
  });
});
