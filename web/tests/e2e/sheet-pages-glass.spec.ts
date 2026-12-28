import { expect, test, type Page } from "./coverage-fixture";

import { enableGlass } from "./glass-helpers";

async function openFact(page: Page, width: number): Promise<void> {
  await enableGlass(page);
  await page.setViewportSize({ width, height: 844 });
  await page.goto("/glass-gallery");
  await expect(page.getByText("Flag on.")).toBeVisible();
  await page.getByRole("button", { name: "Open paged sheet" }).click();
  await page.getByRole("button", { name: "Memory", exact: true }).click();
  await page.getByTestId("memory-add-button").click();
  await expect(page.getByRole("dialog", { name: "New Fact" })).toBeVisible();
  await settled(page);
}

// A page cannot be typed in or swiped until it has finished sliding in.
async function settled(page: Page): Promise<void> {
  await expect
    .poll(() =>
      page
        .locator('.g-pane[data-current="true"]')
        .evaluate((pane) => {
          const box = pane.getBoundingClientRect();
          const host = pane.parentElement!.getBoundingClientRect();
          return !(pane as HTMLElement).inert && Math.abs(box.x - host.x) < 0.5;
        }),
    )
    .toBe(true);
}

// A mouse drag also ends in a click, which a finger does not send.
async function touchDrag(
  page: Page,
  from: { x: number; y: number },
  to: { x: number; y: number },
): Promise<void> {
  const session = await page.context().newCDPSession(page);
  await session.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [from],
  });
  for (let step = 1; step <= 8; step += 1) {
    await session.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [
        {
          x: from.x + ((to.x - from.x) * step) / 8,
          y: from.y + ((to.y - from.y) * step) / 8,
        },
      ],
    });
    await page.waitForTimeout(16);
  }
  await session.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  await session.detach();
}

async function swipeBack(page: Page): Promise<void> {
  const box = await page.getByRole("dialog", { name: "New Fact" }).boundingBox();
  if (!box) throw new Error("missing sheet");
  const y = box.y + 180;
  await touchDrag(page, { x: box.x + 20, y }, { x: box.x + box.width - 20, y });
}

type Way = (page: Page) => Promise<unknown>;

const headerBack: Way = (page) =>
  page.getByRole("button", { name: "Back to Memory" }).click();
const escape: Way = (page) => page.keyboard.press("Escape");
const browserBack: Way = (page) => page.goBack();
const footerCancel: Way = (page) =>
  page.getByRole("button", { name: "Cancel" }).click();

const LAYOUTS: { name: string; width: number; ways: [string, Way][] }[] = [
  {
    name: "phone",
    width: 390,
    ways: [
      ["header Back", headerBack],
      ["Escape", escape],
      ["a side swipe", swipeBack],
      ["the browser's Back", browserBack],
    ],
  },
  {
    name: "wide",
    width: 1280,
    ways: [
      ["header Back", headerBack],
      ["Cancel", footerCancel],
      ["Escape", escape],
      ["the browser's Back", browserBack],
    ],
  },
];

