import { expect, test } from "vitest";
import type { Action } from "./catch.ts";
import { mineFrom } from "./mine.ts";

const vote = (value: string, target = "t3_a"): Action => ({ kind: "vote", target, value });

test("the last vote counts, and pressing the same arrow again takes it back", () => {
  expect(mineFrom([vote("up")]).votes).toEqual({ t3_a: "up" });
  expect(mineFrom([vote("up"), vote("down")]).votes).toEqual({ t3_a: "down" });
  expect(mineFrom([vote("up"), vote("up")]).votes).toEqual({});
  expect(mineFrom([vote("up"), vote("up"), vote("up")]).votes).toEqual({ t3_a: "up" });
  expect(mineFrom([vote("up"), vote("down", "t1_b")]).votes).toEqual({ t3_a: "up", t1_b: "down" });
});

test("comments keep their order, get IDs of their own, and an empty one isn't a comment", () => {
  const comment = (value: string): Action => ({ kind: "comment", target: "t3_a", value });
  const { comments } = mineFrom([comment("one"), vote("up"), comment("  "), comment("two")]);
  expect(comments.map((c) => [c.on, c.id, c.body])).toEqual([
    ["t3_a", "t1_mine1", "one"],
    ["t3_a", "t1_mine2", "two"],
  ]);
});
