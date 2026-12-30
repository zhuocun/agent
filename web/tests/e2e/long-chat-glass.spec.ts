// Glass message list past 80 messages, where rows mount only near the screen.

import { expect, test, type Locator, type Page } from "./coverage-fixture";

import { gotoWithGlass, holdScript } from "./glass-helpers";
import { BE_URL, reloadIntoConversation, waitForBootstrap } from "./helpers";

const TURNS = 45;
const NOTE = "Sending again replaces everything after this message.";

// Questions that wrap differently on a phone, and code blocks far from the
// 200 px placeholder Streamdown would give them off screen.
function question(turn: number): string {
  return `Question ${turn}: ${"how does this behave ".repeat(1 + (turn % 5))}`.trim();
}

function answer(turn: number, paragraphs: number, codeLines?: number): string {
  const code = Array.from(
    { length: codeLines ?? 2 + (turn % 4) * 8 },
    (_, line) => `const value${line} = ${turn};`,
  ).join("\n");
  const text = `Answer ${turn}. ${"More detail follows here. ".repeat(2 + (turn % 3))}`;
  return [...Array.from({ length: paragraphs }, () => text), "```js\n" + code + "\n```"].join(
    "\n\n",
  );
}

type LongChat = {
  turns?: number;
  firstAnswerParagraphs?: number;
  codeLines?: number;
};

// One real exchange, repeated in the response to each later read of the chat.
async function seedLongChat(
  page: Page,
  { turns = TURNS, firstAnswerParagraphs = 1, codeLines }: LongChat = {},
): Promise<string> {
  const made = await page.request.post(`${BE_URL}/api/conversations`, {
    data: { selectedTierId: "fast" },
  });
  expect(made.ok()).toBe(true);
  const { id } = (await made.json()) as { id: string };
  const sent = await page.request.post(`${BE_URL}/api/conversations/${id}/messages`, {
    data: { clientMessageId: crypto.randomUUID(), tierId: "fast", text: "Hello" },
  });
  expect(sent.ok()).toBe(true);
  await page.route(`**/api/conversations/${id}`, async (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    const response = await route.fetch();
    const body = (await response.json()) as {
      messages: Array<{ id: string; role: string; parts: Array<{ type: string }> }>;
    };
    const saved = body.messages;
    body.messages = Array.from({ length: turns }, (_, turn) =>
      saved.map((message) => ({
        ...message,
        id: `${message.id}-${turn}`,
        parts: [
          {
            type: "text",
            text:
              message.role === "user"
                ? question(turn)
                : answer(turn, turn === 0 ? firstAnswerParagraphs : 1, codeLines),
          },
        ],
      })),
    ).flat();
    await route.fulfill({ response, json: body });
  });
  return id;
}

// The page starts wide; `width` and `height` apply before the chat is opened.
async function openLongChat(
  page: Page,
  {
    width = 1280,
    height = 800,
    beforeReload,
    ...chat
  }: LongChat & {
    width?: number;
    height?: number;
    beforeReload?: () => Promise<void>;
  } = {},
): Promise<string> {
  await gotoWithGlass(page);
  await waitForBootstrap(page);
  const id = await seedLongChat(page, chat);
  await beforeReload?.();
  if (width < 768) {
    await page.setViewportSize({ width, height });
    await page.reload();
    await waitForBootstrap(page);
    await page.getByRole("button", { name: "Open sidebar" }).click();
    await page
      .locator(`[data-conversation-id="${id}"]`)
      .getByTestId("sidebar-conversation-link")
      .locator("visible=true")
      .click();
  } else {
    await reloadIntoConversation(page, id);
  }
  await expectChat(page, chat.turns ?? TURNS);
  return id;
}

async function expectChat(page: Page, turns: number): Promise<void> {
  await expect(page.getByTestId("message-list-row").first()).toHaveAttribute(
    "aria-setsize",
    String(turns * 2),
  );
  await expect(page.locator("[data-markdown-pending]")).toHaveCount(0);
}

