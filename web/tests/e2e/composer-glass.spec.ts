import { expect, test, type Page } from "./coverage-fixture";
import type { Locator } from "@playwright/test";

import {
  gotoWithGlass,
  waitForGlassAreas,
} from "./glass-helpers";
import {
  BE_URL,
  modelModeTrigger,
  createAccount,
  signInAsNewAccount,
  waitForBootstrap,
} from "./helpers";

async function composerParts(page: Page) {
  return page.getByTestId("composer-textarea").evaluate((node) => {
    const area = node as HTMLTextAreaElement;
    const card = area.parentElement;
    const send = card?.querySelector('[data-testid="composer-send"]');
    const more = card?.querySelector('[data-testid="composer-more-actions"]');
    const picker = card?.querySelector('[data-testid="model-mode-trigger"]');
    const box = (el: Element | null | undefined) =>
      el instanceof HTMLElement ? el.getBoundingClientRect() : null;
    return {
      textareas: document.querySelectorAll('[data-testid="composer-textarea"]')
        .length,
      placeholder: area.placeholder,
      name: area.getAttribute("aria-label"),
      fontSize: getComputedStyle(area).fontSize,
      sendLeft: box(send)?.left ?? 0,
      moreLeft: box(more)?.left ?? 0,
      pickerLeft: box(picker)?.left ?? 0,
      sendRight: box(send)?.right ?? 0,
      cardRight: card?.getBoundingClientRect().right ?? 0,
    };
  });
}

type Frame = { empty: boolean; height: number; look: string };

