// An opening keyboard keeps the end of the last answer above the composer, in
// chat and in phone Compare. iOS shrinks only the visual viewport; Android
// shrinks the page.

import { expect, test, type Page } from "./coverage-fixture";

import { gotoWithGlass, hideNextDevOverlay } from "./glass-helpers";
import { waitForBootstrap } from "./helpers";

type Keyboard = "ios" | "android";

const FULL = 844;
const UP = 500;

async function open(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const state = window as Window & { visibleHeight?: number };
    Object.defineProperty(window.visualViewport!, "height", {
      get: () => state.visibleHeight ?? window.innerHeight,
    });
  });
  await hideNextDevOverlay(page);
  await page.setViewportSize({ width: 390, height: FULL });
  await gotoWithGlass(page);
  await waitForBootstrap(page);
}

async function setVisibleHeight(
  page: Page,
  kind: Keyboard,
  height: number,
): Promise<void> {
  if (kind === "android") {
    await page.setViewportSize({ width: 390, height });
  } else {
    await page.evaluate((value) => {
      (window as Window & { visibleHeight?: number }).visibleHeight = value;
      window.visualViewport!.dispatchEvent(new Event("resize"));
    }, height);
  }
  // The frame follows the keyboard a commit or more behind, and the list sees
  // its new height only when a frame renders.
  await expect
    .poll(() =>
      page
        .getByTestId("app-shell-glass")
        .evaluate((node) => Math.round(node.getBoundingClientRect().height)),
    )
    .toBe(height);
  await page.evaluate(
    () =>
      new Promise<void>((done) =>
        requestAnimationFrame(() => requestAnimationFrame(() => done())),
      ),
  );
}

async function send(page: Page, text: string): Promise<void> {
  const field = page.getByTestId("composer-textarea");
  await field.fill(text);
  await field.press("Enter");
  await field.blur();
}

// The fake answer is short, so a long last question takes it down to the composer.
async function fill(page: Page, answersEach: number): Promise<void> {
  for (let turn = 1; turn <= 3; turn += 1) {
    await send(page, "Tell me more about this. ".repeat(turn === 3 ? 42 : 8));
    await expect(
      page.locator('[data-testid="assistant-message"][data-status="done"]'),
    ).toHaveCount(turn * answersEach, { timeout: 20_000 });
  }
  await page.waitForTimeout(1000);
}

interface Place {
  // From the end of the answer on screen to the composer.
  gap: number;
  top: number;
  // A tap on the answer's last line reaches the composer.
  covered: boolean;
}

async function install(page: Page): Promise<void> {
  await page.evaluate(() => {
    const read = () => {
      const answers = [
        ...document.querySelectorAll<HTMLElement>('[data-testid="assistant-message"]'),
      ].filter((node) => node.getBoundingClientRect().height > 0);
      const answer = answers.at(-1)!;
      let scroller = answer.parentElement!;
      while (!/auto|scroll/.test(getComputedStyle(scroller).overflowY)) {
        scroller = scroller.parentElement!;
      }
      const box = answer.getBoundingClientRect();
      const card = document.querySelector(".g-composer-card")!;
      const hit = document.elementFromPoint(box.left + 24, box.bottom - 6);
      return {
        gap: card.getBoundingClientRect().top - box.bottom,
        top: scroller.scrollTop,
        covered: !!hit?.closest(".g-composer-card"),
        scroller,
      };
    };
    Object.assign(window, { readPlace: read });
  });
}

type Reader = Window & {
  readPlace: () => Place & { scroller: HTMLElement };
  painted?: Place[];
};

function place(page: Page): Promise<Place> {
  return page.evaluate(() => {
    const { gap, top, covered } = (window as unknown as Reader).readPlace();
    return { gap, top, covered };
  });
}

// Leaves the list this far above its end.
async function scrollUp(page: Page, by: number): Promise<void> {
  await page.evaluate((distance) => {
    const { scroller } = (window as unknown as Reader).readPlace();
    scroller.scrollTop = scroller.scrollHeight - scroller.clientHeight - distance;
  }, by);
  await page.waitForTimeout(400);
  // The list did not take the reader back.
  const below = await page.evaluate(() => {
    const { scroller } = (window as unknown as Reader).readPlace();
    return scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight;
  });
  expect(Math.abs(below - by)).toBeLessThanOrEqual(1);
}

// Records what each frame painted.
async function watchFrames(page: Page): Promise<void> {
  await page.evaluate(() => {
    const state = window as unknown as Reader;
    const painted: Place[] = [];
    state.painted = painted;
    const channel = new MessageChannel();
    channel.port1.onmessage = () => {
      const { gap, top, covered } = state.readPlace();
      painted.push({ gap, top, covered });
      requestAnimationFrame(() => channel.port2.postMessage(null));
    };
    requestAnimationFrame(() => channel.port2.postMessage(null));
  });
}

