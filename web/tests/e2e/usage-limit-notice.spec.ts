import { expect, test, type Page } from "./coverage-fixture";

import { waitForBootstrap } from "./helpers";

async function mockUsage(
  page: Page,
  usage: Record<string, unknown>,
): Promise<void> {
  await page.route("**/api/bootstrap", async (route) => {
    const response = await route.fetch();
    const body = (await response.json()) as { usage: Record<string, unknown> };
    body.usage = { ...body.usage, isByok: false, ...usage };
    await route.fulfill({ response, json: body });
  });
}

test.describe("usage limit notice", () => {
  test("shows from 80% on the working surface and stays clear of the thread", async ({
    page,
  }) => {
    await mockUsage(page, {
      used: 80,
      limit: 100,
      monthlySpendUsd: 8,
      monthlyQuotaUsd: 10,
      effectiveQuotaUsd: 10,
      warning: {
        code: "PLATFORM_BUDGET_WARNING",
        severity: "warning",
        title: "Approaching your budget",
        body: "You've used about 80% of your usage budget for this period.",
        actions: [{ label: "View usage", kind: "open_settings" }],
        meta: { percent: 80 },
      },
    });
    await page.goto("/");
    await waitForBootstrap(page);

    const banner = page.getByTestId("usage-limit-banner");
    await expect(banner).toBeVisible();
    await expect(banner).toContainText("Approaching your budget");
    await expect(banner.getByRole("button", { name: "View usage" })).toBeVisible();
    await expect(banner.getByRole("button", { name: "Add your key" })).toHaveCount(
      0,
    );
    await expect(page.getByTestId("composer-send-blocked")).toHaveCount(0);

    await page.getByTestId("composer-textarea").fill("Usage notice pad");
    await page.getByTestId("composer-send").click();
    await expect(page.getByTestId("user-message-text").first()).toBeVisible();
    await expect
      .poll(async () => {
        await page.locator(".chat-scroll").evaluate((el) => {
          el.scrollTop = 0;
        });
        const bannerBox = await banner.boundingBox();
        const messageBox = await page
          .getByTestId("user-message-text")
          .first()
          .boundingBox();
        if (!bannerBox || !messageBox) return false;
        return bannerBox.y + bannerBox.height <= messageBox.y + 1;
      })
      .toBe(true);
  });

  test("stays silent at 79%", async ({ page }) => {
    await mockUsage(page, { used: 79, limit: 100 });
    await page.goto("/");
    await waitForBootstrap(page);
    await expect(page.getByTestId("usage-limit-banner")).toHaveCount(0);
  });

  test("offers a continue path at 95%", async ({ page }) => {
    await mockUsage(page, { used: 95, limit: 100 });
    await page.goto("/");
    await waitForBootstrap(page);
    const banner = page.getByTestId("usage-limit-banner");
    await expect(banner).toBeVisible();
    await expect(banner.getByRole("button", { name: "Use Fast" })).toBeVisible();
    await expect(
      banner.getByRole("button", { name: "Add your key" }),
    ).toBeVisible();
    await expect(page.getByTestId("composer-send-blocked")).toHaveCount(0);
  });

  test("blocks send at 100% with the reason and no provider call", async ({
    page,
  }) => {
    await mockUsage(page, {
      used: 100,
      limit: 100,
      warning: {
        code: "PLATFORM_BUDGET_SOFT_CAP",
        severity: "warning",
        title: "Budget reached",
        body: "You've reached your usage budget for this period.",
        meta: { percent: 100 },
      },
    });
    await page.goto("/");
    await waitForBootstrap(page);
    await expect(page.getByTestId("usage-limit-banner")).toContainText(
      "Budget reached",
    );
    await expect(page.getByTestId("composer-send-blocked")).toBeVisible();

    let sent = false;
    page.on("request", (request) => {
      if (request.method() === "POST" && request.url().includes("/messages")) {
        sent = true;
      }
    });
    await page.getByTestId("composer-textarea").fill("should not send");
    await expect(page.getByTestId("composer-send")).toBeDisabled();
    await page.getByTestId("composer-send").click({ force: true });
    await page.waitForTimeout(400);
    expect(sent).toBe(false);
  });

  test("coexists with temporary, offline and degraded banners", async ({
    page,
    context,
  }) => {
    await mockUsage(page, { used: 80, limit: 100 });
    await page.route("**/api/status", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          status: "degraded",
          windowSeconds: 300,
          sampleSize: 120,
          errorCount: 40,
          updatedAt: new Date().toISOString(),
        }),
      });
    });
    await page.goto("/");
    await waitForBootstrap(page);
    await expect(page.getByTestId("degraded-status-banner")).toBeVisible();
    await page.getByRole("button", { name: "Chat menu" }).first().click();
    await page.getByRole("menuitemcheckbox", { name: "Temporary chat" }).click();

    await expect(page.getByTestId("usage-limit-banner")).toBeVisible();
    await expect(page.getByTestId("temporary-chat-banner")).toBeVisible();
    await expect(page.getByTestId("degraded-status-banner")).toBeVisible();

    await context.setOffline(true);
    await expect(page.getByTestId("usage-limit-banner")).toBeVisible();
    await expect(page.getByTestId("temporary-chat-banner")).toBeVisible();
    await expect(page.getByTestId("offline-banner")).toBeVisible();
    await expect(page.getByTestId("temporary-chat-banner")).toContainText(
      "won't be saved",
    );
  });
});

