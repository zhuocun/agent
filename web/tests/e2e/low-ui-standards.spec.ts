// Regression coverage for the low-severity UI standards fixes: reading
// measure, Settings heading order, reduced-transparency scrims, Streamdown
// Lucide icons, the status/share header layer, RTL chevron mirroring (C29),
// and the welcome-only display serif plus composer caption type step (C65).
// Each assertion fails on the pre-fix tree.

import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { expect, test, type Locator, type Page } from "./coverage-fixture";

import { BE_URL, modelModeTrigger, waitForBootstrap } from "./helpers";

async function sendAndSettle(page: Page, prompt: string) {
  await page.getByTestId("composer-textarea").fill(prompt);
  await page.getByTestId("composer-send").click();
  const assistant = page.getByTestId("assistant-message").last();
  await expect(assistant).toHaveAttribute("data-status", "done", {
    timeout: 20_000,
  });
  return assistant;
}

async function openSettings(page: Page) {
  await page.getByRole("button", { name: "Account menu" }).click();
  await page.getByRole("menuitem", { name: "Settings" }).click();
  const dialog = page.getByRole("dialog", { name: "Settings" });
  await expect(dialog).toBeVisible();
  return dialog;
}

test.describe("low-severity UI standards", () => {
  test("desktop prose stays within 80ch", async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto("/");
    await waitForBootstrap(page);
    await sendAndSettle(page, "RICH_MARKDOWN: measure");
    const chatMd = page.locator(".chat-md").last();
    await expect(chatMd).toBeVisible();
    const widths = await chatMd.evaluate((el) => {
      const probe = document.createElement("div");
      probe.style.width = "80ch";
      probe.style.position = "absolute";
      el.appendChild(probe);
      const result = { column: el.clientWidth, cap: probe.clientWidth };
      probe.remove();
      return result;
    });
    expect(widths.column).toBeLessThanOrEqual(widths.cap);
  });

  test("Settings headings do not skip a level", async ({ page }) => {
    await page.goto("/");
    await waitForBootstrap(page);
    const dialog = await openSettings(page);
    await expect(dialog.getByTestId("spend-analytics-panel")).toBeVisible();
    await expect(
      dialog.getByRole("heading", { name: "Usage & spend" }),
    ).toHaveJSProperty("tagName", "H3");
    const levels = await dialog.locator("h1, h2, h3, h4, h5, h6").evaluateAll(
      (nodes) =>
        nodes
          .filter((node) => (node as HTMLElement).getClientRects().length > 0)
          .map((node) => Number(node.tagName.slice(1))),
    );
    expect(levels.length).toBeGreaterThan(1);
    expect(levels[0]).toBe(2);
    for (let i = 1; i < levels.length; i += 1) {
      expect(levels[i]! - levels[i - 1]!).toBeLessThanOrEqual(1);
    }
  });

  test("reduced transparency drops modal scrim blur", async ({
    page,
    context,
  }) => {
    const cdp = await context.newCDPSession(page);
    await cdp.send("Emulation.setEmulatedMedia", {
      features: [{ name: "prefers-reduced-transparency", value: "reduce" }],
    });
    await page.goto("/");
    await waitForBootstrap(page);
    await openSettings(page);
    const backdropFilter = await page
      .locator('[data-slot="dialog-backdrop"]')
      .evaluate((el) => getComputedStyle(el).backdropFilter);
    expect(backdropFilter).toBe("none");
  });

  test("code-block controls use Lucide icons", async ({ page }) => {
    await page.goto("/");
    await waitForBootstrap(page);
    await sendAndSettle(page, "RICH_MARKDOWN: icons");
    const copy = page.locator('[data-streamdown="code-block-copy-button"]');
    await expect(copy).toBeVisible();
    await expect(copy.locator("svg")).toHaveClass(/lucide/);
    const box = await copy.boundingBox();
    expect(box?.width).toBe(24);
    expect(box?.height).toBe(24);
  });

  test("status header uses the documented layer", async ({ page }) => {
    await page.goto("/status");
    const header = page.locator("header").first();
    await expect(header).toBeVisible();
    await expect(header).toHaveClass(/z-30/);
    await expect(header).not.toHaveClass(/z-40/);
  });
});

const PNG_1x1 = Buffer.from(
  "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4" +
    "890000000a49444154789c6360000002000154a24f000000004945454e44ae426082",
  "hex",
);

const COMPONENTS_ROOT = path.join(__dirname, "../../src/components");

function walkTsx(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkTsx(full));
    else if (entry.name.endsWith(".tsx")) out.push(full);
  }
  return out;
}

