import { expect, test } from "./coverage-fixture";

import { enableGlass } from "./glass-helpers";

test.describe("glass sheet pages", () => {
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
