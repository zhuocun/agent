import { expect, test } from "./coverage-fixture";

import { disableGlass, enableGlass, expectGlassOff } from "./glass-helpers";
import { waitForBootstrap } from "./helpers";

test.describe("glass shell and notices", () => {
  test("flag off keeps the current shell", async ({ page }) => {
    await disableGlass(page);
    await page.goto("/");
    await waitForBootstrap(page);
    await expectGlassOff(page);
    await expect(page.getByTestId("app-shell-glass")).toHaveCount(0);
    await expect(page.getByTestId("composer-textarea")).toBeVisible();
  });

  test("flag on mounts the glass shell and notices", async ({ page }) => {
    await enableGlass(page);
    await page.goto("/?glass=1");
    await waitForBootstrap(page);
    await expect(page.getByTestId("app-shell-glass")).toBeVisible();
    await expect(page.getByRole("link", { name: "Skip to message" })).toHaveCount(1);
    await expect(page.getByRole("button", { name: "Chat menu" })).toBeVisible();
    await expect(page.getByTestId("composer-textarea")).toBeVisible();
  });

  test("gallery shows glass notices and toast", async ({ page }) => {
    await enableGlass(page);
    await page.goto("/glass-gallery");
    await expect(page.getByTestId("offline-banner")).toBeVisible();
    await expect(page.getByTestId("temporary-chat-banner")).toBeVisible();
    await page.getByRole("button", { name: "Show toast" }).click();
    await expect(
      page.getByTestId("toast-glass").getByText("Saved on this device"),
    ).toBeVisible();
    await expect(page.locator("[data-toaster='current']")).toBeHidden();
  });

  test("phone notice and toast match the prototype box", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await enableGlass(page);
    await page.goto("/glass-gallery");
    const notice = page.getByTestId("offline-banner");
    await expect(notice).toBeVisible();
    const noticeBox = await notice.evaluate((node) => {
      const glass = node.closest(".g-notice") ?? node;
      const style = getComputedStyle(node);
      const box = glass.getBoundingClientRect();
      return {
        height: box.height,
        radius: getComputedStyle(glass).borderRadius,
        fontSize: style.fontSize,
        lineHeight: style.lineHeight,
        padding: style.padding,
        gap: style.gap,
      };
    });
    expect(noticeBox.height).toBeGreaterThanOrEqual(45);
    expect(noticeBox.height).toBeLessThanOrEqual(47);
    expect(noticeBox.radius).toBe("23px");
    expect(noticeBox.fontSize).toBe("15px");
    expect(noticeBox.lineHeight).toBe("19px");
    expect(noticeBox.padding).toBe("0px 6px 0px 16px");
    expect(noticeBox.gap).toBe("8px");

    await page.getByRole("button", { name: "Show toast" }).click();
    const toast = page.getByTestId("toast-glass").locator(".g-toast");
    await expect(toast).toBeVisible();
    await expect
      .poll(async () => toast.evaluate((node) => node.getBoundingClientRect().height))
      .toBeGreaterThanOrEqual(45);
    const toastBox = await toast.evaluate((node) => {
      const body = node.querySelector(".g-toast-body");
      const style = body ? getComputedStyle(body) : getComputedStyle(node);
      return {
        height: node.getBoundingClientRect().height,
        radius: getComputedStyle(node).borderRadius,
        fontSize: style.fontSize,
        lineHeight: style.lineHeight,
        padding: style.padding,
      };
    });
    expect(toastBox.height).toBeLessThanOrEqual(47);
    expect(toastBox.radius).toBe("23px");
    expect(toastBox.fontSize).toBe("15px");
    expect(toastBox.lineHeight).toBe("19px");
    expect(toastBox.padding).toBe("0px 6px 0px 16px");
  });

  test("wide mouse notice and toast match the prototype box", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await enableGlass(page);
    await page.goto("/glass-gallery");
    const notice = page.getByTestId("offline-banner");
    await expect(notice).toBeVisible();
    const noticeBox = await notice.evaluate((node) => {
      const glass = node.closest(".g-notice") ?? node;
      return {
        height: glass.getBoundingClientRect().height,
        radius: getComputedStyle(glass).borderRadius,
      };
    });
    expect(noticeBox.height).toBeGreaterThanOrEqual(43);
    expect(noticeBox.height).toBeLessThanOrEqual(45);
    expect(noticeBox.radius).toBe("22px");

    await page.getByRole("button", { name: "Show action toast" }).click();
    const toast = page.getByTestId("toast-glass");
    await expect(toast.getByRole("button", { name: "Dismiss" })).toBeVisible();
    await expect(toast.getByRole("button", { name: "Retry" })).toBeVisible();
    const mini = toast.getByRole("button", { name: "Retry" });
    await expect(mini).toHaveCSS("height", "36px");
    await expect(mini).toHaveCSS("font-weight", "600");
    await expect(mini).toHaveCSS("font-size", "15px");
  });

  test("plain toast leaves after 3.2 s and waits while hovered", async ({
    page,
  }) => {
    await enableGlass(page);
    await page.goto("/glass-gallery");
    await page.getByRole("button", { name: "Show toast" }).click();
    const toast = page.getByTestId("toast-glass").getByText("Saved on this device");
    await expect(toast).toBeVisible();
    await toast.hover();
    await page.waitForTimeout(3400);
    await expect(toast).toBeVisible();
    await page.mouse.move(0, 0);
    await expect(toast).toBeHidden({ timeout: 4000 });
  });

  test("skip link focuses the composer", async ({ page }) => {
    await enableGlass(page);
    await page.goto("/?glass=1");
    await waitForBootstrap(page);
    await page.getByRole("link", { name: "Skip to message" }).focus();
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("composer-textarea")).toBeFocused();
  });
});
