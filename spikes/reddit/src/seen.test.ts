import { expect, test } from "vitest";
import { halfVisible, SeenPosts } from "./seen.ts";

const post = (id: string, place: number) => ({ id, place, title: id, planted: false });

test("lists each post once, in the order seen, with the time it was on screen", () => {
  const seen = new SeenPosts();
  seen.show(post("a", 1), 1000);
  seen.show(post("b", 2), 1500);
  seen.hide("a", 2000);
  seen.show(post("a", 1), 5000);
  seen.hide("a", 5200);
  expect(seen.list(6000)).toEqual([
    { ...post("a", 1), firstSeen: 1000, ms: 1200 },
    { ...post("b", 2), firstSeen: 1500, ms: 4500 },
  ]);
});

test("the clock stops while the tab is hidden", () => {
  const seen = new SeenPosts();
  seen.show(post("a", 1), 1000);
  seen.pause(2000);
  seen.resume(9000);
  expect(seen.list(9500)[0]?.ms).toBe(1500);
});

test("on screen means half of it shows, or it fills half the screen", () => {
  expect(halfVisible({ shown: 40, height: 100, screen: 800 })).toBe(false);
  expect(halfVisible({ shown: 50, height: 100, screen: 800 })).toBe(true);
  expect(halfVisible({ shown: 500, height: 3000, screen: 800 })).toBe(true);
  expect(halfVisible({ shown: 0, height: 0, screen: 800 })).toBe(false);
});
