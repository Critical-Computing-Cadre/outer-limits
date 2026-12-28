import type { Page } from "@playwright/test";
import { OURS } from "../src/copy.ts";
import { ADDED_PLACE, REPOTTING, WATERING } from "../src/planted.ts";
import type { Seen } from "../src/seen.ts";
import type { Visit } from "../src/state.ts";
import { CHANGED, ORDINARY, POSTS, pathOf } from "../stand-in/posts.ts";
import { about, afterOpening, expect, kept, settle, test } from "./extension.ts";

const CHANGED_PAGE = pathOf(CHANGED);
const ours = (page: Page, id: string) => page.locator(`[${OURS}="${id}"]`);
const box = (page: Page) => page.getByRole("textbox", { name: "Write a comment" });
const commentButton = (page: Page) => page.getByRole("button", { name: "Comment", exact: true });
const change = { change: true };
const visits = async (extension: Parameters<typeof kept>[0]) =>
  (await kept(extension, "visit:")) as Visit[];

test("the post's page shows only the changed post", async ({
  visit,
  originalSeen,
  extension,
  standIn,
}) => {
  const page = await visit(CHANGED_PAGE, change);
  await expect(page.getByRole("heading", { name: WATERING.title })).toBeVisible();
  await expect(page.getByText(WATERING.author, { exact: true })).toBeVisible();
  for (const { body } of WATERING.comments) await expect(page.getByText(body)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Original" })).toHaveCount(0);
  await expect(page).toHaveTitle(`${WATERING.title} : r/StandIn`);
  await settle(page);
  expect(originalSeen).toEqual([]);
  expect(afterOpening(standIn.writes)).toEqual([]);
  expect(await visits(extension)).toMatchObject([
    { page: "post", byClick: false, originalFrames: 0, elsewhere: [], missing: [], drawn: true },
  ]);
});

test("our comments have everything a real one has, and their arrows work", async ({
  visit,
  extension,
  standIn,
}) => {
  const page = await visit(CHANGED_PAGE, change);
  const [comment] = WATERING.comments;
  if (!comment) throw new Error("no comment");
  const drawn = ours(page, comment.id);
  await expect(drawn.getByRole("button", { name: "Upvote" })).toBeVisible();
  await expect(drawn.getByText(String(comment.score), { exact: true })).toBeVisible();
  await expect(drawn.getByRole("button", { name: "Reply" })).toBeVisible();
  // The site only shows this one while a comment is folded away.
  await expect(drawn.locator("[icon-name=add-circle]")).toBeHidden();

  await drawn.getByRole("button", { name: "Upvote" }).click();
  await expect(drawn.getByText(String(comment.score + 1), { exact: true })).toBeVisible();
  await settle(page);
  expect(await kept(extension, "action:")).toEqual([
    { kind: "vote", target: comment.id, value: "up" },
  ]);
  expect(afterOpening(standIn.writes)).toEqual([]);
  expect(await visits(extension)).toMatchObject([{ different: [] }]);
});

test("the sidebars come, and it's noted if they don't", async ({ visit, extension }) => {
  const page = await visit(CHANGED_PAGE, change);
  await expect(page.getByText("About this community")).toBeVisible();
  await expect
    .poll(async () => (await visits(extension))[0]?.around)
    .toMatchObject({ left: true, right: true, waiting: [] });
  await page.goto(`${page.url()}?stuck`);
  await expect
    .poll(async () => (await visits(extension))[1]?.around)
    .toMatchObject({
      left: false,
      right: false,
      waiting: [
        "programmatic: /svc/shreddit/partial/l/{id}/common-left-nav",
        "programmatic: /svc/shreddit/partial/p/{id}/subreddit-right-rail",
      ],
    });
});

test("keeps a timeline of what the page asked for and what we stopped", async ({
  visit,
  extension,
}) => {
  const timeline = async (visitNumber: number) =>
    (await visits(extension))[visitNumber]?.around.timeline.map((line) =>
      line.replace(/^\d+ ms: /, "").replace(/ in \d+ ms/, ""),
    );
  await visit(CHANGED_PAGE, change);
  await expect
    .poll(() => timeline(0))
    .toContain("GET /svc/shreddit/partial/l/{id}/common-left-nav, 200");
  const lines = (await timeline(0)) ?? [];
  expect(lines).toContain("POST /svc/shreddit/events by fetch, 200 text/plain, 1735 characters");
  expect(lines).toContain("POST /svc/shreddit/events by fetch, stopped");
  expect(lines).toContain("POST /svc/shreddit/graphql UserCommunityAchievements by fetch, stopped");
  expect(lines).toContain("POST /svc/shreddit/perfMetrics by beacon, stopped");
  const times = (await visits(extension))[0]?.around.timeline.map((line) =>
    Number.parseInt(line, 10),
  );
  expect(times).toEqual(times?.toSorted((a, b) => a - b));

  await visit(CHANGED_PAGE, { change: true, second: false });
  await expect
    .poll(() => timeline(1))
    .toContain(
      "POST /svc/shreddit/graphql UserCommunityAchievements by fetch, 200 application/json, 2 characters",
    );
  expect(await timeline(1)).toContain(
    "POST /svc/shreddit/events by fetch, 200 text/plain, 2 characters",
  );
  // The browser lists these too, without saying they weren't reads.
  expect((await timeline(1))?.filter((line) => /^GET .*(events|graphql),/.test(line))).toEqual([]);
});

test("the repost button is there, and it's noted if we leave out a part that shows", async ({
  visit,
  extension,
}) => {
  const page = await visit(CHANGED_PAGE, change);
  await expect(ours(page, CHANGED).getByRole("button", { name: "Repost" })).toBeVisible();
  await expect.poll(async () => (await visits(extension))[0]?.drawn).toBe(true);
  expect((await visits(extension))[0]?.leftOut).toEqual([]);
  await page.evaluate(() => {
    const part = document.createElement("rpl-dropdown");
    part.slot = "share-button";
    part.innerHTML = "<button>Something new</button>";
    document.querySelector("shreddit-post")?.append(part);
  });
  await expect.poll(async () => (await visits(extension))[0]?.leftOut).toEqual(["share-button"]);
  await expect(ours(page, CHANGED).getByText("Something new")).toHaveCount(0);
});

test("notes a part of a comment that's taller than the original's", async ({
  visit,
  extension,
}) => {
  const page = await visit(CHANGED_PAGE, change);
  await expect(ours(page, WATERING.comments[2]?.id ?? "")).toBeVisible();
  await expect.poll(async () => (await visits(extension))[0]?.drawn).toBe(true);
  // Its buttons arrive late, and the page is still settling until then.
  await expect(ours(page, WATERING.comments[2]?.id ?? "").getByText("Upvote")).toBeVisible();
  await settle(page);
  await settle(page);
  expect((await visits(extension))[0]?.sizes).toEqual([]);
  await page.evaluate((name) => {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(`[${name}] div[slot=comment] { padding-top: 7px !important; }
      /* Something shorter in the same place mustn't hide what's taller. */
      [${name}] details { border-top: 5px solid; }
      [${name}] summary { outline-offset: 3px; padding-bottom: 9px !important; }
      [${name}] summary span[style*="50%"] { height: 10px !important; }`);
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  }, OURS);
  await expect
    .poll(async () => (await visits(extension))[0]?.sizes ?? [])
    .toEqual(
      expect.arrayContaining([
        // More than 7, since the padding also keeps its paragraph's margin inside it.
        expect.stringMatching(
          /^ol-shreddit-comment > details > div: \d+ px taller \(.*padding-top: 7px, not 0px/,
        ),
        expect.stringMatching(
          /^ol-shreddit-comment > details > summary: \d+ px taller \(.*outline/,
        ),
        expect.stringMatching(/ > span: -\d+ px taller/),
      ]),
    );
});

test("the comment box is one line until it's used", async ({ visit }) => {
  const page = await visit(CHANGED_PAGE, change);
  await expect(commentButton(page)).toBeHidden();
  const height = async () => (await page.locator("ol-comment-box form").boundingBox())?.height ?? 0;
  expect(await height()).toBeLessThan(50);
  await box(page).click();
  await expect(commentButton(page)).toBeVisible();
  await box(page).fill("Half a thought");
  await page.getByRole("heading", { name: WATERING.title }).click();
  await expect(commentButton(page)).toBeVisible();
  await page.getByRole("button", { name: "Cancel" }).click();
  await page.getByRole("heading", { name: WATERING.title }).click();
  await expect(commentButton(page)).toBeHidden();
});

test("a screen reader is told the changed title", async ({ visit, originalSeen }) => {
  const page = await visit(CHANGED_PAGE, change);
  await expect(page.locator("screen-reader-alert-outlet")).toHaveText(
    `${WATERING.title} : r/StandIn`,
  );
  await settle(page);
  expect(originalSeen).toEqual([]);
});

test("says so when a copy is missing something the original shows", async ({
  visit,
  extension,
}) => {
  const page = await visit(CHANGED_PAGE, change);
  await expect(ours(page, WATERING.comments[2]?.id ?? "")).toBeVisible();
  await page.evaluate((name) => {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(`[${name}] [slot=comment-reply] { display: none !important; }`);
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  }, OURS);
  await expect
    .poll(async () => (await visits(extension))[0]?.different)
    .toEqual(["details > ol-shreddit-comment-action-row > button: missing"]);
});

test("the feed shows the changed title and the added post at place 3", async ({
  visit,
  originalSeen,
  extension,
}) => {
  const page = await visit("/", change);
  await expect(page.getByRole("link", { name: WATERING.title }).first()).toBeVisible();
  const third = page.locator("shreddit-feed > article").nth(ADDED_PLACE - 1);
  await expect(third.locator("[slot=title]")).toHaveText(REPOTTING.title);
  await expect(ours(page, REPOTTING.id)).toHaveCount(1);
  await settle(page);
  expect(originalSeen).toEqual([]);
  expect(await visits(extension)).toMatchObject([
    { page: "feed", originalFrames: 0, elsewhere: [], drawn: true, addedAt: ADDED_PLACE },
  ]);
});

test("the feed appears with our post already in it", async ({ visit, context }) => {
  const without: string[] = [];
  await context.exposeBinding("shownWithoutOurs", (_source, what: string) => without.push(what));
  await context.addInitScript(
    ([ours, added, real]) => {
      const shows = (selector: string) =>
        document
          .querySelector(selector)
          ?.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) ?? false;
      const report = (window as unknown as { shownWithoutOurs: (what: string) => void })
        .shownWithoutOurs;
      const everyFrame = () => {
        if (shows(`shreddit-post[id="${real}"]`) && !shows(`[${ours}="${added}"]`)) report("frame");
        requestAnimationFrame(everyFrame);
      };
      requestAnimationFrame(everyFrame);
    },
    [OURS, REPOTTING.id, ORDINARY],
  );
  const page = await visit("/", change);
  await expect(ours(page, REPOTTING.id)).toBeVisible();
  await expect(page.locator(`shreddit-post[id="${ORDINARY}"]`)).toBeVisible();
  await settle(page);
  expect(without).toEqual([]);
});

test("a feed we can't add to still appears, after 3 seconds", async ({ visit }) => {
  const page = await visit("/?short", change);
  const real = page.locator(`shreddit-post[id="${POSTS[0]?.id}"]`);
  await page.waitForTimeout(1500);
  await expect(real).toBeHidden();
  await expect(real).toBeVisible({ timeout: 3000 });
  await expect(ours(page, REPOTTING.id)).toHaveCount(0);
});

test("a slow answer from the extension shows nothing too soon, and hides nothing for good", async ({
  visit,
  extension,
  originalSeen,
}) => {
  await extension.evaluate(() => {
    const get = chrome.storage.local.get.bind(chrome.storage.local);
    chrome.storage.local.get = (async (keys: string[]) => {
      await new Promise((done) => setTimeout(done, 1500));
      return get(keys);
    }) as unknown as typeof chrome.storage.local.get;
  });
  const page = await visit(CHANGED_PAGE, change);
  await expect(page.getByRole("heading", { name: WATERING.title })).toBeVisible();
  const feed = await visit("/?short", change);
  await expect(feed.locator(`shreddit-post[id="${POSTS[0]?.id}"]`)).toBeVisible({ timeout: 6000 });
  expect(originalSeen).toEqual([]);
});

test("with nothing changed, both checks do see the original", async ({
  visit,
  originalSeen,
  extension,
}) => {
  const page = await visit(CHANGED_PAGE);
  await settle(page);
  expect(originalSeen.length).toBeGreaterThan(0);
  const [first] = await visits(extension);
  expect(first?.originalFrames).toBeGreaterThan(0);
});

test("our copy looks like the site's own post", async ({ visit }) => {
  const page = await visit("/", change);
  const color = (post: string) =>
    page
      .locator(post)
      .locator("[data-testid=action-row]")
      .evaluate((row) => getComputedStyle(row).color);
  await expect(ours(page, REPOTTING.id)).toBeVisible();
  expect(await color(`[${OURS}="${REPOTTING.id}"]`)).toBe(
    await color(`shreddit-post[id="${ORDINARY}"]`),
  );
  const size = async (post: string) => {
    const { width, height } = (await page.locator(post).boundingBox()) ?? {};
    return { width, height };
  };
  // Both have one line of title and one of text, so they should come out the same size.
  expect(await size(`[${OURS}="${REPOTTING.id}"]`)).toEqual(
    await size(`shreddit-post[id="${ORDINARY}"]`),
  );
  const linkColor = (post: string) =>
    page.locator(`${post} a[slot=title]`).evaluate((link) => getComputedStyle(link).color);
  expect(await linkColor(`[${OURS}="${REPOTTING.id}"]`)).toBe(
    await linkColor(`shreddit-post[id="${ORDINARY}"]`),
  );
});

test("waits for a late post", async ({ visit, originalSeen }) => {
  const page = await visit(`${CHANGED_PAGE}?late=5000`, change);
  await expect(page.getByRole("heading", { name: WATERING.title })).toBeVisible();
  await settle(page);
  await expect(page.getByText("This page isn't available")).toHaveCount(0);
  expect(originalSeen).toEqual([]);
});

test("waits for comments that come long after the post", async ({ visit, originalSeen }) => {
  const page = await visit(`${CHANGED_PAGE}?slow=4500`, change);
  await expect(page.getByText(WATERING.comments[0]?.body ?? "")).toBeVisible();
  await expect(page.getByText("This page isn't available")).toHaveCount(0);
  expect(originalSeen).toEqual([]);
});

test("gives up after 3 seconds, and never shows the original", async ({
  visit,
  originalSeen,
  extension,
}) => {
  const page = await visit(`${CHANGED_PAGE}?broken`, change);
  await page.waitForTimeout(2000);
  await expect(page.getByText("This page isn't available")).toHaveCount(0);
  await expect(page.getByText("This page isn't available")).toBeVisible({ timeout: 2500 });
  await expect(ours(page, CHANGED)).toHaveCount(0);
  await settle(page);
  expect(originalSeen).toEqual([]);
  expect(await visits(extension)).toMatchObject([{ drawn: false, missing: ["votes"] }]);
});

test("survives a redraw", async ({ visit, originalSeen, extension }) => {
  const page = await visit(`${CHANGED_PAGE}?redraw`, change);
  await page.waitForTimeout(1500);
  await expect(page.getByRole("heading", { name: WATERING.title })).toHaveCount(1);
  await expect(page.getByText(WATERING.comments[0]?.body ?? "")).toHaveCount(1);
  expect(originalSeen).toEqual([]);
  expect((await visits(extension))[0]).toMatchObject({ originalFrames: 0, drawn: true });
});

test("feed to post without a reload", async ({ visit, originalSeen, extension }) => {
  const page = await visit("/", change);
  await page.getByRole("link", { name: WATERING.title }).last().click();
  await expect(page.getByRole("heading", { name: WATERING.title })).toBeVisible();
  await settle(page);
  expect(originalSeen).toEqual([]);
  expect(await visits(extension)).toMatchObject([
    { page: "feed", byClick: false },
    { page: "post", byClick: true, originalFrames: 0, drawn: true },
  ]);
});

test("a vote and a comment are drawn, and are still there after going away and back", async ({
  visit,
  standIn,
  originalSeen,
}) => {
  const page = await visit(CHANGED_PAGE, change);
  const post = ours(page, CHANGED);
  await post.getByRole("button", { name: "Upvote" }).click();
  await box(page).fill("What I think");
  await commentButton(page).click();

  const check = async () => {
    const up = post.getByRole("button", { name: "Upvote" });
    await expect(up).toHaveAttribute("aria-pressed", "true");
    await expect(post.locator("[data-testid=action-row]")).toContainText(
      String(WATERING.score + 1),
    );
    await expect(page.getByText("What I think")).toHaveCount(1);
    await expect(ours(page, "t1_mine1").locator("faceplate-timeago, time")).toHaveText("now");
    await expect(post.locator("[name=comments-action-button]")).toContainText(
      String(WATERING.comments.length + 1),
    );
  };
  await check();
  await expect(box(page)).toHaveValue("");
  await page.goto(new URL("/", page.url()).href);
  await expect(post.getByRole("button", { name: "Upvote" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.goto(new URL(CHANGED_PAGE, page.url()).href);
  await check();
  expect(standIn.writes.filter((w) => JSON.stringify(w).includes("What I think"))).toEqual([]);
  expect(originalSeen).toEqual([]);

  await post.getByRole("button", { name: "Upvote" }).click();
  await expect(post.getByRole("button", { name: "Upvote" })).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  await expect(post.locator("[data-testid=action-row]")).toContainText(String(WATERING.score));
});

test("a page left open while the extension is updated still works, and lets nothing out", async ({
  visit,
  extension,
  standIn,
}) => {
  const page = await visit(CHANGED_PAGE, change);
  const problems: string[] = [];
  page.on("pageerror", (error) => problems.push(error.message));
  await expect(ours(page, WATERING.comments[0]?.id ?? "")).toBeVisible();
  await settle(page);
  // Reloading it does the same to an open page. The answer never comes, since it stops the worker.
  await extension.evaluate(() => chrome.runtime.reload()).catch(() => undefined);
  await page.waitForTimeout(1000);

  const up = ours(page, CHANGED).getByRole("button", { name: "Upvote" });
  await up.click();
  await expect(up).toHaveAttribute("aria-pressed", "true");
  await box(page).fill("After the update");
  await commentButton(page).click();
  await expect(page.getByText("After the update")).toBeVisible();
  await settle(page);
  expect(about(standIn.writes, CHANGED)).toEqual([]);
  expect(JSON.stringify(standIn.writes)).not.toContain("After the update");
  expect(problems).toEqual([]);
});

test("the site's own code never hears what's typed", async ({ visit, standIn }) => {
  // The second barrier is down, so this is the first one's work alone.
  const page = await visit(CHANGED_PAGE, { change: true, second: false });
  await page.evaluate(() => {
    const heard: string[] = [];
    Object.assign(window, { heard });
    for (const type of ["keydown", "keyup", "beforeinput", "input", "focusin", "paste", "click"]) {
      window.addEventListener(type, () => heard.push(type), true);
    }
  });
  await box(page).click();
  await box(page).pressSequentially("a secret");
  await box(page).press("ControlOrMeta+Enter");
  await expect(page.getByText("a secret")).toBeVisible();
  await settle(page);
  expect(await page.evaluate(() => (window as unknown as { heard: string[] }).heard)).toEqual([]);
  expect(JSON.stringify(standIn.writes)).not.toContain("secret");
});

test("made-up names and the added post lead nowhere, and the press is kept", async ({
  visit,
  extension,
}) => {
  const page = await visit("/", change);
  const added = ours(page, REPOTTING.id);
  await added.locator("[slot=title]").click();
  await added.locator("[noun=user_profile] a").click();
  await settle(page);
  expect(new URL(page.url()).pathname).toBe("/");
  expect(await kept(extension, "action:")).toEqual([
    { kind: "open", target: REPOTTING.id },
    { kind: "profile", target: REPOTTING.id },
  ]);
});

test("records each post seen in a scroll of 30, once, in order", async ({ visit, extension }) => {
  const page = await visit("/", change);
  const posts = page.locator("shreddit-feed > article");
  for (let i = 0; i < 32; i++) {
    await expect(posts.nth(i)).toBeAttached();
    await posts.nth(i).scrollIntoViewIfNeeded();
    await page.waitForTimeout(40);
  }
  const saved = async () => ((await kept(extension, "seen")) as Seen[][])[0] ?? [];
  // A post that appears just as the list is saved has no time yet. The next save puts that right.
  await expect
    .poll(async () => (await saved()).slice(29).map((s) => s.ms > 0))
    .toEqual(expect.arrayContaining([true]));
  await expect.poll(async () => (await saved()).filter((s) => s.ms <= 0)).toEqual([]);
  const list = await saved();
  const real = POSTS.map((post) => post.id);
  const expected = [...real.slice(0, 2), REPOTTING.id, ...real.slice(2, 29)];
  expect(list.slice(0, 30).map((s) => s.id)).toEqual(expected);
  expect(list.slice(0, 30).map((s) => s.place)).toEqual(expected.map((_, i) => i + 1));
  expect(new Set(list.map((s) => s.id)).size).toBe(list.length);
  expect(list.filter((s) => s.planted).map((s) => s.id)).toEqual([CHANGED, REPOTTING.id]);
  expect(list.filter((s) => s.firstSeen <= 0)).toEqual([]);
});
