import type { Page } from "@playwright/test";

import { expect, test } from "./coverage-fixture";

import { enableGlass, expectGlassOff } from "./glass-helpers";
import { BE_URL, createAccount, waitForBootstrap } from "./helpers";

// The scale of the overlay `selector` finds, as each frame painted it.
async function recordScales(page: Page, selector: string): Promise<void> {
  await page.evaluate((selector) => {
    const scales: number[] = [];
    Object.assign(window, { paintedScales: scales });
    // A ResizeObserver runs after every animation frame callback and before
    // the paint, so it reads what the frame shows however slow the machine is.
    const probe = document.createElement("div");
    probe.style.cssText = "position:fixed;visibility:hidden;width:1px;height:1px";
    document.body.append(probe);
    new ResizeObserver(() => {
      const node = document.querySelector(selector);
      if (!node) return;
      const { transform } = getComputedStyle(node);
      scales.push(transform === "none" ? 1 : new DOMMatrix(transform).a);
    }).observe(probe);
    const tick = () => {
      probe.style.width = probe.style.width === "1px" ? "2px" : "1px";
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }, selector);
}

async function expectGrows(page: Page): Promise<void> {
  const scales = () =>
    page.evaluate(
      () => (window as unknown as { paintedScales: number[] }).paintedScales,
    );
  await expect.poll(async () => (await scales()).at(-1)).toBe(1);
  expect((await scales())[0]).toBeLessThan(1);
}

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
    await expect(page.getByText("Flag on.")).toBeVisible();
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
    await expect(page.getByText("Flag on.")).toBeVisible();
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
    await expect(page.getByText("Flag on.")).toBeVisible();
    const trigger = page.getByRole("button", { name: "Open dialog" });
    await trigger.click();
    const dialog = page.getByRole("dialog", { name: "Share Chat" });
    await expect(dialog).toBeVisible();
    expect(
      await dialog.evaluate((node) => node.contains(document.activeElement)),
    ).toBe(true);
    for (let step = 0; step < 12; step += 1) {
      await page.keyboard.press("Tab");
      const inside = await dialog.evaluate((node) =>
        node.contains(document.activeElement),
      );
      expect(inside).toBe(true);
    }
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(trigger).toBeFocused();
  });

  test("segment arrows move focus with the selection", async ({ page }) => {
    await enableGlass(page);
    await page.goto("/glass-gallery");
    await expect(page.getByText("Flag on.")).toBeVisible();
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
    await expect(page.getByText("Flag on.")).toBeVisible();
    await expect(page.getByRole("switch", { name: "Switch" })).toBeVisible();
  });

  test("menu opens a submenu", async ({ page }) => {
    await enableGlass(page);
    await page.goto("/glass-gallery");
    await expect(page.getByText("Flag on.")).toBeVisible();
    await expect(page.getByTestId("glass-gallery")).toBeVisible();
    await page.getByRole("button", { name: "Open menu" }).click();
    await expect(page.getByRole("menu")).toBeVisible();
    const moveTo = page.getByRole("menuitem", { name: "Move to" });
    await expect(moveTo).toBeVisible();
    // Click a settled menu. While it grows in, Playwright retries an unstable
    // item and scrolls this long page to do it. The menu then flips away from
    // the pointer before the submenu's hover delay has passed.
    await expect
      .poll(() =>
        page.getByRole("menu").evaluate((el) => getComputedStyle(el).transform),
      )
      .toBe("matrix(1, 0, 0, 1, 0, 0)");
    await moveTo.click();
    await expect(page.getByRole("menuitem", { name: "Archive" })).toBeVisible();
  });

  test("Escape closes the top overlay when two layers are open", async ({
    page,
  }) => {
    await enableGlass(page);
    await page.goto("/glass-gallery");
    await expect(page.getByText("Flag on.")).toBeVisible();
    await expect(page.getByTestId("glass-gallery")).toBeVisible();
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
    await expect(page.getByText("Flag on.")).toBeVisible();
    await page.getByRole("button", { name: "Open dialog" }).click();
    const dialog = page.getByRole("dialog", { name: "Share Chat" });
    await expect(dialog).toBeVisible();
    await page.goBack();
    await expect(dialog).toBeHidden();
  });

  test("showClose false hides the visible Close control", async ({ page }) => {
    await enableGlass(page);
    await page.goto("/glass-gallery");
    await expect(page.getByText("Flag on.")).toBeVisible();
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
    await expect(page.getByText("Flag on.")).toBeVisible();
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
    await expect(page.getByTestId("layout-probe")).toContainText("wide mouse");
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
    await expect(page.getByText("Flag on.")).toBeVisible();
    await page.getByRole("button", { name: "Open sheet", exact: true }).click();
    const sheet = page.locator(".g-sheet");
    await expect(sheet).toBeVisible();
    await expect
      .poll(async () =>
        sheet.evaluate(
          (el) => window.innerHeight - el.getBoundingClientRect().bottom,
        ),
      )
      .toBeGreaterThanOrEqual(7);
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
    await expect(page.getByText("Flag on.")).toBeVisible();
    await page.getByRole("button", { name: "Open sheet", exact: true }).click();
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

  test("reduce motion unmounts the dialog and sheet", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await enableGlass(page);
    await page.goto("/glass-gallery");
    await expect(page.getByText("Flag on.")).toBeVisible();
    await page.getByRole("button", { name: "Open dialog" }).click();
    const dialog = page.getByRole("dialog", { name: "Share Chat" });
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(page.locator(".g-scrim")).toHaveCount(0);
    await page.getByRole("button", { name: "Open dialog" }).click();
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);

    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole("button", { name: "Open sheet", exact: true }).click();
    const sheet = page.locator(".g-sheet");
    await expect(sheet).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(sheet).toHaveCount(0);
    await page.getByRole("button", { name: "Open sheet", exact: true }).click();
    await expect(sheet).toBeVisible();
  });

  test("menu exposes checkbox and radio items", async ({ page }) => {
    await enableGlass(page);
    await page.goto("/glass-gallery");
    await expect(page.getByText("Flag on.")).toBeVisible();
    await expect(page.getByTestId("glass-gallery")).toBeVisible();
    await page.getByRole("button", { name: "Open choice menu" }).click();
    await expect(page.getByRole("menu")).toBeVisible();
    await expect(
      page.getByRole("menuitemcheckbox", { name: "Search" }),
    ).toHaveAttribute("aria-checked", "true");
    await expect(
      page.getByRole("menuitemradio", { name: "Light" }),
    ).toHaveAttribute("aria-checked", "true");
    const search = page.getByRole("menuitemcheckbox", { name: "Search" });
    const attach = page.getByRole("menuitem", { name: "Attach File" });
    const searchX = await search.locator(".g-mm").evaluate((el) => {
      return el.getBoundingClientRect().left;
    });
    const attachX = await attach.locator(".g-mm").evaluate((el) => {
      return el.getBoundingClientRect().left;
    });
    expect(Math.abs(searchX - attachX)).toBeLessThan(1);
    const check = await search.locator(".g-ck1").evaluate((el) => {
      return el.getBoundingClientRect().width;
    });
    expect(check).toBeGreaterThan(17);
    expect(check).toBeLessThan(19);
    await page.getByRole("menuitemradio", { name: "Dark" }).click();
    await expect(page.getByRole("menu")).toHaveCount(0);
    await page.getByRole("button", { name: "Open choice menu" }).click();
    await expect(page.getByRole("menu")).toBeVisible();
    await expect(
      page.getByRole("menuitemradio", { name: "Dark" }),
    ).toHaveAttribute("aria-checked", "true");
  });

  test("right click opens a context menu", async ({ page }) => {
    await enableGlass(page);
    await page.goto("/glass-gallery");
    await expect(page.getByText("Flag on.")).toBeVisible();
    await expect(page.getByTestId("glass-gallery")).toBeVisible();
    await page
      .locator('[data-slot="context-menu-trigger"]')
      .first()
      .click({ button: "right" });
    await expect(page.getByRole("menuitem", { name: "Pin" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menuitem", { name: "Pin" })).toBeHidden();
  });

  test("long sheet and menu stay inside the window", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await enableGlass(page);
    await page.goto("/glass-gallery");
    await expect(page.getByText("Flag on.")).toBeVisible();
    await page.getByRole("button", { name: "Open long sheet" }).click();
    const sheet = page.locator(".g-sheet");
    await expect(sheet).toBeVisible();
    const sheetBox = await sheet.evaluate((el) => {
      const pane = el.querySelector(".g-pane");
      return {
        height: el.getBoundingClientRect().height,
        paneScroll: pane instanceof HTMLElement ? pane.scrollHeight : 0,
        paneClient: pane instanceof HTMLElement ? pane.clientHeight : 0,
      };
    });
    expect(sheetBox.height).toBeLessThanOrEqual(844 * 0.62 + 2);
    expect(sheetBox.paneScroll).toBeGreaterThan(sheetBox.paneClient);
    await page.keyboard.press("Escape");

    await page.getByRole("button", { name: "Open long menu" }).click();
    const menu = page.locator(".g-menu-popup");
    await expect(menu).toBeVisible();
    const menuBox = await menu.evaluate((el) => ({
      height: el.getBoundingClientRect().height,
      max: window.innerHeight - 24,
    }));
    expect(menuBox.height).toBeLessThanOrEqual(menuBox.max + 1);
    await page.keyboard.press("Escape");
  });

  test("wide long menu stays inside the window", async ({ page }) => {
    await enableGlass(page);
    await page.goto("/glass-gallery");
    await expect(page.getByText("Flag on.")).toBeVisible();
    for (const size of [
      { width: 768, height: 1024 },
      { width: 1280, height: 800 },
    ]) {
      await page.setViewportSize(size);
      await page.getByRole("button", { name: "Open long menu" }).click();
      const menu = page.locator(".g-menu-popup");
      await expect(menu).toBeVisible();
      await waitMenuSettled(page);
      const drawn = await menu.evaluate((el) => {
        const glass = el.getBoundingClientRect();
        const body = el.querySelector(".lg-body");
        const rows = body instanceof HTMLElement ? body.getBoundingClientRect() : glass;
        return {
          top: glass.top,
          bottom: glass.bottom,
          left: glass.left,
          right: glass.right,
          height: glass.height,
          rowsTop: rows.top,
          rowsBottom: rows.bottom,
          onScreen:
            glass.top >= 0 &&
            glass.left >= 0 &&
            glass.bottom <= window.innerHeight + 1 &&
            glass.right <= window.innerWidth + 1,
        };
      });
      expect(drawn.onScreen, JSON.stringify(drawn)).toBe(true);
      expect(drawn.rowsTop).toBeGreaterThanOrEqual(drawn.top - 1);
      expect(drawn.rowsBottom).toBeLessThanOrEqual(drawn.bottom + 1);
      expect(drawn.height).toBeLessThanOrEqual(size.height - 24 + 1);
      await page.keyboard.press("Escape");
      await waitOverlayGone(page);
    }
  });

  test("sheet grabber expands and card uses glass fill", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await enableGlass(page);
    await page.goto("/glass-gallery");
    await expect(page.getByText("Flag on.")).toBeVisible();
    await page.getByRole("button", { name: "Open sheet card" }).click();
    const sheet = page.locator(".g-sheet");
    await expect(sheet).toBeVisible();
    const card = await sheet.locator(".g-card").evaluate((el) => {
      return getComputedStyle(el).backgroundColor;
    });
    expect(card).toBe("rgba(255, 255, 255, 0.55)");
    await sheet.getByRole("button", { name: "Expand sheet" }).click();
    await expect(
      sheet.getByRole("button", { name: "Make sheet smaller" }),
    ).toBeVisible();
    await expect
      .poll(async () => sheet.evaluate((el) => el.getBoundingClientRect().left))
      .toBeLessThan(2);
  });

  test("fast grabber flick expands the sheet", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await enableGlass(page);
    await page.goto("/glass-gallery");
    await expect(page.getByText("Flag on.")).toBeVisible();
    await page.getByRole("button", { name: "Open sheet card" }).click();
    const sheet = page.locator(".g-sheet");
    await expect(sheet).toBeVisible();
    await expect
      .poll(async () => sheet.evaluate((el) => el.getBoundingClientRect().top))
      .toBeGreaterThan(200);
    const grab = sheet.getByRole("button", { name: "Expand sheet" });
    const box = await grab.boundingBox();
    expect(box).not.toBeNull();
    if (!box) return;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2, box.y - 220, { steps: 2 });
    await page.mouse.up();
    await expect(
      sheet.getByRole("button", { name: "Make sheet smaller" }),
    ).toBeVisible();
    await expect
      .poll(async () => sheet.evaluate((el) => el.getBoundingClientRect().top))
      .toBeLessThan(20);
  });

  test("header drag down from large settles at medium", async ({
    page,
    browserName,
  }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 390, height: 844 });
    await enableGlass(page);
    await page.goto("/glass-gallery");
    await expect(page.getByText("Flag on.")).toBeVisible();

    const modes: Array<"mouse" | "touch"> = ["mouse"];
    if (browserName === "chromium") modes.push("touch");

    for (const mode of modes) {
      for (let attempt = 0; attempt < 8; attempt += 1) {
        await page.getByRole("button", { name: "Open sheet", exact: true }).click();
        const sheet = page.locator(".g-sheet");
        await expect(sheet).toBeVisible();
        await waitSheetSettled(page);
        const rest = await sheetTop(page);
        expect(rest).toBeGreaterThan(500);

        await sheet.getByRole("button", { name: "Expand sheet" }).click();
        await waitSheetSettled(page);
        expect(await sheetTop(page)).toBeLessThan(40);

        const header = await sheet.locator(".g-shh").boundingBox();
        expect(header).toBeTruthy();
        if (!header) return;
        await dragBy(
          page,
          header.x + header.width - 48,
          header.y + 36,
          420,
          mode === "touch",
        );
        await expect(sheet).toBeVisible();
        await waitSheetSettled(page);
        expect(await sheetTop(page)).toBeGreaterThan(rest - 20);
        expect(await sheet.locator(".g-grab").getAttribute("aria-label")).toBe(
          "Expand sheet",
        );
        await page.keyboard.press("Escape");
        await expect(sheet).toBeHidden();
      }
    }
  });

  test("caller actionsRef closes dialog, menu, and popover", async ({
    page,
  }) => {
    await enableGlass(page);
    await page.goto("/glass-gallery");
    await expect(page.getByText("Flag on.")).toBeVisible();

    await page.getByRole("button", { name: "Open dialog" }).click();
    await expect(page.getByRole("dialog", { name: "Share Chat" })).toBeVisible();
    await page
      .locator("button", { hasText: "Close dialog actions" })
      .evaluate((el: HTMLButtonElement) => el.click());
    await expect(page.getByRole("dialog", { name: "Share Chat" })).toBeHidden();

    await page.getByRole("button", { name: "Open menu", exact: true }).click();
    await expect(page.getByRole("menuitem", { name: "Rename" })).toBeVisible();
    await page
      .locator("button", { hasText: "Close menu actions" })
      .evaluate((el: HTMLButtonElement) => el.click());
    await expect(page.getByRole("menuitem", { name: "Rename" })).toBeHidden();

    await page.getByRole("button", { name: "Open popover" }).click();
    await expect(page.getByText("Model picker", { exact: true })).toBeVisible();
    await page
      .locator("button", { hasText: "Close popover actions" })
      .evaluate((el: HTMLButtonElement) => el.click());
    await expect(page.getByText("Model picker", { exact: true })).toBeHidden();
  });

  test("phone model picker opens as a sheet", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await enableGlass(page);
    await page.goto("/glass-gallery");
    await expect(page.getByText("Flag on.")).toBeVisible();
    await page.getByRole("button", { name: "Open model picker" }).click();
    await expect(page.locator(".g-sheet")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Models" })).toBeVisible();
  });

  test("forced colours and increase contrast mark the menu row", async ({
    page,
  }) => {
    await page.emulateMedia({ forcedColors: "active" });
    await enableGlass(page);
    await page.goto("/glass-gallery");
    await expect(page.getByText("Flag on.")).toBeVisible();
    await page.getByRole("button", { name: "Open menu" }).click();
    const item = page.getByRole("menuitem", { name: "Rename" });
    await item.focus();
    const forced = await item.evaluate((el) => {
      const style = getComputedStyle(el);
      return { background: style.backgroundColor, color: style.color };
    });
    expect(forced.background).not.toBe("rgba(255, 255, 255, 0.17)");

    await page.emulateMedia({ forcedColors: "none", contrast: "more" });
    await page.goto("/glass-gallery");
    await expect(page.getByText("Flag on.")).toBeVisible();
    await page.getByRole("button", { name: "Open menu" }).click();
    const contrastItem = page.getByRole("menuitem", { name: "Rename" });
    await contrastItem.focus();
    const shadow = await contrastItem.evaluate(
      (el) => getComputedStyle(el).boxShadow,
    );
    expect(shadow).toContain("2px");
  });

  test("dark dialog uses elevated fill", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "dark" });
    await enableGlass(page);
    await page.goto("/glass-gallery");
    await expect(page.getByText("Flag on.")).toBeVisible();
    await expect(page.locator("html")).toHaveClass(/dark/);
    await page.getByRole("button", { name: "Open dialog" }).click();
    const fill = await page.locator(".g-dlg-glass .a").evaluate((el) => {
      return getComputedStyle(el).backgroundColor;
    });
    expect(fill).toBe("rgb(28, 28, 30)");
  });

  test("plus menu uses the caller width and form Done stays disabled", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await enableGlass(page);
    await page.goto("/glass-gallery");
    await expect(page.getByText("Flag on.")).toBeVisible();
    await page.getByRole("button", { name: "Open plus menu" }).click();
    const menu = page.locator(".g-menu-popup");
    await expect(menu).toBeVisible();
    await waitMenuSettled(page);
    await expect
      .poll(async () => {
        const width = await menu.evaluate(
          (el) => el.getBoundingClientRect().width,
        );
        return Math.abs(width - 306);
      })
      .toBeLessThan(1.2);
    await page.keyboard.press("Escape");

    await page.getByRole("button", { name: "Open form sheet" }).click();
    const save = page.getByRole("button", { name: "Save" });
    await expect(save).toBeDisabled();
    await page.getByRole("textbox", { name: "Fact" }).fill("Keeps notes");
    await expect(save).toBeEnabled();
  });

  test("phone menu starts as the button and overshoots", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await enableGlass(page);
    await page.goto("/glass-gallery");
    await expect(page.getByText("Flag on.")).toBeVisible();
    const frames = await page.evaluate(async () => {
      const btn = [...document.querySelectorAll("button")].find(
        (node) => node.textContent === "Open menu",
      );
      if (!(btn instanceof HTMLButtonElement)) return [];
      btn.scrollIntoView({ block: "center" });
      btn.click();
      const out: { w: number; h: number }[] = [];
      for (let i = 0; i < 36; i += 1) {
        await new Promise((resolve) => requestAnimationFrame(resolve));
        const el = document.querySelector(".g-menu-popup");
        if (!(el instanceof HTMLElement)) continue;
        const box = el.getBoundingClientRect();
        out.push({ w: box.width, h: box.height });
      }
      return out;
    });
    expect(frames.length).toBeGreaterThan(4);
    expect(frames[0]?.w).toBeLessThan(80);
    expect(Math.max(...frames.map((frame) => frame.w))).toBeGreaterThan(258);
    expect(frames.at(-1)?.w).toBeGreaterThan(257);
    expect(frames.at(-1)?.w).toBeLessThan(259);
  });

  test("phone menu that is slow to mount still starts as the button", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await enableGlass(page);
    await page.goto("/glass-gallery");
    await expect(page.getByText("Flag on.")).toBeVisible();
    const widths = await page.evaluate(async () => {
      const btn = [...document.querySelectorAll("button")].find(
        (node) => node.textContent === "Open menu",
      );
      if (!(btn instanceof HTMLButtonElement)) return [];
      btn.scrollIntoView({ block: "center" });
      // Chrome may date the frame after a long task from before it. Pass the
      // current time so the stall always reaches the spring.
      const frame = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = (callback) =>
        frame(() => callback(performance.now()));
      // Stall 200 ms as the menu enters the page, as a slow phone does while
      // it mounts. The spring must not count time spent before that.
      new MutationObserver((_, observer) => {
        if (!document.querySelector(".g-menu-popup")) return;
        observer.disconnect();
        const end = performance.now() + 200;
        while (performance.now() < end);
      }).observe(document.body, { childList: true, subtree: true });
      btn.click();
      const out: number[] = [];
      for (let i = 0; i < 36; i += 1) {
        await new Promise((resolve) => requestAnimationFrame(resolve));
        const el = document.querySelector(".g-menu-popup");
        if (el) out.push(el.getBoundingClientRect().width);
      }
      return out;
    });
    // The first step away from the 44px circle, whichever frame it lands on.
    expect(widths.find((width) => width > 45)).toBeLessThan(80);
  });

  test("a dialog or popover closed by code grows again when reopened", async ({
    page,
  }) => {
    await enableGlass(page);
    await createAccount(page);
    for (const [path, data] of [
      ["conversations", { selectedTierId: "smart", isTemporary: false }],
      ["account/prompt-templates", { title: "Weekly", body: "Summarise." }],
    ] as const) {
      const made = await page.request.post(`${BE_URL}/api/${path}`, { data });
      expect(made.ok()).toBe(true);
    }
    await page.goto("/");
    await waitForBootstrap(page);

    // Cancel and picking a template both just set `open` to false.
    const dialog = page.locator(".g-dlg");
    const askToDelete = async () => {
      const row = page.locator("[data-conversation-id]").first();
      await row.hover();
      await row.getByRole("button", { name: "Conversation actions" }).click();
      await page.getByRole("menuitem", { name: /^Delete/ }).click();
    };
    await askToDelete();
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(dialog).toHaveCount(0);
    await recordScales(page, ".g-dlg");
    await askToDelete();
    await expectGrows(page);
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(dialog).toHaveCount(0);

    const popover = page.locator(".g-pop-popup");
    const openTemplates = async () => {
      await page.locator('[data-composer-part="more"]').click();
      await page.getByRole("menuitem", { name: "Use a Template" }).click();
    };
    await openTemplates();
    await page.getByTestId("template-picker-option").click();
    await expect(popover).toHaveCount(0);
    await recordScales(page, ".g-pop-popup");
    await openTemplates();
    await expectGrows(page);
  });

  test("phone submenu fills the same menu and Back restores it", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await enableGlass(page);
    await page.goto("/glass-gallery");
    await expect(page.getByText("Flag on.")).toBeVisible();
    await page.getByRole("button", { name: "Open menu" }).click();
    await expect(page.getByRole("menu")).toHaveCount(1);
    await page.getByRole("menuitem", { name: "Move to" }).click();
    await expect(page.getByRole("menu")).toHaveCount(1);
    await expect(page.getByRole("menuitem", { name: "Back" })).toBeVisible();
    await expect(page.getByRole("menuitem", { name: "Archive" })).toBeVisible();
    await expect(page.getByRole("menuitem", { name: "Rename" })).toBeHidden();
    await page.getByRole("menuitem", { name: "Back" }).click();
    await expect(page.getByRole("menuitem", { name: "Rename" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menu")).toHaveCount(0);
  });

  test("phone context menu lifts the pressed row", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await enableGlass(page);
    await page.goto("/glass-gallery");
    await expect(page.getByText("Flag on.")).toBeVisible();
    const row = page.locator('[data-slot="context-menu-trigger"]').first();
    await row.click({ button: "right" });
    await expect(page.getByRole("menuitem", { name: "Pin" })).toBeVisible();
    await expect(page.locator(".g-lifted")).toHaveCount(1);
    await expect(page.locator(".g-mdim")).toHaveCount(1);
    const hidden = await row.evaluate(
      (el) => getComputedStyle(el).visibility,
    );
    expect(hidden).toBe("hidden");
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menuitem", { name: "Pin" })).toBeHidden();
    await expect(page.locator(".g-lifted")).toHaveCount(0);
    await expect(row).toBeVisible();
  });

  test("phone context lift keeps the copy and rows on screen", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await enableGlass(page);
    await page.goto("/glass-gallery");
    await expect(page.getByText("Flag on.")).toBeVisible();
    const row = page.locator('[data-slot="context-menu-trigger"]').first();
    await row.scrollIntoViewIfNeeded();
    const before = await row.evaluate((el) => {
      const box = el.getBoundingClientRect();
      return { y: box.top, h: box.height };
    });
    await row.click({ button: "right" });
    await expect(page.getByRole("menuitem", { name: "Pin" })).toBeVisible();
    await waitMenuSettled(page);
    const drawn = await page.evaluate(() => {
      const clone = document.querySelector(".g-lifted");
      const pin = [...document.querySelectorAll("[role='menuitem']")].find(
        (node) => node.textContent === "Pin",
      );
      const del = [...document.querySelectorAll("[role='menuitem']")].find(
        (node) => node.textContent === "Delete",
      );
      const box = (node: Element | null | undefined) => {
        if (!(node instanceof HTMLElement)) return null;
        const rect = node.getBoundingClientRect();
        return {
          top: rect.top,
          bottom: rect.bottom,
          height: rect.height,
        };
      };
      return { clone: box(clone), pin: box(pin), del: box(del) };
    });
    expect(drawn.clone).not.toBeNull();
    expect(drawn.pin).not.toBeNull();
    expect(drawn.del).not.toBeNull();
    expect(Math.abs((drawn.clone?.top ?? 0) - before.y)).toBeLessThan(8);
    expect(drawn.pin?.top ?? -1).toBeGreaterThanOrEqual(0);
    expect(drawn.del?.bottom ?? 9999).toBeLessThanOrEqual(844);
    expect(drawn.clone?.height ?? 0).toBeGreaterThan(20);
    await page.keyboard.press("Escape");
  });

  test("confirmation is a plate anchored to its button", async ({ page }) => {
    await enableGlass(page);
    await page.goto("/glass-gallery");
    await expect(page.getByText("Flag on.")).toBeVisible();
    const trigger = page.getByRole("button", { name: "Delete chat" });
    await trigger.click();
    const plate = page.getByRole("alertdialog", {
      name: "Delete conversation?",
    });
    await expect(plate).toBeVisible();
    await expect(plate.getByRole("button", { name: "Delete" })).toBeVisible();
    await expect(plate.getByRole("button", { name: "Cancel" })).toBeVisible();
    await page.keyboard.press("Tab");
    expect(
      await plate.evaluate((node) => node.contains(document.activeElement)),
    ).toBe(true);
    await page.keyboard.press("Escape");
    await expect(plate).toBeHidden();
    await expect(trigger).toBeFocused();
  });

  test("phone confirmation stays on screen and focuses the plate", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await enableGlass(page);
    await page.goto("/glass-gallery");
    await expect(page.getByText("Flag on.")).toBeVisible();
    const trigger = page.getByRole("button", { name: "Delete chat" });
    await trigger.scrollIntoViewIfNeeded();
    await trigger.click();
    const plate = page.getByRole("alertdialog", {
      name: "Delete conversation?",
    });
    await expect(plate).toBeVisible();
    await waitMenuSettled(page);
    const drawn = await plate.evaluate((node) => {
      const box = node.getBoundingClientRect();
      const title = node.querySelector("h2")?.getBoundingClientRect();
      const cancel = [...node.querySelectorAll("button")].find(
        (button) => button.textContent === "Cancel",
      );
      const action = [...node.querySelectorAll("button")].find(
        (button) => button.textContent === "Delete",
      );
      return {
        top: box.top,
        bottom: box.bottom,
        height: box.height,
        width: box.width,
        titleTop: title?.top ?? -1,
        cancelTop: cancel?.getBoundingClientRect().top ?? -1,
        actionTop: action?.getBoundingClientRect().top ?? -1,
        focused: document.activeElement === node,
      };
    });
    expect(drawn.height).toBeGreaterThan(80);
    expect(drawn.width).toBeGreaterThan(200);
    expect(drawn.top).toBeGreaterThanOrEqual(0);
    expect(drawn.bottom).toBeLessThanOrEqual(844);
    expect(drawn.titleTop).toBeGreaterThanOrEqual(0);
    expect(drawn.cancelTop).toBeGreaterThanOrEqual(0);
    expect(drawn.actionTop).toBeGreaterThanOrEqual(0);
    await expect
      .poll(async () =>
        plate.evaluate((node) => document.activeElement === node),
      )
      .toBe(true);
    await page.keyboard.press("Escape");
  });

  test("sheet pages slide and Back returns to the first page", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await enableGlass(page);
    await page.goto("/glass-gallery");
    await expect(page.getByText("Flag on.")).toBeVisible();
    await page.getByRole("button", { name: "Open paged sheet" }).click();
    const sheet = page.getByRole("dialog", { name: "Settings" });
    await expect(sheet).toBeVisible();
    await page.getByRole("button", { name: "Usage" }).click();
    await expect(page.getByRole("dialog", { name: "Usage" })).toBeVisible();
    await expect(page.getByText("Usage page")).toBeVisible();
    const sawLeaving = page.evaluate(async () => {
      const start = performance.now();
      while (performance.now() - start < 500) {
        if (document.querySelectorAll(".g-pane").length >= 2) return true;
        await new Promise((resolve) => requestAnimationFrame(resolve));
      }
      return document.querySelectorAll(".g-pane").length >= 2;
    });
    await page.getByRole("button", { name: "Back to Settings" }).click();
    expect(await sawLeaving).toBe(true);
    await expect(page.getByRole("dialog", { name: "Settings" })).toBeVisible();
    await expect(page.locator(".g-pane")).toHaveCount(1);
    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();
  });

  test("Reduce Motion jumps confirm, lift, submenu, and sheet pages", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.setViewportSize({ width: 390, height: 844 });
    await enableGlass(page);
    await page.goto("/glass-gallery");
    await expect(page.getByText("Flag on.")).toBeVisible();
    await expect(page.locator("html")).toHaveClass(/rm/);

    await page.getByRole("button", { name: "Open menu" }).click();
    await page.getByRole("menuitem", { name: "Move to" }).click();
    await expect(page.getByRole("menuitem", { name: "Archive" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menu")).toHaveCount(0);

    await page.locator('[data-slot="context-menu-trigger"]').first().click({
      button: "right",
    });
    await expect(page.locator(".g-lifted")).toHaveCount(1);
    await page.keyboard.press("Escape");
    await expect(page.locator(".g-lifted")).toHaveCount(0);

    await page.getByRole("button", { name: "Delete chat" }).click();
    const plate = page.getByRole("alertdialog", {
      name: "Delete conversation?",
    });
    await expect(plate).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(plate).toBeHidden();

    await page.getByRole("button", { name: "Open paged sheet" }).click();
    await page.getByRole("button", { name: "Usage" }).click();
    await expect(page.getByText("Usage page")).toBeVisible();
    const transform = await page
      .locator('.g-pane[data-current="true"]')
      .evaluate((el) => getComputedStyle(el).transform);
    expect(transform === "none" || transform.includes("matrix(1, 0, 0, 1, 0, 0)")).toBe(
      true,
    );
    const focusedInSheet = await page.evaluate(() => {
      const sheet = document.querySelector("[data-slot='dialog-content']");
      return Boolean(sheet && sheet.contains(document.activeElement));
    });
    expect(focusedInSheet).toBe(true);
    await page.keyboard.press("Escape");
  });

  test("part-height sheet content drag moves the sheet", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await enableGlass(page);
    await page.goto("/glass-gallery");
    await expect(page.getByText("Flag on.")).toBeVisible();
    await page.getByRole("button", { name: "Open sheet card" }).click();
    const sheet = page.locator(".g-sheet");
    await expect(sheet).toBeVisible();
    await waitSheetSettled(page);
    const before = await sheetTop(page);
    const pane = sheet.locator(".g-pane");
    const box = await pane.boundingBox();
    expect(box).not.toBeNull();
    if (!box) return;
    const x = box.x + box.width / 2;
    const y = box.y + 40;
    await page.mouse.move(x, y);
    await page.mouse.down();
    for (let step = 1; step <= 8; step += 1) {
      await page.mouse.move(x, y + step * 10);
      await page.waitForTimeout(24);
    }
    expect(await sheetTop(page)).toBeGreaterThan(before + 20);
    await page.mouse.up();
    await waitSheetSettled(page);
    expect(Math.abs((await sheetTop(page)) - before)).toBeLessThan(8);
    await expect(page.getByRole("button", { name: "Sign Out" })).toBeVisible();
    await page.keyboard.press("Escape");
  });

  test("grabber Enter still toggles after a mouse drag", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await enableGlass(page);
    await page.goto("/glass-gallery");
    await expect(page.getByText("Flag on.")).toBeVisible();
    await page.getByRole("button", { name: "Open sheet", exact: true }).click();
    const sheet = page.locator(".g-sheet");
    await expect(sheet).toBeVisible();
    await waitSheetSettled(page);
    const grab = sheet.locator(".g-grab");
    const box = await grab.boundingBox();
    expect(box).not.toBeNull();
    if (!box) return;
    await dragBy(page, box.x + box.width / 2, box.y + box.height / 2, 40, false);
    await waitSheetSettled(page);
    const before = await grab.getAttribute("aria-label");
    await grab.focus();
    await page.keyboard.press("Enter");
    await waitSheetSettled(page);
    expect(await grab.getAttribute("aria-label")).not.toBe(before);
    await page.keyboard.press("Escape");
  });

  test("wide popover drops leftover sheet classes", async ({ page }) => {
    await enableGlass(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/glass-gallery");
    await expect(page.getByText("Flag on.")).toBeVisible();
    await page.getByRole("button", { name: "Open large sheet" }).click();
    const sheet = page.locator(".g-sheet");
    await expect(sheet).toBeVisible();
    await waitSheetSettled(page);
    await expect(sheet).toHaveClass(/large/);
    await page.keyboard.press("Escape");
    await waitOverlayGone(page);

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.getByRole("button", { name: "Open popover" }).click();
    const popover = page.locator(".g-pop");
    await expect(popover).toBeVisible();
    await expect(popover).not.toHaveClass(/large/);
    await expect(popover).not.toHaveClass(/full/);
    const popup = page.locator(".g-pop-popup");
    if ((await popup.count()) > 0) {
      await expect(popup).not.toHaveClass(/large/);
      await expect(popup).not.toHaveClass(/full/);
    }
    await page.keyboard.press("Escape");
  });

  test("keyboard grows a medium sheet when content no longer fits", async ({
    page,
  }) => {
    await enableGlass(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/glass-gallery");
    await expect(page.getByText("Flag on.")).toBeVisible();
    await page.getByRole("button", { name: "Open long sheet" }).click();
    const sheet = page.locator(".g-sheet");
    await expect(sheet).toBeVisible();
    await waitSheetSettled(page);
    await expect(sheet.locator(".g-grab")).toHaveAttribute(
      "aria-label",
      "Expand sheet",
    );
    const mocked = await page.evaluate(() => {
      const viewport = window.visualViewport;
      if (!viewport) return false;
      Object.defineProperty(viewport, "height", {
        configurable: true,
        get: () => 420,
      });
      viewport.dispatchEvent(new Event("resize"));
      return window.innerHeight - (window.visualViewport?.height ?? 0) > 80;
    });
    expect(mocked).toBe(true);
    await waitSheetSettled(page);
    await expect(sheet.locator(".g-grab")).toHaveAttribute(
      "aria-label",
      "Make sheet smaller",
    );
    const drawn = await sheet.evaluate((el) => el.getBoundingClientRect().top);
    expect(drawn).toBeLessThan(40);
    await page.keyboard.press("Escape");
  });

  test("share is a sheet on the phone and a 380 px popover on wide", async ({
    page,
  }) => {
    await enableGlass(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/glass-gallery");
    await expect(page.getByText("Flag on.")).toBeVisible();
    await page.getByRole("button", { name: "Open share" }).click();
    await expect(page.locator(".g-sheet")).toBeVisible();
    await page.keyboard.press("Escape");
    await waitOverlayGone(page);

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.getByRole("button", { name: "Open share" }).click();
    const popover = page.locator(".g-pop");
    await expect(popover).toBeVisible();
    await expect
      .poll(async () =>
        popover.evaluate((el) => Math.round(el.getBoundingClientRect().width)),
      )
      .toBe(380);
    await expect(page.locator(".g-sheet")).toHaveCount(0);
    await page.keyboard.press("Escape");
  });

  test("answer field draws a 3 px outline at offset 0", async ({ page }) => {
    await enableGlass(page);
    await page.goto("/glass-gallery");
    await expect(page.getByText("Flag on.")).toBeVisible();
    const answer = page.getByRole("textbox", { name: "Answer" });
    await answer.focus();
    const style = await answer.evaluate((el) => {
      const computed = getComputedStyle(el);
      return {
        width: computed.outlineWidth,
        style: computed.outlineStyle,
        offset: computed.outlineOffset,
      };
    });
    expect(style.style).toBe("solid");
    expect(style.width).toBe("3px");
    expect(style.offset).toBe("0px");

    const email = page.getByRole("textbox", { name: "Email" });
    await email.focus();
    const emailOutline = await email.evaluate(
      (el) => getComputedStyle(el).outlineStyle,
    );
    expect(emailOutline).toBe("none");
  });

  test("work line opens in place and turns the chevron", async ({ page }) => {
    await enableGlass(page);
    await page.goto("/glass-gallery");
    await expect(page.getByText("Flag on.")).toBeVisible();
    const work = page.getByRole("button", {
      name: "Thought for 12 s · 3 searches · approved",
    });
    await expect(work).toHaveAttribute("aria-expanded", "false");
    await work.click();
    await expect(work).toHaveAttribute("aria-expanded", "true");
    await expect(page.getByText("Search and tool detail")).toBeVisible();
    await expect
      .poll(async () =>
        work.locator(".g-stp-chev").evaluate((el) => getComputedStyle(el).transform),
      )
      .toBe("matrix(0, 1, -1, 0, 0, 0)");
  });

  test("work line uses subhead type and the matching control height", async ({
    page,
  }) => {
    await enableGlass(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/glass-gallery");
    await expect(page.getByText("Flag on.")).toBeVisible();
    const work = page.getByRole("button", {
      name: "Thought for 12 s · 3 searches · approved",
    });
    const read = async () =>
      work.evaluate((el) => {
        const style = getComputedStyle(el);
        return {
          font: style.fontSize,
          line: style.lineHeight,
          minH: style.minHeight,
          height: el.getBoundingClientRect().height,
        };
      });
    expect(await read()).toMatchObject({
      font: "15px",
      line: "20px",
      minH: "44px",
    });
    expect((await read()).height).toBeGreaterThanOrEqual(44);

    await page.setViewportSize({ width: 1280, height: 800 });
    await expect
      .poll(async () => (await read()).font)
      .toBe("13px");
    expect(await read()).toMatchObject({
      font: "13px",
      line: "18px",
      minH: "34px",
    });
    expect((await read()).height).toBeGreaterThanOrEqual(34);

    await page.setViewportSize({ width: 390, height: 844 });
    // The height at this size counts wrapped lines, so it depends on the font.
    // A machine with Noto Sans CJK fits the label in three lines instead of four.
    await page.addStyleTag({
      content: 'html[data-glass] { --font: "DejaVu Sans" !important; }',
    });
    await page.getByLabel("Text size").selectOption("AX5");
    await expect
      .poll(async () => (await read()).font)
      .toBe("49px");
    expect(await read()).toMatchObject({
      font: "49px",
      line: "58px",
    });
    expect((await read()).height).toBeGreaterThan(220);
    expect((await read()).height).toBeLessThan(244);
  });

  test("AX5 slow sheet drag returns to the resting height", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await enableGlass(page);
    await page.goto("/glass-gallery");
    await expect(page.getByText("Flag on.")).toBeVisible();
    await page.getByLabel("Text size").selectOption("AX5");
    await page.getByRole("button", { name: "Open sheet", exact: true }).click();
    const sheet = page.locator(".g-sheet");
    await expect(sheet).toBeVisible();
    await waitSheetSettled(page);
    const rest = await sheet.evaluate((el) => el.getBoundingClientRect().height);
    const header = await sheet.locator(".g-shh").boundingBox();
    expect(header).toBeTruthy();
    if (!header) return;
    await page.mouse.move(header.x + header.width - 48, header.y + 36);
    await page.mouse.down();
    for (let step = 1; step <= 10; step += 1) {
      await page.mouse.move(
        header.x + header.width - 48,
        header.y + 36 + step * 4,
      );
      await page.waitForTimeout(40);
    }
    await page.mouse.up();
    await waitSheetSettled(page);
    await expect(sheet).toBeVisible();
    const after = await sheet.evaluate((el) => el.getBoundingClientRect().height);
    expect(Math.abs(after - rest)).toBeLessThan(8);
    await expect(page.getByText("Phone sheet chrome.")).toBeVisible();
  });

  test("AX5 confirm title wraps and stays at 28 px", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await enableGlass(page);
    await page.goto("/glass-gallery");
    await expect(page.getByText("Flag on.")).toBeVisible();
    await page.getByLabel("Text size").selectOption("AX5");
    await page.getByRole("button", { name: "Delete chat" }).click();
    const plate = page.getByRole("alertdialog", {
      name: "Delete conversation?",
    });
    await expect(plate).toBeVisible();
    const drawn = await plate.locator("h2").evaluate((el) => {
      el.textContent = "Delete this conversation and every reply in it?";
      const style = getComputedStyle(el);
      const box = el.getBoundingClientRect();
      const plateBox = el.closest(".g-conf")?.getBoundingClientRect();
      return {
        font: style.fontSize,
        wrap: style.whiteSpace,
        width: box.width,
        height: box.height,
        scrollWidth: el.scrollWidth,
        clientWidth: el.clientWidth,
        plateRight: plateBox?.right ?? 0,
        titleRight: box.right,
      };
    });
    expect(Number.parseFloat(drawn.font)).toBeLessThanOrEqual(28);
    expect(drawn.wrap).toBe("normal");
    expect(drawn.scrollWidth).toBeLessThanOrEqual(drawn.clientWidth + 1);
    expect(drawn.height).toBeGreaterThan(34);
    expect(drawn.titleRight).toBeLessThanOrEqual(drawn.plateRight + 1);
  });

  test("AX5 phone confirm shows the title and both actions when it opens", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await enableGlass(page);
    await page.goto("/glass-gallery");
    await expect(page.getByText("Flag on.")).toBeVisible();
    await page.getByLabel("Text size").selectOption("AX5");
    const trigger = page.getByRole("button", { name: "Delete chat" });
    await trigger.scrollIntoViewIfNeeded();
    await trigger.click();
    const plate = page.getByRole("alertdialog", {
      name: "Delete conversation?",
    });
    await expect(plate).toBeVisible();
    await waitMenuSettled(page);
    const drawn = await plate.evaluate((node) => {
      const body = node.querySelector(".lg-body");
      const plateBox = (body instanceof HTMLElement ? body : node).getBoundingClientRect();
      const inside = (el: Element | null | undefined) => {
        if (!(el instanceof HTMLElement)) return false;
        const box = el.getBoundingClientRect();
        return (
          box.top >= plateBox.top - 1 &&
          box.bottom <= plateBox.bottom + 1 &&
          box.top >= -1 &&
          box.bottom <= window.innerHeight + 1
        );
      };
      const title = node.querySelector("h2");
      const buttons = [...node.querySelectorAll("button")];
      const style = title ? getComputedStyle(title) : null;
      return {
        title: inside(title),
        action: inside(buttons.find((button) => button.textContent === "Delete")),
        cancel: inside(buttons.find((button) => button.textContent === "Cancel")),
        font: style?.fontSize ?? "",
        line: style?.lineHeight ?? "",
        wrap: style?.whiteSpace ?? "",
        scrollTop: body instanceof HTMLElement ? body.scrollTop : -1,
        focused: document.activeElement === node,
      };
    });
    expect(drawn.title).toBe(true);
    expect(drawn.action).toBe(true);
    expect(drawn.cancel).toBe(true);
    expect(Number.parseFloat(drawn.font)).toBeLessThanOrEqual(28);
    expect(drawn.wrap).toBe("normal");
    expect(drawn.scrollTop).toBe(0);
    expect(drawn.focused).toBe(true);
  });

  test("paged host is a sheet on the phone and a dialog on wide", async ({
    page,
  }) => {
    await enableGlass(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/glass-gallery");
    await expect(page.getByText("Flag on.")).toBeVisible();
    await page.getByRole("button", { name: "Open paged sheet" }).click();
    await expect(page.locator(".g-sheet")).toBeVisible();
    await expect(page.locator(".g-dlg")).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(page.locator(".g-sheet")).toBeHidden();

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.getByRole("button", { name: "Open paged sheet" }).click();
    const dialog = page.locator(".g-dlg");
    await expect(dialog).toBeVisible();
    await expect(page.locator(".g-sheet")).toHaveCount(0);
    await page.getByRole("button", { name: "Usage" }).click();
    await expect(page.getByText("Usage page")).toBeVisible();
    await page.getByRole("button", { name: "Back to Settings" }).click();
    await expect(page.getByRole("dialog", { name: "Settings" })).toBeVisible();
  });

  test("silent skeleton bars leave one Loading chat status", async ({
    page,
  }) => {
    await enableGlass(page);
    await page.goto("/glass-gallery");
    await expect(page.getByText("Flag on.")).toBeVisible();
    await expect(page.getByRole("status", { name: "Loading chat" })).toHaveCount(
      1,
    );
    await expect(page.locator("[data-slot='skeleton']")).toHaveCount(2);
  });

  test("hidden typing activity is not a live status", async ({ page }) => {
    await enableGlass(page);
    await page.goto("/glass-gallery");
    await expect(page.getByText("Flag on.")).toBeVisible();
    const typing = page.locator(".g-activity[aria-hidden='true']");
    await expect(typing).toHaveCount(1);
    await expect(typing).not.toHaveAttribute("role", "status");
  });

  test("segment options keep caller test ids", async ({ page }) => {
    await enableGlass(page);
    await page.goto("/glass-gallery");
    await expect(page.getByText("Flag on.")).toBeVisible();
    await expect(page.getByTestId("period-30")).toBeVisible();
  });

  test("plus sheet draws a plus action icon", async ({ page }) => {
    await enableGlass(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/glass-gallery");
    await expect(page.getByText("Flag on.")).toBeVisible();
    await page.getByRole("button", { name: "Open plus sheet" }).click();
    const add = page.getByRole("button", { name: "Add" });
    await expect(add).toBeVisible();
    await expect(add.locator("svg.lucide-plus")).toBeVisible();
    await page.keyboard.press("Escape");
  });

  test("open then close mid animation still unmounts", async ({ page }) => {
    await enableGlass(page);
    await page.goto("/glass-gallery");
    await expect(page.getByText("Flag on.")).toBeVisible();
    await page.getByRole("button", { name: "Open dialog" }).click();
    const dialog = page.getByRole("dialog", { name: "Share Chat" });
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Open dialog" }).click();
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
  });
});

const GLASS_OVERLAY =
  ".g-scrim, .g-menu-popup, .g-pop-popup, .g-dlg, .g-sheet";

async function waitOverlayOpen(page: Page) {
  await expect(page.locator(GLASS_OVERLAY)).not.toHaveCount(0);
}

async function waitOverlayGone(page: Page) {
  await expect(page.locator(GLASS_OVERLAY)).toHaveCount(0);
}

async function sheetTop(page: Page) {
  return page.locator(".g-sheet").evaluate((el) => el.getBoundingClientRect().top);
}

async function waitSheetSettled(page: Page) {
  await expect
    .poll(async () => {
      const first = await sheetTop(page);
      await page.evaluate(
        () =>
          new Promise((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(resolve)),
          ),
      );
      const second = await sheetTop(page);
      return (
        second < 800 &&
        Math.abs(first - second) < 0.6
      );
    })
    .toBe(true);
}

async function dragBy(
  page: Page,
  x: number,
  y: number,
  dy: number,
  touch: boolean,
) {
  if (touch) {
    const session = await page.context().newCDPSession(page);
    await session.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ x, y }],
    });
    for (let step = 1; step <= 8; step += 1) {
      await session.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [{ x, y: y + (dy * step) / 8 }],
      });
      await page.waitForTimeout(24);
    }
    await session.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
    await session.detach();
    return;
  }
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let step = 1; step <= 8; step += 1) {
    await page.mouse.move(x, y + (dy * step) / 8);
    await page.waitForTimeout(24);
  }
  await page.mouse.up();
}

