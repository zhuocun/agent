// The new UI's New Chat joins the project the list is filtered by.

import { expect, test, type Page, type Request } from "./coverage-fixture";

import {
  gotoWithGlass,
  hideNextDevOverlay,
  waitForGlassAreas,
} from "./glass-helpers";
import {
  BE_URL,
  createAccount,
  modelModeTrigger,
  openFromSidebar,
  waitForBootstrap,
} from "./helpers";

const FLASH = "deepseek-flash";
const V4_PRO = "deepseek-v4-pro";

type Project = { id: string; name: string };

const row = (page: Page) => page.getByTestId("composer-project");
const removeButton = (page: Page) => page.getByTestId("composer-project-remove");
const field = (page: Page) => page.getByTestId("composer-textarea");
const said = (page: Page, text: string) =>
  page.locator(".g-composer-card .g-composer-live").filter({ hasText: text });
const phone = (page: Page) => (page.viewportSize()?.width ?? 1280) < 768;

async function makeProject(
  page: Page,
  name: string,
  settings: { defaultModelId?: string; retentionDays?: number } = {},
): Promise<Project> {
  const response = await page.request.post(`${BE_URL}/api/projects`, {
    data: { name, ...settings },
  });
  expect(response.ok()).toBe(true);
  return (await response.json()) as Project;
}

async function makeChat(page: Page, data: object = {}): Promise<string> {
  const created = await page.request.post(`${BE_URL}/api/conversations`, {
    data: { selectedModelId: FLASH, ...data },
  });
  expect(created.ok()).toBe(true);
  const id = (await created.json()).id as string;
  const sent = await page.request.post(
    `${BE_URL}/api/conversations/${id}/messages`,
    {
      data: {
        clientMessageId: crypto.randomUUID(),
        modelId: FLASH,
        text: "an earlier question",
      },
    },
  );
  expect(sent.ok()).toBe(true);
  return id;
}

async function ready(page: Page): Promise<void> {
  await waitForBootstrap(page);
  await expect(page.locator('[data-glass-mount="composer-glass"]')).toBeAttached();
  await expect(
    page.locator('[data-glass-mount="model-mode-picker-glass"]'),
  ).toBeAttached();
  await waitForGlassAreas(page);
}

async function start(page: Page, path = "/"): Promise<void> {
  await hideNextDevOverlay(page);
  await gotoWithGlass(page, path);
  await ready(page);
}

async function saveDefaultModel(page: Page, modelId: string, tierId: string) {
  const { preferences } = await (
    await page.request.get(`${BE_URL}/api/bootstrap`)
  ).json();
  const saved = await page.request.put(`${BE_URL}/api/preferences`, {
    data: { ...preferences, defaultTierId: tierId, defaultModelId: modelId },
  });
  expect(saved.ok()).toBe(true);
}

// An account with one project, "Atlas", on the page.
async function withAtlas(
  page: Page,
  settings: { defaultModelId?: string; retentionDays?: number } = {},
): Promise<Project> {
  await createAccount(page);
  const atlas = await makeProject(page, "Atlas", settings);
  await start(page);
  return atlas;
}

async function openList(page: Page): Promise<void> {
  const filter = page.getByRole("button", { name: "Filter chats" });
  if (!(await filter.isVisible())) {
    await page.getByRole("button", { name: "Open sidebar" }).click();
  }
  await expect(filter).toBeVisible();
}

async function closeList(page: Page): Promise<void> {
  if (phone(page)) {
    await page.getByRole("button", { name: "Back to chat" }).click();
  } else {
    await page.locator("[data-sidebar-collapse]").click();
  }
}

async function filterBy(page: Page, name: string): Promise<void> {
  await openList(page);
  await page.getByRole("button", { name: "Filter chats" }).click();
  await page.getByRole("menuitem", { name, exact: true }).click();
}

async function listNewChat(page: Page): Promise<void> {
  await openList(page);
  if (phone(page)) {
    await page
      .getByRole("dialog", { name: "Chats" })
      .getByRole("button", { name: "New chat", exact: true })
      .click();
  } else {
    await page.getByTestId("sidebar-new-chat").click();
  }
  await expect(field(page)).toBeVisible();
}

