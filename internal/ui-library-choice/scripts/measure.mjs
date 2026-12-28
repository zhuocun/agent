import { chromium } from "playwright";
import { gzipSync } from "node:zlib";
import { writeFileSync, mkdirSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const BASE = process.env.BASE ?? "http://127.0.0.1:3456";
const ROUTES = ["baseline", "base-ui", "aria", "native", "radix"];
const RUNS = 7;
const ROOT = new URL("..", import.meta.url).pathname;

function stats(xs) {
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  const median = s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
  return { n: s.length, min: s[0], median, max: s[s.length - 1], spread: s[s.length - 1] - s[0], values: s };
}

function gzipFile(rel) {
  const p = join(ROOT, ".next", rel.replace(/^\/_next\//, ""));
  if (!existsSync(p)) return null;
  return gzipSync(readFileSync(p)).length;
}

async function gzipBytes(url) {
  const res = await fetch(url);
  const buf = Buffer.from(await res.arrayBuffer());
  return gzipSync(buf).length;
}

async function firstLoad(page, route) {
  const assets = [];
  const onRes = (res) => {
    const url = res.url();
    const type = res.request().resourceType();
    if ((type === "script" || type === "stylesheet") && url.startsWith(BASE)) {
      assets.push({ url, type });
    }
  };
  page.on("response", onRes);
  await page.goto(`${BASE}/${route}`, { waitUntil: "networkidle" });
  page.off("response", onRes);
  let js = 0;
  let css = 0;
  const seen = new Set();
  const files = [];
  for (const a of assets) {
    if (seen.has(a.url)) continue;
    seen.add(a.url);
    const n = await gzipBytes(a.url);
    files.push({ url: a.url.replace(BASE, ""), type: a.type, gzip: n });
    if (a.type === "script") js += n;
    else css += n;
  }
  return { js, css, files };
}

function manifestGzip(route) {
  const manifestPath = join(ROOT, ".next/app-build-manifest.json");
  if (!existsSync(manifestPath)) return null;
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  const key = `/${route}/page`;
  const files = manifest.pages?.[key] ?? [];
  let js = 0;
  let css = 0;
  const listed = [];
  for (const f of files) {
    const n = gzipFile(`/_next/${f}`);
    if (n == null) continue;
    listed.push({ file: f, gzip: n });
    if (f.endsWith(".css")) css += n;
    else js += n;
  }
  return { js, css, files: listed };
}

async function hydrate(page, route) {
  const t0 = Date.now();
  await page.goto(`${BASE}/${route}`, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => window.__hydratedAt, null, { timeout: 10000 });
  const hydrated = await page.evaluate(() => window.__hydratedAt);
  const nav = await page.evaluate(() => performance.getEntriesByType("navigation")[0]?.domContentLoadedEventEnd ?? 0);
  return { wallMs: Date.now() - t0, hydratedAt: hydrated, dcl: nav };
}

async function interact(browser, route) {
  const samples = { menu: [], sheet: [], segment: [] };
  for (let i = 0; i < RUNS; i++) {
    const page = await browser.newPage({ viewport: { width: 402, height: 874 } });
    const client = await page.context().newCDPSession(page);
    await page.goto(`${BASE}/${route}`, { waitUntil: "networkidle" });
    await client.send("Emulation.setCPUThrottlingRate", { rate: 4 });

    let t0 = Date.now();
    await page.locator("[data-menu-btn]").click({ timeout: 5000 });
    await page.locator("[data-grow-menu], [role=menu]").first().waitFor({ timeout: 4000 });
    samples.menu.push(Date.now() - t0);
    await page.keyboard.press("Escape");
    await page.waitForTimeout(150);

    t0 = Date.now();
    await page.locator("[data-open-sheet]").click({ timeout: 5000 });
    await page.locator("[data-sheet], [role=dialog]").first().waitFor({ timeout: 4000 });
    samples.sheet.push(Date.now() - t0);
    await page.keyboard.press("Escape");
    await page.waitForTimeout(150);

    t0 = Date.now();
    await page.locator(".seg [role=radio], .seg button").nth(1).click({ timeout: 5000 });
    await page.waitForFunction(() => {
      const radios = [...document.querySelectorAll(".seg [role=radio], .seg button")];
      return radios.some((r) => r.getAttribute("aria-checked") === "true" && /Pro/.test(r.textContent || ""));
    }, null, { timeout: 4000 }).catch(() => {});
    samples.segment.push(Date.now() - t0);
    await page.close();
  }
  return {
    menu: stats(samples.menu),
    sheet: stats(samples.sheet),
    segment: stats(samples.segment),
  };
}

async function streamRenders(page, route) {
  await page.goto(`${BASE}/${route}`, { waitUntil: "networkidle" });
  const before = await page.evaluate(() => ({
    chrome: window.__slice?.renders?.() ?? null,
    stream: window.__slice?.streamRenders?.() ?? null,
  }));
  await page.evaluate(() => window.__slice?.startStream?.());
  await page.waitForTimeout(1800);
  const after = await page.evaluate(() => ({
    chrome: window.__slice?.renders?.() ?? null,
    stream: window.__slice?.streamRenders?.() ?? null,
    textLen: document.querySelector("[data-stream]")?.textContent?.length ?? 0,
  }));
  return { before, after };
}

const browser = await chromium.launch();
const out = {
  setup: {
    base: BASE,
    runs: RUNS,
    cpu: "4x during interaction, Chromium CDP",
    browser: "Playwright Chromium",
    viewport: "402x874",
    date: new Date().toISOString(),
  },
  routes: {},
};

for (const route of ROUTES) {
  const loads = [];
  const hydrations = [];
  for (let i = 0; i < RUNS; i++) {
    const page = await browser.newPage({ viewport: { width: 402, height: 874 } });
    loads.push(await firstLoad(page, route));
    await page.close();
    const page2 = await browser.newPage({ viewport: { width: 402, height: 874 } });
    hydrations.push(await hydrate(page2, route));
    await page2.close();
  }
  const page = await browser.newPage({ viewport: { width: 402, height: 874 } });
  const interaction = route === "baseline" ? null : await interact(browser, route);
  const stream = route === "baseline" ? null : await streamRenders(page, route);
  await page.close();
  out.routes[route] = {
    firstLoadJsGzip: stats(loads.map((x) => x.js)),
    firstLoadCssGzip: stats(loads.map((x) => x.css)),
    hydrationWallMs: stats(hydrations.map((x) => x.wallMs)),
    hydrationHydratedAt: stats(hydrations.map((x) => x.hydratedAt)),
    interaction,
    stream,
    files: loads[0]?.files ?? [],
    manifest: manifestGzip(route),
  };
}

await browser.close();

const baselineJs = out.routes.baseline.firstLoadJsGzip.median;
const baselineCss = out.routes.baseline.firstLoadCssGzip.median;
for (const route of ROUTES) {
  out.routes[route].addedJsGzipMedian = out.routes[route].firstLoadJsGzip.median - baselineJs;
  out.routes[route].addedCssGzipMedian = out.routes[route].firstLoadCssGzip.median - baselineCss;
}

mkdirSync(new URL("../results", import.meta.url), { recursive: true });
writeFileSync(new URL("../results/measure.json", import.meta.url), JSON.stringify(out, null, 2));
console.log(JSON.stringify({
  setup: out.setup,
  summary: Object.fromEntries(Object.entries(out.routes).map(([k, v]) => [k, {
    js: v.firstLoadJsGzip,
    css: v.firstLoadCssGzip,
    addedJs: v.addedJsGzipMedian,
    addedCss: v.addedCssGzipMedian,
    hydrate: v.hydrationWallMs,
    interaction: v.interaction,
    stream: v.stream,
  }])),
}, null, 2));
