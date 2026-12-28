import { chromium } from "playwright";
import { gzipSync } from "node:zlib";
import { writeFileSync, mkdirSync } from "node:fs";

const SLICE = process.env.SLICE ?? "http://127.0.0.1:3456";
const APP = process.env.APP ?? "http://127.0.0.1:3461";

async function visibleMenus(page) {
  return page.evaluate(() =>
    [...document.querySelectorAll("[role=menu]")].filter((el) => {
      const style = getComputedStyle(el);
      const hiddenPopover = el.hasAttribute("popover") && !el.matches(":popover-open");
      return style.display !== "none" && style.visibility !== "hidden" && !hiddenPopover;
    }).map((el) => ({
      grow: el.hasAttribute("data-grow-menu"),
      ctx: el.hasAttribute("data-ctx-menu"),
      text: (el.textContent || "").replace(/\s+/g, " ").trim().slice(0, 60),
    })),
  );
}

async function sheetState(page) {
  return page.evaluate(() => {
    const el = document.querySelector("[data-sheet], dialog[open]");
    if (!el) return { open: false };
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    return {
      open: true,
      top: Math.round(r.top),
      swipe: cs.getPropertyValue("--drawer-swipe-movement-y").trim(),
    };
  });
}

async function grabPoint(page) {
  const box = await page.locator("[data-sheet], dialog[open]").first().boundingBox();
  return { x: box.x + box.width / 2, y: box.y + 18 };
}

async function touchDrag(page, from, dy, { steps = 12, stepMs = 16 } = {}) {
  const client = await page.context().newCDPSession(page);
  await client.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x: from.x, y: from.y }],
  });
  for (let i = 1; i <= steps; i++) {
    await client.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [{ x: from.x, y: from.y + (dy * i) / steps }],
    });
    if (stepMs) await page.waitForTimeout(stepMs);
  }
  const mid = await sheetState(page);
  await client.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await page.waitForTimeout(500);
  return { mid, after: await sheetState(page) };
}

const out = { date: new Date().toISOString() };

{
  const browser = await chromium.launch();
  const context = await browser.newContext({
    viewport: { width: 440, height: 920 },
    hasTouch: true,
  });
  const page = await context.newPage();

  await page.goto(`${SLICE}/base-ui`, { waitUntil: "networkidle" });
  await page.locator("[data-open-sheet]").click();
  await page.waitForTimeout(80);
  out.catchTouch80 = { early: await sheetState(page) };
  const g = await grabPoint(page);
  out.catchTouch80.drag = await touchDrag(page, g, 120, { steps: 10, stepMs: 8 });

  await page.goto(`${SLICE}/native`, { waitUntil: "networkidle" });
  const assets = [];
  page.on("response", (res) => {
    const url = res.url();
    const type = res.request().resourceType();
    if (type === "script" && url.startsWith(SLICE)) assets.push(url);
  });
  await page.goto(`${SLICE}/native`, { waitUntil: "networkidle" });
  let js = 0;
  const seen = new Set();
  for (const url of assets) {
    if (seen.has(url)) continue;
    seen.add(url);
    js += gzipSync(Buffer.from(await (await fetch(url)).arrayBuffer())).length;
  }
  out.nativeJsGzip = js;

  await page.locator("[data-menu-btn]").click();
  await page.waitForTimeout(200);
  out.nativeKeyboard = await page.evaluate(() => ({
    activeRole: document.activeElement?.getAttribute("role") || document.activeElement?.tagName,
    activeText: document.activeElement?.textContent?.trim(),
    popoverOpen: document.querySelector("[data-grow-menu]")?.matches(":popover-open") ?? false,
  }));
  await page.keyboard.press("ArrowDown");
  out.nativeArrow = await page.evaluate(() => document.activeElement?.textContent?.trim());
  await page.keyboard.press("Escape");
  await page.waitForTimeout(100);
  out.nativeEscape = await page.evaluate(() => ({
    popoverOpen: document.querySelector("[data-grow-menu]")?.matches(":popover-open") ?? false,
    active: document.activeElement?.getAttribute("aria-label") || document.activeElement?.textContent?.trim(),
  }));

  const row = page.locator("[data-chat]").first();
  const rb = await row.boundingBox();
  await page.mouse.move(rb.x + 20, rb.y + 20);
  await page.mouse.down();
  await page.waitForTimeout(650);
  await page.mouse.up();
  await page.waitForTimeout(250);
  out.nativeLongPressVisible = await visibleMenus(page);
  await browser.close();
}

{
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await page.goto(`${APP}/`, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.getByRole("button", { name: "Chat menu" }).waitFor({ timeout: 30000 });
  const box = page.getByRole("combobox");
  await box.waitFor({ timeout: 15000 });
  await box.fill("Hello hybrid");
  await page.getByRole("button", { name: /Send/i }).click();
  await page.waitForTimeout(3000);
  await page.getByRole("button", { name: "Chat menu" }).click();
  await page.getByRole("menu").waitFor({ timeout: 10000 });
  out.hybridItems = await page.locator("[role=menu] [role^=menuitem]").allTextContents();
  out.hybridFirst = await page.evaluate(() => document.activeElement?.textContent?.trim());
  await page.keyboard.press("ArrowDown");
  out.hybridArrow = await page.evaluate(() => document.activeElement?.textContent?.trim());
  await page.keyboard.press("Escape");
  out.hybridEscape = await page.evaluate(() => ({
    menu: Boolean(document.querySelector("[role=menu]")),
    active: document.activeElement?.getAttribute("aria-label"),
  }));
  await browser.close();
}

mkdirSync(new URL("../results", import.meta.url), { recursive: true });
writeFileSync(new URL("../results/followup-settle.json", import.meta.url), JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
