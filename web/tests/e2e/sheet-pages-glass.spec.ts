import { expect, test, type Locator, type Page } from "./coverage-fixture";

import { enableGlass, hideNextDevOverlay } from "./glass-helpers";

async function openGallery(page: Page, width: number): Promise<void> {
  await enableGlass(page);
  await hideNextDevOverlay(page);
  await page.setViewportSize({ width, height: 844 });
  await page.goto("/glass-gallery");
  await expect(page.getByText("Flag on.")).toBeVisible();
}

async function openFact(page: Page, width: number): Promise<void> {
  await openGallery(page, width);
  await page.getByRole("button", { name: "Open paged sheet" }).click();
  await page.getByRole("button", { name: "Memory", exact: true }).click();
  await page.getByTestId("memory-add-button").click();
  await expect(page.getByRole("dialog", { name: "New Fact" })).toBeVisible();
  await settled(page);
}

// A page cannot be typed in or swiped until it has finished sliding in. As a
// slide starts, the page being left is still current and has barely moved, so
// ask for the top page at rest, two frames apart.
async function settled(page: Page): Promise<void> {
  await expect
    .poll(() =>
      page.locator(".g-panes").evaluate(async (host) => {
        const atRest = () => {
          const top = host.lastElementChild as HTMLElement | null;
          return (
            top?.dataset.current === "true" &&
            !top.inert &&
            top.style.transform === "translateX(0%)"
          );
        };
        if (!atRest()) return false;
        await new Promise((done) =>
          requestAnimationFrame(() => requestAnimationFrame(done)),
        );
        return atRest();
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
  const onSheet = await page.evaluate(
    ({ x, y }) =>
      Boolean(
        document
          .elementFromPoint(x, y)
          ?.closest('[data-slot="dialog-content"]'),
      ),
    from,
  );
  expect(onSheet, "the touch starts on the sheet").toBe(true);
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

// A gesture aims at the sheet's box, so both wait for it to finish rising.
async function swipeBack(page: Page): Promise<void> {
  const box = await restingBox(page.getByRole("dialog", { name: "New Fact" }));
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

  test("Escape asks from Back even while Cancel has focus", async ({
    page,
  }) => {
    await openFact(page, 1280);
    await page.getByRole("textbox", { name: "Fact" }).fill("kept");
    const cancel = page.getByRole("button", { name: "Cancel" });
    const keep = page.getByRole("button", { name: "Keep Editing" });
    // Pressing a button with the keyboard is still pressing it.
    await cancel.press("Enter");
    await expectAskedAt(page, "cancel");
    await keep.click();
    await expect(keep).toHaveCount(0);
    await cancel.focus();
    await page.keyboard.press("Escape");
    await expectAskedAt(page, "back");
  });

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

// The box once it has stopped moving for a few frames.
async function restingBox(
  locator: Locator,
): Promise<{ x: number; y: number; width: number; height: number }> {
  let last = "";
  await expect
    .poll(
      async () => {
        const previous = last;
        last = JSON.stringify(await locator.boundingBox());
        return last === previous;
      },
      { intervals: [150] },
    )
    .toBe(true);
  return JSON.parse(last);
}

// A question hangs from a header button, not from the corner of the screen.
// Both are measured at rest: a sheet may still be springing back.
async function expectAskedAt(page: Page, button: string): Promise<void> {
  const anchor = await restingBox(page.locator(`[data-leave="${button}"]`));
  const box = await restingBox(
    page.getByRole("alertdialog", { name: "Discard Changes?" }),
  );
  // Beside the button or over it: the phone plate grows out of the button.
  const slack = 24;
  expect(box.x).toBeLessThanOrEqual(anchor.x + anchor.width + slack);
  expect(box.x + box.width).toBeGreaterThanOrEqual(anchor.x - slack);
  expect(box.y).toBeLessThanOrEqual(anchor.y + anchor.height + slack);
  expect(box.y + box.height).toBeGreaterThanOrEqual(anchor.y - slack);
}

// Records how low the question reaches in any frame, to catch one that opens
// where the dragged sheet was and then jumps.
async function watchQuestion(page: Page): Promise<() => Promise<number>> {
  await page.evaluate(() => {
    const seen = window as unknown as { lowest: number };
    seen.lowest = 0;
    const sample = () => {
      const ask = document.querySelector('[role="alertdialog"]');
      if (ask) {
        seen.lowest = Math.max(seen.lowest, ask.getBoundingClientRect().bottom);
      }
      requestAnimationFrame(sample);
    };
    sample();
  });
  return () =>
    page.evaluate(() => (window as unknown as { lowest: number }).lowest);
}

async function openGuarded(page: Page, width: number): Promise<void> {
  await openGallery(page, width);
  await page.getByRole("button", { name: "Open guarded dialog" }).click();
  await settled(page);
  await page.getByRole("textbox", { name: "Guarded note" }).fill("kept");
}

async function dragDown(page: Page): Promise<void> {
  const box = await restingBox(page.getByRole("dialog").first());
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
            const lowest = await watchQuestion(page);
            await close(page);
            await expect(ask).toBeVisible();
            const button = layout.page === "Deeper" ? "back" : "close";
            await expectAskedAt(page, button);
            if (name === "a drag down") {
              const rest = await restingBox(ask);
              expect(await lowest()).toBeLessThanOrEqual(
                rest.y + rest.height + 24,
              );
            }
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
          await expect.poll(() => historyDepth(page)).toBe(0);
        });
      }
    }
  }
});

