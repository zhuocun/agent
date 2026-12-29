// E2E coverage collection fixture.
//
// This module is a drop-in replacement for `@playwright/test`: it re-exports the
// entire public surface (including `expect`, `devices`, and all types) and only
// overrides `test` with an instrumented variant. Every spec imports `test` from
// here, so each one contributes coverage with no per-spec code.
//
// When COVERAGE=1 the FE is served from an istanbul-instrumented `next --webpack`
// build (see next.config.ts) that maintains `window.__coverage__`. An automatic
// `context` fixture drains that object after every test and writes one JSON file
// per flush into web/coverage/.nyc_output/, which `pnpm coverage:report` merges.
//
// When COVERAGE is unset the fixture is a pure passthrough, so the normal
// `pnpm test:e2e` run is behaviourally identical to importing `@playwright/test`
// directly.

import crypto from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";

import { test as base, type Page, type Request } from "@playwright/test";

const COVERAGE = process.env.COVERAGE === "1";

// tests/e2e/ -> web/coverage/.nyc_output
const NYC_OUTPUT_DIR = path.resolve(__dirname, "..", "..", "coverage", ".nyc_output");

const FLUSH_FN = "__flushPlaywrightCoverage__";

async function writeCoverage(json: string | undefined): Promise<void> {
  if (!json) return;
  let data: Record<string, unknown>;
  try {
    data = JSON.parse(json) as Record<string, unknown>;
  } catch {
    return;
  }
  if (!data || Object.keys(data).length === 0) return;
  await fs.mkdir(NYC_OUTPUT_DIR, { recursive: true });
  const file = path.join(
    NYC_OUTPUT_DIR,
    `playwright_${crypto.randomBytes(16).toString("hex")}.json`,
  );
  await fs.writeFile(file, JSON.stringify(data), "utf8");
}

// CI sometimes clicks the Account menu and never gets its Settings item, and it
// does not happen locally. When a test fails that way, and only then, print what
// the page looked like.
const MISSING_SETTINGS = "getByRole('menuitem', { name: 'Settings' })";

// Runs in the page: keeps what happened to the account button, so the record can
// tell a menu that never opened from one that opened and closed.
function watchAccountButton(): void {
  const log: string[] = [];
  (window as unknown as { __accountLog: string[] }).__accountLog = log;
  const note = (what: string, target: unknown) => {
    if (!(target instanceof Element)) return;
    const button = target.closest("[data-sidebar-account]");
    if (!button) return;
    log.push(
      `${Math.round(performance.now())} ${what} expanded=${button.getAttribute("aria-expanded")} id=${button.id || "-"}`,
    );
  };
  // A menu item was chosen, so the menu was not missing.
  window.addEventListener(
    "click",
    (event) => {
      const target = event.target;
      if (target instanceof Element && target.closest('[role^="menuitem"]')) {
        log.push(`${Math.round(performance.now())} picked`);
      }
    },
    true,
  );
  for (const type of ["pointerdown", "pointerup", "click"]) {
    window.addEventListener(type, (event) => note(type, event.target), true);
  }
  new MutationObserver((records) => {
    for (const record of records) note("changed", record.target);
  }).observe(document, {
    subtree: true,
    attributes: true,
    attributeFilter: ["aria-expanded"],
  });
}

// A test that runs out of time shows only that at teardown, not what it was
// waiting for. Take an account button click with no item chosen after it.
function waitingOnAccountMenu(log: string[] | undefined): boolean {
  const last = log?.findLast((line) => / (click|picked)\b/.test(line));
  return last !== undefined && last.includes(" click ");
}

