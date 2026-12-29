import { expect, test, type Locator, type Page } from "./coverage-fixture";

import {
  disableGlass,
  enableGlass,
  expectGlassOff,
  waitForGlassAreas,
} from "./glass-helpers";
import { waitForBootstrap } from "./helpers";

async function callLiveShell(
  page: Page,
  action: "openDetails" | "setTitle",
  title?: string,
): Promise<void> {
  await page.evaluate(
    ({ action, title }) => {
      const start = document.querySelector("[data-shell-frame]");
      if (!start) throw new Error("missing shell frame");
      const fiberKey = Object.keys(start).find((name) =>
        name.startsWith("__reactFiber$"),
      );
      type Fiber = {
        memoizedProps?: {
          value?: {
            setDetailsOpen?: (open: boolean) => void;
            setDetailsTitle?: (next: string) => void;
          };
        };
        return?: Fiber;
      };
      let fiber = fiberKey
        ? (start as unknown as Record<string, Fiber>)[fiberKey]
        : undefined;
      while (fiber) {
        const api = fiber.memoizedProps?.value;
        if (api?.setDetailsOpen) {
          if (action === "openDetails") api.setDetailsOpen(true);
          if (action === "setTitle" && title) api.setDetailsTitle?.(title);
          return;
        }
        fiber = fiber.return;
      }
      throw new Error("shell details API not found");
    },
    { action, title },
  );
}

// Records the phone list screen's x on every frame. Call it before the action
// that moves the screen: it runs until the screen rests open or is gone, however
// long the action takes. The 10 s cap lets a stuck travel fail the assertions.
async function recordListTravel(page: Page, until: "open" | "closed") {
  const recording = await page.evaluateHandle((until) => {
    const xs: number[] = [];
    const start = performance.now();
    let still = 0;
    const done = new Promise<number[]>((resolve) => {
      const frame = () => {
        const node = document.querySelector(".g-shell-list-screen");
        let over = until === "closed" && !node && xs.length > 0;
        if (node) {
          const x = new DOMMatrix(getComputedStyle(node).transform).m41;
          still = x > -2 && x === xs.at(-1) ? still + 1 : 0;
          xs.push(x);
          over = until === "open" && still >= 10;
        }
        if (over || performance.now() - start > 10_000) resolve(xs);
        else requestAnimationFrame(frame);
      };
      frame();
    });
    return { done };
  }, until);
  return () => recording.evaluate(({ done }) => done);
}

