// A deferred overlay can finish loading after its ready mark, while the
// placeholder button is still on screen. If the swap then runs during a
// press, the browser drops the click and the overlay stays closed. These
// tests hold the ready step, press the placeholder, release the swap, and
// then let go. They also cover the other press paths and overlay users.

import {
  expect,
  test,
  type Locator,
  type Page,
} from "./coverage-fixture";

import { BE_URL, modelModeTrigger, waitForBootstrap } from "./helpers";

const OVERLAY_SCRIPT =
  /dropdown-menu-impl|dialog-impl|drawer-impl|popover-impl|settings-dialog|command-palette|compare-view/;

type OverlayGate = {
  release: () => void;
  heldCount: () => number;
};

async function holdOverlayScripts(page: Page): Promise<OverlayGate> {
  let releaseHold: () => void = () => {};
  const held = new Promise<void>((resolve) => {
    releaseHold = resolve;
  });
  let waiting = 0;
  await page.route("**/*", async (route) => {
    const request = route.request();
    if (
      request.resourceType() === "script" &&
      OVERLAY_SCRIPT.test(request.url())
    ) {
      waiting += 1;
      await held;
      waiting -= 1;
    }
    await route.continue();
  });
  return {
    release: () => releaseHold(),
    heldCount: () => waiting,
  };
}

async function setOverlayMountHeld(page: Page, held: boolean): Promise<void> {
  await page.evaluate((next) => {
    window.dispatchEvent(
      new CustomEvent("olune:overlay-mount-hold", { detail: next }),
    );
  }, held);
}

async function setPressFallbackHeld(page: Page, held: boolean): Promise<void> {
  await page.evaluate((next) => {
    window.dispatchEvent(
      new CustomEvent("olune:overlay-press-fallback-hold", { detail: next }),
    );
  }, held);
}

async function flushPressFallbacks(page: Page): Promise<void> {
  await page.evaluate(() => {
    window.dispatchEvent(new Event("olune:overlay-press-fallback-flush"));
  });
}

async function createConversation(page: Page): Promise<string> {
  await page.request.get(`${BE_URL}/api/bootstrap`);
  const created = await page.request.post(`${BE_URL}/api/conversations`, {
    data: { selectedTierId: "smart", isTemporary: false },
  });
  expect(created.status()).toBe(201);
  const { id } = (await created.json()) as { id: string };
  return id;
}

async function conversationActions(
  page: Page,
  conversationId: string,
): Promise<Locator> {
  const row = page.locator(`[data-conversation-id="${conversationId}"]`);
  await expect(row).toBeVisible();
  await row.hover();
  const trigger = row.getByRole("button", { name: "Conversation actions" });
  await expect(trigger).toBeVisible();
  return trigger;
}

async function centerOf(trigger: Locator): Promise<{ x: number; y: number }> {
  await expect(trigger).toBeVisible();
  await trigger.hover();
  await expect
    .poll(async () => trigger.boundingBox(), { timeout: 5_000 })
    .toBeTruthy();
  const box = await trigger.boundingBox();
  expect(box).toBeTruthy();
  return {
    x: box!.x + box!.width / 2,
    y: box!.y + box!.height / 2,
  };
}

async function waitForOverlayScript(page: Page, token: string): Promise<void> {
  await page.waitForFunction(
    (name) =>
      performance
        .getEntriesByType("resource")
        .some(
          (entry) =>
            entry.name.includes(name) &&
            (entry as PerformanceResourceTiming).responseEnd > 0,
        ),
    token,
    { timeout: 15_000 },
  );
}

async function releaseReadyStepDuringPress(
  page: Page,
  trigger: Locator,
): Promise<void> {
  const placeholderSlot = await trigger.getAttribute("data-slot");
  await setOverlayMountHeld(page, false);
  // Without the fix, releasing the ready step swaps the placeholder before
  // pointer up. With the fix, the placeholder stays, so this poll times out
  // and the press can finish on the same node.
  try {
    await expect
      .poll(async () => trigger.getAttribute("data-slot"), { timeout: 2_000 })
      .not.toBe(placeholderSlot);
  } catch {
    // The press hold kept the placeholder in place.
  }
}

