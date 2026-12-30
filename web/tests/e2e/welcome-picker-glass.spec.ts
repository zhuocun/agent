import {
  expect,
  test,
  type Locator,
  type Page,
  type Request,
} from "./coverage-fixture";

import {
  disableGlass,
  enableGlass,
  expectGlassOff,
  gotoWithGlass,
  holdScript,
} from "./glass-helpers";
import { createAccount, waitForBootstrap } from "./helpers";

async function waitForWelcomeGlass(page: Page): Promise<void> {
  await expect(
    page.locator('[data-glass-mount="welcome-screen-glass"]'),
  ).toBeAttached({ timeout: 15_000 });
}

// A panel opened before the glass picker arrives is the current one, and it
// stays until it closes.
async function waitForPickerGlass(page: Page): Promise<void> {
  await expect(
    page.locator('[data-glass-mount="model-mode-picker-glass"]'),
  ).toBeAttached({ timeout: 15_000 });
}

// A wide new chat has a toolbar button; the phone has it in the Chat menu.
async function startTemporaryChat(page: Page): Promise<void> {
  if (page.viewportSize()!.width >= 768) {
    await page.getByRole("button", { name: "Temporary chat" }).click();
    return;
  }
  await page.getByRole("button", { name: "Chat menu" }).click();
  await page.getByRole("menuitemcheckbox", { name: "Temporary chat" }).click();
}

