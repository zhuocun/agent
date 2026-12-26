// Flagged-UI helpers for area specs. Import from a *-glass.spec.ts file.
// Do not change the unflagged suite.

import { expect, type Page } from "@playwright/test";

export const GLASS_STORAGE_KEY = "olune.glass";

export async function enableGlass(page: Page): Promise<void> {
  await page.addInitScript((key) => {
    window.localStorage.setItem(key, "1");
  }, GLASS_STORAGE_KEY);
}

export async function disableGlass(page: Page): Promise<void> {
  await page.addInitScript((key) => {
    window.localStorage.removeItem(key);
  }, GLASS_STORAGE_KEY);
}

export async function gotoWithGlass(
  page: Page,
  path = "/",
): Promise<void> {
  const url = path.includes("?") ? `${path}&glass=1` : `${path}?glass=1`;
  await page.goto(url);
  await expect(page.locator("html")).toHaveAttribute("data-glass", "");
}

export async function expectGlassOff(page: Page): Promise<void> {
  await expect(page.locator("html")).not.toHaveAttribute("data-glass");
}