async function expectMenuOpenOnce(page: Page): Promise<void> {
  const menu = page.getByRole("menu");
  await expect(menu).toBeVisible();
  await expect(menu).toHaveCount(1);
  await expect(menu).toBeVisible();
  await expect(menu).toHaveCount(1);
}

async function openHeldPage(page: Page): Promise<OverlayGate> {
  const gate = await holdOverlayScripts(page);
  await page.goto("/");
  await waitForBootstrap(page);
  await expect.poll(() => gate.heldCount(), { timeout: 10_000 }).toBeGreaterThan(0);
  await setOverlayMountHeld(page, true);
  gate.release();
  return gate;
}

async function pressPlaceholder(
  page: Page,
  trigger: Locator,
): Promise<void> {
  const point = await centerOf(trigger);
  await page.mouse.move(point.x, point.y);
  await page.mouse.down();
  await releaseReadyStepDuringPress(page, trigger);
  await page.mouse.up();
}

test.describe("deferred overlay press", () => {
  test("ready-step release between pointer down and pointer up still opens Conversation actions", async ({
    page,
  }) => {
    const conversationId = await createConversation(page);
    await openHeldPage(page);
    await waitForOverlayScript(page, "dropdown-menu-impl");
    const trigger = await conversationActions(page, conversationId);
    await expect(trigger).toHaveAttribute("data-slot", "button");

    await pressPlaceholder(page, trigger);

    await expectMenuOpenOnce(page);
    await expect(page.getByRole("menuitem", { name: "Delete" })).toBeVisible();
  });

  test("mouse, touch, and keyboard each open Conversation actions once", async ({
    page,
    browser,
  }) => {
    const conversationId = await createConversation(page);
    await page.goto("/");
    await waitForBootstrap(page);
    const trigger = await conversationActions(page, conversationId);

    await trigger.click();
    await expectMenuOpenOnce(page);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menu")).toHaveCount(0);

    await trigger.focus();
    await page.keyboard.press("Enter");
    await expectMenuOpenOnce(page);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menu")).toHaveCount(0);

    await trigger.focus();
    await page.keyboard.press(" ");
    await expectMenuOpenOnce(page);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menu")).toHaveCount(0);

    const touch = await browser.newContext({
      hasTouch: true,
      viewport: { width: 1280, height: 720 },
    });
    const touchPage = await touch.newPage();
    const touchId = await createConversation(touchPage);
    await touchPage.goto("/");
    await waitForBootstrap(touchPage);
    const touchTrigger = await conversationActions(touchPage, touchId);
    await touchTrigger.tap();
    await expectMenuOpenOnce(touchPage);
    await touch.close();
  });

  test("a press that slides off Conversation actions does not open the menu", async ({
    page,
  }) => {
    const conversationId = await createConversation(page);
    await page.goto("/");
    await waitForBootstrap(page);
    const trigger = await conversationActions(page, conversationId);
    const point = await centerOf(trigger);

    await page.mouse.move(point.x, point.y);
    await page.mouse.down();
    await page.mouse.move(point.x + 80, point.y + 80);
    await page.mouse.up();

    await expect(page.getByRole("menu")).toHaveCount(0);
    await trigger.click();
    await expectMenuOpenOnce(page);
  });

  test("ready-step release between pointer down and pointer up still opens Chat menu", async ({
    page,
  }) => {
    await openHeldPage(page);
    await waitForOverlayScript(page, "dropdown-menu-impl");
    const chatMenu = page.getByRole("button", { name: "Chat menu" });
    await expect(chatMenu).toBeVisible();

    await pressPlaceholder(page, chatMenu);

    await expectMenuOpenOnce(page);
  });

  test("ready-step release between pointer down and pointer up still opens More actions", async ({
    page,
  }) => {
    await openHeldPage(page);
    await waitForOverlayScript(page, "popover-impl");
    const more = page.getByTestId("composer-more-actions");
    await expect(more).toBeVisible();
    await expect(more).toHaveAttribute("data-slot", "button");

    await pressPlaceholder(page, more);

    await expect(
      page.getByRole("button", { name: "Insert a prompt template" }),
    ).toBeVisible();
  });

  test("a later overlay press still opens after an earlier press fallback", async ({
    page,
  }) => {
    await openHeldPage(page);
    await waitForOverlayScript(page, "dropdown-menu-impl");
    await waitForOverlayScript(page, "popover-impl");
    await setPressFallbackHeld(page, true);

    const chatMenu = page.getByRole("button", { name: "Chat menu" });
    await pressPlaceholder(page, chatMenu);
    await expectMenuOpenOnce(page);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menu")).toHaveCount(0);

    await setOverlayMountHeld(page, true);
    const more = page.getByTestId("composer-more-actions");
    await expect(more).toHaveAttribute("data-slot", "button");
    const point = await centerOf(more);
    await page.mouse.move(point.x, point.y);
    await page.mouse.down();
    await setOverlayMountHeld(page, false);
    await flushPressFallbacks(page);
    try {
      await expect
        .poll(async () => more.getAttribute("data-slot"), { timeout: 2_000 })
        .not.toBe("button");
    } catch {
      // The later press kept its hold, so the placeholder stayed put.
    }
    await page.mouse.up();

    await expect(
      page.getByRole("button", { name: "Insert a prompt template" }),
    ).toBeVisible();
  });

  test("ready-step release between pointer down and pointer up still opens the mobile model sheet", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openHeldPage(page);
    await waitForOverlayScript(page, "dialog-impl");
    const model = page.locator('[data-testid="model-mode-trigger"]:visible');
    await expect(model).toBeVisible();

    await pressPlaceholder(page, model);

    await expect(
      page.getByRole("dialog", { name: "Model and reasoning" }),
    ).toBeVisible();
    await page.keyboard.press("Escape");

    await page.getByRole("button", { name: "Open sidebar" }).click();
    await expect(page.getByRole("dialog", { name: "Navigation" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog", { name: "Navigation" })).toHaveCount(0);
  });

  test("pressing a menu button that has not loaded keeps the drawer around it", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 600, height: 900 });
    let release: () => void = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route(/dropdown-menu-impl/, async (route) => {
      await held;
      await route.continue();
    });
    await page.goto("/");
    await waitForBootstrap(page);
    await page.getByRole("button", { name: "Open sidebar" }).click();
    const drawer = page.locator('[data-slot="drawer-content"]');
    await expect(drawer).toBeVisible();
    const node = (await drawer.elementHandle())!;

    await page.getByRole("button", { name: "Account menu" }).hover();
    await page.mouse.down();
    // Two frames, so a render caused by the press has committed.
    await page.evaluate(
      () =>
        new Promise((done) =>
          requestAnimationFrame(() => requestAnimationFrame(done)),
        ),
    );
    expect(await node.evaluate((element) => element.isConnected)).toBe(true);
    await page.mouse.up();

    release();
    await expect(
      page.getByRole("menuitem", { name: "Settings" }),
    ).toBeVisible();
  });

});

