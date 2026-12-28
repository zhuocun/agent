// Regression coverage for the medium accessibility fixes: retry-countdown
// announcements, checkbox/switch outline contrast, light-theme destructive
// tints, toast timer pause, the account button name, and the touch copy
// control. Each assertion fails on the pre-fix tree.

import type { Locator, Page } from "@playwright/test";

import { expect, test } from "./coverage-fixture";

import { BE_URL, renderedBox, waitForBootstrap } from "./helpers";

type Rgba = { r: number; g: number; b: number; a: number };

function lin(c: number): number {
  const x = c / 255;
  return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
}

function lum({ r, g, b }: Rgba): number {
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function contrast(fg: Rgba, bg: Rgba): number {
  const L1 = lum(fg);
  const L2 = lum(bg);
  const [hi, lo] = L1 > L2 ? [L1, L2] : [L2, L1];
  return (hi + 0.05) / (lo + 0.05);
}

async function setTheme(page: Page, theme: "light" | "dark") {
  await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
  await expect(page.locator("html")).toHaveClass(
    theme === "dark" ? /\bdark\b/ : /\blight\b/,
  );
}

async function paint(locator: Locator, prop: "color" | "borderTopColor" | "backgroundColor") {
  return locator.evaluate((el, property) => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new Error("2d context missing");
    const read = (color: string): Rgba => {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, 1, 1);
      const d = ctx.getImageData(0, 0, 1, 1).data;
      return { r: d[0], g: d[1], b: d[2], a: d[3] / 255 };
    };
    // Porter-Duff "over". A translucent parent must keep its own alpha;
    // treating it as opaque, then walking through a transparent ancestor,
    // multiplies the RGB down and under-reports contrast.
    const blend = (fg: Rgba, bg: Rgba): Rgba => {
      const a = fg.a + bg.a * (1 - fg.a);
      if (a === 0) return { r: 0, g: 0, b: 0, a: 0 };
      return {
        r: (fg.r * fg.a + bg.r * bg.a * (1 - fg.a)) / a,
        g: (fg.g * fg.a + bg.g * bg.a * (1 - fg.a)) / a,
        b: (fg.b * fg.a + bg.b * bg.a * (1 - fg.a)) / a,
        a,
      };
    };
    const surface = (node: HTMLElement): Rgba => {
      let bgEl: HTMLElement | null = node;
      let bg = read(getComputedStyle(node).backgroundColor);
      while (bg.a < 1 && bgEl?.parentElement) {
        bgEl = bgEl.parentElement;
        bg = blend(bg, read(getComputedStyle(bgEl).backgroundColor));
      }
      return bg;
    };
    const cs = getComputedStyle(el);
    const own = surface(el);
    const parent = el.parentElement ? surface(el.parentElement) : own;
    const fg = read(cs[property]);
    return {
      againstFill: (() => {
        const painted = fg.a < 1 ? blend(fg, own) : fg;
        return painted;
      })(),
      fill: own,
      page: parent,
    };
  }, prop);
}

async function outlineContrast(
  locator: Locator,
  filled: boolean,
): Promise<number> {
  if (filled) {
    const painted = await paint(locator, "backgroundColor");
    return contrast(painted.againstFill, painted.page);
  }
  const painted = await paint(locator, "borderTopColor");
  return Math.min(
    contrast(painted.againstFill, painted.fill),
    contrast(painted.againstFill, painted.page),
  );
}

async function textContrast(locator: Locator): Promise<number> {
  const painted = await paint(locator, "color");
  return contrast(painted.againstFill, painted.fill);
}

