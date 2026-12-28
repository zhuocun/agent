import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire("/agent/repos/agent/web/package.json");
export const playwright = require("playwright");

export const ROOT = dirname(fileURLToPath(import.meta.url));
export const RESULTS = join(ROOT, "results");
export const LOCAL_ORIGIN = process.env.PERF_ORIGIN ?? "http://127.0.0.1:3000";
export const LIVE_ORIGIN =
  process.env.PERF_LIVE_ORIGIN ??
  "https://olune-agent-zhuocuns-projects.vercel.app";
export const SQLITE_PATH =
  process.env.PERF_SQLITE ?? "/tmp/perf-baseline-db/test.sqlite3";
export const DESIGN_HTML =
  process.env.PERF_DESIGN_HTML ??
  "/cursor/stores/bc-01a2ad7e-aad7-7990-8e3b-6d0e1125d2fa/docs/ios-redesign/index.html";

mkdirSync(RESULTS, { recursive: true });

export function writeJson(name, data) {
  const path = join(RESULTS, name);
  writeFileSync(path, JSON.stringify(data, null, 2));
  return path;
}

export function percentile(values, p) {
  const xs = values.filter((v) => Number.isFinite(v)).slice().sort((a, b) => a - b);
  if (xs.length === 0) return null;
  const idx = (xs.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return xs[lo];
  return xs[lo] * (hi - idx) + xs[hi] * (idx - lo);
}

export function summarize(values) {
  const xs = values.filter((v) => Number.isFinite(v));
  if (xs.length === 0) {
    return { n: 0, min: null, median: null, p75: null, max: null, spread: null };
  }
  const min = Math.min(...xs);
  const max = Math.max(...xs);
  return {
    n: xs.length,
    min,
    median: percentile(xs, 0.5),
    p75: percentile(xs, 0.75),
    max,
    spread: max - min,
  };
}

export function round(value, digits = 1) {
  if (!Number.isFinite(value)) return null;
  const f = 10 ** digits;
  return Math.round(value * f) / f;
}

export const SLOW_4G = {
  offline: false,
  downloadThroughput: (1.6 * 1024 * 1024) / 8,
  uploadThroughput: (750 * 1024) / 8,
  latency: 150,
};

export async function applyThrottle(page, profile) {
  if (profile.engine !== "chromium") return;
  const client = await page.context().newCDPSession(page);
  if (profile.cpu && profile.cpu !== 1) {
    await client.send("Emulation.setCPUThrottlingRate", { rate: profile.cpu });
  }
  if (profile.network === "slow4g") {
    await client.send("Network.emulateNetworkConditions", SLOW_4G);
  }
  return client;
}

export function contextOptions(profile) {
  if (profile.form === "mobile") {
    return {
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 3,
      isMobile: profile.engine === "chromium",
      hasTouch: true,
      userAgent:
        profile.engine === "webkit"
          ? "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1"
          : undefined,
    };
  }
  return {
    viewport: { width: 1280, height: 800 },
    deviceScaleFactor: 1,
    isMobile: false,
    hasTouch: false,
  };
}

export async function launchBrowser(engine) {
  if (engine === "webkit") {
    return playwright.webkit.launch({ headless: true });
  }
  return playwright.chromium.launch({
    headless: true,
    args: ["--disable-dev-shm-usage"],
  });
}

export const OBSERVER_SCRIPT = `(() => {
  if (window.__perfInstalled) return;
  window.__perfInstalled = true;
  window.__perf = {
    lcp: null,
    cls: 0,
    clsSession: 0,
    clsSessionStart: 0,
    longTasks: [],
    events: [],
    shifts: [],
  };
  try {
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) {
        window.__perf.lcp = { time: e.startTime, size: e.size, url: e.url || null, tag: e.element ? e.element.tagName : null };
      }
    }).observe({ type: "largest-contentful-paint", buffered: true });
  } catch {}
  try {
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) {
        if (e.hadRecentInput) continue;
        window.__perf.shifts.push({ t: e.startTime, v: e.value });
        if (!window.__perf.clsSessionStart || e.startTime - window.__perf.clsSessionStart > 1000) {
          window.__perf.clsSession = e.value;
          window.__perf.clsSessionStart = e.startTime;
        } else {
          window.__perf.clsSession += e.value;
        }
        if (window.__perf.clsSession > window.__perf.cls) window.__perf.cls = window.__perf.clsSession;
      }
    }).observe({ type: "layout-shift", buffered: true });
  } catch {}
  try {
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) {
        window.__perf.longTasks.push({ start: e.startTime, duration: e.duration });
      }
    }).observe({ type: "longtask", buffered: true });
  } catch {}
  try {
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) {
        window.__perf.events.push({
          name: e.name,
          duration: e.duration,
          start: e.startTime,
          delay: e.processingStart - e.startTime,
        });
      }
    }).observe({ type: "event", buffered: true, durationThreshold: 16 });
  } catch {}
})();`;

export async function waitForComposer(page, timeout = 45000) {
  await page.waitForSelector('[data-testid="composer-textarea"]', {
    state: "visible",
    timeout,
  });
}

export async function collectNav(page) {
  return page.evaluate(() => {
    const nav = performance.getEntriesByType("navigation")[0];
    const paints = Object.fromEntries(
      performance.getEntriesByType("paint").map((p) => [p.name, p.startTime]),
    );
    const resources = performance.getEntriesByType("resource").map((r) => ({
      name: r.name,
      type: r.initiatorType,
      duration: r.duration,
      ttfb: r.responseStart - r.requestStart,
      transfer: r.transferSize,
      encoded: r.encodedBodySize,
      decoded: r.decodedBodySize,
    }));
    const bootstrap = resources.find((r) => r.name.includes("/api/bootstrap"));
    return {
      ttfb: nav ? nav.responseStart : null,
      domContentLoaded: nav ? nav.domContentLoadedEventEnd : null,
      loadEvent: nav ? nav.loadEventEnd : null,
      fp: paints["first-paint"] ?? null,
      fcp: paints["first-contentful-paint"] ?? null,
      lcp: window.__perf?.lcp ?? (() => {
        const entries = performance.getEntriesByType("largest-contentful-paint");
        const last = entries[entries.length - 1];
        return last ? { time: last.startTime, size: last.size, url: last.url || null, tag: last.element ? last.element.tagName : null } : null;
      })(),
      cls: window.__perf?.cls ?? 0,
      longTasks: window.__perf?.longTasks ?? [],
      bootstrap,
      js: resources.filter((r) => r.name.includes("/_next/static/") && r.name.includes(".js")),
      css: resources.filter((r) => r.name.includes(".css")),
      fonts: resources.filter((r) => r.name.includes(".woff")),
    };
  });
}

export function longTaskTotal(tasks) {
  return (tasks ?? []).reduce((sum, t) => sum + (t.duration || 0), 0);
}
