// Default-off brand gate. Production must keep the current Olune name, tab
// title, manifest, and icons until the redesign release flips
// GLASSBELL_RELEASED. The Glassbell value is covered by unit tests of the
// helpers and by a separate flipped-build check, because this suite boots
// against the committed default.

import { expect, test } from "./coverage-fixture";

test.describe("brand gate default", () => {
  test("home metadata, manifest, and visible name stay Olune", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(page).toHaveTitle("Olune — multi-model AI chat");
    await expect(page.locator('meta[name="application-name"]')).toHaveAttribute(
      "content",
      "Olune",
    );
    await expect(
      page.locator('meta[name="apple-mobile-web-app-title"]'),
    ).toHaveAttribute("content", "Olune");
    await expect(page.locator('link[rel="icon"]')).toHaveAttribute(
      "href",
      /\/icon\.png/,
    );
    await expect(page.getByPlaceholder("Message Olune…")).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByText("Olune", { exact: true }).first()).toBeVisible();

    const manifest = await page.request.get("/manifest.webmanifest");
    expect(manifest.ok()).toBe(true);
    const body = (await manifest.json()) as {
      name: string;
      short_name: string;
      icons: Array<{ src: string; purpose?: string }>;
    };
    expect(body.name).toBe("Olune — multi-model AI chat");
    expect(body.short_name).toBe("Olune");
    expect(body.icons.map((icon) => icon.src)).toEqual([
      "/icon-192.png",
      "/icon-512.png",
      "/icon-512-maskable.png",
    ]);
    expect(body.icons.some((icon) => icon.purpose === "monochrome")).toBe(false);
  });

  test("status and not-found titles stay Olune", async ({ page }) => {
    await page.goto("/status");
    await expect(page).toHaveTitle("Platform status · Olune");
    await expect(page.getByRole("link", { name: "Olune home" })).toBeVisible();

    await page.goto("/missing-page");
    await expect(page).toHaveTitle("Page not found · Olune");
    await expect(page.getByRole("link", { name: "Olune home" })).toBeVisible();
  });
});