const isCreate = (request: Request) =>
  request.method() === "POST" &&
  new URL(request.url()).pathname === "/api/conversations";

// The control for a case where nothing joins: under the filter, something does.
async function expectFilterJoins(page: Page, name = "Atlas"): Promise<void> {
  await filterBy(page, name);
  await listNewChat(page);
  await expect(row(page)).toHaveText(`New chat in ${name}`);
}

// Sends, and returns the body that created the chat.
async function sendFirst(page: Page, text = "hello") {
  const request = page.waitForRequest(isCreate);
  await field(page).fill(text);
  await page.getByTestId("composer-send").click();
  return (await request).postDataJSON() as {
    projectId?: string;
    selectedModelId?: string;
    selectedTierId?: string;
    isTemporary?: boolean;
  };
}

async function answered(page: Page): Promise<void> {
  await expect(page.getByTestId("assistant-message").last()).toHaveAttribute(
    "data-status",
    "done",
  );
}

async function attach(page: Page): Promise<void> {
  await page.locator('input[type="file"]').first().setInputFiles({
    name: "notes.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("some notes"),
  });
  await expect(page.locator(".g-composer-chip")).toHaveCount(1);
}

// V4 Pro as a model that takes no files.
async function proTakesNoFiles(page: Page): Promise<void> {
  await page.route("**/api/bootstrap", async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    for (const model of body.models) {
      if (model.id === V4_PRO) {
        model.supportsAttachments = false;
        model.supportsVision = false;
      }
    }
    await route.fulfill({ response, json: body });
  });
}