// What each frame painted of the overlay `selector` finds.
async function recordFrames(page: Page, selector: string): Promise<void> {
  await page.evaluate((selector) => {
    const frames: Frame[] = [];
    Object.assign(window, { paintedFrames: frames });
    // A ResizeObserver runs after every animation frame callback and before
    // the paint, so it reads what the frame shows however slow the machine is.
    const probe = document.createElement("div");
    probe.style.cssText = "position:fixed;visibility:hidden;width:1px;height:1px";
    document.body.append(probe);
    new ResizeObserver(() => {
      const node = document.querySelector<HTMLElement>(selector);
      if (!node) return;
      const { opacity } = getComputedStyle(node);
      frames.push({
        empty: node.textContent!.includes("No Templates"),
        height: node.offsetHeight,
        look: `${opacity} ${Math.round(node.getBoundingClientRect().top)}`,
      });
    }).observe(probe);
    const tick = () => {
      probe.style.width = probe.style.width === "1px" ? "2px" : "1px";
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }, selector);
  await expect
    .poll(async () => (await recordedFrames(page)).length)
    .toBeGreaterThan(0);
}

function recordedFrames(page: Page): Promise<Frame[]> {
  return page.evaluate(
    () => (window as unknown as { paintedFrames: Frame[] }).paintedFrames,
  );
}

async function addStandupTemplate(page: Page) {
  await waitForGlassAreas(page);
  await page.getByRole("button", { name: "Account menu" }).click();
  await page.getByRole("menuitem", { name: "Settings" }).click();
  await page.getByTestId("open-templates-button").click();
  const dialog = page.getByTestId("template-dialog");
  // The glass list keeps the fields on their own page. In a page stack that
  // page is inert until it has slid in, so a press waits for it.
  if ((await page.locator("html").getAttribute("data-glass")) !== null) {
    await page.getByRole("button", { name: "Add a template" }).click();
    await page.getByTestId("template-add-title").click();
  }
  await page.getByTestId("template-add-title").fill("Standup update");
  await page
    .getByTestId("template-add-body")
    .fill("Write a standup update about {{project}}.");
  await page.getByTestId("template-add-button").click();
  await expect(dialog.getByText("Standup update", { exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  const discard = page.getByRole("button", { name: "Discard Changes" });
  if (await discard.isVisible()) await discard.click();
  await expect(page.getByTestId("template-dialog")).toHaveCount(0);
}

async function pickStandupTemplate(page: Page) {
  await page.getByTestId("composer-more-actions").click();
  await page.getByTestId("composer-templates").click();
  await page.getByTestId("template-picker-option").click();
}

// Price only V4.1 Flash, at $100 per million input tokens, so one token is
// $0.0001 and a warning proves it used the chosen model's price.
async function priceOnlyFlash(page: Page) {
  await page.route("**/api/bootstrap", async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    for (const model of body.models) {
      model.priceInPerM = model.id === "deepseek-flash" ? 100 : 0;
      model.priceOutPerM = 0;
    }
    await route.fulfill({ response, json: body });
  });
}

// Send one message and report `costUsd` as the finished answer's cost.
async function sendAnswerCosting(page: Page, costUsd: number) {
  await page.route("**/api/conversations/*/messages", async (route) => {
    const response = await route.fetch();
    const body = (await response.text()).replace(
      /"costUsd":[\d.eE+-]+/g,
      `"costUsd":${costUsd}`,
    );
    await route.fulfill({ response, body });
  });
  await page.getByTestId("composer-textarea").fill("first question");
  await page.getByTestId("composer-send").click();
  await expect(page.getByTestId("assistant-message").last()).toHaveAttribute(
    "data-status",
    "done",
  );
  await expect(page.locator("[data-usual-cost-usd]")).toHaveAttribute(
    "data-usual-cost-usd",
    String(costUsd),
  );
}

// Playwright's toBeVisible ignores opacity, so multiply it down the tree.
async function opacityOnScreen(page: Page, testId: string): Promise<number> {
  return page.getByTestId(testId).evaluate((node) => {
    let opacity = 1;
    for (let el: Element | null = node; el; el = el.parentElement) {
      opacity *= Number(getComputedStyle(el).opacity);
    }
    return opacity;
  });
}

function composerCard(page: Page) {
  return page.getByTestId("composer-textarea").locator("xpath=..");
}

// Buttons drawn outside the card, or stretched past the 44px hit area.
async function misdrawnButtons(page: Page): Promise<string[]> {
  return composerCard(page).evaluate((card) => {
    const frame = card.getBoundingClientRect();
    return [...card.querySelectorAll("button")]
      .filter((button) => button.getClientRects().length > 0)
      .filter((button) => {
        const box = button.getBoundingClientRect();
        return (
          box.top < frame.top - 0.5 ||
          box.bottom > frame.bottom + 0.5 ||
          box.left < frame.left - 0.5 ||
          box.right > frame.right + 0.5 ||
          box.height > 44.5
        );
      })
      .map((button) => button.outerHTML.slice(0, 120));
  });
}

async function stubBootstrap(
  page: Page,
  change: (body: {
    preferences: Record<string, unknown>;
    modelTiers: Array<Record<string, unknown>>;
    models: Array<Record<string, unknown>>;
  }) => void,
) {
  await page.route("**/api/bootstrap", async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    change(body);
    await route.fulfill({ response, json: body });
  });
}

async function openSignedIn(page: Page, width: number, height: number) {
  await page.setViewportSize({ width, height });
  await createAccount(page);
  await gotoWithGlass(page, "/");
  await waitForBootstrap(page);
  await expect(page.locator('[data-glass-mount="composer-glass"]')).toHaveCount(
    1,
  );
}

async function toggleFromPlus(page: Page, ...testIds: string[]) {
  await page.getByTestId("composer-more-actions").click();
  for (const testId of testIds) await page.getByTestId(testId).click();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("json-mode-toggle")).toHaveCount(0);
}

// A recogniser the test speaks into.
async function stubSpeech(page: Page) {
  await page.addInitScript(() => {
    class Recognition {
      onstart: (() => void) | null = null;
      onend: (() => void) | null = null;
      onresult: ((event: unknown) => void) | null = null;
      start() {
        (window as unknown as { heard: (text: string) => void }).heard = (
          text,
        ) => {
          const result = Object.assign([{ transcript: text }], {
            isFinal: true,
          });
          this.onresult?.({ resultIndex: 0, results: [result] });
        };
        setTimeout(() => this.onstart?.(), 0);
      }
      stop() {
        // A browser ends the session a while after stop(), not at once.
        setTimeout(() => this.onend?.(), 500);
      }
      abort() {}
    }
    Object.assign(window, {
      SpeechRecognition: Recognition,
      webkitSpeechRecognition: Recognition,
    });
  });
}

// A microphone the browser refuses: an error, then the end, never a start.
async function refuseMicrophone(page: Page) {
  await page.addInitScript(() => {
    class Refused {
      onerror: ((event: unknown) => void) | null = null;
      onend: (() => void) | null = null;
      start() {
        setTimeout(() => {
          this.onerror?.({ error: "not-allowed" });
          this.onend?.();
        }, 0);
      }
      stop() {}
      abort() {}
    }
    Object.assign(window, {
      SpeechRecognition: Refused,
      webkitSpeechRecognition: Refused,
    });
  });
}

async function speak(page: Page, text: string) {
  await page.evaluate((said) => {
    (window as unknown as { heard: (text: string) => void }).heard(said);
  }, text);
}

// The box once two reads a few frames apart agree, so springs have landed.
async function settledBox(target: Locator) {
  let previous = "";
  await expect
    .poll(
      async () => {
        const current = JSON.stringify(await target.boundingBox());
        const still = current === previous;
        previous = current;
        return still;
      },
      { intervals: [250] },
    )
    .toBe(true);
  return (await target.boundingBox())!;
}

// Paths of the requests that start or continue a chat.
function capturePosts(page: Page): string[] {
  const posts: string[] = [];
  page.on("request", (request) => {
    const path = new URL(request.url()).pathname;
    if (
      request.method() === "POST" &&
      path.startsWith("/api/conversations")
    ) {
      posts.push(path);
    }
  });
  return posts;
}

test.describe("composer with the flag off", () => {
  test("a hyphenated slash word sends as typed", async ({ page }) => {
    await page.goto("/");
    await waitForBootstrap(page);
    const field = page.getByTestId("composer-textarea");
    await field.fill("/draft-email");
    await expect(page.getByRole("listbox", { name: "Commands" })).toHaveCount(0);
    await field.press("Enter");
    await expect(page.getByTestId("user-message-text").first()).toHaveText(
      "/draft-email",
    );
  });

  test("choosing a template replaces the draft", async ({ page }) => {
    await page.goto("/");
    await waitForBootstrap(page);
    await signInAsNewAccount(page);
    await addStandupTemplate(page);

    const field = page.getByTestId("composer-textarea");
    await field.fill("Keep this draft");
    await pickStandupTemplate(page);

    const body = "Write a standup update about {{project}}.";
    await expect(field).toHaveValue(body);
    await expect(field).toBeFocused();
    await expect
      .poll(() =>
        field.evaluate((node) => {
          const area = node as HTMLTextAreaElement;
          return [area.selectionStart, area.selectionEnd];
        }),
      )
      .toEqual([body.indexOf("{{"), body.indexOf("{{")]);
  });
});

test.describe("glass composer", () => {
  // `next dev` parks its indicator over the phone's + button.
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      addEventListener("DOMContentLoaded", () => {
        const style = document.createElement("style");
        style.textContent = "nextjs-portal { display: none !important; }";
        document.head.append(style);
      });
    });
  });

  test("phone row puts Send on the right and keeps one textarea", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await gotoWithGlass(page, "/");
    await waitForBootstrap(page);
    await expect(page.locator('[data-glass-mount="composer-glass"]')).toHaveCount(
      1,
    );

    const field = page.getByTestId("composer-textarea");
    await field.click();
    await field.fill("phone row");
    const parts = await composerParts(page);
    expect(parts.textareas).toBe(1);
    expect(parts.placeholder).toBe("Message Glassbell");
    expect(parts.name).toBe("Message Glassbell");
    expect(Number.parseFloat(parts.fontSize)).toBeGreaterThanOrEqual(16);
    const more = await page.getByTestId("composer-more-actions").boundingBox();
    const picker = await modelModeTrigger(page).boundingBox();
    const send = await page.getByTestId("composer-send").boundingBox();
    expect(more && picker && send).toBeTruthy();
    expect(more!.x).toBeLessThan(picker!.x);
    expect(picker!.x).toBeLessThan(send!.x);
    expect(send!.x + send!.width).toBeGreaterThan(300);
  });

  test("slash list opens inside the composer and Escape keeps the text", async ({
    page,
  }) => {
    await gotoWithGlass(page, "/");
    await waitForBootstrap(page);
    const field = page.getByTestId("composer-textarea");
    await field.fill("/");
    const list = page.getByRole("listbox", { name: "Commands" });
    await expect(list).toBeVisible();
    await expect(page.locator('[data-glass-mount="slash-commands-popover-glass"]')).toHaveCount(1);
    await expect(list.getByRole("option").first()).toContainText("/summarize");
    await field.press("Escape");
    await expect(list).toHaveCount(0);
    await expect(field).toHaveValue("/");
  });

  test("hyphenated slash names open the command list", async ({ page }) => {
    await gotoWithGlass(page, "/");
    await waitForBootstrap(page);
    const field = page.getByTestId("composer-textarea");
    const list = page.getByRole("listbox", { name: "Commands" });

    await field.fill("/draft-email");
    await expect(list).toBeVisible();
    await expect(list.getByRole("option")).toContainText("/draft-email");
    await field.press("Escape");
    await expect(list).toHaveCount(0);
    await expect(field).toHaveValue("/draft-email");

    await field.fill("");
    await field.fill("/code-review");
    await expect(list).toBeVisible();
    await expect(list.getByRole("option")).toContainText("/code-review");
    await field.press("Escape");
    await expect(list).toHaveCount(0);
    await expect(field).toHaveValue("/code-review");
  });

  for (const { screen, width, popup } of [
    { screen: "wide", width: 1280, popup: ".g-pop-popup" },
    { screen: "phone", width: 390, popup: ".g-sheet" },
  ]) {
    test(`${screen}: the template list stays while the picker closes`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 844 });
      await gotoWithGlass(page, "/");
      await waitForBootstrap(page);
      await signInAsNewAccount(page);
      for (const title of ["Standup update", "Release notes"]) {
        const made = await page.request.post(
          `${BE_URL}/api/account/prompt-templates`,
          { data: { title, body: "Summarise." } },
        );
        expect(made.ok()).toBe(true);
      }
      await waitForGlassAreas(page);
      await page.getByTestId("composer-more-actions").click();
      await page.getByTestId("composer-templates").click();
      await expect(page.getByTestId("template-picker-option")).toHaveCount(2);
      await recordFrames(page, popup);
      await page.keyboard.press("Escape");
      await expect(page.locator(popup)).toHaveCount(0);
      const frames = await recordedFrames(page);
      // At least one frame was painted after the close began.
      expect(new Set(frames.map((frame) => frame.look)).size).toBeGreaterThan(1);
      expect(frames.filter((frame) => frame.empty)).toEqual([]);
      expect(new Set(frames.map((frame) => frame.height)).size).toBe(1);
    });
  }

  test("choosing a template inserts its body", async ({ page }) => {
    await gotoWithGlass(page, "/");
    await waitForBootstrap(page);
    await signInAsNewAccount(page);

    await addStandupTemplate(page);

    await page.getByTestId("composer-more-actions").click();
    await page.getByTestId("composer-templates").click();
    const picker = page.getByTestId("template-picker");
    await expect(picker).toBeVisible();
    await expect(page.getByRole("heading", { name: "Use a Template" })).toBeVisible();
    await picker.getByTestId("template-picker-option").click();
    await expect(page.getByTestId("composer-textarea")).toHaveValue(
      "Write a standup update about {{project}}.",
    );
  });

  test("choosing a template joins the draft at the caret", async ({ page }) => {
    await gotoWithGlass(page, "/");
    await waitForBootstrap(page);
    await signInAsNewAccount(page);

    await addStandupTemplate(page);

    const field = page.getByTestId("composer-textarea");
    await field.fill("Keep this draft");
    await field.evaluate((node) => {
      const area = node as HTMLTextAreaElement;
      area.focus();
      area.setSelectionRange(4, 4);
    });

    await page.getByTestId("composer-more-actions").click();
    await page.getByTestId("composer-templates").click();
    const picker = page.getByTestId("template-picker");
    await expect(picker).toBeVisible();
    await picker.getByTestId("template-picker-option").click();

    const joined =
      "Keep\n\nWrite a standup update about {{project}}.\n\nthis draft";
    await expect(field).toHaveValue(joined);
    const selection = await field.evaluate((node) => {
      const area = node as HTMLTextAreaElement;
      return {
        start: area.selectionStart,
        end: area.selectionEnd,
        selected: area.value.slice(area.selectionStart, area.selectionEnd),
      };
    });
    expect(selection.selected).toBe("{{project}}");
    expect(selection.start).toBe(joined.indexOf("{{project}}"));
    expect(selection.end).toBe(selection.start + "{{project}}".length);

    await page.getByTestId("composer-send").click();
    await expect(page.getByTestId("user-message-text").first()).toHaveText(
      joined,
    );
  });

  test("globe appears for a signed-in chat and guests see none", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await gotoWithGlass(page, "/");
    await waitForBootstrap(page);
    await expect(page.getByTestId("composer-search-toggle")).toHaveCount(0);

    await signInAsNewAccount(page);
    await gotoWithGlass(page, "/");
    await waitForBootstrap(page);
    const field = page.getByTestId("composer-textarea");
    await field.fill("keep writing");
    const globe = page.getByTestId("composer-search-toggle");
    await expect(globe).toBeVisible();
    await expect(globe).toHaveAttribute(
      "aria-label",
      "Web Search on. Turn off for this chat.",
    );
    await globe.click();
    await expect(page.getByTestId("composer-search-toggle")).toHaveAttribute(
      "aria-label",
      /Search Off for this chat\. Turn on\.|Web Search off\. Turn on for this chat\./,
    );
  });

  test("no cost line before any answer has finished", async ({ page }) => {
    await priceOnlyFlash(page);
    await gotoWithGlass(page, "/");
    await waitForBootstrap(page);
    await page.getByTestId("composer-textarea").fill("a".repeat(20_000));
    await expect(page.getByTestId("composer-send")).toBeEnabled();
    await expect(page.getByTestId("cost-estimate")).toHaveCount(0);
  });

  test("cost line needs ten times the usual answer cost", async ({ page }) => {
    await priceOnlyFlash(page);
    await gotoWithGlass(page, "/");
    await waitForBootstrap(page);
    await sendAnswerCosting(page, 0.02);
    await page.getByTestId("sidebar-new-chat").click();
    await expect(page.getByTestId("user-message-text")).toHaveCount(0);

    const field = page.getByTestId("composer-textarea");
    const line = page.getByTestId("cost-estimate");
    await field.fill("a".repeat(7_996));
    await expect(line).toHaveCount(0);
    await field.fill("a".repeat(8_004));
    await expect(line).toHaveText(
      "About $0.20 to send, well above your usual",
    );
    await expect(
      page.getByText("This message costs about $0.20, well above your usual."),
    ).toHaveCount(1);
    const lineBox = await line.boundingBox();
    const fieldBox = await field.boundingBox();
    expect(lineBox!.y + lineBox!.height).toBeLessThanOrEqual(fieldBox!.y);
    await field.fill("");
    await expect(line).toHaveCount(0);
  });

  test("a long draft with a cost line keeps Send inside a short window", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 768, height: 480 });
    await priceOnlyFlash(page);
    await gotoWithGlass(page, "/?text=AX5");
    await waitForBootstrap(page);
    await sendAnswerCosting(page, 0.02);
    await page.getByTestId("sidebar-new-chat").click();
    await expect(page.getByTestId("user-message-text")).toHaveCount(0);
    await expect(page.locator('[data-home="true"]')).toBeAttached();
    await page
      .getByTestId("composer-textarea")
      .fill(Array(800).fill("line of text").join("\n"));
    await expect(page.getByTestId("cost-estimate")).toBeVisible();
    await expect(page.getByTestId("composer-send")).toBeInViewport({
      ratio: 1,
    });
  });

  test("cost line needs five cents and counts CJK by character", async ({
    page,
  }) => {
    await priceOnlyFlash(page);
    await gotoWithGlass(page, "/");
    await waitForBootstrap(page);
    await sendAnswerCosting(page, 0.001);
    await page.getByTestId("sidebar-new-chat").click();
    await expect(page.getByTestId("user-message-text")).toHaveCount(0);

    const field = page.getByTestId("composer-textarea");
    const line = page.getByTestId("cost-estimate");
    await field.fill("a".repeat(1_996));
    await expect(line).toHaveCount(0);
    await field.fill("a".repeat(2_004));
    await expect(line).toHaveText(
      "About $0.05 to send, well above your usual",
    );
    for (const character of ["中", "か", "한"]) {
      await field.fill(character.repeat(700));
      await expect(line).toHaveCount(0);
      await field.fill(character.repeat(715));
      await expect(line).toBeVisible();
    }
  });

  test("plus menu offers search and tools, and guests get one sign-in row", async ({
    page,
  }) => {
    await gotoWithGlass(page, "/");
    await waitForBootstrap(page);
    await page.getByTestId("composer-more-actions").click();
    await expect(page.getByTestId("tools-sign-in")).toBeVisible();
    await expect(page.getByTestId("web-search-toggle")).toHaveCount(0);
    await expect(page.getByTestId("deep-research-toggle")).toHaveCount(0);
    await expect(page.getByTestId("json-mode-toggle")).toBeVisible();
    await page.keyboard.press("Escape");

    await signInAsNewAccount(page);
    await gotoWithGlass(page, "/");
    await waitForBootstrap(page);
    await page.getByTestId("composer-more-actions").click();
    await expect(page.getByTestId("web-search-toggle")).toBeVisible();
    await expect(page.getByTestId("deep-research-toggle")).toBeVisible();
    await expect(page.getByTestId("json-mode-toggle")).toBeVisible();
    await expect(page.getByTestId("tools-sign-in")).toHaveCount(0);
    await page.getByTestId("web-search-toggle").click();
    await page.getByTestId("composer-textarea").fill("search off");
    await expect(page.getByTestId("composer-search-toggle")).toHaveAttribute(
      "aria-label",
      /Search Off for this chat\. Turn on\.|Web Search off\. Turn on for this chat\./,
    );
  });

  test("wide new chat places the live composer in the welcome hole", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoWithGlass(page, "/");
    await waitForBootstrap(page);
    const hole = page.locator(".g-welcome-hole");
    if ((await hole.count()) === 0) return;
    await expect(hole).toBeVisible();
    const field = page.getByTestId("composer-textarea");
    await expect(field).toHaveCount(1);
    const holeBox = await hole.boundingBox();
    const cardBox = await field.evaluate((node) => {
      const card = node.parentElement;
      return card ? card.getBoundingClientRect().toJSON() : null;
    });
    const notice = page.getByTestId("ai-interaction-disclosure");
    await expect(notice).toBeVisible();
    const noticeBox = await notice.boundingBox();
    expect(holeBox && cardBox && noticeBox).toBeTruthy();
    expect(Math.abs(cardBox!.top - holeBox!.y)).toBeLessThan(24);
    expect(cardBox!.bottom).toBeLessThan(noticeBox!.y);
    await field.fill("leave home");
    await page.getByTestId("composer-send").click();
    await expect(page.getByTestId("user-message-text").first()).toBeVisible();
    await expect(field).toHaveCount(1);
    await expect
      .poll(async () =>
        field.evaluate((node) => {
          const card = node.parentElement;
          return card ? card.getBoundingClientRect().bottom : 0;
        }),
      )
      .toBeGreaterThan(700);
  });

  test("armed Send uses the glass tint on phone and wide, light and dark", async ({
    page,
  }) => {
    await gotoWithGlass(page, "/");
    await waitForBootstrap(page);

    const readArmedSend = async () => {
      const send = page.getByTestId("composer-send");
      await expect(send).toBeEnabled();
      return send.evaluate((el) => {
        const probe = document.createElement("span");
        probe.style.backgroundColor = "var(--tint)";
        probe.style.color = "var(--on-tint)";
        document.body.append(probe);
        const tint = getComputedStyle(probe).backgroundColor;
        const onTint = getComputedStyle(probe).color;
        probe.remove();
        const style = getComputedStyle(el);
        return {
          fill: style.backgroundColor,
          color: style.color,
          tint,
          onTint,
        };
      });
    };

    for (const viewport of [
      { width: 390, height: 844 },
      { width: 1280, height: 800 },
    ]) {
      await page.setViewportSize(viewport);
      for (const theme of ["light", "dark"] as const) {
        await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
        await expect(page.locator("html")).toHaveClass(
          theme === "dark" ? /\bdark\b/ : /\blight\b/,
        );
        await page.getByTestId("composer-textarea").fill("armed send");
        const colors = await readArmedSend();
        expect(colors.fill).toBe(colors.tint);
        expect(colors.color).toBe(colors.onTint);
      }
    }

    await page.getByTestId("composer-send").click();
    await expect(page.getByTestId("user-message-text").first()).toBeVisible();
    await page.getByTestId("composer-textarea").fill("working thread");
    const working = await readArmedSend();
    expect(working.fill).toBe(working.tint);
    expect(working.color).toBe(working.onTint);
  });

  test("phone expanded card radius is 28 px and rest stays 26 px", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await gotoWithGlass(page, "/");
    await waitForBootstrap(page);

    const cardRadius = async () =>
      page.getByTestId("composer-textarea").evaluate((node) => {
        const card = node.parentElement;
        return card ? getComputedStyle(card).borderRadius : "";
      });

    await expect.poll(cardRadius).toBe("26px");
    await page.getByTestId("composer-textarea").click();
    await expect
      .poll(async () =>
        page
          .getByTestId("composer-textarea")
          .evaluate((node) => node.parentElement?.dataset.expanded ?? ""),
      )
      .toBe("true");
    await expect.poll(cardRadius).toBe("28px");

    await page.setViewportSize({ width: 1280, height: 800 });
    await expect.poll(cardRadius).toBe("26px");
  });

  test("first load keeps Send disabled until the app is ready", async ({
    page,
  }) => {
    await page.route("**/api/bootstrap", async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      await route.continue();
    });
    await gotoWithGlass(page, "/");
    const send = page.getByTestId("composer-send");
    await expect(send).toBeVisible();
    await expect(send).toBeDisabled();
    await expect(page.getByTestId("composer-textarea")).toHaveCount(1);
    await waitForBootstrap(page);
    await expect(page.locator("html")).toHaveAttribute("data-app-ready", "");
  });

  test("cost line counts the conversation that goes out with it", async ({
    page,
  }) => {
    await priceOnlyFlash(page);
    await gotoWithGlass(page, "/");
    await waitForBootstrap(page);
    await sendAnswerCosting(page, 0.001);

    // 499 tokens of draft: under five cents alone, over with the history.
    const field = page.getByTestId("composer-textarea");
    await field.fill("a".repeat(1_996));
    await expect(page.getByTestId("cost-estimate")).toBeVisible();
    await page.getByTestId("sidebar-new-chat").click();
    await expect(page.getByTestId("user-message-text")).toHaveCount(0);
    await field.fill("a".repeat(1_996));
    await expect(page.getByTestId("composer-send")).toBeEnabled();
    await expect(page.getByTestId("cost-estimate")).toHaveCount(0);
  });

  test("template picker is drawn on screen", async ({ page }) => {
    for (const [width, height] of [
      [390, 844],
      [1280, 800],
    ]) {
      await page.setViewportSize({ width, height });
      await gotoWithGlass(page, "/");
      await waitForBootstrap(page);
      await page.getByTestId("composer-more-actions").click();
      await page.getByTestId("composer-templates").click();
      await expect
        .poll(() => opacityOnScreen(page, "template-picker"))
        .toBe(1);
      const picker = await page.getByTestId("template-picker").boundingBox();
      // Over the composer's end of the window, not parked in a corner.
      expect(picker!.y + picker!.height).toBeGreaterThan(height / 2);
      await page.keyboard.press("Escape");
      await expect(page.getByTestId("template-picker")).toHaveCount(0);
    }
  });

  test("phone tools stay on one row with icons and no search word", async ({
    page,
  }) => {
    await openSignedIn(page, 390, 844);
    await toggleFromPlus(page, "web-search-toggle", "deep-research-toggle");
    await page.getByTestId("composer-textarea").fill("tools");
    const globe = page.getByTestId("composer-search-toggle");
    await expect(globe).toHaveText("");

    for (const extra of [[], ["json-mode-toggle"]]) {
      if (extra.length) await toggleFromPlus(page, ...extra);
      await page.getByTestId("composer-textarea").focus();
      const chips = page.getByRole("button", { name: /on for this message/ });
      await expect(chips).toHaveCount(1 + extra.length);
      for (const chip of await chips.all()) {
        await expect(chip.locator("svg")).toHaveCount(2);
      }
      const more = await page.getByTestId("composer-more-actions").boundingBox();
      const send = await page.getByTestId("composer-send").boundingBox();
      expect(send!.y).toBe(more!.y);
      expect((await composerCard(page).boundingBox())!.height).toBeLessThan(95);
    }
  });

  test("Stop is a tint disc, and the discs shrink with a mouse", async ({
    page,
  }) => {
    for (const [width, height, ring] of [
      [390, 844, "4px"],
      [1280, 800, "2px"],
    ] as const) {
      await page.setViewportSize({ width, height });
      await gotoWithGlass(page, "/");
      await waitForBootstrap(page);
      await page.getByTestId("composer-textarea").fill("SLOW: keep going");
      await page.getByTestId("composer-send").click();
      const stop = page.getByRole("button", { name: "Stop generating" });
      await expect(stop).toBeVisible();
      const drawn = await stop.evaluate((node) => {
        const probe = document.createElement("span");
        probe.style.backgroundColor = "var(--tint)";
        document.body.append(probe);
        const tint = getComputedStyle(probe).backgroundColor;
        probe.remove();
        const style = getComputedStyle(node);
        return {
          tinted: style.backgroundColor === tint,
          ring: style.borderTopWidth,
          box: node.getBoundingClientRect().width,
        };
      });
      expect(drawn).toEqual({
        tinted: true,
        ring,
        box: width < 768 ? 44 : 36,
      });
      await stop.click();
    }
  });

  test("the composer is one shared Glass surface, 720 px wide in a chat", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await gotoWithGlass(page, "/");
    await waitForBootstrap(page);
    const card = composerCard(page);
    await expect(card.locator("[data-glass-surface]")).toHaveCount(1);
    await expect(card).not.toHaveClass(/glass-(strong|capsule)/);
    await page.getByTestId("composer-textarea").fill("width");
    await page.getByTestId("composer-send").click();
    await expect(page.getByTestId("user-message-text").first()).toBeVisible();
    await expect
      .poll(async () => (await card.boundingBox())!.width)
      .toBe(720);
  });

  test("attachments ride inside the card, which grows once", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await gotoWithGlass(page, "/");
    await waitForBootstrap(page);
    await expect(
      page.locator('[data-glass-mount="composer-glass"]'),
    ).toHaveCount(1);
    const card = composerCard(page);
    // Every height the card paints from here on.
    await card.evaluate((node) => {
      const seen = new Set<number>();
      Object.assign(window, { cardHeights: seen });
      const frame = () => {
        seen.add(Math.round(node.getBoundingClientRect().height));
        requestAnimationFrame(frame);
      };
      frame();
    });
    await page.getByTestId("composer-file-input").setInputFiles(
      ["one.txt", "two.txt"].map((name) => ({
        name,
        mimeType: "text/plain",
        buffer: Buffer.from("notes"),
      })),
    );
    await expect(card.getByText("Request only")).toHaveCount(2);
    const height = Math.round((await settledBox(card)).height);
    expect(
      await page.evaluate(() => [
        ...(window as unknown as { cardHeights: Set<number> }).cardHeights,
      ]),
    ).toEqual([52, height]);
    // Both buttons in one read, so a moving card cannot split them.
    const [first, second] = await card.evaluate((node) =>
      ["Remove one.txt", "Remove two.txt"].map((name) => {
        const box = node
          .querySelector(`[aria-label="${name}"]`)!
          .getBoundingClientRect();
        return { x: box.x, y: box.y };
      }),
    );
    expect(second!.y).toBe(first!.y);
    expect(second!.x).toBeGreaterThan(first!.x);
  });

  test("plus menu offers Change Model when another model can search", async ({
    page,
  }) => {
    await stubBootstrap(page, (body) => {
      for (const model of body.models) {
        model.supportsWebSearch = model.id === "deepseek-v4-pro";
      }
    });
    await openSignedIn(page, 390, 844);
    await expect(
      page.locator('[data-glass-mount="model-mode-picker-glass"]'),
    ).toBeAttached({ timeout: 15_000 });
    await page.getByTestId("composer-more-actions").click();
    const search = page.getByTestId("web-search-toggle");
    await expect(search).toHaveAttribute("aria-checked", "false");
    await expect(search).toHaveAttribute("aria-disabled", "true");
    for (const name of ["Attach File", "Take Photo", "Use a Template"]) {
      await expect(
        page.getByRole("menuitem", { name: new RegExp(`^${name}`) }),
      ).toBeVisible();
    }
    await page.getByRole("menuitem", { name: "Change Model" }).click();
    await expect(page.getByTestId("composer-textarea")).toHaveCount(1);
    await expect(modelModeTrigger(page)).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    await expect(
      page.getByTestId("model-option-deepseek-v4-pro"),
    ).toBeVisible();
  });

  // Only the model in use lacks files; `others` says whether another one has them.
  for (const others of [true, false]) {
    test(`plus menu ${others ? "offers" : "hides"} Change Model when ${
      others ? "another model can take files" : "nothing can take files"
    }`, async ({ page }) => {
      await stubBootstrap(page, (body) => {
        for (const model of body.models) {
          model.supportsAttachments = others && model.id !== "deepseek-flash";
        }
      });
      await openSignedIn(page, 390, 844);
      await page.getByTestId("composer-more-actions").click();
      await expect(
        page.getByRole("menuitem", { name: /^Attach File/ }),
      ).toContainText("doesn't accept files");
      const change = page.getByRole("menuitem", { name: "Change Model" });
      await expect(change).toHaveCount(others ? 1 : 0);
      if (!others) return;
      await change.click();
      await expect(modelModeTrigger(page)).toHaveAttribute(
        "aria-expanded",
        "true",
      );
    });
  }

  for (const tool of ["json-mode-toggle", "deep-research-toggle"]) {
    test(`a new-chat draft keeps ${tool} across another chat`, async ({
      page,
    }) => {
      await openSignedIn(page, 1280, 800);
      const field = page.getByTestId("composer-textarea");
      await field.fill("first chat");
      await page.getByTestId("composer-send").click();
      await expect(page.getByTestId("assistant-message")).toHaveAttribute(
        "data-status",
        "done",
      );
      await page.getByTestId("sidebar-new-chat").click();
      await field.fill("my draft");
      await page.getByTestId("composer-more-actions").click();
      await page.getByTestId(tool).click();
      await page.keyboard.press("Escape");

      await page.getByTestId("sidebar-conversation-link").first().click();
      await expect(field).toHaveValue("");
      await page.getByTestId("sidebar-new-chat").click();
      await expect(field).toHaveValue("my draft");
      await page.getByTestId("composer-more-actions").click();
      await expect(page.getByTestId(tool)).toHaveAttribute(
        "aria-checked",
        "true",
      );
    });
  }

  test("a send that needs Pro offers billing, not another send", async ({
    page,
  }) => {
    await page.route("**/api/conversations", async (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      await route.fulfill({
        status: 402,
        json: {
          error: {
            code: "PRO_REQUIRED",
            severity: "warning",
            title: "Upgrade required",
            body: "This platform-paid route requires Pro.",
            actions: [{ label: "View billing", kind: "open_settings" }],
          },
        },
      });
    });
    await openSignedIn(page, 1280, 800);
    const field = page.getByTestId("composer-textarea");
    await field.fill("needs Pro");
    await page.getByTestId("composer-send").click();
    await expect(page.getByText("Upgrade required").first()).toBeVisible();
    await expect(field).toHaveValue("needs Pro");
    await expect(page.getByRole("button", { name: "Send again" })).toHaveCount(
      0,
    );
    await page.getByRole("button", { name: "View billing" }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
  });

  test("switching to a model without files says nothing when none are attached", async ({
    page,
  }) => {
    await stubBootstrap(page, (body) => {
      for (const model of body.models) {
        model.supportsAttachments = model.id !== "deepseek-v4-pro";
      }
    });
    await openSignedIn(page, 1280, 800);
    // The current picker's menu, once open, is not swapped for the glass one.
    await expect(
      page.locator('[data-glass-mount="model-mode-picker-glass"]'),
    ).toBeAttached({ timeout: 15_000 });
    await modelModeTrigger(page).click();
    await page.getByTestId("model-option-deepseek-v4-pro").click();
    await page.keyboard.press("Escape");
    await page.getByTestId("composer-more-actions").click();
    await expect(
      page.getByRole("menuitem", { name: /^Attach File/ }),
    ).toContainText("doesn't accept files");
    await expect(page.getByText("Attachments were removed")).toHaveCount(0);
    await expect(page.getByText("so they were removed")).toHaveCount(0);
  });

  test("globe follows the Search default from Settings", async ({ page }) => {
    await stubBootstrap(page, (body) => {
      body.preferences.webSearchDefault = false;
      body.preferences.webSearchChoice = "off";
    });
    await openSignedIn(page, 390, 844);
    const field = page.getByTestId("composer-textarea");
    const globe = page.getByTestId("composer-search-toggle");

    // Off in Settings and here: nothing at rest, a bare globe while writing.
    await expect(composerCard(page)).toHaveAttribute("data-expanded", "false");
    await expect(globe).toHaveCount(0);
    await field.fill("off as set");
    await expect(globe).toHaveText("");
    await expect(globe).toHaveAccessibleName(
      "Web Search off. Turn on for this chat.",
    );

    // Off in Settings, on here: it shows, and says so.
    await globe.click();
    await expect(globe).toHaveText("Search On");
    await expect(globe).toHaveAccessibleName(
      "Search On for this chat. Turn off.",
    );
    await field.fill("");
    await field.blur();
    await expect(composerCard(page)).toHaveAttribute("data-expanded", "false");
    await expect(globe).toHaveAccessibleName(
      "Web Search on. Turn off for this chat.",
    );
  });

  test("dictation keeps or drops only what it heard", async ({ page }) => {
    await stubSpeech(page);
    await gotoWithGlass(page, "/");
    await waitForBootstrap(page);
    const field = page.getByTestId("composer-textarea");
    const mic = page.getByTestId("composer-dictate");

    await mic.click();
    await expect(page.getByText("Listening…")).toBeVisible();
    await speak(page, "drop this");
    await expect(page.getByText("drop this")).toBeVisible();
    await expect(field).toHaveValue("");
    await page.getByRole("button", { name: "Cancel dictation" }).click();
    await expect(field).toHaveValue("");

    await mic.click();
    await speak(page, "keep this");
    await page.getByRole("button", { name: "Keep dictated text" }).click();
    await expect(field).toHaveValue("keep this");
    await expect(mic).toHaveCount(0);
    await expect(page.getByTestId("composer-send")).toBeEnabled();
  });

  test("large text clips nothing and contrast modes outline the field", async ({
    page,
  }) => {
    await openSignedIn(page, 390, 844);
    await page.evaluate(() => {
      document.documentElement.style.fontSize = "32px";
    });
    const field = page.getByTestId("composer-textarea");
    await expect.poll(() => misdrawnButtons(page)).toEqual([]);
    await field.fill("large text");
    await expect(page.getByTestId("composer-send")).toBeVisible();
    await expect.poll(() => misdrawnButtons(page)).toEqual([]);

    for (const media of [
      { contrast: "more" as const },
      { forcedColors: "active" as const },
    ]) {
      await page.emulateMedia({ contrast: null, forcedColors: null });
      await page.emulateMedia(media);
      await gotoWithGlass(page, "/");
      await waitForBootstrap(page);
      await expect(
        page.locator('[data-glass-mount="composer-glass"]'),
      ).toHaveCount(1);
      await field.focus();
      await expect(field).toHaveCSS("outline-width", "3px");
      await expect(field).toHaveCSS("outline-style", "solid");
    }

    await field.fill("system colours");
    const highlight = await page.evaluate(() => {
      const probe = document.createElement("span");
      probe.style.cssText = "forced-color-adjust:none;background:Highlight";
      document.body.append(probe);
      const color = getComputedStyle(probe).backgroundColor;
      probe.remove();
      return color;
    });
    await expect(page.getByTestId("composer-send")).toHaveCSS(
      "background-color",
      highlight,
    );
  });

  test("phone template sheet fits templates that load after the tap", async ({
    page,
  }) => {
    await page.route("**/api/account/prompt-templates", async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 600));
      await route.fulfill({
        json: Array.from({ length: 9 }, (_, index) => ({
          id: `template-${index}`,
          title: `Template ${index}`,
          body: "Body",
          createdAt: "2026-01-01T00:00:00Z",
          updatedAt: "2026-01-01T00:00:00Z",
        })),
      });
    });
    await openSignedIn(page, 390, 844);
    await page.getByTestId("composer-more-actions").click();
    await page.getByTestId("composer-templates").click();
    await expect(page.getByTestId("template-picker-option")).toHaveCount(9);
    const sheet = await settledBox(page.getByTestId("template-picker"));
    // Nine rows want more than the 62% a half sheet may take.
    expect(sheet.height).toBeGreaterThan(500);
  });

  test("phone plus menu ends 8px above the composer", async ({ page }) => {
    await openSignedIn(page, 390, 844);
    const card = await settledBox(composerCard(page));
    await page.getByTestId("composer-more-actions").click();
    const menu = await settledBox(page.locator(".g-composer-menu"));
    expect(Math.abs(card.y - 8 - (menu.y + menu.height))).toBeLessThan(1);
  });

  test("the contrast ring clears the text and follows the card corner", async ({
    page,
  }) => {
    for (const media of [
      { contrast: "more" as const },
      { forcedColors: "active" as const },
    ]) {
      for (const [width, height] of [
        [390, 844],
        [1280, 800],
      ]) {
        await page.setViewportSize({ width, height });
        await page.emulateMedia({ contrast: null, forcedColors: null });
        await page.emulateMedia(media);
        await gotoWithGlass(page, "/");
        await waitForBootstrap(page);
        await expect(
          page.locator('[data-glass-mount="composer-glass"]'),
        ).toHaveCount(1);
        const field = page.getByTestId("composer-textarea");
        await field.fill("Typing jumpily, gqy");
        await field.focus();
        await settledBox(composerCard(page));
        const ring = await field.evaluate((node) => {
          const card = node.parentElement!;
          const style = getComputedStyle(node);
          const outline = parseFloat(style.outlineWidth);
          const offset = parseFloat(style.outlineOffset);
          const inner = node.getBoundingClientRect();
          const frame = card.getBoundingClientRect();
          return {
            outline,
            // Below zero, the ring is drawn over the field's own text.
            offset,
            left: inner.left - frame.left - offset - outline,
            top: inner.top - frame.top - offset - outline,
            radius: parseFloat(style.borderTopLeftRadius) + offset + outline,
            cardRadius: parseFloat(getComputedStyle(card).borderTopLeftRadius),
          };
        });
        expect(ring.outline).toBe(3);
        expect(ring.offset).toBeGreaterThanOrEqual(0);
        expect(ring.left).toBeCloseTo(ring.top, 0);
        expect(ring.radius).toBeCloseTo(ring.cardRadius - ring.left, 0);
      }
    }
  });

  test("offline greys Send and Return keeps the draft", async ({
    page,
    context,
  }) => {
    const posts = capturePosts(page);
    await gotoWithGlass(page, "/");
    await waitForBootstrap(page);
    const field = page.getByTestId("composer-textarea");
    const send = page.getByTestId("composer-send");
    await page.getByTestId("composer-file-input").setInputFiles({
      name: "notes.txt",
      mimeType: "text/plain",
      buffer: Buffer.from("notes"),
    });
    await toggleFromPlus(page, "json-mode-toggle");
    await field.fill("Keep this draft");
    await expect(send).toBeEnabled();
    await context.setOffline(true);
    await expect(send).toBeDisabled();
    await field.press("Enter");
    await expect(field).toHaveValue("Keep this draft");
    await expect(page.getByTestId("user-message-text")).toHaveCount(0);
    await field.press("ControlOrMeta+Enter");
    // Long enough for a send to leave and fail.
    await page.waitForTimeout(1_000);
    expect(posts).toEqual([]);
    await expect(field).toHaveValue("Keep this draft");
    await expect(page.getByText("Request only")).toHaveCount(1);
    await expect(
      page.getByRole("button", { name: /JSON Output on for this message/ }),
    ).toBeVisible();
    await expect(page.getByText("Couldn't create conversation")).toHaveCount(0);
    await context.setOffline(false);
    await expect(send).toBeEnabled();
    await field.press("Enter");
    await expect(page.getByTestId("user-message-text")).toHaveText(
      "Keep this draft",
    );
    expect(posts.filter((path) => path === "/api/conversations")).toHaveLength(1);
  });

  test("offline, the send chord keeps the draft when Enter adds a line", async ({
    page,
    context,
  }) => {
    const posts = capturePosts(page);
    await stubBootstrap(page, (body) => {
      body.preferences.sendOnEnter = false;
    });
    await gotoWithGlass(page, "/");
    await waitForBootstrap(page);
    const field = page.getByTestId("composer-textarea");
    await field.fill("Keep this draft");
    await context.setOffline(true);
    await expect(page.getByTestId("composer-send")).toBeDisabled();
    await field.press("ControlOrMeta+Enter");
    await page.waitForTimeout(1_000);
    expect(posts).toEqual([]);
    await expect(field).toHaveValue("Keep this draft");
    await context.setOffline(false);
    await field.press("ControlOrMeta+Enter");
    await expect(page.getByTestId("user-message-text")).toHaveText(
      "Keep this draft",
    );
  });

  test("the composer sits 14px up on the phone and 16px when wide", async ({
    page,
  }) => {
    for (const [width, height, gap] of [
      [390, 844, 14],
      [1280, 800, 16],
    ]) {
      await page.setViewportSize({ width, height });
      await gotoWithGlass(page, "/");
      await waitForBootstrap(page);
      await page.getByTestId("composer-textarea").fill("gap");
      await page.getByTestId("composer-send").click();
      await expect(page.getByTestId("user-message-text").first()).toBeVisible();
      await expect
        .poll(async () => {
          const card = await settledBox(composerCard(page));
          return Math.round(height - card.y - card.height);
        })
        .toBe(gap);
    }
  });

  test("the dictation shortcut opens the panel, also after a cancel", async ({
    page,
  }) => {
    await stubSpeech(page);
    await gotoWithGlass(page, "/");
    await waitForBootstrap(page);
    await expect(
      page.locator('[data-glass-mount="composer-glass"]'),
    ).toHaveCount(1);
    const field = page.getByTestId("composer-textarea");
    const keep = page.getByRole("button", { name: "Keep dictated text" });

    await page.keyboard.press("ControlOrMeta+Shift+D");
    await expect(keep).toBeVisible();
    await speak(page, "first words");
    await page.keyboard.press("ControlOrMeta+Shift+D");
    await expect(keep).toHaveCount(0);
    await expect(field).toHaveValue("first words");

    await field.fill("");
    await page.getByTestId("composer-dictate").click();
    await page.getByRole("button", { name: "Cancel dictation" }).click();
    await page.keyboard.press("ControlOrMeta+Shift+D");
    // Past the cancelled session's end, which must leave the new panel open.
    await page.waitForTimeout(1_000);
    await speak(page, "words after cancel");
    await keep.click();
    await expect(field).toHaveValue("words after cancel");
  });

  test("a refused microphone closes the panel and keeps the draft", async ({
    page,
  }) => {
    await refuseMicrophone(page);
    await gotoWithGlass(page, "/");
    await waitForBootstrap(page);
    await expect(
      page.locator('[data-glass-mount="composer-glass"]'),
    ).toHaveCount(1);
    const field = page.getByTestId("composer-textarea");
    await field.fill("Keep this draft");
    await page.keyboard.press("ControlOrMeta+Shift+D");
    await expect(field).toBeVisible();
    await expect(page.getByText("Listening…")).toHaveCount(0);
    await expect(field).toHaveValue("Keep this draft");

    await field.fill("");
    await page.getByTestId("composer-dictate").click();
    await expect(page.getByTestId("composer-dictate")).toBeVisible();
    await expect(page.getByText("Listening…")).toHaveCount(0);
  });

  test("search is not available when only an unusable provider offers it", async ({
    page,
  }) => {
    // Only models the reader has no key for can search.
    await stubBootstrap(page, (body) => {
      for (const model of body.models) {
        model.supportsWebSearch = model.requiresOwnKey;
      }
    });
    await openSignedIn(page, 390, 844);
    await page.getByTestId("composer-more-actions").click();
    await expect(page.getByTestId("web-search-toggle")).toContainText(
      "Not available right now",
    );
    await expect(
      page.getByRole("menuitem", { name: "Change Model" }),
    ).toHaveCount(0);
  });

  // The message list pins a new question while the composer shrinks back to
  // one line, so a tall draft is the case that moves the most.
  for (const [width, height] of [
    [390, 844],
    [1280, 800],
  ]) {
    for (const draft of ["multi-line draft", "attachment"]) {
      test(`a second question sent with a ${draft} pins in place at ${width}`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height });
        await gotoWithGlass(page, "/");
        await waitForBootstrap(page);
        await expect(page.getByTestId("app-shell-glass")).toBeVisible();
        const offset = () =>
          page.getByRole("region", { name: "Messages" }).evaluate((node) => {
            const rows = node.querySelectorAll('[data-message-role="user"]');
            return (
              rows[rows.length - 1]!.getBoundingClientRect().top -
              node.getBoundingClientRect().top
            );
          });
        const field = page.getByTestId("composer-textarea");
        let restingAt = 0;
        for (const turn of [0, 1]) {
          const lines = draft === "multi-line draft" && turn === 1 ? 6 : 0;
          await field.fill(
            "SLOW: write a long answer" + "\nanother line".repeat(lines),
          );
          if (draft === "attachment" && turn === 1) {
            await page.getByTestId("composer-file-input").setInputFiles({
              name: "notes.txt",
              mimeType: "text/plain",
              buffer: Buffer.from("notes"),
            });
            await expect(page.getByText("Request only")).toHaveCount(1);
          }
          await page.getByTestId("composer-send").click();
          const answer = page.getByTestId("assistant-message").nth(turn);
          await expect(answer).toHaveAttribute("data-status", "streaming", {
            timeout: 15_000,
          });
          // Past the entrance animation, as in message-list-glass.spec.ts.
          await page.waitForTimeout(500);
          if (turn === 0) restingAt = await offset();
          else {
            // A question with more lines is taller, but starts at the same top.
            expect(Math.abs((await offset()) - restingAt)).toBeLessThan(2);
          }
          await expect(answer).toHaveAttribute("data-status", "done", {
            timeout: 20_000,
          });
        }
      });
    }
  }

  // One test per width: every page load takes seconds in coverage shards, and
  // both widths together overran the test timeout.
  for (const [width, height] of [
    [390, 844],
    [1280, 800],
  ]) {
    test(`a restored draft is as tall as a typed one at ${width}px`, async ({
      page,
    }) => {
      // Only a signed-in account has its draft held at the measured height.
      await openSignedIn(page, width, height);
      const field = page.getByTestId("composer-textarea");
      await field.fill("Keep this draft");
      const typed = (await settledBox(composerCard(page))).height;
      await expect
        .poll(() =>
          page.evaluate(() => localStorage.getItem("olune.prebootDraft")),
        )
        .toBe("Keep this draft");
      await page.reload();
      await waitForBootstrap(page);
      await expect(field).toHaveValue("Keep this draft");
      await expect
        .poll(async () => (await settledBox(composerCard(page))).height)
        .toBe(typed);
    });
  }
});
