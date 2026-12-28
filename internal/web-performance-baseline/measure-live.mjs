#!/usr/bin/env node
import {
  LIVE_ORIGIN,
  OBSERVER_SCRIPT,
  applyThrottle,
  collectNav,
  contextOptions,
  launchBrowser,
  summarize,
  writeJson,
} from "./lib.mjs";

const RUNS = Number(process.env.PERF_LIVE_RUNS ?? 7);
const PROFILES = [
  { id: "mobile", engine: "chromium", form: "mobile", cpu: 4, network: "slow4g" },
  { id: "desktop", engine: "chromium", form: "desktop", cpu: 1, network: "none" },
];

async function measureProfile(profile) {
  const browser = await launchBrowser(profile.engine);
  const runs = [];
  for (let i = 0; i < RUNS; i += 1) {
    const context = await browser.newContext(contextOptions(profile));
    await context.addInitScript(OBSERVER_SCRIPT);
    const page = await context.newPage();
    await applyThrottle(page, profile);
    const started = Date.now();
    const response = await page.goto(LIVE_ORIGIN + "/", {
      waitUntil: "domcontentloaded",
      timeout: 60000,
    });
    const htmlReady = Date.now() - started;
    let composerReady = null;
    try {
      await page.waitForSelector('[data-testid="composer-textarea"]', {
        state: "visible",
        timeout: 45000,
      });
      composerReady = Date.now() - started;
    } catch {
      composerReady = null;
    }
    await page.waitForTimeout(800);
    const nav = await collectNav(page);
    runs.push({
      status: response?.status() ?? null,
      htmlReady,
      composerReady,
      ttfb: nav.ttfb,
      fcp: nav.fcp,
      lcp: nav.lcp?.time ?? null,
      cls: nav.cls,
      bootstrapMs: nav.bootstrap?.duration ?? null,
      bootstrapTtfb: nav.bootstrap?.ttfb ?? null,
      jsTransfer: nav.js.reduce((n, r) => n + (r.transfer || 0), 0),
      cssTransfer: nav.css.reduce((n, r) => n + (r.transfer || 0), 0),
    });
    await context.close();
  }
  await browser.close();
  return {
    profile,
    runs,
    summary: {
      ttfb: summarize(runs.map((r) => r.ttfb)),
      fcp: summarize(runs.map((r) => r.fcp)),
      lcp: summarize(runs.map((r) => r.lcp)),
      cls: summarize(runs.map((r) => r.cls)),
      composerReady: summarize(runs.map((r) => r.composerReady)),
      bootstrapMs: summarize(runs.map((r) => r.bootstrapMs)),
      bootstrapTtfb: summarize(runs.map((r) => r.bootstrapTtfb)),
    },
  };
}

const out = {
  measuredAt: new Date().toISOString(),
  origin: LIVE_ORIGIN,
  note: "Read-only page loads. No chat messages were sent.",
  profiles: {},
};
for (const profile of PROFILES) {
  console.error(`live ${profile.id}`);
  out.profiles[profile.id] = await measureProfile(profile);
}
const path = writeJson("live.json", out);
console.log(JSON.stringify({ path, mobile: out.profiles.mobile.summary, desktop: out.profiles.desktop.summary }, null, 2));
