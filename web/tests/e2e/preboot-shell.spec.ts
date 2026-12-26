import { expect, test } from "./coverage-fixture";

import { BE_URL, waitForBootstrap } from "./helpers";
import { disableGlass, enableGlass, gotoWithGlass } from "./glass-helpers";

test.describe("preboot welcome shell", () => {
  test("server HTML includes the composer placeholder and starts one bootstrap", async ({
    page,
    request,
  }) => {
    const html = await request.get("/");
    expect(html.ok()).toBeTruthy();
    const body = await html.text();
    expect(body).toContain("Message Olune");
    expect(body).toContain("Got an idea?");
    expect(body).not.toContain("Loading Olune");
    const glassBoot = body.indexOf('id="olune-glass-flag"');
    const firstStylesheet = body.indexOf('rel="stylesheet"');
    expect(glassBoot).toBeGreaterThan(-1);
    expect(firstStylesheet).toBeGreaterThan(-1);
    expect(glassBoot).toBeLessThan(firstStylesheet);

    const bootstraps: string[] = [];
    page.on("request", (req) => {
      if (req.method() === "GET" && req.url().includes("/api/bootstrap")) {
        bootstraps.push(req.url());
      }
    });
    await page.goto("/");
    await waitForBootstrap(page);
    expect(bootstraps).toHaveLength(1);
  });

  test("text typed before the app is ready is kept, and send waits", async ({
    page,
  }) => {
    let release: (() => void) | undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route("**/api/bootstrap", async (route) => {
      await held;
      await route.continue();
    });

    await page.goto("/");
    const early = page.getByTestId("preboot-composer-textarea");
    await expect(early).toBeVisible();
    await early.fill("Keep this draft");
    await page.getByTestId("preboot-composer-send").click();
    await expect(page.getByTestId("user-message-text")).toHaveCount(0);

    release?.();
    await waitForBootstrap(page);
    await expect(page.getByTestId("user-message-text")).toContainText(
      "Keep this draft",
      { timeout: 15_000 },
    );
    await expect(page.getByTestId("composer-textarea")).toHaveValue("");
  });

  test("a bootstrap error still offers retry", async ({ page }) => {
    let calls = 0;
    await page.route("**/api/bootstrap", async (route) => {
      calls += 1;
      if (calls === 1) {
        await route.fulfill({
          status: 500,
          contentType: "application/json",
          body: JSON.stringify({
            error: {
              code: "INTERNAL",
              severity: "error",
              title: "Server error",
              body: "boom",
            },
          }),
        });
        return;
      }
      await route.continue();
    });

    await page.goto("/");
    await expect(page.getByRole("button", { name: "Try again" })).toBeVisible({
      timeout: 15_000,
    });
    await page.getByRole("button", { name: "Try again" }).click();
    await waitForBootstrap(page);
    expect(calls).toBeGreaterThan(1);
  });

  test("flag off and flag on both paint the welcome composer", async ({
    page,
  }) => {
    await disableGlass(page);
    await page.goto("/");
    await expect(page.getByPlaceholder("Message Olune…")).toBeVisible();
    await waitForBootstrap(page);

    await enableGlass(page);
    await gotoWithGlass(page);
    await expect(page.getByPlaceholder("Message Olune…")).toBeVisible();
    await waitForBootstrap(page);
  });

  test("a signed-in reload still reaches the composer", async ({ page }) => {
    await page.goto("/");
    await waitForBootstrap(page);
    await page.reload();
    await waitForBootstrap(page);
    await expect(page.getByTestId("composer-textarea")).toBeVisible();
  });
});

test("bootstrap helper still talks to the API origin", async ({ page }) => {
  const response = page.waitForResponse(
    (r) => r.url() === `${BE_URL}/api/bootstrap` && r.request().method() === "GET",
  );
  await page.goto("/");
  expect((await response).status()).toBe(200);
});
