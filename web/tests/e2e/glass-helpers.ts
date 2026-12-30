// Flagged-UI helpers for area specs. Import from a *-glass.spec.ts file.
// Do not change the unflagged suite.

import { expect, type Locator, type Page, type Route } from "@playwright/test";

import { modelModeTrigger } from "./helpers";

export const GLASS_STORAGE_KEY = "olune.glass";

export async function enableGlass(page: Page): Promise<void> {
  await page.addInitScript((key) => {
    window.localStorage.setItem(key, "1");
  }, GLASS_STORAGE_KEY);
}

export async function disableGlass(page: Page): Promise<void> {
  await page.addInitScript((key) => {
    window.localStorage.removeItem(key);
  }, GLASS_STORAGE_KEY);
}

// `next dev` puts a draggable button in the bottom left corner, over a sheet. A
// touch that starts on it never reaches the page under it. Call before `goto`;
// it stays hidden across reloads.
export async function hideNextDevOverlay(page: Page): Promise<void> {
  await page.addInitScript(() => {
    document.addEventListener("DOMContentLoaded", () => {
      const style = document.createElement("style");
      style.textContent = "nextjs-portal { display: none }";
      document.head.append(style);
    });
  });
}

// Text that marks a chunk's content, since chunk names vary.
export const GLASS_VIEW_CODE = "fp-page";
export const STATUS_VIEW_CODE = "fp-status-hero";
export const MARKDOWN_RENDERER_CODE = "chat-md-mermaid-error";

// Resolves once the page has received a script that contains `marker`. It only
// listens, so the dev server's scripts reach the page untouched. Call it before
// the page loads.
export function scriptReceived(page: Page, marker: string): Promise<void> {
  return page
    .waitForResponse(
      async (response) => {
        const { pathname } = new URL(response.url());
        if (!pathname.startsWith("/_next/static/") || !pathname.endsWith(".js")) {
          return false;
        }
        const text = await response.text().catch(() => "");
        return text.includes(marker);
      },
      { timeout: 0 },
    )
    .then(
      () => undefined,
      // The page closed first: the test is over and nothing is left to do.
      () => new Promise<void>(() => {}),
    );
}

// A glass public page waits for its code only 4 s once the answer is in. A dev
// server can be slower than that, so hold the answer until the code is in. Call
// it after stubbing the request, which it falls back to. `scriptsIn` resolves
// once the page has received every marked script.
export async function answerAfterScripts(
  page: Page,
  url: string,
  markers: string[],
): Promise<{ scriptsIn: Promise<unknown> }> {
  const scriptsIn = Promise.all(
    markers.map((marker) => scriptReceived(page, marker)),
  );
  await page.route(url, async (route) => {
    await scriptsIn;
    await route.fallback();
  });
  return { scriptsIn };
}

// The glass share page also waits for the markdown renderer.
export function answerShareAfterGlassView(
  page: Page,
): Promise<{ scriptsIn: Promise<unknown> }> {
  return answerAfterScripts(page, "**/api/share/*", [
    GLASS_VIEW_CODE,
    MARKDOWN_RENDERER_CODE,
  ]);
}

export async function gotoWithGlass(
  page: Page,
  path = "/",
): Promise<void> {
  const url = path.includes("?") ? `${path}&glass=1` : `${path}?glass=1`;
  await page.goto(url);
  await expect(page.locator("html")).toHaveAttribute("data-glass", "");
}

export async function expectGlassOff(page: Page): Promise<void> {
  await expect(page.locator("html")).not.toHaveAttribute("data-glass");
}

async function closeOpenMenus(page: Page): Promise<void> {
  await page.keyboard.press("Escape");
  // A closing menu stays on screen for its exit animation. Wait it out, or the
  // next call takes a toggle that is about to unmount and its click times out.
  await expect(
    page
      .getByTestId(/^(web-search|json-mode|deep-research)-toggle$/)
      .filter({ visible: true }),
  ).toHaveCount(0);
}

async function isVisibleSoon(
  locator: Locator,
  timeout = 2_000,
): Promise<boolean> {
  try {
    await locator.first().waitFor({ state: "visible", timeout });
    return true;
  } catch {
    return false;
  }
}

async function waitForGlassMount(page: Page, name: string): Promise<void> {
  if ((await page.locator("html").getAttribute("data-glass")) === null) return;
  await page
    .locator(`[data-glass-mount="${name}"]`)
    .waitFor({ state: "attached", timeout: 15_000 })
    .catch(() => undefined);
}

async function revealComposerToggle(
  page: Page,
  testId: string,
): Promise<Locator | null> {
  await waitForGlassMount(page, "composer-glass");
  const plus = page.getByTestId("composer-more-actions");
  if (!(await isVisibleSoon(plus, 800))) return null;
  await plus.click();
  const toggle = page.getByTestId(testId);
  // A toggle in this menu renders with the menu, so once the menu is up there
  // is nothing more to wait for. Wait long enough for a late menu: an Escape
  // sent before it opens leaves it open over the model button.
  await isVisibleSoon(
    page.locator(
      '[data-slot="menu-content"], [data-slot="popover-content"], [data-slot="drawer-content"]',
    ),
    5_000,
  );
  if (await toggle.isVisible()) return toggle;
  await closeOpenMenus(page);
  return null;
}

async function revealPickerToggle(
  page: Page,
  testId: string,
): Promise<Locator | null> {
  await waitForGlassMount(page, "model-mode-picker-glass");
  await modelModeTrigger(page).click();
  const toggle = page.getByTestId(testId);
  const advanced = page.getByTestId("picker-advanced");
  if (await isVisibleSoon(advanced, 800)) {
    await advanced.click();
  }
  if (await isVisibleSoon(toggle)) return toggle;
  await closeOpenMenus(page);
  return null;
}