async function waitForPaint(locator: Locator) {
  await locator.evaluate(async (el) => {
    // Checkbox and switch use `transition-colors` (~150 ms) and do not
    // disable it under reduced motion. `getAnimations()` is empty until the
    // transition starts, so wait a beat before treating the first sample as
    // settled.
    await new Promise((resolve) => setTimeout(resolve, 200));
    const snap = () => {
      const cs = getComputedStyle(el);
      return `${cs.color}|${cs.backgroundColor}|${cs.borderTopColor}|${cs.opacity}`;
    };
    let last = snap();
    let stable = 0;
    const start = performance.now();
    while (stable < 3 && performance.now() - start < 1_000) {
      await new Promise((resolve) => requestAnimationFrame(resolve));
      const next = snap();
      if (next === last) stable += 1;
      else {
        stable = 0;
        last = next;
      }
    }
    await Promise.all(
      el.getAnimations().map((animation) => animation.finished.catch(() => undefined)),
    );
  });
}

async function createConversation(page: Page): Promise<string> {
  await page.request.get(`${BE_URL}/api/bootstrap`);
  const created = await page.request.post(`${BE_URL}/api/conversations`, {
    data: { selectedTierId: "smart", isTemporary: false },
  });
  const { id } = await created.json();
  return id as string;
}

test.describe("retry countdown announcements", () => {
  test("the live region speaks the wait at start and end, not every second", async ({
    page,
  }) => {
    await page.goto("/");
    await waitForBootstrap(page);
    await page.evaluate(() => {
      const seen: string[] = [];
      (window as unknown as { __retryLive: string[] }).__retryLive = seen;
      const observer = new MutationObserver(() => {
        const el = document.querySelector(
          '[data-testid="assistant-retry-countdown-live"]',
        );
        const text = el?.textContent?.trim() ?? "";
        if (text && seen.at(-1) !== text) seen.push(text);
      });
      observer.observe(document.body, {
        subtree: true,
        childList: true,
        characterData: true,
      });
    });

    await page.getByTestId("composer-textarea").fill("FORCE_RATE_LIMIT: wait");
    await page.getByTestId("composer-send").click();
    const assistant = page.getByTestId("assistant-message").last();
    await expect(assistant).toHaveAttribute("data-status", "error", {
      timeout: 15_000,
    });

    const visible = page.getByTestId("assistant-retry-countdown");
    await expect(visible).toBeVisible();
    const first = await visible.textContent();
    await expect(visible).not.toHaveText(first ?? "", { timeout: 2_500 });
    await expect(page.getByTestId("assistant-error-retry")).not.toHaveAttribute(
      "aria-disabled",
      "true",
      { timeout: 8_000 },
    );

    const announcements = await page.evaluate(
      () => (window as unknown as { __retryLive: string[] }).__retryLive,
    );
    expect(announcements.length).toBeGreaterThanOrEqual(1);
    expect(announcements.length).toBeLessThanOrEqual(2);
    expect(announcements[0]).toMatch(/Try again in \d+ seconds/);
    expect(announcements.at(-1)).toBe("Retry available");
  });
});

