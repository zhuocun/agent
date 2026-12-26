import { expect, test } from "./coverage-fixture";

import { enableGlass, expectGlassOff } from "./glass-helpers";
import { waitForBootstrap } from "./helpers";

test.describe("glass shared UI", () => {
  test("flag off keeps current controls", async ({ page }) => {
    await page.goto("/");
    await waitForBootstrap(page);
    await expectGlassOff(page);
    await expect(page.locator(".g-btn")).toHaveCount(0);
  });

  test("gallery exposes the shared glass controls", async ({ page }) => {
    await enableGlass(page);
    await page.goto("/glass-gallery");
    await expect(page.getByTestId("glass-gallery")).toBeVisible();
    await expect(page.getByRole("button", { name: "Primary" })).toBeVisible();
    await page.getByRole("radio", { name: "30 Days" }).click();
    await expect(page.getByRole("radio", { name: "30 Days" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    await page.getByRole("switch").click();
    await page.getByRole("button", { name: "Open menu" }).click();
    await expect(page.getByRole("menuitem", { name: "Rename" })).toBeVisible();
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Open dialog" }).click();
    await expect(page.getByRole("heading", { name: "Share Chat" })).toBeVisible();
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Primary" }).focus();
    const outline = await page
      .getByRole("button", { name: "Primary" })
      .evaluate((el) => getComputedStyle(el).outline);
    expect(outline).toContain("3px");

    const field = page.getByRole("textbox", { name: "Email" });
    await field.focus();
    const fieldStyle = await field.evaluate((el) => {
      const style = getComputedStyle(el);
      return {
        outline: style.outlineStyle,
        caret: style.caretColor,
        color: style.color,
      };
    });
    expect(fieldStyle.outline).toBe("none");
    expect(fieldStyle.caret).toBe(fieldStyle.color);

    const disabled = page.getByRole("button", { name: "Disabled", exact: true });
    const disabledStyle = await disabled.evaluate((el) => {
      const style = getComputedStyle(el);
      return {
        opacity: style.opacity,
        pointerEvents: style.pointerEvents,
        color: style.color,
        background: style.backgroundColor,
      };
    });
    expect(disabledStyle.opacity).toBe("1");
    expect(disabledStyle.pointerEvents).toBe("none");
    expect(disabledStyle.color).toBe("rgb(138, 138, 144)");
    expect(disabledStyle.background).not.toBe("rgba(0, 0, 0, 0)");

    const icon = page.getByRole("button", { name: "More disabled" });
    const iconStyle = await icon.evaluate((el) => {
      const style = getComputedStyle(el);
      return {
        opacity: style.opacity,
        background: style.backgroundColor,
        color: style.color,
      };
    });
    expect(iconStyle.opacity).toBe("1");
    expect(iconStyle.background).toBe("rgba(0, 0, 0, 0)");
    expect(iconStyle.color).toBe("rgb(138, 138, 144)");
  });

  test("increase contrast outlines the shared text field", async ({ page }) => {
    await page.emulateMedia({ contrast: "more" });
    await enableGlass(page);
    await page.goto("/glass-gallery");
    await expect(page.locator("html")).toHaveClass(/ic/);
    const field = page.getByRole("textbox", { name: "Email" });
    await field.focus();
    const outline = await field.evaluate((el) => getComputedStyle(el).outline);
    expect(outline).toContain("3px");
  });
});
