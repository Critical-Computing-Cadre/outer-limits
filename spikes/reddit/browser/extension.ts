import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  type BrowserContext,
  test as base,
  chromium,
  type Page,
  type Worker,
} from "@playwright/test";
import type { SeenRequest } from "../src/requests.ts";
import type { Settings } from "../src/state.ts";
import { CHANGED } from "../stand-in/posts.ts";
import { type StandIn, startStandIn } from "../stand-in/server.ts";

const EXTENSION = new URL("../dist/chrome-for-tests", import.meta.url).pathname;

type Fixtures = {
  standIn: StandIn;
  context: BrowserContext;
  extension: Worker;
  /** Opens a page of the stand-in, with one post changed and both barriers up unless told not to. */
  visit: (path: string, settings?: Partial<Settings>) => Promise<Page>;
};

/** A real browser with the extension in it, and a stand-in site of its own for each test. */
export const test = base.extend<Fixtures>({
  // biome-ignore lint/correctness/noEmptyPattern: Playwright reads the names of what's needed here.
  standIn: async ({}, use) => {
    const standIn = await startStandIn();
    await use(standIn);
    await standIn.close();
  },
  // biome-ignore lint/correctness/noEmptyPattern: as above.
  context: async ({}, use) => {
    const profile = await mkdtemp(join(tmpdir(), "outer-limits-"));
    const context = await chromium.launchPersistentContext(profile, {
      channel: "chromium",
      args: [`--disable-extensions-except=${EXTENSION}`, `--load-extension=${EXTENSION}`],
    });
    await use(context);
    await context.close();
    await rm(profile, { recursive: true, force: true });
  },
  extension: async ({ context }, use) => {
    await use(context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker")));
  },
  visit: async ({ context, extension, standIn }, use) => {
    await use(async (path, settings) => {
      const all: Settings = { changedIds: [CHANGED], first: true, second: true, ...settings };
      await extension.evaluate((s) => chrome.storage.local.set(s), all);
      const page = await context.newPage();
      await page.goto(standIn.url + path);
      return page;
    });
  },
});
export { expect } from "@playwright/test";

/** Long enough for anything the page was going to send to have arrived. */
export const settle = (page: Page) => page.waitForTimeout(400);

/** What reached the site that names this post, or one of its comments. */
export function about(writes: SeenRequest[], postId: string): SeenRequest[] {
  return writes.filter((w) => JSON.stringify([w.url, w.body]).includes(postId.slice(3)));
}

/** What the extension kept, such as the actions it caught or the leaks it saw. */
export function kept(extension: Worker, prefix: "action:" | "leak:"): Promise<unknown[]> {
  return extension.evaluate(async (start) => {
    const everything = await chrome.storage.session.get(null);
    return Object.keys(everything)
      .filter((key) => key.startsWith(start))
      .sort()
      .map((key) => everything[key]);
  }, prefix);
}
