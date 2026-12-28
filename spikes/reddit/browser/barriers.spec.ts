import type { Page } from "@playwright/test";
import type { SeenRequest } from "../src/requests.ts";
import { CHANGED, ORDINARY, pathOf } from "../stand-in/posts.ts";
import { about, afterOpening, expect, kept, settle, test } from "./extension.ts";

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
  expect(afterOpening(standIn.writes)).toEqual([]);
  expect(await kept(extension, "action:")).toEqual([
    { kind: "comment", target: CHANGED, value: "my words" },
  ]);
});

test("typing a comment on a changed post sends nothing", async ({ visit, standIn }) => {
  const page = await visit(CHANGED_PAGE);
  await composer(page).pressSequentially("half a thought", { delay: 30 });
  await settle(page);
  expect(afterOpening(standIn.writes)).toEqual([]);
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

test("a request we stop still finishes, like one that worked", async ({ visit, standIn }) => {
  const page = await visit(CHANGED_PAGE);
  await settle(page);
  const heard = await page.evaluate(async () => {
    const url = "/svc/shreddit/graphql";
    const send = (type: XMLHttpRequestResponseType) =>
      new Promise<unknown>((done) => {
        const events: string[] = [];
        const request = new XMLHttpRequest();
        for (const name of ["readystatechange", "load", "error", "loadend"]) {
          request.addEventListener(name, () => events.push(`${name} ${request.readyState}`));
        }
        request.open("POST", url);
        request.responseType = type;
        request.send("{}");
        // Added after sending, as code is free to do.
        request.onloadend = () => {
          const { status, response, responseURL } = request;
          done({ events, status, response, responseURL });
        };
      });
    const response = await fetch(url, { method: "POST", body: "{}" });
    const fetched = { ok: response.ok, url: response.url, json: await response.json() };
    // Used again, it's an ordinary request.
    const again = new XMLHttpRequest();
    again.open("POST", url, false);
    again.send("{}");
    const stopped = again.responseText;
    again.open("GET", "/svc/shreddit/feeds/home-feed", false);
    again.send();
    return {
      text: await send(""),
      json: await send("json"),
      fetched,
      again: [stopped, again.responseText.includes("<article")],
    };
  });
  const url = `${standIn.url}/svc/shreddit/graphql`;
  const events = ["readystatechange 1", "readystatechange 4", "load 4", "loadend 4"];
  expect(heard).toEqual({
    text: { events, status: 200, response: "{}", responseURL: url },
    json: { events, status: 200, response: {}, responseURL: url },
    fetched: { ok: true, url, json: {} },
    again: ["{}", true],
  });
  expect(afterOpening(standIn.writes)).toEqual([]);
});

const LOG = "/svc/shreddit/events";
const logs = (writes: SeenRequest[]) => writes.filter((write) => write.url.endsWith(LOG));

for (const path of ["/", CHANGED_PAGE]) {
  const where = path === "/" ? "the feed" : "a changed post's page";

  test(`the first log of ${where} goes, and no later one about the post`, async ({
    visit,
    standIn,
    extension,
  }) => {
    const page = await visit(path);
    await settle(page);
    const isOpening = (write: SeenRequest) => afterOpening([write]).length === 0;
    expect(logs(standIn.writes).filter(isOpening)).toHaveLength(1);
    const before = standIn.writes.length;
    const sendLog = (postId: string) =>
      fetch("/svc/shreddit/events", {
        method: "POST",
        body: JSON.stringify({ info: [{ action: "load", post: { id: postId } }] }),
      });
    await page.evaluate(sendLog, CHANGED);
    // The browser has shut the way out again too, for what the guard can't see.
    await sendAroundTheGuard(page, LOG, { info: [{ action: "view" }] });
    const later = standIn.writes.slice(before);
    expect(later.filter(isOpening)).toEqual([]);
    // In a feed, only the guard is up, and this one names no changed post.
    expect(later).toHaveLength(path === "/" ? 1 : 0);
    expect(await kept(extension, "leak:")).toEqual([]);
  });
}

test("not even the first log goes once someone has pressed something", async ({
  visit,
  standIn,
}) => {
  const page = await visit(pathOf(ORDINARY));
  await settle(page);
  const before = standIn.writes.length;
  // The post arrives late, and the page's code after it.
  await page.goto(`${standIn.url}${CHANGED_PAGE}?late=800`, { waitUntil: "commit" });
  await page.keyboard.press("a");
  await page.waitForLoadState();
  await settle(page);
  // The page being left may still have had something of its own to say.
  expect(standIn.writes.slice(before).filter((w) => JSON.stringify(w).includes("1chang"))).toEqual(
    [],
  );
});

/** Sent from inside a new frame, where our guard on the page's own functions isn't. */
async function sendAroundTheGuard(page: Page, path: string, value: object): Promise<void> {
  await page.evaluate(
    ([url, body]) => {
      const frame = document.body.appendChild(document.createElement("iframe"));
      frame.contentWindow?.fetch(location.origin + url, { method: "POST", body }).catch(() => {});
    },
    [path, JSON.stringify(value)] as const,
  );
  await settle(page);
}
const voteAroundTheGuard = (page: Page) =>
  sendAroundTheGuard(page, "/svc/shreddit/graphql", {
    operation: "UpdatePostVoteState",
    variables: { postId: CHANGED },
  });

test("on a changed post's page, the browser stops what the guard can't see", async ({
  visit,
  standIn,
  extension,
}) => {
  const page = await visit(CHANGED_PAGE);
  await voteAroundTheGuard(page);
  expect(afterOpening(standIn.writes)).toEqual([]);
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
