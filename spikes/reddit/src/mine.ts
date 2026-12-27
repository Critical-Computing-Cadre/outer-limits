import type { Action } from "./catch.ts";
import type { PlantedComment } from "./planted.ts";

/** What this person has done to changed posts so far, worked out from the list of their actions. */
export type Mine = {
  votes: Record<string, string>;
  comments: (PlantedComment & { on: string })[];
};

export function mineFrom(actions: Action[]): Mine {
  const votes: Record<string, string> = {};
  const comments: Mine["comments"] = [];
  for (const { kind, target, value = "" } of actions) {
    if (kind === "vote") {
      if (votes[target] === value) delete votes[target];
      else votes[target] = value;
    }
    if (kind === "comment" && value.trim() !== "") {
      const id = `t1_mine${comments.length + 1}`;
      comments.push({ on: target, id, author: "You", body: value.trim(), score: 1, when: "now" });
    }
  }
  return { votes, comments };
}
