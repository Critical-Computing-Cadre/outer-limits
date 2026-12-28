import { expect, test } from "vitest";
import { type Results, results } from "./results.ts";
import type { Visit } from "./state.ts";

const visit = (more: Partial<Visit>): Visit => ({
  id: "v",
  page: "post",
  byClick: false,
  originalFrames: 0,
  elsewhere: [],
  missing: [],
  drawn: true,
  different: [],
  sizes: [],
  leftOut: [],
  parts: "both",
  around: { left: true, right: true, waiting: [], paints: [], marks: [], timeline: [] },
  addedAt: null,
  ...more,
});
const nothing: Results = { visits: [], actions: [], leaks: [], seen: [] };
const states = (r: Partial<Results>) =>
  Object.fromEntries(results({ ...nothing, ...r }).map((line) => [line.key, line.state]));

test("nothing passes before it's been tried", () => {
  expect(new Set(Object.values(states({})))).toEqual(new Set(["not yet"]));
});

test("three clean loads of the post pass, and one frame of the original fails", () => {
  const clean = Array.from({ length: 3 }, () => visit({}));
  expect(states({ visits: clean.slice(1) }).page).toBe("not yet");
  expect(states({ visits: clean }).page).toBe("pass");
  expect(states({ visits: [visit({ originalFrames: 1 })] }).page).toBe("fail");
  expect(states({ visits: [visit({ drawn: false, missing: ["votes"] })] }).page).toBe("fail");
  expect(states({ visits: [visit({ elsewhere: ["aside > a"] })] }).page).toBe("fail");
  expect(states({ visits: [visit({ different: ["div > button: missing"] })] }).page).toBe("fail");
});

test("the page around the post passes with both sidebars, and only counts normal loads", () => {
  const around = { left: true, right: false, waiting: ["x"], paints: [], marks: [], timeline: [] };
  expect(states({ visits: [visit({})] }).around).toBe("pass");
  expect(states({ visits: [visit({ around })] }).around).toBe("fail");
  const half = visit({ around, parts: "only change", originalFrames: 9 });
  expect(states({ visits: [half] })).toMatchObject({ around: "not yet", page: "not yet" });
});

test("the feed passes with the added post at place 3", () => {
  const feed = (addedAt: number | null) =>
    Array.from({ length: 3 }, () => visit({ page: "feed", addedAt }));
  expect(states({ visits: feed(3) }).feed).toBe("pass");
  expect(states({ visits: feed(4) }).feed).toBe("fail");
  expect(states({ visits: feed(null) }).feed).toBe("fail");
});

test("coming from the feed counts by itself", () => {
  const clicks = Array.from({ length: 2 }, () => visit({ byClick: true }));
  expect(states({ visits: clicks })).toMatchObject({ click: "pass", page: "not yet" });
});

test("a vote and a comment pass only if nothing got out", () => {
  const actions = [
    { kind: "vote", target: "t3_a", value: "up" },
    { kind: "comment", target: "t3_a", value: "test" },
  ] as Results["actions"];
  expect(states({ actions: actions.slice(1) }).actions).toBe("not yet");
  expect(states({ actions }).actions).toBe("pass");
  const leaks = [{ path: "/svc/shreddit/graphql" }] as Results["leaks"];
  expect(states({ actions, leaks }).actions).toBe("fail");
});
