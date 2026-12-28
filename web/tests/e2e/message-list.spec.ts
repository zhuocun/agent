import { expect, test, type Page } from "./coverage-fixture";

import { BE_URL, waitForBootstrap } from "./helpers";

const LONG_CONVERSATION_ID = "22222222-2222-4222-8222-222222222222";

const DATA_POLICY = {
  trainsOnData: true,
  trainingDefault: "opt_out",
  dataResidency: "China",
  retentionDays: null,
  zeroDataRetentionAvailable: false,
  policyLabel: "DeepSeek policy",
};

function tier() {
  return {
    id: "auto",
    label: "Auto",
    description: "Auto tier",
    speedHint: "balanced",
    costHint: "medium",
    contextHint: "1M",
    modelLabel: "",
    supportsWebSearch: true,
    supportsAttachments: true,
    listPriceInPerM: 0,
    listPriceOutPerM: 0,
    providerId: "deepseek",
    providerLabel: "DeepSeek",
    providerRouteStatus: "available",
    defaultRouteEligible: true,
    dataPolicy: DATA_POLICY,
    providerOptions: [
      {
        providerId: "deepseek",
        label: "DeepSeek",
        status: "available",
        modelLabel: "",
        supportsWebSearch: true,
        supportsAttachments: true,
        listPriceInPerM: 0,
        listPriceOutPerM: 0,
        defaultRouteEligible: true,
        dataPolicy: DATA_POLICY,
      },
    ],
  };
}

function bootstrapPayload() {
  return {
    account: {
      name: "Guest",
      email: "",
      planLabel: "Free",
      byokEnabled: false,
      isAnonymous: true,
    },
    preferences: {
      defaultTierId: "auto",
      temporaryByDefault: false,
      trainingOptIn: false,
      sendOnEnter: true,
      autoExpandReasoning: false,
      telemetryEnabled: true,
      customInstructions: "",
      retentionDays: 30,
    },
    usage: {
      used: 0,
      limit: 1000,
      periodLabel: "this month",
      isByok: false,
    },
    modelTiers: [tier()],
    suggestions: [],
    conversations: [
      {
        id: LONG_CONVERSATION_ID,
        title: "Long history",
        updatedAt: "2026-01-01T00:00:00.000Z",
        isTemporary: false,
      },
    ],
  };
}

function longMessages() {
  return Array.from({ length: 180 }, (_, index) => {
    const createdAt = new Date(Date.UTC(2026, 0, 1, 0, 0, index)).toISOString();
    if (index % 2 === 0) {
      return {
        id: `user-${index}`,
        role: "user",
        parts: [
          {
            type: "text",
            text: `User prompt ${index}`,
          },
        ],
        createdAt,
      };
    }
    return {
      id: `assistant-${index}`,
      role: "assistant",
      parts: [
        {
          type: "reasoning",
          text:
            index % 12 === 1
              ? `Reasoning notes for ${index}\n\n- line one\n- line two\n- line three`
              : "",
          durationSec: 2,
        },
        {
          type: "text",
          text: `Assistant answer ${index}\n\n${"Detailed paragraph. ".repeat(
            index % 10 === 9 ? 14 : 2,
          )}`,
        },
      ],
      createdAt,
      status: "done",
    };
  });
}

async function openLongChat(
  page: Page,
  messages: ReturnType<typeof longMessages>,
) {
  await page.route(`${BE_URL}/api/bootstrap`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(bootstrapPayload()),
    });
  });
  await page.route(
    `${BE_URL}/api/conversations/${LONG_CONVERSATION_ID}`,
    async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          id: LONG_CONVERSATION_ID,
          title: "Long history",
          messages,
          selectedTierId: "auto",
          isTemporary: false,
        }),
      });
    },
  );

  await page.goto("/");
  await waitForBootstrap(page);
  await page.locator(`[data-conversation-id="${LONG_CONVERSATION_ID}"]`).click();
}

// Headings, lists, code and paragraphs of many lengths, the same on every run.
function unevenMessages() {
  let seed = 17;
  const next = (n: number) => ((seed = (seed * 48271) % 2147483647), seed % n);
  const words =
    "the list measures each row and keeps the thread steady while a reader moves through older answers with care".split(" ");
  const prose = (count: number) =>
    Array.from({ length: count }, () => words[next(words.length)]).join(" ") + ".";
  const block = () => {
    const kind = next(6);
    if (kind === 0) {
      return Array.from({ length: 2 + next(4) }, () => `- ${prose(3 + next(10))}`).join("\n");
    }
    if (kind === 1) {
      const code = Array.from({ length: 2 + next(8) }, (_, i) => `const v${i} = ${next(99)};`);
      return "```js\n" + code.join("\n") + "\n```";
    }
    return kind === 2 ? `## ${prose(3)}` : prose(5 + next(60));
  };
  return longMessages()
    .slice(0, 90)
    .map((message) => ({
      ...message,
      parts: [
        {
          type: "text",
          text:
            message.role === "user"
              ? prose(next(5) === 0 ? 30 + next(60) : 2 + next(14))
              : Array.from({ length: 1 + next(4) }, block).join("\n\n"),
        },
      ],
    }));
}

test.describe("message list virtualization", () => {
  test("long conversations window rows while preserving bottom-follow and jump-to-latest", async ({
    page,
  }) => {
    await openLongChat(page, longMessages());

    const rows = page.getByTestId("message-list-row");
    const messagesRegion = page.getByRole("region", { name: "Messages" });

    await expect(page.getByText("Assistant answer 179")).toBeVisible();
    await expect.poll(() => rows.count()).toBeLessThan(80);
    await expect.poll(() => rows.count()).toBeGreaterThan(0);

    await messagesRegion.evaluate((el) => {
      el.scrollTo({ top: 0, behavior: "auto" });
    });
    await expect(page.getByText("User prompt 0")).toBeVisible();
    await expect
      .poll(() => rows.count())
      .toBeLessThan(80);

    const jump = page.locator('button[aria-label="Jump to latest"]');
    await expect(jump).toHaveAttribute("aria-hidden", "false");
    await jump.click();

    await expect(page.getByText("Assistant answer 179")).toBeVisible();
    await expect(jump).toHaveAttribute("aria-hidden", "true");
    await expect.poll(() => rows.count()).toBeLessThan(80);
  });

  test("scrolling up a long conversation keeps the rows on screen in place", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await openLongChat(page, unevenMessages());
    await expect(page.getByTestId("message-list-row").last()).toHaveAttribute(
      "aria-posinset",
      "90",
    );
    await expect(page.locator("[data-markdown-pending]")).toHaveCount(0);

    const jumps = await page
      .getByRole("region", { name: "Messages" })
      .evaluate(async (el) => {
        const found: number[] = [];
        for (let step = 0; step < 400 && el.scrollTop > 0; step += 1) {
          const box = el.getBoundingClientRect();
          const middle = box.top + box.height / 2;
          const distance = (row: Element) =>
            Math.abs(row.getBoundingClientRect().top - middle);
          const [row] = [
            ...el.querySelectorAll('[data-testid="message-list-row"]'),
          ].sort((a, b) => distance(a) - distance(b));
          const top = row.getBoundingClientRect().top;
          const by = Math.min(130, el.scrollTop);
          el.scrollTop -= by;
          await new Promise((done) => setTimeout(done, 70));
          const off = row.getBoundingClientRect().top - top - by;
          // Rows are spaced 16 or 32 px and summed as 24.
          if (Math.abs(off) > 16) found.push(Math.round(off));
        }
        return found;
      });
    expect(jumps).toEqual([]);
  });
});
