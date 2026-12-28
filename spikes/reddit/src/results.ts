import type { Action } from "./catch.ts";
import { ADDED_PLACE } from "./planted.ts";
import type { RequestReport } from "./requests.ts";
import type { Seen } from "./seen.ts";
import type { Visit } from "./state.ts";

export type Results = { visits: Visit[]; actions: Action[]; leaks: RequestReport[]; seen: Seen[] };
export type Line = {
  key: "page" | "around" | "feed" | "click" | "actions" | "seen";
  state: "pass" | "fail" | "not yet" | "look";
  what: string;
  detail: string;
};

// Few enough for one short pass by hand. The stand-in is where the same page is loaded many times.
const LOADS = 3;
const CLICKS = 2;
const SCROLL = 20;

/** One line for each check the extension can make by itself. */
export function results({ visits: all, actions, leaks, seen }: Results): Line[] {
  const visits = all.filter((visit) => visit.parts === "both");
  const posts = visits.filter((visit) => visit.page === "post");
  const loaded = posts.filter((visit) => !visit.byClick);
  const clicked = posts.filter((visit) => visit.byClick);
  const feeds = visits.filter((visit) => visit.page === "feed");
  const did = (kind: Action["kind"]) => actions.some((action) => action.kind === kind);
  return [
    { key: "page", what: "The post's page", ...loads(loaded, LOADS, (visit) => visit.drawn) },
    {
      key: "around",
      what: "Both sidebars beside the post",
      state: posts.length === 0 ? "not yet" : posts.every(hasSidebars) ? "pass" : "fail",
      detail: `${posts.filter(hasSidebars).length} of ${posts.length} times`,
    },
    {
      key: "feed",
      what: `The feed, with a post added at place ${ADDED_PLACE}`,
      ...loads(feeds, LOADS, (visit) => visit.addedAt === ADDED_PLACE),
    },
    { key: "click", what: "From the feed to the post", ...loads(clicked, CLICKS, (v) => v.drawn) },
    {
      key: "actions",
      what: "A vote and a comment stay in the browser",
      state: leaks.length > 0 ? "fail" : did("vote") && did("comment") ? "pass" : "not yet",
      detail: `${actions.length} caught, ${leaks.length} got out`,
    },
    {
      key: "seen",
      what: "The list of what was on screen",
      state: seen.length < SCROLL ? "not yet" : "look",
      detail: `${seen.length} posts, listed below`,
    },
  ];
}

const hasSidebars = ({ around }: Visit) => around.left && around.right;

function loads(
  visits: Visit[],
  wanted: number,
  isRight: (visit: Visit) => boolean,
): Pick<Line, "state" | "detail"> {
  const bad = visits.filter(
    (v) =>
      !isRight(v) ||
      v.originalFrames > 0 ||
      [...v.elsewhere, ...v.missing, ...v.different].length > 0,
  );
  const frames = visits.reduce((sum, visit) => sum + visit.originalFrames, 0);
  return {
    state: bad.length > 0 ? "fail" : visits.length < wanted ? "not yet" : "pass",
    detail: `${visits.length} of ${wanted} times, ${bad.length} went wrong, original shown for ${frames} frames`,
  };
}