// Mounting the real overlay replaces the placeholder button with a new DOM
// node. Keyboard focus has to follow it, or the next Enter goes to <body>.
const FOCUS_CASES = [
  {
    name: "Chat menu",
    viewport: { width: 1280, height: 720 },
    trigger: (page: Page) => page.getByRole("button", { name: "Chat menu" }),
    overlay: (page: Page) => page.getByRole("menu"),
  },
  {
    name: "model picker menu",
    viewport: { width: 1280, height: 720 },
    trigger: (page: Page) => modelModeTrigger(page),
    overlay: (page: Page) => page.getByRole("menu"),
  },
  {
    name: "More actions popover",
    viewport: { width: 1280, height: 720 },
    trigger: (page: Page) => page.getByTestId("composer-more-actions"),
    overlay: (page: Page) =>
      page.getByRole("button", { name: "Insert a prompt template" }),
  },
  {
    name: "mobile model dialog",
    viewport: { width: 390, height: 844 },
    trigger: (page: Page) => modelModeTrigger(page),
    overlay: (page: Page) =>
      page.getByRole("dialog", { name: "Model and reasoning" }),
  },
];

// Releases the hold and waits until the placeholder node has left the page.
async function swapPlaceholder(page: Page, trigger: Locator): Promise<void> {
  const placeholder = (await trigger.elementHandle())!;
  await setOverlayMountHeld(page, false);
  await expect
    .poll(() => placeholder.evaluate((node) => node.isConnected))
    .toBe(false);
}