async function keepsTheEnd(page: Page, kind: Keyboard): Promise<void> {
  await install(page);

  // At the end.
  await scrollUp(page, 0);
  const start = await place(page);
  expect(start.covered).toBe(false);
  await watchFrames(page);
  await setVisibleHeight(page, kind, UP);
  const up = await place(page);
  expect(Math.abs(up.gap - start.gap)).toBeLessThanOrEqual(2);
  expect(up.covered).toBe(false);
  const behind = await page.evaluate(
    (gap) =>
      (window as unknown as Reader).painted!.filter((f) => Math.abs(f.gap - gap) > 2)
        .length,
    start.gap,
  );
  expect(behind).toBeLessThanOrEqual(1);
  await setVisibleHeight(page, kind, FULL);
  expect(Math.abs((await place(page)).top - start.top)).toBeLessThanOrEqual(1);

  // 30 px short of it: the same lines stay in view.
  await scrollUp(page, 30);
  const near = await place(page);
  await setVisibleHeight(page, kind, UP);
  expect(Math.abs((await place(page)).gap - near.gap)).toBeLessThanOrEqual(2);
  await setVisibleHeight(page, kind, FULL);
  expect(Math.abs((await place(page)).top - near.top)).toBeLessThanOrEqual(60);

  // Reading further up: the page does not move.
  await scrollUp(page, 300);
  const far = await place(page);
  await setVisibleHeight(page, kind, UP);
  expect((await place(page)).top).toBe(far.top);
  await setVisibleHeight(page, kind, FULL);
  expect((await place(page)).top).toBe(far.top);
}

for (const kind of ["ios", "android"] as const) {
  test(`the ${kind} keyboard keeps the end of a glass chat in view`, async ({
    page,
  }) => {
    test.setTimeout(90_000);
    if (kind === "android") await page.emulateMedia({ reducedMotion: "reduce" });
    await open(page);
    await fill(page, 1);
    await keepsTheEnd(page, kind);
  });
}

// A chat sent here rests on its question. A reopened one follows its end.
test("the keyboard keeps the end of a reopened glass chat in view", async ({
  page,
}) => {
  test.setTimeout(90_000);
  await open(page);
  await fill(page, 1);
  await page.setViewportSize({ width: 1280, height: FULL });
  await page.reload();
  await waitForBootstrap(page);
  await page
    .locator("[data-conversation-id]")
    .first()
    .getByTestId("sidebar-conversation-link")
    .locator("visible=true")
    .click();
  await expect(page.locator('[data-testid="assistant-message"]')).toHaveCount(3);
  await expect(page.locator("[data-markdown-pending]")).toHaveCount(0);
  await page.setViewportSize({ width: 390, height: FULL });
  await page.waitForTimeout(1000);
  await keepsTheEnd(page, "ios");
});

test("the keyboard keeps the end of a phone Compare answer in view", async ({
  page,
}) => {
  test.setTimeout(90_000);
  await open(page);
  await page.getByRole("button", { name: "Chat menu" }).click();
  await page.getByRole("menuitem", { name: "Compare Models" }).click();
  await expect(
    page.locator("[data-glass-mount='compare-view-glass']").first(),
  ).toBeAttached({ timeout: 15_000 });
  await fill(page, 2);
  await keepsTheEnd(page, "ios");
});

test("the keyboard moves a short glass answer only by what it covers", async ({
  page,
}) => {
  await open(page);
  await send(page, "hi");
  await expect(page.getByTestId("assistant-message")).toHaveAttribute(
    "data-status",
    "done",
    { timeout: 20_000 },
  );
  await page.waitForTimeout(1000);
  await install(page);
  const start = await place(page);
  // Blank space below the answer takes all of this keyboard.
  await setVisibleHeight(page, "ios", UP);
  expect((await place(page)).top).toBe(start.top);
  await setVisibleHeight(page, "ios", FULL);
  // A taller one reaches the answer, which ends up 24 px above the composer.
  await setVisibleHeight(page, "ios", 300);
  const up = await place(page);
  expect(up.top).toBeGreaterThan(start.top);
  expect(Math.abs(up.gap - 24)).toBeLessThanOrEqual(2);
  await setVisibleHeight(page, "ios", FULL);
  expect((await place(page)).top).toBe(start.top);
});

test("the keyboard moves a streaming glass answer once", async ({ page }) => {
  await open(page);
  // The answer streams in where the keyboard covers it. The question is short
  // enough that even the finished answer stays clear of the composer in a wider
  // font, so a slow run cannot start from a covered one.
  await send(page, `SLOW: ${"Tell me more about this. ".repeat(12)}`);
  const answer = page.getByTestId("assistant-message");
  await expect(answer).toContainText("part 8 ", { timeout: 15_000 });
  await install(page);
  const start = await place(page);
  expect(start.covered).toBe(false);
  // The keyboard has to reach the answer, or nothing below is tested.
  expect(start.gap).toBeLessThan(FULL - UP);
  await watchFrames(page);
  await setVisibleHeight(page, "ios", UP);
  await expect(answer).toHaveAttribute("data-status", "done", {
    timeout: 20_000,
  });
  await page.waitForTimeout(500);
  const tops = await page.evaluate(() => [
    ...new Set((window as unknown as Reader).painted!.map((f) => f.top)),
  ]);
  expect(tops).toHaveLength(2);
  expect(tops[0]).toBe(start.top);
});

test("the keyboard keeps waiting approval buttons above it", async ({ page }) => {
  await open(page);
  const lines = Array.from({ length: 30 }, (_, line) => `line ${line}`);
  await send(page, `TOOL_APPROVE: book it\n${lines.join("\n")}`);
  const approve = page.getByTestId("tool-approve");
  await expect(approve).toBeVisible({ timeout: 20_000 });
  const above = () =>
    approve.evaluate(
      (button) =>
        document.querySelector(".g-composer-card")!.getBoundingClientRect().top -
        button.getBoundingClientRect().bottom,
    );
  // The list first brings the buttons to rest above the composer.
  await expect.poll(async () => Math.abs((await above()) - 68)).toBeLessThan(2);
  await setVisibleHeight(page, "ios", UP);
  expect(Math.abs((await above()) - 68)).toBeLessThan(2);
});
