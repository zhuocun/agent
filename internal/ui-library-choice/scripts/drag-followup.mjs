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
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + 80);
    return {
      open: true,
      top: Math.round(r.top),
      offset: cs.getPropertyValue("--drawer-snap-point-offset").trim(),
      swipe: cs.getPropertyValue("--drawer-swipe-movement-y").trim(),
      paneScroll: pane ? Math.round(pane.scrollTop) : null,
      paneOverflow: pane ? pane.scrollHeight - pane.clientHeight : null,
      hit: hit ? `${hit.tagName}.${hit.className}` : null,
      inContent: Boolean(hit?.closest("[data-drawer-content]")),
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

async function mouseDrag(page, from, dy, steps = 12) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x, from.y + dy, { steps });
  const mid = await state(page);
  await page.mouse.up();
  await page.waitForTimeout(500);
  return { mid, after: await state(page) };
}

async function touchDrag(page, from, dy, steps = 12, stepMs = 16) {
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
  await client.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await page.waitForTimeout(500);
  return { mid, after: await state(page) };
}

async function touchFlick(page, from, dy) {
  const client = await page.context().newCDPSession(page);
  await client.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x: from.x, y: from.y }],
  });
  for (let i = 1; i <= 4; i++) {
    await client.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [{ x: from.x, y: from.y + (dy * i) / 4 }],
    });
  }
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
const out = { setup: { date: new Date().toISOString() } };

await openSheet(page);
out.openTrace = [];
await page.goto(`${BASE}/base-ui`, { waitUntil: "networkidle" });
await page.locator("[data-open-sheet]").click();
for (let i = 0; i < 20; i++) {
  out.openTrace.push({ t: i * 20, ...(await state(page)) });
  await page.waitForTimeout(20);
}

await openSheet(page);
let g = await grabPoint(page);
out.mouseDragUp220 = await mouseDrag(page, g, -220, 14);

await openSheet(page);
g = await grabPoint(page);
out.touchDragUp220 = await touchDrag(page, g, -220, 14);

await openSheet(page);
g = await grabPoint(page);
out.mouseDragDown240 = await mouseDrag(page, g, 240, 14);

await openSheet(page);
g = await grabPoint(page);
out.touchDragDown240 = await touchDrag(page, g, 240, 14);

await openSheet(page);
g = await grabPoint(page);
out.touchFlickStepped = await touchFlick(page, g, 90);

await page.goto(`${BASE}/base-ui`, { waitUntil: "networkidle" });
await page.locator("[data-open-sheet]").click();
await page.waitForTimeout(80);
out.catch80 = { early: await state(page) };
g = await grabPoint(page);
out.catch80.mouse = await mouseDrag(page, g, 50, 4);

await openSheet(page);
await page.evaluate(() => {
  document.querySelector("[aria-label='Resize sheet']")?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
});
await page.waitForTimeout(500);
await page.evaluate(() => {
  const pane = document.querySelector("[data-drawer-content]");
  if (!pane) return;
  pane.style.overflow = "auto";
  pane.style.maxHeight = "100%";
  for (let i = 0; i < 40; i++) {
    const row = document.createElement("div");
    row.className = "cl";
    row.style.minHeight = "44px";
    row.textContent = `Scroll row ${i + 1}`;
    pane.appendChild(row);
  }
});
out.expanded = await state(page);
const contentPoint = await page.evaluate(() => {
  const pane = document.querySelector("[data-drawer-content]");
  const r = pane.getBoundingClientRect();
  const x = r.left + r.width / 2;
  const y = r.top + 48;
  const hit = document.elementFromPoint(x, y);
  return {
    x,
    y,
    hit: hit ? `${hit.tagName}.${hit.className}` : null,
    inContent: Boolean(hit?.closest("[data-drawer-content]")),
    overflow: pane.scrollHeight - pane.clientHeight,
  };
});
out.contentPoint = contentPoint;
out.mouseContentDragDown = await mouseDrag(page, contentPoint, 120, 10);

await page.evaluate(() => {
  const pane = document.querySelector("[data-drawer-content]");
  if (pane) pane.scrollTop = 0;
});
out.touchContentScrollUp = await touchDrag(page, contentPoint, -160, 12);
out.afterTouchScroll = await state(page);

await page.evaluate(() => {
  const pane = document.querySelector("[data-drawer-content]");
  if (pane) pane.scrollTop = 0;
});
out.touchContentDragDownAtTop = await touchDrag(page, contentPoint, 140, 12);

await browser.close();
mkdirSync(new URL("../results", import.meta.url), { recursive: true });
writeFileSync(new URL("../results/drag-followup.json", import.meta.url), JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