test.describe("glass sheet pages", () => {
  for (const layout of LAYOUTS) {
    for (const [name, leave] of layout.ways) {
      test(`${layout.name}: ${name} asks before leaving a changed page`, async ({
        page,
      }) => {
        await openFact(page, layout.width);
        const fact = page.getByRole("textbox", { name: "Fact" });
        await fact.fill("kept");
        const ask = page.getByRole("alertdialog", { name: "Discard Changes?" });

        // Twice, so staying leaves the same way out guarded.
        for (let round = 0; round < 2; round += 1) {
          await leave(page);
          await expect(ask).toBeVisible();
          if (name === "Cancel") await expectAskedAt(page, "cancel");
          else await expectAskedAt(page, "back");
          await page.getByRole("button", { name: "Keep Editing" }).click();
          await expect(ask).toHaveCount(0);
          await expect(
            page.getByRole("dialog", { name: "New Fact" }),
          ).toBeVisible();
          await expect(fact).toHaveValue("kept");
        }

        await leave(page);
        await page.getByRole("button", { name: "Discard Changes" }).click();
        await expect(
          page.getByRole("dialog", { name: "Memory" }),
        ).toBeVisible();
        await expect(fact).toHaveCount(0);

        // The history entry is still in step: one more Back, one more page.
        await page.goBack();
        await expect(
          page.getByRole("dialog", { name: "Settings" }),
        ).toBeVisible();
      });

      test(`${layout.name}: ${name} leaves an unchanged page at once`, async ({
        page,
      }) => {
        await openFact(page, layout.width);
        await leave(page);
        await expect(
          page.getByRole("dialog", { name: "Memory" }),
        ).toBeVisible();
        await expect(page.getByRole("alertdialog")).toHaveCount(0);
      });
    }
  }

  test("Back while the question is open asks once and stays", async ({
    page,
  }) => {
    await openFact(page, 390);
    const fact = page.getByRole("textbox", { name: "Fact" });
    await fact.fill("kept");
    const ask = page.getByRole("alertdialog", { name: "Discard Changes?" });
    await page.goBack();
    await expect(ask).toBeVisible();
    await expect.poll(() => historyDepth(page)).toBeGreaterThan(1);
    const depth = await historyDepth(page);
    // One press at a time, as a reader does: the entry is put back between.
    for (let press = 0; press < 2; press += 1) {
      await page.goBack();
      await expect.poll(() => historyDepth(page)).toBe(depth);
      await expect(ask).toHaveCount(1);
      await expect(page.getByRole("dialog", { name: "New Fact" })).toBeVisible();
    }
    await page.getByRole("button", { name: "Keep Editing" }).click();
    await expect(ask).toHaveCount(0);
    await expect(fact).toHaveValue("kept");

    await page.goBack();
    await page.getByRole("button", { name: "Discard Changes" }).click();
    await expect(page.getByRole("dialog", { name: "Memory" })).toBeVisible();
    await page.goBack();
    await expect(page.getByRole("dialog", { name: "Settings" })).toBeVisible();
  });

  test("a page keeps its header action and Save current", async ({ page }) => {
    await openFact(page, 390);
    const save = page.getByTestId("memory-edit-save");
    await expect(save).toBeDisabled();
    await page.getByRole("textbox", { name: "Fact" }).fill("a fact");
    await expect(save).toBeEnabled();
    await expect(page.getByTestId("memory-edit-cancel")).toHaveCount(1);
    await save.click();
    const add = page.getByTestId("memory-add-button");
    await expect(add).toHaveAccessibleName("Add a fact");
    await page.getByRole("switch", { name: "Use Memory" }).click();
    await expect(add).toHaveCount(0);
  });

  test("wide layouts put Cancel and Save at the bottom right", async ({
    page,
  }) => {
    await openFact(page, 1280);
    const sheet = await page.getByRole("dialog").first().boundingBox();
    const save = await page.getByTestId("memory-edit-save").boundingBox();
    const cancel = await page.getByTestId("memory-edit-cancel").boundingBox();
    expect(sheet && save && cancel).toBeTruthy();
    expect(cancel!.x).toBeLessThan(save!.x);
    expect(sheet!.x + sheet!.width - (save!.x + save!.width)).toBeLessThan(28);
    expect(sheet!.y + sheet!.height - (save!.y + save!.height)).toBeLessThan(28);
  });
  test("the sheet header follows a root title change and keeps the page", async ({
    page,
  }) => {
    await enableGlass(page);
    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto("/glass-gallery");
      await expect(page.getByText("Flag on.")).toBeVisible();
      await page.getByRole("button", { name: "Open paged sheet" }).click();
      const note = page.getByRole("textbox", { name: "Sheet note" });
      await note.fill("kept");
      await page.getByRole("button", { name: "Rename sheet" }).click();
      await expect(page.getByRole("dialog", { name: "Account" })).toBeVisible();
      await expect(note).toHaveValue("kept");
      await page.getByRole("button", { name: "Usage" }).click();
      await expect(page.getByRole("dialog", { name: "Usage" })).toBeVisible();
      await page.getByRole("button", { name: "Back to Account" }).click();
      await expect(page.getByRole("dialog", { name: "Account" })).toBeVisible();
      await expect(note).toHaveValue("kept");
    }
  });
});

// toBeVisible passes on a faded or off-screen dialog, so measure both.
async function expectShown(page: Page, name: string): Promise<void> {
  const dialog = page.getByRole("dialog", { name });
  // Long enough for a close that should not have started to show.
  await page.waitForTimeout(700);
  const seen = await dialog.evaluate((node) => {
    const box = node.getBoundingClientRect();
    return {
      opacity: Number(getComputedStyle(node).opacity),
      top: box.top,
      below: box.bottom - window.innerHeight,
      height: box.height,
    };
  });
  expect(seen.opacity).toBe(1);
  expect(seen.top).toBeGreaterThanOrEqual(0);
  expect(seen.below).toBeLessThanOrEqual(1);
  expect(seen.height).toBeGreaterThan(150);
}

// How many overlay entries the current history entry records.
async function historyDepth(page: Page): Promise<number> {
  return page.evaluate(
    () =>
      (window.history.state?.oluneOverlays as string[] | undefined)?.length ?? 0,
  );
}

async function scrim(page: Page): Promise<string> {
  return page.locator(".g-scrim").evaluate((node) => {
    const style = getComputedStyle(node);
    return `${style.pointerEvents} ${Number(style.opacity).toFixed(2)}`;
  });
}