test.describe("glass shell and notices", () => {
  test("flag off keeps the current shell", async ({ page }) => {
    await disableGlass(page);
    await page.goto("/");
    await waitForBootstrap(page);
    await expectGlassOff(page);
    await expect(page.getByTestId("app-shell-glass")).toHaveCount(0);
    await expect(page.getByTestId("composer-textarea")).toBeVisible();
  });

  test("composer text stays put when the glass shell replaces the current shell", async ({
    page,
  }) => {
    let releaseShell: (() => void) | undefined;
    const shellHeld = new Promise<void>((resolve) => {
      releaseShell = resolve;
    });
    await page.route("**/*", async (route) => {
      if (route.request().url().includes("app-shell-glass")) {
        await shellHeld;
      }
      await route.continue();
    });
    await enableGlass(page);
    await page.goto("/?glass=1");
    await waitForBootstrap(page);
    await expect(page.getByTestId("app-shell-glass")).toHaveCount(0);

    const field = page.getByTestId("composer-textarea");
    await field.evaluate((node) => {
      node.setAttribute("data-shell-hold", "1");
    });
    await field.fill("kept across the shell swap");
    await expect(page.getByTestId("composer-send")).toBeEnabled();

    releaseShell?.();
    await expect(page.getByTestId("app-shell-glass")).toBeVisible();
    await expect(field).toHaveAttribute("data-shell-hold", "1");
    await expect(field).toHaveValue("kept across the shell swap");
    await expect(page.getByTestId("composer-send")).toBeEnabled();
  });

  test("composer focus stays when the glass shell replaces the current shell", async ({
    page,
  }) => {
    let releaseShell: (() => void) | undefined;
    const shellHeld = new Promise<void>((resolve) => {
      releaseShell = resolve;
    });
    await page.route("**/*", async (route) => {
      if (route.request().url().includes("app-shell-glass")) {
        await shellHeld;
      }
      await route.continue();
    });
    await enableGlass(page);
    await page.goto("/?glass=1");
    await waitForBootstrap(page);
    await expect(page.getByTestId("app-shell-glass")).toHaveCount(0);

    const field = page.getByTestId("composer-textarea");
    await field.click();
    await field.fill("focus hold");
    await field.evaluate((node) => {
      const input = node as HTMLTextAreaElement;
      input.setSelectionRange(0, 5);
    });
    await expect(field).toBeFocused();

    releaseShell?.();
    await expect(page.getByTestId("app-shell-glass")).toBeVisible();
    await expect(field).toBeFocused();
    await expect(field).toHaveValue("focus hold");
    expect(
      await field.evaluate((node) => {
        const input = node as HTMLTextAreaElement;
        return [input.selectionStart, input.selectionEnd];
      }),
    ).toEqual([0, 5]);
    await field.evaluate((node) => {
      const input = node as HTMLTextAreaElement;
      input.setSelectionRange(input.value.length, input.value.length);
    });
    await page.keyboard.type(" more");
    await expect(field).toHaveValue("focus hold more");
  });

  test("message scroll stays when the glass shell replaces the current shell", async ({
    page,
  }) => {
    let releaseShell: (() => void) | undefined;
    const shellHeld = new Promise<void>((resolve) => {
      releaseShell = resolve;
    });
    await page.route("**/*", async (route) => {
      if (route.request().url().includes("app-shell-glass")) {
        await shellHeld;
      }
      await route.continue();
    });
    await page.setViewportSize({ width: 1280, height: 800 });
    await enableGlass(page);
    await page.goto("/?glass=1");
    await waitForBootstrap(page);
    await expect(page.getByTestId("app-shell-glass")).toHaveCount(0);

    await sendLongAnswer(page);

    const scroller = page.getByRole("region", { name: "Messages" });
    await scroller.evaluate((node) => {
      node.scrollTop = 240;
    });
    const before = await scroller.evaluate((node) => node.scrollTop);
    expect(before).toBeGreaterThan(100);

    releaseShell?.();
    await expect(page.getByTestId("app-shell-glass")).toBeVisible();
    await expect
      .poll(async () => scroller.evaluate((node) => node.scrollTop))
      .toBeGreaterThan(before - 8);
    expect(await scroller.evaluate((node) => node.scrollTop)).toBeLessThan(
      before + 8,
    );
  });

  test("a thread pinned to the latest answer stays there across the glass shell swap", async ({
    page,
  }) => {
    let releaseShell: (() => void) | undefined;
    const shellHeld = new Promise<void>((resolve) => {
      releaseShell = resolve;
    });
    await page.route("**/*", async (route) => {
      if (route.request().url().includes("app-shell-glass")) {
        await shellHeld;
      }
      await route.continue();
    });
    await page.setViewportSize({ width: 1280, height: 800 });
    await enableGlass(page);
    await page.goto("/?glass=1");
    await waitForBootstrap(page);
    await expect(page.getByTestId("app-shell-glass")).toHaveCount(0);

    const field = page.getByTestId("composer-textarea");
    await field.fill("SLOW: write a long answer");
    await page.getByTestId("composer-send").click();
    await expect(page.getByTestId("assistant-message").last()).toHaveAttribute(
      "data-status",
      "done",
      { timeout: 20_000 },
    );

    const scroller = page.getByRole("region", { name: "Messages" });
    await scroller.evaluate((node) => {
      node.scrollTop = node.scrollHeight;
    });
    await expect
      .poll(async () =>
        scroller.evaluate(
          (node) => node.scrollHeight - node.scrollTop - node.clientHeight,
        ),
      )
      .toBeLessThan(8);

    releaseShell?.();
    await expect(page.getByTestId("app-shell-glass")).toBeVisible();
    await expect
      .poll(async () =>
        scroller.evaluate(
          (node) => node.scrollHeight - node.scrollTop - node.clientHeight,
        ),
      )
      .toBeLessThan(8);
  });

  test("flag on mounts the glass shell and notices", async ({ page }) => {
    await enableGlass(page);
    await page.goto("/?glass=1");
    await waitForBootstrap(page);
    await expect(page.getByTestId("app-shell-glass")).toBeVisible();
    await expect(
      page.getByRole("navigation", { name: "Conversation history" }),
    ).toHaveCount(1);
    await expect(page.getByRole("complementary", { name: "Chats" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Skip to message" })).toHaveCount(1);
    await expect(
      page.getByRole("button", { name: "Temporary chat" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Compare models" }),
    ).toBeVisible();
    await expect(page.getByTestId("composer-textarea")).toBeVisible();
  });

  test("gallery shows glass notices and toast", async ({ page }) => {
    await enableGlass(page);
    await page.goto("/glass-gallery");
    await expect(page.getByTestId("offline-banner")).toBeVisible();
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
    await expect(page.getByTestId("toast-glass").locator("[role='status']")).toHaveCount(1);
    await expect(
      page.getByTestId("toast-glass").locator("[tabindex]"),
    ).toHaveCount(0);
    await toast.hover();
    await page.waitForTimeout(3400);
    await expect(toast).toBeVisible();
    await page.mouse.move(0, 0);
    await expect(toast).toBeHidden({ timeout: 5000 });
  });

  test("plain toast stays about 3.2 s", async ({ page }) => {
    await enableGlass(page);
    await page.goto("/glass-gallery");
    await page.getByRole("button", { name: "Show toast" }).click();
    const toast = page.getByTestId("toast-glass").getByText("Saved on this device");
    await expect(toast).toBeVisible();
    const shownAt = Date.now();
    await page.waitForTimeout(2800);
    await expect(toast).toBeVisible();
    await expect(toast).toBeHidden({ timeout: 2000 });
    const elapsed = Date.now() - shownAt;
    expect(elapsed).toBeGreaterThanOrEqual(3000);
    expect(elapsed).toBeLessThan(4500);
  });

  test("plain toast waits while the page is hidden", async ({ page }) => {
    await enableGlass(page);
    await page.goto("/glass-gallery");
    await page.getByRole("button", { name: "Show toast" }).click();
    const toast = page.getByTestId("toast-glass").getByText("Saved on this device");
    await expect(toast).toBeVisible();
    await page.mouse.move(0, 0);
    await page.evaluate(() => {
      Object.defineProperty(document, "hidden", {
        configurable: true,
        get: () => true,
      });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await page.waitForTimeout(3400);
    await expect(toast).toBeVisible();
    await page.evaluate(() => {
      Object.defineProperty(document, "hidden", {
        configurable: true,
        get: () => false,
      });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await expect(toast).toBeHidden({ timeout: 5000 });
  });

  test("flag on new chat exposes one named h1", async ({ page }) => {
    await enableGlass(page);
    await page.goto("/?glass=1");
    await waitForBootstrap(page);
    await expect(page.getByTestId("app-shell-glass")).toBeVisible();
    const headings = page.getByRole("heading", { level: 1 });
    await expect(headings).toHaveCount(1);
    await expect(headings).toHaveText("Got an idea?");
    await expect(page.locator("h1").filter({ hasText: /^$/ })).toHaveCount(0);
  });

  test("phone Chats title uses the large title", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await enableGlass(page);
    await page.goto("/?glass=1");
    await waitForBootstrap(page);
    await page.getByRole("button", { name: "Open sidebar" }).click();
    const title = page.locator(".g-chats-title");
    await expect(title).toHaveText("Chats");
    const type = await title.evaluate((node) => {
      const style = getComputedStyle(node);
      return {
        size: style.fontSize,
        line: style.lineHeight,
        weight: style.fontWeight,
      };
    });
    expect(type).toEqual({ size: "34px", line: "41px", weight: "700" });
  });

  test("phone Chats screen travels in and back out", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await enableGlass(page);
    await page.goto("/?glass=1");
    await waitForBootstrap(page);
    const opening = await recordListTravel(page, "open");
    await page.getByRole("button", { name: "Open sidebar" }).click();
    const inbound = await opening();
    expect(inbound.some((x) => x < -20)).toBe(true);
    expect(inbound.at(-1) ?? 0).toBeGreaterThan(-2);
    const closing = await recordListTravel(page, "closed");
    await page.keyboard.press("Escape");
    const outbound = await closing();
    expect(outbound.some((x) => x < -20)).toBe(true);
    await expect(page.locator(".g-shell-list-screen")).toHaveCount(0);
  });

  test("hiding the wide list keeps its width and only translates", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await enableGlass(page);
    await page.goto("/?glass=1");
    await waitForBootstrap(page);
    const list = page.locator(".g-shell-list");
    await expect(list).toBeVisible();
    await page.getByRole("button", { name: "Collapse sidebar" }).click();
    const samples = await page.evaluate(async () => {
      const widths: number[] = [];
      const shifts: number[] = [];
      const start = performance.now();
      while (performance.now() - start < 500) {
        const node = document.querySelector(".g-shell-list");
        if (node instanceof HTMLElement) {
          widths.push(node.getBoundingClientRect().width);
          shifts.push(new DOMMatrix(getComputedStyle(node).transform).m41);
        }
        await new Promise((resolve) => setTimeout(resolve, 16));
      }
      return { widths, shifts };
    });
    expect(samples.widths.length).toBeGreaterThan(2);
    for (const width of samples.widths) {
      expect(width).toBeGreaterThan(278);
      expect(width).toBeLessThan(282);
    }
    expect(samples.shifts.some((x) => x < -20)).toBe(true);
  });

  test("phone Chat options can open Compare", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await enableGlass(page);
    await page.goto("/?glass=1");
    await waitForBootstrap(page);
    await page.getByRole("button", { name: "Chat menu" }).click();
    const compareItem = page.getByRole("menuitem", { name: "Compare Models" });
    await expect(compareItem).toBeVisible();
    await compareItem.click();
    await expect(page.locator(".g-shell-compare-screen")).toBeVisible();
  });

  test("phone Compare uses the Back to chat chevron", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await enableGlass(page);
    await page.goto("/?glass=1");
    await waitForBootstrap(page);
    await page.getByRole("button", { name: "Chat menu" }).click();
    const compareItem = page.getByRole("menuitem", { name: "Compare Models" });
    await expect(compareItem).toBeVisible();
    await compareItem.click();
    const back = page.getByRole("button", { name: "Back to chat" });
    await expect(back).toBeVisible();
    await expect(page.getByRole("button", { name: "Back", exact: true })).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Compare" })).toBeVisible();
    const box = await back.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.width).toBeGreaterThan(42);
    expect(box!.width).toBeLessThan(46);
    expect(box!.height).toBeGreaterThan(42);
    expect(box!.height).toBeLessThan(46);
    expect(box!.x).toBeGreaterThan(14);
    expect(box!.x).toBeLessThan(18);
  });

  test("phone details open as the shared sheet", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await enableGlass(page);
    await page.goto("/glass-gallery");
    const probe = page.getByTestId("shell-pane-probe");
    await probe.getByRole("button", { name: "Open details" }).click();
    const sheet = page.locator(".g-sheet");
    await expect(sheet).toBeVisible();
    await expect(page.locator(".g-shell-details-sheet")).toHaveCount(0);
    await expect
      .poll(async () => {
        const box = await sheet.boundingBox();
        if (!box) return null;
        return {
          x: Math.round(box.x),
          width: Math.round(box.width),
          tallEnough: box.height > 500 && box.height < 540,
        };
      })
      .toEqual({ x: 8, width: 374, tallEnough: true });
    const radius = await sheet.evaluate(
      (node) => getComputedStyle(node).borderTopLeftRadius,
    );
    expect(radius).toBe("36px");
  });

  test("phone details sheet closes and can reopen", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await enableGlass(page);
    await page.goto("/glass-gallery");
    const probe = page.getByTestId("shell-pane-probe");
    const open = probe.getByRole("button", { name: "Open details" });
    const sheet = page.getByRole("dialog", { name: "Details" });
    const main = page.locator("main").first();

    const expectClosed = async () => {
      await expect(sheet).toHaveCount(0);
      await expect(main).not.toHaveAttribute("aria-hidden", "true");
      await open.click();
      await expect(sheet).toBeVisible();
    };

    await open.click();
    await expect(sheet).toBeVisible();
    await page.keyboard.press("Escape");
    await expectClosed();

    await page.getByRole("button", { name: "Close" }).click();
    await expectClosed();

    await page.goBack();
    await expect(sheet).toHaveCount(0);
    await expect(main).not.toHaveAttribute("aria-hidden", "true");
    await open.click();
    await expect(sheet).toBeVisible();
  });

  test("phone Compare leaves the composer reachable", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await enableGlass(page);
    await page.goto("/?glass=1");
    await waitForBootstrap(page);
    await page.getByRole("button", { name: "Chat menu" }).click();
    const compareItem = page.getByRole("menuitem", { name: "Compare Models" });
    await expect(compareItem).toBeVisible();
    await compareItem.click();
    await expect(page.locator(".g-shell-compare-screen")).toBeVisible();
    await expect(page.getByRole("button", { name: "Back to chat" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Compare" })).toBeVisible();

    const field = page.getByTestId("composer-textarea");
    const send = page.getByTestId("composer-send");
    await expect(field).toBeVisible();
    await field.click();
    await expect(field).toBeFocused();
    await field.fill("Compare from the phone");
    await expect(send).toBeEnabled();
    // The glass skin puts Send on the left. Next.js paints its dev badge
    // over that corner, and the badge is not part of the Compare screen.
    await page.addStyleTag({
      content: "nextjs-portal { display: none !important; }",
    });
    const hits = await page.evaluate(() => {
      const fieldNode = document.querySelector('[data-testid="composer-textarea"]');
      const sendNode = document.querySelector('[data-testid="composer-send"]');
      if (!(fieldNode instanceof HTMLElement) || !(sendNode instanceof HTMLElement)) {
        return null;
      }
      const fieldBox = fieldNode.getBoundingClientRect();
      const sendBox = sendNode.getBoundingClientRect();
      const fieldHit = document.elementFromPoint(
        fieldBox.left + fieldBox.width / 2,
        fieldBox.top + fieldBox.height / 2,
      );
      const sendHit = document.elementFromPoint(
        sendBox.left + sendBox.width / 2,
        sendBox.top + sendBox.height / 2,
      );
      return {
        field: fieldHit === fieldNode || fieldNode.contains(fieldHit),
        send: sendHit === sendNode || sendNode.contains(sendHit),
      };
    });
    expect(hits).toEqual({ field: true, send: true });
    await send.click();
    await expect(
      page.getByLabel("Compare", { exact: true }).getByText("Compare from the phone"),
    ).toBeVisible();
  });

  test("phone Compare keeps the composer clear when the keyboard opens", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await enableGlass(page);
    await page.goto("/?glass=1");
    await waitForBootstrap(page);
    await page.getByRole("button", { name: "Chat menu" }).click();
    const compareItem = page.getByRole("menuitem", { name: "Compare Models" });
    await expect(compareItem).toBeVisible();
    await compareItem.click();
    await expect(page.locator(".g-shell-compare-screen")).toBeVisible();

    // The page rolls under the toolbar and composer, so what must stay clear is
    // its content at both ends. Fill it past one screen and end on a stopped
    // answer, which has both Copy and Try Again.
    await page.addStyleTag({
      content: "nextjs-portal { display: none !important; }",
    });
    const ask = async (text: string) => {
      await page.getByTestId("composer-textarea").fill(text);
      await page.getByTestId("composer-send").click();
    };
    await ask("A first question");
    await expect(
      page.locator('[data-testid="assistant-message"][data-status="done"]'),
    ).toHaveCount(2, { timeout: 15_000 });
    await ask(`SLOW: ${"a long second question ".repeat(12)}`);
    const column = page.getByTestId("compare-column").nth(2);
    await expect(column.getByTestId("assistant-answer")).toContainText(
      "part 20",
      { timeout: 15_000 },
    );
    await page.getByRole("button", { name: "Stop generating" }).click();
    const retry = column.getByTestId("compare-column-retry");
    const copy = column.getByRole("button", { name: "Copy" });
    await expect(retry).toBeVisible();
    await expect(copy).toBeVisible();

    const scrollCompare = (to: "top" | "bottom") =>
      page.locator(".g-shell-compare-screen").evaluate((node, end) => {
        node.scrollTo({
          top: end === "top" ? 0 : node.scrollHeight,
          behavior: "instant",
        });
      }, to);
    // Is `target` itself what a touch at its centre lands on?
    const hits = (target: Locator) =>
      target.evaluate((node) => {
        const box = node.getBoundingClientRect();
        const hit = document.elementFromPoint(
          box.left + box.width / 2,
          box.top + box.height / 2,
        );
        return node.contains(hit);
      });
    const composerTop = () =>
      page.getByTestId("composer-textarea").evaluate((node) =>
        node.closest(".group\\/composer")!.getBoundingClientRect().top,
      );
    const bottomOf = (target: Locator) =>
      target.evaluate((node) => node.getBoundingClientRect().bottom);
    const expectEndsClear = async () => {
      await scrollCompare("bottom");
      const scroll = await page
        .locator(".g-shell-compare-screen")
        .evaluate((node) => ({
          left: node.scrollHeight - node.clientHeight - node.scrollTop,
          range: node.scrollHeight - node.clientHeight,
        }));
      expect(scroll.range).toBeGreaterThan(0);
      expect(scroll.left).toBeLessThanOrEqual(1);
      const top = await composerTop();
      for (const target of [column, copy, retry]) {
        expect(await bottomOf(target)).toBeLessThanOrEqual(top);
      }
      for (const target of [
        copy,
        retry,
        page.getByRole("button", { name: "Back to chat" }),
        page.getByTestId("composer-textarea"),
      ]) {
        expect(await hits(target)).toBe(true);
      }

      // Tab brings a control out from under the composer on its own.
      for (const target of [retry, copy]) {
        await page
          .locator(".g-shell-compare-screen")
          .getByRole("button", { name: "Change Models" })
          .focus();
        await scrollCompare("top");
        for (let presses = 0; presses < 30; presses += 1) {
          await page.keyboard.press("Tab");
          if (await target.evaluate((node) => node === document.activeElement)) {
            break;
          }
        }
        await expect(target).toBeFocused();
        await expect
          .poll(async () => (await bottomOf(target)) <= (await composerTop()))
          .toBe(true);
        expect(await hits(target)).toBe(true);
      }

      await scrollCompare("top");
      const toolbarBottom = await page
        .locator(".g-toolbar")
        .evaluate((node) => node.getBoundingClientRect().bottom);
      const toggle = page.getByRole("radiogroup", { name: "Model to show" });
      const question = page.getByTestId("user-message-text").first();
      for (const target of [toggle, question]) {
        expect(
          await target.evaluate((node) => node.getBoundingClientRect().top),
        ).toBeGreaterThanOrEqual(toolbarBottom);
      }
      expect(await hits(toggle.getByRole("radio", { checked: true }))).toBe(true);
    };

    // The frame follows the keyboard a commit or more behind, and the composer
    // and --dockb agree with each other on the way. Wait for the frame to land.
    const expectFrameHeight = (height: number) =>
      expect
        .poll(() =>
          page
            .getByTestId("app-shell-glass")
            .evaluate((node) => Math.round(node.getBoundingClientRect().height)),
        )
        .toBe(height);

    await page.evaluate(async () => {
      const view = window.visualViewport;
      if (!view) throw new Error("visualViewport missing");
      let height = 844;
      Object.defineProperty(view, "height", {
        configurable: true,
        get: () => height,
      });
      Object.defineProperty(view, "offsetTop", {
        configurable: true,
        get: () => 0,
      });
      const start = performance.now();
      await new Promise<void>((resolve) => {
        const tick = (now: number) => {
          const t = Math.min(1, (now - start) / 280);
          height = Math.round(844 + (500 - 844) * t);
          view.dispatchEvent(new Event("resize"));
          if (t < 1) requestAnimationFrame(tick);
          else resolve();
        };
        requestAnimationFrame(tick);
      });
    });
    await expectFrameHeight(500);
    await expect
      .poll(async () =>
        page.evaluate(() => {
          const shell = document.querySelector('[data-testid="app-shell-glass"]');
          const composer = document
            .querySelector('[data-testid="composer-textarea"]')
            ?.closest(".group\\/composer");
          if (
            !(shell instanceof HTMLElement) ||
            !(composer instanceof HTMLElement)
          ) {
            return false;
          }
          const composerBox = composer.getBoundingClientRect();
          const view = window.visualViewport;
          const viewBottom = view
            ? view.offsetTop + view.height
            : window.innerHeight;
          const expected = Math.round(
            Math.max(0, viewBottom - composerBox.top),
          );
          const dockb = Math.round(
            Number.parseFloat(
              getComputedStyle(shell).getPropertyValue("--dockb"),
            ),
          );
          return dockb === expected;
        }),
      )
      .toBe(true);
    await expectEndsClear();

    await page.getByTestId("composer-textarea").fill(
      "A longer draft that wraps onto a second line in the composer field.",
    );
    await expect
      .poll(async () =>
        page.evaluate(() => {
          const shell = document.querySelector('[data-testid="app-shell-glass"]');
          const composer = document
            .querySelector('[data-testid="composer-textarea"]')
            ?.closest(".group\\/composer");
          const view = window.visualViewport;
          if (!(shell instanceof HTMLElement) || !(composer instanceof HTMLElement)) {
            return false;
          }
          const viewBottom = view ? view.offsetTop + view.height : window.innerHeight;
          const expected = Math.round(
            Math.max(0, viewBottom - composer.getBoundingClientRect().top),
          );
          const dockb = Math.round(
            Number.parseFloat(getComputedStyle(shell).getPropertyValue("--dockb")),
          );
          return dockb === expected;
        }),
      )
      .toBe(true);

    await page.evaluate(async () => {
      const view = window.visualViewport;
      if (!view) throw new Error("visualViewport missing");
      let height = 500;
      Object.defineProperty(view, "height", {
        configurable: true,
        get: () => height,
      });
      const start = performance.now();
      await new Promise<void>((resolve) => {
        const tick = (now: number) => {
          const t = Math.min(1, (now - start) / 280);
          height = Math.round(500 + (844 - 500) * t);
          view.dispatchEvent(new Event("resize"));
          if (t < 1) requestAnimationFrame(tick);
          else resolve();
        };
        requestAnimationFrame(tick);
      });
    });
    await expectFrameHeight(844);
    await page.waitForTimeout(120);
    const closed = await page.evaluate(() => {
      const shell = document.querySelector('[data-testid="app-shell-glass"]');
      const composer = document
        .querySelector('[data-testid="composer-textarea"]')
        ?.closest(".group\\/composer");
      if (
        !(shell instanceof HTMLElement) ||
        !(composer instanceof HTMLElement)
      ) {
        return null;
      }
      const view = window.visualViewport;
      const viewBottom = view ? view.offsetTop + view.height : window.innerHeight;
      return {
        dockb: Math.round(
          Number.parseFloat(getComputedStyle(shell).getPropertyValue("--dockb")),
        ),
        expected: Math.round(
          Math.max(0, viewBottom - composer.getBoundingClientRect().top),
        ),
      };
    });
    expect(closed).not.toBeNull();
    expect(closed!.dockb).toBe(closed!.expected);
    await expectEndsClear();

    // A draft that grows the composer moves the clear area up with it.
    await page
      .getByTestId("composer-textarea")
      .fill("A long draft\non several\nseparate lines\nof its own\nto grow it.");
    await expectEndsClear();
  });

  test("leaving phone Compare returns focus to Chat menu", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await enableGlass(page);
    await page.goto("/?glass=1");
    await waitForBootstrap(page);
    const menu = page.getByRole("button", { name: "Chat menu" });

    await menu.click();
    const compareItem = page.getByRole("menuitem", { name: "Compare Models" });
    await expect(compareItem).toBeVisible();
    await compareItem.click();
    await expect(page.locator(".g-shell-compare-screen")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.locator(".g-shell-compare-screen")).toHaveCount(0);
    await expect(menu).toBeFocused();

    await menu.click();
    await expect(compareItem).toBeVisible();
    await compareItem.click();
    await expect(page.locator(".g-shell-compare-screen")).toBeVisible();
    await page.getByRole("button", { name: "Back to chat" }).click();
    await expect(page.locator(".g-shell-compare-screen")).toHaveCount(0);
    await expect(menu).toBeFocused();
  });

  test("docked details sit after the list and conversation at 1280", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await enableGlass(page);
    await page.goto("/?glass=1");
    await waitForBootstrap(page);
    await expect(page.getByTestId("app-shell-glass")).toBeVisible();
    const composer = page.getByTestId("composer-textarea");
    await composer.fill("kept while details open");
    await callLiveShell(page, "openDetails");
    const list = page.locator(".g-shell-list");
    const main = page.locator("main.g-shell-main");
    const details = page.locator(".g-shell-details");
    await expect(details).toBeVisible();
    const listBox = await list.boundingBox();
    const mainBox = await main.boundingBox();
    const detailsBox = await details.boundingBox();
    expect(listBox && mainBox && detailsBox).toBeTruthy();
    expect(listBox!.x).toBeLessThan(mainBox!.x);
    expect(mainBox!.x).toBeLessThan(detailsBox!.x);
    const order = await page.locator("[data-shell-frame]").evaluate((frame) => {
      const nodes = [
        frame.querySelector(".g-shell-list"),
        frame.querySelector("main.g-shell-main"),
        frame.querySelector(".g-shell-details"),
      ];
      return nodes.map((node) =>
        node ? [...frame.querySelectorAll("*")].indexOf(node) : -1,
      );
    });
    expect(order[0]).toBeGreaterThanOrEqual(0);
    expect(order[0]).toBeLessThan(order[1]!);
    expect(order[1]).toBeLessThan(order[2]!);
    await expect(composer).toHaveValue("kept while details open");
  });

  test("phone details sheet title follows the details content", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await enableGlass(page);
    await page.goto("/glass-gallery");
    const probe = page.getByTestId("shell-pane-probe");
    await probe.getByRole("button", { name: "Open details" }).click();
    const sheet = page.getByRole("dialog", { name: "Details" });
    await expect(sheet).toBeVisible();
    await sheet.getByRole("button", { name: "Name details 3 Sources" }).click();
    await expect(page.getByRole("dialog", { name: "3 Sources" })).toBeVisible();
  });

  test("live phone details sheet title follows setDetailsTitle", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await enableGlass(page);
    await page.goto("/?glass=1");
    await waitForBootstrap(page);
    await expect(page.getByTestId("app-shell-glass")).toBeVisible();
    await callLiveShell(page, "openDetails");
    await expect(page.getByRole("dialog", { name: "Details" })).toBeVisible();
    await callLiveShell(page, "setTitle", "3 Sources");
    await expect(page.getByRole("dialog", { name: "3 Sources" })).toBeVisible();
  });

  test("details open makes the list step aside", async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 800 });
    await enableGlass(page);
    await page.goto("/glass-gallery");
    const probe = page.getByTestId("shell-pane-probe");
    const list = probe.locator(".g-shell-list");
    await expect(list).toBeVisible();
    await probe.getByRole("button", { name: "Open details" }).click();
    await expect(list).toBeHidden();
  });

  test("compare open makes the list step aside", async ({ page }) => {
    await page.setViewportSize({ width: 900, height: 800 });
    await enableGlass(page);
    await page.goto("/glass-gallery");
    const probe = page.getByTestId("shell-pane-probe");
    const list = probe.locator(".g-shell-list");
    await expect(list).toBeVisible();
    await probe.getByRole("button", { name: "Open compare" }).click();
    await expect(list).toBeHidden();
  });

  test("skip link focuses the composer", async ({ page }) => {
    await enableGlass(page);
    await page.goto("/?glass=1");
    await waitForBootstrap(page);
    await page.getByRole("link", { name: "Skip to message" }).focus();
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("composer-textarea")).toBeFocused();
  });

  test("app toolbar buttons sit in one row inside the viewport", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await enableGlass(page);
    await page.goto("/?glass=1");
    await waitForBootstrap(page);
    await expect(page.getByTestId("app-shell-glass")).toBeVisible();
    const phone = await page.locator(".g-tb-plate").evaluateAll((plates) =>
      plates.map((plate) => {
        const buttons = [...plate.querySelectorAll("button")].map((button) => {
          const box = button.getBoundingClientRect();
          return { top: box.top, bottom: box.bottom, left: box.left, right: box.right };
        });
        return { buttons, width: window.innerWidth, height: window.innerHeight };
      }),
    );
    for (const plate of phone) {
      expect(plate.buttons.length).toBeGreaterThan(0);
      const tops = plate.buttons.map((button) => button.top);
      expect(Math.max(...tops) - Math.min(...tops)).toBeLessThan(2);
      for (const button of plate.buttons) {
        expect(button.top).toBeGreaterThanOrEqual(0);
        expect(button.bottom).toBeLessThanOrEqual(plate.height);
        expect(button.left).toBeGreaterThanOrEqual(0);
        expect(button.right).toBeLessThanOrEqual(plate.width);
      }
    }

    await page.setViewportSize({ width: 1280, height: 800 });
    await expect(page.locator(".g-tb-plate.left")).toHaveCount(0);
    await expect
      .poll(async () => page.locator(".g-tb-plate button").count())
      .toBeGreaterThan(0);
    const wide = await page.locator(".g-tb-plate button").evaluateAll((buttons) =>
      buttons.map((button) => {
        const box = button.getBoundingClientRect();
        return { top: box.top, bottom: box.bottom, left: box.left, right: box.right };
      }),
    );
    expect(wide.length).toBeGreaterThan(0);
    await expect(page.locator(".g-tb-plate.left")).toHaveCount(0);
    const wideTops = wide.map((button) => button.top);
    expect(Math.max(...wideTops) - Math.min(...wideTops)).toBeLessThan(2);
    for (const button of wide) {
      expect(button.top).toBeGreaterThanOrEqual(0);
      expect(button.right).toBeLessThanOrEqual(1280);
    }

    await page.getByRole("button", { name: "Collapse sidebar" }).click();
    const left = page.locator(".g-tb-plate.left");
    await expect(left).toBeVisible();
    const hidden = await left.evaluate((plate) => {
      const box = plate.getBoundingClientRect();
      const buttons = [...plate.querySelectorAll("button")].map((button) => {
        const rect = button.getBoundingClientRect();
        return {
          top: rect.top,
          bottom: rect.bottom,
          left: rect.left,
          right: rect.right,
        };
      });
      return { box, buttons };
    });
    expect(hidden.buttons.length).toBe(3);
    const hiddenTops = hidden.buttons.map((button) => button.top);
    expect(Math.max(...hiddenTops) - Math.min(...hiddenTops)).toBeLessThan(2);
    for (const button of hidden.buttons) {
      expect(button.top).toBeGreaterThanOrEqual(hidden.box.top - 1);
      expect(button.bottom).toBeLessThanOrEqual(hidden.box.bottom + 1);
      expect(button.left).toBeGreaterThanOrEqual(hidden.box.left - 1);
      expect(button.right).toBeLessThanOrEqual(hidden.box.right + 1);
      expect(button.top).toBeGreaterThanOrEqual(0);
      expect(button.right).toBeLessThanOrEqual(1280);
    }
  });

  test("app toolbar top is 10 on a phone and 12 from 768, once with an inset", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await enableGlass(page);
    await page.goto("/?glass=1");
    await waitForBootstrap(page);
    const plate = page.locator(".g-tb-plate").first();
    await expect(plate).toBeVisible();
    expect(await plate.evaluate((node) => node.getBoundingClientRect().top)).toBeGreaterThanOrEqual(9);
    expect(await plate.evaluate((node) => node.getBoundingClientRect().top)).toBeLessThanOrEqual(11);

    await page.evaluate(() => {
      document.documentElement.style.setProperty("--g-safe", "59px");
    });
    expect(await plate.evaluate((node) => node.getBoundingClientRect().top)).toBeGreaterThanOrEqual(58);
    expect(await plate.evaluate((node) => node.getBoundingClientRect().top)).toBeLessThanOrEqual(60);

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.evaluate(() => {
      document.documentElement.style.setProperty("--g-safe", "0px");
    });
    await expect(page.locator(".g-tb-plate.left")).toHaveCount(0);
    const widePlate = page.locator(".g-tb-plate.right");
    await expect(widePlate).toBeVisible();
    await expect
      .poll(async () =>
        widePlate.evaluate((node) => node.getBoundingClientRect().top),
      )
      .toBeGreaterThanOrEqual(11);
    const wideTop = await widePlate.evaluate(
      (node) => node.getBoundingClientRect().top,
    );
    expect(wideTop).toBeLessThanOrEqual(13);
  });

  test("app toast keeps title and body from overlapping", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await enableGlass(page);
    await page.route("**/api/conversations", async (route) => {
      if (route.request().method() !== "POST") {
        await route.continue();
        return;
      }
      await route.fulfill({
        status: 500,
        contentType: "application/json",
        body: JSON.stringify({
          title: "Request failed",
          body: "HTTP 500 with unexpected body shape.",
        }),
      });
    });
    await page.goto("/?glass=1");
    await waitForBootstrap(page);
    const composer = page.getByTestId("composer-textarea");
    await composer.click();
    await composer.fill("toast body");
    await expect(page.getByTestId("composer-send")).toBeEnabled();
    await page.getByTestId("composer-send").click();
    const toast = page.getByTestId("toast-glass");
    await expect(toast.getByText("Request failed")).toBeVisible();
    await expect(toast.getByText("HTTP 500 with unexpected body shape.")).toBeVisible();
    const overlap = await toast.evaluate((node) => {
      const title = node.querySelector(".g-toast-tx");
      const body = node.querySelector(".g-toast-body-tx");
      if (!title || !body) return true;
      const a = title.getBoundingClientRect();
      const b = body.getBoundingClientRect();
      return a.bottom > b.top + 1 && a.top < b.bottom - 1 && a.right > b.left && a.left < b.right;
    });
    expect(overlap).toBe(false);
    await expect(toast.locator(".g-toast")).toHaveCount(1);
  });

  test("app degraded notice uses the pane width and centres Status", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await enableGlass(page);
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
    await page.goto("/?glass=1");
    await waitForBootstrap(page);
    const notice = page.locator(".g-notice").filter({ hasText: "Some requests may fail." });
    await expect(notice).toBeVisible();
    const box = await notice.evaluate((node) => node.getBoundingClientRect());
    expect(box.width).toBeGreaterThan(326);
    expect(box.width).toBeLessThanOrEqual(358);
    const status = notice.getByRole("link", { name: "Status" });
    const align = await status.evaluate((node) => {
      const link = node.getBoundingClientRect();
      const text = node.parentElement?.querySelector(".g-notice-tx")?.getBoundingClientRect();
      if (!text) return 99;
      return Math.abs(link.top + link.height / 2 - (text.top + text.height / 2));
    });
    expect(align).toBeLessThan(3);
  });

  test("phone top fade adds an 8px blur over the middle", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await enableGlass(page);
    await page.goto("/?glass=1");
    await waitForBootstrap(page);
    const edge = page.locator(".g-edge-top");
    const rest = await edge.evaluate((node) => {
      const before = getComputedStyle(node, "::before");
      const box = node.getBoundingClientRect();
      const blur = node.querySelector(".g-edge-blur");
      return {
        content: before.content,
        filter: before.backdropFilter || before.getPropertyValue("-webkit-backdrop-filter"),
        left: parseFloat(before.left),
        right: parseFloat(before.right),
        width: box.width,
        full: blur
          ? getComputedStyle(blur).backdropFilter ||
            getComputedStyle(blur).getPropertyValue("-webkit-backdrop-filter")
          : "",
      };
    });
    expect(rest.content).not.toBe("none");
    expect(rest.filter).toContain("blur(8px)");
    expect(rest.full).toContain("blur(3.5px)");
    expect(rest.left / rest.width).toBeGreaterThan(0.12);
    expect(rest.left / rest.width).toBeLessThan(0.16);
    expect(rest.right / rest.width).toBeGreaterThan(0.14);
    expect(rest.right / rest.width).toBeLessThan(0.18);

    await expect
      .poll(async () =>
        page.evaluate(() => {
          const main = document.getElementById("glass-main");
          return [...(main?.querySelectorAll<HTMLElement>("*") ?? [])].some(
            (node) => getComputedStyle(node).overflowY === "auto",
          );
        }),
      )
      .toBe(true);
    // A late glass welcome screen is shorter, and the browser would move the
    // scroll back to the top to keep the spacer in place.
    await expect(
      page.locator('[data-glass-mount="welcome-screen-glass"]'),
    ).toBeAttached({ timeout: 15_000 });
    await page.evaluate(() => {
      const main = document.getElementById("glass-main");
      const scroller = [...(main?.querySelectorAll<HTMLElement>("*") ?? [])].find(
        (node) => getComputedStyle(node).overflowY === "auto",
      );
      if (!scroller) return;
      const spacer = document.createElement("div");
      spacer.style.height = "1400px";
      scroller.appendChild(spacer);
      scroller.scrollTop = 400;
      scroller.dispatchEvent(new Event("scroll"));
    });
    await expect(page.locator(".g-shell")).toHaveClass(/under-t/);
    await expect
      .poll(async () =>
        edge.evaluate((node) => getComputedStyle(node, "::before").opacity),
      )
      .toBe("1");
    await expect
      .poll(async () =>
        edge.evaluate((node) => getComputedStyle(node, "::before").visibility),
      )
      .toBe("visible");

    await page.emulateMedia({ forcedColors: "active" });
    await expect
      .poll(async () =>
        page.evaluate(() => matchMedia("(forced-colors: active)").matches),
      )
      .toBe(true);
    await expect(page.locator(".g-shell")).toHaveClass(/under-t/);
    await expect
      .poll(async () =>
        edge.evaluate((node) => getComputedStyle(node, "::before").display),
      )
      .toBe("none");
    await page.emulateMedia({ forcedColors: "none" });

    await page.setViewportSize({ width: 1280, height: 800 });
    await expect
      .poll(async () =>
        edge.evaluate((node) => getComputedStyle(node, "::before").display),
      )
      .toBe("none");

    await page.setViewportSize({ width: 390, height: 844 });
    await page.addInitScript(() => {
      const original = window.matchMedia.bind(window);
      window.matchMedia = (query: string) => {
        if (query === "(prefers-reduced-transparency: reduce)") {
          return {
            matches: true,
            media: query,
            onchange: null,
            addEventListener() {},
            removeEventListener() {},
            addListener() {},
            removeListener() {},
            dispatchEvent() {
              return false;
            },
          } as MediaQueryList;
        }
        return original(query);
      };
    });
    await page.reload();
    await waitForBootstrap(page);
    await expect(page.locator("html")).toHaveClass(/rt/);
    await expect
      .poll(async () =>
        page.locator(".g-edge-top").evaluate((node) => getComputedStyle(node, "::before").display),
      )
      .toBe("none");
  });

  test("phone list returns focus after the glass header replaces the opener", async ({
    page,
  }) => {
    let releaseHeader: (() => void) | undefined;
    const headerHeld = new Promise<void>((resolve) => {
      releaseHeader = resolve;
    });
    await page.route("**/*", async (route) => {
      if (route.request().url().includes("app-header-glass")) {
        await headerHeld;
      }
      await route.continue();
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await enableGlass(page);
    await page.goto("/?glass=1");
    await waitForBootstrap(page);
    await expect(page.getByTestId("app-shell-glass")).toBeVisible();
    const open = page.getByRole("button", { name: "Open sidebar" });
    await open.click();
    const list = page.getByRole("dialog", { name: "Chats" });
    await expect(list).toBeVisible();
    releaseHeader?.();
    await expect(page.getByRole("button", { name: "Open sidebar" })).toHaveCount(1);
    await page.keyboard.press("Escape");
    await expect(list).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Open sidebar" })).toBeFocused();
  });

  test("phone list moves focus in and returns it on close", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await enableGlass(page);
    await page.goto("/?glass=1");
    await waitForBootstrap(page);
    const open = page.getByRole("button", { name: "Open sidebar" });
    await open.click();
    const list = page.locator(".g-shell-list-screen");
    await expect(list).toBeVisible();
    await expect(page.getByRole("heading", { name: "Chats" })).toBeVisible();
    await expect(page.getByRole("dialog", { name: "Chats" })).toHaveCount(1);
    await expect(
      page.getByRole("navigation", { name: "Conversation history" }),
    ).toHaveCount(1);
    await expect(page.getByRole("complementary", { name: "Chats" })).toHaveCount(0);
    const menu = page.getByRole("button", { name: "Chat menu" });
    const menuBox = await menu.boundingBox();
    expect(menuBox).not.toBeNull();
    await expect
      .poll(async () =>
        page.evaluate(
          ({ x, y }) =>
            document.elementFromPoint(x, y)?.closest(".g-shell-list-screen") !=
            null,
          { x: menuBox!.x + menuBox!.width / 2, y: menuBox!.y + menuBox!.height / 2 },
        ),
      )
      .toBe(true);
    await expect
      .poll(async () =>
        list.evaluate((node) => node.contains(document.activeElement)),
      )
      .toBe(true);
    await expect(page.locator("#glass-main")).toHaveAttribute("inert", "");
    await expect(list.getByRole("button", { name: "Close" })).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(list).toHaveCount(0);
    await expect(open).toBeFocused();
  });

  test("glass pin keeps a finished answer off the bottom on a phone", async ({
    page,
  }) => {
    // Short enough that the answer runs past the screen.
    await page.setViewportSize({ width: 390, height: 420 });
    await enableGlass(page);
    await page.goto("/?glass=1");
    await waitForBootstrap(page);
    await expect(page.getByTestId("app-shell-glass")).toBeVisible();
    const field = page.getByTestId("composer-textarea");
    await field.fill("SLOW: write a long answer");
    await page.getByTestId("composer-send").click();
    await expect(page.getByTestId("assistant-message").last()).toHaveAttribute(
      "data-status",
      "done",
      { timeout: 20_000 },
    );
    // A long answer leaves the spacer no height.
    await expect(page.getByTestId("pin-question-spacer")).toHaveCount(1);
    const scroller = page.getByRole("region", { name: "Messages" });
    const gap = await scroller.evaluate(
      (node) => node.scrollHeight - node.scrollTop - node.clientHeight,
    );
    expect(gap).toBeGreaterThan(8);
  });

  test("a slow glass shell does not steal focus or drop scroll", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const viewports = [
      { width: 1280, height: 800 },
      { width: 390, height: 844 },
    ] as const;

    for (const viewport of viewports) {
      await page.setViewportSize(viewport);

      await withHeldShell(page, async (release) => {
        const field = page.getByTestId("composer-textarea");
        await field.click();
        await field.fill("typed before the shell");
        await field.evaluate((node) => {
          node.setAttribute("data-shell-hold", "1");
        });
        release();
        await expect(page.getByTestId("app-shell-glass")).toBeVisible();
        await expect(field).toHaveAttribute("data-shell-hold", "1");
        await expect(field).toBeFocused();
        await page.keyboard.type(" more");
        await expect(field).toHaveValue("typed before the shell more");
      });

      await withHeldShell(page, async (release) => {
        const field = page.getByTestId("composer-textarea");
        await field.click();
        await field.fill("blur hold");
        await field.evaluate((node) => {
          (node as HTMLTextAreaElement).blur();
        });
        await expect(field).not.toBeFocused();
        release();
        await expect(page.getByTestId("app-shell-glass")).toBeVisible();
        await page.waitForTimeout(120);
        await expect(field).not.toBeFocused();
      });

      await withHeldShell(page, async (release) => {
        const field = page.getByTestId("composer-textarea");
        const send = page.getByTestId("composer-send");
        await field.fill("send hold");
        await expect(send).toBeEnabled();
        await send.focus();
        await expect(send).toBeFocused();
        release();
        await expect(page.getByTestId("app-shell-glass")).toBeVisible();
        await page.waitForTimeout(120);
        await expect(send).toBeFocused();
        await expect(field).not.toBeFocused();
      });

      await withHeldShell(page, async (release) => {
        if (viewport.width < 768) {
          await page.getByRole("button", { name: "Open sidebar" }).click();
        }
        await waitForGlassAreas(page);
        await page.getByRole("button", { name: "Account menu" }).click();
        await page.getByRole("menuitem", { name: "Settings" }).click();
        // The wide glass dialog takes its section's name; a guest opens on
        // General. The phone sheet stays Settings.
        const dialog = page.getByRole("dialog", {
          name: viewport.width < 768 ? "Settings" : /^(Settings|General)$/,
        });
        await expect(dialog).toBeVisible();
        const tab = dialog.getByRole("tab").first();
        if ((await tab.count()) > 0) {
          await tab.focus();
          await expect(tab).toBeFocused();
        } else {
          await dialog.focus();
        }
        const focusedBefore = await page.evaluate(
          () => document.activeElement?.textContent ?? "",
        );
        release();
        await expect(page.getByTestId("app-shell-glass")).toBeVisible();
        await expect(dialog).toBeVisible();
        await page.waitForTimeout(120);
        await expect(dialog).toBeVisible();
        const focusedAfter = await page.evaluate(() => {
          const active = document.activeElement;
          return {
            inDialog: Boolean(active?.closest('[role="dialog"]')),
            text: active?.textContent ?? "",
            account: active?.getAttribute("aria-label") ?? "",
          };
        });
        expect(focusedAfter.inDialog).toBe(true);
        expect(focusedAfter.account).not.toMatch(/Account menu/);
        expect(focusedBefore.length).toBeGreaterThanOrEqual(0);
      });

      await withHeldShell(page, async (release) => {
        await sendLongAnswer(page);
        const scroller = page.getByRole("region", { name: "Messages" });
        await waitForPinnedQuestion(page, scroller);
        await scroller.evaluate((node) => {
          node.scrollTop = 240;
        });
        await expect
          .poll(async () => {
            const first = await scroller.evaluate((node) => node.scrollTop);
            await page.waitForTimeout(40);
            const second = await scroller.evaluate((node) => node.scrollTop);
            return Math.abs(second - first);
          })
          .toBeLessThan(2);
        const before = await scroller.evaluate((node) => {
          const question = node.querySelector<HTMLElement>("[data-message-id]");
          return {
            top: node.scrollTop,
            questionTop: question
              ? question.getBoundingClientRect().top -
                node.getBoundingClientRect().top
              : null,
            pinned: Boolean(
              document.querySelector("[data-testid='pin-question-spacer']"),
            ),
          };
        });
        if (!before.pinned) expect(before.top).toBeGreaterThan(100);
        await page.evaluate(() => {
          document
            .querySelector("[data-shell-main]")
            ?.parentElement?.setAttribute("data-main-parent", "1");
          document
            .querySelector("[data-shell-side]")
            ?.parentElement?.setAttribute("data-side-parent", "1");
        });
        release();
        await expect(page.getByTestId("app-shell-glass")).toBeVisible();
        await expect
          .poll(async () => {
            const first = await scroller.evaluate((node) => node.scrollTop);
            await page.waitForTimeout(40);
            const second = await scroller.evaluate((node) => node.scrollTop);
            return Math.abs(second - first);
          })
          .toBeLessThan(2);
        const after = await scroller.evaluate((node) => {
          const question = node.querySelector<HTMLElement>("[data-message-id]");
          return {
            top: node.scrollTop,
            questionTop: question
              ? question.getBoundingClientRect().top -
                node.getBoundingClientRect().top
              : null,
          };
        });
        if (before.pinned) {
          expect(after.questionTop).not.toBeNull();
          expect(
            Math.abs((after.questionTop ?? 0) - (before.questionTop ?? 0)),
          ).toBeLessThan(8);
        } else {
          expect(Math.abs(after.top - before.top)).toBeLessThan(8);
        }
        expect(
          await page.evaluate(() => {
            const mainHost = document.querySelector("[data-shell-main]");
            const sideHost = document.querySelector("[data-shell-side]");
            return {
              mainKept: mainHost?.parentElement?.getAttribute("data-main-parent"),
              sideKept: sideHost?.parentElement?.getAttribute("data-side-parent"),
            };
          }),
        ).toEqual({ mainKept: "1", sideKept: "1" });
      });

      await withHeldShell(page, async (release) => {
        await sendLongAnswer(page);
        const scroller = page.getByRole("region", { name: "Messages" });
        await waitForPinnedQuestion(page, scroller);
        await scroller.evaluate((node) => {
          node.scrollTop = node.scrollHeight;
        });
        await expect
          .poll(async () => {
            const first = await scroller.evaluate((node) => node.scrollTop);
            await page.waitForTimeout(40);
            const second = await scroller.evaluate((node) => node.scrollTop);
            return Math.abs(second - first);
          })
          .toBeLessThan(2);
        const before = await scroller.evaluate((node) => {
          const question = node.querySelector<HTMLElement>("[data-message-id]");
          return {
            top: node.scrollTop,
            gap: node.scrollHeight - node.scrollTop - node.clientHeight,
            questionTop: question
              ? question.getBoundingClientRect().top -
                node.getBoundingClientRect().top
              : null,
            pinned: Boolean(
              document.querySelector("[data-testid='pin-question-spacer']"),
            ),
          };
        });
        release();
        await expect(page.getByTestId("app-shell-glass")).toBeVisible();
        await expect
          .poll(async () => {
            const first = await scroller.evaluate((node) => node.scrollTop);
            await page.waitForTimeout(40);
            const second = await scroller.evaluate((node) => node.scrollTop);
            return Math.abs(second - first);
          })
          .toBeLessThan(2);
        const after = await scroller.evaluate((node) => {
          const question = node.querySelector<HTMLElement>("[data-message-id]");
          return {
            top: node.scrollTop,
            gap: node.scrollHeight - node.scrollTop - node.clientHeight,
            questionTop: question
              ? question.getBoundingClientRect().top -
                node.getBoundingClientRect().top
              : null,
          };
        });
        if (before.pinned) {
          expect(after.questionTop).not.toBeNull();
          expect(
            Math.abs((after.questionTop ?? 0) - (before.questionTop ?? 0)),
          ).toBeLessThan(8);
        } else if (before.gap < 8) {
          expect(after.gap).toBeLessThan(8);
        } else {
          expect(Math.abs(after.top - before.top)).toBeLessThan(8);
        }
      });

      await withHeldShell(page, async (release) => {
        const field = page.getByTestId("composer-textarea");
        // An earlier turn, so the list can scroll while the next one streams.
        await field.fill("an earlier question");
        await page.getByTestId("composer-send").click();
        await expect(page.getByTestId("assistant-message")).toHaveAttribute(
          "data-status",
          "done",
          { timeout: 20_000 },
        );
        // Only the reply under test is held. The earlier one has to finish.
        await holdAnswerOpen(page);
        await field.fill("SLOW: write a long answer");
        await page.getByTestId("composer-send").click();
        await expect(page.getByTestId("assistant-message")).toHaveCount(2);
        const assistant = page.getByTestId("assistant-message").last();
        await expect(assistant).toHaveAttribute(
          "data-status",
          /submitted|streaming/,
          { timeout: 15_000 },
        );
        const scroller = page.getByRole("region", { name: "Messages" });
        await expect
          .poll(async () =>
            scroller.evaluate((node) => node.scrollHeight > node.clientHeight),
          )
          .toBe(true);
        await expect
          .poll(async () => {
            const first = await scroller.evaluate((node) => node.scrollTop);
            await page.waitForTimeout(80);
            const second = await scroller.evaluate((node) => node.scrollTop);
            return Math.abs(second - first);
          })
          .toBeLessThan(2);
        await waitForPinnedQuestion(page, scroller);
        const before = await scroller.evaluate((node) => {
          const question = node.querySelector<HTMLElement>("[data-message-id]");
          return {
            top: node.scrollTop,
            gap: node.scrollHeight - node.scrollTop - node.clientHeight,
            questionTop: question
              ? question.getBoundingClientRect().top -
                node.getBoundingClientRect().top
              : null,
            pinned: Boolean(
              document.querySelector("[data-testid='pin-question-spacer']"),
            ),
          };
        });
        release();
        await expect(page.getByTestId("app-shell-glass")).toBeVisible();
        await expect(assistant).toHaveAttribute(
          "data-status",
          /submitted|streaming/,
        );
        await expect
          .poll(async () => {
            const first = await scroller.evaluate((node) => node.scrollTop);
            await page.waitForTimeout(80);
            const second = await scroller.evaluate((node) => node.scrollTop);
            return Math.abs(second - first);
          })
          .toBeLessThan(2);
        const after = await scroller.evaluate((node) => {
          const question = node.querySelector<HTMLElement>("[data-message-id]");
          return {
            top: node.scrollTop,
            gap: node.scrollHeight - node.scrollTop - node.clientHeight,
            questionTop: question
              ? question.getBoundingClientRect().top -
                node.getBoundingClientRect().top
              : null,
            pinned: Boolean(
              document.querySelector("[data-testid='pin-question-spacer']"),
            ),
          };
        });
        if (before.pinned || after.pinned) {
          expect(after.questionTop).not.toBeNull();
          expect(Math.abs((after.questionTop ?? 0) - (before.questionTop ?? 0))).toBeLessThan(
            8,
          );
        } else if (before.gap < 8) {
          expect(after.gap).toBeLessThan(8);
        } else {
          expect(Math.abs(after.top - before.top)).toBeLessThan(8);
        }
      });
    }
  });

  for (const viewport of [
    { width: 390, height: 844 },
    { width: 820, height: 1000 },
    { width: 1280, height: 800 },
  ]) {
    test(`scrolled content passes under the toolbar at ${viewport.width}`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      await enableGlass(page);
      await page.goto("/?glass=1");
      await waitForBootstrap(page);
      await expect(page.getByTestId("app-shell-glass")).toBeVisible();
      await sendLongAnswer(page);
      const scroller = page.getByRole("region", { name: "Messages" });
      await scroller.evaluate((node) => {
        node.scrollTop = 120;
      });
      await expect(page.locator(".g-shell")).toHaveClass(/under-t/);

      // The blur layer and the title ignore the pointer, so hit testing skips
      // them. Let both take hits to read the paint order.
      await page.addStyleTag({
        content:
          ".g-edge-top, .g-toolbar-title { pointer-events: auto !important; }",
      });
      const topmost = await page.evaluate(() => {
        const at = (x: number, y: number) => document.elementFromPoint(x, y);
        const covered = [
          ...document.querySelectorAll(".g-toolbar button, .g-toolbar-title"),
        ].flatMap((node) => {
          const box = node.getBoundingClientRect();
          if (box.width === 0) return [];
          const hit = at(box.x + box.width / 2, box.y + box.height / 2);
          return [{ name: node.ariaLabel ?? "title", onTop: node.contains(hit) }];
        });
        // Scrolled content, even a child with its own z-index, stays below.
        const column = document.querySelector(".g-msg-col")!;
        const probe = document.createElement("div");
        probe.style.cssText =
          "position:sticky;top:0;z-index:10;height:100px;margin-bottom:-100px";
        column.prepend(probe);
        const edge = document.querySelector(".g-edge-top")!;
        const box = edge.getBoundingClientRect();
        const bottom = at(box.x + box.width / 2, box.bottom - 4);
        probe.remove();
        return { covered, edgeOverContent: edge.contains(bottom) };
      });
      expect(topmost.covered.length).toBeGreaterThan(1);
      expect(topmost.covered.filter((item) => !item.onTop)).toEqual([]);
      expect(topmost.edgeOverContent).toBe(true);
    });
  }

  test("flag off does not load area CSS", async ({ page }) => {
    await disableGlass(page);
    await page.goto("/");
    await waitForBootstrap(page);
    await expectGlassOff(page);
    const areaToken = await page.evaluate(() =>
      getComputedStyle(document.documentElement)
        .getPropertyValue("--glass-area-composer")
        .trim(),
    );
    expect(areaToken).toBe("");
  });

  test("flag on loads composer area CSS on demand", async ({ page }) => {
    await enableGlass(page);
    await page.goto("/?glass=1");
    await waitForBootstrap(page);
    await expect(page.getByTestId("app-shell-glass")).toBeVisible();
    await expect
      .poll(async () =>
        page.evaluate(() =>
          getComputedStyle(document.documentElement)
            .getPropertyValue("--glass-area-composer")
            .trim(),
        ),
      )
      .toBe("1");
  });
});

