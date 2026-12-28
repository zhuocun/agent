import { chromium } from "/tmp/ui-library-choice/node_modules/playwright/index.mjs";
import { gzipSync } from "node:zlib";
import { writeFileSync, mkdirSync } from "node:fs";

const BASE = process.env.BASE ?? "http://127.0.0.1:3461";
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
  return { gzip: gzipSync(buf).length, raw: buf.length };
}

async function firstLoad(page) {
  const assets = [];
  const onRes = (res) => {
    const url = res.url();
    const type = res.request().resourceType();
    if ((type === "script" || type === "stylesheet") && url.startsWith(BASE)) {
      assets.push({ url, type });
    }
  };
  page.on("response", onRes);
  await page.goto(`${BASE}/`, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.getByRole("button", { name: "Chat menu" }).waitFor({ state: "visible", timeout: 30000 });
  page.off("response", onRes);
  let js = 0;
  let css = 0;
  const seen = new Set();
  const files = [];
  for (const a of assets) {
    if (seen.has(a.url)) continue;
    seen.add(a.url);
    const n = await gzipBytes(a.url);
    files.push({ url: a.url.replace(BASE, ""), type: a.type, ...n });
    if (a.type === "script") js += n.gzip;
    else css += n.gzip;
  }
  return { js, css, files };
}

async function openDelay(page, label, open, visible) {
  const t0 = Date.now();
  await open();
  await visible();
  return { label, ms: Date.now() - t0 };
}

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
const page = await context.newPage();
const first = await firstLoad(page);

const menuRuns = [];
const settingsRuns = [];
for (let i = 0; i < RUNS; i++) {
  await page.goto(`${BASE}/`, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.getByRole("button", { name: "Chat menu" }).waitFor({ state: "visible", timeout: 30000 });
  await page.waitForTimeout(300);
  menuRuns.push(
    (
      await openDelay(
        page,
        "chat-menu",
        () => page.getByRole("button", { name: "Chat menu" }).click(),
        () => page.getByRole("menu").waitFor({ state: "visible", timeout: 10000 }),
      )
    ).ms,
  );
}

for (let i = 0; i < RUNS; i++) {
  await page.goto(`${BASE}/`, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.getByRole("button", { name: "Chat menu" }).waitFor({ state: "visible", timeout: 30000 });
  await page.waitForTimeout(300);
  await page.keyboard.press("Meta+k").catch(() => {});
  const palette = page.getByRole("dialog");
  const t0 = Date.now();
  await page.keyboard.press("Control+k");
  try {
    await palette.waitFor({ state: "visible", timeout: 10000 });
    settingsRuns.push(Date.now() - t0);
  } catch {
    settingsRuns.push(-1);
  }
}

await browser.close();
const out = {
  base: BASE,
  firstLoad: first,
  menuOpenMs: stats(menuRuns),
  settingsOpenMs: settingsRuns.length ? stats(settingsRuns) : null,
};
mkdirSync(new URL("../results", import.meta.url), { recursive: true });
writeFileSync(new URL("../results/browser-first-load.json", import.meta.url), JSON.stringify(out, null, 2));
console.log(JSON.stringify({ js: first.js, css: first.css, scripts: first.files.filter((f) => f.type === "script").length, menuOpenMs: out.menuOpenMs, settingsOpenMs: out.settingsOpenMs }, null, 2));
