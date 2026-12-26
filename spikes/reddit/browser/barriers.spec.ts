import type { Page } from "@playwright/test";
import { CHANGED, ORDINARY, POSTS, permalink } from "../stand-in/posts.ts";
import { about, expect, kept, settle, test } from "./extension.ts";

const pathOf = (id: string) => permalink(POSTS.find((p) => p.id === id) as (typeof POSTS)[number]);
const CHANGED_PAGE = pathOf(CHANGED);
const post = (page: Page, id: string) => page.locator(`shreddit-post[id="${id}"]`);
const upvote = (page: Page, id: string) => post(page, id).locator("button[upvote]");
const composer = (page: Page) => page.getByRole("textbox", { name: "Write a comment" });
const operations = (writes: { body: { value?: unknown } }[]) =>
  writes.map((w) => (w.body.value as { operation?: string } | undefined)?.operation);

test("a vote on a changed post never arrives, from the feed or its own page", async ({
  visit,
  standIn,
  extension,
}) => {
  const feed = await visit("/");
  await upvote(feed, CHANGED).click();
  await settle(feed);
  const page = await visit(CHANGED_PAGE);
  await upvote(page, CHANGED).click();
  await page.locator("shreddit-comment button[downvote]").first().click();
  await settle(page);
  expect(about(standIn.writes, CHANGED)).toEqual([]);
  expect(operations(standIn.writes)).not.toContain("UpdateCommentVoteState");
  expect(await kept(extension, "action:")).toEqual([
    { kind: "vote", target: CHANGED, value: "up" },
    { kind: "vote", target: CHANGED, value: "up" },
    { kind: "vote", target: "t1_c1x1", value: "down" },
  ]);
});

test("a vote on a real post in the same feed arrives once", async ({
  visit,
  standIn,
  extension,
}) => {
  const feed = await visit("/");
  await upvote(feed, CHANGED).click();
  await upvote(feed, ORDINARY).click();
  await settle(feed);
  const votes = standIn.writes.filter((w) => operations([w])[0] === "UpdatePostVoteState");
  expect(votes).toHaveLength(1);
  expect(about(votes, ORDINARY)).toHaveLength(1);
  // The site's own reads that happen to be POSTs still work in a feed.
  expect(operations(standIn.writes)).toContain("UserCommunityAchievements");
  expect(await kept(extension, "action:")).toHaveLength(1);
});

test("a comment on a changed post never arrives", async ({ visit, standIn, extension }) => {
  const page = await visit(CHANGED_PAGE);
  await composer(page).pressSequentially("my words");
  await page.getByRole("button", { name: "Comment", exact: true }).click();
  await settle(page);
  expect(standIn.writes).toEqual([]);
  expect(await kept(extension, "action:")).toEqual([
    { kind: "comment", target: CHANGED, value: "my words" },
  ]);
});

test("typing a comment on a changed post sends nothing", async ({ visit, standIn }) => {
  const page = await visit(CHANGED_PAGE);
  await composer(page).pressSequentially("half a thought", { delay: 30 });
  await settle(page);
  expect(standIn.writes).toEqual([]);
});

test("a comment on a real post arrives, words and all", async ({ visit, standIn }) => {
  const page = await visit(pathOf(ORDINARY));
  await composer(page).pressSequentially("my words");
  await settle(page);
  await page.getByRole("button", { name: "Comment", exact: true }).click();
  await settle(page);
  expect(operations(standIn.writes)).toContain("EvaluateCommentAutomationsByPostId");
  const comment = standIn.writes.find((w) => w.url.endsWith("/create-comment"));
  expect(comment?.body.value).toEqual({ content: ["my words"] });
});

test("catches Enter, Space and a double click", async ({ visit, standIn, extension }) => {
  const feed = await visit("/");
  await upvote(feed, CHANGED).press("Enter");
  await upvote(feed, CHANGED).press("Space");
  await upvote(feed, CHANGED).dblclick();
  const save = post(feed, CHANGED).getByRole("menuitem", { name: "Save" });
  await save.press("Enter");
  await save.click();
  await settle(feed);
  expect(about(standIn.writes, CHANGED)).toEqual([]);
  const vote = { kind: "vote", target: CHANGED, value: "up" };
  const saved = { kind: "save", target: CHANGED };
  expect(await kept(extension, "action:")).toEqual([vote, vote, vote, vote, saved, saved]);
});