test.describe("checkbox and switch outlines", () => {
  test("off, on, hover and disabled outlines meet 3:1 in both themes", async ({
    page,
  }) => {
    const id = await createConversation(page);
    await page.goto("/");
    await waitForBootstrap(page);

    await page.getByTestId("sidebar-select-toggle").click();
    const checkbox = page
      .locator(`[data-conversation-id="${id}"]`)
      .getByTestId("sidebar-conversation-checkbox");
    await expect(checkbox).toBeVisible();

    for (const theme of ["light", "dark"] as const) {
      await setTheme(page, theme);
      await page.mouse.move(0, 0);
      await waitForPaint(checkbox);

      expect(await outlineContrast(checkbox, false), `${theme} checkbox off`).toBeGreaterThanOrEqual(3);
      await checkbox.hover();
      await waitForPaint(checkbox);
      expect(await outlineContrast(checkbox, false), `${theme} checkbox off hover`).toBeGreaterThanOrEqual(3);
      await page.mouse.move(0, 0);
      await checkbox.click();
      await expect(checkbox).toBeChecked();
      await waitForPaint(checkbox);
      expect(await outlineContrast(checkbox, true), `${theme} checkbox on`).toBeGreaterThanOrEqual(3);
      await checkbox.hover();
      await waitForPaint(checkbox);
      expect(await outlineContrast(checkbox, true), `${theme} checkbox on hover`).toBeGreaterThanOrEqual(3);
      await checkbox.click();
      await waitForPaint(checkbox);

      await checkbox.evaluate((el) => {
        el.setAttribute("data-disabled", "");
        el.setAttribute("aria-disabled", "true");
      });
      // Disabled controls are exempt from WCAG 1.4.11; still confirm the
      // outline remains drawn rather than removed.
      expect(
        await checkbox.evaluate((el) => getComputedStyle(el).borderTopWidth),
      ).not.toBe("0px");
      expect(
        await checkbox.evaluate((el) => getComputedStyle(el).opacity),
      ).toBe("0.5");
      await checkbox.evaluate((el) => {
        el.removeAttribute("data-disabled");
        el.removeAttribute("aria-disabled");
      });
    }

    await page.getByRole("button", { name: "Account menu" }).click();
    await page.getByRole("menuitem", { name: "Settings" }).click();
    const settings = page.getByRole("dialog", { name: "Settings" });
    await expect(settings).toBeVisible();
    const sendOnEnter = settings.getByRole("switch", { name: "Send on Enter" });
    await expect(sendOnEnter).toBeVisible();

    for (const theme of ["light", "dark"] as const) {
      await setTheme(page, theme);
      const unchecked = sendOnEnter;
      if (await unchecked.isChecked()) await unchecked.click();
      await page.mouse.move(0, 0);
      await waitForPaint(unchecked);
      expect(await outlineContrast(unchecked, false), `${theme} switch off`).toBeGreaterThanOrEqual(3);
      await unchecked.hover();
      await waitForPaint(unchecked);
      expect(await outlineContrast(unchecked, false), `${theme} switch off hover`).toBeGreaterThanOrEqual(3);
      await page.mouse.move(0, 0);
      await unchecked.click();
      await expect(unchecked).toBeChecked();
      await waitForPaint(unchecked);
      expect(await outlineContrast(unchecked, true), `${theme} switch on`).toBeGreaterThanOrEqual(3);
      await unchecked.hover();
      await waitForPaint(unchecked);
      expect(await outlineContrast(unchecked, true), `${theme} switch on hover`).toBeGreaterThanOrEqual(3);

      await sendOnEnter.evaluate((el) => {
        el.setAttribute("data-disabled", "");
        el.setAttribute("aria-disabled", "true");
      });
      expect(
        await sendOnEnter.evaluate((el) => getComputedStyle(el).borderTopWidth),
      ).not.toBe("0px");
      expect(
        await sendOnEnter.evaluate((el) => getComputedStyle(el).opacity),
      ).toBe("0.5");
      await sendOnEnter.evaluate((el) => {
        el.removeAttribute("data-disabled");
        el.removeAttribute("aria-disabled");
      });
    }
  });
});

