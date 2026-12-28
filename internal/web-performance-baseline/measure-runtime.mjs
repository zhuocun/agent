#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import {
  LOCAL_ORIGIN,
  OBSERVER_SCRIPT,
  RESULTS,
  SQLITE_PATH,
  applyThrottle,
  collectNav,
  contextOptions,
  launchBrowser,
  longTaskTotal,
  round,
  summarize,
  waitForComposer,
  writeJson,
} from "./lib.mjs";

const LOAD_RUNS = Number(process.env.PERF_LOAD_RUNS ?? 7);
const INTERACT_RUNS = Number(process.env.PERF_INTERACT_RUNS ?? 5);
const STREAM_RUNS = Number(process.env.PERF_STREAM_RUNS ?? 5);
const SCROLL_RUNS = Number(process.env.PERF_SCROLL_RUNS ?? 5);

const PROFILES = [
  { id: "mobile", engine: "chromium", form: "mobile", cpu: 4, network: "slow4g" },
  { id: "desktop", engine: "chromium", form: "desktop", cpu: 1, network: "none" },
];

function seedLongChat(conversationId, title) {
  const result = spawnSync(
    "python3",
    [join(RESULTS, "..", "seed-long-chat.py"), SQLITE_PATH, conversationId, title],
    { encoding: "utf8" },
  );
  if (result.status !== 0) {
    throw new Error(`seed failed: ${result.stderr || result.stdout}`);
  }
  return JSON.parse(result.stdout);
}

async function newPage(browser, profile) {
  const context = await browser.newContext(contextOptions(profile));
  await context.addInitScript(OBSERVER_SCRIPT);
  const page = await context.newPage();
  await applyThrottle(page, profile);
  return { context, page };
}