test.describe("glass new chat and model picker", () => {
  test("flag off keeps the current welcome and picker", async ({ page }) => {
    await disableGlass(page);
    await page.goto("/");
    await waitForBootstrap(page);
    await expectGlassOff(page);
    await expect(page.locator("[data-glass-mount]")).toHaveCount(0);
    await expect(page.getByRole("heading", { name: /Got an idea/ })).toBeVisible();
    await expect(
      page.getByRole("list", { name: "Suggested prompts" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: /Connect your API key/ }),
    ).toBeVisible();
    await page.locator('[data-testid="model-mode-trigger"]:visible').click();
    await expect(page.getByTestId("picker-advanced")).toBeVisible();
  });

  test("flag on shows the greeting, notice, and no suggestions", async ({
    page,
  }) => {
    await enableGlass(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await waitForWelcomeGlass(page);

    await expect(
      page.getByRole("heading", { name: "Got an idea?", level: 1 }),
    ).toBeVisible();
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
    await expect(page.getByTestId("ai-interaction-disclosure")).toHaveText(
      "Glassbell is an AI assistant and can make mistakes. Check important information.",
    );
    await expect(
      page.getByRole("list", { name: "Suggested prompts" }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: /Connect your API key/ }),
    ).toHaveCount(0);
    await expect(page.locator(".g-welcome-bell")).toHaveCount(1);
  });

  test("the AI notice stays on a later new chat", async ({ page }) => {
    await enableGlass(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await waitForWelcomeGlass(page);
    await expect(page.getByTestId("ai-interaction-disclosure")).toBeVisible();

    await page.getByTestId("composer-textarea").fill("Keep the notice");
    await page.getByTestId("composer-send").click();
    await expect(page.getByTestId("user-message-text").first()).toBeVisible();
    await expect(page.getByTestId("ai-interaction-disclosure")).toHaveCount(0);

    await page.getByTestId("sidebar-new-chat").click();
    await waitForWelcomeGlass(page);
    await expect(page.getByTestId("ai-interaction-disclosure")).toBeVisible();
  });

  test("the picker title is Model", async ({ page }) => {
    await enableGlass(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await waitForWelcomeGlass(page);

    await waitForPickerGlass(page);
    await page.locator('[data-testid="model-mode-trigger"]:visible').click();
    await expect(page.getByRole("heading", { name: "Model" })).toBeVisible();
    await expect(page.getByText("Model and reasoning")).toHaveCount(0);
    await expect(page.getByTestId("picker-advanced")).toHaveCount(0);
    await expect(page.getByTestId("web-search-toggle")).toHaveCount(0);
    await expect(page.getByTestId("json-mode-toggle")).toHaveCount(0);
    await expect(page.getByTestId("deep-research-toggle")).toHaveCount(0);
  });

  test("a temporary new chat replaces the greeting", async ({ page }) => {
    await enableGlass(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await waitForWelcomeGlass(page);
    await startTemporaryChat(page);

    await expect(
      page.getByRole("heading", { name: "Temporary Chat", level: 1 }),
    ).toBeVisible();
    await expect(page.getByTestId("ai-interaction-disclosure")).toBeVisible();
    await expect(
      page.getByRole("heading", { name: /Got an idea/ }),
    ).toHaveCount(0);
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);

    await startTemporaryChat(page);
    await expect(
      page.getByRole("heading", { name: "Got an idea?", level: 1 }),
    ).toBeVisible();
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
  });

  test("phone Turn Off leaves temporary chat", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await enableGlass(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await waitForWelcomeGlass(page);
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
    await startTemporaryChat(page);

    await expect(
      page.getByRole("heading", { name: "Temporary Chat", level: 1 }),
    ).toBeVisible();
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
    await page
      .locator(".g-welcome")
      .getByRole("button", { name: "Turn Off", exact: true })
      .click();
    await expect(
      page.getByRole("heading", { name: "Got an idea?", level: 1 }),
    ).toBeVisible();
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
  });

  test("phone Turn Off asks before discarding a draft and a file", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await enableGlass(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await waitForWelcomeGlass(page);
    await startTemporaryChat(page);

    const field = page.getByTestId("composer-textarea");
    await field.fill("Keep these words");
    await page
      .locator('input[type="file"]')
      .first()
      .setInputFiles({
        name: "notes.txt",
        mimeType: "text/plain",
        buffer: Buffer.from("notes"),
      });
    const file = page.getByRole("button", { name: "Remove notes.txt" });
    await expect(file).toBeVisible();

    const turnOff = page
      .locator(".g-welcome")
      .getByRole("button", { name: "Turn Off", exact: true });
    const dialog = page.getByRole("dialog", { name: "Discard this message?" });
    await turnOff.click();
    await expect(dialog).toBeVisible();
    await page.getByRole("button", { name: "Keep Editing" }).click();
    await expect(field).toHaveValue("Keep these words");
    await expect(file).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Temporary Chat", level: 1 }),
    ).toBeVisible();

    await turnOff.click();
    await page.getByTestId("discard-temporary-draft").click();
    await expect(
      page.getByRole("heading", { name: "Got an idea?", level: 1 }),
    ).toBeVisible();
    await expect(field).toHaveValue("");
    await expect(file).toHaveCount(0);
  });

  for (const viewport of [
    { width: 820, height: 1180 },
    { width: 1280, height: 800 },
  ]) {
    test(`a long draft grows the composer downward at ${viewport.width}`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      await enableGlass(page);
      await gotoWithGlass(page);
      await waitForBootstrap(page);
      await waitForWelcomeGlass(page);
      await expect(
        page.locator('[data-glass-mount="composer-glass"]'),
      ).toBeAttached();

      const card = page.locator(".g-composer-card");
      const heading = page.getByRole("heading", { level: 1 });
      // The composer has docked into the welcome screen once it is fixed there.
      await expect(page.locator('[data-home="true"]')).toBeAttached();
      const restingCard = (await card.boundingBox())!;
      const restingHeading = (await heading.boundingBox())!;

      await page
        .getByTestId("composer-textarea")
        .fill(Array.from({ length: 40 }, (_, i) => `line ${i}`).join("\n"));
      await expect
        .poll(async () => (await card.boundingBox())!.height)
        .toBeGreaterThan(restingCard.height + 200);

      await expect
        .poll(async () =>
          Math.abs((await card.boundingBox())!.y - restingCard.y),
        )
        .toBeLessThan(2);
      expect(
        Math.abs((await heading.boundingBox())!.y - restingHeading.y),
      ).toBeLessThan(2);
      const grown = (await card.boundingBox())!;
      const notice = (await page
        .getByTestId("ai-interaction-disclosure")
        .boundingBox())!;
      expect(grown.y + grown.height).toBeLessThanOrEqual(notice.y);
    });
  }

  test("Send stays disabled until the app is ready", async ({ page }) => {
    let release: (() => void) | undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route("**/api/bootstrap", async (route) => {
      await held;
      await route.continue();
    });
    await enableGlass(page);
    await page.goto("/?glass=1");
    await expect(page.getByTestId("composer-textarea")).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByTestId("composer-send")).toBeDisabled();
    release?.();
    await waitForBootstrap(page);
    await waitForWelcomeGlass(page);
  });

  test("model radios move with arrows and name the visible text", async ({
    page,
  }) => {
    // A guest has one model to choose, so this needs an account.
    await createAccount(page);
    await enableGlass(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await waitForWelcomeGlass(page);

    await waitForPickerGlass(page);
    await page.locator('[data-testid="model-mode-trigger"]:visible').click();
    const group = page.getByRole("radiogroup", { name: "Model" });
    await expect(group).toBeVisible();
    await expectRadioGroupKeyboard(group);
  });

  test("the wide picker shows every effort's full word", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await enableGlass(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await waitForWelcomeGlass(page);

    await waitForPickerGlass(page);
    await page.locator('[data-testid="model-mode-trigger"]:visible').click();
    await expect(page.getByRole("heading", { name: "Model" })).toBeVisible();
    const efforts = page
      .getByRole("radiogroup", { name: "Effort" })
      .getByRole("radio");
    await expect(efforts).toHaveText(["Instant", "Low", "High", "Max"]);
    for (const effort of await efforts.all()) {
      await expect(effort).toBeVisible();
      const clipped = await effort.evaluate(
        (node) => node.scrollWidth > node.clientWidth + 1,
      );
      expect(clipped).toBe(false);
    }
  });
});

