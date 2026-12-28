import { chromium } from "/tmp/ui-library-choice/node_modules/playwright/index.mjs";
import { gzipSync } from "node:zlib";
import { writeFileSync, mkdirSync } from "node:fs";

const BASE = process.env.BASE ?? "http://127.0.0.1:3461";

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
  if ((type === "script" || type === "stylesheet") && url.startsWith(BASE)) {
    assets.push({ url, type });
  }
});
await page.goto(`${BASE}/`, { waitUntil: "domcontentloaded", timeout: 60000 });
const seen = new Set();
let js = 0;
let css = 0;
const files = [];
for (const a of assets) {
  if (seen.has(a.url)) continue;
  seen.add(a.url);
  const gzip = await gzipBytes(a.url);
  files.push({ url: a.url.replace(BASE, ""), type: a.type, gzip });
  if (a.type === "script") js += gzip;
  else css += gzip;
}
await browser.close();
const out = { js, css, scripts: files.filter((f) => f.type === "script").length, files };
mkdirSync(new URL("../results", import.meta.url), { recursive: true });
writeFileSync(new URL("../results/first-paint-js.json", import.meta.url), JSON.stringify(out, null, 2));
console.log(JSON.stringify({ js, css, scripts: out.scripts }, null, 2));