async function createConversation(page, title) {
  return page.evaluate(async (chatTitle) => {
    const created = await fetch("/api/conversations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ selectedTierId: "auto" }),
    }).then((r) => r.json());
    if (chatTitle) {
      await fetch(`/api/conversations/${created.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ title: chatTitle }),
      });
    }
    return created.id;
  }, title);
}

async function openSettings(page, profile) {
  if (profile.form === "mobile") {
    const sidebar = page.locator('button[aria-label="Open sidebar"]:visible').first();
    if (await sidebar.count()) await sidebar.click();
  }
  await page.getByRole("button", { name: /Account menu/ }).click();
  const t0 = Date.now();
  await page.getByRole("menuitem", { name: "Settings" }).click();
  await page.getByRole("dialog", { name: /Settings/ }).waitFor({ timeout: 10000 });
  return Date.now() - t0;
}

async function closeDialog(page) {
  await page.keyboard.press("Escape");
  await page.waitForTimeout(150);
}

async function dismissOverlays(page) {
  for (let i = 0; i < 5; i += 1) {
    const portals = await page.locator("[data-base-ui-portal]").count();
    const dialogs = await page.getByRole("dialog").count();
    if (portals === 0 && dialogs === 0) return;
    await page.keyboard.press("Escape");
    await page.waitForTimeout(150);
  }
}

async function closeMobileSidebar(page, profile) {
  if (profile.form !== "mobile") return;
  const chatMenu = page.getByRole("button", { name: "Chat menu" });
  for (let i = 0; i < 4; i += 1) {
    try {
      await chatMenu.click({ trial: true, timeout: 400 });
      return;
    } catch {
      await page.keyboard.press("Escape");
      await page.waitForTimeout(150);
    }
  }
}

async function measureLoad(browser, profile) {
  const runs = [];
  for (let i = 0; i < LOAD_RUNS; i += 1) {
    const { context, page } = await newPage(browser, profile);
    const started = Date.now();
    await page.goto(LOCAL_ORIGIN + "/", { waitUntil: "domcontentloaded", timeout: 60000 });
    const htmlReady = Date.now() - started;
    await waitForComposer(page, 60000);
    const composerReady = Date.now() - started;
    await page.waitForTimeout(800);
    const nav = await collectNav(page);
    const hydration = await page.evaluate(() => {
      const composer = document.querySelector('[data-testid="composer-textarea"]');
      return {
        composer: Boolean(composer),
        welcome: Boolean(document.body.innerText.includes("Olune") || document.querySelector("textarea")),
      };
    });
    runs.push({
      htmlReady,
      composerReady,
      hydrationProxyMs: composerReady,
      ttfb: nav.ttfb,
      fcp: nav.fcp,
      lcp: nav.lcp?.time ?? null,
      lcpTag: nav.lcp?.tag ?? null,
      cls: nav.cls,
      bootstrapMs: nav.bootstrap?.duration ?? null,
      bootstrapTtfb: nav.bootstrap?.ttfb ?? null,
      longTaskMs: longTaskTotal(nav.longTasks),
      longTaskCount: nav.longTasks.length,
      jsTransfer: nav.js.reduce((n, r) => n + (r.transfer || 0), 0),
      cssTransfer: nav.css.reduce((n, r) => n + (r.transfer || 0), 0),
      fontCount: nav.fonts.length,
      fonts: nav.fonts.map((f) => f.name.split("/").pop()),
      hydration,
    });
    await context.close();
  }
  return runs;
}

async function measureInteractions(browser, profile) {
  const { context, page } = await newPage(browser, profile);
  await page.goto(LOCAL_ORIGIN + "/", { waitUntil: "domcontentloaded", timeout: 60000 });
  await waitForComposer(page, 60000);

  const shortA = await createConversation(page, "Perf chat A");
  const shortB = await createConversation(page, "Perf chat B");
  await page.reload({ waitUntil: "domcontentloaded" });
  await waitForComposer(page, 60000);

  const settings = [];
  const menus = [];
  const picker = [];
  const switches = [];
  const typing = [];

  for (let i = 0; i < INTERACT_RUNS; i += 1) {
    settings.push(await openSettings(page, profile));
    await closeDialog(page);
    await dismissOverlays(page);
    await closeMobileSidebar(page, profile);

    const menuStart = Date.now();
    await page.getByRole("button", { name: "Chat menu" }).click();
    await page.getByRole("menu").waitFor({ timeout: 10000 });
    menus.push(Date.now() - menuStart);
    await dismissOverlays(page);

    const pickerStart = Date.now();
    await page.locator('[data-testid="model-mode-trigger"]:visible').click();
    await page.getByText("Routes each message").waitFor({ timeout: 10000 });
    picker.push(Date.now() - pickerStart);
    await dismissOverlays(page);
    await page.getByText("Routes each message").waitFor({ state: "hidden", timeout: 5000 }).catch(() => {});

    if (profile.form === "mobile") {
      const sidebar = page.locator('button[aria-label="Open sidebar"]:visible').first();
      if (await sidebar.count()) await sidebar.click();
      await page.waitForTimeout(350);
    }
    const target = i % 2 === 0 ? "Perf chat A" : "Perf chat B";
    const switchLink = page
      .locator('[data-testid="sidebar-conversation-link"]')
      .filter({ hasText: target })
      .locator("visible=true")
      .first();
    await switchLink.waitFor({ state: "visible", timeout: 10000 });
    const switchStart = Date.now();
    await switchLink.click();
    await page.waitForTimeout(50);
    switches.push(Date.now() - switchStart);
    await closeMobileSidebar(page, profile);

    const box = page.getByTestId("composer-textarea");
    await box.click();
    await box.fill("");
    const typeStart = Date.now();
    await box.type("hello latency", { delay: 0 });
    typing.push(Date.now() - typeStart);
    const eventDurations = await page.evaluate(() =>
      (window.__perf?.events ?? []).map((e) => e.duration),
    );
    typing[typing.length - 1] = {
      wallMs: typing[typing.length - 1],
      maxEventMs: eventDurations.length ? Math.max(...eventDurations) : null,
    };
  }

  await context.close();
  return {
    conversations: [shortA, shortB],
    settings,
    menus,
    picker,
    switches,
    typing,
  };
}

async function measureStreaming(browser, profile) {
  const runs = [];
  for (let i = 0; i < STREAM_RUNS; i += 1) {
    const { context, page } = await newPage(browser, profile);
    await page.goto(LOCAL_ORIGIN + "/", { waitUntil: "domcontentloaded", timeout: 60000 });
    await waitForComposer(page, 60000);
    await page.evaluate(() => {
      window.__stream = { mutations: 0, frames: 0, mdMutations: 0 };
      const root = document.body;
      const mo = new MutationObserver((records) => {
        window.__stream.mutations += records.length;
        for (const rec of records) {
          const node = rec.target;
          if (node && node.closest && node.closest(".chat-md")) window.__stream.mdMutations += 1;
        }
      });
      mo.observe(root, { subtree: true, childList: true, characterData: true });
      const tick = () => {
        window.__stream.frames += 1;
        window.__stream.raf = requestAnimationFrame(tick);
      };
      window.__stream.raf = requestAnimationFrame(tick);
      window.__perf.longTasks = [];
    });
    const box = page.getByTestId("composer-textarea");
    await box.fill("SLOW: measure streaming re-renders");
    const t0 = Date.now();
    await page.getByTestId("composer-send").click();
    await page.getByText("part 0").waitFor({ timeout: 30000 });
    const firstToken = Date.now() - t0;
    await box.click();
    const typeDuring = Date.now();
    await box.type("xyz", { delay: 20 });
    const typeDuringMs = Date.now() - typeDuring;
    await page.getByText("part 39").waitFor({ timeout: 30000 });
    const doneMs = Date.now() - t0;
    const stats = await page.evaluate(() => {
      cancelAnimationFrame(window.__stream.raf);
      return {
        mutations: window.__stream.mutations,
        mdMutations: window.__stream.mdMutations,
        frames: window.__stream.frames,
        longTasks: window.__perf.longTasks,
        cls: window.__perf.cls,
      };
    });
    runs.push({
      firstToken,
      doneMs,
      typeDuringMs,
      mutations: stats.mutations,
      mdMutations: stats.mdMutations,
      frames: stats.frames,
      mutationsPerFrame: stats.frames ? stats.mutations / stats.frames : null,
      longTaskMs: longTaskTotal(stats.longTasks),
      longTaskCount: stats.longTasks.length,
      longTaskMax: stats.longTasks.reduce((m, t) => Math.max(m, t.duration), 0),
      cls: stats.cls,
    });
    await context.close();
  }
  return runs;
}

async function measureScroll(browser, profile) {
  const { context, page } = await newPage(browser, profile);
  await page.goto(LOCAL_ORIGIN + "/", { waitUntil: "domcontentloaded", timeout: 60000 });
  await waitForComposer(page, 60000);
  const conversationId = await createConversation(page, "Perf long chat");
  const seeded = seedLongChat(conversationId, "Perf long chat");
  await page.reload({ waitUntil: "domcontentloaded" });
  await waitForComposer(page, 60000);
  if (profile.form === "mobile") {
    const sidebar = page.locator('button[aria-label="Open sidebar"]:visible').first();
    if (await sidebar.count()) await sidebar.click();
    await page.waitForTimeout(350);
  }
  const longChatLink = page
    .locator('[data-testid="sidebar-conversation-link"]')
    .filter({ hasText: "Perf long chat" })
    .locator("visible=true")
    .first();
  await longChatLink.waitFor({ state: "visible", timeout: 10000 });
  const openStart = Date.now();
  await longChatLink.click();
  await page.getByText("Question 100:").waitFor({ timeout: 30000 });
  const openMs = Date.now() - openStart;
  const initialRows = await page.locator('[data-testid="message-list-row"]').count();
  const hasTable = await page.locator("table").count();
  const hasCode = await page.locator("pre, [data-streamdown='code-block']").count();

  const runs = [];
  for (let i = 0; i < SCROLL_RUNS; i += 1) {
    await page.evaluate(() => {
      window.__perf.longTasks = [];
      window.__scroll = { frames: [], last: performance.now() };
      const tick = (now) => {
        window.__scroll.frames.push(now - window.__scroll.last);
        window.__scroll.last = now;
        window.__scroll.raf = requestAnimationFrame(tick);
      };
      window.__scroll.raf = requestAnimationFrame(tick);
    });
    const scroller = page.locator(".chat-scroll");
    await scroller.evaluate((el) => {
      el.scrollTop = 0;
    });
    const t0 = Date.now();
    await scroller.evaluate(async (el) => {
      const max = el.scrollHeight - el.clientHeight;
      const steps = 24;
      for (let s = 1; s <= steps; s += 1) {
        el.scrollTop = (max * s) / steps;
        await new Promise((r) => requestAnimationFrame(() => r()));
      }
    });
    const scrollMs = Date.now() - t0;
    const stats = await page.evaluate(() => {
      cancelAnimationFrame(window.__scroll.raf);
      const frames = window.__scroll.frames.filter((d) => d > 0 && d < 250);
      const sorted = frames.slice().sort((a, b) => a - b);
      const p95 = sorted.length ? sorted[Math.floor(sorted.length * 0.95)] : null;
      return {
        frames: frames.length,
        p95FrameMs: p95,
        maxFrameMs: frames.length ? Math.max(...frames) : null,
        longTasks: window.__perf.longTasks,
        rows: document.querySelectorAll('[data-testid="message-list-row"]').length,
      };
    });
    runs.push({
      scrollMs,
      rows: stats.rows,
      p95FrameMs: stats.p95FrameMs,
      maxFrameMs: stats.maxFrameMs,
      longTaskMs: longTaskTotal(stats.longTasks),
      longTaskCount: stats.longTasks.length,
      longTaskMax: stats.longTasks.reduce((m, t) => Math.max(m, t.duration), 0),
    });
  }
  await context.close();
  return { conversationId, seeded, openMs, initialRows, hasTable, hasCode, runs };
}

function summarizeLoad(runs) {
  return {
    ttfb: summarize(runs.map((r) => r.ttfb)),
    fcp: summarize(runs.map((r) => r.fcp)),
    lcp: summarize(runs.map((r) => r.lcp)),
    cls: summarize(runs.map((r) => r.cls)),
    composerReady: summarize(runs.map((r) => r.composerReady)),
    hydrationProxyMs: summarize(runs.map((r) => r.hydrationProxyMs)),
    bootstrapMs: summarize(runs.map((r) => r.bootstrapMs)),
    longTaskMs: summarize(runs.map((r) => r.longTaskMs)),
  };
}

const out = { measuredAt: new Date().toISOString(), origin: LOCAL_ORIGIN, profiles: {} };

for (const profile of PROFILES) {
  console.error(`runtime ${profile.id}`);
  const browser = await launchBrowser(profile.engine);
  const load = await measureLoad(browser, profile);
  const interactions = await measureInteractions(browser, profile);
  const streaming = await measureStreaming(browser, profile);
  const scroll = await measureScroll(browser, profile);
  await browser.close();
  out.profiles[profile.id] = {
    profile,
    load,
    loadSummary: summarizeLoad(load),
    interactions: {
      raw: interactions,
      settings: summarize(interactions.settings),
      menus: summarize(interactions.menus),
      picker: summarize(interactions.picker),
      switches: summarize(interactions.switches),
      typingWall: summarize(interactions.typing.map((t) => t.wallMs)),
      typingEvent: summarize(interactions.typing.map((t) => t.maxEventMs)),
    },
    streaming,
    streamingSummary: {
      firstToken: summarize(streaming.map((r) => r.firstToken)),
      doneMs: summarize(streaming.map((r) => r.doneMs)),
      typeDuringMs: summarize(streaming.map((r) => r.typeDuringMs)),
      longTaskMs: summarize(streaming.map((r) => r.longTaskMs)),
      longTaskMax: summarize(streaming.map((r) => r.longTaskMax)),
      mdMutations: summarize(streaming.map((r) => r.mdMutations)),
      mutationsPerFrame: summarize(streaming.map((r) => r.mutationsPerFrame)),
    },
    scroll,
    scrollSummary: {
      openMs: scroll.openMs,
      initialRows: scroll.initialRows,
      hasTable: scroll.hasTable,
      hasCode: scroll.hasCode,
      scrollMs: summarize(scroll.runs.map((r) => r.scrollMs)),
      p95FrameMs: summarize(scroll.runs.map((r) => r.p95FrameMs)),
      longTaskMs: summarize(scroll.runs.map((r) => r.longTaskMs)),
      longTaskMax: summarize(scroll.runs.map((r) => r.longTaskMax)),
      rows: summarize(scroll.runs.map((r) => r.rows)),
    },
  };
}

const path = writeJson("runtime.json", out);
console.log(JSON.stringify({ path, mobile: out.profiles.mobile.loadSummary, desktop: out.profiles.desktop.loadSummary }, null, 2));