async function openPlaceholderPage(page: Page): Promise<void> {
  await page.goto("/");
  await waitForBootstrap(page);
  await setOverlayMountHeld(page, true);
}

// The real trigger can be ready while the placeholder is still handling Enter.
test.describe("deferred overlay Enter", () => {
  for (const item of FOCUS_CASES) {
    test(`${item.name}: stays open when the trigger is swapped during Enter`, async ({
      page,
    }) => {
      await page.setViewportSize(item.viewport);
      await page.goto("/");
      await waitForBootstrap(page);
      const trigger = item.trigger(page);
      // Wait for the real trigger, so its code is loaded, then hold the
      // placeholder back in its place.
      await expect(trigger).toHaveAttribute("id", /^base-ui-/);
      await setOverlayMountHeld(page, true);
      await expect(trigger).not.toHaveAttribute("id", /^base-ui-/);
      const placeholder = (await trigger.elementHandle())!;
      await trigger.focus();
      await page.evaluate(() => {
        window.addEventListener(
          "keydown",
          () =>
            window.dispatchEvent(
              new CustomEvent("olune:overlay-mount-hold", { detail: false }),
            ),
          { capture: true, once: true },
        );
      });

      await page.keyboard.press("Enter");

      expect(await placeholder.evaluate((node) => node.isConnected)).toBe(false);
      await expect(item.overlay(page)).toBeVisible();
      await expect(
        page.locator('[data-lazy-trigger][aria-expanded="true"]'),
      ).toHaveCount(1);
    });
  }

  test("Enter before the menu code has loaded opens the menu once", async ({
    page,
  }) => {
    let release: () => void = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route(/dropdown-menu-impl/, async (route) => {
      await held;
      await route.continue();
    });
    await page.goto("/");
    await waitForBootstrap(page);
    await page.getByRole("button", { name: "Chat menu" }).focus();
    await page.keyboard.press("Enter");
    release();
    await expectMenuOpenOnce(page);
  });
});

test.describe("deferred overlay focus", () => {
  for (const item of FOCUS_CASES) {
    test(`${item.name}: a focused trigger keeps focus across the swap`, async ({
      page,
    }) => {
      await page.setViewportSize(item.viewport);
      await openPlaceholderPage(page);
      const trigger = item.trigger(page);
      await trigger.focus();

      await swapPlaceholder(page, trigger);

      await expect(trigger).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(item.overlay(page)).toBeVisible();
      await expect(item.overlay(page)).toHaveCount(1);
      await page.keyboard.press("Escape");
      await expect(item.overlay(page)).toHaveCount(0);
      await expect(trigger).toBeFocused();
    });

    for (const key of ["Enter", " "]) {
      test(`${item.name}: ${key === " " ? "Space" : key} held across the swap opens once`, async ({
        page,
      }) => {
        await page.setViewportSize(item.viewport);
        await openPlaceholderPage(page);
        const trigger = item.trigger(page);
        await trigger.focus();

        await page.keyboard.down(key);
        await setOverlayMountHeld(page, false);
        await expect(item.overlay(page)).toBeVisible();
        await page.keyboard.up(key);

        await expect(item.overlay(page)).toBeVisible();
        await expect(item.overlay(page)).toHaveCount(1);
        await page.keyboard.press("Escape");
        await expect(item.overlay(page)).toHaveCount(0);
        await expect(trigger).toBeFocused();
      });
    }
  }

  test("the swap does not take focus from another element", async ({ page }) => {
    await openPlaceholderPage(page);
    const trigger = page.getByRole("button", { name: "Chat menu" });
    const textarea = page.getByTestId("composer-textarea");
    await trigger.focus();
    await textarea.focus();

    await swapPlaceholder(page, trigger);

    await expect(textarea).toBeFocused();
  });

  test("the swap does not focus a trigger that had lost focus", async ({
    page,
  }) => {
    await openPlaceholderPage(page);
    const trigger = page.getByRole("button", { name: "Chat menu" });
    await trigger.focus();
    await trigger.blur();

    await swapPlaceholder(page, trigger);

    await expect(page.locator("body")).toBeFocused();
  });
});
