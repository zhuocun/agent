import { chromium } from "playwright";
import { writeFileSync, mkdirSync } from "node:fs";

const BASE = process.env.BASE ?? "http://127.0.0.1:3456";

async function state(page) {
  return page.evaluate(() => {
    const el = document.querySelector("[data-sheet], dialog[open]");
    if (!el) return { open: false };
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    const pane = document.querySelector("[data-drawer-content], .pane");
    return {
      open: true,
      top: Math.round(r.top),
      transform: cs.transform,
      swipe: cs.getPropertyValue("--drawer-swipe-movement-y").trim(),
      paneScroll: pane ? Math.round(pane.scrollTop) : null,
      paneOverflow: pane ? pane.scrollHeight - pane.clientHeight : null,
    };
  });
}

async function openSheet(page, route) {
  await page.goto(`${BASE}/${route}`, { waitUntil: "networkidle" });
  await page.locator("[data-open-sheet]").click();
  await page.locator("[data-sheet], dialog[open]").first().waitFor({ state: "visible" });
  await page.waitForTimeout(700);
}

async function grabPoint(page) {
  const box = await page.locator("[data-sheet], dialog[open]").first().boundingBox();
  return { x: box.x + box.width / 2, y: box.y + 18 };
}

async function panePoint(page) {
  return page.evaluate(() => {
    const pane = document.querySelector("[data-drawer-content], .pane");
    const r = pane.getBoundingClientRect();
    const x = r.left + r.width / 2;
    const y = r.top + Math.min(120, r.height / 2);
    const hit = document.elementFromPoint(x, y);
    return {
      x,
      y,
      hit: hit ? `${hit.tagName}.${String(hit.className).slice(0, 40)}` : null,
      inContent: Boolean(hit?.closest("[data-drawer-content], .pane")),
    };
  });
}

async function mouseDrag(page, from, dy, { steps = 12, stepMs = 0 } = {}) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  for (let i = 1; i <= steps; i++) {
    await page.mouse.move(from.x, from.y + (dy * i) / steps);
    if (stepMs) await page.waitForTimeout(stepMs);
  }
  const mid = await state(page);
  await page.mouse.up();
  await page.waitForTimeout(500);
  return { mid, after: await state(page) };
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
  const mid = await state(page);
  await client.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await page.waitForTimeout(500);
  return { mid, after: await state(page) };
}

async function fillPane(page) {
  await page.evaluate(() => {
    const pane = document.querySelector("[data-drawer-content], .pane");
    if (!pane) return;
    for (let i = 0; i < 40; i++) {
      const row = document.createElement("div");
      row.className = "cl";
      row.style.minHeight = "44px";
      row.textContent = `Scroll row ${i + 1}`;
      pane.appendChild(row);
    }
  });
}

const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width: 440, height: 920 },
  hasTouch: true,
});
const page = await context.newPage();
const out = { setup: { date: new Date().toISOString() } };

await page.goto(`${BASE}/base-ui`, { waitUntil: "networkidle" });
await page.locator("[data-open-sheet]").click();
out.openFrames = [];
for (let i = 0; i < 12; i++) {
  out.openFrames.push({ t: i * 16, ...(await state(page)) });
  await page.waitForTimeout(16);
}

await openSheet(page, "base-ui");
let g = await grabPoint(page);
out.baseUi = {};
out.baseUi.mouseSlow160 = await mouseDrag(page, g, 160, { steps: 16, stepMs: 16 });

await openSheet(page, "base-ui");
g = await grabPoint(page);
out.baseUi.touchSlow160 = await touchDrag(page, g, 160, { steps: 16, stepMs: 16 });

await openSheet(page, "base-ui");
g = await grabPoint(page);
out.baseUi.mouseFast240 = await mouseDrag(page, g, 240, { steps: 4, stepMs: 0 });

await openSheet(page, "base-ui");
g = await grabPoint(page);
out.baseUi.touchFast240 = await touchDrag(page, g, 240, { steps: 4, stepMs: 0 });

await openSheet(page, "base-ui");
g = await grabPoint(page);
out.baseUi.touchSlow240 = await touchDrag(page, g, 240, { steps: 16, stepMs: 16 });

await openSheet(page, "base-ui");
await page.evaluate(() => {
  document.querySelector("[aria-label='Resize sheet']")?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
});
await page.waitForTimeout(400);
await fillPane(page);
out.baseUi.expanded = await state(page);
let p = await panePoint(page);
out.baseUi.panePoint = p;
out.baseUi.mousePaneDragDown = await mouseDrag(page, p, 120, { steps: 10, stepMs: 8 });
await page.evaluate(() => {
  const pane = document.querySelector("[data-drawer-content]");
  if (pane) pane.scrollTop = 0;
});
out.baseUi.touchPaneScrollUp = await touchDrag(page, p, -180, { steps: 12, stepMs: 16 });
await page.evaluate(() => {
  const pane = document.querySelector("[data-drawer-content]");
  if (pane) pane.scrollTop = 80;
});
out.baseUi.beforeScrolledDown = await state(page);
out.baseUi.touchPaneDragDownWhileScrolled = await touchDrag(page, p, 120, { steps: 12, stepMs: 16 });
await page.evaluate(() => {
  const pane = document.querySelector("[data-drawer-content]");
  if (pane) pane.scrollTop = 0;
});
out.baseUi.touchPaneDragDownAtTop = await touchDrag(page, p, 140, { steps: 12, stepMs: 16 });

await openSheet(page, "native");
g = await grabPoint(page);
out.native = {};
out.native.rest = await state(page);
out.native.mouseSlow160 = await mouseDrag(page, g, 160, { steps: 16, stepMs: 16 });
await openSheet(page, "native");
g = await grabPoint(page);
out.native.touchSlow160 = await touchDrag(page, g, 160, { steps: 16, stepMs: 16 });
await openSheet(page, "native");
g = await grabPoint(page);
out.native.mouseDragUp220 = await mouseDrag(page, g, -220, { steps: 14, stepMs: 8 });
await openSheet(page, "native");
g = await grabPoint(page);
out.native.touchFlick = await touchDrag(page, g, 90, { steps: 3, stepMs: 0 });
await openSheet(page, "native");
await page.locator("[aria-label='Expand sheet']").click({ force: true }).catch(() => {});
await page.waitForTimeout(400);
await fillPane(page);
p = await panePoint(page);
out.native.panePoint = p;
out.native.touchPaneScrollUp = await touchDrag(page, p, -180, { steps: 12, stepMs: 16 });

await browser.close();
mkdirSync(new URL("../results", import.meta.url), { recursive: true });
writeFileSync(new URL("../results/drag-final.json", import.meta.url), JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
