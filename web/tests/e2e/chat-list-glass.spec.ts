import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";

import { expect, test, type Page } from "./coverage-fixture";

import {
  gotoWithGlass,
  holdScript,
  waitForGlassAreas,
  routeListStyles,
} from "./glass-helpers";
import { BE_URL, waitForBootstrap } from "./helpers";

async function seedChat(page: Page, prompt: string): Promise<void> {
  await page.getByTestId("composer-textarea").fill(prompt);
  await page.getByTestId("composer-send").click();
  await expect(page.getByTestId("assistant-message").last()).toHaveAttribute(
    "data-status",
    "done",
    { timeout: 20_000 },
  );
  await expect(
    page.locator('[data-testid="sidebar-conversation-link"]').first(),
  ).toBeVisible({ timeout: 15_000 });
}

// Two chats, the first with a project, a tag and a retention period.
async function listOrganizedChats(
  page: Page,
  projectName = "Atlas",
): Promise<void> {
  await page.clock.setFixedTime(new Date("2026-06-15T12:00:00Z"));
  await page.route("**/api/bootstrap", async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    const chat = (n: number, title: string) => ({
      id: `00000000-0000-4000-8000-00000000000${n}`,
      title,
      updatedAt: "2026-06-01T12:00:00Z",
      isTemporary: false,
    });
    body.projects = [{ id: "10000000-0000-4000-8000-000000000000", name: projectName }];
    body.tags = [{ id: "20000000-0000-4000-8000-000000000000", name: "Travel" }];
    body.conversations = [
      {
        ...chat(1, "Trip plan"),
        projectId: body.projects[0].id,
        tagIds: [body.tags[0].id],
        retentionDays: 30,
      },
      chat(2, "Loose note"),
    ];
    await route.fulfill({ response, json: body });
  });
}

test.describe("glass chat list and search", () => {
  test("list loading bars appear while bootstrap is held", async ({ page }) => {
    let release: (() => void) | undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route("**/api/bootstrap", async (route) => {
      await held;
      await route.continue();
    });
    await gotoWithGlass(page);
    await expect(page.locator('[data-glass-mount="sidebar-glass"]')).toBeAttached({
      timeout: 15_000,
    });
    const loading = page
      .locator('[role="status"]')
      .filter({ hasText: "Loading chats" });
    await expect(loading).toBeAttached({ timeout: 5_000 });
    await expect(page.locator(".g-skr .sk").first()).toBeVisible({
      timeout: 5_000,
    });
    const box = await page.locator(".g-skr").first().boundingBox();
    expect(box).not.toBeNull();
    expect(box!.height).toBeGreaterThan(20);
    release?.();
    await waitForBootstrap(page);
    await expect(loading).toHaveCount(0);
  });

  for (const width of [768, 1280] as const) {
    test(`palette opens at ${width} and up`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await gotoWithGlass(page);
      await waitForBootstrap(page);
      await expect(page.locator('[data-glass-mount="sidebar-glass"]')).toBeAttached({
        timeout: 15_000,
      });
      await waitForGlassAreas(page);
      await page.getByRole("button", { name: "Search", exact: true }).click();
      await expect(
        page.locator('[data-glass-mount="command-palette-glass"]'),
      ).toBeAttached({ timeout: 15_000 });
      const palette = page.locator(".g-palp");
      await expect(palette).toBeVisible();
      const box = await palette.boundingBox();
      expect(box).not.toBeNull();
      expect(box!.width).toBeGreaterThan(width === 768 ? 400 : 500);
      expect(box!.width).toBeLessThanOrEqual(640);
      expect(box!.y).toBeGreaterThan(0);
      await expect(
        page.getByRole("combobox", { name: "Search chats and commands" }),
      ).toBeFocused();
      await page.keyboard.press("Escape");
      await expect(palette).toHaveCount(0);
      await expect(
        page.getByRole("button", { name: "Search", exact: true }),
      ).toBeFocused();
      await page.getByRole("button", { name: "Search", exact: true }).click();
      await expect(palette).toBeVisible();
      const row = page.locator(".g-pi").first();
      const rowBox = await row.boundingBox();
      expect(rowBox).not.toBeNull();
      const hit = await page.evaluate(
        ({ x, y }) => {
          const node = document.elementFromPoint(x, y);
          return node instanceof Element
            ? node.closest(".g-palp") != null
            : false;
        },
        { x: rowBox!.x + rowBox!.width / 2, y: rowBox!.y + rowBox!.height / 2 },
      );
      expect(hit).toBe(true);
      await row.click();
      await expect(palette).toHaveCount(0);
    });
  }

  test("phone Chats search is focused by the palette shortcut", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await page.getByRole("button", { name: "Open sidebar" }).click();
    const search = page.getByRole("searchbox", { name: "Search conversations" });
    await expect(search).toBeVisible();
    const box = await search.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.height).toBeGreaterThanOrEqual(44);
    await search.fill("hello");
    await expect(search).toHaveValue("hello");
    await page.keyboard.press("Escape");
    await page.keyboard.press(
      process.platform === "darwin" ? "Meta+K" : "Control+K",
    );
    await expect(search).toBeFocused({ timeout: 5_000 });
    await expect(page.locator(".g-palp")).toHaveCount(0);
  });

  test("wide list is one tab stop and keeps conversation history", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    const nav = page.getByRole("navigation", { name: "Conversation history" });
    await expect(nav).toBeVisible();
    const rows = nav.locator('[data-testid="sidebar-conversation-link"]');
    const count = await rows.count();
    if (count > 0) {
      const tabbable = await rows.evaluateAll(
        (nodes) => nodes.filter((node) => (node as HTMLElement).tabIndex === 0).length,
      );
      expect(tabbable).toBe(1);
    }
    await expect(page.getByTestId("sidebar-new-chat")).toBeVisible();
  });

  test("phone Filters and Advanced search open a working search view", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await page.getByRole("button", { name: "Open sidebar" }).click();
    const search = page.getByRole("searchbox", { name: "Search conversations" });
    await expect(search).toBeVisible();
    await search.fill("hello");
    await page.getByRole("button", { name: "Filters" }).click();
    await expect(page.getByTestId("search-dialog")).toBeVisible();
    await expect(page.getByTestId("search-filter-model")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("search-dialog")).toHaveCount(0);
    const more = page.getByRole("button", { name: "More", exact: true });
    if (!(await more.isVisible())) {
      await page.getByRole("button", { name: "Open sidebar" }).click();
    }
    await more.click();
    await page.getByTestId("sidebar-advanced-search-mobile").click();
    await expect(page.getByTestId("search-dialog")).toBeVisible();
    await expect(page.getByTestId("search-filter-model")).toBeVisible();
  });

  test("phone: a press outside an open Chats menu only closes it", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await page.getByRole("button", { name: "Open sidebar" }).click();
    await expect(
      page.locator('[data-glass-mount="sidebar-glass"]'),
    ).toBeAttached({ timeout: 15_000 });
    const newChat = page.getByTestId("sidebar-new-chat");
    const more = page.getByRole("button", { name: "More", exact: true });
    const menu = page.getByRole("menu");
    await more.click();
    // Waits for the menu to stop moving before the point is read.
    await menu.getByRole("menuitem").first().click({ trial: true });
    const box = (await newChat.boundingBox())!;
    const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    // New Chat is outside the menu, and something covers it.
    expect(
      await page.evaluate(({ x, y }) => {
        const node = document.elementFromPoint(x, y);
        return Boolean(
          node?.closest('[role="menu"], [data-testid="sidebar-new-chat"]'),
        );
      }, point),
    ).toBe(false);
    await page.mouse.click(point.x, point.y);
    await expect(menu).toHaveCount(0);
    await expect(more).toBeVisible();
    // With the menu gone the same press works, and leaves the Chats page.
    await page.mouse.click(point.x, point.y);
    await expect(more).toBeHidden();
  });

  test("Organize opens the conversation dialog", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await expect(page.locator('[data-glass-mount="sidebar-glass"]')).toBeAttached({
      timeout: 15_000,
    });
    await seedChat(page, "Organize this glass chat");
    const row = page.locator("[data-conversation-id]").first();
    await row.hover();
    await row.getByRole("button", { name: "Conversation actions" }).click();
    await page.getByTestId("sidebar-conversation-organize").click();
    await expect(
      page.getByRole("heading", { name: "Organize conversation" }),
    ).toBeVisible();
    await expect(page.getByTestId("sidebar-conversation-retention")).toBeVisible();
    await expect(
      page.getByTestId("sidebar-conversation-assign-project"),
    ).toBeVisible();
  });

  test("Rename hides the row title beside the field", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await seedChat(page, "Rename this glass chat");
    // A menu opened on the current sidebar keeps it until the rename ends.
    await expect(page.locator('[data-glass-mount="sidebar-glass"]')).toBeAttached({
      timeout: 15_000,
    });
    const row = page.locator("[data-conversation-id]").first();
    await row.hover();
    await row.getByRole("button", { name: "Conversation actions" }).click();
    await page.getByRole("menuitem", { name: "Rename" }).click();
    const field = page.getByTestId("sidebar-conversation-rename-input");
    await expect(field).toBeVisible();
    await expect(row).toHaveClass(/g-rn/);
    const title = row.getByTestId("sidebar-conversation-title");
    await expect(title).toBeHidden();
  });

  // Only the phone menu kept focus from the field.
  test("Rename from the row menu puts focus in the field on a phone", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    // The list is closed, so the chat is not waited for in it.
    await page.getByTestId("composer-textarea").fill("Rename me");
    await page.getByTestId("composer-send").click();
    await expect(page.getByTestId("assistant-message")).toHaveAttribute(
      "data-status",
      "done",
      { timeout: 20_000 },
    );
    await page.getByRole("button", { name: "Open sidebar" }).click();
    await expect(
      page.locator('[data-glass-mount="sidebar-glass"]'),
    ).toBeAttached({ timeout: 15_000 });
    const row = page.locator("[data-conversation-id]").first();
    await row.getByRole("button", { name: "Conversation actions" }).click();
    await page.getByRole("menuitem", { name: "Rename" }).click();
    const field = page.getByTestId("sidebar-conversation-rename-input");
    await expect(field).toBeFocused();
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.type("Renamed by keyboard");
    await page.keyboard.press("Enter");
    await expect(field).toHaveCount(0);
    await expect(page.getByRole("menu")).toHaveCount(0);
    await expect(row.getByTestId("sidebar-conversation-title")).toHaveText(
      "Renamed by keyboard",
    );
  });

  test("a row's second line holds time, project, tags and expiry", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await listOrganizedChats(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await page.getByRole("button", { name: "Open sidebar" }).click();
    await expect(
      page.locator('[data-glass-mount="sidebar-glass"]'),
    ).toBeAttached({ timeout: 15_000 });
    await expect(
      page.getByRole("button", { name: "Trip plan" }).locator(".meta"),
    ).toHaveText("1 Jun · Atlas · Travel · Expires in 16 days");
  });

  test("at the largest text sizes the second line wraps in full", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await listOrganizedChats(page);
    await gotoWithGlass(page, "/?text=AX3");
    await waitForBootstrap(page);
    await page.getByRole("button", { name: "Open sidebar" }).click();
    await expect(
      page.locator('[data-glass-mount="sidebar-glass"]'),
    ).toBeAttached({ timeout: 15_000 });
    const line = page
      .getByRole("button", { name: "Trip plan" })
      .locator(".meta .g-clip");
    await expect(line).toContainText("Expires in 16 days");
    expect(
      await line.evaluate((node) => node.scrollWidth - node.clientWidth),
    ).toBeLessThanOrEqual(0);
  });

  test("a wide row marks a chat that expires", async ({ page }) => {
    await listOrganizedChats(page);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await expect(
      page.locator('[data-glass-mount="sidebar-glass"]'),
    ).toBeAttached({ timeout: 15_000 });
    await expect(
      page
        .getByRole("button", { name: "Trip plan" })
        .getByTitle("Expires in 16 days")
        .locator("svg"),
    ).toBeVisible();
  });

  test("Filters empty prompt and one hit stay fully visible", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    const prompt = "Glass filter prompt chat";
    await seedChat(page, prompt);
    await page.getByRole("button", { name: "Search", exact: true }).click();
    await expect(page.locator(".g-palp")).toBeVisible();
    await page.getByTestId("palette-filter-toggle").click();
    const empty = page.getByText("Type to search your conversation history.");
    await expect(empty).toBeVisible();
    const emptyBox = await empty.boundingBox();
    const list = page.locator(".g-plist");
    const listBox = await list.boundingBox();
    expect(emptyBox).not.toBeNull();
    expect(listBox).not.toBeNull();
    expect(listBox!.height).toBeGreaterThan(emptyBox!.height);
    expect(emptyBox!.y + emptyBox!.height).toBeLessThanOrEqual(
      listBox!.y + listBox!.height + 1,
    );
    await page.getByTestId("search-query-input").fill("Glass filter");
    const hit = page.getByTestId("search-result").first();
    await expect(hit).toBeVisible({ timeout: 10_000 });
    const hitBox = await hit.boundingBox();
    const filledList = await list.boundingBox();
    expect(hitBox).not.toBeNull();
    expect(filledList).not.toBeNull();
    expect(hitBox!.y + hitBox!.height).toBeLessThanOrEqual(
      filledList!.y + filledList!.height + 1,
    );
    await expect(hit).toContainText("Glass filter");
  });

  test("high contrast paints the open chat in Highlight on a wide screen", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.emulateMedia({ forcedColors: "active" });
    await page.request.get(`${BE_URL}/api/bootstrap`);
    const created = await page.request.post(`${BE_URL}/api/conversations`, {
      data: { selectedTierId: "smart", isTemporary: false },
    });
    const { id } = (await created.json()) as { id: string };
    await gotoWithGlass(page, "/");
    await waitForBootstrap(page);
    // On the coverage server a press made while the sidebar swap waits to be
    // committed loses its focus, which the checks below need. The build does not.
    await expect(page.locator('[data-glass-mount="sidebar-glass"]')).toBeAttached({
      timeout: 15_000,
    });
    const row = page
      .locator(`[data-conversation-id="${id}"]`)
      .getByTestId("sidebar-conversation-link");
    await row.click();
    await expect(row).toHaveAttribute("aria-current", "page");
    const paint = () =>
      row.evaluate((node) => {
        const system = (name: string) => {
          const probe = document.createElement("i");
          probe.style.color = name;
          probe.style.forcedColorAdjust = "none";
          document.body.append(probe);
          const value = getComputedStyle(probe).color;
          probe.remove();
          return value;
        };
        const ink = system("HighlightText");
        return {
          fill: getComputedStyle(node).backgroundColor === system("Highlight"),
          text: [...node.querySelectorAll("*")].every(
            (child) => getComputedStyle(child).color === ink,
          ),
        };
      });
    const readable = { fill: true, text: true };
    // The actions button lies over the row, beside the link and not inside it.
    const actions = page
      .locator(`[data-conversation-id="${id}"]`)
      .getByRole("button", { name: "Conversation actions" });
    const actionsPaint = () =>
      actions.evaluate((node) => {
        const probe = document.createElement("i");
        probe.style.color = "HighlightText";
        probe.style.forcedColorAdjust = "none";
        document.body.append(probe);
        const ink = getComputedStyle(probe).color;
        probe.remove();
        return [node, ...node.querySelectorAll("*")].every(
          (part) => getComputedStyle(part).color === ink,
        );
      });
    await page.mouse.move(900, 400);
    expect(await paint()).toEqual(readable);
    await expect(actions).toHaveCSS("opacity", "1");
    expect(await actionsPaint()).toBe(true);
    await actions.hover();
    expect(await actionsPaint()).toBe(true);
    await row.hover();
    expect(await paint()).toEqual(readable);
    await page.mouse.down();
    expect(await paint()).toEqual(readable);
    await page.mouse.up();
  });
});

