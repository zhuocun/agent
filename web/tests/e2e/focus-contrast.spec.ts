// Regression coverage for keyboard focus under forced colors, dark-theme
// text contrast on warning and destructive fills, the composer focus edge,
// and the retired unused tokens. Each assertion fails on the pre-fix tree.

import type { Locator, Page } from "@playwright/test";

import { expect, test } from "./coverage-fixture";

import { BE_URL, waitForBootstrap } from "./helpers";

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

async function paintPair(
  locator: Locator,
): Promise<{ fg: Rgba; bg: Rgba; ratio: number }> {
  const painted = await locator.evaluate((el) => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new Error("2d context missing");
    const paint = (color: string): Rgba => {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, 1, 1);
      const d = ctx.getImageData(0, 0, 1, 1).data;
      return { r: d[0], g: d[1], b: d[2], a: d[3] / 255 };
    };
    const cs = getComputedStyle(el);
    let bgEl: HTMLElement | null = el;
    let bg = paint(cs.backgroundColor);
    while (bg.a < 1 && bgEl?.parentElement) {
      bgEl = bgEl.parentElement;
      const parent = paint(getComputedStyle(bgEl).backgroundColor);
      bg = {
        r: bg.r * bg.a + parent.r * (1 - bg.a),
        g: bg.g * bg.a + parent.g * (1 - bg.a),
        b: bg.b * bg.a + parent.b * (1 - bg.a),
        a: bg.a + parent.a * (1 - bg.a),
      };
    }
    return { fg: paint(cs.color), bg };
  });
  return { ...painted, ratio: contrast(painted.fg, painted.bg) };
}

async function setTheme(page: Page, theme: "light" | "dark") {
  // next-themes owns the html class (`defaultTheme="system"`). A manual class
  // toggle is overwritten on the next theme tick, which made a dark-only
  // contrast failure look like a light-theme pass.
  // Buttons transition background-color and color for 280 ms. Sampling during
  // that tween mixed the two themes and once reported 4.07:1 on a pair that
  // settles at 2.73:1.
  await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
  await expect(page.locator("html")).toHaveClass(
    theme === "dark" ? /\bdark\b/ : /\blight\b/,
  );
}

test.describe("forced-colors keyboard focus", () => {
  for (const viewport of [
    { name: "desktop", width: 1280, height: 800 },
    { name: "mobile", width: 390, height: 844 },
  ] as const) {
    test(`${viewport.name}: focused controls keep a visible outline`, async ({
      page,
    }) => {
      await page.setViewportSize({
        width: viewport.width,
        height: viewport.height,
      });
      await page.goto("/");
      await waitForBootstrap(page);
      await page.emulateMedia({ forcedColors: "active" });

      const seen = new Set<string>();
      const missing: string[] = [];
      for (let i = 0; i < 40; i++) {
        await page.keyboard.press("Tab");
        const stop = await page.evaluate(() => {
          const el = document.activeElement;
          if (!(el instanceof HTMLElement) || el === document.body) return null;
          if (el.tagName === "NEXTJS-PORTAL") return null;
          const cs = getComputedStyle(el);
          const key =
            el.getAttribute("data-testid") ||
            el.getAttribute("aria-label") ||
            `${el.tagName}:${(el.textContent || "").trim().slice(0, 40)}`;
          return {
            key,
            style: cs.outlineStyle,
            width: Number.parseFloat(cs.outlineWidth),
          };
        });
        if (!stop || seen.has(stop.key)) continue;
        seen.add(stop.key);
        if (stop.style === "none" || stop.width < 2) {
          missing.push(`${stop.key} (${stop.style} ${stop.width}px)`);
        }
      }
      expect(seen.size).toBeGreaterThanOrEqual(6);
      expect(missing, missing.join("; ")).toEqual([]);
    });
  }
});

