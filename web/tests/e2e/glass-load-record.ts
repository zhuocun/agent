// CI sometimes shows the old UI for good: no glass part mounts, and it does not
// happen locally. When a test fails, print how far the glass code got. Tests
// only; remove the record once the cause is found.
import type { Page, Request, TestInfo } from "@playwright/test";

// What has to arrive before the glass composer can mount, in order.
const NEEDED = [
  "glass.css",
  "glass-runtime.js",
  "glass-lazy-entry",
  "thread-behaviour-glass",
  "composer-glass",
];

const records = new WeakMap<Page, () => Promise<object>>();
const notes = new WeakMap<Page, (text: string) => void>();

// Adds a dated line of the test's own to the record.
export function noteGlass(page: Page, text: string): void {
  notes.get(page)?.(text);
}

export function recordGlassLoading(page: Page): void {
  const started = Date.now();
  const at = () => `${((Date.now() - started) / 1000).toFixed(1)}s`;
  const files = new Map<Request, { name: string; state: string }>();
  const errors: string[] = [];
  const said: string[] = [];
  notes.set(page, (text) => said.push(`${at()} ${text}`));
  page.on("request", (request) => {
    const name = new URL(request.url()).pathname.slice(-90);
    if (!/glass/.test(name)) return;
    if (!["script", "stylesheet"].includes(request.resourceType())) return;
    files.set(request, { name, state: `asked ${at()}, no answer` });
  });
  const end = (request: Request, how: string) => {
    const file = files.get(request);
    if (file) file.state = file.state.replace("no answer", `${how} ${at()}`);
  };
  page.on("requestfinished", (request) => {
    void request.response().then((r) => end(request, `got ${r?.status()}`));
  });
  page.on("requestfailed", (request) =>
    end(request, `failed (${request.failure()?.errorText})`),
  );
  page.on("console", (message) => {
    if (message.type() === "error") {
      errors.push(`${at()} ${message.text().slice(0, 200)}`);
    }
  });
  page.on("pageerror", (error) =>
    errors.push(`${at()} ${String(error).slice(0, 200)}`),
  );

  records.set(page, async () => {
    const seen = [...files.values()];
    const inPage = await page
      .evaluate(() => ({
        glass: document.documentElement.hasAttribute("data-glass"),
        areas: document.documentElement.hasAttribute("data-glass-areas"),
        mounts: [...document.querySelectorAll("[data-glass-mount]")].map(
          (node) => node.getAttribute("data-glass-mount"),
        ),
        // A commit waits for these. React preloads a stylesheet before it
        // adds it, so count a preload that has not arrived too.
        stylesheetsNotLoaded: [
          ...document.querySelectorAll<HTMLLinkElement>(
            'head link[rel="stylesheet"], head link[rel="preload"][as="style"]',
          ),
        ]
          .filter((link) =>
            link.rel === "preload"
              ? performance.getEntriesByName(link.href).length === 0
              : !link.sheet,
          )
          .map((link) => `${link.rel} ${link.href.slice(-90)}`),
        retryBanner: !!document.querySelector(
          '[data-testid="chunk-recovery-banner"]',
        ),
      }))
      .catch((error: unknown) => String(error));
    return {
      at: at(),
      neverAsked: NEEDED.filter((n) => !seen.some((f) => f.name.includes(n))),
      files: seen.map((f) => `${f.name}: ${f.state}`),
      page: inPage,
      errors: errors.slice(-20),
      notes: said,
    };
  });
}

export async function printGlassRecord(
  page: Page,
  testInfo: TestInfo,
): Promise<void> {
  const record = records.get(page);
  if (!record || testInfo.status === testInfo.expectedStatus) return;
  console.log(`GLASS RECORD ${testInfo.title}`, JSON.stringify(await record()));
}
