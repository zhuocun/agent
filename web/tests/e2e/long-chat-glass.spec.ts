// Glass message list past 80 messages, where rows mount only near the screen.

import { expect, test, type Page } from "./coverage-fixture";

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
