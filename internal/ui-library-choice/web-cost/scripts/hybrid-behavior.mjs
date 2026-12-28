import { chromium } from "/tmp/ui-library-choice/node_modules/playwright/index.mjs";
import { writeFileSync, mkdirSync } from "node:fs";

const BASE = process.env.BASE ?? "http://127.0.0.1:3461";
const RUNS = 7;

function stats(xs) {
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  const median = s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
  return { n: s.length, min: s[0], median, max: s[s.length - 1], values: s };
}

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
await page.goto(`${BASE}/`, { waitUntil: "domcontentloaded", timeout: 60000 });
await page.getByRole("button", { name: "Chat menu" }).waitFor({ timeout: 30000 });

await page.getByRole("button", { name: "Chat menu" }).click();
await page.getByRole("menu").waitFor({ timeout: 10000 });
const keyboard = await page.evaluate(() => ({
  activeRole: document.activeElement?.getAttribute("role") || document.activeElement?.tagName,
  activeText: document.activeElement?.textContent?.trim(),
}));
await page.keyboard.press("ArrowDown");
const afterArrow = await page.evaluate(() => document.activeElement?.textContent?.trim());
await page.keyboard.press("Escape");
const afterEscape = await page.evaluate(() => ({
  menu: Boolean(document.querySelector("[role=menu]")),
  active: document.activeElement?.getAttribute("aria-label"),
}));

const coldMenu = [];
for (let i = 0; i < RUNS; i++) {
  await page.goto(`${BASE}/`, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.getByRole("button", { name: "Chat menu" }).waitFor({ timeout: 30000 });
  const t0 = Date.now();
  await page.getByRole("button", { name: "Chat menu" }).click();
  await page.getByRole("menu").waitFor({ timeout: 10000 });
  coldMenu.push(Date.now() - t0);
}

await browser.close();

const proto = await chromium.launch();
const p = await proto.newPage({ viewport: { width: 440, height: 920 } });
await p.goto("http://127.0.0.1:3456/native", { waitUntil: "networkidle" });
await p.locator("[data-menu-btn]").click();
await p.waitForTimeout(200);
const nativeKeyboard = await p.evaluate(() => ({
  activeRole: document.activeElement?.getAttribute("role") || document.activeElement?.tagName,
  activeText: document.activeElement?.textContent?.trim(),
}));
await p.keyboard.press("ArrowDown");
const nativeArrow = await p.evaluate(() => document.activeElement?.textContent?.trim());
await p.keyboard.press("Escape");
const row = p.locator("[data-chat]").first();
const rb = await row.boundingBox();
let longPressMenus = null;
if (rb) {
  await p.mouse.move(rb.x + 20, rb.y + 20);
  await p.mouse.down();
  await p.waitForTimeout(650);
  await p.mouse.up();
  await p.waitForTimeout(250);
  longPressMenus = await p.locator("[role=menu]").count();
}
await proto.close();

const out = {
  hybridMenu: { keyboard, afterArrow, afterEscape, coldMenu: stats(coldMenu) },
  nativeSliceFixed: { nativeKeyboard, nativeArrow, longPressMenus },
};
mkdirSync(new URL("../results", import.meta.url), { recursive: true });
writeFileSync(new URL("../results/hybrid-behavior.json", import.meta.url), JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