// Holds the scripts whose URL contains `name`. The returned release lets them
// through and waits until one has arrived and had time to take effect.
// A phone shows the current sidebar only until the glass shell arrives, so the
// phone cases keep that back.
async function openCurrentPhoneList(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Open sidebar" }).click();
  await expect(
    page.getByRole("button", { name: "Collapse sidebar" }),
  ).toBeVisible();
}

test.describe("glass sidebar arriving while the current one is in use", () => {
  for (const width of [1280, 390] as const) {
    test(`an open menu stays, works, and then the sidebar swaps at ${width}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 844 });
      const release = await holdScript(page, "sidebar-glass");
      if (width < 768) await holdScript(page, "app-shell-glass");
      await gotoWithGlass(page);
      await waitForBootstrap(page);
      const glass = page.locator('[data-glass-mount="sidebar-glass"]');
      if (width < 768) await openCurrentPhoneList(page);
      await page.getByRole("button", { name: "Account menu" }).click();
      const settings = page.getByRole("menuitem", { name: "Settings" });
      await expect(settings).toBeVisible();
      await release();
      await expect(settings).toBeVisible();
      await expect(glass).toHaveCount(0);

      await settings.click();
      await expect(page.getByTestId("open-memory-button")).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(glass).toBeAttached();
    });

    test(`a multi-select survives until it is cancelled at ${width}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 844 });
      const release = await holdScript(page, "sidebar-glass");
      if (width < 768) await holdScript(page, "app-shell-glass");
      await gotoWithGlass(page);
      await waitForBootstrap(page);
      await page.getByTestId("composer-textarea").fill("Select this chat");
      await page.getByTestId("composer-send").click();
      await expect(page.getByTestId("assistant-message")).toHaveAttribute(
        "data-status",
        "done",
        { timeout: 20_000 },
      );
      if (width < 768) {
        await openCurrentPhoneList(page);
        await page.getByRole("button", { name: "Account menu" }).click();
        await page.getByTestId("sidebar-select-mobile").click();
      } else {
        await page.getByTestId("sidebar-select-toggle").click();
      }
      const bar = page.getByTestId("sidebar-bulk-bar");
      await expect(bar).toBeVisible();
      await release();
      await expect(bar).toBeVisible();

      await page.getByTestId("sidebar-bulk-cancel").click();
      await expect(
        page.locator('[data-glass-mount="sidebar-glass"]'),
      ).toBeAttached();
    });

    test(`focus stays on the same chat when the sidebar swaps at ${width}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 844 });
      const release = await holdScript(page, "sidebar-glass");
      if (width < 768) await holdScript(page, "app-shell-glass");
      await gotoWithGlass(page);
      await waitForBootstrap(page);
      await page.getByTestId("composer-textarea").fill("Focus across the swap");
      await page.getByTestId("composer-send").click();
      await expect(page.getByTestId("assistant-message")).toHaveAttribute(
        "data-status",
        "done",
        { timeout: 20_000 },
      );
      if (width < 768) await openCurrentPhoneList(page);
      const row = page.getByTestId("sidebar-conversation-link");
      await row.focus();
      await release();
      await expect(
        page.locator('[data-glass-mount="sidebar-glass"]'),
      ).toBeAttached();
      await expect(row).toBeFocused();
    });
  }

  test("a finger on a button holds the sidebar swap until it lifts", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    const release = await holdScript(page, "sidebar-glass");
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    const glass = page.locator('[data-glass-mount="sidebar-glass"]');
    const button = page.getByTestId("sidebar-select-toggle");
    // A touch is down before the button is :active, so only the events show it.
    const touch = { pointerType: "touch", pointerId: 99, bubbles: true };
    await button.dispatchEvent("pointerdown", touch);
    await release();
    await expect(glass).toHaveCount(0);
    await button.dispatchEvent("pointerup", touch);
    await expect(glass).toBeAttached();
  });

  test("a press that lands as the sidebar swaps still opens its chat", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    // React renders in a later task, which a busy page delays. From the sidebar's
    // idle check on, hold those tasks, so that the press lands between the check
    // and the render. Looking for the bulk bar is the check's last step.
    await page.addInitScript(() => {
      const state = window as Window & { swapArmed?: boolean; heldTasks?: (() => void)[] };
      // Held on delivery: a task already posted must not slip through.
      const onmessage = Object.getOwnPropertyDescriptor(MessagePort.prototype, "onmessage")!;
      Object.defineProperty(MessagePort.prototype, "onmessage", {
        ...onmessage,
        set(this: MessagePort, handler: MessagePort["onmessage"]) {
          onmessage.set!.call(this, handler && ((event: MessageEvent) => {
            const run = () => handler.call(this, event);
            if (state.heldTasks) state.heldTasks.push(run);
            else run();
          }));
        },
      });
      const find = Element.prototype.querySelector;
      Element.prototype.querySelector = function (this: Element, selector: string) {
        if (state.swapArmed && selector === '[data-testid="sidebar-bulk-bar"]') {
          state.swapArmed = false;
          state.heldTasks = [];
        }
        return find.call(this, selector);
      } as typeof find;
    });
    let arrive: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
      arrive = resolve;
    });
    await page.route(
      (url) => url.href.includes("sidebar-glass") && !url.href.includes(".css"),
      async (route) => {
        await held;
        await route.continue();
      },
    );
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    const made = await page.request.post(`${BE_URL}/api/conversations`, {
      data: { selectedTierId: "fast" },
    });
    const { id } = (await made.json()) as { id: string };
    await page.request.post(`${BE_URL}/api/conversations/${id}/messages`, {
      data: { clientMessageId: crypto.randomUUID(), tierId: "fast", text: "Open me" },
    });
    await page.reload();
    await waitForBootstrap(page);
    const link = page.getByTestId("sidebar-conversation-link");
    await expect(link).toBeVisible();

    await page.evaluate(() => {
      (window as Window & { swapArmed?: boolean }).swapArmed = true;
    });
    arrive();
    // Either the render is waiting in a held task, or it is already done.
    await page.waitForFunction(
      () =>
        (window as Window & { heldTasks?: (() => void)[] }).heldTasks?.length ||
        document.querySelector('[data-glass-mount="sidebar-glass"]'),
    );
    await link.hover();
    await page.mouse.down();
    await page.evaluate(() => {
      const state = window as Window & { heldTasks?: (() => void)[] };
      const tasks = state.heldTasks ?? [];
      state.heldTasks = undefined;
      for (const run of tasks) run();
    });
    await page.waitForTimeout(500);
    await page.mouse.up();
    await expect(page.getByTestId("user-message-text")).toHaveText("Open me");
  });

  test("a held Space still presses its button before the sidebar swaps", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    const release = await holdScript(page, "sidebar-glass");
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    const glass = page.locator('[data-glass-mount="sidebar-glass"]');
    await page.getByTestId("sidebar-select-toggle").focus();
    await page.keyboard.down("Space");
    await release();
    await expect(glass).toHaveCount(0);
    await page.keyboard.up("Space");
    await expect(page.getByTestId("sidebar-bulk-bar")).toBeVisible();
  });

  test("focus stays in the phone list when its control has no glass twin", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const release = await holdScript(page, "sidebar-glass");
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await page.getByRole("button", { name: "Open sidebar" }).click();
    const list = page.locator(".g-shell-list-screen");
    await expect(list).toBeFocused();
    await release();
    await expect(
      page.locator('[data-glass-mount="sidebar-glass"]'),
    ).toBeAttached();
    await expect
      .poll(() => list.evaluate((node) => node.contains(document.activeElement)))
      .toBe(true);
  });

  test("a rename in progress is finished before the sidebar swaps", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    const release = await holdScript(page, "sidebar-glass");
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await seedChat(page, "Rename across the swap");
    const glass = page.locator('[data-glass-mount="sidebar-glass"]');
    await page.getByRole("button", { name: "Conversation actions" }).click();
    await page.getByRole("menuitem", { name: "Rename" }).click();
    const field = page.getByTestId("sidebar-conversation-rename-input");
    await field.fill("Half typed");
    await release();
    await expect(field).toBeFocused();
    await expect(field).toHaveValue("Half typed");

    await field.press("Enter");
    await expect(glass).toBeAttached();
    await expect(page.getByTestId("sidebar-conversation-title")).toHaveText(
      "Half typed",
    );
  });

  test("search text keeps the current sidebar until it is cleared", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    const release = await holdScript(page, "sidebar-glass");
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    const glass = page.locator('[data-glass-mount="sidebar-glass"]');
    const search = page.getByRole("searchbox", { name: "Search conversations" });
    await search.fill("hello");
    await release();
    await expect(search).toBeFocused();
    await search.blur();
    await page.waitForTimeout(1000);
    await expect(search).toHaveValue("hello");
    await expect(glass).toHaveCount(0);

    await page.getByRole("button", { name: "Clear search" }).click();
    await page.getByTestId("composer-textarea").click();
    await expect(glass).toBeAttached();
  });

  test("a press and a menu still loading both survive the sidebar arriving", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    const release = await holdScript(page, "sidebar-glass");
    const releaseMenu = await holdScript(page, "dropdown-menu-impl");
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    const glass = page.locator('[data-glass-mount="sidebar-glass"]');
    await page.getByRole("button", { name: "Account menu" }).hover();
    await page.mouse.down();
    await release();
    await expect(glass).toHaveCount(0);
    await page.mouse.up();
    await page.waitForTimeout(1000);
    await expect(glass).toHaveCount(0);

    await releaseMenu();
    await expect(page.getByRole("menuitem", { name: "Settings" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(glass).toBeAttached();
  });

  test("a dialog asked for from a row menu opens before the sidebar swaps", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    const release = await holdScript(page, "sidebar-glass");
    const releaseDialog = await holdScript(page, "dialog-impl");
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await seedChat(page, "Organize across the swap");
    const glass = page.locator('[data-glass-mount="sidebar-glass"]');
    await page.getByRole("button", { name: "Conversation actions" }).click();
    await page.getByTestId("sidebar-conversation-organize").click();
    await release();
    await expect(glass).toHaveCount(0);

    await releaseDialog();
    const heading = page.getByRole("heading", { name: "Organize conversation" });
    await expect(heading).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(glass).toBeAttached();
  });
});

test.describe("phone list before the glass sidebar arrives", () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
  });

  const field = (page: Page) =>
    page.getByRole("searchbox", { name: "Search conversations" });
  const glassList = (page: Page) =>
    page.locator('[data-glass-mount="sidebar-glass"]');

  // The list is open on the current sidebar while the shell is still on its way.
  async function openListBeforeShell(
    page: Page,
    beforeReload: () => Promise<void> = async () => {},
  ) {
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await page.getByTestId("composer-textarea").fill("Chat under the shell");
    await page.getByTestId("composer-send").click();
    await expect(page.getByTestId("assistant-message")).toHaveAttribute(
      "data-status",
      "done",
      { timeout: 20_000 },
    );
    await holdScript(page, "sidebar-glass");
    const releaseShell = await holdScript(page, "app-shell-glass");
    await beforeReload();
    await page.reload();
    await waitForBootstrap(page);
    await page.getByRole("button", { name: "Open sidebar" }).click();
    await expect(page.getByTestId("sidebar-conversation-link")).toBeVisible();
    return releaseShell;
  }

  const placeholder = (page: Page) => page.locator("[data-sidebar-wait]");
  const shellReady = async (page: Page) =>
    expect(page.getByTestId("app-shell-glass")).toBeAttached();

  test("a row held while the shell arrives still opens its chat", async ({
    page,
  }) => {
    const releaseShell = await openListBeforeShell(page);
    await page.getByTestId("sidebar-conversation-link").hover();
    await page.mouse.down();
    await releaseShell();
    await page.mouse.up();
    await expect(page.getByTestId("assistant-message")).toBeVisible();
    await expect(page.locator(".g-shell-list-screen")).toHaveCount(0);
  });

  // The shell shifts an open list by a few pixels, which would slide a row out
  // from under a press on its edge.
  for (const edge of ["top", "bottom"] as const) {
    test(`a press on a row's ${edge} edge holds it still while the shell arrives`, async ({
      page,
    }) => {
      const releaseShell = await openListBeforeShell(page);
      const row = page.getByTestId("sidebar-conversation-link");
      const before = (await row.boundingBox())!;
      await page.mouse.move(
        before.x + before.width / 2,
        edge === "top" ? before.y + 2 : before.y + before.height - 2,
      );
      await page.mouse.down();
      // Pressed, the row shrinks a little. Compare once that has settled.
      await page.waitForTimeout(500);
      const pressed = await row.boundingBox();
      await releaseShell();
      expect(await row.boundingBox()).toEqual(pressed);
      await page.mouse.up();
      await expect(page.getByTestId("assistant-message")).toBeVisible();
      await expect(page.locator(".g-shell-list-screen")).toHaveCount(0);
    });
  }

  // On a phone the placeholder replaces the list as the shell arrives.
  test("a press holds the current list while the shell arrives", async ({
    page,
  }) => {
    const releaseShell = await openListBeforeShell(page);
    const row = page.getByTestId("sidebar-conversation-link");
    const touch = { pointerType: "touch", pointerId: 99, bubbles: true };
    await row.dispatchEvent("pointerdown", touch);
    const pressed = await row.elementHandle();
    await releaseShell();
    await expect(placeholder(page)).toHaveCount(0);
    expect(await pressed!.evaluate((node) => node.isConnected)).toBe(true);
    await row.dispatchEvent("pointerup", touch);
    await expect(placeholder(page)).toBeVisible();
  });

  test("a tag chosen before the shell arrives still filters the placeholder", async ({
    page,
  }) => {
    await listOrganizedChats(page);
    await holdScript(page, "sidebar-glass");
    const releaseShell = await holdScript(page, "app-shell-glass");
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await page.getByRole("button", { name: "Open sidebar" }).click();
    await page.getByRole("button", { name: "Collections" }).click();
    await page.getByTestId("sidebar-tag-filter").click();
    await releaseShell();
    await expect(placeholder(page)).toBeVisible();
    await expect(
      placeholder(page).getByTestId("sidebar-conversation-title"),
    ).toHaveText(["Trip plan"]);
    await expect(page.locator(".g-chats-title")).toHaveText("Travel");
  });

  for (const control of ["Account menu", "Filters"] as const) {
    test(`focus stays on ${control} when the sidebar replaces the placeholder`, async ({
      page,
    }) => {
      const release = await holdScript(page, "sidebar-glass");
      await gotoWithGlass(page);
      await waitForBootstrap(page);
      await shellReady(page);
      await page.getByRole("button", { name: "Open sidebar" }).click();
      await expect(placeholder(page)).toBeVisible();
      if (control === "Filters") await field(page).fill("a");
      // The placeholder's account button is named for where it leads.
      const before = placeholder(page).getByRole("button", {
        name: control === "Filters" ? "Filters" : "Settings",
      });
      await before.focus();
      await release();
      await expect(glassList(page)).toBeAttached();
      await expect(
        page.getByRole("button", { name: new RegExp(`${control}$`) }),
      ).toBeFocused();
    });
  }

  const inUse: {
    name: string;
    start: (page: Page) => Promise<void>;
    check: (page: Page) => Promise<void>;
  }[] = [
    {
      name: "an open row menu",
      start: (page) =>
        page.getByRole("button", { name: "Conversation actions" }).click(),
      check: (page) =>
        expect(page.getByRole("menuitem", { name: "Rename" })).toBeVisible(),
    },
    {
      name: "a rename in progress",
      start: async (page) => {
        await page
          .getByRole("button", { name: "Conversation actions" })
          .click();
        await page.getByRole("menuitem", { name: "Rename" }).click();
        await page
          .getByTestId("sidebar-conversation-rename-input")
          .fill("Half typed");
      },
      check: async (page) => {
        const input = page.getByTestId("sidebar-conversation-rename-input");
        await expect(input).toBeFocused();
        await expect(input).toHaveValue("Half typed");
      },
    },
    {
      name: "a multiple selection",
      start: async (page) => {
        await page.getByRole("button", { name: "Account menu" }).click();
        await page.getByTestId("sidebar-select-mobile").click();
      },
      check: (page) =>
        expect(page.getByTestId("sidebar-bulk-bar")).toBeVisible(),
    },
    {
      name: "a delete confirmation",
      start: async (page) => {
        await page
          .getByRole("button", { name: "Conversation actions" })
          .click();
        await page.getByRole("menuitem", { name: "Delete" }).click();
      },
      check: (page) =>
        expect(
          page.getByRole("dialog", { name: "Delete conversation?" }),
        ).toBeVisible(),
    },
  ];
  for (const { name, start, check } of inUse) {
    test(`${name} survives the shell arriving`, async ({ page }) => {
      const releaseShell = await openListBeforeShell(page);
      await start(page);
      await check(page);
      await releaseShell();
      await shellReady(page);
      await check(page);
      await expect(placeholder(page)).toHaveCount(0);
    });
  }

  test("a delete confirmation still loading survives the shell arriving", async ({
    page,
  }) => {
    let releaseDialog: () => Promise<void> = async () => {};
    let releaseMenu: () => Promise<void> = async () => {};
    const releaseShell = await openListBeforeShell(page, async () => {
      releaseDialog = await holdScript(page, "dialog-impl");
      releaseMenu = await holdScript(page, "dropdown-menu-impl");
    });
    // The menu's code replaces the pressed button when it arrives.
    await page.getByRole("button", { name: "Conversation actions" }).click();
    await releaseMenu();
    await page.getByRole("menuitem", { name: "Delete" }).click();
    await releaseShell();
    await shellReady(page);
    await releaseDialog();
    await expect(
      page.getByRole("dialog", { name: "Delete conversation?" }),
    ).toBeVisible();
    await expect(placeholder(page)).toHaveCount(0);
  });

  test("the caret and a composed word survive the shell arriving", async ({
    page,
  }) => {
    const releaseShell = await openListBeforeShell(page);
    await field(page).fill("ab");
    await field(page).evaluate((node) =>
      (node as HTMLInputElement).setSelectionRange(1, 1),
    );
    const input = await page.context().newCDPSession(page);
    await input.send("Input.imeSetComposition", {
      text: "zhong",
      selectionStart: 5,
      selectionEnd: 5,
    });
    await releaseShell();
    await shellReady(page);
    await expect(field(page)).toBeFocused();
    await input.send("Input.insertText", { text: "中" });
    await expect(field(page)).toHaveValue("a中b");
    await page.keyboard.type("X");
    await expect(field(page)).toHaveValue("a中Xb");
  });

  test("an idle list is replaced as soon as the shell arrives", async ({
    page,
  }) => {
    // The idle preload of the dialog code is not a reason to keep the list.
    const releaseShell = await openListBeforeShell(page, async () => {
      await holdScript(page, "dialog-impl");
    });
    await releaseShell();
    await expect(placeholder(page)).toBeVisible();
  });

  test("a list opened after the shell never shows the current sidebar", async ({
    page,
  }) => {
    const releaseShell = await openListBeforeShell(page);
    await page.keyboard.press("Escape");
    await releaseShell();
    await shellReady(page);
    await page.evaluate(() => {
      new MutationObserver(() => {
        if (
          document.querySelector(
            '.g-shell-list-screen button[aria-label="Collapse sidebar"]',
          )
        ) {
          document.body.dataset.sawCurrentSidebar = "";
        }
      }).observe(document.body, {
        attributes: true,
        childList: true,
        subtree: true,
      });
    });
    await page.getByRole("button", { name: "Open sidebar" }).click();
    await expect(placeholder(page)).toBeVisible();
    await expect(page.locator("body")).not.toHaveAttribute(
      "data-saw-current-sidebar",
    );
  });

  test("the list shown when its stylesheet fails is styled", async ({
    page,
  }) => {
    await holdScript(page, "sidebar-glass");
    let asked = 0;
    await routeListStyles(
      page,
      (route) => {
        asked += 1;
        return route.abort();
      },
    );
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await shellReady(page);
    await page.getByRole("button", { name: "Open sidebar" }).click();
    await expect.poll(() => asked).toBeGreaterThan(0);
    // Turbopack reports the failure and the current list stays; a webpack dev
    // build does not, and the placeholder shows. Either has its styles.
    // service-worker.spec covers a production build.
    const dock = placeholder(page).locator(".g-phone-dock");
    await expect(
      page.getByRole("button", { name: "Account menu" }).or(dock),
    ).toBeVisible();
    if ((await dock.count()) > 0) {
      await expect(dock).toHaveCSS("position", "absolute");
    }
  });

  // The dialog code holds back the swap, so the list opens on the current
  // sidebar although the glass one has already loaded.
  test("focus stays in a list opened before the loaded sidebar is in place", async ({
    page,
  }) => {
    await holdScript(page, "dialog-impl");
    const releaseSidebar = await holdScript(page, "sidebar-glass");
    const dialogAsked = page.waitForRequest(/dialog-impl[^/]*\.js/);
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await shellReady(page);
    await dialogAsked;
    await releaseSidebar();
    await expect(glassList(page)).toHaveCount(0);
    await page.getByRole("button", { name: "Open sidebar" }).click();
    await expect(glassList(page)).toBeAttached();
    await expect
      .poll(() =>
        page
          .locator(".g-shell-list-screen")
          .evaluate((node) => node.contains(document.activeElement)),
      )
      .toBe(true);
  });

  test("Search and New Chat stay put, and search text and caret carry over", async ({
    page,
  }) => {
    const release = await holdScript(page, "sidebar-glass");
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await page.getByRole("button", { name: "Open sidebar" }).click();
    const waiting = page.locator("[data-sidebar-wait]");
    await expect(waiting.getByText("No Chats Yet")).toBeVisible();
    const places = async () => [
      await field(page).boundingBox(),
      await page.getByTestId("sidebar-new-chat").boundingBox(),
      await page.locator(".g-chats-title").boundingBox(),
    ];
    // The list slides in; measure once it has settled.
    await expect
      .poll(async () => (await page.locator(".g-chats-title").boundingBox())?.x)
      .toBe(0);
    const before = await places();
    await field(page).fill("abc");
    await field(page).evaluate((node) =>
      (node as HTMLInputElement).setSelectionRange(1, 1),
    );

    await release();
    await expect(glassList(page)).toBeAttached();
    await expect(field(page)).toBeFocused();
    await expect(field(page)).toHaveValue("abc");
    await page.keyboard.type("X");
    await expect(field(page)).toHaveValue("aXbc");
    await field(page).fill("");
    expect(await places()).toEqual(before);
  });

  // Chats that exercise what a row can show: a pinned one, a tag, an expiry
  // and enough to scroll.
  async function seedChats(page: Page): Promise<void> {
    const tag = await page.request.post(`${BE_URL}/api/tags`, {
      data: { name: "Travel" },
    });
    expect(tag.ok()).toBe(true);
    const { id: tagId } = (await tag.json()) as { id: string };
    for (let i = 1; i <= 14; i++) {
      const created = await page.request.post(`${BE_URL}/api/conversations`, {
        data: { selectedTierId: "fast" },
      });
      expect(created.ok()).toBe(true);
      const { id } = (await created.json()) as { id: string };
      const patched = await page.request.patch(
        `${BE_URL}/api/conversations/${id}`,
        {
          data: {
            title: `Chat ${String(i).padStart(2, "0")}`,
            ...(i === 3 ? { pinned: true } : {}),
            ...(i === 13 ? { tagIds: [tagId] } : {}),
            ...(i === 12 ? { retentionDays: 30 } : {}),
          },
        },
      );
      expect(patched.ok()).toBe(true);
    }
  }

  for (const state of ["scrolled", "searching"] as const) {
    test(`rows neither move nor change when the sidebar arrives, ${state}`, async ({
      page,
    }) => {
      await gotoWithGlass(page);
      await waitForBootstrap(page);
      await seedChats(page);
      const release = await holdScript(page, "sidebar-glass");
      await page.reload();
      await waitForBootstrap(page);
      await page.getByTestId("composer-textarea").fill("Half written");
      const open = page.getByRole("button", { name: "Open sidebar" });
      const list = page.locator(".g-shell-list-screen");
      await open.click();
      await list.locator(".g-row", { hasText: "Chat 14" }).click();
      await expect(list).toHaveCount(0);
      await open.click();
      await expect(placeholder(page)).toBeVisible();
      await expect
        .poll(async () => (await list.boundingBox())?.x)
        .toBe(0);
      if (state === "searching") {
        await field(page).fill("Chat 1");
        await expect(list.getByText("5 Chats")).toBeVisible();
      } else {
        await expect(list.getByTestId("sidebar-draft-link")).toBeVisible();
        await list.locator(".g-list-scroll").evaluate((node) => {
          node.scrollTop = 120;
        });
      }
      const rows = () =>
        list.locator(".g-gh, .g-row").evaluateAll((nodes) =>
          nodes.map((node) => {
            const box = node.getBoundingClientRect();
            return {
              text: (node as HTMLElement).innerText.replace(/\s+/g, " ").trim(),
              y: Math.round(box.y),
              height: Math.round(box.height),
              current: node.getAttribute("aria-current"),
            };
          }),
        );
      const before = await rows();
      expect(before.filter((row) => row.current === "page")).toHaveLength(1);

      await release();
      await expect(glassList(page)).toBeAttached();
      expect(await rows()).toEqual(before);
    });
  }

  test("known chats open, and Settings opens, while the sidebar is still loading", async ({
    page,
  }) => {
    await holdScript(page, "sidebar-glass");
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await page.getByTestId("composer-textarea").fill("Only chat");
    await page.getByTestId("composer-send").click();
    await expect(page.getByTestId("assistant-message")).toHaveAttribute(
      "data-status",
      "done",
      { timeout: 20_000 },
    );
    const open = page.getByRole("button", { name: "Open sidebar" });
    const waiting = placeholder(page);
    const row = waiting.getByTestId("sidebar-conversation-link");
    await open.click();
    await waiting.getByTestId("sidebar-new-chat").click();
    await expect(page.getByTestId("assistant-message")).toHaveCount(0);

    await open.click();
    await row.click();
    await expect(page.locator(".g-shell-list-screen")).toHaveCount(0);
    await expect(page.getByTestId("assistant-message")).toBeVisible();

    await open.click();
    await waiting.getByRole("button", { name: "Settings" }).click();
    await expect(page.getByTestId("open-memory-button")).toBeVisible();
  });

  test("a sidebar script that fails under a finger swaps after it lifts, keeping the caret", async ({
    page,
  }) => {
    let fail: () => void = () => {};
    const held = new Promise<void>((resolve) => {
      fail = resolve;
    });
    await page.route(
      (url) => url.href.includes("sidebar-glass") && !url.href.includes(".css"),
      async (route) => {
        await held;
        await route.abort();
      },
    );
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await page.getByRole("button", { name: "Open sidebar" }).click();
    await expect(placeholder(page)).toBeVisible();
    await field(page).fill("ab");
    await field(page).evaluate((node) =>
      (node as HTMLInputElement).setSelectionRange(1, 1),
    );
    const newChat = page.getByTestId("sidebar-new-chat");
    const touch = { pointerType: "touch", pointerId: 99, bubbles: true };
    await newChat.dispatchEvent("pointerdown", touch);
    fail();
    await page.waitForTimeout(1000);
    await expect(placeholder(page)).toBeVisible();
    await newChat.dispatchEvent("pointerup", touch);
    await expect(
      page.getByRole("button", { name: "Collapse sidebar" }),
    ).toBeVisible();
    await expect(field(page)).toBeFocused();
    await page.keyboard.type("X");
    await expect(field(page)).toHaveValue("aXb");
  });

  test("the swap waits for a press and for a word being composed", async ({
    page,
  }) => {
    const release = await holdScript(page, "sidebar-glass");
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await page.getByRole("button", { name: "Open sidebar" }).click();
    await field(page).focus();
    const input = await page.context().newCDPSession(page);
    await input.send("Input.imeSetComposition", {
      text: "zhong",
      selectionStart: 5,
      selectionEnd: 5,
    });
    const newChat = page.getByTestId("sidebar-new-chat");
    const touch = { pointerType: "touch", pointerId: 99, bubbles: true };
    await newChat.dispatchEvent("pointerdown", touch);
    await release();
    await expect(glassList(page)).toHaveCount(0);
    await newChat.dispatchEvent("pointerup", touch);
    await page.waitForTimeout(500);
    await expect(glassList(page)).toHaveCount(0);
    await input.send("Input.insertText", { text: "中" });
    await expect(glassList(page)).toBeAttached();
    await expect(field(page)).toHaveValue("中");
  });

  test("a chat list that failed to load says so while waiting", async ({
    page,
  }) => {
    await holdScript(page, "sidebar-glass");
    await page.route("**/api/bootstrap", (route) => route.abort());
    await gotoWithGlass(page);
    // Nothing else marks this page as loaded: its bootstrap fails.
    await expect(page.getByTestId("app-shell-glass")).toBeAttached();
    await page.getByRole("button", { name: "Open sidebar" }).click();
    const notice = page.locator("[data-sidebar-wait]").getByRole("alert");
    await expect(notice).toContainText("Couldn't Load Your Chats");
    const retry = notice.getByRole("button", { name: "Try Again" });
    await expect(retry).toBeVisible();

    // Settings styles .g-empty too. Check the gaps once its rule has arrived.
    await expect
      .poll(() =>
        page.evaluate(() => {
          const probe = document.body.appendChild(document.createElement("div"));
          probe.className = "g-empty";
          const { display } = getComputedStyle(probe);
          probe.remove();
          return display;
        }),
      )
      .toBe("grid");
    const gaps = await notice.evaluate((node) => {
      const boxes = [...node.children].map((c) => c.getBoundingClientRect());
      return boxes
        .slice(1)
        .map((box, i) => Math.round(box.top - boxes[i]!.bottom));
    });
    // Icon, title, text, Try Again.
    expect(gaps).toEqual([8, 8, 20]);
  });

  test("a sidebar script that fails to load shows the current sidebar at once", async ({
    page,
  }) => {
    await page.route(
      (url) =>
        url.href.includes("sidebar-glass") && !url.href.includes(".css"),
      (route) => route.abort(),
    );
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    await page.getByRole("button", { name: "Open sidebar" }).click();
    await expect(
      page.getByRole("button", { name: "Collapse sidebar" }),
    ).toBeVisible({ timeout: 2_000 });
  });

  test("without the glass shell, Escape or a press beside the list closes it", async ({
    page,
  }) => {
    await page.route(
      (url) =>
        url.href.includes("app-shell-glass") && !url.href.includes(".css"),
      (route) => route.abort(),
    );
    await gotoWithGlass(page);
    await waitForBootstrap(page);
    const opener = page.getByRole("button", { name: "Open sidebar" });
    const list = page.locator("[data-shell-frame] > aside");

    await opener.click();
    await expect(list).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(list).toBeHidden();
    await expect(opener).toBeFocused();

    await opener.click();
    await expect(list).toBeVisible();
    await page.mouse.click(360, 400);
    await expect(list).toBeHidden();
    await expect(opener).toBeFocused();
  });
});

