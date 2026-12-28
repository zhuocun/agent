import { chromium, webkit } from "playwright";
import { writeFileSync } from "node:fs";

const BASE = process.env.BASE ?? "http://127.0.0.1:3456";
const ROUTES = ["base-ui", "aria", "native", "radix"];

async function probe(engine) {
  const browser = await engine.launch();
  const results = {};
  for (const route of ROUTES) {
    const page = await browser.newPage({ viewport: { width: 440, height: 920 } });
    const rec = { errors: [] };
    page.on("pageerror", (e) => rec.errors.push(String(e)));
    await page.goto(`${BASE}/${route}`, { waitUntil: "networkidle" });

    rec.roles = await page.evaluate(() => ({
      composer: !!document.querySelector("#composer"),
      radiogroup: !!document.querySelector("[role=radiogroup]"),
      radios: document.querySelectorAll("[role=radio]").length,
      pressed: document.querySelectorAll("[aria-pressed]").length,
    }));

    await page.locator("[data-open-sheet]").click();
    await page.waitForTimeout(800);
    rec.sheet = await page.evaluate(() => {
      const el = document.querySelector("[data-sheet], [role=dialog], dialog[open]");
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return {
        role: el.getAttribute("role") || el.tagName.toLowerCase(),
        modal: el.getAttribute("aria-modal"),
        label: el.getAttribute("aria-labelledby") || el.getAttribute("aria-label") || el.textContent?.slice(0, 40),
        top: Math.round(r.top),
        height: Math.round(r.height),
      };
    });
    rec.focusInSheet = await page.evaluate(() => {
      const a = document.activeElement;
      return !!(a && (a.closest("[data-sheet], dialog, [role=dialog]") || a.getAttribute("role") === "dialog"));
    });

    const nested = page.getByRole("button", { name: "Reasoning" });
    if (await nested.count()) {
      await nested.click({ timeout: 5000 }).catch(() => {});
      await page.waitForTimeout(250);
      rec.nestedTitle = await page.evaluate(() => document.body.innerText.includes("Low"));
      const back = page.getByRole("button", { name: /Back to Model/ });
      if (await back.count()) await back.click({ timeout: 3000 }).catch(() => { rec.nestedBackFailed = true; });
    }

    const sheet = page.locator("[data-sheet]").first();
    const box = await sheet.boundingBox().catch(() => null);
    rec.sheetBox = box;
    if (box) {
      const beforeTop = box.y;
      await page.mouse.move(box.x + box.width / 2, box.y + 18);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width / 2, box.y + 160, { steps: 10 });
      await page.mouse.up();
      await page.waitForTimeout(400);
      rec.afterMouseDrag = await page.evaluate((prev) => {
        const el = document.querySelector("[data-sheet], [role=dialog], dialog[open]");
        if (!el) return { open: false };
        const r = el.getBoundingClientRect();
        return { open: true, top: Math.round(r.top), moved: Math.round(r.top - prev) };
      }, beforeTop);
    }

    await page.keyboard.press("Escape");
    await page.waitForTimeout(400);
    rec.escapeClosedSheet = !(await page.locator("[data-sheet]").isVisible().catch(() => false))
      && !(await page.locator("dialog[open]").count());
    if (!rec.escapeClosedSheet) {
      await page.getByRole("button", { name: /^Close$/ }).click({ timeout: 1500 }).catch(() => {});
      await page.goto(`${BASE}/${route}`, { waitUntil: "networkidle" });
    }

    await page.locator("[data-menu-btn]").click();
    await page.waitForTimeout(400);
    rec.menu = await page.evaluate(() => {
      const el = document.querySelector("[data-grow-menu], [role=menu]");
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return {
        role: el.getAttribute("role"),
        items: el.querySelectorAll("[role=menuitem], .mi").length,
        width: Math.round(r.width),
        height: Math.round(r.height),
      };
    });
    rec.menuKeyboard = await page.evaluate(() => document.activeElement?.getAttribute("role") || document.activeElement?.tagName);
    await page.keyboard.press("ArrowDown");
    rec.menuArrow = await page.evaluate(() => document.activeElement?.textContent?.trim());
    await page.keyboard.press("Escape");

    const row = page.locator("[data-chat]").first();
    const rb = await row.boundingBox();
    if (rb) {
      await page.mouse.move(rb.x + 20, rb.y + 20);
      await page.mouse.down();
      await page.waitForTimeout(650);
      await page.mouse.up();
      await page.waitForTimeout(250);
      rec.longPressMenuMouse = await page.locator("[role=menu]").count();
      await page.keyboard.press("Escape");
    }

    await page.emulateMedia({ reducedMotion: "reduce" });
    rec.reduceMotion = await page.evaluate(() => matchMedia("(prefers-reduced-motion: reduce)").matches);
    await page.locator("[data-menu-btn]").click();
    await page.waitForTimeout(80);
    rec.reduceMotionMenuVisible = await page.locator("[data-grow-menu], [role=menu]").first().isVisible().catch(() => false);
    await page.keyboard.press("Escape");

    await page.locator("[data-rtl-toggle]").click();
    rec.rtl = await page.evaluate(() => document.documentElement.dir);
    rec.rtlMenuBtn = await page.locator("[data-menu-btn]").boundingBox();

    await page.keyboard.press("Tab");
    rec.tabFocus = await page.evaluate(() => document.activeElement?.getAttribute("aria-label") || document.activeElement?.textContent?.slice(0, 24));

    rec.composerType = await page.locator("#composer textarea").fill("hello").then(() => page.locator("#composer textarea").inputValue());

    results[route] = rec;
    await page.close();
  }
  await browser.close();
  return results;
}

const out = {
  chromium: await probe(chromium),
  webkit: await probe(webkit),
};
writeFileSync(new URL("../results/behavior.json", import.meta.url), JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
