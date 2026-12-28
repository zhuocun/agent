#!/usr/bin/env node
import { pathToFileURL } from "node:url";
import {
  DESIGN_HTML,
  LOCAL_ORIGIN,
  OBSERVER_SCRIPT,
  applyThrottle,
  contextOptions,
  launchBrowser,
  longTaskTotal,
  summarize,
  waitForComposer,
  writeJson,
} from "./lib.mjs";

const RUNS = Number(process.env.PERF_GLASS_RUNS ?? 5);

async function framesDuring(page, action) {
  await page.evaluate(() => {
    window.__perf.longTasks = [];
    window.__frames = { deltas: [], last: performance.now() };
    const tick = (now) => {
      window.__frames.deltas.push(now - window.__frames.last);
      window.__frames.last = now;
      window.__frames.raf = requestAnimationFrame(tick);
    };
    window.__frames.raf = requestAnimationFrame(tick);
  });
  const t0 = Date.now();
  await action();
  const elapsed = Date.now() - t0;
  const stats = await page.evaluate(() => {
    cancelAnimationFrame(window.__frames.raf);
    const frames = window.__frames.deltas.filter((d) => d > 0 && d < 250);
    const sorted = frames.slice().sort((a, b) => a - b);
    return {
      frames: frames.length,
      p95: sorted.length ? sorted[Math.floor(sorted.length * 0.95)] : null,
      max: frames.length ? Math.max(...frames) : null,
      longTasks: window.__perf.longTasks,
    };
  });
  return {
    elapsed,
    p95FrameMs: stats.p95,
    maxFrameMs: stats.max,
    longTaskMs: longTaskTotal(stats.longTasks),
    longTaskMax: stats.longTasks.reduce((m, t) => Math.max(m, t.duration), 0),
    longTaskCount: stats.longTasks.length,
  };
}

async function disableBlur(page) {
  await page.addStyleTag({
    content: `*, *::before, *::after { backdrop-filter: none !important; -webkit-backdrop-filter: none !important; }`,
  });
}

async function forceNolens(page) {
  await page.evaluate(() => {
    document.getElementById("phone")?.classList.add("nolens");
    document.querySelectorAll(".lg").forEach((el) => el.classList.remove("lens", "warm"));
  });
}

async function measurePrototype(engine, variant) {
  const browser = await launchBrowser(engine);
  const runs = { scroll: [], stream: [] };
  for (let i = 0; i < RUNS; i += 1) {
    const context = await browser.newContext(
      contextOptions({ engine, form: "mobile" }),
    );
    await context.addInitScript(OBSERVER_SCRIPT);
    const page = await context.newPage();
    if (engine === "chromium") {
      await applyThrottle(page, { engine, cpu: 4, network: "none" });
    }
    await page.goto(pathToFileURL(DESIGN_HTML).href, { waitUntil: "domcontentloaded" });
    await page.waitForSelector("#phone");
    await page.evaluate(() => {
      const framed = document.querySelector(".framed");
      if (framed) framed.classList.remove("framed");
    });
    if (variant === "nolens") await forceNolens(page);
    if (variant === "noblur") await disableBlur(page);
    await page.evaluate(() => scene("long"));
    await page.waitForTimeout(400);
    if (variant === "nolens") await forceNolens(page);
    runs.scroll.push(
      await framesDuring(page, async () => {
        await page.locator("#v1 .scroll, .scroll").first().evaluate(async (el) => {
          const max = el.scrollHeight - el.clientHeight;
          for (let s = 0; s <= 20; s += 1) {
            el.scrollTop = (max * s) / 20;
            await new Promise((r) => requestAnimationFrame(() => r()));
          }
        });
      }),
    );
    await page.evaluate(() => scene("streaming"));
    await page.waitForTimeout(200);
    if (variant === "nolens") await forceNolens(page);
    runs.stream.push(
      await framesDuring(page, async () => {
        await page.waitForTimeout(1800);
      }),
    );
    await context.close();
  }
  await browser.close();
  return {
    engine,
    variant,
    scroll: {
      raw: runs.scroll,
      p95FrameMs: summarize(runs.scroll.map((r) => r.p95FrameMs)),
      longTaskMs: summarize(runs.scroll.map((r) => r.longTaskMs)),
      elapsed: summarize(runs.scroll.map((r) => r.elapsed)),
    },
    stream: {
      raw: runs.stream,
      p95FrameMs: summarize(runs.stream.map((r) => r.p95FrameMs)),
      longTaskMs: summarize(runs.stream.map((r) => r.longTaskMs)),
    },
  };
}

async function measureCurrentApp(engine, variant) {
  const browser = await launchBrowser(engine);
  const runs = [];
  for (let i = 0; i < RUNS; i += 1) {
    const context = await browser.newContext(
      contextOptions({ engine, form: "mobile" }),
    );
    await context.addInitScript(OBSERVER_SCRIPT);
    const page = await context.newPage();
    if (engine === "chromium") {
      await applyThrottle(page, { engine, cpu: 4, network: "none" });
    }
    await page.goto(LOCAL_ORIGIN + "/", { waitUntil: "domcontentloaded", timeout: 60000 });
    await waitForComposer(page, 60000);
    if (variant === "noblur") await disableBlur(page);
    const box = page.getByTestId("composer-textarea");
    await box.fill("SLOW: glass cost");
    await page.getByTestId("composer-send").click();
    runs.push(
      await framesDuring(page, async () => {
        await page.getByText("part 20").waitFor({ timeout: 30000 });
        await page.locator(".chat-scroll").evaluate(async (el) => {
          const max = Math.max(0, el.scrollHeight - el.clientHeight);
          for (let s = 0; s <= 12; s += 1) {
            el.scrollTop = (max * s) / 12;
            await new Promise((r) => requestAnimationFrame(() => r()));
          }
        });
      }),
    );
    await context.close();
  }
  await browser.close();
  return {
    engine,
    variant,
    raw: runs,
    p95FrameMs: summarize(runs.map((r) => r.p95FrameMs)),
    longTaskMs: summarize(runs.map((r) => r.longTaskMs)),
    elapsed: summarize(runs.map((r) => r.elapsed)),
  };
}

const out = {
  measuredAt: new Date().toISOString(),
  note: "Playwright WebKit on Linux is not iPhone Safari. CPU 4x is Chromium-only.",
  prototype: [],
  currentApp: [],
};

for (const engine of ["chromium", "webkit"]) {
  const variants = engine === "chromium" ? ["lens", "nolens", "noblur"] : ["default", "noblur"];
  for (const variant of variants) {
    console.error(`glass prototype ${engine} ${variant}`);
    out.prototype.push(await measurePrototype(engine, variant));
  }
  for (const variant of ["glass", "noblur"]) {
    console.error(`glass current ${engine} ${variant}`);
    out.currentApp.push(await measureCurrentApp(engine, variant));
  }
}

const path = writeJson("glass.json", out);
console.log(JSON.stringify({ path, prototype: out.prototype.map((p) => ({ engine: p.engine, variant: p.variant, scrollP95: p.scroll.p95FrameMs.median, streamP95: p.stream.p95FrameMs.median })) }, null, 2));
