import { describe, expect, test } from "vitest";
import { decide, type Place, placeOf } from "./decide.ts";
import { READS } from "./map.ts";
import type { SeenRequest } from "./requests.ts";

const CHANGED = "t3_1abcde";
const onPost: Place = { page: "post", changedIds: [CHANGED] };
const inFeed: Place = { page: "feed", changedIds: [CHANGED] };

function request(changes: Partial<SeenRequest> = {}): SeenRequest {
  return {
    method: "POST",
    url: "https://www.reddit.com/svc/shreddit/graphql",
    type: "xmlhttprequest",
    tabId: 1,
    body: { kind: "none" },
    ...changes,
  };
}

const vote = (postId: string) =>
  request({
    body: {
      kind: "json",
      value: {
        operation: "UpdatePostVoteState",
        variables: { input: { postId, voteState: "UP" } },
      },
    },
  });

describe("decide", () => {
  test("on a post's page, lets a known read through and blocks everything else", () => {
    const read = request({ method: "GET", url: "https://www.reddit.com/svc/shreddit/token" });
    expect(decide(read, onPost, READS)).toBe("let through");
    expect(decide(vote(CHANGED), onPost, READS)).toBe("block");
    expect(decide(request(), onPost, READS)).toBe("block");
    expect(decide(request({ method: "DELETE" }), onPost, READS)).toBe("block");
  });

  test("a read can be known by its operation, when reads and writes share an address", () => {
    const reads = [{ method: "POST", path: /graphql$/, operation: "ReadThing" }];
    const named = (operation: string) => request({ body: { kind: "json", value: { operation } } });
    expect(decide(named("ReadThing"), onPost, reads)).toBe("let through");
    expect(decide(named("WriteThing"), onPost, reads)).toBe("block");
  });

  test("lets a page's first activity log go, unless it mentions a comment", () => {
    const log = (info: object) =>
      request({
        url: "https://www.reddit.com/svc/shreddit/events",
        body: { kind: "json", value: { info: [{ post: { id: CHANGED }, ...info }] } },
      });
    for (const place of [onPost, inFeed]) {
      const first = { ...place, firstLog: true };
      expect(decide(log({}), first, READS)).toBe("let through");
      expect(decide(log({}), place, READS)).toBe("block");
      expect(decide(log({ comment: { body_text: "my words" } }), first, READS)).toBe("block");
      expect(decide({ ...log({}), body: { kind: "unreadable" } }, first, READS)).toBe("block");
      expect(decide(vote(CHANGED), first, READS)).toBe("block");
    }
  });

  test("in a feed, blocks a vote on a changed post and lets one on a real post through", () => {
    expect(decide(vote(CHANGED), inFeed, READS)).toBe("block");
    expect(decide(vote("t3_1zzzzz"), inFeed, READS)).toBe("let through");
  });

  test("in a feed, finds the changed post's ID in the address or anywhere in the body", () => {
    const inAddress = "https://www.reddit.com/svc/shreddit/t3_1abcde/create-comment";
    expect(decide(request({ url: inAddress }), inFeed, READS)).toBe("block");
    const inQuery = "https://www.reddit.com/svc/shreddit/hide?post=t3_1abcde";
    expect(decide(request({ url: inQuery }), inFeed, READS)).toBe("block");
    const deep = {
      info: [{ post: { id: "t3_1zzzzz" } }, { post: { url: "/r/a/comments/1abcde/" } }],
    };
    expect(decide(request({ body: { kind: "json", value: deep } }), inFeed, READS)).toBe("block");
    const form = { thing: ["t3_1abcde"] };
    expect(decide(request({ body: { kind: "form", value: form } }), inFeed, READS)).toBe("block");
  });

  test("in a feed, opening a changed post is a read", () => {
    const open = request({ method: "GET", url: "https://www.reddit.com/r/a/comments/1abcde/b/" });
    expect(decide(open, inFeed, READS)).toBe("let through");
  });

  test("blocks what it can't read", () => {
    const sealed = request({ body: { kind: "unreadable" } });
    expect(decide(sealed, onPost, READS)).toBe("block");
    expect(decide(sealed, inFeed, READS)).toBe("block");
  });

  test("on other pages, lets everything through", () => {
    const other: Place = { page: "other", changedIds: [] };
    expect(decide(vote(CHANGED), other, READS)).toBe("let through");
    expect(decide(request({ body: { kind: "unreadable" } }), other, READS)).toBe("let through");
  });
});

describe("placeOf", () => {
  test("knows a changed post's own page", () => {
    expect(placeOf("/r/plants/comments/1abcde/a_title/", [CHANGED]).page).toBe("post");
    expect(placeOf("/comments/1abcde", [CHANGED]).page).toBe("post");
  });

  test("treats every other page as a feed, since a changed post could turn up anywhere", () => {
    for (const path of ["/", "/r/plants/", "/user/someone/", "/r/plants/comments/1zzzzz/other/"]) {
      expect(placeOf(path, [CHANGED]).page).toBe("feed");
    }
  });

  test("with nothing changed, there's nothing to protect", () => {
    expect(placeOf("/r/plants/comments/1abcde/", []).page).toBe("other");
  });
});