test("phone No Matches keeps its own spacing", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await gotoWithGlass(page);
  await waitForBootstrap(page);
  await expect(page.locator('[data-glass-mount="sidebar-glass"]')).toBeAttached();
  await page.getByRole("button", { name: "Open sidebar" }).click();
  await page
    .getByRole("searchbox", { name: "Search conversations" })
    .fill("nothing matches this");
  await expect(
    page.locator(".g-empty", { hasText: "No Matches" }),
  ).toHaveCSS("padding-top", "64px");
});

test("the wide failed state keeps its own spacing", async ({ page }) => {
  await page.setViewportSize({ width: 820, height: 800 });
  await page.route("**/api/bootstrap", (route) => route.abort());
  await gotoWithGlass(page);
  const failed = page.locator(".g-empty.g-list-fail");
  await expect(failed).toBeVisible();
  await expect(failed).toHaveCSS("padding-top", "0px");
});

test("the install row leaves the account its own line", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await gotoWithGlass(page);
  await waitForBootstrap(page);
  await expect(
    page.locator('[data-glass-mount="sidebar-glass"]'),
  ).toBeAttached();
  await page.evaluate(() => {
    window.dispatchEvent(
      Object.assign(new Event("beforeinstallprompt"), {
        prompt: async () => undefined,
        userChoice: Promise.resolve({ outcome: "dismissed" }),
      }),
    );
  });
  const row = page.getByTestId("install-app-row");
  await expect(row).toBeVisible();
  await expect(
    row.getByRole("button", { name: "Install App", exact: true }),
  ).toBeVisible();
  const account = page.locator(".g-acct");
  const name = account.locator(".g-clip").first();
  const rowBox = (await row.boundingBox())!;
  expect((await account.boundingBox())!.y).toBeGreaterThanOrEqual(
    rowBox.y + rowBox.height,
  );
  // The whole name shows.
  expect(
    await name.evaluate((node) => node.scrollWidth <= node.clientWidth),
  ).toBe(true);
  expect((await name.boundingBox())!.width).toBeGreaterThan(30);
});