async function expectRadioGroupKeyboard(
  group: ReturnType<Page["getByRole"]>,
): Promise<void> {
  const radios = group.getByRole("radio");
  await expect(radios).toHaveCount(2);
  const tabStops = await radios.evaluateAll((nodes) =>
    nodes.map((node) => (node as HTMLElement).tabIndex),
  );
  expect(tabStops.filter((value) => value === 0)).toHaveLength(1);

  const flash = radios.nth(0);
  const pro = radios.nth(1);
  await flash.focus();
  await expect(flash).toBeFocused();
  await flash.press("ArrowDown");
  await expect(pro).toBeFocused();
  await expect(pro).toHaveAttribute("aria-checked", "true");
  await expect(flash).toHaveAttribute("aria-checked", "false");

  const proName = ((await pro.getAttribute("aria-label")) ?? "").trim();
  const proText = ((await pro.innerText()) ?? "").replace(/\s+/g, " ").trim();
  expect(proName === "DeepSeek V4 Pro").toBe(false);
  expect(proText.startsWith("DeepSeek V4 Pro")).toBe(true);
  expect(proText.length).toBeGreaterThan("DeepSeek V4 Pro".length);
  await expect(pro).toHaveAccessibleName(proText);
}

// Text against the most common colour behind it, read from the painted pixels,
// so anything drawn over the text counts.
async function paintedContrast(page: Page, target: Locator): Promise<number> {
  const png = (await target.screenshot()).toString("base64");
  return page.evaluate(async (data) => {
    const image = new Image();
    image.src = `data:image/png;base64,${data}`;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = image.width;
    canvas.height = image.height;
    const context = canvas.getContext("2d")!;
    context.drawImage(image, 0, 0);
    const { data: rgba } = context.getImageData(0, 0, image.width, image.height);
    const luminances: number[] = [];
    const counts = new Map<number, number>();
    for (let i = 0; i < rgba.length; i += 4) {
      const [r, g, b] = [rgba[i], rgba[i + 1], rgba[i + 2]].map((value) => {
        const c = value / 255;
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      });
      const light = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      luminances.push(light);
      counts.set(light, (counts.get(light) ?? 0) + 1);
    }
    const ground = [...counts].sort((a, b) => b[1] - a[1])[0][0];
    // The sixth darkest pixel is solid ink, not a stray.
    const ink = luminances.sort((a, b) => a - b)[5];
    return (ground + 0.05) / (ink + 0.05);
  }, png);
}