async function describePage(page: Page) {
  return page.evaluate(() => {
    const all = (selector: string) => [...document.querySelectorAll(selector)];
    const text = (node: Element) => node.textContent?.trim().slice(0, 60);
    return {
      now: Math.round(performance.now()),
      url: location.pathname + location.search,
      appReady: document.documentElement.hasAttribute("data-app-ready"),
      glass: document.documentElement.hasAttribute("data-glass"),
      glassSidebar: all('[data-glass-mount="sidebar-glass"]').length > 0,
      accountButtons: all("[data-sidebar-account]").map((button) => ({
        label: button.getAttribute("aria-label"),
        expanded: button.getAttribute("aria-expanded"),
        id: button.id,
        slot: button.getAttribute("data-slot"),
        lazy: button.getAttribute("data-lazy-trigger"),
      })),
      menus: all('[role="menu"]').map((menu) => ({
        kind: menu.closest(".g-menu-portal") ? "glass" : "current",
        items: [...menu.querySelectorAll('[role^="menuitem"]')].map(text),
      })),
      dialogs: all('[role="dialog"]').map(
        (node) => node.getAttribute("aria-label") ?? node.id,
      ),
      accountLog: (window as unknown as { __accountLog?: string[] })
        .__accountLog?.slice(-30),
    };
  });
}

/* The `use` calls below are the Playwright fixture callback, not React's
   `use()` hook — opt this fixture file out of the React hooks lint rule. */
/* eslint-disable react-hooks/rules-of-hooks */
export const test = base.extend<{ missingSettingsRecord: void }>({
  missingSettingsRecord: [
    async ({ context }, use, testInfo) => {
      const started = Date.now();
      const at = () => ((Date.now() - started) / 1000).toFixed(1);
      const requests = new Map<Request, string>();
      const errors: string[] = [];
      context.on("request", (request) => {
        const url = new URL(request.url());
        if (
          request.resourceType() === "script" ||
          url.pathname.startsWith("/api/")
        ) {
          requests.set(request, `${at()}s ${url.pathname.slice(-90)}`);
        }
      });
      const end = (request: Request, how: string) => {
        const line = requests.get(request);
        if (line) requests.set(request, `${line} ${how} at ${at()}s`);
      };
      context.on("requestfinished", (request) => end(request, "done"));
      context.on("requestfailed", (request) =>
        end(request, `failed (${request.failure()?.errorText})`),
      );
      context.on("console", (message) => {
        if (message.type() === "error") {
          errors.push(`${at()}s ${message.text().slice(0, 200)}`);
        }
      });
      await context.addInitScript(watchAccountButton);

      await use();

      if (testInfo.status === testInfo.expectedStatus) return;
      const named = testInfo.errors.some((e) =>
        e.message?.includes(MISSING_SETTINGS),
      );
      if (!named && testInfo.status !== "timedOut") return;
      const pages = await Promise.all(
        context.pages().map((page) => describePage(page).catch(() => null)),
      );
      if (
        !named &&
        !pages.some((page) => waitingOnAccountMenu(page?.accountLog))
      ) {
        return;
      }
      const lines = [...requests.values()];
      console.log(
        `MISSING-SETTINGS ${testInfo.titlePath.join(" > ")} retry=${testInfo.retry}\n` +
          JSON.stringify(
            {
              pages,
              unfinished: lines.filter((line) => !/ (done|failed)/.test(line)),
              api: lines.filter((line) => line.includes("/api/")).slice(-12),
              lastRequests: lines.slice(-15),
              errors: errors.slice(-10),
            },
            null,
            1,
          ),
      );
    },
    { auto: true },
  ],
  context: async ({ context }, use) => {
    if (!COVERAGE) {
      await use(context);
      return;
    }

    // Flush on every navigation/teardown via beforeunload, plus an explicit
    // drain of any still-open pages after the test body finishes.
    await context.exposeFunction(FLUSH_FN, (json: string) => writeCoverage(json));
    await context.addInitScript((fnName: string) => {
      window.addEventListener("beforeunload", () => {
        const w = window as unknown as Record<string, unknown>;
        const flush = w[fnName] as ((c: string) => void) | undefined;
        flush?.(JSON.stringify(w.__coverage__ ?? {}));
      });
    }, FLUSH_FN);

    await use(context);

    for (const page of context.pages()) {
      await page
        .evaluate((fnName) => {
          const w = window as unknown as Record<string, unknown>;
          const flush = w[fnName] as ((c: string) => void) | undefined;
          flush?.(JSON.stringify(w.__coverage__ ?? {}));
        }, FLUSH_FN)
        .catch(() => {
          /* page already closed — beforeunload handled the flush */
        });
    }
  },
});

export * from "@playwright/test";
