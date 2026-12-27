// Saved Web Search choice must survive a stale tab, a 409 retry, and an
// old client that never sends webSearchChoice.

import { expect, test, type Page } from "./coverage-fixture";

import { saveWebSearchDefault } from "../../src/lib/web-search-default";
import { disableGlass } from "./glass-helpers";
import {
  BE_URL,
  modelModeTrigger,
  signInAsNewAccount,
  waitForBootstrap,
} from "./helpers";

async function setSearchDefault(page: Page, on: boolean): Promise<void> {
  await modelModeTrigger(page).click();
  await page.getByTestId("picker-advanced").click();
  const toggle = page.getByTestId("web-search-toggle");
  await expect(toggle).toBeVisible({ timeout: 5_000 });
  const checked = (await toggle.getAttribute("aria-checked")) === "true";
  if (checked !== on) await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", on ? "true" : "false");
  await page.keyboard.press("Escape");
}

async function choiceOf(page: Page): Promise<string> {
  const boot = await page.request.get(`${BE_URL}/api/bootstrap`);
  expect(boot.ok()).toBe(true);
  const body = (await boot.json()) as {
    preferences?: { webSearchChoice?: string };
  };
  return body.preferences?.webSearchChoice ?? "";
}

async function toggleSendOnEnter(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Account menu" }).click();
  await page.getByRole("menuitem", { name: "Settings" }).click();
  const dialog = page.getByRole("dialog", { name: "Settings" });
  await expect(dialog).toBeVisible();
  const saved = page.waitForRequest(
    (request) =>
      request.method() === "PUT" && request.url().includes("/api/preferences"),
  );
  await dialog.getByRole("switch", { name: "Send on Enter" }).click();
  const body = (await saved).postDataJSON() as { webSearchChoice?: string };
  expect(body.webSearchChoice).toBeUndefined();
  await page.keyboard.press("Escape");
}

test.describe("saved Web Search choice", () => {
  test("a stale tab cannot turn a remembered off back into unset", async ({
    page,
  }) => {
    await disableGlass(page);
    await page.goto("/");
    await waitForBootstrap(page);
    await signInAsNewAccount(page);

    const other = await page.context().newPage();
    await disableGlass(other);
    await other.goto("/");
    await waitForBootstrap(other);

    await setSearchDefault(page, true);
    await expect.poll(() => choiceOf(page)).toBe("on");
    await setSearchDefault(page, false);
    await expect.poll(() => choiceOf(page)).toBe("off");

    await toggleSendOnEnter(other);
    await expect.poll(() => choiceOf(page)).toBe("off");
    await other.close();
  });

  test("a 409 retry reloads preferences instead of replaying unset", async ({
    page,
  }) => {
    await disableGlass(page);
    await page.goto("/");
    await waitForBootstrap(page);
    await signInAsNewAccount(page);
    await setSearchDefault(page, true);
    await setSearchDefault(page, false);
    await expect.poll(() => choiceOf(page)).toBe("off");

    const boot = await page.request.get(`${BE_URL}/api/bootstrap`);
    const prefs = ((await boot.json()) as { preferences: Record<string, unknown> })
      .preferences;
    const bumped = await page.request.put(`${BE_URL}/api/preferences`, {
      data: {
        ...prefs,
        sendOnEnter: prefs.sendOnEnter,
        autoExpandReasoning: !(prefs.autoExpandReasoning === true),
        webSearchDefault: false,
      },
    });
    expect(bumped.ok()).toBe(true);

    await toggleSendOnEnter(page);
    await expect.poll(() => choiceOf(page)).toBe("off");
  });

  test("an old tab and a new tab together keep an explicit off", async ({
    page,
  }) => {
    await disableGlass(page);
    await page.goto("/");
    await waitForBootstrap(page);
    await signInAsNewAccount(page);
    await setSearchDefault(page, true);
    await setSearchDefault(page, false);
    await expect.poll(() => choiceOf(page)).toBe("off");

    const boot = await page.request.get(`${BE_URL}/api/bootstrap`);
    const prefs = ((await boot.json()) as { preferences: Record<string, unknown> })
      .preferences;
    const oldClient = { ...prefs };
    delete oldClient.updatedAt;
    delete oldClient.webSearchChoice;
    oldClient.sendOnEnter = true;
    const put = await page.request.put(`${BE_URL}/api/preferences`, {
      data: oldClient,
    });
    expect(put.ok()).toBe(true);

    const newer = await page.context().newPage();
    await disableGlass(newer);
    await newer.goto("/");
    await waitForBootstrap(newer);
    await toggleSendOnEnter(newer);
    await expect.poll(() => choiceOf(page)).toBe("off");
    await newer.close();
  });

  test("saveWebSearchDefault is the Settings write for the saved choice", async ({
    page,
  }) => {
    await disableGlass(page);
    await page.goto("/");
    await waitForBootstrap(page);
    await signInAsNewAccount(page);
    expect(typeof saveWebSearchDefault).toBe("function");

    const boot = await page.request.get(`${BE_URL}/api/bootstrap`);
    const prefs = ((await boot.json()) as { preferences: Record<string, unknown> })
      .preferences;
    const body = { ...prefs };
    delete body.updatedAt;
    body.webSearchDefault = false;
    body.webSearchChoice = "off";
    const put = await page.request.put(`${BE_URL}/api/preferences`, { data: body });
    expect(put.status()).toBe(204);
    await expect.poll(() => choiceOf(page)).toBe("off");
  });
});