async function mirroredScaleX(chevron: Locator): Promise<number> {
  return chevron.evaluate((el) => {
    const host = (el.closest(".rtl-flip") as HTMLElement | null) ?? el;
    const transform = getComputedStyle(host).transform;
    if (!transform || transform === "none") return 1;
    const matrix = /^matrix\((.+)\)$/.exec(transform);
    if (matrix) return Number(matrix[1]!.split(",")[0]);
    const matrix3d = /^matrix3d\((.+)\)$/.exec(transform);
    if (matrix3d) return Number(matrix3d[1]!.split(",")[0]);
    return 1;
  });
}

async function expectMirrored(chevron: Locator): Promise<void> {
  await expect(chevron).toBeVisible();
  expect(await mirroredScaleX(chevron)).toBeLessThan(0);
}

async function expectNotMirrored(icon: Locator): Promise<void> {
  await expect(icon).toBeVisible();
  expect(await mirroredScaleX(icon)).toBeGreaterThan(0);
}

async function selectTier(page: Page, label: string): Promise<void> {
  await modelModeTrigger(page).click();
  const sheet = page.getByRole("dialog", { name: "Model and reasoning" });
  const menuItem = page
    .locator('[data-slot="dropdown-menu-item"]:visible', { hasText: label })
    .first();
  // The phone sheet and the desktop menu both load on demand, so the surface
  // is not always present in the same tick as the trigger click.
  await expect
    .poll(async () => {
      if (await sheet.isVisible()) return "sheet";
      if (await menuItem.isVisible()) return "menu";
      return "pending";
    })
    .not.toBe("pending");
  if (await sheet.isVisible()) {
    await sheet.getByRole("button", { name: label, exact: true }).click();
    await expect(sheet).toHaveCount(0);
    return;
  }
  await menuItem.click();
  await expect(
    page.locator('[data-slot="dropdown-menu-item"]:visible'),
  ).toHaveCount(0);
}

async function fontSizePx(locator: Locator): Promise<number> {
  return locator.evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
}

async function stubWebSpeech(page: Page): Promise<void> {
  await page.addInitScript(() => {
    class FakeRecognition {
      lang = "";
      continuous = false;
      interimResults = false;
      onresult: ((e: unknown) => void) | null = null;
      onerror: ((e: unknown) => void) | null = null;
      onend: ((e: unknown) => void) | null = null;
      onstart: ((e: unknown) => void) | null = null;
      start() {
        this.onstart?.(new Event("start"));
      }
      stop() {
        this.onend?.(new Event("end"));
      }
      abort() {
        this.onend?.(new Event("end"));
      }
      addEventListener() {}
      removeEventListener() {}
      dispatchEvent() {
        return true;
      }
    }
    Object.defineProperty(window, "webkitSpeechRecognition", {
      configurable: true,
      value: FakeRecognition,
    });
    Object.defineProperty(window, "SpeechRecognition", {
      configurable: true,
      value: FakeRecognition,
    });
  });
}