for (const [name, width, height] of [
  ["wide", 1280, 800],
  ["phone", 390, 844],
] as const) {
  test(`scrolling up a long glass chat does not move the text on ${name}`, async ({
    page,
  }) => {
    test.setTimeout(120_000);
    // Open wide, where the chat list is in view, then take the size under test.
    await page.setViewportSize({ width: 1280, height: 800 });
    await openLongChat(page);
    await page.setViewportSize({ width, height });

    const moved = await page
      .getByRole("region", { name: "Messages" })
      .evaluate(async (el) => {
        const found: string[] = [];
        const heights = new Map<string, number>();
        const rows = () => [
          ...el.querySelectorAll<HTMLElement>('[data-testid="message-list-row"]'),
        ];
        // A row keeps the height it mounted with, so nothing below it moves.
        const check = (row: HTMLElement) => {
          const height = row.getBoundingClientRect().height;
          const id = row.dataset.messageId!;
          const before = heights.get(id);
          if (before !== undefined && Math.abs(height - before) > 1) {
            found.push(`${row.dataset.messageRole} row ${before} to ${height}`);
          }
          heights.set(id, height);
        };
        const observer = new MutationObserver(() => rows().forEach(check));
        observer.observe(el, { childList: true, subtree: true });
        for (let step = 0; step < 600 && el.scrollTop > 0; step += 1) {
          el.scrollTop -= Math.min(200, el.scrollTop);
          await new Promise((done) => setTimeout(done, 60));
          rows().forEach(check);
        }
        observer.disconnect();
        return { found: found.slice(0, 5), top: el.scrollTop };
      });
    expect(moved).toEqual({ found: [], top: 0 });
  });
}

// Distance from the end of the thread, and from the top of it.
async function place(page: Page): Promise<{ below: number; top: number }> {
  return page.getByRole("region", { name: "Messages" }).evaluate((el) => ({
    below: Math.round(el.scrollHeight - el.scrollTop - el.clientHeight),
    top: Math.round(el.scrollTop),
  }));
}

for (const [name, width, height] of [
  ["wide", 1280, 800],
  ["phone", 390, 844],
] as const) {
  test(`a long glass chat opens at its end on ${name}`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await openLongChat(page, { turns: 60, codeLines: 30, width, height });
    await expect.poll(async () => (await place(page)).below).toBeLessThan(2);
    await expect(page.getByTestId("message-list-row").last()).toHaveAttribute(
      "aria-posinset",
      "120",
    );
  });
}

type Recorded = Window & { scrollLog?: string[]; scrollEnd?: () => string };

// What the list did before a failure, to tell why a chat did not open at its
// end. It is printed, because a run that passes on retry uploads nothing.
async function recordScrolling(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const log: string[] = [];
    (window as Recorded).scrollLog = log;
    const list = '[role="region"][aria-label="Messages"]';
    const note = (text: string) => {
      log.push(`${Math.round(performance.now())} ${text}`);
      // Keep the first 200 and the last 200.
      if (log.length > 400) log.splice(200, 1);
    };
    const state = (el: Element) => {
      const rows = el.querySelectorAll('[data-testid="message-list-row"]');
      return `top=${Math.round(el.scrollTop)} height=${el.scrollHeight} view=${el.clientHeight} rows=${rows[0]?.getAttribute("aria-posinset")}-${rows[rows.length - 1]?.getAttribute("aria-posinset")} mark=${(el as HTMLElement).dataset.listTop}`;
    };
    const isList = (node: unknown): node is Element =>
      node instanceof Element && node.matches(list);
    const glassList = () =>
      document.querySelector('[data-glass-mount="message-list-glass"]') !== null;
    (window as Recorded).scrollEnd = () => {
      const el = document.querySelector(list);
      return `${el ? state(el) : "no list"} glass=${glassList()}`;
    };

    // Input on the list ends its hold on the end.
    for (const type of ["scroll", "wheel", "touchstart", "pointerdown", "keydown"]) {
      document.addEventListener(
        type,
        (event) => {
          const el = event.target instanceof Element ? event.target.closest(list) : null;
          if (el) note(`${type} ${state(el)}`);
        },
        { capture: true, passive: true },
      );
    }
    // The list's own scroll writes.
    const top = Object.getOwnPropertyDescriptor(Element.prototype, "scrollTop")!;
    Object.defineProperty(Element.prototype, "scrollTop", {
      ...top,
      set(this: Element, value: number) {
        if (isList(this)) note(`set scrollTop ${Math.round(value)}`);
        top.set!.call(this, value);
      },
    });
    const scrollTo = Element.prototype.scrollTo;
    Element.prototype.scrollTo = function (this: Element, ...args: unknown[]) {
      if (isList(this)) note(`scrollTo ${JSON.stringify(args)}`);
      Reflect.apply(scrollTo, this, args);
    } as typeof scrollTo;

    // Sizes of the content and the viewport, and the swap to the glass list.
    const sizes = new ResizeObserver((entries) => {
      const el = document.querySelector(list);
      const what = entries.map((entry) => (entry.target === el ? "viewport" : "content"));
      if (el) note(`resize ${what.join("+")} ${state(el)}`);
    });
    const seen = new WeakSet<Element>();
    let glass = false;
    new MutationObserver(() => {
      const el = document.querySelector(list);
      for (const node of [el, el?.querySelector('[role="list"]')]) {
        if (!node || seen.has(node)) continue;
        seen.add(node);
        sizes.observe(node, { box: "border-box" });
      }
      if (!glass && glassList()) {
        glass = true;
        note("glass list mounted");
      }
    }).observe(document, { childList: true, subtree: true });
  });
}

