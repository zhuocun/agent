import { inflateSync } from "node:zlib";

import { expect, test } from "./coverage-fixture";

import { BE_URL, waitForBootstrap } from "./helpers";

const LONG_CONVERSATION_ID = "33333333-3333-4333-8333-333333333333";

test.describe("print the live conversation", () => {
  test("print hides chrome and includes every virtualized message", async ({
    page,
  }) => {
    const messages = Array.from({ length: 90 }, (_, index) => {
      const createdAt = new Date(Date.UTC(2026, 0, 1, 0, 0, index)).toISOString();
      if (index % 2 === 0) {
        return {
          id: `user-${index}`,
          role: "user",
          parts: [{ type: "text", text: `Print user ${index}` }],
          createdAt,
        };
      }
      return {
        id: `assistant-${index}`,
        role: "assistant",
        parts: [{ type: "text", text: `Print assistant ${index}` }],
        createdAt,
        status: "done",
      };
    });

    await page.route("**/api/bootstrap", async (route) => {
      const response = await route.fetch();
      const body = (await response.json()) as {
        conversations: Array<Record<string, unknown>>;
      };
      body.conversations = [
        {
          id: LONG_CONVERSATION_ID,
          title: "Print history",
          updatedAt: "2026-01-01T00:00:00.000Z",
          isTemporary: false,
        },
      ];
      await route.fulfill({ response, json: body });
    });
    await page.route(
      `${BE_URL}/api/conversations/${LONG_CONVERSATION_ID}`,
      async (route) => {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            id: LONG_CONVERSATION_ID,
            title: "Print history",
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
    await expect(page.getByText("Print assistant 89")).toBeVisible();
    await expect
      .poll(() => page.getByTestId("message-list-row").count())
      .toBeLessThan(80);

    // Keep print media applied until the header actually hides.
    await expect
      .poll(async () => {
        await page.emulateMedia({ media: "print" });
        return page.locator("header").evaluate((el) => getComputedStyle(el).display);
      })
      .toBe("none");
    await expect(page.getByTestId("composer-textarea")).toBeHidden();
    await expect(page.getByText("Print user 0")).toBeVisible();
    await expect(page.getByText("Print assistant 89")).toBeVisible();
    await expect
      .poll(() => page.getByTestId("message-list-row").count())
      .toBe(90);

    const pdf = await page.pdf({ printBackground: true });
    expect(pdf.byteLength).toBeGreaterThan(1000);
    const printed = extractPdfText(pdf);
    expect(printed).toContain("Print user 0");
    expect(printed).toContain("Print assistant 89");
    expect(printed).not.toContain("Message Olune");
  });
});


function extractPdfText(pdf: Buffer): string {
  const raw = pdf.toString("latin1");
  const streams: string[] = [];
  const streamPattern = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
  let match: RegExpExecArray | null = streamPattern.exec(raw);
  while (match) {
    const payload = Buffer.from(match[1], "latin1");
    try {
      streams.push(inflateSync(payload).toString("latin1"));
    } catch {
      streams.push(match[1]);
    }
    match = streamPattern.exec(raw);
  }
  const cmap = new Map<number, string>();
  for (const stream of streams) {
    for (const block of stream.matchAll(
      /(\d+)\s+beginbfchar([\s\S]*?)endbfchar/g,
    )) {
      for (const item of block[2].matchAll(
        /<([0-9A-Fa-f]{4})>\s*<([0-9A-Fa-f]{4})>/g,
      )) {
        cmap.set(
          parseInt(item[1], 16),
          String.fromCharCode(parseInt(item[2], 16)),
        );
      }
    }
    for (const block of stream.matchAll(
      /(\d+)\s+beginbfrange([\s\S]*?)endbfrange/g,
    )) {
      for (const range of block[2].matchAll(
        /<([0-9A-Fa-f]{4})>\s*<([0-9A-Fa-f]{4})>\s*<([0-9A-Fa-f]{4})>/g,
      )) {
        const start = parseInt(range[1], 16);
        const end = parseInt(range[2], 16);
        const unicode = parseInt(range[3], 16);
        for (let code = start; code <= end; code += 1) {
          cmap.set(code, String.fromCharCode(unicode + (code - start)));
        }
      }
    }
  }
  let text = "";
  for (const stream of streams) {
    // Chromium subsets some fonts as one CID per Tj, and others as one hex
    // string that holds every CID in the run. Decode both, plus TJ arrays.
    if (stream.includes("begincmap")) continue;
    for (const glyph of stream.matchAll(/<([0-9A-Fa-f\s]+)>\s*Tj/g)) {
      text += decodeCidHex(glyph[1], cmap);
    }
    for (const array of stream.matchAll(/\[([\s\S]*?)\]\s*TJ/g)) {
      for (const glyph of array[1].matchAll(/<([0-9A-Fa-f\s]+)>/g)) {
        text += decodeCidHex(glyph[1], cmap);
      }
    }
  }
  return text;
}

function decodeCidHex(hex: string, cmap: Map<number, string>): string {
  const clean = hex.replace(/\s+/g, "");
  let text = "";
  for (let index = 0; index + 3 < clean.length; index += 4) {
    text += cmap.get(parseInt(clean.slice(index, index + 4), 16)) ?? "";
  }
  return text;
}