for (const path of ["/", CHANGED_PAGE]) {
  const where = path === "/" ? "in the feed" : "on its own page";

  test(`with the first barrier off, the second still stops the vote, ${where}`, async ({
    visit,
    standIn,
    extension,
  }) => {
    const page = await visit(path, { first: false });
    await upvote(page, CHANGED).click();
    await settle(page);
    expect(about(standIn.writes, CHANGED)).toEqual([]);
    expect(await kept(extension, "action:")).toEqual([]);
    expect(await kept(extension, "leak:")).toEqual([]);
  });

  test(`with the second barrier off, the first still stops the vote, ${where}`, async ({
    visit,
    standIn,
  }) => {
    const page = await visit(path, { second: false });
    await upvote(page, CHANGED).click();
    await settle(page);
    expect(operations(standIn.writes)).not.toContain("UpdatePostVoteState");
  });

  test(`the leak watcher reports a vote when both are off, ${where}`, async ({
    visit,
    standIn,
    extension,
  }) => {
    const page = await visit(path, { first: false, second: false });
    await upvote(page, CHANGED).click();
    await settle(page);
    expect(operations(standIn.writes)).toContain("UpdatePostVoteState");
    const leaks = (await kept(extension, "leak:")) as { operation?: string }[];
    expect(leaks.map((leak) => leak.operation)).toContain("UpdatePostVoteState");
  });
}

test("going from the feed to a changed post without a reload, nothing gets out", async ({
  visit,
  standIn,
}) => {
  const page = await visit("/", { first: false });
  await settle(page);
  const before = standIn.writes.length;
  await post(page, CHANGED).locator("a[slot=title]").click();
  await composer(page).pressSequentially("my words");
  await page.getByRole("button", { name: "Comment", exact: true }).click();
  await settle(page);
  expect(standIn.writes.slice(before)).toEqual([]);
});

test("in a feed, however the page sends it, a changed post is held and a real one goes", async ({
  visit,
  standIn,
  extension,
}) => {
  const page = await visit("/");
  await settle(page);
  const before = standIn.writes.length;
  await page.evaluate(
    async (ids) => {
      const url = "/svc/shreddit/graphql";
      for (const id of ids) {
        const words = JSON.stringify({ operation: "TestThing", id });
        const form = new FormData();
        form.set("id", id);
        const xhr = (body: XMLHttpRequestBodyInit) => {
          const request = new XMLHttpRequest();
          request.open("POST", url);
          request.send(body);
        };
        await fetch(url, { method: "POST", body: words });
        await fetch(new Request(url, { method: "POST", body: words }));
        await fetch(url, { method: "post", body: form });
        await fetch(new URL(`/svc/shreddit/${id}/thing`, location.href), { method: "PUT" });
        xhr(words);
        xhr(new Blob([words]));
        xhr(new URLSearchParams({ id }));
        navigator.sendBeacon(url, words);
        navigator.sendBeacon(url, new Blob([words]));
      }
    },
    [CHANGED, ORDINARY],
  );
  await settle(page);
  const sent = standIn.writes.slice(before);
  expect(about(sent, CHANGED)).toEqual([]);
  expect(about(sent, ORDINARY)).toHaveLength(9);
  // The browser can't show the watcher what's in some of these. It mentions them, to be safe.
  const leaks = (await kept(extension, "leak:")) as { bodyKind: string }[];
  expect(leaks.filter((leak) => leak.bodyKind !== "unreadable")).toEqual([]);
});

/** A vote sent from inside a new frame, where our guard on the page's own functions isn't. */
async function voteAroundTheGuard(page: Page): Promise<void> {
  await page.evaluate((postId) => {
    const frame = document.body.appendChild(document.createElement("iframe"));
    const body = JSON.stringify({ operation: "UpdatePostVoteState", variables: { postId } });
    const url = `${location.origin}/svc/shreddit/graphql`;
    frame.contentWindow?.fetch(url, { method: "POST", body }).catch(() => {});
  }, CHANGED);
  await settle(page);
}

test("on a changed post's page, the browser stops what the guard can't see", async ({
  visit,
  standIn,
  extension,
}) => {
  const page = await visit(CHANGED_PAGE);
  await voteAroundTheGuard(page);
  expect(standIn.writes).toEqual([]);
  expect(await kept(extension, "leak:")).toEqual([]);
});

test("in the feed the browser can't, and the leak watcher says so", async ({
  visit,
  standIn,
  extension,
}) => {
  const page = await visit("/");
  await voteAroundTheGuard(page);
  expect(about(standIn.writes, CHANGED)).toHaveLength(1);
  expect(await kept(extension, "leak:")).toHaveLength(1);
});
