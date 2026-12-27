import type { BrowserContext, Page, Worker } from "@playwright/test";
import { OURS } from "../src/copy.ts";
import { WATERING } from "../src/planted.ts";
import { CHANGED, pathOf } from "../stand-in/posts.ts";
import { expect, settle, test } from "./extension.ts";

/** Opened as a page of its own, so it has to be told which tab it would be sitting over. */
async function openPopup(context: BrowserContext, extension: Worker): Promise<Page> {
  const popup = await context.newPage();
  await popup.addInitScript(() => {
    const all = chrome.tabs.query.bind(chrome.tabs);
    const query = async () => (await all({})).filter((tab) => tab.url?.startsWith("http://127"));
    chrome.tabs.query = query as typeof chrome.tabs.query;
  });
  await popup.goto(new URL("popup.html", extension.url()).href);
  return popup;
}

test("marks the open post as changed, shows the results, and puts everything back", async ({
  visit,
  context,
  extension,
}) => {
  const page = await visit(pathOf(CHANGED), { changedIds: [] });
  await expect(page.getByRole("heading", { name: "Original title 1" })).toBeVisible();

  const popup = await openPopup(context, extension);
  await expect(popup.getByText("Nothing is changed")).toBeVisible();
  await expect(popup.getByRole("listitem").filter({ hasText: "Not yet" })).toHaveCount(5);

  await popup.getByRole("button", { name: "Change the post on this page" }).click();
  await page.bringToFront();
  await expect(page.getByRole("heading", { name: WATERING.title })).toBeVisible();
  await page.locator(`[${OURS}="${CHANGED}"]`).getByRole("button", { name: "Upvote" }).click();
  await settle(page);

  await popup.reload();
  await expect(popup.getByText("One post is changed")).toBeVisible();
  await expect(popup.getByText("1 of 3 times, 0 went wrong")).toBeVisible();
  await expect(popup.getByText("1 caught, 0 got out")).toBeVisible();

  const [file] = await Promise.all([
    popup.waitForEvent("download"),
    popup.getByRole("button", { name: "Save results" }).click(),
  ]);
  expect(file.suggestedFilename()).toBe("try-results.json");
  const saved = await (await import("node:fs/promises")).readFile(await file.path(), "utf8");
  expect(JSON.parse(saved)).toMatchObject({
    visits: [{ page: "post", drawn: true }],
    actions: [{ kind: "vote", on: "post", value: "up" }],
  });
  expect(saved).not.toMatch(/Original|original_|1chang/);

  await popup.getByRole("button", { name: "Clear results" }).click();
  await expect(popup.getByRole("listitem").filter({ hasText: "Not yet" })).toHaveCount(5);
  await popup.getByRole("button", { name: "Put the original back" }).click();
  await page.bringToFront();
  await expect(page.getByRole("heading", { name: "Original title 1" })).toBeVisible();
});

test("says what to do on a page that isn't a post", async ({ visit, context, extension }) => {
  await visit("/", { changedIds: [] });
  const popup = await openPopup(context, extension);
  await popup.getByRole("button", { name: "Change the post on this page" }).click();
  await expect(popup.getByText("Open the post you want to change first")).toBeVisible();
});