// Counts frames where a showing page was scrolled under the title and the fade
// over it was missing.
async function watchFade(page: Page): Promise<() => Promise<number>> {
  await page.evaluate(() => {
    const seen = window as unknown as { bare: number };
    seen.bare = 0;
    // A ResizeObserver runs after the frame's callbacks and scroll events and
    // right before its paint. A later task can see a scroll that the fade has
    // not been told about yet.
    const tick = document.createElement("div");
    tick.style.cssText = "position:fixed;height:1px;visibility:hidden";
    document.body.append(tick);
    new ResizeObserver(() => {
      const dialog = document.querySelector('[data-slot="dialog-content"]');
      const edge = dialog?.querySelector<HTMLElement>(".g-shedge");
      const under = [
        ...(dialog?.querySelectorAll<HTMLElement>(".g-pane") ?? []),
      ].some(
        (pane) => pane.style.visibility !== "hidden" && pane.scrollTop >= 20,
      );
      if (under && Number(edge?.style.opacity) < 0.99) seen.bare += 1;
    }).observe(tick);
    // A new width each frame makes the observer run in that frame.
    let wide = false;
    const resize = () => {
      wide = !wide;
      tick.style.width = wide ? "2px" : "1px";
      requestAnimationFrame(resize);
    };
    resize();
  });
  return () =>
    page.evaluate(() => (window as unknown as { bare: number }).bare);
}

test.describe("glass sheet header", () => {
  for (const motion of ["no-preference", "reduce"] as const) {
    for (const width of [390, 1280]) {
      test(`${width}, ${motion}: the fade follows the scrolled page`, async ({
        page,
      }) => {
        await page.emulateMedia({ reducedMotion: motion });
        await openGallery(page, width);
        await page.getByRole("button", { name: "Open paged sheet" }).click();
        await page.getByRole("button", { name: "Long list" }).click();
        await settled(page);
        const edge = page.locator('[data-slot="dialog-content"] .g-shedge');
        const another = page
          .locator('.g-pane[data-current="true"]')
          .getByRole("button", { name: "Another long list" });
        const back = page.getByRole("button", { name: "Back to Long list" });
        await expect(edge).toHaveCSS("opacity", "0");
        const bare = await watchFade(page);

        // The click scrolls to the foot, then pushes a page. Back shows the
        // foot again, under the title.
        await page
          .locator('.g-pane[data-current="true"]')
          .getByRole("button", { name: "Long title" })
          .click();
        await settled(page);
        await expect(edge).toHaveCSS("opacity", "0");
        await back.click();
        await settled(page);
        await expect(edge).toHaveCSS("opacity", "1");

        // The same again with no change of title.
        await another.click();
        await settled(page);
        await expect(edge).toHaveCSS("opacity", "0");
        await back.click();
        await settled(page);
        await expect(edge).toHaveCSS("opacity", "1");

        if (width === 390) {
          await another.click();
          await settled(page);
          const box = await restingBox(page.getByRole("dialog"));
          const from = { x: box.x + 20, y: box.y + 300 };
          // Too short to go back.
          await touchDrag(page, from, { x: box.x + 60, y: from.y });
          await settled(page);
          await expect(back).toBeVisible();
          await expect(edge).toHaveCSS("opacity", "0");
          await touchDrag(page, from, { x: box.x + box.width - 20, y: from.y });
          await expect(back).toHaveCount(0);
          await settled(page);
          await expect(edge).toHaveCSS("opacity", "1");
        }
        expect(await bare()).toBe(0);
      });
    }
  }

  for (const width of [390, 1280]) {
    test(`${width}: the fade follows a replaced page stack`, async ({ page }) => {
      await openGallery(page, width);
      await page.getByRole("button", { name: "Open keyed sheet" }).click();
      await settled(page);
      await page.getByRole("button", { name: "Next section" }).click();
      await expect(
        page.getByRole("dialog", { name: "Section 2" }),
      ).toBeVisible();
      await settled(page);
      const edge = page.locator('[data-slot="dialog-content"] .g-shedge');
      await expect(edge).toHaveCSS("opacity", "0");
      const box = await restingBox(page.getByRole("dialog"));
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.wheel(0, 400);
      await expect(edge).toHaveCSS("opacity", "1");
    });
  }

  test("a wide title starts at the header's left edge", async ({ page }) => {
    await openGallery(page, 1280);
    await page.getByRole("button", { name: "Open paged sheet" }).click();
    const dialog = page.locator('[data-slot="dialog-content"]');
    const back = dialog.locator('.g-shh [data-leave="back"]');
    // The header pads 20 on the left and 10 on the right, with 6 between.
    const check = async (after: "nothing" | "back") => {
      await settled(page);
      const bar = await restingBox(dialog.locator(".g-shh"));
      const name = await restingBox(dialog.locator(".g-ti"));
      const close = await restingBox(
        dialog.getByRole("button", { name: "Close" }),
      );
      let left = bar.x + 20;
      if (after === "back") {
        const button = await restingBox(back);
        left = button.x + button.width + 6;
      }
      expect(Math.abs(name.x - left)).toBeLessThanOrEqual(1);
      expect(
        Math.abs(close.x + close.width - (bar.x + bar.width - 10)),
      ).toBeLessThanOrEqual(1);
      expect(name.x + name.width).toBeLessThanOrEqual(close.x);
    };

    await check("nothing");
    await page.getByRole("button", { name: "Memory", exact: true }).click();
    // Back, and an action beside Close.
    await expect(page.getByTestId("memory-add-button")).toBeVisible();
    await check("back");
    await back.click();
    await page.getByRole("button", { name: "Long list" }).click();
    await page.getByRole("button", { name: "Long title" }).click();
    await check("back");
  });
});