test.afterEach(async ({ page }, info) => {
  if (info.status === info.expectedStatus) return;
  const record = await page
    .evaluate(() => {
      const { scrollLog, scrollEnd } = window as Recorded;
      return scrollLog && { log: scrollLog.join("\n"), end: scrollEnd?.() };
    })
    .catch(() => undefined);
  if (!record) return;
  console.log(`SCROLL LOG ${info.title} (retry ${info.retry})\n${record.log}`);
  console.log(`SCROLL END ${record.end}`);
});

for (const [name, leave] of [
  [
    "a wheel",
    async (page: Page) => {
      await page.getByRole("region", { name: "Messages" }).hover();
      await page.mouse.wheel(0, -900);
    },
  ],
  // A screen reader scrolls without any input event on the page.
  [
    "a scroll with no input event",
    async (page: Page) => {
      await page.getByRole("region", { name: "Messages" }).evaluate((el) => {
        el.scrollTop -= 900;
      });
    },
  ],
  // A drag while late rows still move the end: the input is the only sign.
  [
    "a drag during late growth",
    async (page: Page) => {
      await page.getByRole("region", { name: "Messages" }).evaluate((el) => {
        el.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
        const row = [...el.querySelectorAll<HTMLElement>('[data-testid="message-list-row"]')].at(-1)!;
        row.style.paddingBottom = "300px";
        el.scrollTop -= 900;
      });
    },
  ],
] as const) {
  test(`an opened long glass chat stays where ${name} left it`, async ({ page }) => {
    await recordScrolling(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await openLongChat(page, { turns: 60, codeLines: 30 });
    await expect.poll(async () => (await place(page)).below).toBeLessThan(2);
    await leave(page);
    await expect.poll(async () => (await place(page)).below).toBeGreaterThan(600);
    await page.waitForTimeout(500);
    // Content that grows at the end would pull a held list down.
    await page
      .getByTestId("message-list-row")
      .last()
      .evaluate((row) => {
        (row as HTMLElement).style.paddingBottom = "300px";
      });
    await page.waitForTimeout(500);
    expect((await place(page)).below).toBeGreaterThan(900);
  });
}

// The glass list arrives after the old list is already showing a chat.
const LONG = { turns: 60, codeLines: 30 };

// Opens one long chat in the old list, with a second one in the sidebar.
async function openBeforeGlassList(page: Page) {
  await page.setViewportSize({ width: 1280, height: 800 });
  let release = async () => {};
  let second = "";
  await openLongChat(page, {
    ...LONG,
    beforeReload: async () => {
      second = await seedLongChat(page, { ...LONG, turns: 50 });
      release = await holdScript(page, "message-list-glass");
    },
  });
  const list = page.getByRole("region", { name: "Messages" });
  await stopped(page);
  expect(await list.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
  return {
    list,
    release: () => release(),
    other: page
      .locator(`[data-conversation-id="${second}"]`)
      .getByTestId("sidebar-conversation-link")
      .locator("visible=true"),
  };
}

// Waits until the list has stopped scrolling.
async function stopped(page: Page): Promise<void> {
  await page.getByRole("region", { name: "Messages" }).evaluate(async (el) => {
    let last = -1;
    let same = 0;
    while (same < 10) {
      await new Promise((done) => setTimeout(done, 50));
      same = el.scrollTop > 0 && el.scrollTop === last ? same + 1 : 0;
      last = el.scrollTop;
    }
  });
}

async function expectGlassListAtEnd(page: Page): Promise<void> {
  await expect(
    page.locator('[data-glass-mount="message-list-glass"]'),
  ).toBeAttached();
  await expect.poll(async () => (await place(page)).below).toBeLessThan(2);
}

test("a glass list that arrives over an open long chat shows its end", async ({
  page,
}) => {
  const { release } = await openBeforeGlassList(page);
  await release();
  await expectGlassListAtEnd(page);
});

test("another chat opens at its end after the glass list arrived over one", async ({
  page,
}) => {
  const { release, other } = await openBeforeGlassList(page);
  await release();
  await other.click();
  await expectChat(page, 50);
  await expectGlassListAtEnd(page);
});

test("a chat pressed as the glass list arrives does not get the old place", async ({
  page,
}) => {
  const { list, release, other } = await openBeforeGlassList(page);
  await list.evaluate((el) => {
    el.scrollTop = 5000;
  });
  await other.hover();
  await page.mouse.down();
  await release();
  await page.mouse.up();
  await expectChat(page, 50);
  await expectGlassListAtEnd(page);
});

test("a glass list that arrives after Jump to latest shows the end", async ({
  page,
}) => {
  const { list, release } = await openBeforeGlassList(page);
  await list.evaluate((el) => {
    el.scrollTop = 5000;
  });
  await page.getByRole("button", { name: "Jump to latest" }).click();
  await expect
    .poll(() => list.evaluate((el) => el.scrollTop))
    .toBeGreaterThan(5000);
  await stopped(page);
  await release();
  await expectGlassListAtEnd(page);
});

test("only the newest question keeps its options button in a long glass chat", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 800 });
  await openLongChat(page);
  const list = page.getByRole("region", { name: "Messages" });

  // Up to the top, then down, so rows mount from both ends of the window.
  const shown = await list.evaluate(async (el) => {
    const found = new Set<string>();
    const look = () => {
      for (const button of el.querySelectorAll<HTMLElement>(
        '[data-message-role="user"] .g-more',
      )) {
        if (getComputedStyle(button).opacity === "0") continue;
        found.add(button.closest<HTMLElement>("[data-message-id]")!.ariaPosInSet!);
      }
    };
    for (const direction of [-1, 1]) {
      for (let step = 0; step < 400; step += 1) {
        const before = el.scrollTop;
        el.scrollTop += direction * 400;
        await new Promise((done) => setTimeout(done, 60));
        look();
        if (el.scrollTop === before) break;
      }
    }
    return [...found];
  });
  // The second-last message is the newest question.
  expect(shown).toEqual([String(TURNS * 2 - 1)]);
});