test.describe("glass overlay state grid", () => {
  test.describe.configure({ timeout: 60_000 });

  for (const motion of ["no-preference", "reduce"] as const) {
    test(`open close reopen and interrupt with ${motion} motion`, async ({
      page,
    }) => {
      await page.emulateMedia({ reducedMotion: motion });
      await page.setViewportSize({ width: 390, height: 844 });
      await enableGlass(page);
      await page.goto("/glass-gallery");
      await expect(page.getByText("Flag on.")).toBeVisible();

      const cases = [
        {
          open: "Open menu",
          visible: page.getByRole("menuitem", { name: "Rename" }),
        },
        {
          open: "Open popover",
          visible: page.getByText("Model picker", { exact: true }),
        },
        {
          open: "Open dialog",
          visible: page.getByRole("dialog", { name: "Share Chat" }),
        },
        {
          open: "Open sheet",
          visible: page.locator(".g-sheet"),
        },
        {
          open: "Open model picker",
          visible: page.locator(".g-sheet"),
        },
      ] as const;

      for (const item of cases) {
        const trigger = page.getByRole("button", {
          name: item.open,
          exact: true,
        });
        await trigger.click();
        await expect(item.visible).toBeVisible();
        await page.keyboard.press("Escape");
        await waitOverlayGone(page);

        await trigger.click();
        await expect(item.visible).toBeVisible();
        await page.mouse.click(8, 8);
        await waitOverlayGone(page);

        await trigger.click();
        await waitOverlayOpen(page);
        await page.keyboard.press("Escape");
        await waitOverlayGone(page);
        await page.evaluate(
          () =>
            new Promise((resolve) =>
              requestAnimationFrame(() => requestAnimationFrame(resolve)),
            ),
        );
        await trigger.click();
        await expect(item.visible).toBeVisible();
        await page.keyboard.press("Escape");
        await waitOverlayGone(page);
      }

      await page.getByRole("button", { name: "Open model picker" }).click();
      const sheet = page.locator(".g-sheet");
      await expect(sheet).toBeVisible();
      await waitSheetSettled(page);
      await sheet.getByRole("button", { name: "Close" }).click();
      await waitOverlayGone(page);
    });
  }

  test("sheet drag, tap during open, large size, and safe area", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await enableGlass(page);
    await page.goto("/glass-gallery");
    await expect(page.getByText("Flag on.")).toBeVisible();

    await page.getByRole("button", { name: "Open sheet", exact: true }).click();
    const sheet = page.locator(".g-sheet");
    await expect(sheet).toBeVisible();
    await expect
      .poll(async () => (await sheet.boundingBox())?.y ?? 999)
      .toBeLessThan(780);
    const opening = await sheet.boundingBox();
    if (opening) {
      const tapY = Math.min(
        opening.y + Math.min(80, Math.max(24, opening.height / 2)),
        opening.y + opening.height - 12,
        820,
      );
      await page.mouse.click(opening.x + 48, tapY);
    }
    await expect(sheet).toBeVisible();
    await waitSheetSettled(page);
    const rest = await sheetTop(page);
    expect(rest).toBeGreaterThan(500);
    expect(rest).toBeLessThan(620);

    for (const touch of [false, true]) {
      const grab = await sheet.locator(".g-grab").boundingBox();
      expect(grab).toBeTruthy();
      if (!grab) return;
      await dragBy(page, grab.x + grab.width / 2, grab.y + 20, 36, touch);
      await waitSheetSettled(page);
      expect(await sheetTop(page)).toBeGreaterThan(rest - 8);
      expect(await sheet.locator(".g-grab").getAttribute("aria-label")).toBe(
        "Expand sheet",
      );

      const header = await sheet.locator(".g-shh").boundingBox();
      expect(header).toBeTruthy();
      if (!header) return;
      await dragBy(
        page,
        header.x + header.width - 48,
        header.y + 36,
        -420,
        touch,
      );
      await waitSheetSettled(page);
      expect(await sheetTop(page)).toBeLessThan(40);
      expect(await sheet.locator(".g-grab").getAttribute("aria-label")).toBe(
        "Make sheet smaller",
      );

      const fullHeader = await sheet.locator(".g-shh").boundingBox();
      expect(fullHeader).toBeTruthy();
      if (!fullHeader) return;
      await dragBy(
        page,
        fullHeader.x + fullHeader.width - 48,
        fullHeader.y + 36,
        420,
        touch,
      );
      await waitSheetSettled(page);
      expect(await sheetTop(page)).toBeGreaterThan(rest - 20);

      const pane = await sheet.locator(".g-pane").boundingBox();
      expect(pane).toBeTruthy();
      if (!pane) return;
      await dragBy(page, pane.x + 40, pane.y + 80, 40, touch);
      await waitSheetSettled(page);
      expect(await sheetTop(page)).toBeGreaterThan(rest - 20);
    }

    await page.keyboard.press("Escape");
    await waitOverlayGone(page);

    await page.getByRole("button", { name: "Open large sheet" }).click();
    await expect(sheet).toBeVisible();
    await waitSheetSettled(page);
    expect(await sheetTop(page)).toBeLessThan(20);
    await expect(sheet.locator(".g-grab")).toHaveAttribute(
      "aria-label",
      "Make sheet smaller",
    );
    await page.keyboard.press("Escape");
    await waitOverlayGone(page);

    const session = await page.context().newCDPSession(page);
    await session.send("Emulation.setSafeAreaInsetsOverride", {
      insets: { top: 59, left: 0, bottom: 34, right: 0 },
    });
    await page.getByRole("button", { name: "Open large sheet" }).click();
    await expect(sheet).toBeVisible();
    await waitSheetSettled(page);
    expect(await sheetTop(page)).toBeGreaterThan(60);
    const close = await sheet.getByRole("button", { name: "Close" }).boundingBox();
    expect(close?.y ?? 0).toBeGreaterThan(59);
    await page.keyboard.press("Escape");
    await waitOverlayGone(page);

    await page.getByRole("button", { name: "Open menu", exact: true }).click();
    const menu = page.locator(".g-menu-popup");
    await expect(menu).toBeVisible();
    await expect
      .poll(async () => menu.evaluate((el) => el.getBoundingClientRect().top))
      .toBeGreaterThanOrEqual(63);
    const overflow = await menu.evaluate((el) => getComputedStyle(el).overflow);
    expect(overflow).toBe("visible");
    const disabled = page.getByRole("menuitem", { name: /Unavailable/ });
    const colors = await disabled.evaluate((el) => {
      const label = getComputedStyle(el).color;
      const small = el.querySelector("small");
      return {
        label,
        small: small ? getComputedStyle(small).color : "",
        disabled: el.hasAttribute("data-disabled"),
      };
    });
    expect(colors.disabled).toBe(true);
    expect(colors.label).toBe("rgb(138, 138, 144)");
    expect(colors.small).toBe("rgb(60, 60, 67)");
  });

  test("resize across the phone limits while a dialog is open", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 760, height: 844 });
    await enableGlass(page);
    await page.goto("/glass-gallery");
    await expect(page.getByText("Flag on.")).toBeVisible();
    await page.getByRole("button", { name: "Open dialog" }).click();
    const dialog = page.getByRole("dialog", { name: "Share Chat" });
    await expect(dialog).toBeVisible();
    await page.setViewportSize({ width: 1100, height: 844 });
    await expect(dialog).toBeVisible();
    const wide = await dialog.evaluate((el) => {
      const box = el.getBoundingClientRect();
      return { w: box.width, h: box.height };
    });
    expect(wide.w).toBeLessThan(500);
    expect(wide.h).toBeLessThan(800);

    await page.setViewportSize({ width: 1280, height: 460 });
    await expect(page.locator(".g-sheet")).toBeVisible();
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect(dialog).toBeVisible();
    await expect
      .poll(async () =>
        dialog.evaluate((el) => el.getBoundingClientRect().width),
      )
      .toBeLessThan(500);
    await page.keyboard.press("Escape");
    await waitOverlayGone(page);
  });

  test("long sheet content scrolls without moving the sheet", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await enableGlass(page);
    await page.goto("/glass-gallery");
    await expect(page.getByText("Flag on.")).toBeVisible();
    await page.getByRole("button", { name: "Open long sheet" }).click();
    const sheet = page.locator(".g-sheet");
    await expect(sheet).toBeVisible();
    await waitSheetSettled(page);
    const before = await sheetTop(page);
    await sheet.locator(".g-pane").evaluate((el) => {
      el.scrollTop = 80;
    });
    expect(await sheet.locator(".g-pane").evaluate((el) => el.scrollTop)).toBe(80);
    expect(Math.abs((await sheetTop(page)) - before)).toBeLessThan(1);
    await page.keyboard.press("Escape");
    await waitOverlayGone(page);
  });

  test("phone menu glass covers its rows and sits by the button", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await enableGlass(page);
    await page.goto("/glass-gallery");
    await expect(page.getByText("Flag on.")).toBeVisible();

    const assertMenuDrawn = async (name: string) => {
      const trigger = page.getByRole("button", { name, exact: true });
      await trigger.click();
      const menu = page.locator(".g-menu-popup");
      await expect(menu).toBeVisible();
      await waitMenuSettled(page);
      const drawn = await menu.evaluate((el) => {
        const glass = el.getBoundingClientRect();
        const body = el.querySelector(".lg-body");
        const rows = body instanceof HTMLElement ? body.getBoundingClientRect() : glass;
        return {
          glassH: glass.height,
          glassTop: glass.top,
          glassBottom: glass.bottom,
          glassLeft: glass.left,
          glassRight: glass.right,
          rowsH: rows.height,
          rowsTop: rows.top,
          rowsBottom: rows.bottom,
          onScreen:
            glass.top >= 0 &&
            glass.left >= 0 &&
            glass.bottom <= window.innerHeight + 1 &&
            glass.right <= window.innerWidth + 1,
        };
      });
      const button = await trigger.boundingBox();
      expect(button).toBeTruthy();
      expect(drawn.glassH).toBeGreaterThan(40);
      expect(Math.abs(drawn.glassH - drawn.rowsH)).toBeLessThan(8);
      expect(drawn.rowsTop).toBeGreaterThanOrEqual(drawn.glassTop - 1);
      expect(drawn.rowsBottom).toBeLessThanOrEqual(drawn.glassBottom + 1);
      expect(drawn.onScreen, JSON.stringify(drawn)).toBe(true);
      if (button) {
        const near =
          Math.abs(drawn.glassBottom - button.y) < 24 ||
          Math.abs(drawn.glassTop - (button.y + button.height)) < 24 ||
          (drawn.glassTop <= button.y + button.height &&
            drawn.glassBottom >= button.y);
        expect(near).toBe(true);
      }
      await page.keyboard.press("Escape");
      await waitOverlayGone(page);
    };

    for (const name of [
      "Open menu",
      "Open long menu",
      "Open plus menu",
      "Open choice menu",
    ]) {
      await assertMenuDrawn(name);
    }

    const session = await page.context().newCDPSession(page).catch(() => null);
    if (session) {
      await session.send("Emulation.setSafeAreaInsetsOverride", {
        insets: { top: 59, left: 0, bottom: 34, right: 0 },
      });
      await assertMenuDrawn("Open menu");
      const trigger = page.getByRole("button", { name: "Open menu", exact: true });
      await trigger.click();
      const menu = page.locator(".g-menu-popup");
      await waitMenuSettled(page);
      const top = await menu.evaluate((el) => el.getBoundingClientRect().top);
      expect(top).toBeGreaterThanOrEqual(63);
      await page.keyboard.press("Escape");
      await waitOverlayGone(page);
      await session.detach();
    }
  });

  test("open sheet follows height, rotate, and a focused field", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await enableGlass(page);
    await page.goto("/glass-gallery");
    await expect(page.getByText("Flag on.")).toBeVisible();

    const assertSheetOnScreen = async () => {
      const sheet = page.locator(".g-sheet");
      const box = await sheet.evaluate((el) => {
        const rect = el.getBoundingClientRect();
        const grab = el.querySelector(".g-grab")?.getBoundingClientRect();
        const close = [...el.querySelectorAll("button")].find(
          (node) => node.getAttribute("aria-label") === "Close",
        )?.getBoundingClientRect();
        return {
          top: rect.top,
          bottom: rect.bottom,
          height: rect.height,
          left: rect.left,
          grabBottom: grab?.bottom ?? 0,
          closeBottom: close?.bottom ?? 0,
          closeTop: close?.top ?? 0,
        };
      });
      expect(box.top).toBeGreaterThanOrEqual(0);
      expect(box.grabBottom).toBeLessThanOrEqual(page.viewportSize()?.height ?? 0);
      expect(box.closeBottom).toBeLessThanOrEqual(
        (page.viewportSize()?.height ?? 0) + 1,
      );
      expect(box.closeTop).toBeGreaterThanOrEqual(0);
      return box;
    };

    await page.getByRole("button", { name: "Open sheet", exact: true }).click();
    const sheet = page.locator(".g-sheet");
    await expect(sheet).toBeVisible();
    await waitSheetSettled(page);
    const rest844 = await sheetTop(page);
    await page.setViewportSize({ width: 390, height: 640 });
    await waitSheetSettled(page);
    const afterShrink = await assertSheetOnScreen();
    await page.keyboard.press("Escape");
    await waitOverlayGone(page);

    await page.getByRole("button", { name: "Open sheet", exact: true }).click();
    await expect(sheet).toBeVisible();
    await waitSheetSettled(page);
    const fresh640 = await sheetTop(page);
    expect(Math.abs(afterShrink.top - fresh640)).toBeLessThan(3);
    await page.keyboard.press("Escape");
    await waitOverlayGone(page);

    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole("button", { name: "Open sheet", exact: true }).click();
    await expect(sheet).toBeVisible();
    await waitSheetSettled(page);
    await page.setViewportSize({ width: 844, height: 390 });
    await waitSheetSettled(page);
    await assertSheetOnScreen();
    await page.setViewportSize({ width: 390, height: 844 });
    await waitSheetSettled(page);
    const back = await assertSheetOnScreen();
    expect(Math.abs(back.top - rest844)).toBeLessThan(4);
    expect(back.height).toBeLessThan(844 * 0.62 + 8);
    expect(back.left).toBeGreaterThanOrEqual(7);
    expect(await sheet.locator(".g-grab").getAttribute("aria-label")).toBe(
      "Expand sheet",
    );
    await page.setViewportSize({ width: 390, height: 640 });
    await waitSheetSettled(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await waitSheetSettled(page);
    expect(Math.abs((await sheetTop(page)) - rest844)).toBeLessThan(4);
    await page.keyboard.press("Escape");
    await waitOverlayGone(page);

    await page.getByRole("button", { name: "Open large sheet" }).click();
    await expect(sheet).toBeVisible();
    await waitSheetSettled(page);
    await page.setViewportSize({ width: 390, height: 640 });
    await waitSheetSettled(page);
    const large = await assertSheetOnScreen();
    expect(large.top).toBeLessThan(20);
    await page.keyboard.press("Escape");
    await waitOverlayGone(page);

    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole("button", { name: "Open form sheet" }).click();
    await expect(sheet).toBeVisible();
    await waitSheetSettled(page);
    await page.getByRole("textbox", { name: "Fact" }).focus();
    await page.setViewportSize({ width: 390, height: 500 });
    await waitSheetSettled(page);
    await assertSheetOnScreen();
    const field = await page.getByRole("textbox", { name: "Fact" }).boundingBox();
    expect(field).toBeTruthy();
    expect((field?.y ?? 0) + (field?.height ?? 0)).toBeLessThanOrEqual(500);
    await page.keyboard.press("Escape");
    await waitOverlayGone(page);

    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole("button", { name: "Open model picker" }).click();
    await expect(sheet).toBeVisible();
    await waitSheetSettled(page);
    await page.setViewportSize({ width: 390, height: 500 });
    await waitSheetSettled(page);
    await assertSheetOnScreen();
    await page.keyboard.press("Escape");
    await waitOverlayGone(page);

    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole("button", { name: "Open sheet", exact: true }).click();
    await expect(sheet).toBeVisible();
    await page.setViewportSize({ width: 390, height: 640 });
    await waitSheetSettled(page);
    const duringOpen = await sheetTop(page);
    await page.keyboard.press("Escape");
    await waitOverlayGone(page);
    await page.getByRole("button", { name: "Open sheet", exact: true }).click();
    await waitSheetSettled(page);
    expect(Math.abs(duringOpen - (await sheetTop(page)))).toBeLessThan(4);
  });

  test("mouse can use a switch, label, row and text box in a part-height sheet", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await enableGlass(page);
    await page.goto("/glass-gallery");
    await expect(page.getByText("Flag on.")).toBeVisible();
    await page.getByRole("button", { name: "Open sheet card" }).click();
    const sheet = page.locator(".g-sheet");
    await expect(sheet).toBeVisible();
    await waitSheetSettled(page);
    expect(await sheetTop(page)).toBeGreaterThan(200);

    const sw = sheet.getByRole("switch", { name: "Sheet notify" });
    await sw.click();
    await expect(sw).toHaveAttribute("aria-checked", "true");
    await sheet.getByText("Notify", { exact: true }).click();
    await expect(sw).toHaveAttribute("aria-checked", "false");

    const row = sheet.getByText("Notifications", { exact: true });
    await row.click();
    await expect(sheet.locator("[data-picked='true']")).toHaveCount(1);

    const field = sheet.getByRole("textbox", { name: "Sheet note" });
    await field.click();
    await field.fill("hello");
    await expect(field).toHaveValue("hello");
    await page.keyboard.press("Escape");
    await waitOverlayGone(page);
  });
});

async function waitMenuSettled(page: Page) {
  const menu = page.locator(".g-menu-popup");
  await expect
    .poll(async () => {
      const first = await menu.evaluate((el) => {
        const box = el.getBoundingClientRect();
        return { h: box.height, w: box.width, t: box.top, b: box.bottom };
      });
      await page.evaluate(
        () =>
          new Promise((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(resolve)),
          ),
      );
      const second = await menu.evaluate((el) => {
        const box = el.getBoundingClientRect();
        return { h: box.height, w: box.width, t: box.top, b: box.bottom };
      });
      return (
        first.h > 40 &&
        Math.abs(first.h - second.h) < 0.6 &&
        Math.abs(first.w - second.w) < 0.4 &&
        Math.abs(first.t - second.t) < 0.6 &&
        Math.abs(first.b - second.b) < 0.6
      );
    })
    .toBe(true);
}