test("phone Search sits on glass that hides the rows under it", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-reduced-transparency", value: "reduce" }],
  });
  await gotoWithGlass(page);
  await waitForBootstrap(page);
  await expect(page.locator('[data-glass-mount="sidebar-glass"]')).toBeAttached();
  await page.getByRole("button", { name: "Open sidebar" }).click();
  // Under Reduce Transparency the surface is opaque: an rgb() with no alpha.
  const fill = page
    .locator("[data-glass-surface]")
    .filter({ has: page.getByRole("searchbox") })
    .locator(".fx .a");
  await expect(fill).toHaveCSS("background-color", /^rgb\(/);
});

// How far descenders and accents reach into the lines around them depends on
// the font, and machines differ. These screenshots use one that ships with
// Next, placed in the line box by the metrics given here.
async function useTestFont(
  page: Page,
  ascent: string,
  descent: string,
): Promise<void> {
  const file = join(
    dirname(require.resolve("next/package.json")),
    "dist/next-devtools/server/font/geist-latin.woff2",
  );
  const source = readFileSync(file).toString("base64");
  await page.addStyleTag({
    content: `@font-face {
        font-family: "List Test";
        src: url(data:font/woff2;base64,${source}) format("woff2");
        font-weight: 100 900;
        ascent-override: ${ascent};
        descent-override: ${descent};
        line-gap-override: 0%;
      }
      html[data-glass] { --font: "List Test" !important; }`,
  });
  const loaded = await page.evaluate(async () =>
    (await document.fonts.load('34px "List Test"', "ÄMg")).map(
      (face) => face.status,
    ),
  );
  expect(loaded).toEqual(["loaded"]);
}