// The Compare composer has no plus: a globe button is its Web Search switch,
// and its accessible name says whether it is on.
const GLOBE_ON = /^(Search On for|Web Search on\.)/;
const GLOBE_OFF = /^(Search Off for|Web Search off\.)/;

async function compareGlobe(
  page: Page,
  testId: string,
): Promise<{ globe: Locator; on: boolean } | null> {
  if (testId !== "web-search-toggle") return null;
  if ((await page.locator('[data-compare="true"]').count()) === 0) return null;
  const globe = page.getByTestId("composer-search-toggle");
  await expect(globe).toHaveAccessibleName(
    new RegExp(`${GLOBE_ON.source}|${GLOBE_OFF.source}`),
  );
  const name = (await globe.getAttribute("aria-label")) ?? "";
  return { globe, on: GLOBE_ON.test(name) };
}

export async function revealGlassToolToggle(
  page: Page,
  testId: "web-search-toggle" | "json-mode-toggle" | "deep-research-toggle",
): Promise<Locator> {
  const already = page.getByTestId(testId);
  if (await already.isVisible()) return already;

  const fromComposer = await revealComposerToggle(page, testId);
  if (fromComposer) return fromComposer;

  const fromPicker = await revealPickerToggle(page, testId);
  if (fromPicker) return fromPicker;

  await expect(already).toBeVisible({ timeout: 5_000 });
  return already;
}

export async function setGlassToolToggle(
  page: Page,
  testId: "web-search-toggle" | "json-mode-toggle" | "deep-research-toggle",
  on: boolean,
): Promise<void> {
  const compare = await compareGlobe(page, testId);
  if (compare) {
    if (compare.on !== on) await compare.globe.click();
    await expect(compare.globe).toHaveAccessibleName(on ? GLOBE_ON : GLOBE_OFF);
    return;
  }
  const toggle = await revealGlassToolToggle(page, testId);
  await expect(toggle).toBeVisible();
  const checked = (await toggle.getAttribute("aria-checked")) === "true";
  if (checked !== on) {
    try {
      await toggle.click({ timeout: 5_000 });
    } catch {
      await closeOpenMenus(page);
      const again = await revealGlassToolToggle(page, testId);
      await expect(again).toBeVisible();
      if (((await again.getAttribute("aria-checked")) === "true") !== on) {
        await again.click();
      }
      await expect(again).toHaveAttribute("aria-checked", on ? "true" : "false");
      await closeOpenMenus(page);
      return;
    }
  }
  await expect(toggle).toHaveAttribute("aria-checked", on ? "true" : "false");
  await closeOpenMenus(page);
}

export async function glassToolToggleIsOn(
  page: Page,
  testId: "web-search-toggle" | "json-mode-toggle" | "deep-research-toggle",
): Promise<boolean> {
  const compare = await compareGlobe(page, testId);
  if (compare) return compare.on;
  const toggle = await revealGlassToolToggle(page, testId);
  const on = (await toggle.getAttribute("aria-checked")) === "true";
  await closeOpenMenus(page);
  return on;
}

export async function openGlassGuestSearch(page: Page): Promise<void> {
  await waitForGlassMount(page, "composer-glass");
  const plus = page.getByTestId("composer-more-actions");
  if (await isVisibleSoon(plus, 800)) {
    await plus.click();
    const plusGuest = page
      .getByTestId("tools-sign-in")
      .or(page.getByTestId("web-search-guest"));
    if (await isVisibleSoon(plusGuest, 800)) return;
    await closeOpenMenus(page);
  }
  await waitForGlassMount(page, "model-mode-picker-glass");
  await modelModeTrigger(page).click();
  const advanced = page.getByTestId("picker-advanced");
  if (await isVisibleSoon(advanced, 800)) {
    await advanced.click();
  }
  await expect(page.getByTestId("web-search-guest").first()).toBeVisible();
}

// Holds a lazy script until the returned function releases it.
export async function holdScript(
  page: Page,
  name: string,
): Promise<() => Promise<void>> {
  const isScript = (url: string) => url.includes(name) && !url.includes(".css");
  let open: () => void = () => undefined;
  const held = new Promise<void>((resolve) => {
    open = resolve;
  });
  await page.route(
    (url) => isScript(url.href),
    async (route) => {
      await held;
      await route.continue();
    },
  );
  return async () => {
    const arrived = page.waitForResponse((response) => isScript(response.url()));
    open();
    await (await arrived).finished();
    await page.waitForTimeout(1000);
  };
}

// A dialog opened before its glass code arrives stays in the current version.
// Call this before opening one that the test needs in glass, but not in a test
// that holds a glass script back: the attribute waits for every one.
export async function waitForGlassAreas(page: Page): Promise<void> {
  if ((await page.locator("html").getAttribute("data-glass")) === null) return;
  await expect(page.locator("html")).toHaveAttribute("data-glass-areas", "", {
    timeout: 15_000,
  });
}

// Each bundler names the chat list's stylesheets differently, so they are told
// apart by a rule only the chat list has.
export async function routeListStyles(
  page: Page,
  handle: (route: Route) => unknown,
): Promise<void> {
  await page.route(
    (url) => url.pathname.endsWith(".css"),
    async (route) => {
      const response = await route.fetch();
      if ((await response.text()).includes(".g-rowacts")) return handle(route);
      await route.fulfill({ response });
    },
  );
}
