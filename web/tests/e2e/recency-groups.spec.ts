// The chat list's date groups are counted from today, in both interfaces.
import { expect, test, type Page } from "./coverage-fixture";

import { gotoWithGlass } from "./glass-helpers";
import { waitForBootstrap } from "./helpers";

test.use({ timezoneId: "UTC" });

// Half past midnight, so that a chat from 40 minutes ago is yesterday's.
const NOW = "2026-06-15T00:30:00Z";
// None is from today: the newest chat must not stand in for today.
const CHATS = [
  ["1 day ago", "2026-06-14T23:50:00Z", "Yesterday"],
  ["7 days ago", "2026-06-08T00:10:00Z", "Previous 7 Days"],
  ["8 days ago", "2026-06-07T23:50:00Z", "Previous 30 Days"],
  ["30 days ago", "2026-05-16T00:10:00Z", "Previous 30 Days"],
  ["31 days ago", "2026-05-15T23:50:00Z", "Older"],
] as const;

async function listChats(
  page: Page,
  now: string = NOW,
  chats: ReadonlyArray<readonly [string, string, string]> = CHATS,
): Promise<void> {
  await page.clock.setFixedTime(new Date(now));
  await page.route("**/api/bootstrap", async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    body.conversations = chats.map(([title, updatedAt], i) => ({
      id: `00000000-0000-4000-8000-00000000000${i}`,
      title,
      updatedAt,
      isTemporary: false,
    }));
    await route.fulfill({ response, json: body });
  });
}

async function expectGroups(page: Page): Promise<void> {
  for (const [title, , group] of CHATS) {
    await expect(page.getByRole("list", { name: group })).toContainText(title);
  }
  await expect(page.getByRole("list", { name: "Today" })).toHaveCount(0);
}

test("the current sidebar groups chats by today's date", async ({ page }) => {
  await listChats(page);
  await page.goto("/");
  await waitForBootstrap(page);
  await expectGroups(page);
});

test("the glass sidebar groups chats by today's date", async ({ page }) => {
  await listChats(page);
  await gotoWithGlass(page);
  await waitForBootstrap(page);
  await expect(
    page.locator('[data-glass-mount="sidebar-glass"]'),
  ).toBeAttached();
  await expectGroups(page);
});

// The clocks in London went forward on 29 March 2026, so that day had 23 hours.
test.describe("across a clock change", () => {
  test.use({ timezoneId: "Europe/London" });

  for (const ui of ["current", "glass"] as const) {
    test(`the ${ui} sidebar calls the day before yesterday's`, async ({
      page,
    }) => {
      await listChats(page, "2026-03-30T12:00:00Z", [
        ["Clock change day", "2026-03-29T12:00:00Z", "Yesterday"],
      ]);
      if (ui === "glass") await gotoWithGlass(page);
      else await page.goto("/");
      await waitForBootstrap(page);
      if (ui === "glass") {
        await expect(
          page.locator('[data-glass-mount="sidebar-glass"]'),
        ).toBeAttached();
      }
      await expect(page.getByRole("list", { name: "Yesterday" })).toContainText(
        "Clock change day",
      );
    });
  }
});