test("editing an old question warns while later questions are unmounted", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  // An answer taller than the screen and its overscan together.
  await openLongChat(page, { firstAnswerParagraphs: 60 });
  const list = page.getByRole("region", { name: "Messages" });
  const first = page.getByRole("article", { name: "You" }).filter({ hasText: "Question 0:" });
  await expect(async () => {
    await list.evaluate((el) => {
      el.scrollTop = 0;
    });
    await expect(first).toBeVisible({ timeout: 500 });
  }).toPass();
  await expect(page.getByText("Question 1:")).toHaveCount(0);

  await first.hover();
  await first.getByRole("button", { name: "More actions" }).click();
  await page.getByRole("menuitem", { name: "Edit" }).click();
  await expect(page.getByText(NOTE)).toBeVisible();
});

// Where a row in the middle of the view is, to tell how far the text moves.
async function markText(list: Locator): Promise<() => Promise<number>> {
  const row = await list.evaluateHandle((el) => {
    const box = el.getBoundingClientRect();
    return [...el.querySelectorAll('[data-testid="message-list-row"]')].find(
      (node) => node.getBoundingClientRect().bottom > box.top + box.height / 2,
    )!;
  });
  const from = await row.evaluate((node) => node.getBoundingClientRect().top);
  return () => row.evaluate((node, top) => node.getBoundingClientRect().top - top, from);
}

