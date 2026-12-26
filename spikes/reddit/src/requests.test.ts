import { describe, expect, test } from "vitest";
import { describePath, describeRequest, readBody, type SeenRequest } from "./requests.ts";

function seen(changes: Partial<SeenRequest>): SeenRequest {
  return {
    method: "POST",
    url: "https://www.reddit.com/svc/shreddit/graphql",
    type: "xmlhttprequest",
    tabId: 7,
    body: { kind: "none" },
    ...changes,
  };
}

const bytes = (text: string) => new TextEncoder().encode(text).buffer as ArrayBuffer;

describe("describeRequest", () => {
  test("names a vote's fields", () => {
    const value = { operation: "VoteThing", variables: { id: "t3_abc", dir: 1 } };
    const report = describeRequest(seen({ body: { kind: "json", value } }));
    expect(report).toEqual({
      method: "POST",
      host: "www.reddit.com",
      path: "/svc/shreddit/graphql",
      queryFields: [],
      type: "xmlhttprequest",
      fromTab: true,
      bodyKind: "json",
      bodyFields: ["operation", "variables.dir", "variables.id"],
      operation: "VoteThing",
    });
  });

  test("keeps no words", () => {
    const report = describeRequest(
      seen({
        url: "https://www.reddit.com/r/SECRET-PLACE/comments/1abc/SECRET-TITLE/?q=SECRET-WORDS#SECRET-TITLE",
        body: {
          kind: "json",
          value: {
            title: "SECRET-TITLE",
            operation: "SECRET-WORDS in a sentence",
            byName: { "SECRET-USER": { text: "SECRET-WORDS" } },
          },
        },
      }),
    );
    expect(JSON.stringify(report)).not.toContain("SECRET");
  });

  test("names the operations in a batch and in a form", () => {
    const batch = [{ operationName: "One" }, { operationName: "Two" }];
    expect(describeRequest(seen({ body: { kind: "json", value: batch } })).operation).toBe(
      "One+Two",
    );
    const form = { operation: ["Three"], text: ["hello"] };
    expect(describeRequest(seen({ body: { kind: "form", value: form } }))).toMatchObject({
      operation: "Three",
      bodyFields: ["operation", "text"],
    });
  });

  test("finds an operation named in the address", () => {
    const report = describeRequest(
      seen({ method: "GET", url: "https://gql.reddit.com/?operationName=FeedPage&after=t3_abc" }),
    );
    expect(report).toMatchObject({
      operation: "FeedPage",
      queryFields: ["after", "operationName"],
    });
  });

  test("says when a request came from outside a tab, such as a service worker", () => {
    expect(describeRequest(seen({ tabId: -1 })).fromTab).toBe(false);
  });
});

describe("describePath", () => {
  test.each([
    ["/", "/"],
    ["/r/plants/", "/r/{id}/"],
    ["/r/plants/comments/1yub/hello/", "/r/{id}/comments/{id}/{id}/"],
    ["/r/plants/comments/1yub/hello/comment/k3j/", "/r/{id}/comments/{id}/{id}/comment/{id}/"],
    ["/user/someone/submitted/", "/user/{id}/submitted/"],
    ["/u/someone", "/u/{id}"],
    ["/svc/shreddit/more-comments/t3_abcdef", "/svc/shreddit/more-comments/{id}"],
    ["/api/v1/me", "/api/v1/{id}"],
    ["/svc/shreddit/caf%C3%A9", "/svc/shreddit/{id}"],
    ["/svc/shreddit/graphql", "/svc/shreddit/graphql"],
    [
      "/svc/shreddit/partial/l/XpstDl/crosspost-dialog",
      "/svc/shreddit/partial/l/{id}/crosspost-dialog",
    ],
    ["/svc/shreddit/a-very-long-name-that-is-surely-a-persons-title", "/svc/shreddit/{id}"],
    // Reddit puts a community's name in places like these, with nothing before it to say so. A
    // community's name can't have a hyphen, so a lone word is kept only if we know it.
    ["/svc/shreddit/more-posts/PlantFriends/", "/svc/shreddit/more-posts/{id}/"],
    [
      "/svc/shreddit/pdp-right-rail/related/plantfriends/t3_abc",
      "/svc/shreddit/pdp-right-rail/related/{id}/{id}",
    ],
    ["/svc/shreddit/more-posts/plant_friends", "/svc/shreddit/more-posts/{id}"],
  ])("%s", (path, described) => expect(describePath(path)).toBe(described));
});

describe("readBody", () => {
  test("reads JSON sent in pieces", () => {
    const raw = [{ bytes: bytes('{"a":') }, { bytes: bytes("1}") }];
    expect(readBody({ raw })).toEqual({ kind: "json", value: { a: 1 } });
  });

  test("reads a form", () => {
    expect(readBody({ formData: { id: ["t3_abc"] } })).toEqual({
      kind: "form",
      value: { id: ["t3_abc"] },
    });
  });

  test("reads a form sent as plain text", () => {
    expect(readBody({ raw: [{ bytes: bytes("id=t3_abc&dir=1") }] })).toEqual({
      kind: "form",
      value: { id: ["t3_abc"], dir: ["1"] },
    });
  });

  test("says so when it can't read one", () => {
    expect(readBody({ raw: [{ bytes: bytes("not json") }] })).toEqual({ kind: "unreadable" });
    expect(readBody({ raw: [{ file: "/tmp/picture.png" }] })).toEqual({ kind: "unreadable" });
    expect(readBody({ error: "Unknown error." })).toEqual({ kind: "unreadable" });
  });

  test("a request with nothing in it has no body", () => {
    expect(readBody(undefined)).toEqual({ kind: "none" });
  });
});
