import { chromium } from "/tmp/ui-library-choice/node_modules/playwright/index.mjs";
import { gzipSync } from "node:zlib";
import { writeFileSync, mkdirSync } from "node:fs";

const BASE = process.env.BASE ?? "http://127.0.0.1:3461";
const OUT = process.env.OUT ?? "results/eager-open-delay.json";
const RUNS = 7;

function stats(xs) {
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  const median = s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
  return { n: s.length, min: s[0], median, max: s[s.length - 1], values: s };
}

async function gzipBytes(url) {
  const res = await fetch(url);
  const buf = Buffer.from(await res.arrayBuffer());
  return gzipSync(buf).length;
}

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const assets = [];
page.on("response", (res) => {
  const url = res.url();
  const type = res.request().resourceType();
  if ((type === "script" || type === "stylesheet") && url.startsWith(BASE)) assets.push({ url, type });
});
await page.goto(`${BASE}/`, { waitUntil: "domcontentloaded", timeout: 60000 });
await page.getByRole("button", { name: "Chat menu" }).waitFor({ timeout: 30000 });
let js = 0;
let css = 0;
const seen = new Set();
for (const a of assets) {
  if (seen.has(a.url)) continue;
  seen.add(a.url);
  const n = await gzipBytes(a.url);
  if (a.type === "script") js += n;
  else css += n;
}

async function ready() {
  await page.goto(`${BASE}/`, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.getByRole("button", { name: "Chat menu" }).waitFor({ timeout: 30000 });
}

const menu = [];
const palette = [];
for (let i = 0; i < RUNS; i++) {
  await ready();
  const t0 = Date.now();
  await page.getByRole("button", { name: "Chat menu" }).click();
  await page.getByRole("menu").waitFor({ timeout: 10000 });
  menu.push(Date.now() - t0);
}
for (let i = 0; i < RUNS; i++) {
  await ready();
  const t0 = Date.now();
  await page.keyboard.press("Control+k");
  await page.getByRole("dialog").waitFor({ timeout: 10000 });
  palette.push(Date.now() - t0);
}

await browser.close();
const out = { js, css, menu: stats(menu), palette: stats(palette) };
mkdirSync(new URL("../results", import.meta.url), { recursive: true });
writeFileSync(new URL(`../${OUT}`, import.meta.url), JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