test.describe("glass new chat finish", () => {
  test.use({ deviceScaleFactor: 2, colorScheme: "light" });

  for (const viewport of [
    { width: 820, height: 1180 },
    { width: 1280, height: 800 },
  ]) {
    test(`the AI notice reads clearly at ${viewport.width}`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await enableGlass(page);
      await gotoWithGlass(page);
      await waitForBootstrap(page);
      await waitForWelcomeGlass(page);
      const notice = page.getByTestId("ai-interaction-disclosure");
      await expect
        .poll(() => paintedContrast(page, notice))
        .toBeGreaterThanOrEqual(4.5);
    });
  }

  test("a scrolled Model panel keeps its title and glass in place", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 820, height: 500 });
    await enableGlass(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await waitForWelcomeGlass(page);
    await waitForPickerGlass(page);
    await page.locator('[data-testid="model-mode-trigger"]:visible').click();

    const panel = page.locator(".g-pop");
    const title = panel.getByRole("heading", { name: "Model" });
    const glass = panel.locator(":scope > .fx");
    await expect(title).toBeVisible();
    // Let the panel finish opening before recording where things sit.
    await expect
      .poll(async () => {
        const before = await title.boundingBox();
        await page.waitForTimeout(100);
        return Math.abs((await title.boundingBox())!.y - before!.y);
      })
      .toBe(0);
    const titleBefore = (await title.boundingBox())!;
    const glassBefore = (await glass.boundingBox())!;

    await panel.hover();
    await page.mouse.wheel(0, 2000);
    await expect
      .poll(() => panel.locator(".g-pane").evaluate((node) => node.scrollTop))
      .toBeGreaterThan(0);
    expect((await title.boundingBox())!.y).toBe(titleBefore.y);
    expect((await glass.boundingBox())!.y).toBe(glassBefore.y);
    expect(await panel.evaluate((node) => node.scrollTop)).toBe(0);
  });

  test("the first send fades the greeting out", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await enableGlass(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await waitForWelcomeGlass(page);
    await page.getByTestId("composer-textarea").fill("Fade out");
    await page.evaluate(() => {
      const seen: number[] = [];
      (window as unknown as { fade: number[] }).fade = seen;
      const sample = () => {
        const welcome = document.querySelector(".g-welcome");
        if (welcome) seen.push(Number(getComputedStyle(welcome).opacity));
        requestAnimationFrame(sample);
      };
      sample();
    });
    await page.getByTestId("composer-send").click();
    await expect(page.locator(".g-welcome")).toHaveCount(0);
    const fade = await page.evaluate(
      () => (window as unknown as { fade: number[] }).fade,
    );
    expect(fade.some((value) => value > 0.05 && value < 0.95)).toBe(true);
  });
});