// Holds back the terminal event of the replies sent from this page. The text
// streams as usual, but the answer stays in progress however late the shell
// arrives. Lasts until the next navigation.
async function holdAnswerOpen(page: Page): Promise<void> {
  await page.evaluate(() => {
    const send = window.fetch.bind(window);
    window.fetch = async (...args) => {
      const response = await send(...args);
      const type = response.headers.get("content-type") ?? "";
      if (!type.includes("text/event-stream") || !response.body) {
        return response;
      }
      let pending = "";
      const beforeTerminal = new TransformStream<string, string>({
        async transform(chunk, controller) {
          pending += chunk;
          let gap = /\r?\n\r?\n/.exec(pending);
          while (gap) {
            const frame = pending.slice(0, gap.index + gap[0].length);
            pending = pending.slice(frame.length);
            if (/^event: terminal/m.test(frame)) {
              await new Promise<never>(() => undefined);
            }
            controller.enqueue(frame);
            gap = /\r?\n\r?\n/.exec(pending);
          }
        },
      });
      return new Response(
        response.body
          .pipeThrough(new TextDecoderStream())
          .pipeThrough(beforeTerminal)
          .pipeThrough(new TextEncoderStream()),
        { status: response.status, headers: response.headers },
      );
    };
  });
}

async function withHeldShell(
  page: Page,
  run: (release: () => void) => Promise<void>,
): Promise<void> {
  let releaseShell: (() => void) | undefined;
  const shellHeld = new Promise<void>((resolve) => {
    releaseShell = resolve;
  });
  await page.route("**/*", async (route) => {
    if (route.request().url().includes("app-shell-glass")) {
      await shellHeld;
    }
    try {
      await route.continue();
    } catch {
      // The hold can outlive the page when the next scenario starts.
    }
  });
  try {
    await enableGlass(page);
    await page.goto("/?glass=1", { waitUntil: "domcontentloaded" });
    await waitForBootstrap(page);
    await expect(page.getByTestId("app-shell-glass")).toHaveCount(0);
    await run(() => releaseShell?.());
  } finally {
    releaseShell?.();
    await page.unroute("**/*");
  }
}