// Each step is shorter than the distance at which the list still follows the
// end, so a list that goes back after a step never leaves it. Rows of a chat
// with more than 80 mount as the reader goes, which changes the height.
// 30 px is the longest step that the list could still take back.
for (const [name, width, height, turns, step] of [
  ["wide", 1280, 800, 10, 10],
  ["phone", 390, 844, 10, 10],
  ["wide", 1280, 800, 60, 10],
  ["phone", 390, 844, 60, 10],
  ["wide", 1280, 800, 60, 30],
] as const) {
  test(`a ${step} px wheel leaves the end of a ${turns}-turn glass chat on ${name}`, async ({
    page,
    browserName,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await openLongChat(page, { turns, codeLines: 30, width, height });
    const list = page.getByRole("region", { name: "Messages" });
    await stopped(page);
    expect((await place(page)).below).toBeLessThan(2);
    const moved = await markText(list);
    await list.hover();
    for (let done = 0; done < 120; done += step) {
      await page.mouse.wheel(0, -step);
      await page.waitForTimeout(60);
    }
    await page.waitForTimeout(500);
    // WebKit moved 90 to 120 px over ten runs of each 60-turn case, with no
    // scroll from the app: its scroll anchoring can swallow a wheel notch
    // while rows mount.
    const left = await moved();
    expect(left).toBeGreaterThanOrEqual(browserName === "webkit" ? 90 : 118);
    // Left alone, the reader stays off the end.
    await page.waitForTimeout(1000);
    expect(Math.abs((await moved()) - left)).toBeLessThanOrEqual(1);
    expect((await place(page)).below).toBeGreaterThan(48);
  });
}

test.describe("with touch", () => {
  test.use({ hasTouch: true });

  test("a slow drag leaves the end of a glass chat", async ({ page, browserName }) => {
    test.skip(browserName !== "chromium", "touch events are sent over CDP");
    await page.setViewportSize({ width: 1280, height: 800 });
    await openLongChat(page, { turns: 60, codeLines: 30, width: 390, height: 844 });
    await stopped(page);
    expect((await place(page)).below).toBeLessThan(2);
    const box = (await page.getByRole("region", { name: "Messages" }).boundingBox())!;
    const session = await page.context().newCDPSession(page);
    const x = box.x + box.width / 2;
    let y = box.y + box.height / 3;
    const touch = (type: "touchStart" | "touchMove" | "touchEnd") =>
      session.send("Input.dispatchTouchEvent", {
        type,
        touchPoints: type === "touchEnd" ? [] : [{ x, y }],
      });
    await touch("touchStart");
    for (let step = 0; step < 40; step += 1) {
      y += 3;
      await touch("touchMove");
      await page.waitForTimeout(50);
    }
    await touch("touchEnd");
    await page.waitForTimeout(500);
    // The browser takes some of the 120 px to tell a drag from a tap.
    expect((await place(page)).below).toBeGreaterThanOrEqual(80);
  });
});

// Safari before 27 has no scroll anchoring, so the list does it there.
test("without scroll anchoring, late growth above does not move the text", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const supports = CSS.supports.bind(CSS) as (...args: string[]) => boolean;
    CSS.supports = (...args: string[]) =>
      args[0] === "overflow-anchor" ? false : supports(...args);
    addEventListener("DOMContentLoaded", () => {
      const style = document.createElement("style");
      style.textContent = "* { overflow-anchor: none !important }";
      document.head.append(style);
    });
  });
  await page.setViewportSize({ width: 1280, height: 800 });
  await openLongChat(page, { turns: 60 });
  const list = page.getByRole("region", { name: "Messages" });
  await stopped(page);
  await list.evaluate((el) => {
    el.scrollTop -= 3000;
  });
  await page.waitForTimeout(500);

  // A mounted row wholly above the view grows, as a picture arriving would.
  const moved = await list.evaluate(async (el) => {
    const edge = el.getBoundingClientRect().top;
    const rows = [
      ...el.querySelectorAll<HTMLElement>('[data-testid="message-list-row"]'),
    ];
    const above = rows.findLast((row) => row.getBoundingClientRect().bottom < edge)!;
    const seen = rows.find((row) => row.getBoundingClientRect().top >= edge)!;
    const before = seen.getBoundingClientRect().top;
    const block = document.createElement("div");
    block.style.height = "300px";
    above.prepend(block);
    await new Promise((done) => setTimeout(done, 300));
    return Math.round(seen.getBoundingClientRect().top - before);
  });
  expect(Math.abs(moved)).toBeLessThanOrEqual(1);
});