// The largest text size, where the new chat no longer fits its window.
test.describe("glass new chat at the largest text size", () => {
  async function open(page: Page, width: number, height: number) {
    await page.setViewportSize({ width, height });
    await enableGlass(page);
    await gotoWithGlass(page, "/?text=AX5");
    await waitForBootstrap(page);
    await expect(
      page.locator('[data-glass-mount="welcome-screen-glass"]'),
    ).toBeAttached({ timeout: 15_000 });
    await expect(
      page.locator('[data-glass-mount="composer-glass"]'),
    ).toBeAttached();
    await page.addStyleTag({ content: "nextjs-portal{display:none!important}" });
  }

  const box = async (target: Locator) => (await target.boundingBox())!;

  async function scrollToEnd(page: Page) {
    await page.locator(".g-welcome").evaluate((node) => {
      const scroller = node.parentElement!;
      scroller.scrollTop = scroller.scrollHeight;
    });
  }

  test("the offline notice does not cover the greeting", async ({
    page,
    context,
  }) => {
    await open(page, 768, 480);
    await context.setOffline(true);
    const notice = page.getByRole("status").filter({ hasText: /offline/i });
    await expect(notice).toBeVisible();
    await expect
      .poll(async () => {
        const bell = await box(page.locator(".g-welcome-bell"));
        const banner = await box(notice);
        return bell.y - (banner.y + banner.height);
      })
      .toBeGreaterThanOrEqual(0);
  });

  // `shift` is how far the greeting may move when the glass notice, 52 px tall
  // on a phone and 48 px wide, replaces the 48 px plain one.
  for (const { width, shift, glassSpace } of [
    { width: 390, shift: 4, glassSpace: "52px" },
    { width: 1280, shift: 0, glassSpace: "48px" },
  ]) {
    test(`the plain offline notice does not cover the greeting at ${width}`, async ({
      page,
      context,
    }) => {
      // The glass notice's script has not arrived when the network drops.
      let release: () => void = () => {};
      const held = new Promise<void>((resolve) => {
        release = resolve;
      });
      await page.route(/offline-banner-glass.*\.js/, async (route) => {
        await held;
        // Fetched outside the page, which is offline by now.
        await route.fulfill({ response: await route.fetch() });
      });
      const loading = new Set<Request>();
      page.on("request", (request) => {
        const url = request.url();
        if (
          request.resourceType() === "script" &&
          !url.includes("offline-banner-glass")
        ) {
          loading.add(request);
        }
      });
      page.on("requestfinished", (request) => loading.delete(request));
      page.on("requestfailed", (request) => loading.delete(request));
      await open(page, width, 480);
      // A script that fails once the network drops also strands the ones still
      // loading, the held notice among them. Let the idle preload of the
      // overlays finish first.
      await page.waitForFunction(() =>
        performance
          .getEntriesByType("resource")
          .some((entry) => entry.name.includes("checkbox-impl")),
      );
      await expect.poll(() => loading.size).toBe(0);
      await context.setOffline(true);
      const notice = page.getByTestId("offline-banner");
      const bell = page.locator(".g-welcome-bell");
      const card = page.locator(".g-composer-card");
      const gap = async () => {
        const banner = await box(notice);
        return (await box(bell)).y - (banner.y + banner.height);
      };
      await expect(notice).toBeVisible();
      await expect(page.locator(".g-notice-slot")).toHaveCount(0);
      await expect.poll(gap).toBeGreaterThanOrEqual(0);

      const greetingBefore = (await box(bell)).y;
      const cardBefore = await box(card);
      release();
      await expect(page.locator(".g-notice-slot")).toBeAttached();
      await expect(page.locator("html")).toHaveCSS("--nt", glassSpace);
      await expect.poll(gap).toBeGreaterThanOrEqual(0);
      expect(
        Math.abs((await box(bell)).y - greetingBefore),
      ).toBeLessThanOrEqual(shift);
      expect(await box(card)).toEqual(cardBefore);

      await context.setOffline(false);
      await expect(notice).toHaveCount(0);
      await expect(page.locator("html")).toHaveCSS("--nt", "0px");
    });
  }

  for (const width of [390, 1280]) {
    test(`a toast stays under the plain offline notice at ${width}`, async ({
      page,
      context,
    }) => {
      await page.route(/offline-banner-glass.*\.js/, () => {});
      // A send that fails leaves a toast up until it is dismissed.
      await page.route(/\/api\/conversations$/, async (route) => {
        if (route.request().method() !== "POST") return route.continue();
        await route.fulfill({ status: 500, json: { title: "Injected failure" } });
      });
      await open(page, width, 844);
      await page.getByTestId("composer-textarea").fill("This send will fail");
      await page.getByTestId("composer-send").click();
      const toast = page.getByTestId("toast-glass");
      await expect(toast).toBeVisible();

      await context.setOffline(true);
      const notice = page.getByTestId("offline-banner");
      await expect(notice).toBeVisible();
      await expect(page.locator(".g-notice-slot")).toHaveCount(0);
      await expect
        .poll(async () => {
          const banner = await box(notice);
          return (await box(toast)).y - (banner.y + banner.height);
        })
        .toBeGreaterThanOrEqual(0);
    });
  }

  test("a long draft with files keeps the composer below the toolbar", async ({
    page,
  }) => {
    await open(page, 768, 480);
    const card = page.locator(".g-composer-card");
    await page
      .getByTestId("composer-textarea")
      .fill(Array(30).fill("line of text").join("\n"));
    await page
      .locator('input[type="file"]')
      .first()
      .setInputFiles(
        [1, 2, 3, 4].map((n) => ({
          name: `f${n}.txt`,
          mimeType: "text/plain",
          buffer: Buffer.from("a"),
        })),
      );
    await expect(card.getByRole("button", { name: "Remove f4.txt" })).toBeAttached();
    // Before any scrolling, Send is wholly inside the window.
    await expect(page.getByTestId("composer-send")).toBeInViewport({
      ratio: 1,
    });
    await scrollToEnd(page);
    const toolbar = await box(page.locator(".g-toolbar"));
    await expect
      .poll(async () => (await box(card)).y)
      .toBeGreaterThanOrEqual(toolbar.y + toolbar.height - 0.5);
  });

  test.describe("on a touch phone", () => {
    // Touch gets the larger type scale, where the text outgrows the screen.
    test.use({ hasTouch: true, isMobile: true });

    test("a temporary chat can be read from title to notice", async ({
      page,
    }) => {
      await open(page, 390, 844);
      await startTemporaryChat(page);
      const title = page.getByRole("heading", {
        name: "Temporary Chat",
        level: 1,
      });
      await expect(title).toBeVisible();
      const toolbar = await box(page.locator(".g-toolbar"));
      await expect
        .poll(async () => (await box(title)).y)
        .toBeGreaterThanOrEqual(toolbar.y + toolbar.height);
      await scrollToEnd(page);
      await expect
        .poll(async () => {
          const notice = await box(
            page.getByTestId("ai-interaction-disclosure"),
          );
          const card = await box(page.locator(".g-composer-card"));
          return card.y - (notice.y + notice.height);
        })
        .toBeGreaterThanOrEqual(0);
    });
  });
});

