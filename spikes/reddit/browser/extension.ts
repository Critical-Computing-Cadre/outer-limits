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
import { REPOTTING } from "../src/planted.ts";
import type { SeenRequest } from "../src/requests.ts";
import type { Settings } from "../src/state.ts";
import { CHANGED, ORIGINAL_WORDS } from "../stand-in/posts.ts";
import { isOpeningLog, type StandIn, startStandIn } from "../stand-in/server.ts";

const EXTENSION = new URL("../dist/chrome-for-tests", import.meta.url).pathname;

type Fixtures = {
  standIn: StandIn;
  context: BrowserContext;
  extension: Worker;
  /** Where the changed post's original words could be seen, one entry for each frame they were. */
  originalSeen: string[];
  /**
   * Opens a page of the stand-in. Both barriers are up for one post, whose words stay the original's
   * unless the test asks for `change`.
   */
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
  // Its own check, in the page, so the tests don't rely on the extension's.
  originalSeen: async ({ context }, use) => {
    const seen: string[] = [];
    await context.exposeBinding("originalSeen", (_source, where: string) => seen.push(where));
    await context.addInitScript(watchForWords, ORIGINAL_WORDS);
    await use(seen);
  },
  visit: async ({ context, extension, standIn }, use) => {
    await use(async (path, settings) => {
      const all: Settings = { ...BARRIERS_ONLY, ...settings };
      await extension.evaluate((s) => chrome.storage.local.set(s), all);
      const page = await context.newPage();
      await page.goto(standIn.url + path);
      return page;
    });
  },
});
export { expect } from "@playwright/test";

const BARRIERS_ONLY: Settings = {
  changedIds: [CHANGED, REPOTTING.id],
  originalTitle: "Original title 1",
  change: false,
  first: true,
  second: true,
};

/** Runs in the page. On every frame, looks for the words anywhere a person could see them. */
function watchForWords(words: string): void {
  const pattern = new RegExp(words);
  const report = (globalThis as unknown as { originalSeen: (where: string) => void }).originalSeen;
  const look = (root: Node): void => {
    for (const node of root.childNodes) {
      if (node instanceof Text && pattern.test(node.data)) {
        const shown = node.parentElement?.checkVisibility({
          checkOpacity: true,
          checkVisibilityCSS: true,
        });
        if (shown) report(`${node.parentElement?.localName}: ${node.data.trim()}`);
      }
      if (node instanceof Element && node.shadowRoot) look(node.shadowRoot);
      look(node);
    }
  };
  const everyFrame = () => {
    look(document);
    requestAnimationFrame(everyFrame);
  };
  requestAnimationFrame(everyFrame);
}

/** Long enough for anything the page was going to send to have arrived. */
export const settle = (page: Page) => page.waitForTimeout(400);

/** What reached the site besides the first log of each page, which the barriers let go. */
export const afterOpening = (writes: SeenRequest[]): SeenRequest[] =>
  writes.filter((write) => !isOpeningLog(write));

/** What reached the site after that and names this post, or one of its comments. */
export function about(writes: SeenRequest[], postId: string): SeenRequest[] {
  return afterOpening(writes).filter((w) =>
    JSON.stringify([w.url, w.body]).includes(postId.slice(3)),
  );
}

/** What the extension kept, such as the actions it caught or the leaks it saw. */
export function kept(
  extension: Worker,
  prefix: "action:" | "leak:" | "visit:" | "seen",
): Promise<unknown[]> {
  return extension.evaluate(async (start) => {
    const everything = await chrome.storage.session.get(null);
    return Object.keys(everything)
      .filter((key) => key.startsWith(start))
      .sort()
      .map((key) => everything[key]);
  }, prefix);
}
