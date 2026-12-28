import { ACTIVITY } from "./map.ts";
import { operationOf, type SeenRequest } from "./requests.ts";

/**
 * Where someone is, as far as keeping their actions off the site goes. Any page that isn't a changed
 * post's own counts as a feed, since a changed post can turn up in a search or on a profile too.
 */
export type Place = {
  page: "post" | "feed" | "other";
  changedIds: string[];
  /** The page has just loaded: it hasn't sent its first activity log, and nobody has touched it. */
  firstLog?: boolean;
};

/** A request known to only read. Without an operation, any request to that address counts. */
export type ReadRule = { method: string; path: RegExp; operation?: string };

/** Reddit writes a post's ID as `t3_1abcde` in its data, and as `1abcde` in addresses. */
const bare = (id: string) => id.replace(/^t\d_/, "");

export function placeOf(path: string, changedIds: string[]): Place {
  if (changedIds.length === 0) return { page: "other", changedIds };
  const post = /\/comments\/(\w+)/.exec(path)?.[1];
  const onChangedPost = post !== undefined && changedIds.map(bare).includes(post);
  return { page: onChangedPost ? "post" : "feed", changedIds };
}

/**
 * Whether a request may leave the browser. On a changed post's own page, only known reads may. In a
 * feed, real posts have to work, so what's blocked is anything that names a changed post, and
 * anything we can't read to check.
 */
export function decide(r: SeenRequest, place: Place, reads: ReadRule[]): "let through" | "block" {
  if (place.page === "other") return "let through";
  if (isRead(r, reads)) return "let through";
  if (place.firstLog && isActivity(r) && !mentionsComment(r)) return "let through";
  if (place.page === "post" || r.body.kind === "unreadable") return "block";
  const everything = JSON.stringify([r.url, r.body.value]);
  return place.changedIds.some((id) => everything.includes(bare(id))) ? "block" : "let through";
}

export const isActivity = (r: SeenRequest): boolean => isRead(r, [ACTIVITY]);
/** A log can hold a new comment's words. One we can't read counts, since it might. */
const mentionsComment = (r: SeenRequest) =>
  r.body.kind !== "json" || JSON.stringify(r.body.value).includes('"comment":');

function isRead(r: SeenRequest, reads: ReadRule[]): boolean {
  const { pathname } = new URL(r.url);
  return reads.some(
    (read) =>
      read.method === r.method &&
      read.path.test(pathname) &&
      (read.operation === undefined || read.operation === operationOf(r)),
  );
}
