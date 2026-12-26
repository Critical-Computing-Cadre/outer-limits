import { expect, test } from "vitest";
import { LeakWatcher } from "./leaks.ts";
import type { SeenRequest } from "./requests.ts";

const vote: SeenRequest = {
  method: "POST",
  url: "https://www.reddit.com/svc/shreddit/graphql",
  type: "xmlhttprequest",
  tabId: 1,
  body: { kind: "json", value: { operation: "UpdatePostVoteState", postId: "t3_1abcde" } },
};
const watcher = () => new LeakWatcher(async () => ({ page: "feed", changedIds: ["t3_1abcde"] }));

test("a vote on a changed post that was sent is a leak", async () => {
  const leaks = watcher();
  leaks.seen("1", vote);
  await leaks.sent("1");
  expect(leaks.leaks()).toMatchObject([{ operation: "UpdatePostVoteState" }]);
});

test("one that was stopped isn't", async () => {
  const leaks = watcher();
  leaks.seen("1", vote);
  expect(leaks.leaks()).toEqual([]);
  leaks.stopped("1");
  await leaks.sent("1");
  expect(leaks.leaks()).toEqual([]);
});

test("neither is a vote on another post", async () => {
  const leaks = watcher();
  leaks.seen("1", { ...vote, body: { kind: "json", value: { postId: "t3_1zzzzz" } } });
  await leaks.sent("1");
  expect(leaks.leaks()).toEqual([]);
});