test.describe("destructive tints", () => {
  test("light-theme destructive labels meet 4.5:1 on rest and hover tints", async ({
    page,
  }) => {
    const id = await createConversation(page);
    await page.goto("/");
    await waitForBootstrap(page);
    await setTheme(page, "light");

    const row = page.locator(`[data-conversation-id="${id}"]`);
    await row.getByRole("button", { name: "Conversation actions" }).click();
    const del = page.getByRole("menuitem", { name: "Delete" });
    await expect(del).toBeVisible();
    await page.mouse.move(0, 0);
    expect(await textContrast(del), "delete rest").toBeGreaterThanOrEqual(4.5);
    await del.hover();
    await waitForPaint(del);
    expect(await textContrast(del), "delete hover tint").toBeGreaterThanOrEqual(4.5);

    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: /Account menu/ }).click();
    await page.getByRole("menuitem", { name: "Settings" }).click();
    const settings = page.getByRole("dialog", { name: "Settings" });
    await expect(settings).toBeVisible();
    const deleteAccount = settings.getByTestId("delete-account-button");
    await deleteAccount.scrollIntoViewIfNeeded();
    await expect(deleteAccount).toBeVisible();
    await page.mouse.move(0, 0);
    expect(await textContrast(deleteAccount), "delete account rest").toBeGreaterThanOrEqual(4.5);
    await deleteAccount.hover();
    await waitForPaint(deleteAccount);
    await expect
      .poll(async () => textContrast(deleteAccount), {
        message: "delete account hover 20% tint",
      })
      .toBeGreaterThanOrEqual(4.5);

    const ratios = await page.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 1;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) throw new Error("2d context missing");
      const read = (color: string) => {
        ctx.clearRect(0, 0, 1, 1);
        ctx.fillStyle = color;
        ctx.fillRect(0, 0, 1, 1);
        const d = ctx.getImageData(0, 0, 1, 1).data;
        return { r: d[0], g: d[1], b: d[2], a: d[3] / 255 };
      };
      const lin = (c: number) => {
        const x = c / 255;
        return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
      };
      const lum = (p: { r: number; g: number; b: number }) =>
        0.2126 * lin(p.r) + 0.7152 * lin(p.g) + 0.0722 * lin(p.b);
      const contrast = (
        fg: { r: number; g: number; b: number },
        bg: { r: number; g: number; b: number },
      ) => {
        const L1 = lum(fg);
        const L2 = lum(bg);
        const [hi, lo] = L1 > L2 ? [L1, L2] : [L2, L1];
        return (hi + 0.05) / (lo + 0.05);
      };
      const blend = (
        fg: { r: number; g: number; b: number; a: number },
        bg: { r: number; g: number; b: number; a: number },
      ) => ({
        r: fg.r * fg.a + bg.r * (1 - fg.a),
        g: fg.g * fg.a + bg.g * (1 - fg.a),
        b: fg.b * fg.a + bg.b * (1 - fg.a),
        a: 1,
      });
      const probe = document.createElement("div");
      document.body.append(probe);
      const token = (name: string) => {
        probe.style.color = `var(${name})`;
        return read(getComputedStyle(probe).color);
      };
      const background = token("--background");
      const destructive = token("--destructive");
      const destructiveText = token("--destructive-text");
      probe.remove();
      const tint = (alpha: number) =>
        blend({ ...destructive, a: alpha }, background);
      return {
        destructiveOn10: contrast(destructive, tint(0.1)),
        textOn10: contrast(destructiveText, tint(0.1)),
        textOn20: contrast(destructiveText, tint(0.2)),
      };
    });
    expect(ratios.textOn10, "destructive-text on 10%").toBeGreaterThanOrEqual(4.5);
    expect(ratios.textOn20, "destructive-text on 20%").toBeGreaterThanOrEqual(4.5);
    // After the fix, body labels no longer use --destructive on the 10% tint.
    expect(ratios.textOn10).toBeGreaterThan(ratios.destructiveOn10);
  });
});

test.describe("toast timer pause", () => {
  test.use({ permissions: ["clipboard-read", "clipboard-write"] });

  test("hover and focus pause the 5 s dismiss, then the toast closes", async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await page.goto("/");
    await waitForBootstrap(page);
    await page.getByTestId("composer-textarea").fill("toast pause");
    await page.getByTestId("composer-send").click();
    await expect(page.getByTestId("assistant-message").last()).toHaveAttribute(
      "data-status",
      "done",
      { timeout: 15_000 },
    );

    await page.getByRole("button", { name: "Chat menu" }).click();
    await page.getByRole("menuitem", { name: "Copy conversation" }).click();
    const toast = page.getByRole("status", { name: "Information" });
    await expect(toast).toBeVisible();
    await toast.hover();
    await page.waitForTimeout(6_000);
    await expect(toast).toBeVisible();
    await page.mouse.move(0, 0);
    await expect(toast).toHaveCount(0, { timeout: 6_000 });

    await page.getByRole("button", { name: "Chat menu" }).click();
    await page.getByRole("menuitem", { name: "Copy conversation" }).click();
    await expect(toast).toBeVisible();
    await toast.getByRole("button", { name: "Dismiss notification" }).focus();
    await page.waitForTimeout(6_000);
    await expect(toast).toBeVisible();
    await page.getByTestId("composer-textarea").focus();
    await expect(toast).toHaveCount(0, { timeout: 6_000 });
  });
});

