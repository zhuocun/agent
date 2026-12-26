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
    await page.getByRole("switch", { name: "Switch" }).click();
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
    const outline = await field.evaluate((el) => {
      const style = getComputedStyle(el);
      return { outline: style.outline, style: style.outlineStyle };
    });
    expect(outline.style).toBe("solid");
    expect(outline.outline).toContain("3px");
  });

  test("dialog traps Tab and returns focus on Escape", async ({ page }) => {
    await enableGlass(page);
    await page.goto("/glass-gallery");
    const trigger = page.getByRole("button", { name: "Open dialog" });
    await trigger.click();
    const dialog = page.getByRole("dialog", { name: "Share Chat" });
    await expect(dialog).toBeVisible();
    await expect
      .poll(async () =>
        dialog.evaluate((node) => node.contains(document.activeElement)),
      )
      .toBe(true);
    for (let step = 0; step < 12; step += 1) {
      await page.keyboard.press("Tab");
      await expect
        .poll(async () =>
          dialog.evaluate((node) => node.contains(document.activeElement)),
        )
        .toBe(true);
    }
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(trigger).toBeFocused();
  });

  test("segment arrows move focus with the selection", async ({ page }) => {
    await enableGlass(page);
    await page.goto("/glass-gallery");
    const seven = page.getByRole("radio", { name: "7 Days" });
    const thirty = page.getByRole("radio", { name: "30 Days" });
    await seven.focus();
    await page.keyboard.press("ArrowRight");
    await expect(thirty).toBeFocused();
    await expect(thirty).toHaveAttribute("aria-checked", "true");
    await expect(seven).toHaveAttribute("aria-checked", "false");
  });

  test("switch exposes an accessible name", async ({ page }) => {
    await enableGlass(page);
    await page.goto("/glass-gallery");
    await expect(page.getByRole("switch", { name: "Switch" })).toBeVisible();
  });

  test("menu opens a submenu", async ({ page }) => {
    await enableGlass(page);
    await page.goto("/glass-gallery");
    await page.getByRole("button", { name: "Open menu" }).click();
    await expect(page.getByRole("menu")).toBeVisible();
    const moveTo = page.getByRole("menuitem", { name: "Move to" });
    await expect(moveTo).toBeVisible();
    await moveTo.click();
    await expect(page.getByRole("menuitem", { name: "Archive" })).toBeVisible();
  });

  test("Escape closes the top overlay when two layers are open", async ({
    page,
  }) => {
    await enableGlass(page);
    await page.goto("/glass-gallery");
    await page.getByRole("button", { name: "Open dialog" }).click();
    const outer = page.getByRole("dialog", { name: "Share Chat" });
    await expect(outer).toBeVisible();
    await expect
      .poll(async () =>
        outer.evaluate((el) => getComputedStyle(el).transform),
      )
      .toMatch(/matrix\(1, 0, 0, 1, 0, 0\)|none/);
    await page.getByRole("button", { name: "Dialog menu" }).click();
    await expect(page.getByRole("menuitem", { name: "Copy Link" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menuitem", { name: "Copy Link" })).toBeHidden();
    await expect(outer).toBeVisible();

    await page.getByRole("button", { name: "Nested dialog" }).click();
    const inner = page.getByRole("dialog", { name: "Stop Sharing?" });
    await expect(inner).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(inner).toBeHidden();
    await expect(outer).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(outer).toBeHidden();
  });

  test("Back closes the open dialog", async ({ page }) => {
    await enableGlass(page);
    await page.goto("/glass-gallery");
    await page.getByRole("button", { name: "Open dialog" }).click();
    const dialog = page.getByRole("dialog", { name: "Share Chat" });
    await expect(dialog).toBeVisible();
    await page.goBack();
    await expect(dialog).toBeHidden();
  });

  test("showClose false hides the visible Close control", async ({ page }) => {
    await enableGlass(page);
    await page.goto("/glass-gallery");
    await page.getByRole("button", { name: "Open locked" }).click();
    const dialog = page.getByRole("dialog", { name: "Keep Editing" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Close" })).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
  });

  test("phone layout keeps 44 px controls and touch type with a mouse", async ({
    page,
  }) => {
    await enableGlass(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/glass-gallery");
    const phone = await page.evaluate(() => {
      const button = document.querySelector(".g-btn");
      const icon = document.querySelector(".g-ibtn");
      const row = document.querySelector(".g-row");
      const buttonStyle = button ? getComputedStyle(button) : null;
      const iconStyle = icon ? getComputedStyle(icon) : null;
      const rowStyle = row ? getComputedStyle(row) : null;
      return {
        buttonMin: buttonStyle?.minHeight,
        icon: iconStyle ? `${iconStyle.width} ${iconStyle.height}` : null,
        rowType: rowStyle ? `${rowStyle.fontSize}/${rowStyle.lineHeight}` : null,
      };
    });
    expect(phone.buttonMin).toBe("50px");
    expect(phone.icon).toBe("44px 44px");
    expect(phone.rowType).toBe("17px/22px");

    await page.setViewportSize({ width: 1280, height: 800 });
    const mouse = await page.evaluate(() => {
      const button = document.querySelector(".g-btn");
      const icon = document.querySelector(".g-ibtn");
      const row = document.querySelector(".g-row");
      const buttonStyle = button ? getComputedStyle(button) : null;
      const iconStyle = icon ? getComputedStyle(icon) : null;
      const rowStyle = row ? getComputedStyle(row) : null;
      return {
        buttonMin: buttonStyle?.minHeight,
        icon: iconStyle ? `${iconStyle.width} ${iconStyle.height}` : null,
        rowType: rowStyle ? `${rowStyle.fontSize}/${rowStyle.lineHeight}` : null,
      };
    });
    expect(mouse.buttonMin).toBe("38px");
    expect(mouse.icon).toBe("36px 36px");
    expect(mouse.rowType).toBe("15px/22px");

    await page.getByRole("button", { name: "Open menu" }).click();
    const item = page.getByRole("menuitem", { name: "Rename" });
    await expect(item).toBeVisible();
    const menuRow = await item.evaluate((el) => {
      const style = getComputedStyle(el);
      return { minHeight: style.minHeight, padding: style.padding };
    });
    expect(menuRow.minHeight).toBe("32px");
    expect(menuRow.padding).toBe("5px 11px");
    await page.keyboard.press("Escape");
  });

  test("phone sheet sits 8 px in with thick glass", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await enableGlass(page);
    await page.goto("/glass-gallery");
    await page.getByRole("button", { name: "Open sheet" }).click();
    const sheet = page.locator(".g-sheet");
    await expect(sheet).toBeVisible();
    await expect
      .poll(async () =>
        sheet.evaluate((el) => getComputedStyle(el).transform),
      )
      .toMatch(/matrix\(1, 0, 0, 1, 0, 0\)|none/);
    const box = await sheet.evaluate((el) => {
      const style = getComputedStyle(el);
      const rect = el.getBoundingClientRect();
      return {
        left: rect.left,
        right: window.innerWidth - rect.right,
        bottom: window.innerHeight - rect.bottom,
        radius: style.borderTopLeftRadius,
        background: style.backgroundColor,
      };
    });
    expect(box.left).toBeGreaterThanOrEqual(7);
    expect(box.left).toBeLessThanOrEqual(9);
    expect(box.right).toBeGreaterThanOrEqual(7);
    expect(box.bottom).toBeGreaterThanOrEqual(7);
    expect(box.radius).toBe("36px");
    expect(box.background).toBe("rgba(0, 0, 0, 0)");
    const close = sheet.getByRole("button", { name: "Close" });
    const closeBox = await close.evaluate((el) => {
      const style = getComputedStyle(el);
      return {
        width: style.width,
        height: style.height,
        background: style.backgroundColor,
      };
    });
    expect(closeBox.width).toBe("44px");
    expect(closeBox.height).toBe("44px");
    expect(closeBox.background).not.toBe("rgba(0, 0, 0, 0)");
  });

  test("phone sheet swipe dismisses", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await enableGlass(page);
    await page.goto("/glass-gallery");
    await page.getByRole("button", { name: "Open sheet" }).click();
    const sheet = page.locator(".g-sheet");
    await expect(sheet).toBeVisible();
    const handle = sheet.locator(".g-grab");
    const box = await handle.boundingBox();
    expect(box).not.toBeNull();
    if (!box) return;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2, box.y + 220, { steps: 8 });
    await page.mouse.up();
    await expect(sheet).toBeHidden();
  });
});
