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
}

async function swipeBack(page: Page): Promise<void> {
  const box = await page.getByRole("dialog", { name: "New Fact" }).boundingBox();
  if (!box) throw new Error("missing sheet");
  const y = box.y + box.height - 30;
  await page.mouse.move(box.x + 20, y);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width - 20, y, { steps: 8 });
  await page.mouse.up();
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
    await page.goBack();
    await page.goBack();
    await expect(ask).toHaveCount(1);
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
