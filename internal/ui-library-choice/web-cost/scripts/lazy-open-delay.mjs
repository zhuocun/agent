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

async function ready(page) {
  await page.goto(`${BASE}/`, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.getByRole("button", { name: "Chat menu" }).waitFor({ state: "visible", timeout: 30000 });
}

async function openMenu(page) {
  const t0 = Date.now();
  await page.getByRole("button", { name: "Chat menu" }).click();
  await page.getByRole("menu").waitFor({ state: "visible", timeout: 15000 });
  return Date.now() - t0;
}

async function openPalette(page) {
  const t0 = Date.now();
  await page.keyboard.press("Control+k");
  await page.getByRole("dialog").waitFor({ state: "visible", timeout: 15000 });
  return Date.now() - t0;
}

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
const page = await context.newPage();

const coldMenu = [];
const idleMenu = [];
const coldPalette = [];
const idlePalette = [];

for (let i = 0; i < RUNS; i++) {
  await ready(page);
  coldMenu.push(await openMenu(page));
}

for (let i = 0; i < RUNS; i++) {
  await ready(page);
  await page.waitForTimeout(1500);
  idleMenu.push(await openMenu(page));
}

for (let i = 0; i < RUNS; i++) {
  await ready(page);
  coldPalette.push(await openPalette(page));
}

for (let i = 0; i < RUNS; i++) {
  await ready(page);
  await page.waitForTimeout(1500);
  idlePalette.push(await openPalette(page));
}

await browser.close();
const out = {
  coldMenu: stats(coldMenu),
  idleMenu: stats(idleMenu),
  coldPalette: stats(coldPalette),
  idlePalette: stats(idlePalette),
};
mkdirSync(new URL("../results", import.meta.url), { recursive: true });
writeFileSync(new URL("../results/lazy-open-delay.json", import.meta.url), JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
