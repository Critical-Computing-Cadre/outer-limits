// @vitest-environment jsdom
import { beforeEach, describe, expect, test } from "vitest";
import { buildPost } from "../stand-in/testing.ts";
import { OURS, photocopy, sourceOf } from "./copy.ts";
import { fillPost, placeInFeed } from "./fill.ts";
import { allText } from "./parts.ts";
import type { Planted } from "./planted.ts";

const planted: Planted = {
  id: "t3_1chang",
  title: "Planted title",
  author: "planted_author",
  body: "First planted paragraph.\n\nSecond planted paragraph.",
  score: 128,
  comments: [{ id: "t1_ours1", author: "planted_commenter", body: "Agreed.", score: 4 }],
};

let original: HTMLElement;
beforeEach(() => {
  document.body.innerHTML = "<main></main>";
  original = buildPost(document.querySelector("main") as HTMLElement, "page");
});

describe("photocopy", () => {
  test("looks the same but is made of elements the site has no code for", () => {
    const copy = photocopy(original);
    expect(copy.localName).toBe("ol-shreddit-post");
    expect(allText(copy)).toBe(allText(original));
    const names = [...new Set(everyName(copy))].filter((name) => name.includes("-"));
    expect(names.filter((name) => !name.startsWith("ol-"))).toEqual([]);
  });

  test("leaves out IDs, and what a screen reader would follow back to the original", () => {
    const html = everyAttribute(photocopy(original));
    for (const name of ["id", "aria-describedby", "aria-labelledby", "data-ks-id"]) {
      expect(html).not.toContain(name);
    }
  });
});

describe("fillPost", () => {
  test("replaces every part, and no word of the original is left, even in attributes", () => {
    const copy = photocopy(original);
    expect(fillPost(copy, planted, "page")).toEqual([]);
    const words = allText(copy);
    for (const part of ["Planted title", "planted_author", "First planted", "Second planted"]) {
      expect(words).toContain(part);
    }
    expect(words).toContain("128");
    expect(words + everyValue(copy)).not.toMatch(/original/i);
    expect(copy.getAttribute(OURS)).toBe("t3_1chang");
  });

  test("leaves our own words alone, even if the original's author was called one of them", () => {
    original.setAttribute("author", "paragraph");
    const copy = photocopy(original);
    fillPost(copy, planted, "page");
    expect(allText(copy)).toContain("First planted paragraph.");
  });

  test("keeps the site's own look for each paragraph", () => {
    const copy = photocopy(original);
    fillPost(copy, planted, "page");
    expect([...copy.querySelectorAll("p.words")].map((p) => p.textContent)).toEqual([
      "First planted paragraph.",
      "Second planted paragraph.",
    ]);
  });

  test("links on a made-up name go nowhere", () => {
    const copy = photocopy(original);
    fillPost(copy, planted, "page");
    expect(copy.querySelector("[noun=user_profile] a")?.hasAttribute("href")).toBe(false);
  });

  test("removes the original's pictures, and anything else it doesn't know", () => {
    original.insertAdjacentHTML(
      "beforeend",
      `<div slot="post-media-container"><img src="/original.png"></div><div slot="new-thing">?</div>`,
    );
    const copy = photocopy(original);
    fillPost(copy, planted, "page");
    expect(everyValue(copy)).not.toMatch(/original|new-thing/);
  });

  test("says which parts it couldn't find", () => {
    original.shadowRoot?.querySelector("shreddit-vote-animations")?.remove();
    original.querySelector("[slot=title]")?.remove();
    expect(fillPost(photocopy(original), planted, "page")).toEqual(["title", "votes"]);
  });

  test("a feed can leave out the body, but the post's own page can't", () => {
    original.querySelector("[slot=text-body]")?.remove();
    expect(fillPost(photocopy(original), planted, "feed")).toEqual([]);
    expect(fillPost(photocopy(original), planted, "page")).toEqual(["body"]);
  });
});