test.describe("glass picker arriving while the current one is in use", () => {
  // Compare's script publishes the new picker too, so it is held back with the
  // picker's own wherever the current one has to be on screen.
  const holdCompare = (page: Page) => holdScript(page, "compare-view-glass");

  for (const width of [1280, 390] as const) {
    test(`an open panel stays until it closes at ${width}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await holdCompare(page);
      const release = await holdScript(page, "model-mode-picker-glass");
      await gotoWithGlass(page);
      await waitForBootstrap(page);
      const glass = page.locator('[data-glass-mount="model-mode-picker-glass"]');
      await page.locator('[data-testid="model-mode-trigger"]:visible').click();
      const panel = page.getByTestId("picker-advanced");
      await expect(panel).toBeVisible();
      await release();
      await expect(panel).toBeVisible();
      await expect(glass).toHaveCount(0);

      await page.keyboard.press("Escape");
      await expect(glass).toBeAttached();
    });

    test(`a held button still opens a panel at ${width}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await holdCompare(page);
      const release = await holdScript(page, "model-mode-picker-glass");
      await gotoWithGlass(page);
      await waitForBootstrap(page);
      await page.locator('[data-testid="model-mode-trigger"]:visible').hover();
      await page.mouse.down();
      await release();
      await page.mouse.up();
      await expect(page.getByTestId("picker-advanced")).toBeVisible();
    });

    test(`a held button still opens a panel as the composer arrives at ${width}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 844 });
      await holdCompare(page);
      await holdScript(page, "model-mode-picker-glass");
      const release = await holdScript(page, "composer-glass");
      await gotoWithGlass(page);
      await waitForBootstrap(page);
      const glass = page.locator('[data-glass-mount="composer-glass"]');
      await expect(glass).toHaveCount(0);
      await page.locator('[data-testid="model-mode-trigger"]:visible').hover();
      await page.mouse.down();
      await release();
      await page.mouse.up();
      await expect(page.getByTestId("picker-advanced")).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(glass).toBeAttached();
    });

    test(`focus stays on the button after the picker swaps at ${width}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 844 });
      await holdCompare(page);
      const release = await holdScript(page, "model-mode-picker-glass");
      await gotoWithGlass(page);
      await waitForBootstrap(page);
      const trigger = page.locator('[data-testid="model-mode-trigger"]:visible');
      // The panel's code can take longer to load than the panel is waited for,
      // so press Enter only once the button that opens it is in place.
      await expect(trigger).toHaveAttribute("id", /^base-ui-/, {
        timeout: 15_000,
      });
      await trigger.focus();
      await page.keyboard.press("Enter");
      const panel = page.getByTestId("picker-advanced");
      await expect(panel).toBeVisible();
      await release();
      await page.keyboard.press("Escape");
      await expect(
        page.locator('[data-glass-mount="model-mode-picker-glass"]'),
      ).toBeAttached();
      await expect(trigger).toBeFocused();
    });

    test(`Compare's script leaves an open panel in place at ${width}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 844 });
      await holdScript(page, "model-mode-picker-glass");
      const release = await holdCompare(page);
      await gotoWithGlass(page);
      await waitForBootstrap(page);
      const glass = page.locator('[data-glass-mount="model-mode-picker-glass"]');
      await page.locator('[data-testid="model-mode-trigger"]:visible').click();
      const panel = page.getByTestId("picker-advanced");
      await expect(panel).toBeVisible();
      await release();
      await expect(panel).toBeVisible();
      await expect(glass).toHaveCount(0);

      await page.keyboard.press("Escape");
      await expect(glass).toBeAttached();
    });

    test(`a held button still opens a panel as Compare's script lands at ${width}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 844 });
      await holdScript(page, "model-mode-picker-glass");
      const release = await holdCompare(page);
      await gotoWithGlass(page);
      await waitForBootstrap(page);
      await page.locator('[data-testid="model-mode-trigger"]:visible').hover();
      await page.mouse.down();
      await release();
      await page.mouse.up();
      await expect(page.getByTestId("picker-advanced")).toBeVisible();
    });
  }
});