async function waitForPinnedQuestion(
  page: Page,
  scroller: Locator,
): Promise<void> {
  await expect
    .poll(async () => {
      const read = () =>
        scroller.evaluate((node) => {
          const question = node.querySelector<HTMLElement>("[data-message-id]");
          return {
            top: node.scrollTop,
            questionTop: question
              ? question.getBoundingClientRect().top -
                node.getBoundingClientRect().top
              : null,
            pinned: Boolean(
              document.querySelector("[data-testid='pin-question-spacer']"),
            ),
          };
        });
      const first = await read();
      await page.waitForTimeout(80);
      const second = await read();
      if (first.pinned && first.questionTop == null) return 999;
      if (Math.abs(second.top - first.top) >= 2) return 999;
      if (
        first.pinned &&
        Math.abs((second.questionTop ?? 0) - (first.questionTop ?? 0)) >= 2
      ) {
        return 999;
      }
      return 0;
    })
    .toBe(0);
}

// Two turns, so the pinned list has real content above it to scroll.
async function sendLongAnswer(page: Page): Promise<void> {
  const field = page.getByTestId("composer-textarea");
  for (const turn of [0, 1]) {
    await field.fill("SLOW: write a long answer");
    await page.getByTestId("composer-send").click();
    await expect(page.getByTestId("assistant-message").nth(turn)).toHaveAttribute(
      "data-status",
      "done",
      { timeout: 20_000 },
    );
  }
  const scroller = page.getByRole("region", { name: "Messages" });
  await expect
    .poll(async () =>
      scroller.evaluate((node) => node.scrollHeight > node.clientHeight + 40),
    )
    .toBe(true);
}
