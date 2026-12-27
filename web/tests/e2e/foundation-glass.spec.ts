import { expect, test, type Page } from "./coverage-fixture";

import {
  disableGlass,
  enableGlass,
  expectGlassOff,
  gotoWithGlass,
} from "./glass-helpers";
import { waitForBootstrap } from "./helpers";

async function stubMedia(page: Page, query: string): Promise<void> {
  await page.addInitScript((wanted) => {
    const original = window.matchMedia.bind(window);
    window.matchMedia = (candidate: string) => {
      if (candidate === wanted) {
        return {
          matches: true,
          media: candidate,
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
      return original(candidate);
    };
  }, query);
}

test.describe("glass flag off", () => {
  test("welcome load stays on the current design", async ({ page }) => {
    await disableGlass(page);
    const css: string[] = [];
    page.on("request", (request) => {
      if (request.url().includes("/glass.css")) css.push(request.url());
    });
    await page.goto("/");
    await waitForBootstrap(page);
    await expectGlassOff(page);
    expect(css).toEqual([]);
    await expect(page.getByTestId("composer-textarea")).toBeVisible();
  });
});

test.describe("glass flag on", () => {
  test("query turns the flag on and loads tokens", async ({ page }) => {
    await gotoWithGlass(page, "/");
    await waitForBootstrap(page);
    const bg = await page.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue("--bg").trim(),
    );
    expect(bg).toBe("#f3f4f8");
    await expect(page.getByTestId("composer-textarea")).toBeVisible();
  });

  test("gallery shows glass levels and type", async ({ page }) => {
    await enableGlass(page);
    await page.goto("/glass-gallery");
    await expect(page.getByTestId("glass-gallery")).toBeVisible();
    await expect(page.locator("[data-glass-surface='control']").first()).toBeVisible();
    await expect(page.locator("[data-glass-surface='thick']").first()).toBeVisible();
    await expect(page.locator("[data-glass-surface='opaque']")).toBeVisible();
    await page.getByRole("button", { name: "Focus ring target" }).focus();
    const outline = await page
      .getByRole("button", { name: "Focus ring target" })
      .evaluate((el) => getComputedStyle(el).outline);
    expect(outline).toContain("3px");
    const paletteShadow = await page
      .locator(".g-palette")
      .evaluate((el) => getComputedStyle(el.querySelector(".s") ?? el).boxShadow);
    const composerShadow = await page
      .locator(".g-composer-grown")
      .evaluate((el) => getComputedStyle(el.querySelector(".s") ?? el).boxShadow);
    expect(paletteShadow).toContain("18px 56px");
    expect(composerShadow).toContain("18px 56px");
  });

  test("reduce motion skips spring travel", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await enableGlass(page);
    await page.goto("/glass-gallery");
    await expect(page.getByTestId("glass-gallery")).toBeVisible();
    await page.getByRole("button", { name: "Run panel spring" }).click();
    await expect(page.getByTestId("spring-value")).toHaveCSS(
      "transform",
      "matrix(1, 0, 0, 1, 80, 0)",
    );
  });

  test("reduce transparency uses opaque tints and no blur", async ({ page }) => {
    await stubMedia(page, "(prefers-reduced-transparency: reduce)");
    await enableGlass(page);
    await page.goto("/glass-gallery");
    await expect(page.locator("html")).toHaveClass(/rt/);
    const tint = await page.evaluate(() =>
      getComputedStyle(document.documentElement)
        .getPropertyValue("--lg-tint")
        .trim(),
    );
    expect(tint === "rgb(250, 250, 252)" || tint === "rgb(36, 37, 42)").toBe(
      true,
    );
    const surface = page.locator("[data-glass-surface='control']").first();
    await expect(surface).not.toHaveClass(/lens/);
    const blur = await surface.locator(".a").evaluate((el) => {
      const style = getComputedStyle(el) as CSSStyleDeclaration & {
        webkitBackdropFilter?: string;
      };
      return `${style.backdropFilter} ${style.webkitBackdropFilter ?? ""}`;
    });
    expect(blur).not.toContain("blur(");
  });

  test("text fields keep the caret and filters ring only when focused", async ({
    page,
  }) => {
    await enableGlass(page);
    await page.goto("/glass-gallery");
    const field = page.getByRole("textbox", { name: "Message" });
    await field.focus();
    const fieldStyle = await field.evaluate((el) => {
      const style = getComputedStyle(el);
      return {
        outline: style.outlineStyle,
        caret: style.caretColor,
        color: style.color,
      };
    });
    expect(fieldStyle.outline).toBe("none");
    expect(fieldStyle.caret).toBe(fieldStyle.color);
    const filter = page.locator(".g-fld").first();
    const rest = await filter.evaluate((el) => {
      const style = getComputedStyle(el);
      return {
        outline: style.outlineStyle,
        height: style.height,
        radius: style.borderRadius,
        padding: style.padding,
        fontSize: style.fontSize,
      };
    });
    expect(rest.outline).toBe("none");
    expect(rest.height === "44px" || rest.height === "36px").toBe(true);
    expect(parseFloat(rest.radius)).toBeGreaterThanOrEqual(18);
    expect(rest.padding).toBe("0px 4px 0px 12px");
    await filter.locator("input").focus();
    const focused = await filter.evaluate((el) => {
      const style = getComputedStyle(el);
      return { outline: style.outline, offset: style.outlineOffset };
    });
    expect(focused.outline).toContain("3px");
    expect(focused.offset).toBe("0px");
  });

  test("increase contrast and forced colours outline text fields", async ({
    page,
  }) => {
    await page.emulateMedia({ contrast: "more" });
    await enableGlass(page);
    await page.goto("/glass-gallery");
    await expect(page.locator("html")).toHaveClass(/ic/);
    const field = page.getByRole("textbox", { name: "Message" });
    await field.focus();
    const contrastOutline = await field.evaluate(
      (el) => getComputedStyle(el).outline,
    );
    expect(contrastOutline).toContain("3px");

    await page.emulateMedia({ contrast: "more", forcedColors: "active" });
    await field.focus();
    const forcedOutline = await field.evaluate(
      (el) => getComputedStyle(el).outline,
    );
    expect(forcedOutline).toContain("3px");
  });

  test("disabled controls keep full opacity and ignore the pointer", async ({
    page,
  }) => {
    await enableGlass(page);
    await page.goto("/glass-gallery");
    const disabled = page.getByRole("button", { name: "Disabled control" });
    const style = await disabled.evaluate((el) => {
      const computed = getComputedStyle(el);
      return {
        opacity: computed.opacity,
        pointerEvents: computed.pointerEvents,
        color: computed.color,
      };
    });
    expect(style.opacity).toBe("1");
    expect(style.pointerEvents).toBe("none");
    expect(style.color).toBe("rgb(138, 138, 144)");
  });

  test("reduce motion activity fades in place", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await enableGlass(page);
    await page.goto("/glass-gallery");
    const activity = page.getByRole("status").filter({ hasText: "Still working" });
    await expect(activity).toContainText("Still working");
    const motion = await activity.locator(".spin").evaluate((el) => {
      const style = getComputedStyle(el);
      return {
        name: style.animationName,
        duration: style.animationDuration,
        transform: style.transform,
      };
    });
    expect(motion.name).toContain("glass-activity-fade");
    expect(motion.duration).toBe("1.6s");
    expect(motion.transform === "none" || motion.transform === "matrix(1, 0, 0, 1, 0, 0)").toBe(
      true,
    );
  });

  test("type stays on the large step outside iPhone", async ({ page }) => {
    await enableGlass(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/glass-gallery");
    const touch = await page.locator(".t-lt").evaluate((el) => {
      const style = getComputedStyle(el);
      return `${style.fontSize}/${style.lineHeight}`;
    });
    expect(touch).toBe("34px/41px");
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect(page.locator(".t-lt")).toHaveCSS("font-size", "26px");
    await expect(page.locator(".t-lt")).toHaveCSS("line-height", "32px");
  });

  test("query applies before paint when storage throws", async ({ page }) => {
    await page.addInitScript(() => {
      const blocked = () => {
        throw new Error("blocked");
      };
      Object.defineProperty(window, "localStorage", {
        value: {
          getItem: blocked,
          setItem: blocked,
          removeItem: blocked,
        },
      });
    });
    await page.goto("/?glass=1", { waitUntil: "domcontentloaded" });
    await expect(page.locator("html")).toHaveAttribute("data-glass", "");
    await expect(page.locator("link[data-glass-css]")).toHaveCount(1);
  });

  test("picture glass turns on when an answer image finishes loading", async ({
    page,
  }) => {
    await enableGlass(page);
    await page.goto("/glass-gallery");
    await expect(page.locator("html")).not.toHaveClass(/pic/);
    await page.evaluate(() => {
      const wrap = document.createElement("div");
      wrap.className = "chat-md";
      wrap.style.cssText = "position:fixed;left:24px;top:80px;z-index:20";
      const img = document.createElement("img");
      wrap.appendChild(img);
      document.body.appendChild(wrap);
      window.setTimeout(() => {
        img.src =
          "data:image/svg+xml," +
          encodeURIComponent(
            '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="80"><rect width="120" height="80" fill="#000"/></svg>',
          );
      }, 200);
    });
    await expect(page.locator("html")).toHaveClass(/pic/);
  });

  test("layout follows details and compare after a resize", async ({ page }) => {
    await enableGlass(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/glass-gallery");
    await page.getByRole("button", { name: "Toggle details" }).click();
    await expect(page.getByTestId("layout-probe")).toContainText("docked");
    await page.setViewportSize({ width: 900, height: 800 });
    await expect(page.getByTestId("layout-probe")).toHaveText(
      "wide mouse docked floating 36",
    );
    await page.getByRole("button", { name: "Toggle details" }).click();
    await page.getByRole("button", { name: "Toggle compare" }).click();
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.setViewportSize({ width: 960, height: 800 });
    await expect(page.getByTestId("layout-probe")).toHaveText(
      "wide mouse hidden hidden 36",
    );
  });

  test("phone layout keeps touch size with a mouse", async ({ page }) => {
    await enableGlass(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/glass-gallery");
    await expect(page.getByTestId("layout-probe")).toContainText(
      "phone touch",
    );
    const control = await page.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue("--ct").trim(),
    );
    expect(control).toBe("44px");
    await page.setViewportSize({ width: 1280, height: 460 });
    await expect(page.getByTestId("layout-probe")).toContainText(
      "phone touch",
    );
    const shortControl = await page.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue("--ct").trim(),
    );
    expect(shortControl).toBe("44px");
  });

  test("flagged stylesheet blocks the first paint", async ({ page }) => {
    await gotoWithGlass(page, "/glass-gallery");
    await expect(page.locator("link[data-glass-css]")).toHaveAttribute(
      "blocking",
      "render",
    );
  });

  test("nested glass does not blur", async ({ page }) => {
    await enableGlass(page);
    await page.goto("/glass-gallery");
    const inner = page.getByTestId("nested-glass").locator("xpath=ancestor::*[@data-glass-surface][1]");
    const blur = await inner.locator(".a").evaluate((el) => {
      const style = getComputedStyle(el);
      return `${style.backdropFilter} ${style.getPropertyValue("-webkit-backdrop-filter")}`;
    });
    expect(blur).not.toContain("blur(");
    expect(blur).not.toContain("url(");
  });
});