test.describe("glass new chat toolbar and spacing", () => {
  async function open(page: Page, width: number, height: number) {
    await page.setViewportSize({ width, height });
    await enableGlass(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await waitForWelcomeGlass(page);
    await expect(
      page.locator('[data-glass-mount="composer-glass"]'),
    ).toBeAttached();
  }

  for (const width of [820, 1280]) {
    test(`a wide new chat has temporary chat and compare at ${width}`, async ({
      page,
    }) => {
      await open(page, width, 900);
      const toolbar = page.locator(".g-toolbar");
      const temporary = toolbar.getByRole("button", { name: "Temporary chat" });
      const menu = toolbar.getByRole("button", { name: "Chat menu" });
      await expect(temporary).toHaveAttribute("aria-pressed", "false");
      await expect(
        toolbar.getByRole("button", { name: "Compare models" }),
      ).toBeVisible();
      await expect(menu).toHaveCount(0);

      await temporary.click();
      await expect(temporary).toHaveAttribute("aria-pressed", "true");
      await temporary.click();
      await expect(temporary).toHaveAttribute("aria-pressed", "false");

      const compare = toolbar.getByRole("button", { name: "Compare models" });
      const close = toolbar.getByRole("button", { name: "Close Compare" });
      await compare.focus();
      await page.keyboard.press("Enter");
      await expect(close).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(compare).toBeFocused();

      // A chat with messages keeps Compare in its menu.
      await page.getByTestId("composer-textarea").fill("Fill the chat");
      await page.getByTestId("composer-send").click();
      await expect(temporary).toHaveCount(0);
      await menu.focus();
      await page.keyboard.press("Enter");
      const item = page.getByRole("menuitem", { name: "Compare Models" });
      await item.focus();
      await page.keyboard.press("Enter");
      await expect(close).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(menu).toBeFocused();
    });
  }

  test("the composer sits 26 px under the greeting on a wide screen", async ({
    page,
  }) => {
    await open(page, 1280, 800);
    await expect(page.locator('[data-home="true"]')).toBeAttached();
    await expect
      .poll(async () => {
        const title = (await page
          .getByRole("heading", { level: 1 })
          .boundingBox())!;
        const card = (await page.locator(".g-composer-card").boundingBox())!;
        return Math.round(card.y - (title.y + title.height));
      })
      .toBe(26);
  });

  test("the composer sits 28 px under the notice on a phone", async ({
    page,
  }) => {
    await open(page, 390, 844);
    await expect
      .poll(async () => {
        const notice = (await page
          .getByTestId("ai-interaction-disclosure")
          .boundingBox())!;
        const card = (await page.locator(".g-composer-card").boundingBox())!;
        return Math.round(card.y - (notice.y + notice.height));
      })
      .toBe(28);
  });

  for (const width of [390, 820, 1280]) {
    test(`a temporary chat with messages says Not saved at ${width}`, async ({
      page,
      context,
    }) => {
      await open(page, width, 844);
      await startTemporaryChat(page);
      // The empty chat's own text says it, with no banner over it.
      const banner = page.getByTestId("temporary-chat-banner");
      await expect(banner).toContainText("won’t be saved");
      const bar = page.locator(".g-toolbar");
      const note = bar.getByText("Not saved", { exact: true });
      await expect(note).toHaveCount(0);

      await page.getByTestId("composer-textarea").fill("Off the record");
      await page.getByTestId("composer-send").click();
      await expect(note).toBeVisible();
      // Under the title, and not part of its name.
      const title = bar.getByRole("heading", {
        name: "Temporary Chat",
        exact: true,
      });
      const titleBox = (await title.boundingBox())!;
      expect((await note.boundingBox())!.y).toBeGreaterThanOrEqual(
        titleBox.y + titleBox.height - 1,
      );
      await expect(bar.locator(".g-toolbar-title")).toMatchAriaSnapshot(`
        - heading "Temporary Chat" [level=1]
        - text: Not saved
      `);
      await expect(banner).toHaveCount(0);

      // Notices still show in a temporary chat.
      await context.setOffline(true);
      await expect(
        page.getByRole("status").filter({ hasText: /offline/i }),
      ).toBeVisible();
      await context.setOffline(false);

      // The menu turns it off, and the messages stay.
      await bar.getByRole("button", { name: "Chat menu" }).click();
      await page
        .getByRole("menuitemcheckbox", { name: "Temporary chat" })
        .click();
      await expect(note).toHaveCount(0);
      await expect(page.getByTestId("user-message-text")).toBeVisible();
    });
  }

  test("files sent without text name the page", async ({ page }) => {
    await open(page, 1280, 800);
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route("**/api/conversations/*/messages", async (route) => {
      await held;
      await route.continue();
    });
    await page
      .locator('input[type="file"]')
      .first()
      .setInputFiles(
        ["first notes.txt", "second.txt"].map((name) => ({
          name,
          mimeType: "text/plain",
          buffer: Buffer.from("a"),
        })),
      );
    await page.getByTestId("composer-send").click();
    await expect(page.locator(".g-toolbar h1")).toHaveText("first notes.txt");
    release();
  });

  test("the first send keeps a visible page title", async ({ page }) => {
    await open(page, 1280, 800);
    // Hold the reply, so the server has not named the chat yet.
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route("**/api/conversations/*/messages", async (route) => {
      await held;
      await route.continue();
    });
    await page
      .getByTestId("composer-textarea")
      .fill("Name this chat from what I asked, then keep going");
    await page.getByTestId("composer-send").click();
    await expect(page.locator(".g-toolbar h1")).toHaveText(
      "Name this chat from what I asked, then keep",
    );
    release();
  });
});