describe("placeInFeed", () => {
  const added = { ...planted, id: "t3_added" };
  const order = (feed: Element) =>
    [...feed.children].map(
      (el) => el.querySelector(`[${OURS}]`)?.getAttribute(OURS) ?? el.querySelector("*")?.id ?? "",
    );
  function feedOf(count: number): HTMLElement {
    document.body.innerHTML = "<shreddit-feed></shreddit-feed>";
    const feed = document.querySelector("shreddit-feed") as HTMLElement;
    for (let i = 1; i <= count; i++) {
      const article = feed.appendChild(document.createElement("article"));
      buildPost(article, "feed").id = `t3_real${i}`;
      feed.append(document.createElement("hr"));
      if (i === 1) feed.append(document.createElement("shreddit-ad-post"));
    }
    return feed;
  }

  test("is third among the posts, not counting adverts", () => {
    const feed = feedOf(4);
    expect(placeInFeed(feed, added, 3)).toBe("done");
    expect(order(feed).filter(Boolean)).toEqual([
      "t3_real1",
      "t3_real2",
      "t3_added",
      "t3_real3",
      "t3_real4",
    ]);
  });

  test("is added only once", () => {
    const feed = feedOf(4);
    placeInFeed(feed, added, 3);
    expect(placeInFeed(feed, added, 3)).toBe("done");
    expect(feed.querySelectorAll(`[${OURS}="t3_added"]`)).toHaveLength(1);
  });

  test("goes at the end of a short feed, and waits for a feed that's too short", () => {
    expect(placeInFeed(feedOf(1), added, 3)).toBe("no room yet");
    const feed = feedOf(2);
    expect(placeInFeed(feed, added, 3)).toBe("done");
    expect(order(feed).filter(Boolean).at(-1)).toBe("t3_added");
  });

  test("is drawn like a post this person hasn't voted on, if there is one", () => {
    const feed = feedOf(3);
    const [first, second, third] = [...feed.querySelectorAll("shreddit-post")];
    for (const voted of [first, second]) {
      voted?.shadowRoot?.querySelector("button[upvote]")?.setAttribute("aria-pressed", "true");
    }
    placeInFeed(feed, added, 3);
    expect(sourceOf(feed.querySelector(`[${OURS}="t3_added"]`) as Element)).toBe(third);
  });

  test("can be drawn like the changed post, without a second copy of our version of it", () => {
    const feed = feedOf(2);
    const [first, second] = [...feed.querySelectorAll("shreddit-post")] as HTMLElement[];
    second?.shadowRoot?.querySelector("button[upvote]")?.setAttribute("aria-pressed", "true");
    const changed = photocopy(first as Element);
    fillPost(changed, planted, "feed");
    first?.after(changed);
    placeInFeed(feed, added, 3);
    expect(feed.querySelectorAll(`[${OURS}="${planted.id}"]`)).toHaveLength(1);
    expect(sourceOf(feed.querySelector(`[${OURS}="t3_added"]`) as Element)).toBe(first);
  });

  test("has none of the words of the post it was copied from, and leads nowhere", () => {
    const feed = feedOf(3);
    placeInFeed(feed, added, 3);
    const copy = feed.querySelector(`[${OURS}="t3_added"]`) as Element;
    expect(allText(copy) + everyValue(copy)).not.toMatch(/original/i);
    expect(copy.querySelectorAll("a[href]")).toHaveLength(0);
  });
});

function* every(root: ParentNode): Generator<Element> {
  for (const child of root.children) {
    yield child;
    if (child.shadowRoot) yield* every(child.shadowRoot);
    yield* every(child);
  }
}
const withAll = (el: Element) => [el, ...(el.shadowRoot ? every(el.shadowRoot) : []), ...every(el)];
const everyName = (el: Element) => withAll(el).map((e) => e.localName);
const everyAttribute = (el: Element) =>
  withAll(el).flatMap((e) => [...e.attributes].map((a) => a.name));
const everyValue = (el: Element) =>
  withAll(el)
    .flatMap((e) => [...e.attributes].map((a) => a.value))
    .join(" ");
