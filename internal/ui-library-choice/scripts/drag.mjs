import { chromium } from "playwright";
import { writeFileSync, mkdirSync } from "node:fs";

const BASE = process.env.BASE ?? "http://127.0.0.1:3456";

async function state(page) {
  return page.evaluate(() => {
    const el = document.querySelector("[data-sheet]");
    if (!el) return { open: false };
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    const pane = document.querySelector("[data-drawer-content], .pane");
    return {
      open: true,
      top: Math.round(r.top),
      offset: cs.getPropertyValue("--drawer-snap-point-offset").trim(),
      swipe: cs.getPropertyValue("--drawer-swipe-movement-y").trim(),
      paneScroll: pane ? Math.round(pane.scrollTop) : null,
    };
  });
}

async function openSheet(page) {
  await page.goto(`${BASE}/base-ui`, { waitUntil: "networkidle" });
  await page.locator("[data-open-sheet]").click();
  await page.locator("[data-sheet]").waitFor({ state: "visible" });
  await page.waitForTimeout(700);
}

async function grabPoint(page) {
  const box = await page.locator("[data-sheet]").boundingBox();
  return { x: box.x + box.width / 2, y: box.y + 18, box };
}

async function mouseDrag(page, from, dy, steps = 10) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x, from.y + dy, { steps });
  const mid = await state(page);
  await page.mouse.up();
  await page.waitForTimeout(500);
  return { mid, after: await state(page) };
}

async function touchDrag(page, from, dy, steps = 10, stepMs = 16) {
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
    await page.waitForTimeout(stepMs);
  }
  const mid = await state(page);
  await client.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  await page.waitForTimeout(500);
  return { mid, after: await state(page) };
}

async function flick(page, from, dy, kind) {
  if (kind === "mouse") {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x, from.y + dy, { steps: 3 });
    const mid = await state(page);
    await page.mouse.up();
    await page.waitForTimeout(500);
    return { mid, after: await state(page) };
  }
  const client = await page.context().newCDPSession(page);
  await client.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x: from.x, y: from.y }],
  });
  await client.send("Input.dispatchTouchEvent", {
    type: "touchMove",
    touchPoints: [{ x: from.x, y: from.y + dy }],
  });
  const mid = await state(page);
  await client.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await page.waitForTimeout(500);
  return { mid, after: await state(page) };
}

const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width: 440, height: 920 },
  hasTouch: true,
});
const page = await context.newPage();
const out = { setup: { base: BASE, browser: "Playwright Chromium", touch: "CDP Input.dispatchTouchEvent", date: new Date().toISOString() } };

await openSheet(page);
out.rest = await state(page);
let g = await grabPoint(page);
out.mouseSlowDown160 = await mouseDrag(page, g, 160, 12);

await openSheet(page);
g = await grabPoint(page);
out.touchSlowDown160 = await touchDrag(page, g, 160, 12);

await openSheet(page);
g = await grabPoint(page);
out.mouseDragUp120 = await mouseDrag(page, g, -120, 10);

await openSheet(page);
g = await grabPoint(page);
out.touchDragUp120 = await touchDrag(page, g, -120, 10);

await openSheet(page);
g = await grabPoint(page);
out.mouseFlickDown = await flick(page, g, 90, "mouse");

await openSheet(page);
g = await grabPoint(page);
out.touchFlickDown = await flick(page, g, 90, "touch");

// Catch mid-open: click, then immediately drag before the open animation settles.
await page.goto(`${BASE}/base-ui`, { waitUntil: "networkidle" });
await page.locator("[data-open-sheet]").click();
await page.waitForTimeout(40);
const early = await state(page);
g = await grabPoint(page).catch(() => null);
if (g) {
  await page.mouse.move(g.x, g.y);
  await page.mouse.down();
  await page.mouse.move(g.x, g.y + 40, { steps: 4 });
  const caught = await state(page);
  await page.mouse.up();
  await page.waitForTimeout(500);
  out.catchMidOpenMouse = { early, caught, after: await state(page) };
} else {
  out.catchMidOpenMouse = { early, caught: null, after: await state(page) };
}

await page.goto(`${BASE}/base-ui`, { waitUntil: "networkidle" });
await page.locator("[data-open-sheet]").click();
await page.waitForTimeout(40);
const earlyT = await state(page);
g = await grabPoint(page).catch(() => null);
if (g) {
  out.catchMidOpenTouch = { early: earlyT, ...(await touchDrag(page, g, 40, 4, 8)) };
} else {
  out.catchMidOpenTouch = { early: earlyT };
}

// Content scroll: expand, fill pane, drag inside content.
await openSheet(page);
await page.evaluate(() => {
  document.querySelector("[aria-label='Resize sheet']")?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
});
await page.waitForTimeout(500);
await page.evaluate(() => {
  const pane = document.querySelector("[data-drawer-content]");
  if (!pane) return;
  for (let i = 0; i < 30; i++) {
    const row = document.createElement("div");
    row.className = "cl";
    row.textContent = `Scroll row ${i + 1}`;
    pane.appendChild(row);
  }
});
const contentPoint = await page.evaluate(() => {
  const pane = document.querySelector("[data-drawer-content]");
  const r = pane.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + 40 };
});
out.beforeContentDrag = await state(page);
out.mouseContentDrag = await mouseDrag(page, contentPoint, 120, 10);
await page.evaluate(() => {
  const pane = document.querySelector("[data-drawer-content]");
  if (pane) pane.scrollTop = 0;
});
out.touchContentDrag = await touchDrag(page, contentPoint, -120, 10);

await browser.close();
mkdirSync(new URL("../results", import.meta.url), { recursive: true });
writeFileSync(new URL("../results/drag.json", import.meta.url), JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