test.describe("phone chat list heading, dock and large text", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  async function openList(page: Page, path = "/"): Promise<void> {
    await gotoWithGlass(page, path);
    await waitForBootstrap(page);
    await page.getByRole("button", { name: "Open sidebar" }).click();
    await expect(
      page.locator('[data-glass-mount="sidebar-glass"]'),
    ).toBeAttached();
    // The page slides in; pictures of a moving row differ.
    await expect
      .poll(() =>
        page
          .locator(".g-list-phone")
          .evaluate((node) => node.getBoundingClientRect().x),
      )
      .toBe(0);
  }

  for (const [width, path] of [
    [390, "/"],
    [320, "/?text=AX5"],
  ] as const) {
    test(`the selection toolbar can be pressed at ${width}${path}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 844 });
      await listOrganizedChats(page);
      await page.route("**/api/conversations/bulk", (route) =>
        route.fulfill({ json: { affected: 1 } }),
      );
      await openList(page, path);
      await page.getByRole("button", { name: "More", exact: true }).click();
      await page.getByTestId("sidebar-select-mobile").click();
      await page.locator(".g-rowwrap", { hasText: "Loose note" }).click();

      // The toolbar replaces Search and New chat, for every kind of input.
      const search = page.getByRole("searchbox", {
        name: "Search conversations",
      });
      const list = page.locator(".g-list-phone");
      await expect(list.getByRole("searchbox")).toHaveCount(0);
      await expect(list.getByRole("button", { name: "New chat" })).toHaveCount(
        0,
      );

      const archive = page.getByTestId("sidebar-bulk-archive");
      const remove = page.getByTestId("sidebar-bulk-delete");
      // A covered button still counts as visible, so ask what a press hits.
      for (const button of [archive, remove]) {
        await expect
          .poll(() =>
            button.evaluate((node) => {
              const box = node.getBoundingClientRect();
              return node.contains(
                document.elementFromPoint(
                  box.x + box.width / 2,
                  box.y + box.height / 2,
                ),
              );
            }),
          )
          .toBe(true);
      }
      await remove.click();
      await expect(
        page.getByTestId("sidebar-bulk-delete-confirm"),
      ).toBeVisible();
      await page.getByRole("button", { name: "Cancel" }).click();
      const more = page.getByRole("button", { name: "More", exact: true });
      await page.getByTestId("sidebar-bulk-cancel").click();
      await expect(more).toBeFocused();
      await expect(search).toBeVisible();
      await expect(list.getByRole("button", { name: "New chat" })).toBeVisible();

      await more.click();
      await page.getByTestId("sidebar-select-mobile").click();
      await page.locator(".g-rowwrap", { hasText: "Loose note" }).click();
      const sent = page.waitForRequest("**/api/conversations/bulk");
      await archive.click();
      await sent;
      await expect(page.getByTestId("sidebar-bulk-bar")).toHaveCount(0);
      await expect(more).toBeFocused();
    });
  }

  test("selected archived chats can be unarchived", async ({ page }) => {
    const id = "00000000-0000-4000-8000-000000000001";
    await page.route("**/api/bootstrap", async (route) => {
      const response = await route.fetch();
      const body = await response.json();
      body.conversations = [
        {
          id,
          title: "Old plan",
          updatedAt: "2026-06-01T12:00:00Z",
          isTemporary: false,
          archived: true,
        },
      ];
      await route.fulfill({ response, json: body });
    });
    await page.route("**/api/conversations/bulk", (route) =>
      route.fulfill({ json: { affected: 1 } }),
    );
    await openList(page);
    await page.getByRole("button", { name: "Filter chats" }).click();
    await page.getByRole("menuitem", { name: "Archive", exact: true }).click();
    await page.getByRole("button", { name: "More", exact: true }).click();
    await page.getByTestId("sidebar-select-mobile").click();
    await page.locator(".g-rowwrap", { hasText: "Old plan" }).click();

    const unarchive = page.getByTestId("sidebar-bulk-unarchive");
    await expect(unarchive).toHaveText("Unarchive");
    await expect(unarchive).toHaveAccessibleName("Unarchive selected");
    const sent = page.waitForRequest("**/api/conversations/bulk");
    await unarchive.click();
    expect((await sent).postDataJSON()).toEqual({
      conversationIds: [id],
      action: "unarchive",
    });
    await expect(page.getByTestId("sidebar-bulk-bar")).toHaveCount(0);
  });

  for (const width of [390, 1280]) {
    test(`Delete after Archive leaves the archived chat alone at ${width}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 844 });
      await listOrganizedChats(page);
      await page.route("**/api/conversations/bulk", (route) =>
        route.fulfill({ json: { affected: 1 } }),
      );
      const startSelecting = async () => {
        await page.getByRole("button", { name: "More", exact: true }).click();
        await page
          .getByTestId(
            width < 768 ? "sidebar-select-mobile" : "sidebar-select-toggle",
          )
          .click();
      };
      const row = (title: string) =>
        page.locator(".g-rowwrap", { hasText: title });
      if (width < 768) await openList(page);
      else {
        await gotoWithGlass(page);
        await waitForBootstrap(page);
        await expect(
          page.locator('[data-glass-mount="sidebar-glass"]'),
        ).toBeAttached();
      }

      await startSelecting();
      await row("Loose note").click();
      await page.getByTestId("sidebar-bulk-archive").click();
      await expect(page.getByTestId("sidebar-bulk-bar")).toHaveCount(0);

      await startSelecting();
      await expect(page.getByTestId("sidebar-bulk-delete")).toBeDisabled();
      await row("Trip plan").click();
      await page.getByTestId("sidebar-bulk-delete").click();
      await expect(
        page.getByRole("alertdialog", { name: "Delete conversation?" }),
      ).toBeVisible();
      const sent = page.waitForRequest("**/api/conversations/bulk");
      await page.getByTestId("sidebar-bulk-delete-confirm").click();
      expect((await sent).postDataJSON()).toEqual({
        conversationIds: ["00000000-0000-4000-8000-000000000001"],
        action: "delete",
      });
    });
  }

  test("the phone toolbar tags the selected chats from a menu above it", async ({
    page,
  }) => {
    await listOrganizedChats(page);
    await page.route("**/api/conversations/bulk", (route) =>
      route.fulfill({ json: { affected: 1 } }),
    );
    await openList(page);
    await page.getByRole("button", { name: "More", exact: true }).click();
    await page.getByTestId("sidebar-select-mobile").click();
    const remove = page.getByTestId("sidebar-bulk-delete");
    // Nothing chosen: Delete is as quiet as its neighbours, not red.
    const color = (node: Element) => getComputedStyle(node).color;
    expect(await remove.evaluate(color)).toBe(
      await page.getByTestId("sidebar-bulk-archive").evaluate(color),
    );
    await page.locator(".g-rowwrap", { hasText: "Loose note" }).click();
    await expect(
      page.getByRole("alertdialog", { name: "Delete conversations?" }),
    ).toHaveCount(0);
    await remove.click();
    await expect(
      page.getByRole("alertdialog", { name: "Delete conversation?" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Cancel" }).click();
    await page.locator(".g-rowwrap", { hasText: "Trip plan" }).click();
    await remove.click();
    await expect(
      page.getByRole("alertdialog", { name: "Delete 2 conversations?" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Cancel" }).click();

    const bar = (await page.getByTestId("sidebar-bulk-bar").boundingBox())!;
    await page.getByTestId("sidebar-bulk-tag").click();
    const item = page.getByRole("menuitem", { name: "Travel", exact: true });
    await expect
      .poll(async () => {
        const box = await item.boundingBox();
        return box ? box.y + box.height : Infinity;
      })
      .toBeLessThanOrEqual(bar.y + 1);
    const sent = page.waitForRequest("**/api/conversations/bulk");
    await item.click();
    expect((await sent).postDataJSON()).toEqual({
      conversationIds: [
        "00000000-0000-4000-8000-000000000002",
        "00000000-0000-4000-8000-000000000001",
      ],
      action: "tag",
      tagId: "20000000-0000-4000-8000-000000000000",
    });
  });

  async function selectFromMore(page: Page): Promise<void> {
    await page.getByRole("button", { name: "More", exact: true }).click();
    await page
      .getByTestId(
        page.viewportSize()!.width < 768
          ? "sidebar-select-mobile"
          : "sidebar-select-toggle",
      )
      .click();
  }

  async function expectNothingSelected(page: Page): Promise<void> {
    await expect(page.locator(".g-list-select-title")).toHaveText(
      "Select Chats",
    );
    await expect(page.getByTestId("sidebar-bulk-count")).toHaveText(
      "0 selected",
    );
    await expect(page.getByTestId("sidebar-bulk-delete")).toBeDisabled();
    await expect(page.getByTestId("sidebar-bulk-archive")).toBeDisabled();
    await expect(page.getByTestId("sidebar-bulk-tag")).toBeDisabled();
  }

  for (const width of [390, 1280]) {
    test(`a chat filtered out of sight is not selected at ${width}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 844 });
      await listOrganizedChats(page);
      if (width < 768) await openList(page);
      else {
        await gotoWithGlass(page);
        await waitForBootstrap(page);
        await expect(
          page.locator('[data-glass-mount="sidebar-glass"]'),
        ).toBeAttached();
      }
      await page.getByRole("button", { name: "More", exact: true }).click();
      await page.getByTestId("sidebar-collections-toggle").click();
      await selectFromMore(page);
      await page.locator(".g-rowwrap", { hasText: "Loose note" }).click();
      const panel = page.getByTestId("sidebar-collections");
      await panel.getByRole("button", { name: /Travel/ }).first().click();
      await expect(
        page.locator(".g-rowwrap", { hasText: "Loose note" }),
      ).toHaveCount(0);
      await expectNothingSelected(page);
      // The choice is kept, and counts again once the chat is back.
      await page.getByTestId("sidebar-collections-clear-filter").click();
      await expect(page.locator(".g-list-select-title")).toHaveText(
        "1 Selected",
      );
    });
  }

  test("an archived chat that is folded away is not selected", async ({
    page,
  }) => {
    await page.route("**/api/bootstrap", async (route) => {
      const response = await route.fetch();
      const body = await response.json();
      body.tags = [
        { id: "20000000-0000-4000-8000-000000000000", name: "Travel" },
      ];
      body.conversations = [false, true].map((archived, n) => ({
        id: `00000000-0000-4000-8000-00000000000${n + 1}`,
        title: archived ? "Old plan" : "Loose note",
        updatedAt: "2026-06-01T12:00:00Z",
        isTemporary: false,
        archived,
      }));
      await route.fulfill({ response, json: body });
    });
    await openList(page);
    await selectFromMore(page);
    const toggle = page.getByTestId("sidebar-archived-toggle");
    await toggle.click();
    await page.locator(".g-rowwrap", { hasText: "Old plan" }).click();
    await expect(page.locator(".g-list-select-title")).toHaveText("1 Selected");
    await toggle.click();
    await expectNothingSelected(page);
  });

  test("removing the tag shown moves focus to Done", async ({ page }) => {
    await listOrganizedChats(page);
    await page.route("**/api/conversations/bulk", (route) =>
      route.fulfill({ json: { affected: 1 } }),
    );
    await openList(page);
    await page.getByRole("button", { name: "Filter chats" }).click();
    await page.getByRole("menuitem", { name: "Travel", exact: true }).click();
    await selectFromMore(page);
    await page.locator(".g-rowwrap", { hasText: "Trip plan" }).click();
    const tag = page.getByTestId("sidebar-bulk-tag");
    // Adding it leaves the chat in place, so focus goes back to Tag.
    await tag.click();
    await page.getByRole("menuitem", { name: "Travel", exact: true }).click();
    await expect(tag).toBeFocused();
    await tag.click();
    await page.getByRole("menuitem", { name: "Remove Travel" }).click();
    await expect(page.locator(".g-rowwrap")).toHaveCount(0);
    await expectNothingSelected(page);
    await expect(page.getByTestId("sidebar-bulk-cancel")).toBeFocused();
  });

  test("the delete dialog keeps its count as it closes and returns focus", async ({
    page,
  }) => {
    await listOrganizedChats(page);
    await page.route("**/api/conversations/bulk", (route) =>
      route.fulfill({ json: { affected: 2 } }),
    );
    await openList(page);
    await selectFromMore(page);
    await page.locator(".g-rowwrap", { hasText: "Loose note" }).click();
    await page.locator(".g-rowwrap", { hasText: "Trip plan" }).click();
    const remove = page.getByTestId("sidebar-bulk-delete");
    const name = "Delete 2 conversations?";
    const dialog = page.getByRole("alertdialog", { name });
    await remove.click();
    await expect(dialog).toHaveAccessibleDescription("This can't be undone.");

    // Read the title on every frame until the dialog has gone.
    const titles = page.evaluate(
      () =>
        new Promise<string[]>((resolve) => {
          const seen: string[] = [];
          const read = () => {
            const title = document.querySelector(
              '[data-slot="confirm-content"] h2',
            );
            if (!title) return resolve(seen);
            seen.push(title.textContent ?? "");
            requestAnimationFrame(read);
          };
          read();
        }),
    );
    await page.keyboard.press("Escape");
    const seen = await titles;
    expect(seen.length).toBeGreaterThan(2);
    expect([...new Set(seen)]).toEqual([name]);
    await expect(remove).toBeFocused();

    await remove.click();
    await page.getByRole("button", { name: "Cancel" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(remove).toBeFocused();

    await remove.click();
    await page.getByTestId("sidebar-bulk-delete-confirm").click();
    await expect(dialog).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "More", exact: true }),
    ).toBeFocused();
  });

  for (const { what, name, path, anchor, body, open } of [
    {
      what: "a chat",
      name: "Delete conversation?",
      path: "conversations/00000000-0000-4000-8000-000000000002",
      anchor: (page: Page) =>
        page.locator(".g-rowwrap", { hasText: "Loose note" }).locator(".g-row"),
      body: 'This will delete "Loose note" permanently. This can\'t be undone.',
      open: async (page: Page) => {
        await page
          .locator(".g-rowwrap", { hasText: "Loose note" })
          .click({ button: "right" });
        await page.getByRole("menuitem", { name: "Delete" }).click();
      },
    },
    {
      what: "a project",
      name: "Delete “Atlas”?",
      path: "projects/10000000-0000-4000-8000-000000000000",
      anchor: (page: Page) =>
        page
          .getByTestId("sidebar-collections")
          .getByRole("button", { name: "Delete" })
          .first(),
      body: "Its chats are kept and moved out of the project.",
      open: async (page: Page) => {
        await page.getByRole("button", { name: "More", exact: true }).click();
        await page.getByTestId("sidebar-collections-toggle").click();
        await page
          .getByTestId("sidebar-collections")
          .getByRole("button", { name: "Delete" })
          .first()
          .click();
      },
    },
    {
      what: "a tag",
      name: "Delete the tag “Travel”?",
      path: "tags/20000000-0000-4000-8000-000000000000",
      anchor: (page: Page) => page.getByTestId("sidebar-tag-delete"),
      body: "Chats with this tag are kept.",
      open: async (page: Page) => {
        await page.getByRole("button", { name: "More", exact: true }).click();
        await page.getByTestId("sidebar-collections-toggle").click();
        await page.getByTestId("sidebar-tag-delete").click();
      },
    },
  ]) {
    test(`confirming to delete ${what} says what and keeps it while closing`, async ({
      page,
    }) => {
      await listOrganizedChats(page);
      await page.route(`**/api/${path}`, (route) =>
        route.fulfill({ status: 204 }),
      );
      await openList(page);
      await open(page);
      const plate = page.getByRole("alertdialog", { name });
      await expect(plate).toHaveAccessibleDescription(body);
      // The words on every frame until the plate has gone.
      const words = page.evaluate(
        () =>
          new Promise<string[]>((resolve) => {
            const seen: string[] = [];
            const read = () => {
              const node = document.querySelector(
                '[data-slot="confirm-content"] .g-conf',
              );
              if (!node) return resolve(seen);
              seen.push(node.textContent ?? "");
              requestAnimationFrame(read);
            };
            read();
          }),
      );
      // Back closes the confirmation and leaves the list open.
      await page.goBack();
      const seen = await words;
      expect(seen.length).toBeGreaterThan(2);
      expect([...new Set(seen)]).toEqual([`${name}${body}DeleteCancel`]);
      await expect(page.locator(".g-shell-list-screen")).toHaveCount(1);
      await expect(anchor(page)).toBeFocused();

      // Asking again, from the control that now has focus.
      if (what === "a chat") await open(page);
      else await anchor(page).click();
      const sent = page.waitForRequest(
        (request) =>
          request.method() === "DELETE" && request.url().endsWith(path),
      );
      await plate.getByRole("button", { name: "Delete", exact: true }).click();
      await sent;
      await expect(
        page.getByRole("button", { name: "More", exact: true }),
      ).toBeFocused();
    });
  }

  test("forced colors tick only the chosen chats", async ({ page }) => {
    await page.emulateMedia({ forcedColors: "active" });
    await listOrganizedChats(page);
    await openList(page);
    await selectFromMore(page);
    await page.locator(".g-rowwrap", { hasText: "Loose note" }).click();
    await expect(page.locator(".g-ck.on svg")).toBeVisible();
    await expect(page.locator(".g-ck:not(.on) svg")).toBeHidden();
  });

  test("the bottom controls sit 8px above the safe area", async ({ page }) => {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Emulation.setSafeAreaInsetsOverride", {
      insets: { bottom: 34 },
    });
    await openList(page);
    const gap = (selector: string) =>
      page
        .locator(selector)
        .evaluate(
          (node) => window.innerHeight - 34 - node.getBoundingClientRect().bottom,
        );
    expect(await gap(".g-dock-field")).toBeCloseTo(8, 0);
    await page.getByRole("button", { name: "More", exact: true }).click();
    await page.getByTestId("sidebar-select-mobile").click();
    expect(await gap(".g-selbar")).toBeCloseTo(8, 0);
  });

  test("12 Selected and Done stay on one line at the largest text", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 844 });
    await page.route("**/api/bootstrap", async (route) => {
      const response = await route.fetch();
      const body = await response.json();
      body.conversations = Array.from({ length: 12 }, (_, n) => ({
        id: `00000000-0000-4000-8000-0000000000${10 + n}`,
        title: `Chat ${n + 1}`,
        updatedAt: "2026-06-01T12:00:00Z",
        isTemporary: false,
      }));
      await route.fulfill({ response, json: body });
    });
    await openList(page, "/?text=AX5");
    await page.getByRole("button", { name: "More", exact: true }).click();
    await page.getByTestId("sidebar-select-mobile").click();
    const rows = page.locator(".g-rowwrap");
    for (let index = 0; index < 12; index += 1) await rows.nth(index).click();
    const title = page.locator(".g-list-select-title");
    await expect(title).toHaveText("12 Selected");
    const lines = await title.evaluate((node) => {
      const range = document.createRange();
      range.selectNodeContents(node);
      return new Set([...range.getClientRects()].map((rect) => rect.top)).size;
    });
    expect(lines).toBe(1);
  });

  test("the heading names the project, tag or archive shown", async ({
    page,
  }) => {
    await listOrganizedChats(page);
    await openList(page);
    const heading = page.locator(".g-chats-title");
    for (const [item, name] of [
      ["Atlas", "Atlas"],
      ["Travel", "Travel"],
      ["Archive", "Archived"],
      ["All Chats", "Chats"],
      ["Atlas", "Atlas"],
    ]) {
      await page.getByRole("button", { name: "Filter chats" }).click();
      await page.getByRole("menuitem", { name: item, exact: true }).click();
      await expect(heading).toHaveText(name!);
    }
    // A search looks through every chat.
    const search = page.getByRole("searchbox", {
      name: "Search conversations",
    });
    await search.fill("note");
    await expect(heading).toHaveText("Chats");
    await search.fill("");
    await expect(heading).toHaveText("Atlas");
  });

  test("a long name stays within two lines at the largest text", async ({
    page,
  }) => {
    const name = "Northern-coast-expedition-logistics and family summer travel";
    await listOrganizedChats(page, name);
    await openList(page, "/?text=AX3");
    await page.getByRole("button", { name: "Filter chats" }).click();
    await page.getByRole("menuitem", { name }).click();
    const heading = page.locator(".g-chats-title");
    await expect(heading).toHaveText(name);
    const size = await heading.evaluate((node) => {
      const style = getComputedStyle(node);
      return {
        over: node.scrollWidth - node.clientWidth,
        lines:
          (node.clientHeight -
            parseFloat(style.paddingTop) -
            parseFloat(style.paddingBottom)) /
          parseFloat(style.lineHeight),
      };
    });
    expect(size.over).toBeLessThanOrEqual(0);
    expect(size.lines).toBeLessThanOrEqual(2.05);
  });

  test("wrapped rows at the largest text do not crop descenders", async ({
    page,
  }) => {
    await listOrganizedChats(page);
    await openList(page, "/?text=AX3");
    // A low baseline, so descenders end below the line box.
    await useTestFont(page, "124%", "24%");
    const row = page.locator(".g-rowwrap", { hasText: "Trip plan" });
    await expect(row).toContainText("days");
    await page.evaluate(() => document.fonts.ready);
    const shown = await row.screenshot({ animations: "disabled" });
    // Cropping nothing looks the same as not cropping at all.
    // Only up and down: a letter's soft edge can reach left of its box.
    await page.addStyleTag({
      content:
        ".g-row .t-bd, .g-row .g-clip { overflow-x: clip !important; overflow-y: visible !important; }",
    });
    const uncropped = await row.screenshot({ animations: "disabled" });
    expect(shown.equals(uncropped)).toBe(true);
  });

  test("rows fade under the dock and can still be pressed there", async ({
    page,
  }) => {
    await page.route("**/api/bootstrap", async (route) => {
      const response = await route.fetch();
      const body = await response.json();
      body.conversations = Array.from({ length: 20 }, (_, n) => ({
        id: `00000000-0000-4000-8000-0000000000${String(n).padStart(2, "0")}`,
        title: `Chat ${n}`,
        updatedAt: "2026-06-01T10:00:00Z",
        isTemporary: false,
      }));
      await route.fulfill({ response, json: body });
    });
    await openList(page);
    const dock = page.locator(".g-phone-dock");
    const fade = () =>
      dock.evaluate((node) => {
        const style = getComputedStyle(node, "::before");
        return { content: style.content, image: style.backgroundImage };
      });
    expect((await fade()).image).toContain("linear-gradient");
    await page.emulateMedia({ forcedColors: "active" });
    expect((await fade()).content).toBe("none");
    await page.emulateMedia({ forcedColors: "none" });
    // Above the controls, where only the fade lies over the row.
    const box = (await dock.boundingBox())!;
    const point = { x: 100, y: box.y - 12 };
    expect(
      await page.evaluate(
        ({ x, y }) =>
          !!document.elementFromPoint(x, y)?.closest(".g-rowwrap"),
        point,
      ),
    ).toBe(true);
    await page.mouse.click(point.x, point.y);
    await expect(page.locator(".g-shell-list-screen")).toHaveCount(0);
  });

  test("at increased contrast New chat is one flat fill", async ({ page }) => {
    await page.emulateMedia({ contrast: "more", colorScheme: "light" });
    await openList(page);
    const glass = page.locator(".g-phone-dock .lg.tinted > .fx");
    await expect(glass.locator(".e")).toHaveCSS("display", "none");
    await expect(glass.locator(".a")).toHaveCSS("top", "0px");
    await expect(glass.locator(".a")).toHaveCSS(
      "background-color",
      "rgb(13, 47, 99)",
    );
  });

  // Lines past the clamp start with tall letters; their dots must not show
  // below the last line that is kept.
  for (const { where, path, kept } of [
    { where: "heading", path: "/", kept: "MMMMMMMMM MMMMMMMMM" },
    { where: "row title", path: "/?text=AX3", kept: "MMMMMMM MMMMMMM MMMMMMM" },
  ]) {
    test(`a cut-off line does not show below the ${where}`, async ({ page }) => {
      const name = `${kept} ÄÜÄÜÄÜÄÜ`;
      await page.route("**/api/bootstrap", async (route) => {
        const response = await route.fetch();
        const body = await response.json();
        const id = "10000000-0000-4000-8000-000000000000";
        body.projects = [{ id, name }];
        body.conversations = [
          {
            id: "00000000-0000-4000-8000-000000000001",
            title: name,
            updatedAt: "2026-06-01T10:00:00Z",
            isTemporary: false,
            projectId: id,
          },
        ];
        await route.fulfill({ response, json: body });
      });
      await openList(page, path);
      // The metrics of Noto Sans CJK, which the font list names.
      await useTestFont(page, "116%", "28.8%");
      let text = page.getByTestId("sidebar-conversation-title");
      if (where === "heading") {
        await page.getByRole("button", { name: "Filter chats" }).click();
        await page.getByRole("menuitem", { name }).click();
        // The closing menu lies over the heading.
        await expect(page.getByRole("menu")).toHaveCount(0);
        text = page.locator(".g-chats-title");
      }
      await expect(text).toHaveText(name);
      await page.evaluate(() => document.fonts.ready);
      const tall = await text.screenshot({ animations: "disabled" });
      // The same kept lines, with nothing in the cut-off one that reaches up.
      await text.evaluate((node, next) => {
        node.textContent = next;
      }, `${kept} oooooooo`);
      const low = await text.screenshot({ animations: "disabled" });
      expect(tall.equals(low)).toBe(true);
    });
  }

  for (const [path, size] of [
    ["/", "17px"],
    ["/?text=AX3", "23px"],
    ["/?text=AX5", "23px"],
  ] as const) {
    test(`search text is ${size} at ${path}`, async ({ page }) => {
      await openList(page, path);
      await expect(
        page.getByRole("searchbox", { name: "Search conversations" }),
      ).toHaveCSS("font-size", size);
    });
  }
});

async function openPhoneFilters(page: Page, width: number, query: string) {
  await page.setViewportSize({ width, height: 844 });
  await gotoWithGlass(page, `/${query}`);
  await waitForBootstrap(page);
  await page.getByRole("button", { name: "Open sidebar" }).click();
  await page.getByRole("button", { name: "More", exact: true }).click();
  await page.getByTestId("sidebar-advanced-search-mobile").click();
  await page.getByTestId("search-filter-date-from").fill("2026-12-28");
  await page.getByTestId("search-filter-date-to").fill("2026-12-30");
  await page.getByTestId("search-filter-cost-min").fill("0.0025");
  await page.getByTestId("search-filter-cost-max").fill("0.0025");
}

// Each field's height, and each input's width. A date input's own parts are out
// of reach, so whether a date shows in full is checked by eye.
async function filterFields(page: Page) {
  return page.getByTestId("search-dialog").evaluate((dialog) =>
    [...dialog.querySelectorAll(".g-fld")].map((field) => {
      const input = field.querySelector("input");
      return {
        height: field.getBoundingClientRect().height,
        type: input?.type ?? "select",
        width: Math.round(input?.getBoundingClientRect().width ?? 0),
        clipped:
          input?.type === "text" && input.scrollWidth > input.clientWidth,
      };
    }),
  );
}

test.describe("phone search filters at large text sizes", () => {
  for (const width of [320, 390]) {
    for (const size of ["AX3", "AX5"]) {
      test(`costs show in full at ${width}, ${size}`, async ({ page }) => {
        await openPhoneFilters(page, width, `?text=${size}`);
        const fields = await filterFields(page);
        expect(fields.filter(({ clipped }) => clipped)).toEqual([]);
        expect(fields.map(({ height }) => height)).toEqual(Array(6).fill(44));
        await expect(page.getByTestId("search-query-input")).toHaveAttribute(
          "placeholder",
          "Search",
        );
      });
    }
  }

  test("fields keep their widths at the default text size", async ({ page }) => {
    await openPhoneFilters(page, 390, "");
    const fields = await filterFields(page);
    const inputs = fields.filter(({ type }) => type !== "select");
    expect(inputs.map(({ type, width }) => [type, width])).toEqual([
      ["date", 128],
      ["date", 128],
      ["text", 64],
      ["text", 64],
    ]);
  });
});