test.describe("account button name", () => {
  test("the accessible name contains the visible name and plan", async ({
    page,
  }) => {
    await page.goto("/");
    await waitForBootstrap(page);
    const account = page.getByRole("button", { name: /Account menu/ });
    await expect(account).toBeVisible();
    const snapshot = await account.evaluate((el) => {
      const clone = el.cloneNode(true) as HTMLElement;
      clone.querySelectorAll('[aria-hidden="true"]').forEach((n) => n.remove());
      return {
        visible: (clone.textContent ?? "").replace(/\s+/g, " ").trim(),
        name: el.getAttribute("aria-label") ?? "",
      };
    });
    expect(snapshot.visible.toLowerCase()).toContain("guest");
    expect(snapshot.name.toLowerCase()).toContain("guest");
    expect(snapshot.name.toLowerCase()).toContain("free");
    await expect(account).toHaveAccessibleName(/Guest/);
    await expect(account).toHaveAccessibleName(/Free/);
    await expect(account).toHaveAccessibleName(/Account menu/);
  });
});

test.describe("code copy touch target", () => {
  test.use({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });

  test("on touch the copy control hit region is at least 44 px and the code box does not grow", async ({
    page,
  }) => {
    await page.goto("/");
    await waitForBootstrap(page);
    await page.getByTestId("composer-textarea").fill("RICH_MARKDOWN: show a snippet");
    await page.getByTestId("composer-send").click();
    const assistant = page.getByTestId("assistant-message").last();
    await expect(assistant).toHaveAttribute("data-status", "done", {
      timeout: 20_000,
    });
    const copy = assistant.locator('[data-streamdown="code-block-copy-button"]');
    await expect(copy).toBeVisible();
    const pre = assistant.locator('[data-streamdown="code-block-body"] pre');
    const before = await renderedBox(pre);
    const readHit = () =>
      copy.evaluate((el) => {
        const r = el.getBoundingClientRect();
        const ps = getComputedStyle(el, "::before");
        let w = r.width;
        let h = r.height;
        if (ps.content !== "none" && ps.position === "absolute") {
          w = Math.max(w, parseFloat(ps.width) || 0);
          h = Math.max(h, parseFloat(ps.height) || 0);
        }
        return { w, h, visualW: r.width, visualH: r.height };
      });
    await expect.poll(async () => (await readHit()).w).toBeGreaterThanOrEqual(44);
    const hit = await readHit();
    expect(hit.w).toBeGreaterThanOrEqual(44);
    expect(hit.h).toBeGreaterThanOrEqual(44);
    // The visible control stays Streamdown's 24 px box; only the hit region grows.
    expect(hit.visualW).toBe(24);
    expect(hit.visualH).toBe(24);
    const after = await renderedBox(pre);
    expect(after.width).toBe(before.width);
    expect(after.height).toBe(before.height);
  });
});

test.describe("forced colors keep control outlines", () => {
  test("checkbox and switch keep a visible border", async ({ page }) => {
    const id = await createConversation(page);
    await page.goto("/");
    await waitForBootstrap(page);
    await page.emulateMedia({ forcedColors: "active" });
    await page.getByTestId("sidebar-select-toggle").click();
    const checkbox = page
      .locator(`[data-conversation-id="${id}"]`)
      .getByTestId("sidebar-conversation-checkbox");
    await expect(checkbox).toBeVisible();
    expect(
      await checkbox.evaluate((el) => getComputedStyle(el).borderTopWidth),
    ).not.toBe("0px");

    await page.getByRole("button", { name: "Account menu" }).click();
    await page.getByRole("menuitem", { name: "Settings" }).click();
    const sw = page.getByRole("dialog", { name: "Settings" }).getByRole("switch", {
      name: "Send on Enter",
    });
    await expect(sw).toBeVisible();
    expect(await sw.evaluate((el) => getComputedStyle(el).borderTopWidth)).not.toBe(
      "0px",
    );
  });
});