test.describe("new chat in a project", () => {
  for (const width of [390, 1280]) {
    test(`New Chat in the filtered list joins the project at ${width}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 844 });
      const atlas = await withAtlas(page);
      await filterBy(page, "Atlas");
      await listNewChat(page);
      await expect(row(page)).toHaveText("New chat in Atlas");
      await expect(said(page, "New chat in Atlas.")).toHaveCount(1);
      expect((await sendFirst(page)).projectId).toBe(atlas.id);
      await answered(page);
      await expect(row(page)).toHaveCount(0);
    });
  }

  test("the toolbar, the shortcut and the palette join with the list hidden", async ({
    page,
  }) => {
    const atlas = await withAtlas(page);
    await filterBy(page, "Atlas");
    await closeList(page);
    const ways = [
      () =>
        page
          .locator('header[aria-label="Chat toolbar"]')
          .getByRole("button", { name: "New chat" })
          .click(),
      () => page.keyboard.press("ControlOrMeta+Shift+O"),
      async () => {
        await page.keyboard.press("ControlOrMeta+k");
        await page.getByPlaceholder("Search actions & chats…").fill("New chat");
        await page.getByRole("option", { name: /^New chat/ }).first().click();
      },
    ];
    for (const press of ways) {
      await press();
      await expect(row(page)).toHaveText("New chat in Atlas");
      await removeButton(page).click();
      await expect(row(page)).toHaveCount(0);
    }
    await ways[0]!();
    expect((await sendFirst(page)).projectId).toBe(atlas.id);
  });

  test("a project chat that is open doesn't pass its project on", async ({
    page,
  }) => {
    await createAccount(page);
    const atlas = await makeProject(page, "Atlas");
    const chat = await makeChat(page, { projectId: atlas.id });
    await start(page);
    await expectFilterJoins(page);
    await filterBy(page, "All Chats");
    await openFromSidebar(page, chat);
    await listNewChat(page);
    await expect(row(page)).toHaveCount(0);
    expect((await sendFirst(page)).projectId).toBeUndefined();
  });

  test("a branch of a project chat stays in the project", async ({ page }) => {
    await createAccount(page);
    const atlas = await makeProject(page, "Atlas");
    const chat = await makeChat(page, { projectId: atlas.id });
    await start(page);
    await expectFilterJoins(page);
    await openFromSidebar(page, chat);
    const branched = page.waitForResponse(
      (response) => response.url().endsWith(`/${chat}/branch`),
    );
    const answer = page.getByTestId("assistant-message").last();
    await answer.hover();
    await answer.getByRole("button", { name: "More actions" }).click();
    await page.getByTestId("branch").click();
    expect((await (await branched).json()).projectId).toBe(atlas.id);
    await expect(row(page)).toHaveCount(0);
  });

  test("All Chats, Archive, a tag and a searched project don't join", async ({
    page,
  }) => {
    await createAccount(page);
    await makeProject(page, "Atlas");
    const tag = await page.request.post(`${BE_URL}/api/tags`, {
      data: { name: "Later" },
    });
    expect(tag.ok()).toBe(true);
    await start(page);
    for (const name of ["All Chats", "Archive", "Later"]) {
      await expectFilterJoins(page);
      await filterBy(page, name);
      await listNewChat(page);
      await expect(row(page)).toHaveCount(0);
    }
    await filterBy(page, "All Chats");
    await page.keyboard.press("ControlOrMeta+k");
    await page.getByTestId("palette-filter-toggle").click();
    await page.getByTestId("search-filter-project").selectOption({ label: "Atlas" });
    await page.keyboard.press("Escape");
    await listNewChat(page);
    await expect(row(page)).toHaveCount(0);
    expect((await sendFirst(page)).projectId).toBeUndefined();
  });

  test("New Chat follows the filter as it is changed or cleared, with that project's defaults", async ({
    page,
  }) => {
    await createAccount(page);
    const atlas = await makeProject(page, "Atlas", {
      defaultModelId: V4_PRO,
      retentionDays: 30,
    });
    const birch = await makeProject(page, "Birch", { retentionDays: 90 });
    await start(page);

    await filterBy(page, "Atlas");
    await listNewChat(page);
    await expect(row(page)).toHaveText("New chat in AtlasKept for 30 days");
    await expect(modelModeTrigger(page)).toContainText("V4 Pro");

    await filterBy(page, "Birch");
    await listNewChat(page);
    await expect(row(page)).toHaveText("New chat in BirchKept for 90 days");
    await expect(modelModeTrigger(page)).toContainText("V4.1 Flash");

    await filterBy(page, "All Chats");
    await listNewChat(page);
    await expect(row(page)).toHaveCount(0);

    await filterBy(page, "Birch");
    await listNewChat(page);
    const first = await sendFirst(page);
    expect(first.projectId).toBe(birch.id);
    expect(first.selectedModelId).toBe(FLASH);
    await answered(page);

    await filterBy(page, "Atlas");
    await listNewChat(page);
    const second = await sendFirst(page, "again");
    expect(second.projectId).toBe(atlas.id);
    expect(second.selectedModelId).toBe(V4_PRO);
  });

  test("changing the filter leaves the empty chat that is open as it is", async ({
    page,
  }) => {
    const atlas = await withAtlas(page);
    await listNewChat(page);
    await filterBy(page, "Atlas");
    await expect(row(page)).toHaveCount(0);
    await listNewChat(page);
    await expect(row(page)).toBeVisible();
    await filterBy(page, "All Chats");
    await expect(row(page)).toBeVisible();
    expect((await sendFirst(page)).projectId).toBe(atlas.id);
  });

  test("an unsent draft keeps its project, and New Chat under a filter moves it", async ({
    page,
  }) => {
    await createAccount(page);
    const atlas = await makeProject(page, "Atlas");
    const chat = await makeChat(page);
    await start(page);
    // Written outside a project, then moved into one.
    await field(page).fill("a draft");
    await filterBy(page, "Atlas");
    await listNewChat(page);
    await expect(row(page)).toBeVisible();
    await expect(field(page)).toHaveValue("a draft");
    // Without a filter it stays where it is, through New Chat and another chat.
    await filterBy(page, "All Chats");
    await listNewChat(page);
    await expect(row(page)).toBeVisible();
    await openFromSidebar(page, chat);
    await expect(row(page)).toHaveCount(0);
    await page.getByTestId("sidebar-draft-link").click();
    await expect(field(page)).toHaveValue("a draft");
    await expect(row(page)).toBeVisible();
    expect((await sendFirst(page, "a draft")).projectId).toBe(atlas.id);
  });

  test("switching chats without a draft drops the project", async ({ page }) => {
    await createAccount(page);
    await makeProject(page, "Atlas");
    const chat = await makeChat(page);
    await start(page);
    await filterBy(page, "Atlas");
    await listNewChat(page);
    await expect(row(page)).toBeVisible();
    await filterBy(page, "All Chats");
    await openFromSidebar(page, chat);
    await page.keyboard.press("ControlOrMeta+Shift+O");
    await expect(field(page)).toBeVisible();
    await expect(row(page)).toHaveCount(0);
  });

  for (const draft of ["", "unsent"]) {
    test(`after a delete the empty chat ${draft ? "keeps the draft's project" : "joins nothing"}`, async ({
      page,
    }) => {
      await createAccount(page);
      const atlas = await makeProject(page, "Atlas");
      const chat = await makeChat(page, { projectId: atlas.id });
      await start(page);
      await expectFilterJoins(page);
      if (draft) await field(page).fill(draft);
      await openFromSidebar(page, chat);
      await page.keyboard.press("ControlOrMeta+k");
      await page.getByPlaceholder("Search actions & chats…").fill("Delete current");
      await page.getByRole("option", { name: /Delete current chat/ }).click();
      await page
        .getByRole("dialog")
        .getByRole("button", { name: /^Delete/ })
        .click();
      await expect(page.getByTestId("user-message-text")).toHaveCount(0);
      if (draft) {
        await expect(field(page)).toHaveValue(draft);
        await expect(row(page)).toBeVisible();
      } else {
        await expect(field(page)).toHaveValue("");
        await expect(row(page)).toHaveCount(0);
      }
    });
  }

  test("the empty chat after a bulk delete joins nothing", async ({ page }) => {
    await createAccount(page);
    const atlas = await makeProject(page, "Atlas");
    const chat = await makeChat(page, { projectId: atlas.id });
    await start(page);
    await expectFilterJoins(page);
    await openFromSidebar(page, chat);
    await page.getByRole("button", { name: "More", exact: true }).click();
    await page.getByTestId("sidebar-select-toggle").click();
    await page
      .locator(`[data-conversation-id="${chat}"]`)
      .getByTestId("sidebar-conversation-link")
      .click();
    await page.getByTestId("sidebar-bulk-delete").click();
    await page.getByTestId("sidebar-bulk-delete-confirm").click();
    await expect(page.getByTestId("user-message-text")).toHaveCount(0);
    await expect(field(page)).toHaveValue("");
    await expect(row(page)).toHaveCount(0);
  });

  test("the project's model shows before sending and goes with the chat", async ({
    page,
  }) => {
    const atlas = await withAtlas(page, {
      defaultModelId: V4_PRO,
      retentionDays: 30,
    });
    await expect(modelModeTrigger(page)).toContainText("V4.1 Flash");
    await filterBy(page, "Atlas");
    await listNewChat(page);
    await expect(modelModeTrigger(page)).toContainText("V4 Pro");
    await expect(row(page)).toHaveText("New chat in AtlasKept for 30 days");
    await expect(
      said(page, "New chat in Atlas. Kept for 30 days. Uses V4 Pro."),
    ).toHaveCount(1);
    const body = await sendFirst(page);
    expect(body.selectedModelId).toBe(V4_PRO);
    expect(body.projectId).toBe(atlas.id);
  });

  test("X removes the project, and its model with it", async ({ page }) => {
    await withAtlas(page, { defaultModelId: V4_PRO });
    await filterBy(page, "Atlas");
    await listNewChat(page);
    await field(page).fill("typing");
    await expect(removeButton(page)).toHaveAccessibleName("Remove from Atlas");
    await removeButton(page).click();
    await expect(row(page)).toHaveCount(0);
    // A press keeps the field focused.
    await expect(field(page)).toBeFocused();
    await expect(said(page, "Not in Atlas. Uses V4.1 Flash.")).toHaveCount(1);
    await expect(modelModeTrigger(page)).toContainText("V4.1 Flash");
    const body = await sendFirst(page, "typing");
    expect(body.projectId).toBeUndefined();
    expect(body.selectedModelId).toBe(FLASH);
  });

  for (const width of [390, 1280]) {
    test(`X from the keyboard moves focus on at ${width}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await withAtlas(page);
      await filterBy(page, "Atlas");
      await listNewChat(page);
      await removeButton(page).focus();
      await page.keyboard.press("Enter");
      await expect(row(page)).toHaveCount(0);
      await expect(
        width < 768 ? page.getByTestId("composer-more-actions") : field(page),
      ).toBeFocused();
    });
  }

  test("a model picked by hand stays when the project goes", async ({ page }) => {
    await withAtlas(page, { defaultModelId: V4_PRO });
    await filterBy(page, "Atlas");
    await listNewChat(page);
    await modelModeTrigger(page).click();
    await page.getByTestId(`model-option-${FLASH}`).click();
    await page.keyboard.press("Escape");
    await modelModeTrigger(page).click();
    await page.getByTestId(`model-option-${V4_PRO}`).click();
    await page.keyboard.press("Escape");
    await removeButton(page).click();
    await expect(modelModeTrigger(page)).toContainText("V4 Pro");
    expect((await sendFirst(page)).selectedModelId).toBe(V4_PRO);
  });

  test("a project never costs an attached file", async ({ page }) => {
    await proTakesNoFiles(page);
    await withAtlas(page, { defaultModelId: V4_PRO });
    await attach(page);
    await filterBy(page, "Atlas");
    await listNewChat(page);
    await expect(row(page)).toBeVisible();
    await expect(modelModeTrigger(page)).toContainText("V4.1 Flash");
    await expect(page.locator(".g-composer-chip")).toHaveCount(1);
  });

  test("removing the project keeps a model that can read the file", async ({
    page,
  }) => {
    await proTakesNoFiles(page);
    await createAccount(page);
    await makeProject(page, "Atlas", { defaultModelId: FLASH });
    await start(page);
    // Settings says V4 Pro.
    await saveDefaultModel(page, V4_PRO, "pro");
    await page.reload();
    await ready(page);
    await filterBy(page, "Atlas");
    await listNewChat(page);
    await attach(page);
    await removeButton(page).click();
    await expect(row(page)).toHaveCount(0);
    await expect(modelModeTrigger(page)).toContainText("V4.1 Flash");
    await expect(page.locator(".g-composer-chip")).toHaveCount(1);
  });

  test("Temporary Chat and Compare hide the line and give it back", async ({
    page,
  }) => {
    const atlas = await withAtlas(page);
    await filterBy(page, "Atlas");
    await listNewChat(page);
    const temporary = page.getByRole("button", { name: "Temporary chat" });
    await temporary.click();
    await expect(temporary).toHaveAttribute("aria-pressed", "true");
    await expect(row(page)).toHaveCount(0);
    await temporary.click();
    await expect(row(page)).toBeVisible();
    await page.getByRole("button", { name: "Compare models" }).click();
    await expect(page.getByTestId("compare-view")).toBeVisible();
    await expect(row(page)).toHaveCount(0);
    await page.getByRole("button", { name: "Close Compare" }).click();
    await expect(row(page)).toBeVisible();
    expect((await sendFirst(page)).projectId).toBe(atlas.id);
  });

  // Temporary Chat follows Settings and the project has its own default, so
  // either switch can move to a model that takes no files.
  const notice = (page: Page) =>
    page.getByText("Attachments were removed", { exact: false });

  test("turning Temporary Chat on never costs an attached file", async ({
    page,
  }) => {
    await proTakesNoFiles(page);
    await createAccount(page);
    await makeProject(page, "Atlas", { defaultModelId: FLASH });
    await saveDefaultModel(page, V4_PRO, "pro");
    await start(page);
    await filterBy(page, "Atlas");
    await listNewChat(page);
    await attach(page);
    const temporary = page.getByRole("button", { name: "Temporary chat" });
    await temporary.click();
    await expect(temporary).toHaveAttribute("aria-pressed", "true");
    // Long enough for the composer to have dropped a file it can't send.
    await page.waitForTimeout(1000);
    await expect(notice(page)).toHaveCount(0);
    await temporary.click();
    await expect(row(page)).toBeVisible();
    await page.waitForTimeout(1000);
    await expect(page.locator(".g-composer-chip")).toHaveCount(1);
    await expect(modelModeTrigger(page)).toContainText("V4.1 Flash");
  });

  test("turning Temporary Chat off never costs an attached file", async ({
    page,
  }) => {
    await proTakesNoFiles(page);
    await createAccount(page);
    await makeProject(page, "Atlas", { defaultModelId: V4_PRO });
    await start(page);
    await filterBy(page, "Atlas");
    await listNewChat(page);
    // A model picked by hand, for a file the project's model can't read.
    await modelModeTrigger(page).click();
    await page.getByTestId(`model-option-${FLASH}`).click();
    await page.keyboard.press("Escape");
    await attach(page);
    const temporary = page.getByRole("button", { name: "Temporary chat" });
    await temporary.click();
    await expect(temporary).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator(".g-composer-chip")).toHaveCount(0);
    await temporary.click();
    await expect(row(page)).toBeVisible();
    await page.waitForTimeout(1000);
    await expect(page.locator(".g-composer-chip")).toHaveCount(1);
    await expect(modelModeTrigger(page)).toContainText("V4.1 Flash");
  });

  test("a temporary chat is sent outside the project", async ({ page }) => {
    await withAtlas(page);
    await filterBy(page, "Atlas");
    await listNewChat(page);
    await page.getByRole("button", { name: "Temporary chat" }).click();
    await expect(row(page)).toHaveCount(0);
    const body = await sendFirst(page);
    expect(body.isTemporary).toBe(true);
    expect(body.projectId).toBeUndefined();
  });

  test("a reload keeps the project only with its draft", async ({ page }) => {
    const atlas = await withAtlas(page);
    await filterBy(page, "Atlas");
    await listNewChat(page);
    await page.reload();
    await ready(page);
    await expect(row(page)).toHaveCount(0);

    await filterBy(page, "Atlas");
    await listNewChat(page);
    const stored = page.waitForFunction(() =>
      localStorage.getItem("olune.prebootDraft"),
    );
    await field(page).fill("kept across a reload");
    await stored;
    await page.waitForTimeout(600); // The draft store writes after a pause.
    await page.reload();
    await ready(page);
    await expect(field(page)).toHaveValue("kept across a reload");
    await expect(row(page)).toBeVisible();
    expect((await sendFirst(page, "kept across a reload")).projectId).toBe(
      atlas.id,
    );
  });

  test("creating an account keeps the project, another account doesn't get it", async ({
    page,
  }) => {
    await start(page);
    await makeProject(page, "Atlas");
    await page.reload();
    await ready(page);
    await filterBy(page, "Atlas");
    await listNewChat(page);
    await field(page).fill("a guest's draft");
    await page.waitForTimeout(600);
    await createAccount(page);
    await page.reload();
    await ready(page);
    await expect(row(page)).toBeVisible();
    await page.context().clearCookies();
    await createAccount(page);
    await page.reload();
    await ready(page);
    await expect(row(page)).toHaveCount(0);
  });

  test("signing out forgets the project", async ({ page }) => {
    await withAtlas(page);
    await filterBy(page, "Atlas");
    await listNewChat(page);
    await field(page).fill("a draft");
    const key = () =>
      page.evaluate(() => localStorage.getItem("olune.newChatProject"));
    await expect.poll(key).not.toBeNull();
    await page.getByRole("button", { name: "Account menu" }).click();
    await page.getByRole("menuitem", { name: /sign out/i }).click();
    await expect.poll(key).toBeNull();
  });

  test("a project deleted here takes its line and leaves the text", async ({
    page,
  }) => {
    const atlas = await withAtlas(page);
    await filterBy(page, "Atlas");
    await listNewChat(page);
    await field(page).fill("still here");
    // A refused delete puts the line back.
    let refuse = true;
    await page.route(`**/api/projects/${atlas.id}`, async (route) => {
      if (route.request().method() === "DELETE" && refuse) {
        await route.fulfill({
          status: 500,
          json: {
            error: {
              code: "INTERNAL",
              severity: "error",
              title: "Not deleted",
              body: "",
            },
          },
        });
      } else await route.continue();
    });
    const remove = async () => {
      await page
        .getByTestId("sidebar-projects")
        .getByRole("button", { name: "Delete" })
        .click();
      await page.getByTestId("sidebar-project-delete-confirm").click();
    };
    await page.getByRole("button", { name: "More", exact: true }).click();
    await page.getByTestId("sidebar-collections-toggle").click();
    await remove();
    await expect(page.getByText("Not deleted").first()).toBeVisible();
    await expect(row(page)).toBeVisible();
    refuse = false;
    await remove();
    await expect(row(page)).toHaveCount(0);
    await expect(
      said(page, "Atlas was deleted. This chat isn't in a project."),
    ).toHaveCount(1);
    await expect(field(page)).toHaveValue("still here");
    expect((await sendFirst(page, "still here")).projectId).toBeUndefined();
  });

  test("a project deleted elsewhere is never sent around", async ({ page }) => {
    const atlas = await withAtlas(page);
    await filterBy(page, "Atlas");
    await listNewChat(page);
    const deleted = await page.request.delete(
      `${BE_URL}/api/projects/${atlas.id}`,
    );
    expect(deleted.ok()).toBe(true);
    const creates: Array<string | undefined> = [];
    page.on("request", (request) => {
      if (isCreate(request)) creates.push(request.postDataJSON().projectId);
    });
    await attach(page);
    await sendFirst(page, "where does this go");
    await expect(page.getByText("Atlas no longer exists").first()).toBeVisible();
    await expect(
      page.getByText(
        "Your message wasn't sent. Send it again to start a chat outside a project.",
      ),
    ).toBeVisible();
    await expect(field(page)).toHaveValue("where does this go");
    await expect(page.locator(".g-composer-chip")).toHaveCount(1);
    await expect(row(page)).toHaveCount(0);
    await page.waitForTimeout(1000);
    expect(creates).toEqual([atlas.id]);
    await page.getByRole("button", { name: "Send Again" }).click();
    await answered(page);
    expect(creates).toEqual([atlas.id, undefined]);
  });

  for (const size of ["", "?text=AX5"]) {
    test(`a long name stays inside a small screen ${size || "at the default size"}`, async ({
      page,
    }) => {
      // Short, as with a keyboard up.
      await page.setViewportSize({ width: 320, height: 420 });
      await createAccount(page);
      const name =
        "Quarterly planning for the Northern Coast support and onboarding team";
      await makeProject(page, name, { retentionDays: 1 });
      await start(page, `/${size}`);
      await filterBy(page, name);
      await listNewChat(page);
      await field(page).fill("a long draft\n".repeat(20));
      await expect(row(page)).toContainText("Kept for 1 day");
      const view = page.viewportSize()!;
      for (const part of [removeButton(page), field(page)]) {
        const box = (await part.boundingBox())!;
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(view.width);
        expect(box.y).toBeGreaterThanOrEqual(0);
        expect(box.y + box.height).toBeLessThanOrEqual(view.height);
      }
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(view.width);
    });
  }

  test("a long draft leaves the X above an iPhone keyboard", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await createAccount(page);
    const name =
      "Quarterly planning for the Northern Coast support and onboarding team";
    await makeProject(page, name, { retentionDays: 30 });
    await start(page, "/?text=AX5");
    await filterBy(page, name);
    await listNewChat(page);
    await field(page).fill("a long draft\n".repeat(20));
    // An iPhone keyboard covers the page without resizing it, and leaves about
    // 406px above the bottom of a 640px window for the line's X to be in.
    await expect
      .poll(async () => 640 - (await removeButton(page).boundingBox())!.y)
      .toBeLessThanOrEqual(406);
  });

  test("the current UI sends what it sent before", async ({ page }) => {
    await createAccount(page);
    await makeProject(page, "Atlas", { defaultModelId: V4_PRO });
    await page.goto("/");
    await waitForBootstrap(page);
    await page.getByTestId("sidebar-collections-toggle").click();
    await page.getByTestId("sidebar-projects").getByText("Atlas").click();
    await page.getByTestId("sidebar-new-chat").click();
    await expect(row(page)).toHaveCount(0);
    const body = await sendFirst(page);
    expect(Object.keys(body).sort()).toEqual(
      ["isTemporary", "providerId", "selectedTierId"],
    );
  });
});