// A question hangs from a header button, not from the corner of the screen.
async function expectAskedAt(page: Page, button: string): Promise<void> {
  const ask = page.getByRole("alertdialog", { name: "Discard Changes?" });
  const anchor = await page.locator(`[data-leave="${button}"]`).boundingBox();
  if (!anchor) throw new Error(`missing ${button} button`);
  // Beside the button or over it: the phone plate grows out of the button.
  const slack = 24;
  await expect
    .poll(async () => {
      const box = await ask.boundingBox();
      if (!box) return false;
      return (
        box.x <= anchor.x + anchor.width + slack &&
        box.x + box.width >= anchor.x - slack &&
        box.y <= anchor.y + anchor.height + slack &&
        box.y + box.height >= anchor.y - slack
      );
    })
    .toBe(true);
}

async function openGuarded(page: Page, width: number): Promise<void> {
  await enableGlass(page);
  await page.setViewportSize({ width, height: 844 });
  await page.goto("/glass-gallery");
  await expect(page.getByText("Flag on.")).toBeVisible();
  await page.getByRole("button", { name: "Open guarded dialog" }).click();
  await settled(page);
  await page.getByRole("textbox", { name: "Guarded note" }).fill("kept");
}

async function dragDown(page: Page): Promise<void> {
  const box = await page.getByRole("dialog").first().boundingBox();
  if (!box) throw new Error("missing sheet");
  const x = box.x + box.width / 2;
  // The title, which a pushed page leaves without a Close button.
  await touchDrag(page, { x, y: box.y + 40 }, { x, y: 840 });
}

const closeButton: Way = (page) =>
  page.getByRole("button", { name: "Close", exact: true }).click();
const outsideClick: Way = (page) => page.mouse.click(5, 5);

const CLOSES: { width: number; page: string; ways: [string, Way][] }[] = [
  {
    width: 390,
    page: "Guarded",
    ways: [
      ["the Close button", closeButton],
      ["Escape", escape],
      ["a click outside", outsideClick],
      ["a drag down", dragDown],
      ["the browser's Back", browserBack],
    ],
  },
  {
    width: 390,
    page: "Deeper",
    ways: [
      ["a click outside", outsideClick],
      ["a drag down", dragDown],
    ],
  },
  {
    width: 1280,
    page: "Guarded",
    ways: [
      ["the Close button", closeButton],
      ["Escape", escape],
      ["a click outside", outsideClick],
      ["the browser's Back", browserBack],
    ],
  },
];

test.describe("glass dialog refusing to close", () => {
  for (const motion of ["no-preference", "reduce"] as const) {
    for (const layout of CLOSES) {
      for (const [name, close] of layout.ways) {
        test(`${layout.width} ${layout.page}, ${motion}: ${name} can be refused`, async ({
          page,
        }) => {
          await page.emulateMedia({ reducedMotion: motion });
          await openGuarded(page, layout.width);
          if (layout.page === "Deeper") {
            await page.getByRole("button", { name: "Go deeper" }).click();
            await settled(page);
          }
          const ask = page.getByRole("alertdialog", {
            name: "Discard Changes?",
          });

          const depth = await historyDepth(page);
          // The backdrop may still be fading in, so it may only get darker.
          const [events, opacity] = (await scrim(page)).split(" ");
          expect(events).toBe("auto");
          // Twice, so a refusal leaves the next close guarded.
          for (let round = 0; round < 2; round += 1) {
            await close(page);
            await expect(ask).toBeVisible();
            await expectAskedAt(
              page,
              layout.page === "Deeper" ? "back" : "close",
            );
            await page.getByRole("button", { name: "Keep Editing" }).click();
            await expect(ask).toHaveCount(0);
            await expectShown(page, layout.page);
            expect(await historyDepth(page)).toBe(depth);
            await expect
              .poll(async () => {
                const [now, shade] = (await scrim(page)).split(" ");
                return now === events && Number(shade) >= Number(opacity);
              })
              .toBe(true);
            await expect
              .poll(() =>
                page.evaluate(() =>
                  Boolean(
                    document.activeElement?.closest(
                      '[data-slot="dialog-content"]',
                    ),
                  ),
                ),
              )
              .toBe(true);
          }
          await expect(
            page.locator('[aria-label="Guarded note"]'),
          ).toHaveValue("kept");

          await close(page);
          await page.getByRole("button", { name: "Discard Changes" }).click();
          await expect(page.getByRole("dialog")).toHaveCount(0);
          // Closing from a pushed page leaves one spent entry behind, with or
          // without a guard. The shared history hook owns that.
          if (layout.page === "Guarded") {
            await expect.poll(() => historyDepth(page)).toBe(0);
          }
        });
      }
    }
  }
});
