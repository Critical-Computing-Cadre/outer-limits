// @vitest-environment jsdom
import { describe, expect, test } from "vitest";
import { describePage, type PageReport } from "./look.ts";

const noShadow = () => null;

function page(html: string): Element {
  document.body.innerHTML = html;
  return document.body;
}

/** Every element in a report, so a test can find one without spelling out the path to it. */
function all(report: PageReport): PageReport[] {
  return [report, ...report.children.flatMap(all)];
}

function find(report: PageReport, tag: string): PageReport {
  const found = all(report).find((r) => r.tag === tag);
  if (!found) throw new Error(`no ${tag} in the report`);
  return found;
}

describe("describePage", () => {
  test("keeps no words", () => {
    const root = page(`
      <shreddit-post post-title="SECRET-TITLE" author="SECRET-USER" name="SECRET-USER">
        <h1 slot="title" id="SECRET-TITLE" class="SECRET-WORDS">SECRET-TITLE</h1>
        <a href="/user/SECRET-USER" data-testid="SECRET-USER 1">SECRET-USER</a>
        <p slot="SECRET-WORDS here">SECRET-WORDS</p>
        <!-- SECRET-WORDS -->
        <script>const words = "SECRET-WORDS";</script>
      </shreddit-post>`);
    const report = describePage(root, noShadow);
    expect(JSON.stringify(report)).not.toContain("SECRET");
    expect(find(report, "h1")).toMatchObject({ slot: "title", textLength: 12 });
  });

  test("describes a closed shadow root", () => {
    const root = page("<vote-box></vote-box>");
    const box = root.querySelector("vote-box") as Element;
    const closed = box.attachShadow({ mode: "closed" });
    closed.innerHTML = "<button upvote></button><slot name='count'></slot>";
    const report = describePage(root, (el) => (el === box ? closed : null));
    expect(find(report, "vote-box").shadow).toBe("closed");
    expect(find(find(report, "vote-box"), "#shadow").children.map((c) => c.tag)).toEqual([
      "button",
      "slot",
    ]);
  });

  test("tells an open shadow root from a closed one", () => {
    const root = page("<vote-box></vote-box>");
    const box = root.querySelector("vote-box") as Element;
    const open = box.attachShadow({ mode: "open" });
    expect(
      find(
        describePage(root, () => open),
        "vote-box",
      ).shadow,
    ).toBe("open");
  });

  test("folds a feed", () => {
    const post = "<article><my-post><h2>A title</h2></my-post></article><hr>";
    const report = describePage(page(`<my-feed>${post.repeat(25)}</my-feed>`), noShadow);
    const feed = find(report, "my-feed");
    expect(feed.children.map((c) => [c.tag, c.repeats])).toEqual([
      ["article", 25],
      ["hr", 25],
    ]);
    expect(find(feed, "my-post").repeats).toBe(1);
  });

  test("folding keeps what only some posts have", () => {
    const report = describePage(
      page("<my-post><p>words</p></my-post><my-post nsfw><img></my-post>"),
      noShadow,
    );
    const post = find(report, "my-post");
    expect(post.repeats).toBe(2);
    expect(post.attributes).toEqual(["nsfw"]);
    expect(post.children.map((c) => c.tag)).toEqual(["p", "img"]);
  });

  test("keeps the code names that tell one button from another", () => {
    const report = describePage(
      page(`<button data-testid="upvote" aria-label="Upvote SECRET-TITLE"></button>
            <button data-testid="downvote"></button>`),
      noShadow,
    );
    expect(report.children.map((c) => c.attributes)).toEqual([
      ["aria-label", "data-testid=upvote"],
      ["data-testid=downvote"],
    ]);
  });

  test("says which attributes hold an ID, without the ID", () => {
    const report = describePage(page('<my-post id="t3_1abc" thingid="t1_9z"></my-post>'), noShadow);
    expect(find(report, "my-post").attributes).toEqual(["id=t3_{id}", "thingid=t1_{id}"]);
  });
});
