// Glass message list past 80 messages, where rows mount only near the screen.

import { expect, test, type Page } from "./coverage-fixture";

import { gotoWithGlass } from "./glass-helpers";
import { BE_URL, reloadIntoConversation, waitForBootstrap } from "./helpers";

const TURNS = 45;
const NOTE = "Sending again replaces everything after this message.";

// Questions that wrap differently on a phone, and code blocks far from the
// 200 px placeholder Streamdown would give them off screen.
function question(turn: number): string {
  return `Question ${turn}: ${"how does this behave ".repeat(1 + (turn % 5))}`.trim();
}

function answer(turn: number, paragraphs = 1): string {
  const code = Array.from(
    { length: 2 + (turn % 4) * 8 },
    (_, line) => `const value${line} = ${turn};`,
  ).join("\n");
  const text = `Answer ${turn}. ${"More detail follows here. ".repeat(2 + (turn % 3))}`;
  return [...Array.from({ length: paragraphs }, () => text), "```js\n" + code + "\n```"].join(
    "\n\n",
  );
}

// One real exchange, repeated in the response to the next read of the chat.
async function openLongChat(page: Page, firstAnswerParagraphs = 1): Promise<void> {
  await gotoWithGlass(page);
  await waitForBootstrap(page);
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
    body.messages = Array.from({ length: TURNS }, (_, turn) =>
      saved.map((message) => ({
        ...message,
        id: `${message.id}-${turn}`,
        parts: [
          {
            type: "text",
            text:
              message.role === "user"
                ? question(turn)
                : answer(turn, turn === 0 ? firstAnswerParagraphs : 1),
          },
        ],
      })),
    ).flat();
    await route.fulfill({ response, json: body });
  });
  await reloadIntoConversation(page, id);
  await expect(page.getByTestId("message-list-row").last()).toHaveAttribute(
    "aria-posinset",
    String(TURNS * 2),
  );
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
  await openLongChat(page, 60);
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