async function signInPage(page: Page): Promise<void> {
  await page.request.get(`${BE_URL}/api/bootstrap`);
  const email = `rtl-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;
  const upgrade = await page.request.post(`${BE_URL}/api/auth/upgrade`, {
    data: { email, password: "rtl-e2e-pass" },
  });
  expect(upgrade.ok()).toBe(true);
}

async function boxesOverlap(
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number },
): Promise<boolean> {
  return !(
    a.x + a.width <= b.x ||
    b.x + b.width <= a.x ||
    a.y + a.height <= b.y ||
    b.y + b.height <= a.y
  );
}

test.describe("C29 RTL chevron mirroring", () => {
  test("?rtl=1 mirrors back and disclosure chevrons and leaves Send unflipped", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/?rtl=1");
    await waitForBootstrap(page);
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");

    const sendIcon = page.getByTestId("composer-send").locator("svg").first();
    await expectNotMirrored(sendIcon);

    await sendAndSettle(page, "RICH_MARKDOWN: rtl");
    const reasoning = page.getByTestId("reasoning-panel").locator("svg").last();
    await expectMirrored(reasoning);
    const pre = page.locator(".chat-md pre").last();
    await expect(pre).toBeVisible();
    // The code block is replaced shortly after it shows, so retry the read.
    await expect(pre).toHaveCSS("direction", "ltr");

    await page.keyboard.press("ControlOrMeta+k");
    await page.getByTestId("palette-filter-toggle").click();
    await expectMirrored(
      page.getByRole("button", { name: "Back to commands" }).locator("svg"),
    );
    await page.keyboard.press("Escape");

    await page.locator('button[aria-label="Open sidebar"]:visible').click();
    const nav = page.getByRole("dialog", { name: "Navigation" });
    await expect(nav).toBeVisible();
    const collections = nav.getByTestId("sidebar-collections-toggle");
    await expect(collections).toBeVisible();
    await expectMirrored(collections.locator("svg").first());

    await page.getByRole("button", { name: "Account menu" }).click();
    await page.getByRole("menuitem", { name: "Settings" }).click();
    const settings = page.getByRole("dialog", { name: "Settings" });
    await expect(settings).toBeVisible();
    await expectMirrored(
      settings.getByRole("button", { name: "General" }).locator("svg").last(),
    );
    await settings.getByRole("button", { name: "General" }).click();
    await expectMirrored(
      settings.getByTestId("settings-back-button").locator("svg"),
    );
    await expectMirrored(
      settings.getByTestId("byok-section-toggle").locator("svg").first(),
    );
  });

  test("LTR leaves back and disclosure chevrons unflipped", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/?rtl=0");
    await waitForBootstrap(page);
    await expect(page.locator("html")).toHaveAttribute("dir", "ltr");

    await page.locator('button[aria-label="Open sidebar"]:visible').click();
    const nav = page.getByRole("dialog", { name: "Navigation" });
    await expect(nav).toBeVisible();
    const collections = nav.getByTestId("sidebar-collections-toggle");
    await expect(collections).toBeVisible();
    const scale = await collections.locator("svg").first().evaluate((el) => {
      const transform = getComputedStyle(el).transform;
      if (!transform || transform === "none") return 1;
      const matrix = /^matrix\((.+)\)$/.exec(transform);
      if (matrix) return Number(matrix[1]!.split(",")[0]);
      return 1;
    });
    expect(scale).toBeGreaterThan(0);
  });

  test("?rtl=1 mirrors follow-up, palette panel, sign-in, and sign-out arrows", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/?rtl=1");
    await waitForBootstrap(page);
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");

    await sendAndSettle(page, "Give me a plain answer");
    const followUp = page.getByTestId("follow-up-chip").first();
    await expect(followUp).toBeVisible({ timeout: 15_000 });
    await expectMirrored(followUp.locator("svg"));

    await page.getByRole("button", { name: "Chat menu" }).click();
    const share = page.getByRole("menuitem", { name: "Share chat" });
    await expect(share).toBeVisible();
    await expectNotMirrored(share.locator("svg"));
    await page.keyboard.press("Escape");

    await page.keyboard.press("ControlOrMeta+k");
    const toggleSidebar = page.getByRole("option", { name: /Toggle sidebar/ });
    await expect(toggleSidebar).toBeVisible();
    await expectMirrored(toggleSidebar.locator("svg").first());
    await page.keyboard.press("Escape");

    await page.locator('button[aria-label="Open sidebar"]:visible').click();
    await page.getByRole("button", { name: "Account menu" }).click();
    await expectMirrored(
      page.getByRole("menuitem", { name: "Sign in" }).locator("svg"),
    );
    await page.keyboard.press("Escape");

    await signInPage(page);
    await page.goto("/?rtl=1");
    await waitForBootstrap(page);
    await page.locator('button[aria-label="Open sidebar"]:visible').click();
    await page.getByRole("button", { name: "Account menu" }).click();
    await expectMirrored(
      page.getByRole("menuitem", { name: "Sign out" }).locator("svg"),
    );
    await page.getByRole("menuitem", { name: "Settings" }).click();
    const settings = page.getByRole("dialog", { name: "Settings" });
    await expect(settings).toBeVisible();
    await settings.getByRole("button", { name: "General" }).click();
    await expectMirrored(
      settings.getByRole("button", { name: "Sign out" }).locator("svg"),
    );
  });

  test("?rtl=1 mirrors the stopped-turn Continue arrow", async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/?rtl=1");
    await waitForBootstrap(page);

    const composer = page.getByTestId("composer-textarea");
    let stopped = false;
    for (let attempt = 0; !stopped && attempt < 8; attempt += 1) {
      if (attempt > 0) {
        await page.getByRole("button", { name: "New chat" }).first().click();
        await expect(page.getByTestId("user-message-text")).toHaveCount(0);
      }
      await composer.fill("SLOW: tell me a long story so I can stop it");
      await page.getByTestId("composer-send").click();
      try {
        const streaming = page.getByTestId("assistant-message").last();
        await expect(
          streaming.getByTestId("assistant-answer").first(),
        ).toContainText("part 5 ", { timeout: 10_000 });
        await page.getByRole("button", { name: "Stop generating" }).click();
        await expect(streaming).toHaveAttribute("data-status", "stopped", {
          timeout: 10_000,
        });
        stopped = true;
      } catch {
        continue;
      }
    }
    expect(stopped, "the fake stream never reached a stopped turn").toBe(true);

    await page
      .getByTestId("assistant-message")
      .last()
      .getByTestId("message-actions-overflow")
      .click();
    await expectMirrored(page.getByTestId("continue-turn").locator("svg"));
  });
});

test.describe("C65 display serif and composer caption step", () => {
  test("font-heading is welcome-only and CardTitle does not use it", () => {
    const hits = walkTsx(COMPONENTS_ROOT).flatMap((file) => {
      const text = readFileSync(file, "utf8");
      return text.includes("font-heading")
        ? [path.relative(COMPONENTS_ROOT, file)]
        : [];
    });
    expect(hits).toEqual(["chat/welcome-screen.tsx"]);
    const card = readFileSync(
      path.join(COMPONENTS_ROOT, "ui/card.tsx"),
      "utf8",
    );
    expect(card).not.toMatch(/font-heading/);
  });

  test("composer attachment chips and the notice clear the mobile caption floor", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await waitForBootstrap(page);
    await selectTier(page, "Smart");

    await page.getByTestId("composer-file-input").setInputFiles({
      name: "notes.txt",
      mimeType: "text/plain",
      buffer: Buffer.from("hello"),
    });
    const chip = page
      .getByRole("button", { name: "Remove notes.txt" })
      .locator("xpath=..");
    await expect(chip).toBeVisible();
    const mobileChip = await fontSizePx(chip);
    expect(mobileChip).toBeGreaterThanOrEqual(13);

    await page.getByTestId("composer-file-input").setInputFiles({
      name: "sketch.png",
      mimeType: "image/png",
      buffer: PNG_1x1,
    });
    await expect(page.getByText("sketch.png")).toBeVisible();
    await selectTier(page, "Fast");
    const notice = page.getByText(
      "Images aren't supported by this model and were removed.",
    );
    await expect(notice).toBeVisible();
    expect(await fontSizePx(notice)).toBeGreaterThanOrEqual(13);

    await page.setViewportSize({ width: 1280, height: 800 });
    await selectTier(page, "Smart");
    await page.getByTestId("composer-file-input").setInputFiles({
      name: "notes-desktop.txt",
      mimeType: "text/plain",
      buffer: Buffer.from("hello"),
    });
    const desktopChip = page
      .getByRole("button", { name: "Remove notes-desktop.txt" })
      .locator("xpath=..");
    await expect(desktopChip).toBeVisible();
    expect(await fontSizePx(desktopChip)).toBeLessThanOrEqual(mobileChip);
  });

  test("the dictate hint clears the mobile caption floor", async ({ page }) => {
    await stubWebSpeech(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await waitForBootstrap(page);
    await page.addStyleTag({
      content: "nextjs-portal { display: none !important; }",
    });
    await page.getByTestId("composer-more-actions").click();
    const hint = page.getByText(
      "Voice is processed on your device by your browser",
    );
    await expect(hint).toBeVisible();
    expect(await fontSizePx(hint)).toBeGreaterThanOrEqual(13);
  });

  test("the attachment notice stays inside the phone viewport", async ({
    page,
  }) => {
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto("/");
      await waitForBootstrap(page);
      await selectTier(page, "Smart");
      await page.getByTestId("composer-file-input").setInputFiles({
        name: "sketch.png",
        mimeType: "image/png",
        buffer: PNG_1x1,
      });
      await expect(page.getByText("sketch.png")).toBeVisible();
      await selectTier(page, "Fast");
      const notice = page.getByText(
        "Images aren't supported by this model and were removed.",
      );
      await expect(notice).toBeVisible();
      const noticeBox = await notice.boundingBox();
      const textareaBox = await page
        .getByTestId("composer-textarea")
        .boundingBox();
      const sendBox = await page.getByTestId("composer-send").boundingBox();
      expect(noticeBox).not.toBeNull();
      expect(textareaBox).not.toBeNull();
      expect(sendBox).not.toBeNull();
      expect(noticeBox!.x).toBeGreaterThanOrEqual(0);
      expect(noticeBox!.x + noticeBox!.width).toBeLessThanOrEqual(width + 1);
      expect(
        await notice.evaluate(
          (el) => el.scrollWidth <= el.clientWidth + 1,
        ),
      ).toBe(true);
      expect(await boxesOverlap(noticeBox!, textareaBox!)).toBe(false);
      expect(await boxesOverlap(noticeBox!, sendBox!)).toBe(false);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth + 1,
        ),
      ).toBe(true);
    }
  });
});