test.describe("text contrast", () => {
  test("safety-blocked warning callout meets 4.5:1 in both themes", async ({
    page,
  }) => {
    await page.route(`${BE_URL}/api/conversations/*/messages`, async (route) => {
      if (route.request().method() !== "POST") {
        await route.fallback();
        return;
      }
      await route.fulfill({
        status: 400,
        contentType: "application/json",
        body: JSON.stringify({
          error: {
            code: "SAFETY_BLOCKED",
            severity: "warning",
            title: "Message blocked",
            body: "The message could not be sent because it matched a configured safety rule.",
            meta: { reasonCode: "configured_blocklist", source: "message" },
          },
        }),
      });
    });

    await page.goto("/");
    await waitForBootstrap(page);
    await page.getByTestId("composer-textarea").fill("blocked phrase");
    await page.getByTestId("composer-send").click();
    const detail = page.getByTestId("safety-blocked-detail");
    await expect(detail).toBeVisible();
    const text = detail.locator("p").first();

    for (const theme of ["light", "dark"] as const) {
      await setTheme(page, theme);
      const { ratio } = await paintPair(text);
      expect(ratio, theme).toBeGreaterThanOrEqual(4.5);
    }
  });

  test("delete confirmation label meets 4.5:1 in both themes", async ({
    page,
  }) => {
    await page.request.get(`${BE_URL}/api/bootstrap`);
    const created = await page.request.post(`${BE_URL}/api/conversations`, {
      data: { selectedTierId: "smart", isTemporary: false },
    });
    const { id } = await created.json();
    await page.goto("/");
    await waitForBootstrap(page);
    const row = page.locator(`[data-conversation-id="${id}"]`);
    await row.getByRole("button", { name: "Conversation actions" }).click();
    await page.getByRole("menuitem", { name: "Delete" }).click();
    const del = page.getByRole("dialog").getByRole("button", { name: "Delete" });
    await expect(del).toBeVisible();

    for (const theme of ["light", "dark"] as const) {
      await setTheme(page, theme);
      // Opening the dialog leaves the pointer on Delete, which applies the
      // hover fill. Park it so the rest and hover pairs are distinct.
      await page.mouse.move(0, 0);
      const { ratio } = await paintPair(del);
      expect(ratio, theme).toBeGreaterThanOrEqual(4.5);
      await del.hover();
      const hovered = await paintPair(del);
      expect(hovered.ratio, `${theme} hover`).toBeGreaterThanOrEqual(4.5);
    }
  });
});

test("composer focus edge meets 3:1 against the page in both themes", async ({
  page,
}) => {
  await page.goto("/");
  await waitForBootstrap(page);
  await page.getByTestId("composer-textarea").focus();

  for (const theme of ["light", "dark"] as const) {
    await setTheme(page, theme);
    const ratio = await page.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 1;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) throw new Error("2d context missing");
      const paint = (color: string) => {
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
      const textarea = document.querySelector(
        '[data-testid="composer-textarea"]',
      );
      const capsule = textarea?.closest(".group");
      if (!capsule) throw new Error("composer capsule missing");
      const shadow = getComputedStyle(capsule).boxShadow;
      const edgeLayer = shadow
        .split(/,(?![^(]*\))/)
        .map((part) => part.trim())
        .find((part) => /0px 0px 0px 1\.5px/.test(part) && !part.includes("rgba(0, 0, 0, 0)"));
      if (!edgeLayer) throw new Error(`no 1.5px edge in ${shadow}`);
      const colorMatch = edgeLayer.match(
        /(?:rgba?|lab|oklab|oklch|color)\([^)]+\)/,
      );
      if (!colorMatch) throw new Error(`no edge color in ${edgeLayer}`);
      const edge = paint(colorMatch[0]);
      const blend = (
        fg: { r: number; g: number; b: number; a: number },
        bg: { r: number; g: number; b: number },
      ) => ({
        r: fg.r * fg.a + bg.r * (1 - fg.a),
        g: fg.g * fg.a + bg.g * (1 - fg.a),
        b: fg.b * fg.a + bg.b * (1 - fg.a),
      });
      const pageBg = paint(getComputedStyle(document.body).backgroundColor);
      const capsuleBg = paint(getComputedStyle(capsule).backgroundColor);
      const capsuleOpaque = {
        r: capsuleBg.r * capsuleBg.a + pageBg.r * (1 - capsuleBg.a),
        g: capsuleBg.g * capsuleBg.a + pageBg.g * (1 - capsuleBg.a),
        b: capsuleBg.b * capsuleBg.a + pageBg.b * (1 - capsuleBg.a),
      };
      return Math.min(
        contrast(blend(edge, pageBg), pageBg),
        contrast(blend(edge, capsuleOpaque), capsuleOpaque),
      );
    });
    expect(ratio, theme).toBeGreaterThanOrEqual(3);
  }
});

test("retired unused tokens no longer resolve", async ({ page }) => {
  await page.goto("/");
  await waitForBootstrap(page);
  const leftover = await page.evaluate(() => {
    const root = getComputedStyle(document.documentElement);
    return [
      "--trust-badge",
      "--trust-badge-foreground",
      "--message-user",
      "--message-user-foreground",
      "--focus-glow-halo",
      "--shadow-focus-halo",
    ].filter((name) => root.getPropertyValue(name).trim() !== "");
  });
  expect(leftover).toEqual([]);
});
